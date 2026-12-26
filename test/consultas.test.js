const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { entorno } = require('./helpers');
const clientes = require('../src/clientes');
const documentos = require('../src/documentos');
const cobros = require('../src/cobros');
const recurrentes = require('../src/recurrentes');
const consultas = require('../src/consultas');

const HOY = '2026-11-28';

// A = Empresa SL, B = Talleres Martín. Todas las facturas: 1 línea con IVA 21 % y sin retención.
function datos() {
  const e = entorno();
  const { db, cliente: A } = e;
  const B = clientes.guardar(db, { nombre: 'Talleres Martín', nif: '00000000T', email: 'taller@example.com', telefono: '600111222' });
  const linea = (base, descripcion = 'Servicio') => ({ lineas: [{ descripcion, cantidad: 1, precio_unitario: base, tipo_iva: 21 }], irpf_pct: 0 });
  const f = (cliente, fecha, base, venc) => e.emitir(fecha, { cliente_id: cliente.id, fecha_vencimiento: venc, ...linea(base) });
  const f1 = f(A, '2026-09-10', 10000, '2026-10-10'); // 121,00 vencida hace 49 días
  const f2 = f(A, '2026-10-15', 20000, '2026-11-14'); // 242,00 con un cobro parcial de 50,00
  const f3 = f(B, '2026-11-05', 10000, '2026-12-02'); // 121,00, abonada del todo después
  const f4 = f(B, '2026-11-20', 30000, '2026-12-20'); // 363,00
  cobros.registrar(db, { documento_id: f2.id, fecha: '2026-11-20', importe: 5000, metodo: 'transferencia' }, { hoy: HOY });
  const r = documentos.rectificar(db, f3.id, { hoy: '2026-11-25' });
  const rect = documentos.emitir(db, documentos.guardar(db, { ...r, motivo: 'Error' }).id, { hoy: HOY });
  const pSin = e.emitir('2026-11-10', { cliente_id: A.id, ...linea(10000) }, 'presupuesto');
  const pAcep = e.emitir('2026-11-11', { cliente_id: B.id, ...linea(20000) }, 'presupuesto');
  documentos.estadoPresupuesto(db, pAcep.id, 'aceptado');
  const alb = e.emitir('2026-11-12', { cliente_id: A.id, ...linea(5000) }, 'albaran');
  const borr = e.borrador('2026-11-27', { cliente_id: B.id, ...linea(1000) });
  recurrentes.guardar(db, {
    nombre: 'Mantenimiento web', cliente_id: B.id, serie_id: db.prepare("SELECT id FROM series WHERE tipo = 'factura'").get().id,
    periodicidad: 'mensual', dia_del_mes: 5, fecha_inicio: '2026-12-05', modo: 'emitir',
    plantilla: { irpf_pct: 0, notas: '', lineas: [{ descripcion: 'Cuota de {mes}', cantidad: 1, precio_unitario: 5000, tipo_iva: 21 }] },
  });
  db.prepare("INSERT INTO envios (documento_id, fecha, destinatario, asunto, cuerpo, estado, error) VALUES (?, '2026-11-26T10:00:00', 'a@example.com', 'x', 'x', 'error', 'SMTP caído')").run(f1.id);
  return { ...e, A, B, f1, f2, f3, f4, rect, pSin, pAcep, alb, borr };
}

const run = (d, nombre, slots = {}, extra = {}) => consultas.ejecutar(d.db, nombre, slots, { hoy: HOY, ...extra });
const texto = (r) => r.frases.join(' ');

