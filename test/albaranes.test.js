const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const clientes = require('../src/clientes');
const documentos = require('../src/documentos');
const informes = require('../src/informes');
const cobros = require('../src/cobros');
const inicio = require('../src/inicio');

test('numeración A2026-0001, cliente sin NIF y sin registro Verifactu', () => {
  const { db, borrador, emitir } = entorno();
  const sinNif = clientes.guardar(db, { nombre: 'Particular' });
  const a = documentos.emitir(db, borrador('2026-11-01', { cliente_id: sinNif.id }, 'albaran').id);
  assert.equal(a.numero, 'A2026-0001');
  assert.equal(emitir('2026-11-02', {}, 'albaran').numero, 'A2026-0002');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registros_facturacion').get().n, 0);
});

test('facturar 2 albaranes del mismo cliente: un borrador con ambas líneas y enlaces', () => {
  const { db, emitir } = entorno();
  const a1 = emitir('2026-11-01', { notas: 'Entrega en almacén' }, 'albaran');
  const a2 = emitir('2026-11-02', {}, 'albaran');
  const f = documentos.facturarAlbaranes(db, [a2.id, a1.id]);
  assert.equal(f.tipo, 'factura');
  assert.equal(f.estado, 'borrador');
  assert.equal(f.lineas.length, 2);
  assert.deepEqual(f.lineas.map((l) => l.albaran_id), [a1.id, a2.id]);
  // se conserva al re-guardar el borrador; una línea añadida a mano va sin albarán
  const g = documentos.guardar(db, { ...f, lineas: [...f.lineas, { descripcion: 'Extra', cantidad: 1, precio_unitario: 100, tipo_iva: 21 }] });
  assert.deepEqual(g.lineas.map((l) => l.albaran_id), [a1.id, a2.id, null]);
  assert.deepEqual(documentos.crearBorradorDesde(db, g.id).lineas.map((l) => l.albaran_id), [null, null, null]); // duplicar no arrastra albaranes
  assert.equal(f.base, 20000);
  assert.equal(f.total, 20000 + 4200 - 3000);
  assert.equal(f.notas, 'Albaranes: A2026-0001, A2026-0002\nEntrega en almacén');
  for (const id of [a1.id, a2.id]) assert.equal(documentos.obtener(db, id).factura_id, f.id);
  assert.equal(documentos.obtener(db, a1.id).factura_numero, null);
  assert.deepEqual(documentos.listar(db, { tipos: ['albaran'], estado_albaran: 'pendiente' }), []);
  assert.equal(documentos.listar(db, { tipos: ['albaran'], estado_albaran: 'facturado' }).length, 2);
});

test('rechazos: lista vacía, borrador, ya facturado, otro cliente, otro IRPF', () => {
  const { db, borrador, emitir } = entorno();
  const a1 = emitir('2026-11-01', {}, 'albaran');
  assert.throws(() => documentos.facturarAlbaranes(db, []), /al menos un albarán/);
  assert.throws(() => documentos.facturarAlbaranes(db, [borrador('2026-11-01', {}, 'albaran').id]), /borrador/);
  assert.throws(() => documentos.facturarAlbaranes(db, [emitir('2026-11-01', {}, 'factura').id]), /no es un albarán/);

  const otro = clientes.guardar(db, { nombre: 'Otra SL', nif: 'A58818501' });
  const a2 = emitir('2026-11-02', { cliente_id: otro.id }, 'albaran');
  assert.throws(() => documentos.facturarAlbaranes(db, [a1.id, a2.id]), /otro cliente/);
  const a3 = emitir('2026-11-03', { irpf_pct: 7 }, 'albaran');
  assert.throws(() => documentos.facturarAlbaranes(db, [a1.id, a3.id]), /régimen o IRPF/);
  assert.equal(documentos.obtener(db, a1.id).factura_id, null);

  documentos.facturarAlbaranes(db, [a1.id]);
  assert.throws(() => documentos.facturarAlbaranes(db, [a1.id]), /A2026-0001 ya está facturado/);
});

