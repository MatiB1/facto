const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const config = require('../src/config');
const clientes = require('../src/clientes');
const series = require('../src/series');
const documentos = require('../src/documentos');

test('numeración correlativa por serie y reinicio anual', () => {
  const { db, emitir } = entorno();
  assert.equal(emitir('2026-11-01').numero, 'F2026-0001');
  assert.equal(emitir('2026-12-31').numero, 'F2026-0002');
  assert.equal(emitir('2027-01-02').numero, 'F2027-0001');
  assert.equal(emitir('2026-11-05', {}, 'presupuesto').numero, 'P2026-0001'); // otra serie, otro contador
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM contadores').get().n, 3); // (F,2026) (F,2027) (P,2026)
});

test('rechaza fecha anterior a la última emitida de la serie, sin consumir número', () => {
  const { db, borrador, emitir } = entorno();
  emitir('2026-11-10');
  const antigua = borrador('2026-11-09');
  assert.throws(() => documentos.emitir(db, antigua.id, { hoy: '2030-01-01' }), /última factura de la serie F es del 10\/11\/2026/);
  assert.equal(documentos.obtener(db, antigua.id).estado, 'borrador');
  assert.equal(emitir('2026-11-10').numero, 'F2026-0002'); // mismo día vale y no hay hueco
});

test('no se emite con fecha futura ni sin líneas ni con NIF de cliente inválido', () => {
  const { db, cliente, borrador } = entorno();
  assert.throws(() => documentos.emitir(db, borrador('2026-11-10').id, { hoy: '2026-11-09' }), /futura/);
  assert.throws(() => documentos.emitir(db, borrador('2026-11-10', { lineas: [] }).id, { hoy: '2030-01-01' }), /al menos un concepto/);
  const sinNif = clientes.guardar(db, { nombre: 'Sin NIF' });
  assert.throws(() => documentos.emitir(db, borrador('2026-11-10', { cliente_id: sinNif.id }).id, { hoy: '2030-01-01' }), /identificación fiscal/);
  assert.ok(cliente);
});

test('un presupuesto se emite sin NIF de cliente', () => {
  const { db, borrador } = entorno();
  const sinNif = clientes.guardar(db, { nombre: 'Sin NIF' });
  assert.equal(documentos.emitir(db, borrador('2026-11-10', { cliente_id: sinNif.id }, 'presupuesto').id).estado, 'emitida');
});

test('los triggers impiden editar o borrar una factura emitida y sus líneas', () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-10');
  assert.throws(() => db.prepare('UPDATE documentos SET notas = ? WHERE id = ?').run('x', f.id), /no se puede modificar/);
  assert.throws(() => db.prepare('DELETE FROM documentos WHERE id = ?').run(f.id), /no se puede borrar/);
  assert.throws(() => db.prepare('UPDATE lineas SET descripcion = ? WHERE documento_id = ?').run('x', f.id), /no se puede modificar/);
  assert.throws(() => db.prepare('DELETE FROM lineas WHERE documento_id = ?').run(f.id), /no se puede modificar/);
  assert.throws(() => db.prepare("INSERT INTO lineas (documento_id, orden, descripcion, cantidad, precio_unitario, tipo_iva, base) VALUES (?, 9, 'x', 1, 1, 21, 1)").run(f.id), /no se puede modificar/);
  assert.throws(() => documentos.guardar(db, { ...f, lineas: f.lineas }), /Solo se pueden editar los borradores/);
  assert.throws(() => documentos.borrar(db, f.id), /Este documento está emitido. Para borrarlo hay que confirmarlo./);
  assert.equal(documentos.obtener(db, f.id).lineas.length, 1);
});

test('un presupuesto emitido sí admite cambiar su estado', () => {
  const { db, emitir } = entorno();
  const p = emitir('2026-11-10', {}, 'presupuesto');
  assert.doesNotThrow(() => db.prepare("UPDATE documentos SET estado_presupuesto = 'aceptado' WHERE id = ?").run(p.id));
});

