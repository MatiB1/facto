const test = require('node:test');
const assert = require('node:assert/strict');
const { aNumero, aFecha, aNif, coincide, distancia, tintaEn, separadorDecimal, ajustarRobusto, aplicar, filasDe, COLUMNAS } = require('../src/ocr');
const { PLANTILLA_ALBARAN_DEFECTO } = require('../src/config');

test('aNumero normaliza coma decimal, miles y confusiones típicas', () => {
  assert.equal(aNumero('13,90'), 13.9);
  assert.equal(aNumero('3.5'), 3.5);
  assert.equal(aNumero('1.250,50'), 1250.5);
  assert.equal(aNumero('12 €'), 12);
  assert.equal(aNumero('l2'), 12);
  assert.equal(aNumero('O,5'), 0.5);
  assert.equal(aNumero(''), null);
  assert.equal(aNumero('abc'), null);
});

test('aFecha entiende barras, guiones y el "1" por "/" que lee TrOCR', () => {
  assert.equal(aFecha('5/12/26'), '2026-12-05');
  assert.equal(aFecha('05-12-2026'), '2026-12-05');
  assert.equal(aFecha('91812026'), '2026-08-09');
  assert.equal(aFecha('31/2/2026'), null);
  assert.equal(aFecha('hola'), null);
});

test('aNif recalcula la letra del DNI y deja intactos los CIF', () => {
  assert.equal(aNif('12.345.678-Z'), '12345678Z');
  assert.equal(aNif('123456782'), '12345678Z'); // la Z leída como 2
  assert.equal(aNif('b12345678'), 'B12345678');
});

test('coincide tolera un error de lectura en palabras largas, no en cortas', () => {
  assert.equal(distancia('quimicos', 'quimicos'), 0);
  assert.ok(coincide('Químicos', 'quimicos'));
  assert.ok(coincide('Quimicas', 'quimicos'));
  assert.ok(!coincide('Productos', 'quimicos'));
  assert.ok(!coincide('Film', 'fila')); // 4 letras: sin tolerancia
});

// Papel de 200 de claro con "tinta" de 40.
const imagen = (w, h, pintar = () => false) => {
  const g = new Uint8Array(w * h).fill(200);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pintar(x, y)) g[y * w + x] = 40;
  return g;
};

test('tintaEn: celda vacía, con motas o con línea clara no cuenta; con trazo sí', () => {
  assert.equal(tintaEn(imagen(60, 30), 60, [0, 0, 60, 30]).hay, false);
  const mota = imagen(60, 30, (x, y) => x === 10 && y === 10);
  assert.equal(tintaEn(mota, 60, [0, 0, 60, 30]).hay, false);
  const trazo = imagen(60, 30, (x, y) => x >= 20 && x < 24 && y >= 5 && y < 25); // un "1"
  const t = tintaEn(trazo, 60, [0, 0, 60, 30]);
  assert.equal(t.hay, true);
  assert.deepEqual(t.caja, [20, 5, 24, 25]);
});

test('separadorDecimal localiza la coma baja entre dos cifras', () => {
  const cifra = (x0) => ({ x0, x1: x0 + 10, y0: 0, y1: 20, n: 80 });
  const coma = { x0: 24, x1: 26, y0: 16, y1: 23, n: 10 };
  const r = separadorDecimal([cifra(0), cifra(14), coma, cifra(30)]);
  assert.equal(r.izq.length, 2);
  assert.equal(r.der.length, 1);
  assert.equal(separadorDecimal([cifra(0), cifra(14)]), null);
  assert.equal(separadorDecimal([cifra(0), coma]), null); // sin cifra a la derecha
});

test('ajustarRobusto recupera giro y escala e ignora una ancla errónea', () => {
  const tr = ([x, y]) => [1.2 * (x * Math.cos(0.05) - y * Math.sin(0.05)) + 30, 1.2 * (x * Math.sin(0.05) + y * Math.cos(0.05)) - 10];
  const pts = [[100, 100], [900, 120], [500, 700], [200, 1200], [950, 1100]];
  const pares = pts.map((p) => [p, tr(p)]);
  pares[2][1] = [pares[2][1][0] + 200, pares[2][1][1] - 150]; // palabra mal casada
  const { t, usados } = ajustarRobusto(pares, 8);
  assert.equal(usados, 4);
  const [x, y] = aplicar(t, [600, 600]);
  const [ex, ey] = tr([600, 600]);
  assert.ok(Math.hypot(x - ex, y - ey) < 0.5);
});

test('la plantilla por defecto cuadra con las filas impresas del formulario; otra distinta, no', () => {
  assert.equal(filasDe(PLANTILLA_ALBARAN_DEFECTO, 0).length, COLUMNAS[0].yq.length - 1);
  const derecha = filasDe(PLANTILLA_ALBARAN_DEFECTO, 1);
  assert.equal(derecha.length, COLUMNAS[1].yq.length - 1);
  assert.equal(derecha.filter((f) => f.tipo === 'otro' || f.tipo === 'otros-cab').length, 11);
  const corta = structuredClone(PLANTILLA_ALBARAN_DEFECTO);
  corta.columnas[0][0].productos.pop();
  assert.throws(() => filasDe(corta, 0), /no coincide con el formulario/);
});
