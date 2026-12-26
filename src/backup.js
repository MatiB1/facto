const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { abrir, MIGRACIONES } = require('./db');
const fechas = require('./fechas');

const EXTENSION = '.facto-backup';
const CONSERVAR = 10;
const CABECERA_SQLITE = 'SQLite format 3\0';

const esquemaDe = (db) => db.prepare("SELECT type, name FROM sqlite_master WHERE type IN ('table', 'trigger', 'view') AND name NOT LIKE 'sqlite_%'").all()
  .map((o) => `${o.type}:${o.name}`).sort();

// Esquema que debe tener una BD de la versión `version`: se obtiene aplicando nuestras migraciones a una BD vacía.
function esquemaEsperado(version) {
  const ref = new Database(':memory:');
  try {
    MIGRACIONES.slice(0, version).forEach((sql) => ref.exec(sql));
    return esquemaDe(ref);
  } finally {
    ref.close();
  }
}

// Comprueba que `ruta` es una copia de Facto utilizable. Devuelve su versión de esquema o lanza Error.
function validarCopia(ruta) {
  let fd;
  try {
    fd = fs.openSync(ruta, 'r');
    const cab = Buffer.alloc(16);
    fs.readSync(fd, cab, 0, 16, 0);
    if (cab.toString('latin1') !== CABECERA_SQLITE) throw new Error('El archivo no es una copia de seguridad de Facto.');
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('No se encuentra el archivo.');
    throw e;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  const copia = new Database(ruta, { readonly: true, fileMustExist: true });
  try {
    const version = copia.pragma('user_version', { simple: true });
    if (version < 1) throw new Error('El archivo no es una copia de seguridad de Facto.');
    if (version > MIGRACIONES.length) throw new Error('La copia es de una versión más nueva de Facto. Actualiza la aplicación.');
    if (copia.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('La copia está dañada.');
    const real = new Set(esquemaDe(copia));
    const esperado = esquemaEsperado(version);
    const falta = esperado.filter((o) => !real.has(o));
    if (falta.length) throw new Error(`La copia está incompleta (falta ${falta[0].split(':')[1]}).`);
    // Una copia no debe traer triggers ni vistas que Facto no haya creado: se ejecutarían sobre tus datos.
    const extra = [...real].filter((o) => !o.startsWith('table:') && !esperado.includes(o));
    if (extra.length) throw new Error(`La copia contiene objetos no reconocidos (${extra[0].split(':')[1]}).`);
    return version;
  } finally {
    copia.close();
  }
}

async function exportar(db, ruta) {
  await db.backup(ruta);
}

const archivosDe = (dir, patron) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => patron.test(f)).sort().reverse() : []);

function podar(dir, patron) {
  for (const f of archivosDe(dir, patron).slice(CONSERVAR)) fs.rmSync(path.join(dir, f), { force: true });
}

// Copia al arrancar, cada hora y al cerrar. Hay una por día, siempre la más reciente; se conservan las 10 últimas.
// Se escribe aparte y se renombra: un corte a medias no estropea la copia buena que ya hubiera.
async function copiaAutomatica(db, dir, { hoy = fechas.hoy() } = {}) {
  if (!db.open) return null;
  const destino = path.join(dir, `facto-${hoy}${EXTENSION}`);
  const tmp = `${destino}.tmp`;
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(tmp, { force: true });
  await db.backup(tmp);
  fs.renameSync(tmp, destino);
  podar(dir, /^facto-\d{4}-\d{2}-\d{2}\.facto-backup$/);
  return destino;
}

// Sustituye la BD abierta por la copia. Valida primero, guarda una copia de lo actual y cierra la conexión:
// después hay que reiniciar la app. Las migraciones pendientes de una copia antigua se aplican antes del cambio.
async function restaurar(db, origen, dirBackups) {
  validarCopia(origen);
  fs.mkdirSync(dirBackups, { recursive: true });
  const tmp = path.join(dirBackups, `restauracion-${process.pid}.tmp`);
  try {
    fs.copyFileSync(origen, tmp);
    abrir(tmp).close(); // aplica migraciones; si fallan, no se toca la BD actual
    const previa = path.join(dirBackups, `pre-restauracion-${new Date().toISOString().replace(/[:.]/g, '-')}${EXTENSION}`);
    await db.backup(previa);
    const rutaBd = db.name;
    db.close();
    for (const sufijo of ['-wal', '-shm']) fs.rmSync(rutaBd + sufijo, { force: true });
    fs.renameSync(tmp, rutaBd);
    podar(dirBackups, /^pre-restauracion-.*\.facto-backup$/);
    return { previa };
  } finally {
    for (const sufijo of ['', '-wal', '-shm']) fs.rmSync(tmp + sufijo, { force: true });
  }
}

module.exports = { exportar, restaurar, copiaAutomatica, validarCopia, EXTENSION, CONSERVAR };
