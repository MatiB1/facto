const fechas = require('./fechas');

const TIPOS = ['factura', 'rectificativa', 'presupuesto', 'proforma', 'albaran'];
const FORMATO_DEFECTO = '{PREFIJO}{AAAA}-{N:4}'; // el mismo que el DEFAULT de series.formato (migración 10)
// Marcadores: {PREFIJO}, {AAAA}, {AA}, {N:k}. Lo demás es texto literal.
const MARCADORES = /\{(PREFIJO|AAAA|AA|N:(\d+))\}/g;

// Devuelve el mensaje de error del formato, o null si es válido.
function errorFormato(formato) {
  if (typeof formato !== 'string') return 'El formato de numeración es obligatorio.';
  if (formato.length > 40) return 'El formato admite 40 caracteres como máximo.';
  const marcas = [...formato.matchAll(MARCADORES)];
  const contadores = marcas.filter((m) => m[2] !== undefined);
  if (contadores.length !== 1) return 'El formato debe llevar exactamente un contador, por ejemplo {N:4}.';
  const k = Number(contadores[0][2]);
  if (k < 1 || k > 8) return 'El contador {N:k} admite de 1 a 8 cifras.';
  if (!marcas.some((m) => m[1] === 'AAAA' || m[1] === 'AA')) return 'El formato debe llevar el año ({AAAA} o {AA}): el contador se reinicia cada año.';
  if (/[{}]/.test(formato.replace(MARCADORES, ''))) return 'El formato tiene un marcador no reconocido. Usa {PREFIJO}, {AAAA}, {AA} o {N:4}.';
  return null;
}

const formatear = (formato, prefijo, anio, n) => formato.replace(MARCADORES, (_m, marca, cifras) =>
  ({ PREFIJO: prefijo, AAAA: String(anio), AA: String(anio % 100).padStart(2, '0') })[marca] ?? String(n).padStart(Number(cifras), '0'));

const EJEMPLOS = [1, 9, 10, 99, 100, 999, 1000, 9999, 10000];
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Expresión que reconoce los números que puede dar el formato (año en curso; el contador, una racha de cifras de al menos k).
const reconocedor = (formato, prefijo, anio) => {
  let fin = 0;
  let re = '';
  for (const m of formato.matchAll(MARCADORES)) {
    re += escapar(formato.slice(fin, m.index));
    re += { PREFIJO: escapar(prefijo), AAAA: String(anio), AA: String(anio % 100).padStart(2, '0') }[m[1]] ?? `\\d{${m[2]},}`;
    fin = m.index + m[0].length;
  }
  return new RegExp(`^${re}${escapar(formato.slice(fin))}$`);
};

// Rechaza un formato que pueda dar los mismos números que otra serie (en cualquier dirección). `id`: la serie que se edita, si ya existe.
function comprobarColision(db, id, prefijo, formato, anio) {
  const miRe = reconocedor(formato, prefijo, anio);
  for (const o of db.prepare('SELECT id, prefijo, nombre, formato FROM series WHERE id IS NOT ?').all(id ?? null)) {
    const suRe = reconocedor(o.formato, o.prefijo, anio);
    const choca = EJEMPLOS.some((n) => suRe.test(formatear(formato, prefijo, anio, n)) || miRe.test(formatear(o.formato, o.prefijo, anio, n)));
    if (choca) throw new Error(`El formato podría generar los mismos números que la serie ${o.nombre} (${o.prefijo}). Cambia el formato o añade el prefijo {PREFIJO}.`);
  }
}

// ultimo = último número usado en el año de `hoy` (0 si aún no hay); siguiente = el número que saldrá al emitir.
const listar = (db, { hoy = fechas.hoy() } = {}) => db.prepare(`SELECT s.id, s.tipo, s.prefijo, s.nombre, s.formato,
  COALESCE((SELECT c.ultimo FROM contadores c WHERE c.serie_id = s.id AND c.anio = ?), 0) AS ultimo FROM series s ORDER BY s.id`).all(Number(hoy.slice(0, 4)))
  .map((s) => ({ ...s, siguiente: formatear(s.formato, s.prefijo, Number(hoy.slice(0, 4)), s.ultimo + 1) }));

function crear(db, { tipo, prefijo, nombre }, { hoy = fechas.hoy() } = {}) {
  prefijo = String(prefijo ?? '').trim().toUpperCase();
  nombre = String(nombre ?? '').trim();
  if (!TIPOS.includes(tipo)) throw new Error('Tipo de serie no válido.');
  if (!/^[A-Z]{1,4}$/.test(prefijo)) throw new Error('El prefijo debe tener de 1 a 4 letras.');
  if (!nombre) throw new Error('El nombre de la serie es obligatorio.');
  if (db.prepare('SELECT 1 FROM series WHERE prefijo = ?').get(prefijo)) throw new Error(`Ya existe una serie con el prefijo ${prefijo}.`);
  comprobarColision(db, null, prefijo, FORMATO_DEFECTO, Number(hoy.slice(0, 4)));
  const { lastInsertRowid } = db.prepare('INSERT INTO series (tipo, prefijo, nombre) VALUES (?, ?, ?)').run(tipo, prefijo, nombre);
  return listar(db, { hoy }).find((x) => x.id === Number(lastInsertRowid));
}

function actualizar(db, id, { formato, ultimo }, { hoy = fechas.hoy() } = {}) {
  const serie = db.prepare('SELECT * FROM series WHERE id = ?').get(id);
  if (!serie) throw new Error('La serie no existe.');
  const error = errorFormato(formato);
  if (error) throw new Error(error);
  ultimo = Number(ultimo);
  if (!Number.isInteger(ultimo) || ultimo < 0) throw new Error('El último número usado debe ser un entero de 0 o más.');
  const anio = Number(hoy.slice(0, 4));
  comprobarColision(db, id, serie.prefijo, formato, anio);
  const siguiente = formatear(formato, serie.prefijo, anio, ultimo + 1);
  if (db.prepare('SELECT 1 FROM documentos WHERE numero = ?').get(siguiente)) {
    throw new Error(`El siguiente número (${siguiente}) ya existe en otro documento. Sube el último número usado.`);
  }
  db.transaction(() => {
    db.prepare('UPDATE series SET formato = ? WHERE id = ?').run(formato, id);
    db.prepare('INSERT INTO contadores (serie_id, anio, ultimo) VALUES (?, ?, ?) ON CONFLICT (serie_id, anio) DO UPDATE SET ultimo = excluded.ultimo').run(id, anio, ultimo);
  })();
  return listar(db, { hoy }).find((x) => x.id === id);
}

module.exports = { listar, crear, actualizar, formatear, errorFormato, TIPOS, FORMATO_DEFECTO };
