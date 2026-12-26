const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const clientes = require('../src/clientes');
const documentos = require('../src/documentos');
const mail = require('../src/mail');
const rec = require('../src/recurrentes');

const cifrado = { cifrar: (s) => s, descifrar: (s) => s };
const enviados = [];
const deps = { cifrado, generarPdf: async () => Buffer.from('%PDF'), crearTransporte: () => ({ sendMail: async (m) => { enviados.push(m); } }) };

function datos(e, extra = {}) {
  return {
    nombre: 'Mantenimiento web', cliente_id: e.cliente.id, serie_id: e.db.prepare("SELECT id FROM series WHERE tipo = 'factura'").get().id,
    periodicidad: 'mensual', dia_del_mes: 5, fecha_inicio: '2026-09-05', modo: 'borrador',
    plantilla: { irpf_pct: 15, notas: 'Servicio de {periodo}', lineas: [{ descripcion: 'Mantenimiento de {mes} de {año}', cantidad: 1, precio_unitario: 5000, tipo_iva: 21 }] },
    ...extra,
  };
}

test('siguienteFecha: fin de mes, febrero bisiesto, trimestral, semestral, anual y cambio de año', () => {
  const s = rec.siguienteFecha;
  assert.equal(s('2026-01-31', 'mensual', 31), '2026-02-28');
  assert.equal(s('2026-02-28', 'mensual', 31), '2026-03-31'); // vuelve al día 31 cuando el mes lo permite
  assert.equal(s('2026-03-31', 'mensual', 31), '2026-04-30');
  assert.equal(s('2028-01-31', 'mensual', 31), '2028-02-29');
  assert.equal(s('2026-12-15', 'mensual', 15), '2027-01-15');
  assert.equal(s('2026-11-15', 'trimestral', 15), '2027-02-15');
  assert.equal(s('2026-11-30', 'trimestral', 30), '2027-02-28');
  assert.equal(s('2026-08-31', 'semestral', 31), '2027-02-28');
  assert.equal(s('2028-02-29', 'anual', 29), '2029-02-28');
  assert.equal(s('2031-02-28', 'anual', 29), '2032-02-29');
  assert.equal(s('2026-11-28', 'anual', 28), '2027-11-28');
});

test('primeraFecha: primer día del calendario no anterior al inicio', () => {
  assert.equal(rec.primeraFecha('2026-11-10', 15), '2026-11-15');
  assert.equal(rec.primeraFecha('2026-11-15', 15), '2026-11-15');
  assert.equal(rec.primeraFecha('2026-11-20', 15), '2026-12-15');
  assert.equal(rec.primeraFecha('2026-12-20', 15), '2027-01-15');
  assert.equal(rec.primeraFecha('2026-02-01', 31), '2026-02-28');
});

test('variables {mes} {año} {periodo}', () => {
  assert.equal(rec.nombrePeriodo('2026-11-05', 'mensual'), 'noviembre 2026');
  assert.equal(rec.nombrePeriodo('2026-10-05', 'trimestral'), 'octubre a diciembre 2026');
  assert.equal(rec.nombrePeriodo('2026-11-05', 'trimestral'), 'noviembre 2026 a enero 2027');
  assert.equal(rec.nombrePeriodo('2026-01-05', 'anual'), 'enero a diciembre 2026');
  assert.equal(rec.sustituir('{mes}/{año}: {periodo} {otra}', '2026-03-05', 'mensual'), 'marzo/2026: marzo 2026 {otra}');
});

