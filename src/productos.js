const { IVA, ajuste, leer, escribir } = require('./config');

const UNIDADES = ['ud.', 'l.', 'kg'];

const t = (v) => String(v ?? '').trim();

function validar(d) {
  const p = { descripcion: t(d.descripcion), precio: Number(d.precio), tipo_iva: Number(d.tipo_iva ?? 21), unidad: t(d.unidad) || 'ud.', envase: t(d.envase) };
  const errores = [];
  if (!p.descripcion) errores.push('La descripción es obligatoria.');
  if (!Number.isInteger(p.precio)) errores.push('El precio debe ser un importe en céntimos.');
  if (!IVA.includes(p.tipo_iva)) errores.push('El IVA debe ser 21, 10 o 4 %.');
  if (!UNIDADES.includes(p.unidad)) errores.push('La unidad debe ser ud., l. o kg.');
  if (p.envase.length > 100) errores.push('El envase admite 100 caracteres como máximo.');
  if (errores.length) throw new Error(errores.join(' '));
  return p;
}

const SELECT = 'SELECT id, descripcion, precio, tipo_iva, unidad, envase FROM productos';

const listar = (db, { texto = '' } = {}) =>
  db.prepare(`${SELECT} WHERE descripcion LIKE ? ORDER BY descripcion`).all(`%${t(texto)}%`);

const obtener = (db, id) => db.prepare(`${SELECT} WHERE id = ?`).get(id) ?? null;

function guardar(db, datos) {
  const p = validar(datos);
  if (datos.id) {
    const r = db.prepare('UPDATE productos SET descripcion = @descripcion, precio = @precio, tipo_iva = @tipo_iva, unidad = @unidad, envase = @envase WHERE id = @id').run({ ...p, id: datos.id });
    if (!r.changes) throw new Error('El producto no existe.');
    return obtener(db, datos.id);
  }
  const r = db.prepare('INSERT INTO productos (descripcion, precio, tipo_iva, unidad, envase) VALUES (@descripcion, @precio, @tipo_iva, @unidad, @envase)').run(p);
  return obtener(db, Number(r.lastInsertRowid));
}

// Las líneas de documentos guardan su propia copia de la descripción y el precio, así que borrar es seguro.
const borrar = (db, id) => { db.prepare('DELETE FROM productos WHERE id = ?').run(id); };

// Una sola vez: los productos de la plantilla del albarán pasan a la tabla para poder editarlos (si se borran, no vuelven).
function sembrar(db) {
  if (leer(db, 'productos_sembrados')) return;
  const existe = db.prepare('SELECT 1 FROM productos WHERE descripcion = ?');
  const alta = db.prepare('INSERT INTO productos (descripcion, precio, tipo_iva, unidad) VALUES (?, 0, 21, ?)');
  db.transaction(() => {
    for (const fam of ajuste(db, 'plantilla_albaran').columnas.flat()) {
      for (const nombre of fam.productos) if (!existe.get(nombre)) alta.run(nombre, fam.unidad === 'Litros' ? 'l.' : 'ud.');
    }
    escribir(db, 'productos_sembrados', true);
  })();
}

module.exports = { sembrar, listar, obtener, guardar, borrar };
