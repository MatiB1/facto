const cobros = require('./cobros');
const mail = require('./mail');
const fechas = require('./fechas');

// Rango [desde, hasta] (ISO) del trimestre natural que contiene `hoy`.
function trimestre(hoy) {
  const [anio, mes] = hoy.split('-').map(Number);
  const inicio = Math.floor((mes - 1) / 3) * 3 + 1;
  const fin = inicio + 2;
  const ultimoDia = new Date(Date.UTC(anio, fin, 0)).getUTCDate();
  const p = (n) => String(n).padStart(2, '0');
  return { desde: `${anio}-${p(inicio)}-01`, hasta: `${anio}-${p(fin)}-${p(ultimoDia)}` };
}

// "Facturado" = base sin IVA de facturas y rectificativas emitidas (las rectificativas restan).
function resumen(db, { hoy = fechas.hoy() } = {}) {
  const sumar = (expr, desde, hasta) => db.prepare(`SELECT COALESCE(SUM(${expr}), 0) AS t FROM documentos
    WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?`).get(desde, hasta).t;
  const facturado = (desde, hasta) => sumar('base', desde, hasta);
  const q = trimestre(hoy);
  const p = cobros.pendientes(db, { hoy });
  const anio = Number(hoy.slice(0, 4));
  // Últimos 12 meses, incluido el actual, con los meses sin facturas a 0.
  const porMes = Object.fromEntries(db.prepare(`SELECT substr(fecha_emision, 1, 7) AS mes, SUM(base) AS total FROM documentos
    WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision >= ? GROUP BY mes`)
    .all(`${anio - 1}-01-01`).map((f) => [f.mes, f.total]));
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(anio, Number(hoy.slice(5, 7)) - 12 + i, 1));
    const mes = d.toISOString().slice(0, 7);
    return { mes, total: porMes[mes] ?? 0 };
  });
  const dias = (desde) => Math.round((Date.parse(hoy) - Date.parse(desde)) / 86400000);
  const antiguedad = [['sin_vencer', 0], ['hasta_30', 0], ['hasta_90', 0], ['mas_90', 0]];
  for (const f of p.facturas) {
    const d = f.fecha_vencimiento ? dias(f.fecha_vencimiento) : 0;
    antiguedad[d <= 0 ? 0 : d <= 30 ? 1 : d <= 90 ? 2 : 3][1] += f.pendiente;
  }
  return {
    facturado_mes: facturado(`${hoy.slice(0, 7)}-01`, `${hoy.slice(0, 7)}-31`),
    facturado_trimestre: facturado(q.desde, q.hasta),
    facturado_anio: facturado(`${anio}-01-01`, hoy),
    facturado_anio_anterior: facturado(`${anio - 1}-01-01`, `${anio - 1}${hoy.slice(4)}`), // mismo periodo del año pasado
    cobrado_mes: db.prepare('SELECT COALESCE(SUM(importe), 0) AS t FROM cobros WHERE fecha BETWEEN ? AND ?').get(`${hoy.slice(0, 7)}-01`, `${hoy.slice(0, 7)}-31`).t,
    iva_trimestre: sumar("CASE WHEN regimen = 'general' THEN cuota_iva ELSE 0 END + cuota_re", q.desde, q.hasta), // = cuota total devengada del 303
    meses,
    antiguedad: Object.fromEntries(antiguedad),
    mejores_clientes: db.prepare(`SELECT COALESCE(json_extract(d.cliente_snapshot, '$.nombre'), c.nombre) AS nombre, SUM(d.base) AS total
      FROM documentos d JOIN clientes c ON c.id = d.cliente_id
      WHERE d.tipo IN ('factura', 'rectificativa') AND d.estado = 'emitida' AND d.fecha_emision BETWEEN ? AND ?
      GROUP BY d.cliente_id HAVING SUM(d.base) > 0 ORDER BY SUM(d.base) DESC LIMIT 5`).all(`${anio}-01-01`, hoy),
    pendiente_cobro: p.total_pendiente,
    vencidas: { cantidad: p.facturas.filter((f) => f.estado_cobro === 'vencida').length, importe: p.total_vencido },
    envios_fallidos: mail.fallidos(db),
    borradores_recurrentes: db.prepare(`SELECT d.id, d.total, COALESCE(json_extract(d.cliente_snapshot, '$.nombre'), c.nombre) AS cliente_nombre, r.nombre AS recurrente_nombre
      FROM documentos d JOIN clientes c ON c.id = d.cliente_id JOIN recurrentes r ON r.id = d.recurrente_id
      WHERE d.estado = 'borrador' ORDER BY d.id`).all(),
  };
}

module.exports = { resumen, trimestre };
