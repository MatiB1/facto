const TIPOS = ['factura', 'rectificativa', 'presupuesto', 'proforma', 'albaran'];

const listar = (db) => db.prepare('SELECT id, tipo, prefijo, nombre FROM series ORDER BY id').all();

function crear(db, { tipo, prefijo, nombre }) {
  prefijo = String(prefijo ?? '').trim().toUpperCase();
  nombre = String(nombre ?? '').trim();
  if (!TIPOS.includes(tipo)) throw new Error('Tipo de serie no válido.');
  if (!/^[A-Z]{1,4}$/.test(prefijo)) throw new Error('El prefijo debe tener de 1 a 4 letras.');
  if (!nombre) throw new Error('El nombre de la serie es obligatorio.');
  if (db.prepare('SELECT 1 FROM series WHERE prefijo = ?').get(prefijo)) throw new Error(`Ya existe una serie con el prefijo ${prefijo}.`);
  const { lastInsertRowid } = db.prepare('INSERT INTO series (tipo, prefijo, nombre) VALUES (?, ?, ?)').run(tipo, prefijo, nombre);
  return { id: Number(lastInsertRowid), tipo, prefijo, nombre };
}

module.exports = { listar, crear, TIPOS };
