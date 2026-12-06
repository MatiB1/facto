const test = require('node:test');
const assert = require('node:assert/strict');
const { periodo, numeroDocumento, sinNumero, clientes, tipo } = require('../src/entidades');
const datos = require('./fixtures/asistente-datos.json');

const HOY = datos.hoy; // 2026-11-28, sábado
const rango = (texto, hoy = HOY) => { const p = periodo(texto, hoy); return p && [p.desde, p.hasta]; };

test('periodo: todos los casos de la evaluación de datos', () => {
  for (const c of datos.casos.filter((x) => 'periodo' in x)) {
    const p = periodo(c.pregunta, HOY);
    assert.deepEqual(p && { desde: p.desde, hasta: p.hasta }, c.periodo, c.pregunta);
  }
});

test('periodo: días, semanas, meses, trimestres y años', () => {
  assert.deepEqual(rango('hoy'), ['2026-11-28', '2026-11-28']);
  assert.deepEqual(rango('ayer'), ['2026-11-27', '2026-11-27']);
  assert.deepEqual(rango('esta semana'), ['2026-11-23', '2026-11-29']);
  assert.deepEqual(rango('la semana pasada'), ['2026-11-16', '2026-11-22']);
  assert.deepEqual(rango('este mes'), ['2026-11-01', '2026-11-30']);
  assert.deepEqual(rango('el mes pasado'), ['2026-10-01', '2026-10-31']);
  assert.deepEqual(rango('en marzo'), ['2026-03-01', '2026-03-31']);
  assert.deepEqual(rango('en diciembre'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(rango('noviembre'), ['2026-11-01', '2026-11-30']);
  assert.deepEqual(rango('marzo de 2025'), ['2025-03-01', '2025-03-31']);
  assert.deepEqual(rango('este trimestre'), ['2026-10-01', '2026-12-31']);
  assert.deepEqual(rango('el trimestre pasado'), ['2026-07-01', '2026-09-30']);
  for (const t of ['primer trimestre', '1T', '1er trimestre', 'T1']) assert.deepEqual(rango(t), ['2026-01-01', '2026-03-31'], t);
  assert.deepEqual(rango('cuarto trimestre de 2025'), ['2025-10-01', '2025-12-31']);
  assert.deepEqual(rango('este año'), ['2026-01-01', '2026-12-31']);
  assert.deepEqual(rango('el año pasado'), ['2025-01-01', '2025-12-31']);
  assert.deepEqual(rango('en 2024'), ['2024-01-01', '2024-12-31']);
  assert.deepEqual(rango('desde marzo'), ['2026-03-01', '2026-11-28']);
  assert.deepEqual(rango('últimos 30 días'), ['2026-10-30', '2026-11-28']);
  assert.deepEqual(rango('últimos 3 meses'), ['2026-08-29', '2026-11-28']);
  assert.deepEqual(rango('próximos 15 días'), ['2026-11-28', '2026-12-12']);
  assert.equal(periodo('cuanto me debe lopez', HOY), null);
});

test('periodo: la etiqueta es legible', () => {
  assert.equal(periodo('en marzo', HOY).etiqueta, 'en marzo de 2026');
  assert.equal(periodo('el año pasado', HOY).etiqueta, 'el año pasado');
  assert.equal(periodo('este mes', HOY).etiqueta, 'este mes');
  assert.equal(periodo('en 2024', HOY).etiqueta, 'en 2024');
});

test('periodo: bordes de año y bisiesto', () => {
  assert.deepEqual(rango('en enero', '2026-01-15'), ['2026-01-01', '2026-01-31']);
  assert.deepEqual(rango('en febrero', '2026-01-15'), ['2025-02-01', '2025-02-28']);
  assert.deepEqual(rango('en febrero de 2028', HOY), ['2028-02-01', '2028-02-29']);
  assert.deepEqual(rango('el mes pasado', '2026-01-10'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(rango('el trimestre pasado', '2026-02-10'), ['2025-10-01', '2025-12-31']);
  assert.deepEqual(rango('la semana pasada', '2026-01-02'), ['2025-12-22', '2025-12-28']);
  assert.deepEqual(rango('esta semana', '2026-01-02'), ['2025-12-29', '2026-01-04']);
});

test('periodo: un número de documento no cuenta como año', () => {
  assert.equal(periodo('estado de la F2026-0007', HOY), null);
});

test('numeroDocumento: los de la evaluación, normalización e inválidos', () => {
  for (const c of datos.casos.filter((x) => 'numero' in x)) assert.equal(numeroDocumento(c.pregunta), c.numero, c.pregunta);
  assert.equal(numeroDocumento('f2026-12'), 'F2026-0012');
  assert.equal(numeroDocumento('la PF2026-3 ya está'), 'PF2026-0003');
  assert.equal(numeroDocumento('F 2026-7'), 'F2026-0007');
  assert.equal(numeroDocumento('de 2026-1'), null);
  assert.equal(numeroDocumento('la factura 12345'), null);
  assert.equal(numeroDocumento('F26-0007'), null);
});

test('numeroDocumento: números de cualquier formato, comparados con los reales de la BD', () => {
  const reales = ['0260687', 'F-26/006', 'AB 26-12', 'F2026-0001'];
  assert.equal(numeroDocumento('muéstrame la factura 0260687', reales), '0260687');
  assert.equal(numeroDocumento('¿cuánto es 0260687?', reales), '0260687');
  assert.equal(numeroDocumento('la f-26/006.', reales), 'F-26/006');
  assert.equal(numeroDocumento('la ab26-12 y eso', reales), 'AB 26-12'); // sin espacios y sin mayúsculas
  assert.equal(numeroDocumento('la ab 26-12', reales), 'AB 26-12');
  assert.equal(numeroDocumento('f2026-1', reales), 'F2026-0001'); // el patrón por defecto sigue valiendo
  assert.equal(numeroDocumento('la factura 0260688', reales), null);
  assert.equal(numeroDocumento('la factura 0260687', []), null);
  assert.equal(sinNumero('la 0260687 de enero', ' la factura ', reales), 'la  la factura  de enero');
});

const lista = datos.clientes.map((nombre, i) => ({ id: i + 1, nombre, nif: ['B12345678', 'B87654321', '12345678Z', '23456789D', 'B11111111', 'B22222222'][i] }));
const hallar = (texto) => clientes(texto, lista).encontrados.map((c) => c.nombre);

test('clientes: exacto, sin acentos, con errata, ambiguo, por NIF y sin coincidencia', () => {
  assert.deepEqual(hallar('cuanto me debe construcciones lopez'), ['Construcciones López SL']);
  assert.deepEqual(hallar('¿Cuánto me debe Diseños Nórdicos?'), ['Diseños Nórdicos SL']);
  assert.deepEqual(hallar('que me debe maria garcia'), ['María García Pérez']);
  assert.deepEqual(hallar('talleres martin tiene algo pendiente'), ['Talleres Martín']);
  assert.deepEqual(hallar('construcciones lopes'), ['Construcciones López SL']); // errata
  assert.deepEqual(hallar('el bar el puerto tiene facturas vencidas?'), ['Bar El Puerto']);
  assert.deepEqual(hallar('lopez asesores me ha pagado todo?'), ['López Asesores SLP']);
  assert.deepEqual(hallar('cuanto me debe lopez').sort(), ['Construcciones López SL', 'López Asesores SLP']);
  assert.deepEqual(hallar('facturas de b87654321'), ['López Asesores SLP']);
  assert.deepEqual(hallar('cuanto me debe pepe ruiz'), []);
  assert.deepEqual(hallar('cuanto dinero me deben en total'), []);
  assert.deepEqual(hallar('que iva lleva un libro'), []);
});

test('clientes: el tramo es el texto que coincidió', () => {
  assert.equal(clientes('cuanto me debe construcciones lopez este mes', lista).tramo, 'construcciones lopez');
  assert.equal(clientes('cuanto me debe pepe ruiz', lista).tramo, '');
});

test('clientes: las palabras de dominio no identifican a nadie', () => {
  const otras = [{ id: 1, nombre: 'Facturas Rápidas SL', nif: '' }, { id: 2, nombre: 'Rápido Envío SL', nif: '' }];
  assert.deepEqual(clientes('facturas del cliente', otras).encontrados, []);
});

test('tipo: singular y plural, con y sin tilde, y la evaluación de datos', () => {
  for (const c of datos.casos.filter((x) => 'tipo' in x)) assert.equal(tipo(c.pregunta), c.tipo, c.pregunta);
  const casos = {
    'Número de clientes': 'clientes', '¿Cuántos productos tengo?': 'productos', '¿Cuántas facturas he hecho?': 'facturas', 'cuantos presupuestos': 'presupuestos',
    '¿Cuántos albaranes he emitido?': 'albaranes', 'cuántos albarán': 'albaranes', 'una proforma': 'proformas', '¿Cuántas recurrentes tengo?': 'recurrentes',
    'cuantas facturas recurrentes': 'recurrentes', 'cuantas facturas a un cliente': 'facturas', 'cuantos clientes tengo por facturar': 'clientes',
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(tipo(texto), esperado, texto);
  assert.equal(tipo('cuanto me debe lopez'), null);
  assert.equal(tipo('que me queda por facturar'), null); // «facturar» no es «factura»
});