test('pendiente_cobro: total, vencido y, con cliente, solo el suyo', () => {
  const d = datos();
  // 121 + (242 − 50) + 363 = 676,00 en 3 facturas (f3 queda a cero con su rectificativa); vencido: f1 y lo que queda de f2
  const r = run(d, 'pendiente_cobro');
  assert.match(texto(r), /Te deben 676,00 € en 3 facturas; 313,00 € ya vencido \(2 facturas\)/);
  assert.equal(r.filas[0].ruta, `#/facturas/${d.f1.id}`);
  assert.deepEqual(r.ir, [['Ir a Cobros', '#/cobros']]);
  const a = run(d, 'pendiente_cobro', { cliente_id: d.A.id });
  assert.match(texto(a), /Empresa SL te debe 313,00 € en 2 facturas; 313,00 € ya vencido/);
  assert.deepEqual(a.ir, [['Ver sus facturas', `#/facturas?cliente=${d.A.id}`]]);
  cobros.marcarCobrada(d.db, d.f1.id, { fecha: HOY }, { hoy: HOY });
  cobros.marcarCobrada(d.db, d.f2.id, { fecha: HOY }, { hoy: HOY });
  const v = run(d, 'pendiente_cobro', { cliente_id: d.A.id });
  assert.equal(texto(v), 'Empresa SL no te debe nada.');
  assert.equal(v.vacio, true);
});

test('vencidas: días de retraso y caso vacío', () => {
  const d = datos();
  const r = run(d, 'vencidas');
  assert.match(texto(r), /Tienes 2 facturas vencidas, por 313,00 €/);
  assert.match(r.filas[0].detalle, /vencida hace 49 días/);
  const vacia = run(d, 'vencidas', { cliente_id: d.B.id });
  assert.equal(vacia.frases[0], 'No tienes facturas vencidas de Talleres Martín.');
  assert.equal(vacia.vacio, true);
});

test('vencen_pronto: por defecto, 7 días; acepta un periodo propio', () => {
  const d = datos();
  assert.equal(run(d, 'vencen_pronto').vacio, true);
  const r = run(d, 'vencen_pronto', { periodo: { desde: '2026-12-01', hasta: '2026-12-31' } });
  assert.match(texto(r), /Vencen 363,00 € en 1 factura/); // f3 está abonada: solo queda f4
  assert.match(texto(r), /Periodo: del 01\/12\/2026 al 31\/12\/2026/);
  assert.equal(r.filas[0].ruta, `#/facturas/${d.f4.id}`);
});

test('facturado: con periodo resta las rectificativas; sin periodo, mes, trimestre y año', () => {
  const d = datos();
  const r = run(d, 'facturado', { periodo: { desde: '2026-11-01', hasta: '2026-11-30' } });
  // noviembre: f3 121 + f4 363 − abono 121 = 363,00; 2 facturas y 1 rectificativa
  assert.match(texto(r), /Has facturado 300,00 € sin IVA \(2 facturas y 1 rectificativa restando\)/);
  assert.match(texto(r), /IVA: 63,00 €; total: 363,00 €\./);
  assert.match(texto(run(d, 'facturado', { periodo: { desde: '2026-09-01', hasta: '2026-09-30' }, cliente_id: d.A.id })), /Has facturado a Empresa SL 100,00 € sin IVA \(1 factura\)/);
  assert.equal(run(d, 'facturado', { periodo: { desde: '2025-01-01', hasta: '2025-12-31' } }).vacio, true);
  assert.match(texto(run(d, 'facturado')), /Este mes llevas facturado 300,00 €, este trimestre 500,00 € y este año 600,00 €, sin IVA\./);
});

test('cobrado: suma por fecha de cobro y por cliente', () => {
  const d = datos();
  const r = run(d, 'cobrado');
  assert.match(texto(r), /Has cobrado 50,00 € en 1 cobro\./);
  assert.match(r.filas[0].detalle, /50,00 € · transferencia/);
  const vacio = run(d, 'cobrado', { cliente_id: d.B.id });
  assert.equal(vacio.vacio, true);
  assert.match(texto(vacio), /No has cobrado nada de Talleres Martín en ese periodo/);
});

