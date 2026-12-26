const fechas = require('./fechas');

const METODOS = ['transferencia', 'efectivo', 'tarjeta', 'bizum', 'domiciliacion'];

// Una factura emitida con su total neto (restando sus rectificativas emitidas) y lo cobrado hasta ahora.
const SELECT_FACTURAS = `SELECT d.id, d.numero, d.fecha_emision, d.fecha_vencimiento, d.cliente_id,
    json_extract(d.cliente_snapshot, '$.nombre') AS cliente_nombre,
    d.total + COALESCE((SELECT SUM(r.total) FROM documentos r WHERE r.rectifica_id = d.id AND r.estado = 'emitida'), 0) AS total,
    (SELECT COUNT(*) FROM documentos r WHERE r.rectifica_id = d.id AND r.estado = 'emitida') AS rectificadas,
    COALESCE((SELECT SUM(c.importe) FROM cobros c WHERE c.documento_id = d.id), 0) AS cobrado
  FROM documentos d WHERE d.tipo = 'factura' AND d.estado = 'emitida'`;

// El estado se calcula, nunca se guarda. Vence "el día X": está vencida a partir del día siguiente.
function estadoCobro({ total, cobrado, fecha_vencimiento, rectificadas = 0 }, hoy) {
  if (total === 0 && rectificadas > 0) return 'anulada'; // neto 0 por rectificativas: no cuenta como cobrada ni pendiente
  if (cobrado >= total) return 'cobrada';
  if (fecha_vencimiento && fecha_vencimiento < hoy) return 'vencida'; // también si se cobró una parte
  if (cobrado > 0) return 'parcial';
  return 'pendiente';
}

const conEstado = (f, hoy) => ({ ...f, pendiente: Math.max(f.total - f.cobrado, 0), a_devolver: Math.max(f.cobrado - f.total, 0), estado_cobro: estadoCobro(f, hoy) });

function resumen(db, documentoId, hoy = fechas.hoy()) {
  const f = db.prepare(`${SELECT_FACTURAS} AND d.id = ?`).get(documentoId);
  return f ? conEstado(f, hoy) : null;
}

// id -> estado de cobro de todas las facturas emitidas, en una sola consulta (para los listados).
const estados = (db, hoy = fechas.hoy()) => new Map(db.prepare(SELECT_FACTURAS).all().map((f) => [f.id, estadoCobro(f, hoy)]));

const listar = (db, documentoId) => db.prepare('SELECT id, fecha, importe, metodo, notas FROM cobros WHERE documento_id = ? ORDER BY fecha, id').all(documentoId);

function registrar(db, { documento_id, fecha, importe, metodo, notas = '' }, { hoy = fechas.hoy() } = {}) {
  const f = resumen(db, documento_id, hoy);
  if (!f) throw new Error('Solo se pueden registrar cobros en facturas emitidas.');
  if (!fechas.esFecha(fecha)) throw new Error('La fecha del cobro no es válida.');
  if (!Number.isInteger(importe) || importe <= 0) throw new Error('El importe del cobro debe ser mayor que cero.');
  if (!METODOS.includes(metodo)) throw new Error('Método de cobro no válido.');
  if (importe > f.pendiente) throw new Error(`El cobro supera lo pendiente (${(f.pendiente / 100).toFixed(2).replace('.', ',')} €).`);
  const { lastInsertRowid } = db.prepare('INSERT INTO cobros (documento_id, fecha, importe, metodo, notas) VALUES (?, ?, ?, ?, ?)')
    .run(documento_id, fecha, importe, metodo, String(notas).trim());
  return { id: Number(lastInsertRowid), resumen: resumen(db, documento_id, hoy) };
}

// "Marcar como cobrada": un cobro por todo el importe pendiente.
function marcarCobrada(db, documento_id, { fecha, metodo = 'transferencia' } = {}, { hoy = fechas.hoy() } = {}) {
  const f = resumen(db, documento_id, hoy);
  if (!f) throw new Error('Solo se pueden registrar cobros en facturas emitidas.');
  if (f.pendiente === 0) throw new Error('La factura ya está cobrada.');
  return registrar(db, { documento_id, fecha: fecha ?? hoy, importe: f.pendiente, metodo }, { hoy });
}

function borrar(db, id, { hoy = fechas.hoy() } = {}) {
  const c = db.prepare('SELECT documento_id FROM cobros WHERE id = ?').get(id);
  if (!c) return null;
  db.prepare('DELETE FROM cobros WHERE id = ?').run(id);
  return resumen(db, c.documento_id, hoy);
}

// Facturas con algo pendiente (pendientes, parciales y vencidas), las más urgentes primero, con totales.
function pendientes(db, { hoy = fechas.hoy() } = {}) {
  const filas = db.prepare(`${SELECT_FACTURAS} ORDER BY d.fecha_vencimiento IS NULL, d.fecha_vencimiento, d.id`).all()
    .map((f) => conEstado(f, hoy)).filter((f) => !['cobrada', 'anulada'].includes(f.estado_cobro));
  const suma = (l) => l.reduce((s, f) => s + f.pendiente, 0);
  const vencidas = filas.filter((f) => f.estado_cobro === 'vencida');
  return { facturas: filas, total_pendiente: suma(filas), total_vencido: suma(vencidas) };
}

module.exports = { estadoCobro, estados, resumen, listar, registrar, marcarCobrada, borrar, pendientes, METODOS };
