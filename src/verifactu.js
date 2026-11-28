const crypto = require('node:crypto');
const QRCode = require('qrcode');
const { REGIMENES } = require('./regimenes');
const config = require('./config');

// Especificaciones AEAT usadas (sede.agenciatributaria.gob.es, VERI*FACTU):
//  - "Especificaciones técnicas para la generación de la huella o hash de los registros de facturación" v0.1.2
//    (los ejemplos oficiales de la sección 6 están en test/verifactu.test.js y coinciden con este código).
//  - "Detalle de las especificaciones técnicas del código QR" (QR de 30x30 a 40x40 mm, corrección de errores M).
//  - "Validaciones y errores": CuotaTotal = Σ(cuota + recargo), ImporteTotal = Σ(base + cuota + recargo): NO resta la retención IRPF.
// shortcut: solo se genera el registro de alta; anulación y subsanación llegan con la fase 2 (envío a la AEAT).

const URL_QR = {
  pruebas: 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR',
  produccion: 'https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR',
};
const ID_TYPE = { 'NIF-IVA': '02', PASAPORTE: '03', OTRO: '06' }; // IDOtro: 04 documento oficial, 05 certificado de residencia, 07 no censado

const pad = (n) => String(n).padStart(2, '0');

// 12345 → "123.45"; -50 → "-0.50". Es el formato exacto que va en el hash y en el XML.
function importe(centimos) {
  const abs = Math.abs(centimos);
  return `${centimos < 0 ? '-' : ''}${Math.floor(abs / 100)}.${pad(abs % 100)}`;
}

const fechaAeat = (iso) => iso.split('-').reverse().join('-'); // AAAA-MM-DD → DD-MM-AAAA