test('ejecutar genera todos los periodos atrasados y es idempotente', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e));
  assert.equal(r.proxima_fecha, '2026-09-05');
  const primera = await rec.ejecutar(e.db, deps, { hoy: '2026-11-28' });
  assert.equal(primera.generadas.length, 3); // septiembre, octubre y noviembre
  assert.equal(rec.obtener(e.db, r.id).proxima_fecha, '2026-12-05');
  const docs = documentos.listar(e.db).reverse().map((d) => documentos.obtener(e.db, d.id));
  assert.deepEqual(docs.map((d) => d.notas), ['Servicio de septiembre 2026', 'Servicio de octubre 2026', 'Servicio de noviembre 2026']);
  assert.equal(docs[1].lineas[0].descripcion, 'Mantenimiento de octubre de 2026');
  assert.ok(docs.every((d) => d.estado === 'borrador' && d.recurrente_id === r.id && d.fecha_emision === '2026-11-28' && d.fecha_vencimiento === '2026-12-28'));
  const segunda = await rec.ejecutar(e.db, deps, { hoy: '2026-11-28' });
  assert.deepEqual(segunda, { generadas: [], errores: [] });
  assert.equal(documentos.listar(e.db).length, 3);
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-12-05' })).generadas.length, 1); // llega el día
});

test('modo emitir: numeración correlativa y envío por email; sin email queda como error', async () => {
  const e = entorno();
  mail.guardarSmtp(e.db, { host: 'smtp.example.com', port: 587, seguridad: 'starttls', usuario: '', remitente: 'ana@example.com' }, cifrado);
  const conEmail = clientes.guardar(e.db, { nombre: 'Con email', nif: '12345678Z', email: 'cliente@example.com' });
  const sinEmail = clientes.guardar(e.db, { nombre: 'Sin email', nif: 'A58818501' });
  rec.guardar(e.db, datos(e, { nombre: 'A', cliente_id: conEmail.id, modo: 'emitir', enviar_email: true, fecha_inicio: '2026-11-05' }));
  rec.guardar(e.db, datos(e, { nombre: 'B', cliente_id: sinEmail.id, modo: 'emitir', enviar_email: true, fecha_inicio: '2026-11-05' }));
  const r = await rec.ejecutar(e.db, deps, { hoy: '2026-11-28' });
  assert.deepEqual(r.generadas.map((g) => g.numero), ['F2026-0001', 'F2026-0002']);
  assert.deepEqual(enviados.map((m) => m.to), ['cliente@example.com']);
  assert.deepEqual(mail.fallidos(e.db).map((f) => [f.numero, f.error]), [['F2026-0002', 'El cliente no tiene un email válido.']]);
  assert.equal(e.db.prepare("SELECT estado FROM documentos WHERE numero = 'F2026-0001'").get().estado, 'emitida');
});

test('un fallo no pierde nada ni bloquea a las demás; se reintenta al corregirlo', async () => {
  const e = entorno();
  const sinNif = clientes.guardar(e.db, { nombre: 'Sin NIF' });
  const mala = rec.guardar(e.db, datos(e, { nombre: 'Mala', cliente_id: sinNif.id, modo: 'emitir' }));
  const buena = rec.guardar(e.db, datos(e, { nombre: 'Buena' }));
  const r = await rec.ejecutar(e.db, deps, { hoy: '2026-09-10' });
  assert.deepEqual(r.generadas.map((g) => g.recurrente_id), [buena.id]);
  assert.match(r.errores[0].error, /identificación fiscal/);
  assert.equal(rec.obtener(e.db, mala.id).proxima_fecha, '2026-09-05'); // no avanza
  assert.match(rec.obtener(e.db, mala.id).ultimo_error, /identificación/);
  assert.equal(documentos.listar(e.db).length, 1); // la transacción fallida no dejó borradores sueltos
  clientes.guardar(e.db, { ...sinNif, nif: '12345678Z' });
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-09-10' })).generadas.length, 1);
  assert.equal(rec.obtener(e.db, mala.id).ultimo_error, null);
});

test('fecha de fin: genera hasta ella y se desactiva; pausar impide generar', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_fin: '2026-10-31' }));
  const g = await rec.ejecutar(e.db, deps, { hoy: '2026-12-31' });
  assert.equal(g.generadas.length, 2);
  assert.equal(rec.obtener(e.db, r.id).activa, false);
  const p = rec.guardar(e.db, datos(e, { nombre: 'P' }));
  rec.activar(e.db, p.id, false);
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-12-31' })).generadas.length, 0);
});

