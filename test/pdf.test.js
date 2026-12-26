const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const documentos = require('../src/documentos');
const clientes = require('../src/clientes');
const pdf = require('../src/pdf');

const HOY = { hoy: '2030-01-01' };
const sinEtiquetas = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('factura emitida: todos los campos obligatorios (art. 6 RD 1619/2012), sin QR', async () => {
  const { db, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01', {
    fecha_operacion: '2026-10-28', forma_pago: 'Transferencia', notas: 'Gracias',
    lineas: [{ descripcion: 'Consultoría', cantidad: 1.5, precio_unitario: 123450, descuento_pct: 10, tipo_iva: 21 }, { descripcion: 'Libro', cantidad: 2, precio_unitario: 1000, tipo_iva: 4 }],
  }).id, HOY);
  const html = await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla: 'talonario' });
  const t = sinEtiquetas(html);
  for (const esperado of ['Factura', 'F2026-0001', '1 NOVIEMBRE 2026', 'Fecha de operación: 28/10/2026', 'Ana Pérez', 'NIF 12345678Z', 'Mayor 1', '28001 Madrid (Madrid)',
    'Empresa SL', 'NIF B12345674', 'Consultoría', '1,5', '1.234,50 €', '10 %', 'IVA 21 %', 'IVA 4 %', 'Base imponible', 'TOTAL A PAGAR', 'Retención IRPF (15 %)',
    'Forma de pago: Transferencia', 'Vencimiento: 01/12/2026', 'Gracias']) {
    assert.ok(t.includes(esperado), `falta "${esperado}" en el PDF`);
  }
  assert.ok(!html.includes('QR tributario') && !html.includes('<img src="data:image/png'), 'las facturas no llevan QR');
  assert.ok(!html.includes('{{'), 'no deben quedar marcadores sin sustituir');
});

test('los datos de la factura salen de los snapshots, no de los datos vivos', async () => {
  const { db, cliente, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01').id, HOY);
  clientes.guardar(db, { ...cliente, nombre: 'Nombre Nuevo SL' });
  const t = sinEtiquetas(await pdf.construirHtml(db, f.id));
  assert.ok(t.includes('Empresa SL') && !t.includes('Nombre Nuevo'));
});

test('los datos de usuario se escapan y no se reinterpretan como marcadores', async () => {
  const { db, borrador } = entorno();
  const malo = clientes.guardar(db, { nombre: '<script>alert(1)</script> {{numero}}', nif: '12345678Z' });
  const f = documentos.emitir(db, borrador('2026-11-01', { cliente_id: malo.id, notas: '<b>x</b>' }).id, HOY);
  const html = await pdf.construirHtml(db, f.id);
  assert.ok(!html.includes('<script>alert') && !html.includes('<b>x</b>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; {{numero}}'));
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"/);
});

test('rectificativa: referencia a la original, tipo y motivo', async () => {
  const { db, cliente, borrador } = entorno();
  const original = documentos.emitir(db, borrador('2026-11-01').id, HOY);
  const r = documentos.emitir(db, documentos.guardar(db, {
    ...documentos.nuevo(db, 'rectificativa', { hoy: '2026-11-10' }), cliente_id: cliente.id, rectifica_id: original.id, tipo_rectificativa: 'R1',
    motivo: 'Precio mal aplicado', lineas: [{ descripcion: 'Servicio', cantidad: -1, precio_unitario: 2000, tipo_iva: 21 }],
  }).id, HOY);
  const t = sinEtiquetas(await pdf.construirHtml(db, r.id));
  for (const e of ['Factura rectificativa', 'R2026-0001', 'Factura F2026-0001 de 01/11/2026', 'R1 (por diferencias)', 'Motivo: Precio mal aplicado', '-20,00 €']) {
    assert.ok(t.includes(e), `falta "${e}"`);
  }
});

test('presupuesto sin QR, proforma con aviso, borrador marcado', async () => {
  const { db, borrador, emitir } = entorno();
  const p = emitir('2026-11-01', {}, 'presupuesto');
  const htmlP = await pdf.construirHtml(db, p.id);
  assert.ok(sinEtiquetas(htmlP).includes('Presupuesto') && !htmlP.includes('<img src="data:image/png'));
  const pf = emitir('2026-11-01', {}, 'proforma');
  const tPf = sinEtiquetas(await pdf.construirHtml(db, pf.id));
  assert.ok(tPf.includes('Factura proforma') && tPf.includes('Documento sin validez fiscal'));
  const b = borrador('2026-11-02');
  const htmlB = await pdf.construirHtml(db, b.id);
  assert.ok(sinEtiquetas(htmlB).includes('BORRADOR') && !htmlB.includes('QR tributario'));
});

test('albarán: título, líneas y total; sin QR ni forma de pago', async () => {
  const { db, emitir } = entorno();
  const a = emitir('2026-11-01', { forma_pago: 'Transferencia' }, 'albaran');
  const html = await pdf.construirHtml(db, a.id);
  const t = sinEtiquetas(html);
  for (const e of ['Albarán', 'A2026-0001', 'Servicio', pdf.euros(a.total)]) assert.ok(t.includes(e), `falta "${e}"`);
  assert.ok(!html.includes('QR tributario') && !t.includes('Forma de pago') && !t.includes('Vencimiento') && !t.includes('sin validez fiscal'));
  assert.equal(pdf.nombreArchivo(db, a.id), 'A2026-0001 - Empresa SL.pdf');
});

test('régimen exento: mención legal y apartado; recargo de equivalencia en el desglose', async () => {
  const { db, borrador } = entorno();
  const e = documentos.emitir(db, borrador('2026-11-01', { regimen: 'exenta', apartado_exencion: 22 }).id, HOY);
  assert.ok(sinEtiquetas(await pdf.construirHtml(db, e.id)).includes('Operación exenta de IVA según art. 20.Uno.22º de la Ley 37/1992'));
  const re = clientes.guardar(db, { nombre: 'Comercio', nif: '12345678Z', recargo_equivalencia: true });
  const f = documentos.emitir(db, borrador('2026-11-02', { cliente_id: re.id }).id, HOY);
  assert.ok(sinEtiquetas(await pdf.construirHtml(db, f.id)).includes('5,2 % · 5,20 €'));
  const t = sinEtiquetas(await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla: 'clasica' }));
  assert.ok(t.includes('Recargo de equivalencia (5,2 %) 5,20 €') && t.includes('Descripción') && t.includes('Dto.')); // cabecera y pie del talonario, tabla de líneas clásica
});