test('borrar el borrador devuelve los albaranes a pendiente; emitir la factura los deja facturados', () => {
  const { db, emitir } = entorno();
  const a = emitir('2026-11-01', {}, 'albaran');
  const f = documentos.facturarAlbaranes(db, [a.id]);
  documentos.borrar(db, f.id);
  assert.equal(documentos.obtener(db, a.id).factura_id, null);

  const f2 = documentos.facturarAlbaranes(db, [a.id]);
  const emitida = documentos.emitir(db, f2.id, { hoy: '2030-01-01' });
  assert.equal(documentos.obtener(db, a.id).factura_numero, emitida.numero);
  assert.throws(() => documentos.borrar(db, f2.id), /confirmarlo/);
  assert.throws(() => db.prepare('DELETE FROM documentos WHERE id = ?').run(f2.id), /no se puede borrar/);
  assert.equal(documentos.obtener(db, a.id).factura_id, f2.id);
});

test('duplicar un albarán facturado da uno pendiente', () => {
  const { db, emitir } = entorno();
  const a = emitir('2026-11-01', {}, 'albaran');
  documentos.facturarAlbaranes(db, [a.id]);
  assert.equal(documentos.crearBorradorDesde(db, a.id).factura_id, null);
});

test('un albarán emitido no cuenta en libro de emitidas, cobros pendientes ni inicio', () => {
  const { db, emitir } = entorno();
  emitir('2026-11-01', {}, 'albaran');
  assert.equal(informes.libroEmitidas(db, { desde: '2026-01-01', hasta: '2026-12-31' }).filas.length, 0);
  assert.equal(cobros.pendientes(db, { hoy: '2026-11-28' }).facturas.length, 0);
  assert.equal(inicio.resumen(db, { hoy: '2026-11-28' }).facturado_mes, 0);
});

test('la factura copia dirección de entrega y descuento del albarán más antiguo, y obtener devuelve sus albaranes', () => {
  const { db, emitir } = entorno();
  const a2 = emitir('2026-11-02', { direccion_entrega: 'Otra calle', descuento_pp_pct: 5 }, 'albaran');
  const a1 = emitir('2026-11-01', { direccion_entrega: 'Calle Sol 5', descuento_pp_pct: 5 }, 'albaran');
  const f = documentos.facturarAlbaranes(db, [a2.id, a1.id]);
  assert.deepEqual([f.direccion_entrega, f.descuento_pp_pct, f.base], ['Calle Sol 5', 5, 19000]);
  assert.deepEqual(documentos.obtener(db, f.id).albaranes, [a1, a2].map((a) => ({ id: a.id, numero: a.numero, fecha_emision: a.fecha_emision })));
  assert.deepEqual(documentos.obtener(db, a1.id).albaranes, []);
  const a3 = emitir('2026-11-03', { descuento_pp_pct: 2 }, 'albaran');
  const a4 = emitir('2026-11-03', {}, 'albaran');
  assert.throws(() => documentos.facturarAlbaranes(db, [a3.id, a4.id]), /distinto descuento por pronto pago/);
});

test('borrar forzado un albarán (reutiliza su número) y una factura enlazada (los albaranes vuelven a pendiente)', () => {
  const { db, emitir } = entorno();
  const a1 = emitir('2026-11-01', {}, 'albaran');
  const a2 = emitir('2026-11-02', {}, 'albaran');
  assert.throws(() => documentos.borrar(db, a2.id), /confirmarlo/);
  documentos.borrar(db, a2.id, { forzar: true });
  assert.equal(emitir('2026-11-02', {}, 'albaran').numero, 'A2026-0002');

  const f = documentos.emitir(db, documentos.facturarAlbaranes(db, [a1.id]).id, { hoy: '2030-01-01' });
  assert.equal(documentos.obtener(db, a1.id).factura_id, f.id);
  documentos.borrar(db, f.id, { forzar: true });
  assert.equal(documentos.obtener(db, a1.id).factura_id, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registros_facturacion').get().n, 0);
});
