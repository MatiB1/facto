const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const conocimiento = require('../src/conocimiento');
const indice = require('../src/asistente-indice.json');
const { crear, normalizar, raices, hashConocimiento, PANTALLAS } = require('../src/asistente');

// Rutas que puede llevar un botón: secciones, fichas (#/<sección>/<id>), «nuevo» (con ?cliente=<id>), listados filtrados y configuración.
const LISTADO = '(?:facturas|presupuestos|albaranes|proformas)';
const FILTROS = '(?:cliente=\\d+|estado=[a-z]+|desde=\\d{4}-\\d{2}-\\d{2}|hasta=\\d{4}-\\d{2}-\\d{2})';
const RUTAS = new RegExp(`^#/(?:(?:inicio|informes/libro|informes/trimestral|cobros|productos|recurrentes|clientes/importar|albaranes/importar|productos/importar)|${LISTADO}(?:/nuevo(?:\\?cliente=\\d+)?|/\\d+|\\?${FILTROS}(?:&${FILTROS})*)?|(?:recurrentes|clientes)(?:/nuevo|/\\d+)?|configuracion(?:\\?seccion=(?:emisor|diseno|series|email|sistema|copias))?)$`);
const asistenteFuera = require('../src/asistente-fuera');
const consultas = require('../src/consultas');

test('RUTAS acepta las rutas válidas y rechaza las que no existen', () => {
  for (const ok of ['#/facturas', '#/facturas/12', '#/facturas/nuevo?cliente=3', '#/albaranes?estado=pendiente&cliente=2', '#/facturas?desde=2026-03-01&hasta=2026-03-31', '#/clientes/7', '#/recurrentes/4']) assert.match(ok, RUTAS, ok);
  for (const mal of ['#/facturas/abc', '#/facturas?cliente=x', '#/facturas?otro=1', '#/clientes/nuevo?cliente=1', 'facturas']) assert.doesNotMatch(mal, RUTAS, mal);
});

test('el índice del asistente está al día con conocimiento.js y asistente-fuera.js', () => {
  assert.equal(indice.hash, hashConocimiento(conocimiento, asistenteFuera), 'Ejecuta node scripts/indexar-asistente.js');
  assert.equal(indice.fuera.length, asistenteFuera.length);
});

test('ids únicos y vectores para todas las entradas', () => {
  const ids = conocimiento.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(indice.entradas.map((e) => e.id), ids);
  for (const [i, e] of indice.entradas.entries()) assert.equal(e.preguntas.length, conocimiento[i].preguntas.length, e.id);
  for (const e of conocimiento) assert.equal(indice.relacionadas[e.id].length, 3, e.id);
});

test('rutas, datos y pantallas de conocimiento.js son válidos', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  const secciones = [...app.match(/const SECCIONES = \[([\s\S]*?)\n\];/)[1].matchAll(/\['(\w+)'/g)].map((m) => m[1]);
  // proformas no está en el menú: es una pestaña de Presupuestos
  assert.deepEqual([...PANTALLAS].sort(), [...secciones, 'proformas', 'asistente'].sort());
  for (const e of conocimiento) {
    for (const [texto, ruta] of e.ir ?? []) assert.match(ruta, RUTAS, `${e.id}: ${texto}`);
    if (e.consulta) assert.ok(consultas.CONSULTAS[e.consulta], `${e.id}: consulta ${e.consulta}`);
    assert.equal('dato' in e, false, `${e.id}: el campo dato ya no existe, usa consulta`);
    for (const p of e.pantallas ?? []) assert.ok(PANTALLAS.includes(p), `${e.id}: pantalla ${p}`);
  }
});

test('normalizar quita acentos, mayúsculas y puntuación; raices recorta y quita palabras vacías', () => {
  assert.equal(normalizar('¿Cómo ANULO una Factura?!'), 'como anulo una factura');
  assert.deepEqual(raices('Las facturas, de facturar'), ['factu']);
  assert.deepEqual(raices('Modelo 303 y R4'), ['model', '303', 'r4']);
});

// Embedder falso: una dimensión por palabra clave.
const CLAVES = ['anular', 'cobro', 'email'];
const vec = (texto) => Float32Array.from(CLAVES, (c) => (normalizar(texto).includes(c) ? 1 : 0));
const b64 = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');
const base = [
  { id: 'a', titulo: 'Anular una factura', preguntas: ['anular factura'], respuesta: ['x'], pantallas: ['facturas'] },
  { id: 'b', titulo: 'Registrar un cobro', preguntas: ['cobro parcial'], respuesta: ['x'], pantallas: ['cobros'] },
  { id: 'c', titulo: 'Configurar el email', preguntas: ['email de prueba'], respuesta: ['x'], pantallas: ['inicio'] },
  { id: 'd', titulo: 'Anular y cobro', preguntas: ['anular un cobro'], respuesta: ['x'] },
];
const idx = {
  entradas: base.map((e) => ({ id: e.id, preguntas: e.preguntas.map((p) => b64(vec(p))), titulo: b64(vec(e.titulo)), respuesta: b64(vec(e.respuesta.join(' '))) })),
  relacionadas: { a: ['d', 'b', 'c'], b: ['a', 'd', 'c'], c: ['a', 'b', 'd'], d: ['a', 'b', 'c'] },
};
const embeber = async (t) => vec(t.replace(/^query: /, ''));
const parametros = { umbral: 0.9, margen: 0.01, bonusPantalla: 0.05, umbralLexico: 0.5 };