test('nombre de archivo seguro para Windows', () => {
  const { db, borrador } = entorno();
  const raro = clientes.guardar(db, { nombre: 'A/B: "C"?', nif: '12345678Z' });
  const f = documentos.emitir(db, borrador('2026-11-01', { cliente_id: raro.id }).id, HOY);
  assert.equal(pdf.nombreArchivo(db, f.id), 'F2026-0001 - A-B- -C--.pdf');
  assert.equal(pdf.nombreArchivo(db, borrador('2026-11-02').id), 'Borrador - Empresa SL.pdf');
});

const config = require('../src/config');
const { DISENO, DISENO_DEFECTO } = config;
const antiguos = require('../src/datos-antiguos');
const CAMPOS_OBLIGATORIOS = ['Factura', 'F2026-0001', 'Ana Pérez', 'NIF 12345678Z', 'Mayor 1', 'Empresa SL', 'NIF B12345674', 'Consultoría', '1.234,50 €',
  'Base imponible', 'Retención IRPF (15 %)', 'Forma de pago: Transferencia', 'Vencimiento: 01/12/2026'];

test('cada plantilla lleva los campos obligatorios y ningún QR', async () => {
  const { db, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01', { forma_pago: 'Transferencia', lineas: [{ descripcion: 'Consultoría', cantidad: 1, precio_unitario: 123450, tipo_iva: 21 }] }).id, HOY);
  for (const plantilla of DISENO.plantillas) {
    const html = await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla });
    assert.ok(html.includes(`<body class="plantilla-${plantilla}">`));
    const t = sinEtiquetas(html);
    const tal = plantilla === 'talonario' || plantilla === 'clasica'; // la clásica comparte cabecera y pie con el talonario
    for (const e of [...CAMPOS_OBLIGATORIOS, tal ? '1 NOVIEMBRE 2026' : '01/11/2026', tal ? 'IVA 21 %' : 'Cuota IVA']) assert.ok(t.includes(e), `${plantilla}: falta "${e}"`);
    assert.ok(!html.includes('QR tributario') && !html.includes('.qr'), `${plantilla}: no debe haber QR`);
    assert.ok(!html.includes('{{'));
  }
});