test('demasiados periodos atrasados: no genera y avisa', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_inicio: '2020-01-05' }));
  const res = await rec.ejecutar(e.db, deps, { hoy: '2026-11-28' });
  assert.equal(res.generadas.length, 0);
  assert.match(res.errores[0].error, /más de 12 periodos/);
  assert.equal(documentos.listar(e.db).length, 0);
  assert.ok(rec.obtener(e.db, r.id).ultimo_error);
});

test('generarAhora crea el próximo periodo aunque no toque y avanza la fecha', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_inicio: '2027-03-05' }));
  const doc = await rec.generarAhora(e.db, r.id, deps, { hoy: '2026-11-28' });
  assert.equal(doc.notas, 'Servicio de marzo 2027');
  assert.equal(rec.obtener(e.db, r.id).proxima_fecha, '2027-04-05');
});

test('editar conserva la próxima fecha salvo que cambie el calendario; validaciones', () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e));
  e.db.prepare("UPDATE recurrentes SET proxima_fecha = '2026-12-05' WHERE id = ?").run(r.id);
  assert.equal(rec.guardar(e.db, { ...datos(e), id: r.id, nombre: 'Otro nombre' }).proxima_fecha, '2026-12-05');
  assert.equal(rec.guardar(e.db, { ...datos(e, { dia_del_mes: 20 }), id: r.id }).proxima_fecha, '2026-12-20'); // conserva el mes: no vuelve a facturar lo ya generado
  const serieP = e.db.prepare("SELECT id FROM series WHERE tipo = 'presupuesto'").get().id;
  assert.throws(() => rec.guardar(e.db, datos(e, { serie_id: serieP })), /serie de facturas/);
  assert.throws(() => rec.guardar(e.db, datos(e, { dia_del_mes: 32 })), /día del mes/);
  assert.throws(() => rec.guardar(e.db, datos(e, { periodicidad: 'semanal' })), /Periodicidad/);
  assert.throws(() => rec.guardar(e.db, datos(e, { fecha_fin: '2026-01-01' })), /fecha de fin/);
  assert.throws(() => rec.guardar(e.db, datos(e, { plantilla: { lineas: [] } })), /al menos un concepto/);
  assert.throws(() => rec.guardar(e.db, datos(e, { plantilla: { lineas: [{ descripcion: 'x', cantidad: 1, precio_unitario: 1.5, tipo_iva: 21 }] } })), /precio válido/);
  rec.borrar(e.db, r.id);
  assert.equal(rec.listar(e.db).length, 0);
});

test('la plantilla guarda dirección de entrega y descuento por pronto pago, y los documentos generados los llevan', async () => {
  const e = entorno();
  const p = { irpf_pct: 0, direccion_entrega: '  Calle Sol 5, Sevilla ', descuento_pp_pct: 10, lineas: [{ descripcion: 'Servicio', cantidad: 1, precio_unitario: 10000, tipo_iva: 21 }] };
  const r = rec.guardar(e.db, datos(e, { plantilla: p }));
  assert.deepEqual([r.plantilla.direccion_entrega, r.plantilla.descuento_pp_pct], ['Calle Sol 5, Sevilla', 10]);
  const doc = await rec.generarAhora(e.db, r.id, deps, { hoy: '2026-11-28' });
  assert.deepEqual([doc.direccion_entrega, doc.descuento_pp_pct, doc.base], ['Calle Sol 5, Sevilla', 10, 9000]);
  const sin = rec.guardar(e.db, datos(e));
  assert.deepEqual([sin.plantilla.direccion_entrega, sin.plantilla.descuento_pp_pct], ['', 0]);
  assert.throws(() => rec.guardar(e.db, datos(e, { plantilla: { ...p, descuento_pp_pct: 101 } })), /pronto pago/);
  e.db.prepare('UPDATE recurrentes SET plantilla = ? WHERE id = ?').run(JSON.stringify({ lineas: p.lineas }), sin.id); // plantilla antigua, sin los campos nuevos
  assert.equal((await rec.generarAhora(e.db, sin.id, deps, { hoy: '2026-11-28' })).descuento_pp_pct, 0);
});

