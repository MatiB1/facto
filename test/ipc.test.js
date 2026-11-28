const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { entorno } = require('./helpers');
const { registrar } = require('../src/ipc');

// Cada método que declara preload.js debe tener manejador en src/ipc.js, y al revés.
test('preload.js y src/ipc.js declaran los mismos canales', () => {
  const canales = new Set();
  registrar({ handle: (canal) => canales.add(canal) }, entorno().db, {});
  const fuente = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const dominios = fuente.match(/const DOMINIOS = \{([\s\S]*?)\n\};/)[1];
  const declarados = [...dominios.matchAll(/(\w+): \[([^\]]*)\]/g)]
    .flatMap(([, dominio, metodos]) => [...metodos.matchAll(/'(\w+)'/g)].map(([, m]) => `${dominio}:${m}`));
  assert.ok(declarados.includes('mail:historial'));
  assert.deepEqual(declarados.filter((c) => !canales.has(c)), []);
  assert.deepEqual([...canales].filter((c) => c !== 'ping' && !declarados.includes(c)), []);
});