test('el diseño guardado se aplica a los PDF y uno no válido se rechaza', async () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-01');
  assert.ok((await pdf.construirHtml(db, f.id)).includes('<body class="plantilla-moderna">'));
  config.guardarAjustes(db, { diseno_pdf: { ...DISENO_DEFECTO, plantilla: 'elegante', color: '#7a1f3d', fuente: 'serif', logo: 'grande' } });
  const html = await pdf.construirHtml(db, f.id);
  assert.ok(html.includes('plantilla-elegante') && html.includes('--acento: #7a1f3d') && html.includes('--alto-logo: 28mm') && html.includes('Georgia'));
  const malos = [{ plantilla: 'otra' }, { fuente: 'comic' }, { logo: 'enorme' }, { color: 'red' }, { color: '#12345' }, { pie: 'x'.repeat(301) }, { pie: 'a\nb\nc\nd\ne' }, { pie: 7 }];
  for (const m of malos) {
    assert.throws(() => config.guardarAjustes(db, { diseno_pdf: { ...DISENO_DEFECTO, ...m } }), /diseño/);
    await assert.rejects(pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, ...m }), /diseño/);
  }
  assert.throws(() => config.guardarAjustes(db, { diseno_pdf: { ...DISENO_DEFECTO, extra: 1 } }), /diseño/);
  assert.throws(() => config.guardarAjustes(db, { diseno_pdf: null }), /diseño/);
});

test('contraste automático: texto sobre el acento y acento como texto legibles (≥ 4,5:1)', () => {
  for (const acento of ['#1a237e', '#e67e22', '#f2d94e', '#000000', '#ffffff']) {
    assert.ok(pdf.contraste(acento, pdf.sobreAcento(acento)) >= 4.5, `sobre ${acento}`);
    assert.ok(pdf.contraste(pdf.acentoTexto(acento), '#ffffff') >= 4.5, `texto ${acento}`);
  }
  assert.equal(pdf.sobreAcento('#1a237e'), '#ffffff');
  assert.equal(pdf.sobreAcento('#f2d94e'), '#111111');
  assert.equal(pdf.acentoTexto('#1a237e'), '#1a237e'); // ya legible: no se toca
  assert.notEqual(pdf.acentoTexto('#f2d94e'), '#f2d94e');
});

test('el pie personalizado se escapa y respeta los saltos de línea', async () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-01');
  const html = await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, pie: '<script>alert(1)</script>\nGracias & hasta pronto' });
  assert.ok(!html.includes('<script>alert') && html.includes('&lt;script&gt;alert(1)&lt;/script&gt;<br>Gracias &amp; hasta pronto'));
  assert.ok(!(await pdf.construirHtml(db, f.id)).includes('pie-personal">'), 'sin pie, no hay bloque de pie');
});

test('el documento de ejemplo no escribe en la BD y usa los datos del emisor', async () => {
  const { db } = entorno();
  const antes = db.prepare('SELECT (SELECT COUNT(*) FROM documentos) d, (SELECT COUNT(*) FROM registros_facturacion) r').get();
  for (const plantilla of DISENO.plantillas) {
    const html = await pdf.htmlEjemplo(db, { ...DISENO_DEFECTO, plantilla });
    const t = sinEtiquetas(html);
    for (const e of ['Cliente de ejemplo, S.L.', 'Ana Pérez', 'Transferencia', 'IBAN:', 'Retención IRPF (15 %)', '10 %', '21 %']) assert.ok(t.includes(e), `${plantilla}: falta "${e}"`);
    assert.ok(!html.includes('QR tributario'), `${plantilla}: el ejemplo no lleva QR`);
  }
  assert.deepEqual(db.prepare('SELECT (SELECT COUNT(*) FROM documentos) d, (SELECT COUNT(*) FROM registros_facturacion) r').get(), antes);
});

// ---- Talonario ----
const ALBARAN_DISENO = antiguos.DISENO;

