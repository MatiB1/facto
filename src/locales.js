// Locales de un cliente: solo rellenan la dirección de entrega; la factura sigue con los datos fiscales del cliente.
const COLUMNAS = ['nombre', 'direccion', 'cp', 'poblacion', 'provincia', 'telefono'];
const t = (v) => String(v ?? '').trim();

const listar = (db, clienteId) => db.prepare(`SELECT id, cliente_id, ${COLUMNAS.join(', ')} FROM locales WHERE cliente_id = ? ORDER BY nombre`).all(clienteId);
const obtener = (db, id) => db.prepare('SELECT * FROM locales WHERE id = ?').get(id);

function guardar(db, datos) {
  const l = Object.fromEntries(COLUMNAS.map((k) => [k, t(datos[k])]));
  if (!l.nombre) throw new Error('El nombre del local es obligatorio.');
  if (datos.id) {
    if (!db.prepare(`UPDATE locales SET ${COLUMNAS.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...l, id: datos.id }).changes) throw new Error('El local no existe.');
    return obtener(db, datos.id);
  }
  const r = db.prepare(`INSERT INTO locales (cliente_id, ${COLUMNAS.join(', ')}) VALUES (@cliente_id, ${COLUMNAS.map((k) => `@${k}`).join(', ')})`).run({ ...l, cliente_id: datos.cliente_id });
  return obtener(db, Number(r.lastInsertRowid));
}

const borrar = (db, id) => { db.prepare('DELETE FROM locales WHERE id = ?').run(id); };

module.exports = { listar, guardar, borrar };
