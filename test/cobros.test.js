const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const documentos = require('../src/documentos');
const cobros = require('../src/cobros');
const inicio = require('../src/inicio');

const EMIT = { hoy: '2030-01-01' };
// Factura de 100,00 € + 21 % - 15 % IRPF = 106,00 €, vence 30 días después de la emisión.
const factura = (e, fecha = '2026-11-01') => documentos.emitir(e.db, e.borrador(fecha).id, EMIT);

test('estado de cobro: pendiente, vencida (frontera del día), parcial y cobrada', () => {
  const e = entorno();
  const f = factura(e); // vence 2026-12-01
  const estado = (hoy) => cobros.resumen(e.db, f.id, hoy).estado_cobro;
  assert.equal(estado('2026-11-15'), 'pendiente');
  assert.equal(estado('2026-12-01'), 'pendiente'); // el día del vencimiento aún no está vencida
  assert.equal(estado('2026-12-02'), 'vencida');
  cobros.registrar(e.db, { documento_id: f.id, fecha: '2026-12-05', importe: 1000, metodo: 'bizum' }, { hoy: '2026-12-05' });
  assert.equal(estado('2026-12-01'), 'parcial');
  assert.equal(estado('2026-12-05'), 'vencida'); // cobrar una parte no quita que lo demás esté vencido
  assert.equal(cobros.resumen(e.db, f.id, '2026-12-05').pendiente, 9600);
  cobros.registrar(e.db, { documento_id: f.id, fecha: '2026-12-06', importe: 9600, metodo: 'efectivo' }, { hoy: '2026-12-06' });
  assert.equal(estado('2027-06-01'), 'cobrada');
});

test('validaciones de cobros y "marcar como cobrada"', () => {
  const e = entorno();
  const f = factura(e);
  const pago = (extra) => () => cobros.registrar(e.db, { documento_id: f.id, fecha: '2026-11-10', importe: 100, metodo: 'tarjeta', ...extra });
  assert.throws(pago({ importe: 0 }), /mayor que cero/);
  assert.throws(pago({ importe: 1.5 }), /mayor que cero/);
  assert.throws(pago({ importe: 10601 }), /supera lo pendiente/);
  assert.throws(pago({ metodo: 'cheque' }), /Método/);
  assert.throws(pago({ fecha: '2026-13-01' }), /fecha/);
  const borrador = e.borrador('2026-11-02');
  assert.throws(() => cobros.registrar(e.db, { documento_id: borrador.id, fecha: '2026-11-10', importe: 1, metodo: 'efectivo' }), /facturas emitidas/);
  pago({ importe: 600 })();
  const r = cobros.marcarCobrada(e.db, f.id, { fecha: '2026-11-11' });
  assert.equal(r.resumen.estado_cobro, 'cobrada');
  assert.deepEqual(cobros.listar(e.db, f.id).map((c) => c.importe), [600, 10000]);
  assert.throws(() => cobros.marcarCobrada(e.db, f.id), /ya está cobrada/);
  assert.equal(cobros.borrar(e.db, cobros.listar(e.db, f.id)[1].id, { hoy: '2026-11-11' }).estado_cobro, 'parcial');
});

test('una rectificativa reduce lo pendiente de la factura', () => {
  const e = entorno();
  const f = factura(e);
  const rect = documentos.guardar(e.db, { ...documentos.rectificar(e.db, f.id, { hoy: '2026-11-05' }), tipo_rectificativa: 'R1', motivo: 'Anulación total' });
  documentos.emitir(e.db, rect.id, EMIT);
  const r = cobros.resumen(e.db, f.id, '2026-12-31');
  assert.deepEqual([r.total, r.pendiente, r.estado_cobro], [0, 0, 'anulada']); // 106,00 - 106,00
});