test('talonario factura: caja del cliente con entrega, fila de albaranes y descuento por pronto pago', async () => {
  const { db, emitir } = entorno();
  const a = emitir('2026-11-01', {}, 'albaran');
  const f = documentos.obtener(db, documentos.facturarAlbaranes(db, [a.id], { hoy: '2026-11-02' }).id);
  documentos.guardar(db, { ...f, direccion_entrega: 'Calle Almacén 3\n28002 Madrid', descuento_pp_pct: 10 });
  const e = documentos.emitir(db, f.id, HOY);
  const t = sinEtiquetas(await pdf.construirHtml(db, e.id, ALBARAN_DISENO));
  for (const x of ['ATENCIÓN', 'CLIENTE: Empresa SL', 'LOCALIDAD: Sevilla', 'ENTREGA EN: Calle Almacén 3 28002 Madrid', 'Nº albarán: A2026-0001 — Fecha albarán: 01/11/2026',
    'Cantidad', 'Producto', 'PVP', 'Importe', 'Sumas 100,00 €', 'Dto. pronto pago (10 %) -10,00 €', 'Base imponible 90,00 €', 'IVA 21 % 18,90 €', 'TOTAL A PAGAR']) {
    assert.ok(t.includes(x), `falta "${x}" en: ${t}`);
  }
  // la clásica lleva la misma cabecera y pie, con su tabla de líneas; en otras plantillas la entrega va en el bloque del cliente
  const c = sinEtiquetas(await pdf.construirHtml(db, e.id, { ...DISENO_DEFECTO, plantilla: 'clasica' }));
  assert.ok(c.includes('ENTREGA EN: Calle Almacén 3 28002 Madrid') && c.includes('Sumas 100,00 €') && c.includes('Dto. pronto pago (10 %)') && c.includes('TOTAL A PAGAR') && c.includes('Descripción'));
  const m = sinEtiquetas(await pdf.construirHtml(db, e.id, { ...DISENO_DEFECTO, plantilla: 'moderna' }));
  assert.ok(m.includes('Entrega en Calle Almacén 3 28002 Madrid') && m.includes('Sumas 100,00 €') && m.includes('Dto. pronto pago (10 %)'));
  const sin = sinEtiquetas(await pdf.construirHtml(db, emitir('2026-11-03').id));
  assert.ok(!sin.includes('Dto. pronto pago') && !sin.includes('Sumas') && !sin.includes('ALBARÁN Nº'));
});

test('factura de 2 albaranes: líneas agrupadas bajo la cabecera de cada albarán, en orden, en todas las plantillas', async () => {
  const { db, emitir } = entorno();
  const a2 = emitir('2026-07-29', { lineas: [{ descripcion: 'Producto B', cantidad: 1, precio_unitario: 100, tipo_iva: 21 }] }, 'albaran');
  const a1 = emitir('2026-07-09', { lineas: [{ descripcion: 'Producto A', cantidad: 1, precio_unitario: 100, tipo_iva: 21 }] }, 'albaran');
  const f = documentos.facturarAlbaranes(db, [a2.id, a1.id]);
  const orden = ['Nº albarán: A2026-0002 — Fecha albarán: 09/07/2026', 'Producto A', 'Nº albarán: A2026-0001 — Fecha albarán: 29/07/2026', 'Producto B'];
  for (const plantilla of ['talonario', 'clasica', 'moderna']) {
    const t = sinEtiquetas(await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla }));
    const pos = orden.map((x) => t.indexOf(x));
    assert.ok(pos.every((p, i) => p > (pos[i - 1] ?? -1)), `${plantilla}: ${pos} en: ${t}`);
    assert.ok(!t.includes('ALBARÁN Nº'));
  }
  // factura antigua (líneas sin albaran_id): una sola fila con todos los albaranes
  documentos.guardar(db, { ...f, lineas: f.lineas.map((l) => ({ ...l, albaran_id: null })) });
  const t = sinEtiquetas(await pdf.construirHtml(db, f.id, ALBARAN_DISENO));
  assert.ok(t.includes('ALBARÁN Nº A2026-0002, A2026-0001') && !t.includes('Nº albarán:'), t);
});

