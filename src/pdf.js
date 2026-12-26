const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const documentos = require('./documentos');
const clientes = require('./clientes');
const config = require('./config');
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
const texto = (s) => esc(s).replace(/\r?\n/g, '<br>');
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const fechaLarga = (iso) => { if (!iso) return ''; const [a, m, d] = iso.split('-'); return `${Number(d)} ${MESES[m - 1]} ${a}`; };
const sinTildes = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const filaTotal = ([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`;
// Sumas y descuento por pronto pago: solo si lo hay. Se derivan de las líneas y la base (la BD no guarda sumas ni descuento_pp).
const filasPp = (doc) => {
  if (!(doc.descuento_pp_pct > 0)) return [];
  const sumas = doc.lineas.reduce((s, l) => s + l.base, 0);
  return [['Sumas', euros(sumas)], [`Dto. pronto pago (${numero(doc.descuento_pp_pct)} %)`, euros(doc.base - sumas)]];
};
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

// Bloque de totales del talonario (derecha en la factura, izquierda en el albarán).
const totalesTalonario = (doc, lado, etiqueta) => `<div class="t-totales ${lado}">${[
  ...filasPp(doc), ['Base imponible', euros(doc.base)],
  // con varios tipos hay que indicar la base de cada uno (RD 1619/2012, art. 6)
  ...doc.desglose.map((g) => [`IVA ${g.tipo_iva} %${doc.desglose.length > 1 ? ` s/ ${euros(g.base)}` : ''}`, euros(g.cuota)]),
  ...doc.desglose.filter((g) => g.cuota_re).map((g) => [`Recargo de equivalencia (${numero(g.tipo_re)} %)`, euros(g.cuota_re)]),
  doc.retencion ? [`Retención IRPF (${numero(doc.irpf_pct)} %)`, euros(-doc.retencion)] : null,
].filter(Boolean).map(filaTotal).join('')}<div class="total"><span>${etiqueta}</span><span>${euros(doc.total)}</span></div></div>`;

// Pinta las líneas con una cabecera cada vez que empieza un albarán; las añadidas a mano (sin albaran_id) van sin cabecera.
const conAlbaranes = (doc, fila, cabecera) => {
  const albaranes = new Map((doc.albaranes ?? []).map((a) => [a.id, a]));
  return doc.lineas.map((l, i) => {
    const a = l.albaran_id !== doc.lineas[i - 1]?.albaran_id && albaranes.get(l.albaran_id);
    return (a ? cabecera(`Nº albarán: ${esc(a.numero)} — Fecha albarán: ${fecha(a.fecha_emision)}`) : '') + fila(l);
  }).join('');
};

const tablaFacturaTalonario = (doc) => `<table class="t-lineas"><thead><tr><th style="width:22mm">Cantidad</th><th>Producto</th><th class="num">PVP</th><th class="num">Importe</th></tr></thead><tbody>`
  // facturas anteriores a albaran_id en las líneas: una sola fila con todos los albaranes
  + (doc.albaranes?.length && !doc.lineas.some((l) => l.albaran_id) ? `<tr class="alb"><td></td><td colspan="3">ALBARÁN Nº ${doc.albaranes.map((a) => esc(a.numero)).join(', ')}</td></tr>` : '')
  + conAlbaranes(doc, (l) => `<tr><td>${numero(l.cantidad)}</td><td>${esc(l.descripcion)}${l.descuento_pct ? ` <small>(Dto. ${numero(l.descuento_pct)} %)</small>` : ''}${doc.desglose.length > 1 ? ` <small>(IVA ${l.tipo_iva} %)</small>` : ''}</td>`
    + `<td class="num">${euros(l.precio_unitario)}</td><td class="num">${euros(l.base)}</td></tr>`, (t) => `<tr class="alb"><td></td><td colspan="3">${t}</td></tr>`)
  + '</tbody></table>';

// Rejilla del albarán: solo salen los productos con línea (bajo la cabecera de su familia, sin distinguir mayúsculas, tildes ni espacios); las repetidas y las que no están van a "Otros productos".
function rejillaAlbaran(lineas, plantilla) {
  const filas = new Map(); // producto normalizado -> primera fila con ese nombre
  const columnas = plantilla.columnas.map((familias) => familias.map((f) => ({ ...f, filas: f.productos.map((nombre) => {
    const fila = { nombre, linea: null };
    if (!filas.has(sinTildes(nombre))) filas.set(sinTildes(nombre), fila);
    return fila;
  }) })));
  const otros = [];
  for (const l of lineas) {
    const fila = filas.get(sinTildes(l.descripcion));
    if (fila && !fila.linea) fila.linea = l; else otros.push(l);
  }
  const fila = (l, nombre) => `<tr><td class="num">${l ? numero(l.cantidad) : ''}</td><td>${esc(nombre)}${l?.descuento_pct ? ` (Dto. ${numero(l.descuento_pct)} %)` : ''}</td><td class="num">${l ? euros(l.precio_unitario) : ''}</td></tr>`;
  const cabeceraFam = (unidad, titulo) => `<tr class="fam"><td>${esc(unidad)}</td><td colspan="2">${esc(titulo)}</td></tr>`;
  const otrosFilas = [...otros, ...Array(Math.max(0, 6 - otros.length)).fill(null)];
  const familias = columnas.flat().map((f) => ({ ...f, filas: f.filas.filter((r) => r.linea) })).filter((f) => f.filas.length);
  // Se reparten las familias (enteras) entre las columnas de la plantilla hasta llegar a su parte; "Otros productos" cierra la última.
  const altoFam = (f) => 1 + f.filas.length, altoOtros = 1 + otrosFilas.length;
  const parte = familias.reduce((m, f) => m + altoFam(f), altoOtros) / plantilla.columnas.length;
  const repartidas = [[]];
  let n = 0;
  for (const f of familias) {
    if (n >= parte && repartidas.length < plantilla.columnas.length) { repartidas.push([]); n = 0; }
    repartidas.at(-1).push(f);
    n += altoFam(f);
  }
  const cuerpos = repartidas.map((fams, i) => fams.map((f) => cabeceraFam(f.unidad, f.titulo) + f.filas.map((r) => fila(r.linea, r.nombre)).join('')).join('')
    + (i === repartidas.length - 1 ? cabeceraFam('', 'Otros productos - Conforme el cliente') + otrosFilas.map((l) => fila(l, l?.descripcion ?? '')).join('') : ''));
  const alto = Math.max(...repartidas.map((fams, i) => 1 + fams.reduce((m, f) => m + altoFam(f), 0) + (i === repartidas.length - 1 ? altoOtros : 0)));
  const cabecera = '<thead><tr><th>Cantidad</th><th>Producto</th><th>PVP</th></tr></thead>';
  // Altura de fila según la columna más larga, para que quepa en un A4; por debajo de 4 mm no se lee, así que sigue en otra página.
  return `<div class="t-rejilla" style="--fila: ${Math.max(4, Math.min(5.5, 135 / alto)).toFixed(2)}mm">${cuerpos.map((c) => `<table><colgroup><col class="c1"><col><col class="c3"></colgroup>${cabecera}<tbody>${c}</tbody></table>`).join('')}</div>`;
}

// HTML del documento a partir de datos ya resueltos (sin BD). Todo dato de usuario se escapa; la plantilla además lleva una CSP sin scripts.
function htmlDocumento({ doc, emisor, cliente, original, plantilla_albaran = config.PLANTILLA_ALBARAN_DEFECTO }, diseno) {
  if (!config.disenoValido(diseno)) throw new Error('El diseño del documento no es válido.');
  const reg = REGIMENES[doc.regimen];
  const borrador = doc.estado === 'borrador';
  const conRe = doc.desglose.some((g) => g.cuota_re);
  const idCliente = cliente.nif ? `${cliente.tipo_id !== 'NIF' ? `${TIPOS_ID[cliente.tipo_id]} ` : 'NIF '}${cliente.nif}` : '';

  const valores = {
    titulo: TITULOS[doc.tipo], numero: borrador ? 'BORRADOR' : doc.numero, fecha_emision: fecha(doc.fecha_emision),
    emisor_nombre: emisor.nombre, emisor_nif: emisor.nif,
    cliente_nombre: cliente.nombre, cliente_id: idCliente, plantilla: diseno.plantilla,
    fecha_larga: fechaLarga(doc.fecha_emision), etiqueta_entrega: doc.tipo === 'albaran' ? 'DIRECCIÓN DE ENTREGA' : 'ENTREGA EN',
    cliente_localidad: (cliente.poblacion ?? '') + (cliente.pais && cliente.pais !== 'ES' ? ` (${cliente.pais})` : ''), cliente_provincia: cliente.provincia, cliente_cp: cliente.cp,
  };
  const lineas = conAlbaranes(doc, (l) => `<tr><td>${esc(l.descripcion)}</td><td class="num">${numero(l.cantidad)}</td><td class="num">${euros(l.precio_unitario)}</td>`
      + `<td class="num">${l.descuento_pct ? `${numero(l.descuento_pct)} %` : ''}</td><td class="num">${l.tipo_iva} %</td><td class="num">${euros(l.base)}</td></tr>`,
    (t) => `<tr class="alb"><td colspan="6"><strong>${t}</strong></td></tr>`);
  const crudos = {
    lineas,
    variables: `--acento: ${diseno.color}; --acento-texto: ${acentoTexto(diseno.color)}; --sobre-acento: ${sobreAcento(diseno.color)}; `
      + `--fuente: ${FUENTES[diseno.fuente]}; --alto-logo: ${ALTO_LOGO[diseno.logo]}mm;`,
    logo: emisor.logo ? `<div class="logo-caja"><img class="logo" src="${esc(emisor.logo)}" alt="Logo"></div>` : '',
    emisor_direccion: direccion(emisor),
    emisor_contacto: lineasTexto(emisor.email, emisor.telefono),
    cliente_direccion: direccion(cliente),
    cliente_entrega: doc.direccion_entrega ? `<br><strong class="etiqueta">Entrega en</strong><br>${texto(doc.direccion_entrega)}` : '',
    cliente_calle: texto(cliente.calle ?? cliente.direccion),
    direccion_entrega: texto(doc.direccion_entrega),
    emisor_contacto_tal: lineasTexto(emisor.telefono && `Teléfono ${emisor.telefono}`, emisor.email),
    aviso_caja: diseno.aviso.trim() ? `<div class="t-atencion"><strong>ATENCIÓN</strong>${texto(diseno.aviso)}</div>` : '',
    cuerpo_tal: diseno.plantilla === 'clasica' // la clásica conserva su tabla de líneas; cabecera y pie son los del talonario
      ? `<table class="lineas"><thead><tr><th>Descripción</th><th class="num">Cantidad</th><th class="num">Precio</th><th class="num">Dto.</th><th class="num">IVA</th><th class="num">Importe</th></tr></thead><tbody>${lineas}</tbody></table>`
      : doc.tipo === 'albaran' && plantilla_albaran.columnas.flat().length ? rejillaAlbaran(doc.lineas, plantilla_albaran) : tablaFacturaTalonario(doc),
    totales_tal: doc.tipo === 'albaran' ? totalesTalonario(doc, 'izq', 'TOTAL') : totalesTalonario(doc, 'der', 'TOTAL A PAGAR'),
    fecha_operacion: doc.fecha_operacion && doc.fecha_operacion !== doc.fecha_emision ? `<div>Fecha de operación: ${fecha(doc.fecha_operacion)}</div>` : '',
    aviso: doc.tipo === 'proforma' ? '<div class="aviso">Documento sin validez fiscal</div>' : '',
    rectificada: doc.tipo === 'rectificativa'
      ? `<strong class="etiqueta">Rectifica a</strong><br>${original ? `Factura ${esc(original.numero)} de ${fecha(original.fecha_emision)}` : ''}<br>Tipo: ${esc(doc.tipo_rectificativa ?? '')} (por diferencias)<br>Motivo: ${esc(doc.motivo)}`
      : '',
    cabecera_re: conRe ? '<th class="num">Rec. equiv.</th>' : '',
    desglose: doc.desglose.map((g) => `<tr><td class="num">${euros(g.base)}</td><td class="num">${g.tipo_iva} %</td><td class="num">${euros(g.cuota)}</td>`
      + `${conRe ? `<td class="num">${numero(g.tipo_re)} % · ${euros(g.cuota_re)}</td>` : ''}</tr>`).join(''),
    totales: [
      ...filasPp(doc), ['Base imponible', euros(doc.base)], ['IVA', euros(doc.cuota_iva)],
      doc.cuota_re ? ['Recargo de equivalencia', euros(doc.cuota_re)] : null,
      doc.retencion ? [`Retención IRPF (${numero(doc.irpf_pct)} %)`, euros(-doc.retencion)] : null,
    ].filter(Boolean).map(filaTotal).join('')
      + `<div class="total"><span>Total</span><span>${euros(doc.total)}</span></div>`,
    mencion: reg.mencion({ apartado: doc.apartado_exencion }) ? `<p>${esc(reg.mencion({ apartado: doc.apartado_exencion }))}</p>` : '',
    pago: doc.tipo === 'albaran' ? '' : pagoHtml(doc, emisor), // el albarán no se cobra: sin forma de pago ni vencimiento
    notas: doc.notas ? `<p>${esc(doc.notas).replace(/\n/g, '<br>')}</p>` : '',
    pie_personal: diseno.pie.trim() ? `<div class="pie-personal">${esc(diseno.pie.trim()).replace(/\r?\n/g, '<br>')}</div>` : '',
  };

  // Una sola pasada: lo insertado (datos del usuario) no se vuelve a interpretar como marcador.
  const talonario = diseno.plantilla === 'talonario' || diseno.plantilla === 'clasica';
  const sobra = talonario ? 'estandar' : 'talonario'; // la plantilla lleva los dos cuerpos; se quita el que no toca
  return fs.readFileSync(PLANTILLA, 'utf8')
    .replace(new RegExp(`<!--${sobra}-->[\\s\\S]*?<!--/${sobra}-->`), '')
    .replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, crudo, escapado) => (crudo ? crudos[crudo] ?? '' : esc(valores[escapado])));
}

// Resuelve los datos de un documento de la BD y lo pinta con el diseño guardado (o el indicado).
async function construirHtml(db, id, diseno = config.ajuste(db, 'diseno_pdf')) {
  const doc = documentos.obtener(db, id);
  if (!doc) throw new Error('El documento no existe.');
  const emisor = doc.emisor_snapshot ?? config.obtener(db).emisor; // emitida: siempre los snapshots
  const cliente = doc.cliente_snapshot ?? clientes.obtener(db, doc.cliente_id);
  if (!emisor) throw new Error('Configura primero los datos del emisor.');
  const original = doc.rectifica_id ? db.prepare('SELECT numero, fecha_emision FROM documentos WHERE id = ?').get(doc.rectifica_id) : null;
  return htmlDocumento({ doc, emisor, cliente, original, plantilla_albaran: doc.tipo === 'albaran' ? config.ajuste(db, 'plantilla_albaran') : undefined }, diseno);
}

// Documento ficticio ('factura' o 'albaran') con los datos reales del emisor, para la vista previa del diseño. No toca la BD.
async function htmlEjemplo(db, diseno, tipo = 'factura') {
  const emisor = config.obtener(db).emisor;
  if (!emisor) throw new Error('Configura primero los datos del emisor.');
  const hoy = fechas.hoy();
  const albaran = tipo === 'albaran';
  const r = calcular({
    irpf_pct: albaran ? 0 : 15, descuento_pp_pct: 2,
    lineas: albaran ? [ // tres líneas que coinciden con la rejilla y una que no
      { descripcion: 'Jabón lavavajillas máquina', cantidad: 4, precio_unitario: 1250, tipo_iva: 21 },
      { descripcion: 'LEJIA', cantidad: 10, precio_unitario: 380, tipo_iva: 21 },
      { descripcion: 'Servilletas 30x30', cantidad: 3, precio_unitario: 1490, tipo_iva: 21 },
      { descripcion: 'Producto especial del cliente', cantidad: 1, precio_unitario: 2500, tipo_iva: 21 },
    ] : [
      { descripcion: 'Diseño de identidad corporativa', cantidad: 1, precio_unitario: 120000, tipo_iva: 21 },
      { descripcion: 'Desarrollo del sitio web (horas)', cantidad: 20, precio_unitario: 4500, descuento_pct: 10, tipo_iva: 21 },
      { descripcion: 'Dominio y alojamiento anual', cantidad: 1, precio_unitario: 9000, tipo_iva: 21 },
      { descripcion: 'Libro de estilo impreso', cantidad: 2, precio_unitario: 3500, tipo_iva: 10 },
    ],
  });
  const doc = {
    ...r, tipo: albaran ? 'albaran' : 'factura', estado: 'emitida', numero: albaran ? 'A2026-0001' : 'F2026-0001', fecha_emision: hoy, fecha_operacion: null,
    fecha_vencimiento: fechas.sumarDias(hoy, 30), regimen: 'general', apartado_exencion: null, irpf_pct: albaran ? 0 : 15, descuento_pp_pct: 2,
    forma_pago: 'Transferencia', notas: 'Gracias por su confianza.', direccion_entrega: 'Calle del Almacén 3\n28002 Madrid',
    albaranes: albaran ? [] : [{ numero: 'A2026-0001' }],
  };
  const cliente = { nombre: 'Cliente de ejemplo, S.L.', nif: 'B76543214', tipo_id: 'NIF', calle: 'Calle de Ejemplo 12', cp: '28001', poblacion: 'Madrid', provincia: 'Madrid', pais: 'ES' };
  return htmlDocumento({ doc, emisor: { ...emisor, iban: emisor.iban || 'ES9121000418450200051332' }, cliente, original: null, plantilla_albaran: config.ajuste(db, 'plantilla_albaran') }, diseno);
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