test('anular emite una rectificativa por el total en negativo y la factura pasa a anulada', () => {
  const e = entorno();
  const f = factura(e);
  assert.throws(() => documentos.anular(e.db, f.id, ' ', { hoy: '2026-11-05' }), /motivo/);
  const r = documentos.anular(e.db, f.id, 'Pedido duplicado', { hoy: '2026-11-05' });
  assert.deepEqual([r.tipo, r.estado, r.tipo_rectificativa, r.rectifica_id, r.total], ['rectificativa', 'emitida', 'R1', f.id, -f.total]);
  assert.equal(r.motivo, 'Pedido duplicado');
  assert.equal(cobros.resumen(e.db, f.id, '2026-12-31').estado_cobro, 'anulada');
  assert.equal(cobros.pendientes(e.db, { hoy: '2026-12-31' }).facturas.length, 0);
  assert.throws(() => documentos.anular(e.db, f.id, '', { hoy: '2026-11-05' }), /ya está anulada/);
});

test('anular falla con un borrador', () => {
  const e = entorno();
  assert.throws(() => documentos.anular(e.db, e.borrador('2026-11-01').id), /factura emitida/);
});

test('pendientes: solo lo no cobrado, vencidas primero y con totales', () => {
  const e = entorno();
  const a = factura(e, '2026-10-01'); // vence 31/10
  const b = factura(e, '2026-11-20'); // vence 20/12
  const c = factura(e, '2026-11-21');
  cobros.marcarCobrada(e.db, c.id, {}, { hoy: '2026-11-28' });
  cobros.registrar(e.db, { documento_id: b.id, fecha: '2026-11-28', importe: 600, metodo: 'efectivo' }, { hoy: '2026-11-28' });
  const p = cobros.pendientes(e.db, { hoy: '2026-11-28' });
  assert.deepEqual(p.facturas.map((f) => [f.id, f.estado_cobro]), [[a.id, 'vencida'], [b.id, 'parcial']]);
  assert.equal(p.total_pendiente, 10600 + 10000);
  assert.equal(p.total_vencido, 10600);
});

test('rectificar: borrador en negativo, serie R, enlazado; solo facturas emitidas', () => {
  const e = entorno();
  const f = factura(e);
  const r = documentos.rectificar(e.db, f.id, { hoy: '2026-11-05' });
  assert.deepEqual([r.tipo, r.estado, r.rectifica_id, r.tipo_rectificativa, r.lineas[0].cantidad, r.total], ['rectificativa', 'borrador', f.id, 'R1', -1, -10600]);
  assert.equal(e.db.prepare('SELECT prefijo FROM series WHERE id = ?').get(r.serie_id).prefijo, 'R');
  assert.throws(() => documentos.rectificar(e.db, e.borrador('2026-11-06').id), /factura emitida/);
  const emitida = documentos.emitir(e.db, documentos.guardar(e.db, { ...r, motivo: 'Error' }).id, EMIT);
  assert.throws(() => documentos.rectificar(e.db, emitida.id), /factura emitida/); // una rectificativa no se rectifica
});

test('convertir presupuesto/proforma en factura y estado del presupuesto', () => {
  const e = entorno();
  const p = documentos.emitir(e.db, e.borrador('2026-11-01', {}, 'presupuesto').id);
  assert.equal(documentos.estadoPresupuesto(e.db, p.id, 'rechazado').estado_presupuesto, 'rechazado');
  const f = documentos.convertir(e.db, p.id, { hoy: '2026-11-10' });
  assert.deepEqual([f.tipo, f.estado, f.origen_id], ['factura', 'borrador', p.id]);
  assert.equal(documentos.obtener(e.db, p.id).estado_presupuesto, 'aceptado');
  assert.throws(() => documentos.convertir(e.db, p.id), /Ya existe la factura/);
  documentos.borrar(e.db, f.id);
  assert.doesNotThrow(() => documentos.convertir(e.db, p.id)); // si se borra el borrador se puede volver a convertir
  const pf = documentos.emitir(e.db, e.borrador('2026-11-02', {}, 'proforma').id);
  assert.equal(documentos.convertir(e.db, pf.id).tipo, 'factura');
  assert.throws(() => documentos.convertir(e.db, e.borrador('2026-11-03', {}, 'presupuesto').id), /emitido/);
  assert.throws(() => documentos.estadoPresupuesto(e.db, pf.id, 'aceptado'), /presupuesto/);
});