test('buscar ordena por similitud, descarta por debajo del umbral y sugiere relacionadas', async () => {
  const a = crear({ conocimiento: base, indice: idx, embeber, parametros });
  const r = await a.buscar('quiero anular algo');
  assert.deepEqual(r.respuestas.map((x) => x.id), ['a', 'd']); // empate: la segunda entra por el margen
  assert.deepEqual(r.relacionadas.map((x) => x.id), ['b', 'c']);
  assert.deepEqual((await a.buscar('receta de paella')).respuestas, []);
  assert.deepEqual((await a.buscar('   ')).respuestas, []);
});

test('buscar aplica el bonus de la pantalla actual', async () => {
  const a = crear({ conocimiento: base, indice: idx, embeber, parametros: { ...parametros, margen: 0 } });
  const sin = await a.buscar('anular un cobro', null);
  const con = await a.buscar('anular un cobro', 'cobros');
  assert.equal(sin.respuestas[0].id, 'd');
  assert.equal(con.respuestas[0].id, 'd');
  const dudosa = await a.buscar('anular', 'facturas');
  assert.equal(dudosa.respuestas[0].id, 'a');
});

test('sin modelo (embeber = null) busca solo por palabras', async () => {
  const a = crear({ conocimiento: base, indice: idx, embeber: null, parametros });
  const r = await a.buscar('quiero anular la factura');
  assert.equal(r.modo, 'lexico');
  assert.equal(r.respuestas[0].id, 'a');
  assert.deepEqual((await a.buscar('receta de paella')).respuestas, []);
});

test('si el modelo falla en una pregunta, se usa la búsqueda léxica', async () => {
  const a = crear({ conocimiento: base, indice: idx, embeber: async () => { throw new Error('roto'); }, parametros });
  const original = console.error;
  console.error = () => {};
  try {
    const r = await a.buscar('anular factura');
    assert.equal(r.modo, 'lexico');
    assert.equal(r.respuestas[0].id, 'a');
  } finally { console.error = original; }
});

test('sugerencias: hasta 2 de uso y 2 de datos de la pantalla, o las de por defecto', () => {
  const a = crear({ indice, embeber: null });
  const inicio = a.sugerencias('inicio');
  const aqui = conocimiento.filter((e) => e.pantallas?.includes('inicio'));
  assert.deepEqual(inicio.map((s) => s.id), [...aqui.filter((e) => !e.consulta).slice(0, 2), ...aqui.filter((e) => e.consulta).slice(0, 2)].map((e) => e.id));
  assert.equal(inicio.length, 4);
  assert.deepEqual(a.sugerencias(null).map((s) => s.id), ['primeros-pasos', 'crear-factura', 'quien-me-debe', 'sobre-asistente']);
});

test('una frase de otro tema parecida a la pregunta hace que no haya respuesta', async () => {
  const con = crear({ conocimiento: base, indice: { ...idx, fuera: [b64(vec('anular'))] }, embeber, parametros });
  const sin = crear({ conocimiento: base, indice: idx, embeber, parametros });
  assert.deepEqual((await con.buscar('anular')).respuestas, []);
  assert.equal((await sin.buscar('anular')).respuestas[0].id, 'a');
  assert.equal((await con.buscar('quiero un email')).respuestas[0].id, 'c'); // lejos de la frase de otro tema
});

test('bonusDatos favorece las consultas que admiten lo reconocido en la pregunta', async () => {
  const datos = [
    { id: 'u', titulo: 'Anular uso', preguntas: ['anular factura'], respuesta: ['x'] },
    { id: 'q', titulo: 'Anular datos', preguntas: ['anular factura'], respuesta: ['x'], consulta: 'facturado' },
  ];
  const indiceDatos = { entradas: datos.map((e) => ({ id: e.id, preguntas: e.preguntas.map((p) => b64(vec(p))), titulo: b64(vec(e.titulo)), respuesta: b64(vec('x')) })), relacionadas: {} };
  const motor = crear({ conocimiento: datos, indice: indiceDatos, embeber, parametros: { ...parametros, margen: 0, bonusDatos: 0.05 } });
  assert.equal((await motor.buscar('anular factura', null)).respuestas[0].id, 'u'); // empate: gana el primero
  assert.equal((await motor.buscar('anular factura', null, { slots: ['periodo'] })).respuestas[0].id, 'q');
  assert.equal((await motor.buscar('anular factura', null, { slots: ['numero'] })).respuestas[0].id, 'u'); // facturado no admite número
});