// 2026-11-28T10:15:00+01:00 (hora local con su huso, sin milisegundos)
function fechaHoraHuso(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const signo = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    + `${signo}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

function cadenaHuella(r) {
  const campos = [
    ['IDEmisorFactura', r.id_emisor], ['NumSerieFactura', r.num_serie], ['FechaExpedicionFactura', r.fecha_expedicion],
    ['TipoFactura', r.tipo_factura], ['CuotaTotal', r.cuota_total], ['ImporteTotal', r.importe_total],
    ['Huella', r.huella_anterior], ['FechaHoraHusoGenRegistro', r.fecha_hora_huso],
  ];
  return campos.map(([k, v]) => `${k}=${String(v ?? '').trim()}`).join('&');
}

const calcularHuella = (registro) => crypto.createHash('sha256').update(cadenaHuella(registro), 'utf8').digest('hex').toUpperCase();

function desglose(doc) {
  const reg = REGIMENES[doc.regimen];
  return doc.desglose.map((g) => {
    const d = { impuesto: '01', claveRegimen: reg.clave };
    if (reg.exenta) return { ...d, operacionExenta: reg.codigo, baseImponible: g.base };
    if (reg.codigo.startsWith('N')) return { ...d, calificacionOperacion: reg.codigo, baseImponibleOimporteNoSujeto: g.base };
    Object.assign(d, { calificacionOperacion: reg.codigo, tipoImpositivo: g.tipo_iva, baseImponible: g.base, cuotaRepercutida: g.cuota });
    if (g.tipo_re) Object.assign(d, { tipoRecargoEquivalencia: g.tipo_re, cuotaRecargoEquivalencia: g.cuota_re });
    return d;
  });
}

function destinatario(c) {
  if (c.pais === 'ES' && c.tipo_id === 'NIF') return { nombre: c.nombre, nif: c.nif };
  return { nombre: c.nombre, idOtro: { codigoPais: c.pais, idType: ID_TYPE[c.tipo_id] ?? '06', id: c.nif } };
}

// Crea el registro de alta de una factura recién emitida. Va dentro de la transacción de emitir().
function registrarAlta(db, doc, { ahora = new Date() } = {}) {
  const emisor = doc.emisor_snapshot;
  const cuotaTotal = doc.cuota_iva + doc.cuota_re;
  const importeTotal = doc.base + cuotaTotal; // sin restar la retención IRPF
  const anterior = db.prepare('SELECT huella FROM registros_facturacion ORDER BY id DESC LIMIT 1').get();
  const registro = {
    documento_id: doc.id, tipo_registro: 'alta', id_emisor: emisor.nif, num_serie: doc.numero,
    fecha_expedicion: fechaAeat(doc.fecha_emision), tipo_factura: doc.tipo === 'rectificativa' ? doc.tipo_rectificativa : 'F1',
    cuota_total: importe(cuotaTotal), importe_total: importe(importeTotal),
    huella_anterior: anterior?.huella ?? '', fecha_hora_huso: fechaHoraHuso(ahora),
  };
  registro.huella = calcularHuella(registro);

  const rectificada = doc.rectifica_id ? db.prepare('SELECT numero, fecha_emision FROM documentos WHERE id = ?').get(doc.rectifica_id) : null;
  const payload = {
    idFactura: { idEmisor: registro.id_emisor, numSerie: registro.num_serie, fecha: registro.fecha_expedicion },
    nombreRazonEmisor: emisor.nombre, tipoFactura: registro.tipo_factura,
    ...(rectificada && {
      tipoRectificativa: 'I', // por diferencias
      facturasRectificadas: [{ idEmisor: registro.id_emisor, numSerie: rectificada.numero, fecha: fechaAeat(rectificada.fecha_emision) }],
    }),
    descripcionOperacion: (doc.lineas[0]?.descripcion ?? '').slice(0, 500),
    destinatarios: [destinatario(doc.cliente_snapshot)],
    desglose: desglose(doc), cuotaTotal: registro.cuota_total, importeTotal: registro.importe_total,
    encadenamiento: anterior ? { huellaAnterior: registro.huella_anterior } : { primerRegistro: true },
    fechaHoraHusoGenRegistro: registro.fecha_hora_huso, tipoHuella: '01', huella: registro.huella,
  };
  db.prepare(`INSERT INTO registros_facturacion (documento_id, tipo_registro, id_emisor, num_serie, fecha_expedicion, tipo_factura, cuota_total,
      importe_total, huella_anterior, huella, fecha_hora_huso, payload)
    VALUES (@documento_id, @tipo_registro, @id_emisor, @num_serie, @fecha_expedicion, @tipo_factura, @cuota_total, @importe_total,
      @huella_anterior, @huella, @fecha_hora_huso, @payload)`).run({ ...registro, payload: JSON.stringify(payload) });
  return registro;
}

// URL de cotejo del QR. numserie se codifica (un "&" en la serie rompería la URL).
function urlQr({ nif, numserie, fecha, importe: imp }, entorno = 'pruebas') {
  return `${URL_QR[entorno]}?nif=${encodeURIComponent(nif)}&numserie=${encodeURIComponent(numserie)}&fecha=${fecha}&importe=${imp}`;
}

// Nivel M exigido por la AEAT; el tamaño físico (30-40 mm) lo fija el PDF.
const qrDeUrl = (url) => QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 400 });

// QR de un documento emitido como data URL PNG, listo para el PDF.
async function qrDocumento(db, documentoId) {
  const r = db.prepare('SELECT id_emisor, num_serie, fecha_expedicion, importe_total FROM registros_facturacion WHERE documento_id = ?').get(documentoId);
  if (!r) return null;
  const url = urlQr({ nif: r.id_emisor, numserie: r.num_serie, fecha: r.fecha_expedicion, importe: r.importe_total }, config.ajuste(db, 'verifactu_entorno'));
  return qrDeUrl(url);
}

const listar = (db) => db.prepare(`SELECT id, documento_id, id_emisor, num_serie, fecha_expedicion, tipo_factura, cuota_total, importe_total,
  huella_anterior, huella, fecha_hora_huso, estado_envio FROM registros_facturacion ORDER BY id`).all();

// Recalcula toda la cadena. Devuelve { ok, total, roto: { id, num_serie, motivo } | null } con el primer registro roto.
function verificarCadena(db) {
  const registros = db.prepare(`SELECT r.*, d.numero, d.base, d.cuota_iva, d.cuota_re, d.fecha_emision FROM registros_facturacion r
    JOIN documentos d ON d.id = r.documento_id ORDER BY r.id`).all();
  let previa = '';
  for (const r of registros) {
    const roto = (motivo) => ({ ok: false, total: registros.length, roto: { id: r.id, num_serie: r.num_serie, motivo } });
    if (r.huella_anterior !== previa) return roto('No enlaza con el registro anterior.');
    if (calcularHuella(r) !== r.huella) return roto('La huella no coincide con los datos del registro.');
    if (r.num_serie !== r.numero || r.fecha_expedicion !== fechaAeat(r.fecha_emision)
      || r.cuota_total !== importe(r.cuota_iva + r.cuota_re) || r.importe_total !== importe(r.base + r.cuota_iva + r.cuota_re)) {
      return roto('Los datos del registro no coinciden con la factura.');
    }
    previa = r.huella;
  }
  return { ok: true, total: registros.length, roto: null };
}

module.exports = { registrarAlta, calcularHuella, cadenaHuella, importe, fechaHoraHuso, urlQr, qrDeUrl, qrDocumento, listar, verificarCadena, URL_QR };