test('listar incluye el estado de cobro de las facturas emitidas', () => {
  const e = entorno();
  const f = factura(e, '2026-01-05'); // vence en febrero: vencida con cualquier "hoy" posterior
  e.borrador('2026-11-02');
  const filas = documentos.listar(e.db, { tipos: ['factura'] });
  assert.equal(filas.find((x) => x.id === f.id).estado_cobro, 'vencida'); // vence 01/12/2026 y hoy (real) es posterior
  assert.equal(filas.filter((x) => x.estado_cobro).length, 1);
});

test('inicio: facturado mes y trimestre, pendiente, vencidas y borradores de recurrentes', () => {
  const e = entorno();
  factura(e, '2026-07-01'); // trimestre 3
  factura(e, '2026-10-05'); // trimestre 4, mes 10
  factura(e, '2026-11-03');
  factura(e, '2026-11-10');
  const r = inicio.resumen(e.db, { hoy: '2026-11-28' });
  assert.equal(r.facturado_mes, 2 * 10000);
  assert.equal(r.facturado_trimestre, 3 * 10000);
  assert.equal(r.pendiente_cobro, 4 * 10600);
  assert.deepEqual(r.vencidas, { cantidad: 2, importe: 2 * 10600 }); // las de 05/10 (vence 04/11) y 01/07
  assert.deepEqual(r.borradores_recurrentes, []);
  assert.deepEqual(r.meses.map((m) => m.total), [0, 0, 0, 0, 0, 0, 0, 10000, 0, 0, 10000, 2 * 10000]); // dic 2025 … nov 2026
  assert.equal(r.meses[0].mes, '2025-12');
  assert.deepEqual(inicio.trimestre('2026-02-15'), { desde: '2026-01-01', hasta: '2026-03-31' });
  assert.deepEqual(inicio.trimestre('2028-11-28'), { desde: '2028-10-01', hasta: '2028-12-31' });
});

test('inicio: año contra año pasado, cobrado del mes, IVA del trimestre, antigüedad y mejores clientes', () => {
  const e = entorno();
  factura(e, '2025-11-20'); // mismo periodo del año pasado; vencida hace más de 90 días
  factura(e, '2026-07-01'); // vence 31/07: más de 90 días
  factura(e, '2026-10-05'); // vence 04/11: 24 días
  factura(e, '2026-11-03'); // sin vencer
  const cobrada = factura(e, '2026-11-10');
  cobros.marcarCobrada(e.db, cobrada.id, { fecha: '2026-11-15' }, { hoy: '2026-11-15' });
  const r = inicio.resumen(e.db, { hoy: '2026-11-28' });
  assert.equal(r.facturado_anio, 4 * 10000);
  assert.equal(r.facturado_anio_anterior, 10000);
  assert.equal(r.cobrado_mes, 10600);
  assert.equal(r.iva_trimestre, 3 * 2100);
  assert.deepEqual(r.antiguedad, { sin_vencer: 10600, hasta_30: 10600, hasta_90: 0, mas_90: 2 * 10600 });
  assert.equal(r.mejores_clientes.length, 1);
  assert.equal(r.mejores_clientes[0].total, 4 * 10000);
});

test('una factura cobrada y luego anulada muestra lo que hay que devolver', () => {
  const e = entorno();
  const f = factura(e);
  cobros.marcarCobrada(e.db, f.id, { fecha: '2026-11-03' }, { hoy: '2026-11-03' });
  assert.equal(cobros.resumen(e.db, f.id).a_devolver, 0);
  documentos.anular(e.db, f.id, 'Devolución', { hoy: '2026-11-05' });
  assert.equal(cobros.resumen(e.db, f.id).a_devolver, f.total);
});

test('una vencida cobrada en parte cuenta como vencida también en Inicio y en el listado', () => {
  const e = entorno();
  const f = factura(e, '2026-01-10');
  cobros.registrar(e.db, { documento_id: f.id, fecha: '2026-01-12', importe: 100, metodo: 'bizum' }, { hoy: '2026-01-12' });
  const r = inicio.resumen(e.db, { hoy: '2026-11-28' });
  assert.deepEqual(r.vencidas, { cantidad: 1, importe: f.total - 100 });
  assert.equal(r.antiguedad.mas_90, r.vencidas.importe);
  assert.equal(documentos.listar(e.db, { tipos: ['factura'], estado_cobro: 'vencida' }).length, 1);
});
