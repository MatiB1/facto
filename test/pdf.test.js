const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const documentos = require('../src/documentos');
const clientes = require('../src/clientes');
const pdf = require('../src/pdf');

const HOY = { hoy: '2030-01-01' };
const sinEtiquetas = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('factura emitida: todos los campos obligatorios (art. 6 RD 1619/2012) y QR', async () => {
  const { db, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01', {
    fecha_operacion: '2026-10-28', forma_pago: 'Transferencia', notas: 'Gracias',
    lineas: [{ descripcion: 'Consultoría', cantidad: 1.5, precio_unitario: 123450, descuento_pct: 10, tipo_iva: 21 }, { descripcion: 'Libro', cantidad: 2, precio_unitario: 1000, tipo_iva: 4 }],
  }).id, HOY);
  const html = await pdf.construirHtml(db, f.id);
  const t = sinEtiquetas(html);
  for (const esperado of ['Factura', 'F2026-0001', '01/11/2026', 'Fecha de operación: 28/10/2026', 'Ana Pérez', 'NIF 12345678Z', 'Mayor 1', '28001 Madrid (Madrid)',
    'Empresa SL', 'NIF B12345674', 'Consultoría', '1,5', '1.234,50 €', '10 %', '21 %', '4 %', 'Base imponible', 'Cuota IVA', 'Retención IRPF (15 %)',
    'Forma de pago: Transferencia', 'Vencimiento: 01/12/2026', 'Gracias']) {
    assert.ok(t.includes(esperado), `falta "${esperado}" en el PDF`);
  }
  assert.match(html, /<img src="data:image\/png;base64,[^"]+" alt="QR tributario">/);
  assert.ok(html.indexOf('QR tributario:') < html.indexOf('class="cabecera"'), 'el QR va encima del contenido');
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
  const t = sinEtiquetas(await pdf.construirHtml(db, f.id));
  assert.ok(t.includes('Rec. equiv.') && t.includes('5,2 % · 5,20 €') && t.includes('Recargo de equivalencia'));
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
const CAMPOS_OBLIGATORIOS = ['Factura', 'F2026-0001', '01/11/2026', 'Ana Pérez', 'NIF 12345678Z', 'Mayor 1', 'Empresa SL', 'NIF B12345674', 'Consultoría', '1.234,50 €',
  'Base imponible', 'Cuota IVA', 'Retención IRPF (15 %)', 'Forma de pago: Transferencia', 'Vencimiento: 01/12/2026'];

test('cada plantilla lleva los campos obligatorios y el QR antes de cualquier otro contenido', async () => {
  const { db, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01', { forma_pago: 'Transferencia', lineas: [{ descripcion: 'Consultoría', cantidad: 1, precio_unitario: 123450, tipo_iva: 21 }] }).id, HOY);
  for (const plantilla of DISENO.plantillas) {
    const html = await pdf.construirHtml(db, f.id, { ...DISENO_DEFECTO, plantilla });
    assert.ok(html.includes(`<body class="plantilla-${plantilla}">`));
    const t = sinEtiquetas(html);
    for (const e of CAMPOS_OBLIGATORIOS) assert.ok(t.includes(e), `${plantilla}: falta "${e}"`);
    assert.ok(sinEtiquetas(html.slice(html.indexOf('<body'))).trim().startsWith('QR tributario:'), `${plantilla}: el QR debe ir primero`);
    assert.match(html, /\.qr img \{ width: 35mm; height: 35mm;/);
    assert.ok(!html.includes('{{'));
  }
});

test('el diseño guardado se aplica a los PDF y uno no válido se rechaza', async () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-01');
  assert.ok((await pdf.construirHtml(db, f.id)).includes('plantilla-clasica'));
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
    assert.match(html, /<img src="data:image\/png;base64,[^"]+" alt="QR tributario">/);
  }
  assert.deepEqual(db.prepare('SELECT (SELECT COUNT(*) FROM documentos) d, (SELECT COUNT(*) FROM registros_facturacion) r').get(), antes);
});
