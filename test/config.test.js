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

test('formato de numeración: marcadores, validación y salida (el de por defecto reproduce los números actuales)', () => {
  assert.equal(series.formatear(series.FORMATO_DEFECTO, 'F', 2026, 7), 'F2026-0007');
  assert.equal(series.formatear('{PREFIJO}-{AA}/{N:3}', 'FA', 2026, 12), 'FA-26/012');
  assert.equal(series.formatear('{N:2}.{AAAA}', 'F', 2026, 123), '123.2026'); // el contador crece más que su ancho
  assert.equal(series.formatear('{AA}{N:8}', 'F', 2005, 1), '0500000001');
  for (const f of [series.FORMATO_DEFECTO, '{AA}{N:1}', '{N:8}-{AAAA}', 'Fra {PREFIJO} {AAAA}/{N:5}']) assert.equal(series.errorFormato(f), null, f);
  const malos = [
    ['{PREFIJO}{AAAA}', /exactamente un contador/], ['{AAAA}-{N:4}{N:2}', /exactamente un contador/],
    ['{PREFIJO}-{N:4}', /año/], ['{AAAA}-{N:0}', /1 a 8/], ['{AAAA}-{N:9}', /1 a 8/],
    ['{AAAA}-{N:4}-{X}', /no reconocido/], ['{AAAA}-{N}', /contador/], ['', /contador/], [null, /obligatorio/],
    ['{PREFIJO}{AAAA}-{N:4}'.padEnd(41, 'x'), /40 caracteres/],
  ];
  for (const [f, re] of malos) assert.match(series.errorFormato(f) ?? '', re, String(f));
  assert.equal(series.errorFormato('{PREFIJO}{AAAA}-{N:4}'.padEnd(40, 'x')), null);
});

test('series.listar devuelve formato y último número del año; crear devuelve el formato por defecto', () => {
  const db = abrir();
  assert.deepEqual(series.listar(db, { hoy: '2026-05-01' })[0], { id: 1, tipo: 'factura', prefijo: 'F', nombre: 'Facturas', formato: '{PREFIJO}{AAAA}-{N:4}', ultimo: 0 });
  assert.equal(series.crear(db, { tipo: 'factura', prefijo: 'B', nombre: 'B' }).formato, '{PREFIJO}{AAAA}-{N:4}');
  const s = series.actualizar(db, 1, { formato: '{PREFIJO}{AA}-{N:3}', ultimo: '41' }, { hoy: '2026-05-01' });
  assert.deepEqual([s.formato, s.ultimo], ['{PREFIJO}{AA}-{N:3}', 41]);
});

test('un diseño guardado sin aviso sigue siendo válido al leerlo; el aviso se valida al guardar', () => {
  const db = abrir();
  const { aviso, ...antiguo } = { ...config.DISENO_DEFECTO, plantilla: 'moderna', color: '#112233' };
  assert.ok(aviso);
  config.escribir(db, 'diseno_pdf', antiguo); // como lo dejó una versión anterior
  const leido = config.obtener(db).ajustes.diseno_pdf;
  assert.deepEqual(leido, { ...antiguo, aviso });
  assert.ok(config.disenoValido(leido));
  assert.equal(config.disenoValido(antiguo), false); // el diseño "en bruto" sin aviso no es válido: hay que completarlo al leer
  assert.equal(config.obtener(abrir()).ajustes.diseno_pdf.plantilla, 'talonario');
  assert.ok(config.disenoValido(config.DISENO_DEFECTO));
  for (const mal of ['x'.repeat(501), 'a\n'.repeat(9), 5]) assert.throws(() => config.guardarAjustes(db, { diseno_pdf: { ...config.DISENO_DEFECTO, aviso: mal } }), /diseño/);
  assert.equal(config.guardarAjustes(db, { diseno_pdf: { ...config.DISENO_DEFECTO, aviso: 'a\n'.repeat(8) } }).diseno_pdf.aviso, 'a\n'.repeat(8));
});

test('plantilla_albaran: el valor por defecto es válido y las estructuras no válidas se rechazan con un mensaje claro', () => {
  const db = abrir();
  const def = config.PLANTILLA_ALBARAN_DEFECTO;
  assert.deepEqual(config.obtener(db).ajustes.plantilla_albaran, def);
  assert.deepEqual(config.obtener(db).plantilla_albaran_defecto, def);
  assert.equal(config.guardarAjustes(db, { plantilla_albaran: def }).plantilla_albaran.columnas.length, 2);
  const fam = (extra = {}) => ({ titulo: 'Familia', unidad: 'Cantidad', productos: ['Uno'], ...extra });
  const con = (c1, c2 = [fam()]) => ({ columnas: [c1, c2] });
  const malos = [
    [null, /2 columnas/], [{}, /2 columnas/], [{ columnas: [[fam()]] }, /2 columnas/], [{ columnas: [[fam()], [fam()], [fam()]] }, /2 columnas/],
    [con([]), /columna 1 necesita al menos una familia/], [con([fam({ titulo: ' ' })]), /Columna 1, familia 1: el título/],
    [con([fam(), fam({ unidad: 'Kilos' })]), /Columna 1, familia 2 .*Litros o Cantidad/], [con([fam()], [fam({ productos: [] })]), /Columna 2, familia 1 .*al menos un producto/],
    [con([fam({ productos: ['Uno', ''] })]), /no pueden estar vacíos/], [con([fam({ productos: 'Uno' })]), /al menos un producto/],
    [con([fam({ productos: Array.from({ length: 45 }, (_, i) => `P${i}`) })]), /46 filas.*máximo es 45/],
  ];
  for (const [v, re] of malos) {
    assert.throws(() => config.guardarAjustes(db, { plantilla_albaran: v }), (e) => re.test(e.message), JSON.stringify(v)?.slice(0, 60));
  }
  assert.deepEqual(config.obtener(db).ajustes.plantilla_albaran, def); // nada se guardó
  const justa = con([fam({ productos: Array.from({ length: 44 }, (_, i) => `P${i}`) })]); // 1 cabecera + 44 = 45
  assert.equal(config.guardarAjustes(db, { plantilla_albaran: justa }).plantilla_albaran.columnas[0][0].productos.length, 44);
});