test('iva_periodo: cuota por tipo del trimestre y aviso si el periodo no era un trimestre', () => {
  const d = datos();
  const r = run(d, 'iva_periodo', { periodo: { desde: '2026-10-01', hasta: '2026-12-31' } });
  // 4T: f2 242 + f3 121 + f4 363 − abono 121 = base 500, cuota 105,00
  assert.match(texto(r), /IVA repercutido en el 4T de 2026: 105,00 €\./);
  assert.match(texto(r), /Al 21 %: base 500,00 €, cuota 105,00 €\./);
  assert.match(texto(r), /lo que pagues será esto menos el IVA de tus gastos/);
  assert.deepEqual(r.ir, [['Resumen trimestral', '#/informes/trimestral']]);
  assert.match(texto(run(d, 'iva_periodo', { periodo: { desde: '2026-11-01', hasta: '2026-11-30' } })), /El IVA se declara por trimestres/);
  assert.match(texto(run(d, 'iva_periodo')), /4T de 2026/);
});

test('mejores_clientes y mayores_deudores', () => {
  const d = datos();
  const m = run(d, 'mejores_clientes');
  // A: 121 + 242 = 363,00; B: 121 + 363 − 121 = 363,00. Empatan y gana el de id menor.
  assert.match(m.frases[0], /Tu mejor cliente es Empresa SL, con 300,00 € facturados sin IVA/);
  assert.equal(m.filas.length, 2);
  assert.equal(m.filas[0].ruta, `#/clientes/${d.A.id}`);
  const deu = run(d, 'mayores_deudores');
  assert.match(deu.frases[0], /Talleres Martín: 363,00 €/);
  assert.deepEqual(deu.filas.map((f) => f.detalle), ['363,00 € · 1 factura', '313,00 € · 2 facturas']);
  assert.equal(run(entorno(), 'mayores_deudores').vacio, true);
});

test('documento: por número y por id; factura, presupuesto, albarán, borrador e inexistente', () => {
  const d = datos();
  const f = run(d, 'documento', { numero: d.f2.numero });
  assert.match(texto(f), /Pendiente de cobro: 192,00 € de 242,00 €/);
  assert.match(texto(f), /No se ha enviado por email/);
  assert.equal(f.ir[0][1], `#/facturas/${d.f2.id}`);
  assert.match(texto(run(d, 'documento', { numero: d.f1.numero })), /Último envío: el 26\/11\/2026 a a@example\.com \(falló: SMTP caído\)/);
  assert.match(texto(run(d, 'documento', { documento_id: d.pSin.id })), /Sin respuesta del cliente/);
  assert.match(texto(run(d, 'documento', { numero: d.pAcep.numero })), /Aceptado, sin facturar todavía/);
  assert.match(texto(run(d, 'documento', { numero: d.alb.numero })), /Pendiente de facturar/);
  assert.match(texto(run(d, 'documento', { documento_id: d.borr.id })), /Es un borrador/);
  const no = run(d, 'documento', { numero: 'F2026-0099' });
  assert.equal(no.frases[0], 'No encuentro ningún documento con el número F2026-0099.');
  assert.equal(no.vacio, true);
});

test('ultima_factura y siguiente_numero', () => {
  const d = datos();
  assert.match(run(d, 'ultima_factura').frases[0], new RegExp(`La última es ${d.rect.numero}, a Talleres Martín, del 25/11/2026, por -121,00 €`));
  const a = run(d, 'ultima_factura', { cliente_id: d.A.id });
  assert.match(a.frases[0], new RegExp(`La última es ${d.f2.numero}, a Empresa SL, del 15/10/2026, por 242,00 €`));
  assert.equal(a.filas[0].ruta, `#/facturas/${d.f2.id}`);
  assert.equal(run(entorno(), 'ultima_factura').vacio, true);
  const s = run(d, 'siguiente_numero');
  assert.equal(s.frases[0], 'La siguiente factura será la F2026-0005.');
  assert.match(s.filas[0].detalle, /4 emitidas en 2026/);
});

