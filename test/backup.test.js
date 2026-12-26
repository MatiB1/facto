const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { entorno } = require('./helpers');
const { abrir, MIGRACIONES } = require('../src/db');
const documentos = require('../src/documentos');
const backup = require('../src/backup');

const carpeta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'facto-test-'));
const EMIT = { hoy: '2030-01-01' };
const numeros = (db) => db.prepare("SELECT numero FROM documentos WHERE estado = 'emitida' ORDER BY id").all().map((d) => d.numero);

test('exportar, crear una factura, restaurar: la factura nueva desaparece y queda copia previa', async () => {
  const dir = carpeta();
  const rutaBd = path.join(dir, 'facto.db');
  const e = entorno(rutaBd);
  documentos.emitir(e.db, e.borrador('2026-11-01').id, EMIT);
  const copia = path.join(dir, `mi-copia${backup.EXTENSION}`);
  await backup.exportar(e.db, copia);
  documentos.emitir(e.db, e.borrador('2026-11-02').id, EMIT);
  assert.deepEqual(numeros(e.db), ['F2026-0001', 'F2026-0002']);

  const { previa } = await backup.restaurar(e.db, copia, path.join(dir, 'backups'));
  assert.equal(e.db.open, false);
  const restaurada = abrir(rutaBd);
  assert.deepEqual(numeros(restaurada), ['F2026-0001']);
  // la copia automática previa a la restauración conserva lo que había (las dos facturas)
  const antes = new Database(previa, { readonly: true });
  assert.equal(antes.prepare("SELECT COUNT(*) AS n FROM documentos WHERE estado = 'emitida'").get().n, 2);
  antes.close();
  // la BD restaurada sigue funcionando: el contador continúa tras la restaurada
  const e2 = documentos.emitir(restaurada, documentos.guardar(restaurada, { ...documentos.nuevo(restaurada, 'factura', { hoy: '2026-11-03' }), cliente_id: 1, lineas: [{ descripcion: 'x', cantidad: 1, precio_unitario: 100, tipo_iva: 21 }] }).id, EMIT);
  assert.equal(e2.numero, 'F2026-0002');
  restaurada.close();
  assert.deepEqual(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.endsWith('.tmp')), []);
});

test('validarCopia rechaza archivos que no son de Facto', () => {
  const dir = carpeta();
  const escribir = (n, c) => { const r = path.join(dir, n); fs.writeFileSync(r, c); return r; };
  assert.throws(() => backup.validarCopia(path.join(dir, 'no-existe')), /No se encuentra/);
  assert.throws(() => backup.validarCopia(escribir('texto.txt', 'hola mundo, esto no es sqlite')), /no es una copia/);
  const otra = path.join(dir, 'otra.db');
  const o = new Database(otra); o.exec('CREATE TABLE x (a)'); o.close();
  assert.throws(() => backup.validarCopia(otra), /no es una copia/); // user_version 0

  const mod = (nombre, sql, version) => {
    const ruta = path.join(dir, nombre);
    const d = abrir(ruta); d.exec(sql); if (version) d.pragma(`user_version = ${version}`); d.close();
    return ruta;
  };
  assert.throws(() => backup.validarCopia(mod('nueva.db', 'SELECT 1', MIGRACIONES.length + 1)), /más nueva/);
  assert.throws(() => backup.validarCopia(mod('incompleta.db', 'DROP TABLE cobros')), /incompleta \(falta cobros\)/);
  assert.throws(() => backup.validarCopia(mod('trigger.db', 'CREATE TRIGGER malo AFTER INSERT ON config BEGIN DELETE FROM clientes; END')), /no reconocidos \(malo\)/);
  assert.throws(() => backup.validarCopia(mod('vista.db', 'CREATE VIEW v AS SELECT 1')), /no reconocidos \(v\)/);
  const buena = path.join(dir, 'buena.db'); abrir(buena).close();
  assert.equal(backup.validarCopia(buena), MIGRACIONES.length);
});

test('restaurar una copia antigua aplica las migraciones pendientes', async () => {
  const dir = carpeta();
  const antigua = path.join(dir, 'v3.facto-backup');
  const d = new Database(antigua);
  MIGRACIONES.slice(0, 3).forEach((sql) => d.exec(sql));
  d.pragma('user_version = 3');
  d.prepare("INSERT INTO clientes (nombre) VALUES ('Cliente antiguo')").run();
  d.close();
  const rutaBd = path.join(dir, 'facto.db');
  const actual = abrir(rutaBd);
  await backup.restaurar(actual, antigua, path.join(dir, 'backups'));
  const r = abrir(rutaBd);
  assert.equal(r.pragma('user_version', { simple: true }), MIGRACIONES.length);
  assert.equal(r.prepare('SELECT nombre FROM clientes').get().nombre, 'Cliente antiguo');
  assert.ok(r.prepare("SELECT 1 FROM sqlite_master WHERE name = 'registros_facturacion'").get());
  r.close();
});

test('una restauración inválida no toca la BD actual', async () => {
  const dir = carpeta();
  const e = entorno(path.join(dir, 'facto.db'));
  const falsa = path.join(dir, 'falsa.facto-backup');
  fs.writeFileSync(falsa, 'no soy sqlite, soy un archivo de texto cualquiera');
  await assert.rejects(backup.restaurar(e.db, falsa, path.join(dir, 'backups')), /no es una copia/);
  assert.equal(e.db.open, true);
  assert.equal(e.db.prepare('SELECT COUNT(*) AS n FROM clientes').get().n, 1);
});

test('copia automática: una al día y se conservan las 10 últimas', async () => {
  const dir = carpeta();
  const backups = path.join(dir, 'backups');
  const e = entorno(path.join(dir, 'facto.db'));
  assert.ok(await backup.copiaAutomatica(e.db, backups, { hoy: '2026-11-01' }));
  e.borrador('2026-11-01');
  const hoy = await backup.copiaAutomatica(e.db, backups, { hoy: '2026-11-01' }); // la del día se sustituye por la más reciente
  fs.copyFileSync(hoy, path.join(dir, 'mirar.db')); // abrirla en su carpeta dejaría allí archivos -wal y -shm
  const copia = new Database(path.join(dir, 'mirar.db'));
  assert.equal(copia.prepare('SELECT COUNT(*) AS n FROM documentos').get().n, 1);
  copia.close();
  for (let d = 2; d <= 12; d++) await backup.copiaAutomatica(e.db, backups, { hoy: `2026-11-${String(d).padStart(2, '0')}` });
  const archivos = fs.readdirSync(backups).sort();
  assert.equal(archivos.length, backup.CONSERVAR);
  assert.equal(archivos[0], 'facto-2026-11-03.facto-backup'); // las dos más antiguas se borraron
  assert.equal(archivos.at(-1), 'facto-2026-11-12.facto-backup');
  assert.equal(backup.validarCopia(path.join(backups, archivos[0])), MIGRACIONES.length);
  e.db.close();
  assert.equal(await backup.copiaAutomatica(e.db, backups, { hoy: '2026-11-20' }), null); // BD cerrada (tras restaurar): no hace nada
});