test('talonario albarán: la línea rellena su fila (sin tildes ni mayúsculas); el resto va a Otros productos', async () => {
  const { db, emitir } = entorno();
  const lineas = [
    { descripcion: '  JABON  lavavajillas MAQUINA ', cantidad: 4, precio_unitario: 1250, tipo_iva: 21 },
    { descripcion: 'Jabón lavavajillas máquina', cantidad: 1, precio_unitario: 999, tipo_iva: 21 }, // repetida
    { descripcion: 'Producto raro', cantidad: 2, precio_unitario: 500, tipo_iva: 21 },
  ];
  config.guardarAjustes(db, { plantilla_albaran: antiguos.PLANTILLA_ALBARAN });
  const html = await pdf.construirHtml(db, emitir('2026-11-01', { lineas }, 'albaran').id, ALBARAN_DISENO);
  const grid = html.slice(html.indexOf('t-rejilla"'));
  const filas = [...grid.matchAll(/<tr><td class="num">([^<]*)<\/td><td>([^<]*)<\/td><td class="num">([^<]*)<\/td><\/tr>/g)].map((m) => m.slice(1));
  assert.deepEqual(filas.find((f) => f[1] === 'Jabón lavavajillas máquina'), ['4', 'Jabón lavavajillas máquina', '12,50 €']);
  const otros = filas.slice(1); // la única fila de producto va primero; después, Otros productos
  assert.deepEqual(otros.slice(0, 2), [['1', 'Jabón lavavajillas máquina', '9,99 €'], ['2', 'Producto raro', '5,00 €']]);
  assert.equal(otros.length, 6, 'mínimo 6 filas en Otros productos');
  assert.ok(html.includes('Otros productos - Conforme el cliente') && html.includes('Línea de Productos Químicos') && html.includes('DIRECCIÓN DE ENTREGA'));
  // solo salen los productos del albarán y las familias que los tienen
  assert.equal(filas[0][1], 'Jabón lavavajillas máquina');
  assert.ok(!html.includes('Lejía') && !html.includes('Línea Celulosa') && !html.includes('Servilletas'));
  assert.ok(!html.includes('{{'));
});

test('talonario: los datos de usuario de los campos nuevos se escapan', async () => {
  const { db, emitir } = entorno();
  const mal = '<img src=x onerror=alert(1)> {{numero}}';
  const f = emitir('2026-11-01', { direccion_entrega: mal, lineas: [{ descripcion: mal, cantidad: 1, precio_unitario: 100, tipo_iva: 21 }] }, 'albaran');
  const html = await pdf.construirHtml(db, f.id, { ...ALBARAN_DISENO, aviso: mal });
  assert.ok(!html.includes('<img src=x') && html.includes('&lt;img src=x onerror=alert(1)&gt; {{numero}}'));
  const plantilla = { columnas: [[{ titulo: mal, unidad: 'Litros', productos: [mal] }], [{ titulo: 'B', unidad: 'Cantidad', productos: ['b'] }]] };
  const h = await pdf.htmlDocumento({ doc: documentos.obtener(db, f.id), emisor: config.obtener(db).emisor, cliente: { nombre: 'X' }, original: null, plantilla_albaran: plantilla }, ALBARAN_DISENO);
  assert.ok(!h.includes('<img src=x') && h.includes('<td>&lt;img src=x onerror=alert(1)&gt; {{numero}}</td>'));
});

test('el ejemplo de albarán usa la rejilla con una línea que no coincide', async () => {
  const { db } = entorno();
  config.guardarAjustes(db, { plantilla_albaran: antiguos.PLANTILLA_ALBARAN });
  const t = sinEtiquetas(await pdf.htmlEjemplo(db, ALBARAN_DISENO, 'albaran'));
  for (const x of ['Albarán', 'Jabón lavavajillas máquina', 'Lejía', 'Otros productos - Conforme el cliente', 'Producto especial del cliente']) assert.ok(t.includes(x), `falta "${x}"`);
});

test('con varios tipos de IVA todas las plantillas indican la base de cada uno', async () => {
  const { db, borrador } = entorno();
  const lineas = [{ descripcion: 'A', cantidad: 1, precio_unitario: 20000, tipo_iva: 21 }, { descripcion: 'B', cantidad: 1, precio_unitario: 10000, tipo_iva: 10 }];
  const f = documentos.emitir(db, borrador('2026-11-01', { lineas }).id, HOY);
  for (const plantilla of DISENO.plantillas) {
    const t = sinEtiquetas(await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla }));
    for (const e of plantilla === 'talonario' || plantilla === 'clasica' ? ['IVA 21 % s/ 200,00 €', 'IVA 10 % s/ 100,00 €'] : ['200,00 € 21 %', '100,00 € 10 %']) assert.ok(t.includes(e), `${plantilla}: falta "${e}" en ${t}`);
  }
});

test('sin aviso no hay recuadro «ATENCIÓN», y sin rejilla el albarán del talonario sale con la tabla normal', async () => {
  const { db, emitir } = entorno();
  const html = await pdf.construirHtml(db, emitir('2026-11-01', {}, 'albaran').id, { ...DISENO_DEFECTO, plantilla: 'talonario' });
  assert.ok(!html.includes('ATENCIÓN') && !html.includes('t-rejilla"') && sinEtiquetas(html).includes('Servicio'));
});
