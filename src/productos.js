const { IVA } = require('./config');
const { sinTildes } = require('./db');

const UNIDADES = ['ud.', 'l.', 'kg'];

const t = (v) => String(v ?? '').trim();
const opcional = (v) => (v == null || v === '' ? null : Number(v));

function validar(d) {
  const p = {
    descripcion: t(d.descripcion), precio: Number(d.precio), tipo_iva: Number(d.tipo_iva ?? 21), unidad: t(d.unidad) || 'ud.', envase: t(d.envase),
    codigo: t(d.codigo), proveedor: t(d.proveedor), familia: t(d.familia), coste: opcional(d.coste), margen_pct: opcional(d.margen_pct),
  };
  const errores = [];
  if (!p.descripcion) errores.push('La descripción es obligatoria.');
  if (!Number.isInteger(p.precio)) errores.push('Escribe un precio válido, por ejemplo 12,50.');
  if (!IVA.includes(p.tipo_iva)) errores.push('El IVA debe ser 21, 10 o 4 %.');
  if (!UNIDADES.includes(p.unidad)) errores.push('La unidad debe ser ud., l. o kg.');
  if (p.envase.length > 100) errores.push('El envase admite 100 caracteres como máximo.');
  if (p.codigo.length > 50) errores.push('El código admite 50 caracteres como máximo.');
  if (p.proveedor.length > 100) errores.push('El proveedor admite 100 caracteres como máximo.');
  if (p.familia.length > 100) errores.push('La familia admite 100 caracteres como máximo.');
  if (p.coste !== null && !(Number.isInteger(p.coste) && p.coste >= 0)) errores.push('Escribe un coste válido, por ejemplo 12,50.');
  if (p.margen_pct !== null && !(Number.isFinite(p.margen_pct) && p.margen_pct >= 0 && p.margen_pct <= 1000)) errores.push('El margen debe estar entre 0 y 1000 %.');
  if (errores.length) throw new Error(errores.join(' '));
  return p;
}

const SELECT = 'SELECT id, descripcion, precio, tipo_iva, unidad, envase, codigo, proveedor, familia, coste, margen_pct, cliente_id, (SELECT nombre FROM clientes WHERE clientes.id = productos.cliente_id) AS cliente FROM productos';

const listar = (db, { texto = '' } = {}) =>
  db.prepare(`${SELECT} WHERE sin_tildes(descripcion) LIKE @l OR sin_tildes(codigo) LIKE @l ORDER BY descripcion`).all({ l: `%${sinTildes(t(texto))}%` });

const obtener = (db, id) => db.prepare(`${SELECT} WHERE id = ?`).get(id) ?? null;

function guardar(db, datos) {
  const p = validar(datos);
  if (datos.id) {
    db.transaction(() => {
      const r = db.prepare('UPDATE productos SET descripcion = @descripcion, precio = @precio, tipo_iva = @tipo_iva, unidad = @unidad, envase = @envase, codigo = @codigo, proveedor = @proveedor, familia = @familia, coste = @coste, margen_pct = @margen_pct WHERE id = @id').run({ ...p, id: datos.id });
      if (!r.changes) throw new Error('El producto no existe.');
      // En un producto de un cliente manda su precio en precios_cliente: sin esto, editarlo a mano no tendría efecto.
      db.prepare('UPDATE precios_cliente SET precio = ? WHERE producto_id = ? AND cliente_id = (SELECT cliente_id FROM productos WHERE id = ?)').run(p.precio, datos.id, datos.id);
    })();
    return obtener(db, datos.id);
  }
  const r = db.prepare('INSERT INTO productos (descripcion, precio, tipo_iva, unidad, envase, codigo, proveedor, familia, coste, margen_pct, cliente_id) VALUES (@descripcion, @precio, @tipo_iva, @unidad, @envase, @codigo, @proveedor, @familia, @coste, @margen_pct, @cliente_id)').run({ ...p, cliente_id: datos.cliente_id ?? null });
  return obtener(db, Number(r.lastInsertRowid));
}

// Las líneas de documentos guardan su propia copia de la descripción y el precio, así que borrar es seguro.
// ids: uno o varios; se borran todos o ninguno.
const borrar = (db, ids) => {
  const quitar = db.prepare('DELETE FROM productos WHERE id = ?');
  db.transaction(() => { for (const id of [ids].flat()) quitar.run(id); })();
};

module.exports = { validar, listar, obtener, guardar, borrar };