test('la agregación por vecinos favorece a la entrada con varias preguntas cercanas', async () => {
  const dos = [
    { id: 'uno', titulo: 'x', preguntas: ['anular factura'], respuesta: ['x'] },
    { id: 'varios', titulo: 'x', preguntas: ['anular factura', 'anular otra', 'anular más'], respuesta: ['x'] },
  ];
  const indiceDos = { entradas: dos.map((e) => ({ id: e.id, preguntas: e.preguntas.map((p) => b64(vec(p))), titulo: b64(vec(e.titulo)), respuesta: b64(vec('x')) })), relacionadas: {} };
  const motor = crear({ conocimiento: dos, indice: indiceDos, embeber, parametros: { ...parametros, margen: 0, k: 4, tau: 1, lambdaVotos: 0.1 } });
  assert.equal((await motor.buscar('anular')).respuestas[0].id, 'varios');
  const solo = crear({ conocimiento: dos, indice: indiceDos, embeber, parametros: { ...parametros, margen: 0, lambdaVotos: 0 } });
  assert.equal((await solo.buscar('anular')).respuestas[0].id, 'uno'); // sin votos, empate: gana el primero
});

test('asistente:preguntar valida las opciones y responde con los datos reales', async () => {
  const { entorno } = require('./helpers');
  const { registrar } = require('../src/ipc');
  const manejadores = {};
  const e = entorno();
  e.emitir('2030-01-01');
  registrar({ handle: (canal, fn) => { manejadores[canal] = fn; } }, e.db, {});
  const preguntar = (...args) => manejadores['asistente:preguntar']({}, ...args);
  assert.deepEqual((await preguntar('   ', 'inicio')).respuestas, []);
  assert.deepEqual((await preguntar(42, 'inicio')).respuestas, []);
  // opciones inválidas (ids que no existen, tipos raros) se ignoran sin fallar
  const r = await preguntar('', 'pantalla-inventada', { id: 'quien-me-debe', ruta: '#/facturas/999', cliente_id: 'x', numero: 5, pendiente: 7 });
  assert.equal(r.respuestas[0].id, 'quien-me-debe');
  assert.match(r.datos.frases[0], /^Te deben 106,00 € en 1 factura/);
  assert.equal(r.relacionadas.length, 3);
  assert.match((await preguntar('', null, { id: 'quien-me-debe', cliente_id: 999 })).datos.frases[0], /^Te deben/);
  assert.match((await preguntar('', null, { id: 'quien-me-debe', cliente_id: e.cliente.id })).datos.frases[0], /^Empresa SL te debe 106,00 €/);
  assert.deepEqual((await preguntar('', null, { id: 'no-existe' })).respuestas, []);
  assert.equal((await preguntar('', null, { id: 'crear-factura' })).datos, undefined); // una entrada de uso no ejecuta nada
  // una consulta que necesita cliente lo pregunta; dentro de la ficha del cliente lo da por supuesto
  const p = await preguntar('', null, { id: 'ficha-cliente' });
  assert.equal(p.pregunta.slot, 'cliente_id');
  assert.deepEqual(p.pregunta.fichas, [{ id: e.cliente.id, titulo: 'Empresa SL' }]);
  assert.equal((await preguntar('', null, { id: 'ficha-cliente', ruta: `#/clientes/${e.cliente.id}` })).datos.titulo, 'Empresa SL');
  assert.equal(manejadores['asistente:sugerencias']({}, 'albaranes').length, 4);
  assert.equal(manejadores['asistente:sugerencias']({}, 'nada')[0].id, 'primeros-pasos');
});

test('«cuántos clientes…» en plural no pregunta «¿de qué cliente?»: cede a la siguiente respuesta que no lo exige', async () => {
  const { entorno } = require('./helpers');
  const { preguntar } = require('../src/asistente-datos');
  const e = entorno();
  const respuestas = [{ id: 'ficha-cliente', consulta: 'ficha_cliente' }, { id: 'cuantos-tengo', consulta: 'contar' }];
  const motor = { buscar: async () => ({ respuestas: [...respuestas], relacionadas: [], modo: 'modelo' }), mostrar: () => ({ respuestas: [], relacionadas: [], modo: 'modelo' }) };
  const r = await preguntar(motor, e.db, '¿Cuántos clientes tengo?', null, {}, { hoy: '2026-11-28' });
  assert.equal(r.respuestas[0].id, 'cuantos-tengo');
  assert.equal(r.pregunta, undefined);
  assert.equal(r.slots.tipo, 'clientes');
  assert.equal(r.datos.frases[0], 'Tienes 1 cliente.');
  const singular = await preguntar(motor, e.db, 'dame los datos del cliente', null, {}, { hoy: '2026-11-28' });
  assert.equal(singular.pregunta.slot, 'cliente_id');
});
