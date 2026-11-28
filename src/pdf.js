const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const documentos = require('./documentos');
const clientes = require('./clientes');
const config = require('./config');
const verifactu = require('./verifactu');
const fechas = require('./fechas');
const { calcular } = require('./calc');
const { REGIMENES } = require('./regimenes');

const PLANTILLA = path.join(__dirname, '..', 'templates', 'documento.html');
const TITULOS = { factura: 'Factura', rectificativa: 'Factura rectificativa', presupuesto: 'Presupuesto', proforma: 'Factura proforma', albaran: 'Albarán' };
const TIPOS_ID = { 'NIF-IVA': 'NIF-IVA', PASAPORTE: 'Pasaporte', OTRO: 'ID' };
const FUENTES = { sans: '"Segoe UI", Arial, sans-serif', serif: 'Georgia, Cambria, "Times New Roman", serif', redondeada: '"Trebuchet MS", "Segoe UI", sans-serif' };
const ALTO_LOGO = { pequeno: 14, mediano: 20, grande: 28 }; // mm

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euros = (c) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(c / 100)} €`;
const fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const numero = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3, useGrouping: 'always' }).format(n);
const lineasTexto = (...l) => l.filter(Boolean).map(esc).join('<br>');
const direccion = (e) => lineasTexto(e.calle ?? e.direccion, [e.cp, e.poblacion].filter(Boolean).join(' ') + (e.provincia ? ` (${e.provincia})` : ''), e.pais && e.pais !== 'ES' ? e.pais : '');

// Contraste WCAG entre dos colores '#rrggbb'.
const canales = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const luminancia = (hex) => {
  const [r, g, b] = canales(hex).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const sobreAcento = (acento) => (contraste(acento, '#ffffff') >= contraste(acento, '#111111') ? '#ffffff' : '#111111');
// Oscurece el acento en pasos hasta que se pueda leer como texto sobre blanco.
function acentoTexto(acento) {
  let c = canales(acento);
  while (contraste(aHex(c), '#ffffff') < 4.5) c = c.map((v) => Math.floor(v * 0.92));
  return aHex(c);
}

// HTML del documento a partir de datos ya resueltos (sin BD). Todo dato de usuario se escapa; la plantilla además lleva una CSP sin scripts.
function htmlDocumento({ doc, emisor, cliente, original, qr }, diseno) {
  if (!config.disenoValido(diseno)) throw new Error('El diseño del documento no es válido.');
  const reg = REGIMENES[doc.regimen];
  const borrador = doc.estado === 'borrador';
  const conRe = doc.desglose.some((g) => g.cuota_re);
  const idCliente = cliente.nif ? `${cliente.tipo_id !== 'NIF' ? `${TIPOS_ID[cliente.tipo_id]} ` : 'NIF '}${cliente.nif}` : '';

  const valores = {
    titulo: TITULOS[doc.tipo], numero: borrador ? 'BORRADOR' : doc.numero, fecha_emision: fecha(doc.fecha_emision),
    emisor_nombre: emisor.nombre, emisor_nif: emisor.nif,
    cliente_nombre: cliente.nombre, cliente_id: idCliente, plantilla: diseno.plantilla,
  };
  const crudos = {
    variables: `--acento: ${diseno.color}; --acento-texto: ${acentoTexto(diseno.color)}; --sobre-acento: ${sobreAcento(diseno.color)}; `
      + `--fuente: ${FUENTES[diseno.fuente]}; --alto-logo: ${ALTO_LOGO[diseno.logo]}mm;`,
    qr: qr ? `<div class="qr"><div>QR tributario:</div><img src="${qr}" alt="QR tributario"></div>` : '',
    logo: emisor.logo ? `<div class="logo-caja"><img class="logo" src="${esc(emisor.logo)}" alt="Logo"></div>` : '',
    emisor_direccion: direccion(emisor),
    emisor_contacto: lineasTexto(emisor.email, emisor.telefono),
    cliente_direccion: direccion(cliente),
    fecha_operacion: doc.fecha_operacion && doc.fecha_operacion !== doc.fecha_emision ? `<div>Fecha de operación: ${fecha(doc.fecha_operacion)}</div>` : '',
    aviso: doc.tipo === 'proforma' ? '<div class="aviso">Documento sin validez fiscal</div>' : '',
    rectificada: doc.tipo === 'rectificativa'
      ? `<strong class="etiqueta">Rectifica a</strong><br>${original ? `Factura ${esc(original.numero)} de ${fecha(original.fecha_emision)}` : ''}<br>Tipo: ${esc(doc.tipo_rectificativa ?? '')} (por diferencias)<br>Motivo: ${esc(doc.motivo)}`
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
    pie_personal: diseno.pie.trim() ? `<div class="pie-personal">${esc(diseno.pie.trim()).replace(/\r?\n/g, '<br>')}</div>` : '',
  };

  // Una sola pasada: lo insertado (datos del usuario) no se vuelve a interpretar como marcador.
  return fs.readFileSync(PLANTILLA, 'utf8')
    .replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, crudo, escapado) => (crudo ? crudos[crudo] ?? '' : esc(valores[escapado])));
}

// Resuelve los datos de un documento de la BD y lo pinta con el diseño guardado (o el indicado).
async function construirHtml(db, id, diseno = config.ajuste(db, 'diseno_pdf')) {
  const doc = documentos.obtener(db, id);
  if (!doc) throw new Error('El documento no existe.');
  const emisor = doc.emisor_snapshot ?? config.obtener(db).emisor; // emitida: siempre los snapshots
  const cliente = doc.cliente_snapshot ?? clientes.obtener(db, doc.cliente_id);
  if (!emisor) throw new Error('Configura primero los datos del emisor.');
  const fiscal = doc.tipo === 'factura' || doc.tipo === 'rectificativa';
  const qr = fiscal && doc.estado !== 'borrador' ? await verifactu.qrDocumento(db, id) : null;
  const original = doc.rectifica_id ? db.prepare('SELECT numero, fecha_emision FROM documentos WHERE id = ?').get(doc.rectifica_id) : null;
  return htmlDocumento({ doc, emisor, cliente, original, qr }, diseno);
}

// Factura ficticia con los datos reales del emisor, para la vista previa del diseño. No toca la BD.
async function htmlEjemplo(db, diseno) {
  const emisor = config.obtener(db).emisor;
  if (!emisor) throw new Error('Configura primero los datos del emisor.');
  const hoy = fechas.hoy();
  const r = calcular({
    irpf_pct: 15,
    lineas: [
      { descripcion: 'Diseño de identidad corporativa', cantidad: 1, precio_unitario: 120000, tipo_iva: 21 },
      { descripcion: 'Desarrollo del sitio web (horas)', cantidad: 20, precio_unitario: 4500, descuento_pct: 10, tipo_iva: 21 },
      { descripcion: 'Dominio y alojamiento anual', cantidad: 1, precio_unitario: 9000, tipo_iva: 21 },
      { descripcion: 'Libro de estilo impreso', cantidad: 2, precio_unitario: 3500, tipo_iva: 10 },
    ],
  });
  const doc = {
    ...r, tipo: 'factura', estado: 'emitida', numero: 'F2026-0001', fecha_emision: hoy, fecha_operacion: null, fecha_vencimiento: fechas.sumarDias(hoy, 30),
    regimen: 'general', apartado_exencion: null, irpf_pct: 15, forma_pago: 'Transferencia', notas: 'Gracias por su confianza.',
  };
  const cliente = { nombre: 'Cliente de ejemplo, S.L.', nif: 'B76543214', tipo_id: 'NIF', calle: 'Calle de Ejemplo 12', cp: '28001', poblacion: 'Madrid', provincia: 'Madrid', pais: 'ES' };
  const qr = await verifactu.qrDeUrl(verifactu.urlQr({ nif: emisor.nif, numserie: doc.numero, fecha: hoy.split('-').reverse().join('-'), importe: (doc.total / 100).toFixed(2) }));
  return htmlDocumento({ doc, emisor: { ...emisor, iban: emisor.iban || 'ES9121000418450200051332' }, cliente, original: null, qr }, diseno);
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

// Imprime un HTML en una ventana oculta y sin JavaScript. Devuelve un Buffer PDF (A4).
async function imprimirHtml(html) {
  const { BrowserWindow } = require('electron');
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

// Una sola ventana oculta (offscreen, A4 a 96 ppp) para todas las vistas previas; las peticiones se atienden de una en una.
let vista = null;
let cola = Promise.resolve();
function capturarHtml(html) {
  const captura = async () => {
    const { BrowserWindow, screen } = require('electron');
    if (!vista || vista.isDestroyed()) {
      // Una ventana no puede ser más alta que la pantalla: si A4 (794 × 1123) no cabe, se pinta a escala reducida con zoom.
      vista = new BrowserWindow({ show: false, frame: false, width: 794, height: 1123, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
      vista.escala = Math.min(1, screen.getPrimaryDisplay().workAreaSize.height / 1123);
      vista.setContentSize(Math.floor(794 * vista.escala), Math.floor(1123 * vista.escala));
      vista.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facto-vista-'));
    }
    const archivo = path.join(vista.dir, 'vista.html');
    fs.writeFileSync(archivo, html);
    await vista.loadFile(archivo);
    vista.webContents.setZoomFactor(vista.escala);
    // Hasta que la ventana oculta pinta su primer cuadro, capturePage falla: se reintenta unos instantes.
    for (let i = 0; i < 30; i++) {
      try {
        const imagen = await vista.webContents.capturePage();
        if (!imagen.isEmpty()) return imagen;
      } catch { /* aún sin pintar */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('No se ha podido generar la vista previa.');
  };
  const r = cola.then(captura);
  cola = r.catch(() => {});
  return r;
}

function cerrarVista() {
  if (!vista) return;
  if (!vista.isDestroyed()) vista.destroy();
  fs.rmSync(vista.dir, { recursive: true, force: true });
  vista = null;
}

const generarPdf = async (db, id) => imprimirHtml(await construirHtml(db, id));

module.exports = { construirHtml, htmlDocumento, htmlEjemplo, imprimirHtml, capturarHtml, cerrarVista, generarPdf, nombreArchivo, euros, fecha, contraste, sobreAcento, acentoTexto };
