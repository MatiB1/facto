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
  assert.throws(() => documentos.emitir(db, antigua.id, { hoy: '2030-01-01' }), /anterior a la de la última/);
  assert.equal(documentos.obtener(db, antigua.id).estado, 'borrador');
  assert.equal(emitir('2026-11-10').numero, 'F2026-0002'); // mismo día vale y no hay hueco
});

test('no se emite con fecha futura ni sin líneas ni con NIF de cliente inválido', () => {
  const { db, cliente, borrador } = entorno();
  assert.throws(() => documentos.emitir(db, borrador('2026-11-10').id, { hoy: '2026-11-09' }), /futura/);
  assert.throws(() => documentos.emitir(db, borrador('2026-11-10', { lineas: [] }).id, { hoy: '2030-01-01' }), /al menos una línea/);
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
  assert.throws(() => documentos.borrar(db, f.id), /Solo se pueden borrar los borradores/);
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
