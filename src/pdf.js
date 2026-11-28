const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const documentos = require('./documentos');
const clientes = require('./clientes');
const config = require('./config');
const verifactu = require('./verifactu');
const { REGIMENES } = require('./regimenes');

const PLANTILLA = path.join(__dirname, '..', 'templates', 'documento.html');
const TITULOS = { factura: 'Factura', rectificativa: 'Factura rectificativa', presupuesto: 'Presupuesto', proforma: 'Factura proforma', albaran: 'Albarán' };
const TIPOS_ID = { 'NIF-IVA': 'NIF-IVA', PASAPORTE: 'Pasaporte', OTRO: 'ID' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euros = (c) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(c / 100)} €`;
const fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const numero = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3, useGrouping: 'always' }).format(n);
const lineasTexto = (...l) => l.filter(Boolean).map(esc).join('<br>');
const direccion = (e) => lineasTexto(e.calle ?? e.direccion, [e.cp, e.poblacion].filter(Boolean).join(' ') + (e.provincia ? ` (${e.provincia})` : ''), e.pais && e.pais !== 'ES' ? e.pais : '');

// Devuelve el HTML del documento. Todo dato de usuario se escapa; la plantilla además lleva una CSP sin scripts.
async function construirHtml(db, id) {
  const doc = documentos.obtener(db, id);
  if (!doc) throw new Error('El documento no existe.');
  const emisor = doc.emisor_snapshot ?? config.obtener(db).emisor; // emitida: siempre los snapshots
  const cliente = doc.cliente_snapshot ?? clientes.obtener(db, doc.cliente_id);
  if (!emisor) throw new Error('Configura primero los datos del emisor.');
  const reg = REGIMENES[doc.regimen];
  const borrador = doc.estado === 'borrador';
  const fiscal = doc.tipo === 'factura' || doc.tipo === 'rectificativa';
  const conRe = doc.desglose.some((g) => g.cuota_re);

  const qr = fiscal && !borrador ? await verifactu.qrDocumento(db, id) : null;
  const original = doc.rectifica_id ? db.prepare('SELECT numero, fecha_emision FROM documentos WHERE id = ?').get(doc.rectifica_id) : null;
  const idCliente = cliente.nif ? `${cliente.tipo_id !== 'NIF' ? `${TIPOS_ID[cliente.tipo_id]} ` : 'NIF '}${cliente.nif}` : '';

  const valores = {
    titulo: TITULOS[doc.tipo], numero: borrador ? 'BORRADOR' : doc.numero, fecha_emision: fecha(doc.fecha_emision),
    emisor_nombre: emisor.nombre, emisor_nif: emisor.nif,
    cliente_nombre: cliente.nombre, cliente_id: idCliente,
  };
  const crudos = {
    qr: qr ? `<div class="qr"><div>QR tributario:</div><img src="${qr}" alt="QR tributario"></div>` : '',
    logo: emisor.logo ? `<img class="logo" src="${esc(emisor.logo)}" alt="Logo"><br>` : '',
    emisor_direccion: direccion(emisor),
    emisor_contacto: lineasTexto(emisor.email, emisor.telefono),
    cliente_direccion: direccion(cliente),
    fecha_operacion: doc.fecha_operacion && doc.fecha_operacion !== doc.fecha_emision ? `<div>Fecha de operación: ${fecha(doc.fecha_operacion)}</div>` : '',
    aviso: doc.tipo === 'proforma' ? '<div class="aviso">Documento sin validez fiscal</div>' : '',
    rectificada: doc.tipo === 'rectificativa'
      ? `<strong>Rectifica a</strong><br>${original ? `Factura ${esc(original.numero)} de ${fecha(original.fecha_emision)}` : ''}<br>Tipo: ${esc(doc.tipo_rectificativa ?? '')} (por diferencias)<br>Motivo: ${esc(doc.motivo)}`
      : '',
    lineas: doc.lineas.map((l) => `<tr><td>${esc(l.descripcion)}</td><td class="num">${numero(l.cantidad)}</td><td class="num">${euros(l.precio_unitario)}</td>`
      + `<td class="num">${l.descuento_pct ? `${numero(l.descuento_pct)} %` : ''}</td><td class="num">${l.tipo_iva} %</td><td class="num">${euros(l.base)}</td></tr>`).join(''),
    cabecera_re: conRe ? '<th class="num">Rec. equiv.</th>' : '',
    desglose: doc.desglose.map((g) => `<tr><td class="num">${euros(g.base)}</td><td class="num">${g.tipo_iva} %</td><td class="num">${euros(g.cuota)}</td>`
      + `${conRe ? `<td class="num">${numero(g.tipo_re)} % · ${euros(g.cuota_re)}</td>` : ''}</tr>`).join(''),
    totales: [
      ['Base imponible', euros(doc.base)], ['IVA', euros(doc.cuota_iva)],
      doc.cuota_re ? ['Recargo de equivalencia', euros(doc.cuota_re)] : null,
      doc.retencion ? [`Retención IRPF (${numero(doc.irpf_pct)} %)`, euros(-doc.retencion)] : null,
    ].filter(Boolean).map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')
      + `<div class="total"><span>Total</span><span>${euros(doc.total)}</span></div>`,
    mencion: reg.mencion({ apartado: doc.apartado_exencion }) ? `<p>${esc(reg.mencion({ apartado: doc.apartado_exencion }))}</p>` : '',
    pago: doc.tipo === 'albaran' ? '' : pagoHtml(doc, emisor), // el albarán no se cobra: sin forma de pago ni vencimiento
    notas: doc.notas ? `<p>${esc(doc.notas).replace(/\n/g, '<br>')}</p>` : '',
  };

  // Una sola pasada: lo insertado (datos del usuario) no se vuelve a interpretar como marcador.
  return fs.readFileSync(PLANTILLA, 'utf8')
    .replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, crudo, escapado) => (crudo ? crudos[crudo] ?? '' : esc(valores[escapado])));
}

function pagoHtml(doc, emisor) {
  const partes = [];
  if (doc.forma_pago) partes.push(`Forma de pago: ${esc(doc.forma_pago)}`);
  if (doc.forma_pago === 'Transferencia' && emisor.iban) partes.push(`IBAN: ${esc(emisor.iban)}`);
  if (doc.fecha_vencimiento) partes.push(`Vencimiento: ${fecha(doc.fecha_vencimiento)}`);
  return partes.length ? `<p>${partes.join(' · ')}</p>` : '';
}

// 'F2026-0001 - Cliente.pdf' (sin caracteres que Windows no admite en nombres de archivo)
function nombreArchivo(db, id) {
  const doc = documentos.obtener(db, id);
  const cliente = doc.cliente_snapshot?.nombre ?? clientes.obtener(db, doc.cliente_id).nombre;
  return `${doc.numero ?? 'Borrador'} - ${cliente}`.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) + '.pdf';
}

// Imprime el HTML en una ventana oculta y sin JavaScript. Devuelve un Buffer PDF (A4).
async function generarPdf(db, id) {
  const { BrowserWindow } = require('electron');
  const html = await construirHtml(db, id);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facto-pdf-'));
  const archivo = path.join(dir, 'documento.html');
  fs.writeFileSync(archivo, html);
  const ventana = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
  try {
    await ventana.loadFile(archivo);
    return await ventana.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    ventana.destroy();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { construirHtml, generarPdf, nombreArchivo, euros, fecha };
