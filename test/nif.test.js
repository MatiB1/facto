const test = require('node:test');
const assert = require('node:assert/strict');
const { tipoNif, nifValido } = require('../src/nif');

test('DNI válidos e inválidos', () => {
  assert.equal(tipoNif('12345678Z'), 'DNI');
  assert.equal(tipoNif('12345678z'), 'DNI');
  assert.equal(tipoNif(' 12345678-Z '), 'DNI');
  assert.equal(tipoNif('12.345.678 Z'), 'DNI');
  assert.equal(tipoNif('12345678A'), null);
  assert.equal(tipoNif('1234567Z'), null);
});

test('NIE válidos e inválidos', () => {
  assert.equal(tipoNif('X1234567L'), 'NIE');
  assert.equal(tipoNif('x1234567l'), 'NIE');
  assert.equal(tipoNif('Y1234567X'), 'NIE');
  assert.equal(tipoNif('Z1234567R'), 'NIE');
  assert.equal(tipoNif('X1234567A'), null);
});

test('CIF con control numérico, de letra y casos inválidos', () => {
  assert.equal(tipoNif('A58818501'), 'CIF');
  assert.equal(tipoNif('b12345674'), 'CIF');
  assert.equal(tipoNif('Q2826000H'), 'CIF'); // Q exige letra
  assert.equal(tipoNif('A58818502'), null);
  assert.equal(tipoNif('Q28260008'), null); // control numérico donde se exige letra
  assert.equal(tipoNif('A5881850A'), null); // control de letra donde se exige número
});

test('vacío y basura', () => {
  for (const v of ['', null, undefined, 'hola', '00000000']) assert.equal(nifValido(v), false);
});
