const { nifValido, normalizarNif } = require('./nif');
const { IRPF } = require('./config');
const { sinTildes } = require('./db');

const TIPOS_ID = ['NIF', 'NIF-IVA', 'PASAPORTE', 'OTRO'];
const COLUMNAS = ['nombre', 'tipo_id', 'nif', 'direccion', 'cp', 'poblacion', 'provincia', 'pais', 'email', 'telefono',
  'recargo_equivalencia', 'irpf_pct', 'dias_vencimiento', 'notas'];

const t = (v) => String(v ?? '').trim();
const opcionalEntero = (v) => (v === '' || v == null ? null : Number(v));

// Devuelve el cliente normalizado o lanza Error con todos los problemas. Lo usa también la importación.
function validar(d) {
  const c = {
    nombre: t(d.nombre), tipo_id: d.tipo_id || 'NIF', nif: normalizarNif(d.nif), direccion: t(d.direccion),
    cp: t(d.cp), poblacion: t(d.poblacion), provincia: t(d.provincia), pais: t(d.pais).toUpperCase() || 'ES',
    email: t(d.email), telefono: t(d.telefono), recargo_equivalencia: d.recargo_equivalencia ? 1 : 0,
    irpf_pct: opcionalEntero(d.irpf_pct), dias_vencimiento: opcionalEntero(d.dias_vencimiento), notas: t(d.notas),
  };
  const errores = [];
  if (!c.nombre) errores.push('El nombre es obligatorio.');
  if (!TIPOS_ID.includes(c.tipo_id)) errores.push('Tipo de identificación no válido.');
  if (!/^[A-Z]{2}$/.test(c.pais)) errores.push('El país debe ser un código de 2 letras (ES, PT, FR…).');
  if (c.pais === 'ES' && c.tipo_id === 'NIF' && c.nif && !nifValido(c.nif)) errores.push('El NIF no es válido.');
  if (c.pais === 'ES' && c.cp && !/^\d{5}$/.test(c.cp)) errores.push('El código postal debe tener 5 cifras.');
  if (c.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(c.email)) errores.push('El email no es válido (solo se admite uno).');
  if (c.irpf_pct !== null && !IRPF.includes(c.irpf_pct)) errores.push('El IRPF debe ser 0, 1, 7, 15 o 19 %.');
  if (c.dias_vencimiento !== null && !(Number.isInteger(c.dias_vencimiento) && c.dias_vencimiento >= 0 && c.dias_vencimiento <= 365)) errores.push('Los días de vencimiento deben estar entre 0 y 365.');
  if (errores.length) throw new Error(errores.join(' '));
  return c;
}

const SELECT = `SELECT id, ${COLUMNAS.join(', ')} FROM clientes`;

function listar(db, { texto = '' } = {}) {
  const like = `%${sinTildes(t(texto))}%`;
  return db.prepare(`${SELECT} WHERE sin_tildes(nombre) LIKE @l OR sin_tildes(nif) LIKE @l OR sin_tildes(email) LIKE @l OR sin_tildes(poblacion) LIKE @l ORDER BY nombre`).all({ l: like });
}

const obtener = (db, id) => db.prepare(`${SELECT} WHERE id = ?`).get(id) ?? null;

function guardar(db, datos) {
  const c = validar(datos);
  try {
    if (datos.id) {
      const r = db.prepare(`UPDATE clientes SET ${COLUMNAS.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...c, id: datos.id });
      if (!r.changes) throw new Error('El cliente no existe.');
      return obtener(db, datos.id);
    }
    const r = db.prepare(`INSERT INTO clientes (${COLUMNAS.join(', ')}) VALUES (${COLUMNAS.map((k) => `@${k}`).join(', ')})`).run(c);
    return obtener(db, Number(r.lastInsertRowid));
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new Error('Ya existe un cliente con esa identificación fiscal.');
    throw e;
  }
}

function borrar(db, id) {
  try {
    db.prepare('DELETE FROM clientes WHERE id = ?').run(id);
  } catch (e) {
    // Con ON DELETE RESTRICT SQLite informa del código ..._TRIGGER, no ..._FOREIGNKEY: se detecta por el mensaje.
    if (/FOREIGN KEY/.test(e.message)) throw new Error('No se puede borrar: el cliente tiene documentos.');
    throw e;
  }
}

// Precios propios de un cliente (los pone src/lista-precios.js al importar su lista); general = el del producto.
const precios = (db, id) => db.prepare(`SELECT c.producto_id, c.precio, c.clave_lista, p.descripcion, p.precio AS general
  FROM precios_cliente c JOIN productos p ON p.id = c.producto_id WHERE c.cliente_id = ? ORDER BY p.descripcion`).all(id);

const quitarPrecios = (db, id) => { db.prepare('DELETE FROM precios_cliente WHERE cliente_id = ?').run(id); };

module.exports = { listar, obtener, guardar, borrar, validar, precios, quitarPrecios, COLUMNAS };
