const test = require('node:test');
const assert = require('node:assert/strict');

// renderer/format.js es un módulo ES: se carga con import().
const formato = import('../renderer/format.js');

test('aNumero entiende cantidades escritas a la española', async () => {
  const { aNumero } = await formato;
  for (const [texto, n] of [['1.000', 1000], ['2.500', 2500], ['1.234,5', 1234.5], ['2,5', 2.5], ['2.5', 2.5], ['0.125', 0.125], ['-3', -3], ['1.234.567', 1234567], [' 12 ', 12], ['0', 0], [',5', 0.5]]) {
    assert.equal(aNumero(texto), n, texto);
  }
  for (const texto of ['', ' ', 'abc', '12a', '1.5,3', '1,2,3', ',', '-', '--1']) assert.ok(Number.isNaN(aNumero(texto)), `«${texto}» no es un número`);
});

test('aCentimos usa el mismo criterio y admite 2 decimales como máximo', async () => {
  const { aCentimos } = await formato;
  for (const [texto, c] of [['1.234', 123400], ['1.234,50', 123450], ['12,5', 1250], ['12.50', 1250], ['-9,99', -999], ['0', 0], ['1155,34', 115534]]) assert.equal(aCentimos(texto), c, texto);
  for (const texto of ['', 'x', '1,234', '0.125']) assert.ok(Number.isNaN(aCentimos(texto)), `«${texto}» no es un importe`);
});

test('aEuros separa siempre los miles y sumarDias tolera una fecha vacía', async () => {
  const { aEuros, sumarDias } = await formato;
  assert.equal(aEuros(115534), '1.155,34');
  assert.equal(aEuros(0), '0,00');
  assert.equal(sumarDias('', 30), '');
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
});
