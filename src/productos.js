const { IVA } = require('./config');

const t = (v) => String(v ?? '').trim();

function validar(d) {
  const p = { descripcion: t(d.descripcion), precio: Number(d.precio), tipo_iva: Number(d.tipo_iva ?? 21) };
  const errores = [];
  if (!p.descripcion) errores.push('La descripción es obligatoria.');
  if (!Number.isInteger(p.precio)) errores.push('El precio debe ser un importe en céntimos.');
  if (!IVA.includes(p.tipo_iva)) errores.push('El IVA debe ser 21, 10 o 4 %.');
  if (errores.length) throw new Error(errores.join(' '));
  return p;
}

const SELECT = 'SELECT id, descripcion, precio, tipo_iva FROM productos';

const listar = (db, { texto = '' } = {}) =>
  db.prepare(`${SELECT} WHERE descripcion LIKE ? ORDER BY descripcion`).all(`%${t(texto)}%`);

const obtener = (db, id) => db.prepare(`${SELECT} WHERE id = ?`).get(id) ?? null;

function guardar(db, datos) {
  const p = validar(datos);
  if (datos.id) {
    const r = db.prepare('UPDATE productos SET descripcion = @descripcion, precio = @precio, tipo_iva = @tipo_iva WHERE id = @id').run({ ...p, id: datos.id });
    if (!r.changes) throw new Error('El producto no existe.');
    return obtener(db, datos.id);
  }
  const r = db.prepare('INSERT INTO productos (descripcion, precio, tipo_iva) VALUES (@descripcion, @precio, @tipo_iva)').run(p);
  return obtener(db, Number(r.lastInsertRowid));
}

// Las líneas de documentos guardan su propia copia de la descripción y el precio, así que borrar es seguro.
const borrar = (db, id) => { db.prepare('DELETE FROM productos WHERE id = ?').run(id); };

module.exports = { listar, obtener, guardar, borrar };