test('editar o borrar al cliente no cambia una factura emitida (snapshot)', () => {
  const { db, cliente, emitir } = entorno();
  const f = emitir('2026-11-10');
  clientes.guardar(db, { ...cliente, nombre: 'Nombre Nuevo SL', poblacion: 'Bilbao' });
  config.guardar(db, { emisor: { ...config.obtener(db).emisor, nombre: 'Otro Nombre' }, defectos: config.obtener(db).defectos });
  const leida = documentos.obtener(db, f.id);
  assert.equal(leida.cliente_snapshot.nombre, 'Empresa SL');
  assert.equal(leida.cliente_snapshot.poblacion, 'Sevilla');
  assert.equal(leida.emisor_snapshot.nombre, 'Ana Pérez');
  assert.equal(documentos.listar(db)[0].cliente_nombre, 'Empresa SL');
  assert.throws(() => clientes.borrar(db, cliente.id), /tiene documentos/);
});

test('los totales se calculan y se guardan (IVA, retención, desglose)', () => {
  const { borrador } = entorno();
  const d = borrador('2026-11-10', {
    lineas: [{ descripcion: 'A', cantidad: 2, precio_unitario: 5000, tipo_iva: 21 }, { descripcion: 'B', cantidad: 1, precio_unitario: 1000, tipo_iva: 10 }],
  });
  assert.deepEqual([d.base, d.cuota_iva, d.retencion, d.total], [11000, 2200, 1650, 11550]);
  assert.deepEqual(d.desglose.map((g) => g.tipo_iva), [21, 10]);
});

test('el recargo de equivalencia sale del cliente', () => {
  const { db, borrador } = entorno();
  const re = clientes.guardar(db, { nombre: 'Comercio', nif: '12345678Z', recargo_equivalencia: true });
  const d = borrador('2026-11-10', { cliente_id: re.id, irpf_pct: 0 });
  assert.equal(d.cuota_re, 520);
  assert.equal(d.total, 10000 + 2100 + 520);
});