test('inicio lista los borradores generados por recurrentes con su plantilla y cliente', async () => {
  const e = entorno();
  rec.guardar(e.db, datos(e, { fecha_inicio: '2026-11-05' }));
  await rec.ejecutar(e.db, deps, { hoy: '2026-11-28' });
  const lista = require('../src/inicio').resumen(e.db, { hoy: '2026-11-28' }).borradores_recurrentes;
  assert.equal(lista.length, 1);
  assert.deepEqual([lista[0].recurrente_nombre, lista[0].cliente_nombre, lista[0].total > 0], ['Mantenimiento web', 'Empresa SL', true]);
  documentos.borrar(e.db, lista[0].id);
  assert.deepEqual(require('../src/inicio').resumen(e.db, { hoy: '2026-11-28' }).borradores_recurrentes, []);
});

test('cambiar el día o el inicio de una recurrente en marcha no repite periodos ya facturados', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_inicio: '2026-01-01', dia_del_mes: 1, modo: 'emitir' }));
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-09-10' })).generadas.length, 9);
  assert.equal(rec.guardar(e.db, datos(e, { id: r.id, fecha_inicio: '2026-01-01', dia_del_mes: 5, modo: 'emitir' })).proxima_fecha, '2026-10-05');
  assert.equal(rec.guardar(e.db, datos(e, { id: r.id, fecha_inicio: '2025-06-01', dia_del_mes: 5, modo: 'emitir' })).proxima_fecha, '2026-10-05');
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-09-10' })).generadas.length, 0);
  assert.equal(rec.guardar(e.db, datos(e, { id: r.id, fecha_inicio: '2027-02-01', dia_del_mes: 5, modo: 'emitir' })).proxima_fecha, '2027-02-05'); // un inicio posterior sí manda
  const nueva = rec.guardar(e.db, datos(e, { fecha_inicio: '2026-11-05' })); // sin estrenar: el calendario se recalcula entero
  assert.equal(rec.guardar(e.db, datos(e, { id: nueva.id, fecha_inicio: '2026-10-01', dia_del_mes: 20 })).proxima_fecha, '2026-10-20');
});

test('reactivar salta los meses de la pausa, y «Generar ahora» no reactiva', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_inicio: '2026-01-05' }));
  await rec.ejecutar(e.db, deps, { hoy: '2026-02-10' });
  rec.activar(e.db, r.id, false, { hoy: '2026-02-10' });
  await rec.generarAhora(e.db, r.id, deps, { hoy: '2026-02-10' });
  assert.equal(rec.obtener(e.db, r.id).activa, false);
  assert.equal(rec.activar(e.db, r.id, true, { hoy: '2026-09-10' }).proxima_fecha, '2026-10-05');
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-09-10' })).generadas.length, 0);
  rec.activar(e.db, r.id, false, { hoy: '2026-09-10' }); // lo mismo reactivando desde el editor
  const editada = rec.guardar(e.db, datos(e, { id: r.id, fecha_inicio: '2026-01-05', activa: true }), { hoy: '2026-12-20' });
  assert.equal(editada.proxima_fecha, '2027-01-05');
});

test('no se genera nada después de la fecha de fin aunque se ponga más tarde', async () => {
  const e = entorno();
  const r = rec.guardar(e.db, datos(e, { fecha_inicio: '2026-01-01', dia_del_mes: 1 }));
  await rec.ejecutar(e.db, deps, { hoy: '2026-03-10' });
  rec.guardar(e.db, datos(e, { id: r.id, fecha_inicio: '2026-01-01', dia_del_mes: 1, fecha_fin: '2026-03-31' }));
  assert.equal((await rec.ejecutar(e.db, deps, { hoy: '2026-04-01' })).generadas.length, 0);
  assert.equal(rec.obtener(e.db, r.id).activa, false);
  assert.throws(() => rec.activar(e.db, r.id, true, { hoy: '2026-04-01' }), /Terminó el 31\/03\/2026/);
  await assert.rejects(rec.generarAhora(e.db, r.id, deps, { hoy: '2026-04-01' }), /Terminó el/);
});