test('presupuestos_pendientes y albaranes_sin_facturar', () => {
  const d = datos();
  const p = run(d, 'presupuestos_pendientes');
  assert.match(texto(p), /1 presupuesto sin respuesta \(121,00 €\) y 1 aceptado sin facturar \(242,00 €\)/);
  assert.deepEqual(p.filas.map((f) => f.ruta), [`#/presupuestos/${d.pAcep.id}`, `#/presupuestos/${d.pSin.id}`]);
  assert.equal(run(d, 'presupuestos_pendientes', { cliente_id: d.A.id }).filas.length, 1);
  const a = run(d, 'albaranes_sin_facturar');
  assert.match(texto(a), /Tienes 1 albarán sin facturar, por 60,50 €/);
  assert.deepEqual(a.ir, [['Ver todos', '#/albaranes?estado=pendiente']]);
  const vacio = run(d, 'albaranes_sin_facturar', { cliente_id: d.B.id });
  assert.deepEqual(vacio.ir, [['Ver todos', `#/albaranes?estado=pendiente&cliente=${d.B.id}`]]);
  assert.equal(vacio.vacio, true);
});

test('borradores, recurrentes y envios_fallidos', () => {
  const d = datos();
  const b = run(d, 'borradores');
  assert.match(b.frases[0], /Tienes 1 borrador: 1 factura\./);
  assert.equal(b.filas[0].ruta, `#/facturas/${d.borr.id}`);
  const r = run(d, 'recurrentes');
  assert.match(r.frases[0], /La próxima se genera el 05\/12\/2026: Mantenimiento web/);
  assert.match(r.filas[0].detalle, /se emite sola/);
  assert.match(r.filas[0].ruta, /^#\/recurrentes\/\d+$/);
  assert.equal(run(d, 'recurrentes', { cliente_id: d.A.id }).vacio, true);
  const e = run(d, 'envios_fallidos');
  assert.match(texto(e), /1 email sin enviar/);
  assert.equal(e.filas[0].ruta, `#/facturas/${d.f1.id}`);
  d.db.prepare('DELETE FROM envios').run();
  assert.equal(run(d, 'envios_fallidos').vacio, true);
});

test('ficha_cliente y resumen_cliente', () => {
  const d = datos();
  const f = run(d, 'ficha_cliente', { cliente_id: d.B.id });
  assert.equal(f.titulo, 'Talleres Martín');
  assert.match(texto(f), /Email: taller@example\.com\. Teléfono: 600111222\./);
  assert.deepEqual(f.ir, [['Abrir la ficha', `#/clientes/${d.B.id}`]]);
  const r = run(d, 'resumen_cliente', { cliente_id: d.A.id });
  assert.match(texto(r), /Con Empresa SL llevas 300,00 € facturados este año y 300,00 € en total, sin IVA\./);
  assert.match(texto(r), /Te debe 313,00 €, de los que 313,00 € están vencidos\./);
  assert.match(texto(r), /Documentos emitidos: 2 facturas, 1 presupuesto, 1 albarán\./);
  assert.equal(r.filas.length, 4); // f1, f2, presupuesto y albarán
  assert.match(r.filas[0].ruta, /^#\/(facturas|presupuestos|albaranes)\/\d+$/);
});

test('mas_vendido agrupa por descripción sin mirar mayúsculas ni espacios', () => {
  const x = entorno();
  const l = (descripcion, base) => ({ lineas: [{ descripcion, cantidad: 1, precio_unitario: base, tipo_iva: 21 }], irpf_pct: 0 });
  x.emitir('2026-10-01', l('Diseño web', 10000));
  x.emitir('2026-10-02', l('diseño WEB ', 5000));
  x.emitir('2026-10-03', l('Hosting', 2000));
  const r = consultas.ejecutar(x.db, 'mas_vendido', {}, { hoy: HOY });
  assert.match(r.frases[0], /«Diseño web»: 150,00 € en base/);
  assert.deepEqual(r.filas.map((f) => f.detalle), ['150,00 € · 2 uds.', '20,00 € · 1 uds.']);
  assert.equal(consultas.ejecutar(x.db, 'mas_vendido', { periodo: { desde: '2020-01-01', hasta: '2020-12-31' } }, { hoy: HOY }).vacio, true);
});

test('ultima_copia, mis_datos y resumen_general', () => {
  const d = datos();
  assert.equal(run(d, 'ultima_copia', {}, { deps: { dirBackups: path.join(os.tmpdir(), 'no-existe-facto') } }).vacio, true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facto-consultas-'));
  try {
    for (const f of ['facto-2026-11-20.facto-backup', 'facto-2026-11-27.facto-backup', 'pre-restauracion-2026-11-01T10-00-00-000Z.facto-backup']) fs.writeFileSync(path.join(dir, f), '');
    const r = run(d, 'ultima_copia', {}, { deps: { dirBackups: dir } });
    assert.match(texto(r), /última copia automática es del 27\/11\/2026\. Tienes 2 copias guardadas/);
    assert.match(texto(r), /copia de antes de restaurar/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.match(texto(run(d, 'mis_datos')), /Ana Pérez · 12345678Z/);
  assert.match(texto(run(d, 'mis_datos')), /IVA del 21 %, retención del 15 % y vencimiento a 30 días/);
  const g = run(d, 'resumen_general');
  assert.match(g.frases[0], /Facturado: 300,00 € este mes, 500,00 € este trimestre y 600,00 € este año, sin IVA\./);
  assert.match(g.frases[1], /Pendiente de cobro: 676,00 €, de los que 313,00 € están vencidos \(2 facturas\)\./);
});

test('falta y admite: slots requeridos y admitidos de cada consulta', () => {
  assert.deepEqual(consultas.falta('ficha_cliente', {}), ['cliente_id']);
  assert.deepEqual(consultas.falta('ficha_cliente', { cliente_id: 1 }), []);
  assert.deepEqual(consultas.falta('documento', {}), [['numero', 'documento_id']]);
  assert.deepEqual(consultas.falta('documento', { documento_id: 3 }), []);
  assert.equal(consultas.admite('facturado', 'periodo'), true);
  assert.equal(consultas.admite('vencidas', 'periodo'), false);
  assert.equal(consultas.admite('ficha_cliente', 'cliente_id'), true);
});

test('contar: clientes, productos, documentos, recurrentes y el recuento general', () => {
  const d = datos();
  d.db.prepare("INSERT INTO productos (descripcion, precio, tipo_iva) VALUES ('Diseño', 5000, 21), ('Hosting', 2000, 21)").run();
  const cl = run(d, 'contar', { tipo: 'clientes' });
  assert.equal(cl.frases[0], 'Tienes 2 clientes.');
  assert.equal(cl.frases[1], 'Este año has emitido facturas a 2 de ellos y a 0 no.');
  assert.equal(cl.frases[2], 'Periodo: del 01/01/2026 al 31/12/2026');
  assert.deepEqual(cl.ir, [['Ir a Clientes', '#/clientes']]);
  d.db.prepare("INSERT INTO clientes (nombre) VALUES ('Sin facturas SL')").run();
  assert.equal(run(d, 'contar', { tipo: 'clientes' }).frases[1], 'Este año has emitido facturas a 2 de ellos y a 1 no.');
  assert.equal(run(d, 'contar', { tipo: 'productos' }).frases[0], 'Tienes 2 productos.');
  assert.equal(run(entorno(), 'contar', { tipo: 'productos' }).vacio, true);
  const f = run(d, 'contar', { tipo: 'facturas' });
  assert.equal(f.frases[0], 'Este año has emitido 4 facturas por 600,00 € sin IVA (y 1 rectificativa restando).');
  assert.equal(f.frases[1], 'Tienes 1 borrador sin emitir.');
  assert.deepEqual(f.ir, [['Ir a Facturas', '#/facturas']]);
  assert.equal(run(d, 'contar', { tipo: 'facturas', cliente_id: d.A.id }).frases[0], 'Este año has emitido 2 facturas de Empresa SL por 300,00 € sin IVA.');
  assert.equal(run(d, 'contar', { tipo: 'facturas', periodo: { desde: '2025-01-01', hasta: '2025-12-31', etiqueta: 'en 2025' } }).frases[0], 'En 2025 has emitido 0 facturas por 0,00 € sin IVA.');
  assert.equal(run(d, 'contar', { tipo: 'presupuestos' }).frases[0], 'Este año has emitido 2 presupuestos.');
  assert.equal(run(d, 'contar', { tipo: 'albaranes' }).frases[0], 'Este año has emitido 1 albarán.');
  assert.equal(run(d, 'contar', { tipo: 'proformas' }).vacio, true);
  assert.equal(run(d, 'contar', { tipo: 'recurrentes' }).frases[0], 'Tienes 1 recurrente activa y 0 pausadas.');
  const g = run(d, 'contar');
  assert.equal(g.frases[0], 'Tienes 3 clientes, 2 productos y 1 recurrente activa. Este año has emitido 4 facturas.');
  assert.deepEqual(g.filas.map((x) => [x.texto, x.detalle]), [['Clientes', '3'], ['Productos', '2'], ['Facturas', '4 emitidos · 1 borrador'], ['Presupuestos', '2 emitidos'],
    ['Albaranes', '1 emitidos'], ['Proformas', '0 emitidos'], ['Recurrentes', '1 activas · 0 pausadas']]);
  assert.equal(g.filas[0].ruta, '#/clientes');
});

test('facturado con contar pone el número delante', () => {
  const d = datos();
  const r = run(d, 'facturado', { periodo: { desde: '2026-11-01', hasta: '2026-11-30', etiqueta: 'este mes' }, contar: true });
  assert.equal(r.frases[0], 'Este mes has emitido 2 facturas por 300,00 € sin IVA (1 rectificativa restando).');
  assert.match(run(d, 'facturado', { contar: true }).frases[0], /^Este año has emitido 4 facturas por 600,00 € sin IVA/);
});

test('por_facturar: agrupa por cliente albaranes, presupuestos aceptados, recurrentes y borradores', () => {
  const d = datos();
  const r = run(d, 'por_facturar');
  // B: presupuesto aceptado 242,00 + borrador 12,10 = 254,10; A: albarán 60,50. La recurrente del 05/12 queda fuera del mes de noviembre.
  assert.equal(r.frases[0], 'Tienes 2 clientes con algo por facturar (314,60 €).');
  assert.deepEqual(r.filas.map((f) => [f.texto, f.detalle, f.ruta]), [['Talleres Martín', '1 presupuesto aceptado, 1 borrador de factura · 254,10 €', `#/clientes/${d.B.id}`], ['Empresa SL', '1 albarán · 60,50 €', `#/clientes/${d.A.id}`]]);
  assert.match(texto(r), /Periodo: del 01\/11\/2026 al 30\/11\/2026/);
  assert.equal(r.ir[0][1], '#/albaranes?estado=pendiente');
  const dic = run(d, 'por_facturar', { periodo: { desde: '2026-12-01', hasta: '2026-12-31' } });
  assert.equal(dic.frases[0], 'Tienes 2 clientes con algo por facturar (375,10 €).');
  assert.equal(dic.filas[0].detalle, '1 presupuesto aceptado, 1 recurrente el 05/12, 1 borrador de factura · 314,60 €');
  const a = run(d, 'por_facturar', { cliente_id: d.A.id });
  assert.equal(a.frases[0], 'Tienes 1 cliente con algo por facturar (60,50 €).');
  assert.equal(a.ir[0][1], `#/albaranes?estado=pendiente&cliente=${d.A.id}`);
  const vacio = run(entorno(), 'por_facturar');
  assert.equal(vacio.vacio, true);
  assert.equal(vacio.frases[0], 'No tienes nada pendiente de facturar.');
});
