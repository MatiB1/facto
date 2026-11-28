const test = require('node:test');
const assert = require('node:assert/strict');
const { abrir } = require('../src/db');
const config = require('../src/config');
const series = require('../src/series');

const datos = () => ({
  emisor: { nombre: 'Ana Pérez', nif: '12345678z', calle: 'Mayor 1', cp: '28001', poblacion: 'Madrid', provincia: 'Madrid', email: 'ana@example.com' },
  defectos: { irpf: 15, iva: 21, dias_vencimiento: 30 },
});

test('sin emisor configurado devuelve null y valores por defecto', () => {
  const db = abrir();
  const c = config.obtener(db);
  assert.deepEqual([c.emisor, c.defectos, c.ajustes.verifactu_entorno], [null, config.DEFECTOS, 'pruebas']);
});

test('guarda y normaliza el emisor', () => {
  const db = abrir();
  const r = config.guardar(db, datos());
  assert.equal(r.emisor.nif, '12345678Z');
  assert.equal(config.obtener(db).defectos.irpf, 15);
});

test('rechaza datos inválidos con todos los motivos', () => {
  const db = abrir();
  const d = datos();
  d.emisor.nif = '12345678A'; d.emisor.cp = '123'; d.defectos.irpf = 5; d.emisor.iban = 'ES0000000000000000000000';
  assert.throws(() => config.guardar(db, d), (e) => /NIF/.test(e.message) && /postal/.test(e.message) && /IRPF/.test(e.message) && /IBAN/.test(e.message));
  assert.equal(config.obtener(db).emisor, null);
});

test('acepta un IBAN real y rechaza un logo que no es imagen', () => {
  const db = abrir();
  const d = datos();
  d.emisor.iban = 'ES91 2100 0418 4502 0005 1332';
  assert.equal(config.guardar(db, d).emisor.iban, 'ES9121000418450200051332');
  d.emisor.logo = 'data:text/html;base64,AAAA';
  assert.throws(() => config.guardar(db, d), /logo/);
});

test('series por defecto y creación', () => {
  const db = abrir();
  assert.deepEqual(series.listar(db).map((s) => s.prefijo), ['F', 'R', 'P', 'PF', 'A']);
  assert.equal(series.crear(db, { tipo: 'factura', prefijo: 'b', nombre: 'Actividad B' }).prefijo, 'B');
  assert.throws(() => series.crear(db, { tipo: 'factura', prefijo: 'F', nombre: 'x' }), /Ya existe/);
  assert.throws(() => series.crear(db, { tipo: 'otro', prefijo: 'Z', nombre: 'x' }), /Tipo/);
});

test('ajustes: valor por defecto, guardado y validación', () => {
  const db = abrir();
  assert.equal(config.ajuste(db, 'verifactu_entorno'), 'pruebas');
  assert.equal(config.guardarAjustes(db, { verifactu_entorno: 'produccion' }).verifactu_entorno, 'produccion');
  assert.throws(() => config.guardarAjustes(db, { verifactu_entorno: 'otro' }), /entorno/);
  assert.throws(() => config.guardarAjustes(db, { inventado: 1 }), /desconocido/);
  assert.equal(config.ajuste(db, 'tema'), 'system');
  assert.equal(config.guardarAjustes(db, { tema: 'dark' }).tema, 'dark');
  assert.throws(() => config.guardarAjustes(db, { tema: 'azul' }), /tema/);
});