test('el borrador es editable y borrable; no tiene número', () => {
  const { db, borrador } = entorno();
  const d = borrador('2026-11-10');
  assert.equal(d.numero, null);
  const e = documentos.guardar(db, { ...d, notas: 'Hola', lineas: [...d.lineas, { descripcion: 'Otra', cantidad: 1, precio_unitario: 100, tipo_iva: 4 }] });
  assert.equal(e.lineas.length, 2); assert.equal(e.notas, 'Hola');
  documentos.borrar(db, d.id);
  assert.equal(documentos.obtener(db, d.id), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lineas').get().n, 0);
});

test('validaciones al guardar', () => {
  const { db, borrador } = entorno();
  const base = documentos.nuevo(db, 'factura', { hoy: '2026-11-10' });
  assert.throws(() => documentos.guardar(db, base), /cliente/);
  assert.throws(() => borrador('2026-11-10', { serie_id: series.listar(db).find((s) => s.tipo === 'presupuesto').id }), /serie/);
  assert.throws(() => borrador('2026-11-10', { lineas: [{ descripcion: ' ', cantidad: 1, precio_unitario: 1, tipo_iva: 21 }] }), /descripción/);
  assert.throws(() => borrador('2026-02-30'), /fecha de emisión/);
});

test('un cliente extranjero con NIF-IVA vale; el régimen intracomunitario exige NIF-IVA', () => {
  const { db, borrador } = entorno();
  const ue = clientes.guardar(db, { nombre: 'Société', pais: 'FR', tipo_id: 'NIF-IVA', nif: 'FR12345678901' });
  const ok = documentos.emitir(db, borrador('2026-11-10', { cliente_id: ue.id, regimen: 'intracom_servicio' }).id, { hoy: '2030-01-01' });
  assert.equal(ok.total, 10000 - 1500); // IVA 0, IRPF por defecto 15
  assert.throws(() => documentos.emitir(db, borrador('2026-11-11', { regimen: 'intracom_entrega' }).id, { hoy: '2030-01-01' }), /NIF-IVA/);
});

test('crearBorradorDesde duplica con fecha de hoy y sin número; convertir cambia de serie', () => {
  const { db, emitir } = entorno();
  const p = emitir('2026-11-10', {}, 'presupuesto');
  const copia = documentos.crearBorradorDesde(db, p.id, {}, { hoy: '2026-12-01' });
  assert.deepEqual([copia.numero, copia.estado, copia.fecha_emision, copia.fecha_vencimiento, copia.lineas.length], [null, 'borrador', '2026-12-01', '2026-12-31', 1]);
  const f = documentos.crearBorradorDesde(db, p.id, { tipo: 'factura', origen_id: p.id }, { hoy: '2026-12-01' });
  assert.equal(f.tipo, 'factura'); assert.equal(f.origen_id, p.id);
  assert.equal(db.prepare('SELECT prefijo FROM series WHERE id = ?').get(f.serie_id).prefijo, 'F');
});

test('listar filtra por tipo, estado, fechas y texto', () => {
  const { db, borrador, emitir } = entorno();
  emitir('2026-11-10'); borrador('2026-11-20'); emitir('2026-11-30', {}, 'presupuesto');
  assert.equal(documentos.listar(db).length, 3);
  assert.equal(documentos.listar(db, { tipos: ['factura'] }).length, 2);
  assert.equal(documentos.listar(db, { tipos: ['factura'], estado: 'emitida' }).length, 1);
  assert.equal(documentos.listar(db, { desde: '2026-11-15' }).length, 2);
  assert.equal(documentos.listar(db, { texto: 'F2026-0001' }).length, 1);
  assert.equal(documentos.listar(db, { texto: 'empresa' }).length, 3);
});

test('listar devuelve base, último envío y filtra por estado de cobro', () => {
  const { db, borrador, emitir } = entorno();
  const pendiente = emitir('2026-11-10');
  const cobrada = emitir('2026-11-11');
  const borr = borrador('2026-11-12');
  require('../src/cobros').marcarCobrada(db, cobrada.id, {}, { hoy: '2026-11-28' });
  const envio = (id, estado) => db.prepare("INSERT INTO envios (documento_id, fecha, destinatario, asunto, cuerpo, estado) VALUES (?, '2026-11-20T10:00:00+01:00', 'a@b.es', 'x', 'y', ?)").run(id, estado);
  envio(pendiente.id, 'error'); envio(pendiente.id, 'ok'); envio(cobrada.id, 'error');
  const por = (id) => documentos.listar(db).find((d) => d.id === id);
  assert.equal(por(pendiente.id).base, 10000);
  assert.deepEqual([pendiente, cobrada, borr].map((d) => por(d.id).ultimo_envio), ['ok', 'error', null]); // el último por id
  assert.deepEqual(documentos.listar(db, { estado_cobro: 'cobrada' }).map((d) => d.id), [cobrada.id]);
  const sinCobrar = ['pendiente', 'vencida'].flatMap((estado_cobro) => documentos.listar(db, { estado_cobro }).map((d) => d.id)); // cuál de las dos depende de la fecha de hoy
  assert.deepEqual(sinCobrar, [pendiente.id]);
});

test('el descuento por pronto pago y la dirección de entrega se guardan, se emiten y se copian al duplicar', () => {
  const { db, borrador } = entorno();
  const b = borrador('2026-11-10', { descuento_pp_pct: 10, direccion_entrega: '  Calle Sol 5, Sevilla ' });
  assert.deepEqual([b.descuento_pp_pct, b.direccion_entrega, b.base, b.cuota_iva, b.retencion, b.total], [10, 'Calle Sol 5, Sevilla', 9000, 1890, 1350, 9540]);
  const e = documentos.emitir(db, b.id, { hoy: '2030-01-01' });
  assert.deepEqual([e.base, e.total, e.desglose[0].base], [9000, 9540, 9000]);
  const copia = documentos.crearBorradorDesde(db, e.id);
  assert.deepEqual([copia.descuento_pp_pct, copia.direccion_entrega, copia.total], [10, 'Calle Sol 5, Sevilla', 9540]);
  assert.deepEqual(documentos.nuevo(db, 'factura'), { ...documentos.nuevo(db, 'factura'), direccion_entrega: '', descuento_pp_pct: 0 });
  assert.throws(() => borrador('2026-11-10', { descuento_pp_pct: 101 }), /pronto pago/);
});

test('formato de numeración: series.actualizar cambia el formato y el contador; rechaza un siguiente número repetido', () => {
  const { db, emitir } = entorno();
  const hoy = { hoy: '2026-11-10' };
  emitir('2026-11-01'); emitir('2026-11-02');
  const serie = series.listar(db, hoy)[0];
  assert.deepEqual([serie.formato, serie.ultimo], ['{PREFIJO}{AAAA}-{N:4}', 2]);
  assert.throws(() => series.actualizar(db, serie.id, { formato: serie.formato, ultimo: 1 }, hoy), /F2026-0002.*ya existe/);
  assert.deepEqual(series.listar(db, hoy)[0], serie); // sin cambios tras el rechazo
  assert.throws(() => series.actualizar(db, serie.id, { formato: '{N:4}', ultimo: 1 }, hoy), /año/);
  assert.throws(() => series.actualizar(db, serie.id, { formato: serie.formato, ultimo: -1 }, hoy), /último número/);
  assert.throws(() => series.actualizar(db, 999, { formato: serie.formato, ultimo: 1 }, hoy), /no existe/);

  series.actualizar(db, serie.id, { formato: '{PREFIJO}-{AA}/{N:3}', ultimo: 5 }, hoy);
  assert.equal(series.listar(db, hoy)[0].ultimo, 5);
  assert.equal(emitir('2026-11-10').numero, 'F-26/006');
  assert.equal(series.listar(db, { hoy: '2027-01-05' })[0].ultimo, 0); // el contador es por año
});

test('series: crear y actualizar rechazan formatos que puedan chocar con otra serie; emitir avisa si el número ya existe', () => {
  const { db, emitir } = entorno();
  const hoy = { hoy: '2026-11-10' };
  const fa = series.listar(db, hoy).find((s) => s.prefijo === 'F');
  const b = series.crear(db, { tipo: 'factura', prefijo: 'B', nombre: 'Serie B' }, hoy); // F2026-0001 y B2026-0001 no chocan
  series.actualizar(db, b.id, { formato: '{AAAA}-{N:4}', ultimo: 0 }, hoy);
  assert.throws(() => series.actualizar(db, fa.id, { formato: '{AAAA}-{N:4}', ultimo: 0 }, hoy), /mismos números.*Serie B/);
  assert.throws(() => series.actualizar(db, fa.id, { formato: '{AAAA}-{N:3}', ultimo: 0 }, hoy), /mismos números.*Serie B/); // 2026-1000 cabe en los dos
  series.actualizar(db, fa.id, { formato: '{PREFIJO}{AAAA}/{N:3}', ultimo: 0 }, hoy);
  series.actualizar(db, b.id, { formato: 'C{AAAA}-{N:4}', ultimo: 0 }, hoy); // otra serie con la C literal...
  assert.throws(() => series.crear(db, { tipo: 'factura', prefijo: 'C', nombre: 'C' }, hoy), /mismos números.*Serie B/); // ...choca con el formato por defecto del prefijo C

  assert.throws(() => series.actualizar(db, b.id, { formato: 'F{AAAA}/{N:3}', ultimo: 0 }, hoy), /mismos números.*Facturas/);
});

test('emitir: si el número ya existe en otra serie, mensaje en español en vez del error de SQLite', () => {
  const { db, emitir } = entorno();
  const b = series.crear(db, { tipo: 'factura', prefijo: 'B', nombre: 'Serie B' }, { hoy: '2026-11-10' });
  emitir('2026-11-01'); // F2026-0001
  db.prepare("UPDATE series SET formato = 'F{AAAA}-{N:4}' WHERE id = ?").run(b.id); // saltándose la comprobación de series
  assert.throws(() => emitir('2026-11-02', { serie_id: b.id }), /El número F2026-0001 ya existe \(serie F\)\. Cambia el formato o el último número en Configuración → Series\./);
});

test('borrar: un documento emitido exige forzar; el borrador sigue igual', () => {
  const { db, borrador, emitir } = entorno();
  const f = emitir('2026-11-10');
  assert.throws(() => documentos.borrar(db, f.id, {}), /Este documento está emitido\. Para borrarlo hay que confirmarlo\./);
  assert.throws(() => documentos.borrar(db, f.id, { forzar: false }), /confirmarlo/);
  assert.ok(documentos.obtener(db, f.id));
  documentos.borrar(db, borrador('2026-11-11').id);
  assert.doesNotThrow(() => documentos.borrar(db, 99999, { forzar: true })); // inexistente: no hace nada
});

test('borrar forzado una factura emitida: quita cobros, envíos y registro; reutiliza el número; los triggers siguen activos', () => {
  const { db, emitir } = entorno();
  const f1 = emitir('2026-11-10');
  const f2 = emitir('2026-11-11');
  db.prepare("INSERT INTO cobros (documento_id, fecha, importe, metodo) VALUES (?, '2026-11-12', 500, 'efectivo')").run(f2.id);
  db.prepare("INSERT INTO envios (documento_id, fecha, destinatario, asunto, cuerpo, estado) VALUES (?, '2026-11-12', 'a@b.es', 'x', 'y', 'ok')").run(f2.id);
  const cuenta = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE documento_id = ?`).get(f2.id).n;
  assert.deepEqual(['cobros', 'envios', 'registros_facturacion', 'lineas'].map(cuenta), [1, 1, 1, 1]);

  documentos.borrar(db, f2.id, { forzar: true });
  assert.equal(documentos.obtener(db, f2.id), null);
  assert.deepEqual(['cobros', 'envios', 'registros_facturacion', 'lineas'].map(cuenta), [0, 0, 0, 0]);
  assert.equal(db.prepare('SELECT ultimo FROM contadores WHERE serie_id = ?').get(f2.serie_id).ultimo, 1);
  const f2bis = emitir('2026-11-11');
  assert.equal(f2bis.numero, 'F2026-0002'); // el número se reutiliza

  // No era el último: el contador no baja.
  emitir('2026-11-12');
  documentos.borrar(db, f1.id, { forzar: true });
  assert.equal(db.prepare('SELECT ultimo FROM contadores WHERE serie_id = ?').get(f1.serie_id).ultimo, 3);

  // Los triggers se recrearon: un borrado normal de otra emitida sigue fallando, y también el SQL directo.
  assert.throws(() => documentos.borrar(db, f2bis.id), /confirmarlo/);
  assert.throws(() => db.prepare('DELETE FROM documentos WHERE id = ?').run(f2bis.id), /no se puede borrar/);
  assert.throws(() => db.prepare('DELETE FROM lineas WHERE documento_id = ?').run(f2bis.id), /no se puede modificar/);
  assert.throws(() => db.prepare('DELETE FROM registros_facturacion').run(), /inalterables/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger'").get().n, 7);
});

test('borrar forzado: si algo falla se deshace todo, incluido el cambio de triggers', () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-10');
  db.prepare("INSERT INTO documentos (tipo, serie_id, fecha_emision, cliente_id, origen_id, estado, numero) VALUES ('presupuesto', 3, '2026-11-11', ?, ?, 'emitida', 'X')").run(f.cliente_id, f.id);
  assert.throws(() => documentos.borrar(db, f.id, { forzar: true }), /Borra antes la presupuesto X/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registros_facturacion').get().n, 1);
  assert.throws(() => db.prepare('DELETE FROM documentos WHERE id = ?').run(f.id), /no se puede borrar/);
});

test('borrar forzado se rechaza si una rectificativa referencia la factura', () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-10');
  const r = documentos.rectificar(db, f.id);
  assert.throws(() => documentos.borrar(db, f.id, { forzar: true }), /Borra antes la rectificativa \(en borrador\)\./);
  const re = documentos.emitir(db, documentos.guardar(db, { ...r, motivo: 'Error de precio' }).id, { hoy: '2030-01-01' });
  assert.throws(() => documentos.borrar(db, f.id, { forzar: true }), new RegExp(`Borra antes la rectificativa ${re.numero}\\.`));
  documentos.borrar(db, re.id, { forzar: true });
  documentos.borrar(db, f.id, { forzar: true });
  assert.equal(documentos.obtener(db, f.id), null);
});

test('anular deja la factura a cero aunque el recargo de equivalencia del cliente haya cambiado', () => {
  const { db, cliente, emitir } = entorno();
  const f = emitir('2026-11-01');
  clientes.guardar(db, { ...cliente, recargo_equivalencia: true });
  assert.equal(documentos.anular(db, f.id, 'Error', { hoy: '2026-11-02' }).total, -f.total);
});

test('no se puede rectificar más de lo facturado', () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-01');
  const olvidada = documentos.guardar(db, { ...documentos.rectificar(db, f.id, { hoy: '2026-11-02' }), motivo: 'Error' });
  documentos.anular(db, f.id, 'Error', { hoy: '2026-11-02' });
  assert.throws(() => documentos.emitir(db, olvidada.id, { hoy: '2026-11-03' }), /resta más/);
});

test('tras anular la factura se puede volver a facturar el presupuesto y los albaranes', () => {
  const { db, emitir } = entorno();
  const p = emitir('2026-11-01', {}, 'presupuesto');
  const f = documentos.emitir(db, documentos.convertir(db, p.id, { hoy: '2026-11-02' }).id, { hoy: '2026-11-02' });
  assert.throws(() => documentos.convertir(db, p.id), /Ya existe la factura/);
  documentos.anular(db, f.id, 'Error', { hoy: '2026-11-02' });
  assert.ok(documentos.convertir(db, p.id, { hoy: '2026-11-03' }).id);
  const a = emitir('2026-11-01', {}, 'albaran');
  const g = documentos.emitir(db, documentos.facturarAlbaranes(db, [a.id], { hoy: '2026-11-03' }).id, { hoy: '2026-11-03' });
  documentos.anular(db, g.id, 'Error', { hoy: '2026-11-03' });
  assert.equal(documentos.obtener(db, a.id).factura_id, null);
  assert.deepEqual(documentos.obtener(db, g.id).albaranes.map((x) => x.id), [a.id]); // el PDF de la anulada sigue citando su albarán
  assert.ok(documentos.facturarAlbaranes(db, [a.id]).id);
});

test('listar busca por número, cliente, concepto e importe, sin distinguir tildes', () => {
  const { db, borrador, emitir } = entorno();
  const f = emitir('2026-11-01', { irpf_pct: 0, lineas: [{ descripcion: 'Reparación de tubería', cantidad: 1, precio_unitario: 102030, tipo_iva: 21 }] }); // 1.234,56 €
  borrador('2026-11-02');
  const ids = (texto) => documentos.listar(db, { texto }).map((d) => d.id);
  for (const texto of ['reparacion', 'TUBERÍA', 'f2026-0001', '1.234,56', '1234,56', '1234', '1.234,56 €']) assert.deepEqual(ids(texto), [f.id], texto);
  assert.equal(ids('empresa').length, 2);
  assert.deepEqual(ids('1.234,57'), []);
});

test('los albaranes en borrador no salen como pendientes de facturar', () => {
  const { db, borrador, emitir } = entorno();
  borrador('2026-11-01', {}, 'albaran');
  const a = emitir('2026-11-01', {}, 'albaran');
  assert.deepEqual(documentos.listar(db, { tipos: ['albaran'], estado_albaran: 'pendiente' }).map((d) => d.id), [a.id]);
});

test('una factura nueva propone «Transferencia» solo si hay IBAN', () => {
  const { db } = entorno();
  assert.equal(documentos.nuevo(db, 'factura').forma_pago, '');
  const { emisor, defectos } = config.obtener(db);
  config.guardar(db, { emisor: { ...emisor, iban: 'ES9121000418450200051332' }, defectos });
  assert.equal(documentos.nuevo(db, 'factura').forma_pago, 'Transferencia');
});
