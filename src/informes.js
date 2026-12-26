const fs = require('node:fs');
const path = require('node:path');
const { trimestre } = require('./inicio');

const p2 = (n) => String(n).padStart(2, '0');

// Rango ISO de un trimestre (1-4) o del año completo (trimestre = 0).
function rango(anio, t = 0) {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new Error('El año no es válido.');
  if (![0, 1, 2, 3, 4].includes(t)) throw new Error('El trimestre debe ser 1, 2, 3 o 4.');
  return t === 0 ? { desde: `${anio}-01-01`, hasta: `${anio}-12-31` } : trimestre(`${anio}-${p2(3 * t - 2)}-01`);
}

const COLUMNAS = [
  { id: 'fecha', titulo: 'Fecha', tipo: 'fecha' }, { id: 'numero', titulo: 'Número', tipo: 'texto' },
  { id: 'cliente', titulo: 'Cliente', tipo: 'texto' }, { id: 'nif', titulo: 'NIF', tipo: 'texto' },
  { id: 'base_21', titulo: 'Base 21 %', tipo: 'euros' }, { id: 'cuota_21', titulo: 'Cuota 21 %', tipo: 'euros' },
  { id: 'base_10', titulo: 'Base 10 %', tipo: 'euros' }, { id: 'cuota_10', titulo: 'Cuota 10 %', tipo: 'euros' },
  { id: 'base_4', titulo: 'Base 4 %', tipo: 'euros' }, { id: 'cuota_4', titulo: 'Cuota 4 %', tipo: 'euros' },
  { id: 'base_0', titulo: 'Base sin IVA (exenta, no sujeta, ISP…)', tipo: 'euros' },
  { id: 'cuota_re', titulo: 'Recargo equiv.', tipo: 'euros' }, { id: 'retencion', titulo: 'Retención IRPF', tipo: 'euros' },
  { id: 'total', titulo: 'Total', tipo: 'euros' },
];
const SUMABLES = COLUMNAS.filter((c) => c.tipo === 'euros').map((c) => c.id);

// Solo facturas y rectificativas emitidas (no borradores, presupuestos ni proformas). Todo en céntimos; las rectificativas salen en negativo.
function emitidas(db, desde, hasta) {
  return db.prepare(`SELECT id, tipo, numero, fecha_emision, regimen, base, cuota_iva, cuota_re, retencion, total, desglose,
      json_extract(cliente_snapshot, '$.nombre') AS cliente, json_extract(cliente_snapshot, '$.nif') AS nif
    FROM documentos WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?
    ORDER BY fecha_emision, serie_id, LENGTH(numero), numero`).all(desde, hasta).map((d) => ({ ...d, desglose: JSON.parse(d.desglose) }));
}

function libroEmitidas(db, { desde, hasta }) {
  if (!desde || !hasta || desde > hasta) throw new Error('Indica un rango de fechas válido.');
  const filas = emitidas(db, desde, hasta).map((d) => {
    const fila = { fecha: d.fecha_emision, numero: d.numero, cliente: d.cliente, nif: d.nif, cuota_re: d.cuota_re, retencion: d.retencion, total: d.total };
    for (const k of ['base_21', 'cuota_21', 'base_10', 'cuota_10', 'base_4', 'cuota_4', 'base_0']) fila[k] = 0;
    for (const g of d.desglose) {
      if (g.tipo_iva === 0) fila.base_0 += g.base;
      else { fila[`base_${g.tipo_iva}`] += g.base; fila[`cuota_${g.tipo_iva}`] += g.cuota; }
    }
    return fila;
  });
  const totales = Object.fromEntries(SUMABLES.map((id) => [id, filas.reduce((s, f) => s + f[id], 0)]));
  return { columnas: COLUMNAS, filas, totales };
}

// Resumen de un trimestre para preparar los modelos 303 (IVA repercutido) y 130 (acumulado del año).
function resumenTrimestral(db, { anio, trimestre: t }) {
  if (![1, 2, 3, 4].includes(t)) throw new Error('El trimestre debe ser 1, 2, 3 o 4.');
  const { desde, hasta } = rango(anio, t);
  const docs = emitidas(db, desde, hasta);
  const iva = { 21: { base: 0, cuota: 0 }, 10: { base: 0, cuota: 0 }, 4: { base: 0, cuota: 0 } };
  const aparte = { exentas: 0, intracomunitarias: 0, exportaciones: 0, inversion_sujeto_pasivo: 0, no_sujetas: 0 };
  const grupo = { exenta: 'exentas', intracom_entrega: 'intracomunitarias', intracom_servicio: 'intracomunitarias', exportacion: 'exportaciones',
    isp: 'inversion_sujeto_pasivo', no_sujeta: 'no_sujetas', no_sujeta_localizacion: 'no_sujetas' };
  let re = 0;
  for (const d of docs) {
    re += d.cuota_re;
    if (d.regimen === 'general') for (const g of d.desglose) { iva[g.tipo_iva].base += g.base; iva[g.tipo_iva].cuota += g.cuota; }
    else aparte[grupo[d.regimen]] += d.base;
  }
  const acumulado = db.prepare(`SELECT COALESCE(SUM(base), 0) AS ingresos, COALESCE(SUM(retencion), 0) AS retenciones FROM documentos
    WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?`).get(`${anio}-01-01`, hasta);
  return {
    anio, trimestre: t, desde, hasta, documentos: docs.length,
    modelo303: { iva, recargo_equivalencia: re, ...aparte, cuota_total: Object.values(iva).reduce((s, x) => s + x.cuota, 0) + re },
    modelo130: {
      ingresos_acumulados: acumulado.ingresos, retenciones_acumuladas: acumulado.retenciones,
      aviso: 'Facto no registra gastos. Para calcular el pago fraccionado del modelo 130 debes restar tus gastos deducibles de los ingresos acumulados.',
    },
  };
}

// Para la gestoría: una carpeta con el libro en Excel y el PDF de cada factura emitida en el trimestre.
async function guardarTrimestre(db, { anio, trimestre: t }, destino, generarPdf) {
  const { nombreArchivo } = require('./pdf'); // aquí para no cargar el PDF en cada consulta de informes
  const { exportarLibroXlsx } = require('./excel');
  if (![1, 2, 3, 4].includes(t)) throw new Error('El trimestre debe ser 1, 2, 3 o 4.');
  const { desde, hasta } = rango(anio, t);
  const docs = emitidas(db, desde, hasta);
  if (!docs.length) throw new Error('No hay facturas emitidas en ese trimestre.');
  const carpeta = path.join(destino, `Facturas ${t}T ${anio}`);
  fs.mkdirSync(carpeta, { recursive: true });
  await exportarLibroXlsx(libroEmitidas(db, { desde, hasta }), path.join(carpeta, `Libro de facturas emitidas ${t}T ${anio}.xlsx`));
  for (const d of docs) fs.writeFileSync(path.join(carpeta, nombreArchivo(db, d.id)), await generarPdf(d.id));
  return { carpeta, documentos: docs.length };
}

module.exports = { guardarTrimestre, libroEmitidas, resumenTrimestral, rango, COLUMNAS };
