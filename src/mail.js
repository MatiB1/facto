const nodemailer = require('nodemailer');
const config = require('./config');
const documentos = require('./documentos');
const cobros = require('./cobros');
const pdf = require('./pdf');
const { fechaHoraHuso } = require('./verifactu');

const SEGURIDAD = ['ssl', 'starttls'];
const SMTP_VACIO = { host: '', port: 587, seguridad: 'starttls', usuario: '', remitente: '' };
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const t = (v) => String(v ?? '').trim();

// `deps`: { cifrado: { cifrar(texto) -> base64, descifrar(base64) -> texto }, generarPdf(id) -> Buffer, crearTransporte?(db, cifrado) }
// El cifrado real es safeStorage de Electron (main.js); aquí se inyecta para poder probar sin Electron.

function validarSmtp(d) {
  const s = { host: t(d.host), port: Number(d.port), seguridad: d.seguridad, usuario: t(d.usuario), remitente: t(d.remitente) };
  const errores = [];
  if (!s.host) errores.push('El servidor SMTP es obligatorio.');
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) errores.push('El puerto no es válido.');
  if (!SEGURIDAD.includes(s.seguridad)) errores.push('La seguridad debe ser SSL o STARTTLS.');
  if (!EMAIL.test(s.remitente)) errores.push('El email del remitente no es válido.');
  if (errores.length) throw new Error(errores.join(' '));
  return s;
}

function obtenerSmtp(db) {
  return { ...SMTP_VACIO, ...config.leer(db, 'smtp'), tiene_password: !!config.leer(db, 'smtp_password') };
}

// password vacía = conservar la guardada. Nunca se guarda en claro: solo cifrada con safeStorage.
function guardarSmtp(db, datos, cifrado) {
  const smtp = validarSmtp(datos);
  const password = datos.password ? cifrado.cifrar(String(datos.password)) : null;
  db.transaction(() => {
    config.escribir(db, 'smtp', smtp);
    if (password) config.escribir(db, 'smtp_password', password);
  })();
  return obtenerSmtp(db);
}

function crearTransporte(db, cifrado) {
  const s = obtenerSmtp(db);
  if (!s.host) throw new Error('Configura primero tu correo en Configuración → Email.');
  const cifrada = config.leer(db, 'smtp_password');
  return nodemailer.createTransport({
    host: s.host, port: s.port, secure: s.seguridad === 'ssl', requireTLS: s.seguridad === 'starttls',
    auth: s.usuario ? { user: s.usuario, pass: cifrada ? cifrado.descifrar(cifrada) : '' } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
}

const transporte = (db, deps) => (deps.crearTransporte ?? crearTransporte)(db, deps.cifrado);

const TIPOS_DOC = { factura: 'Factura', rectificativa: 'Factura rectificativa', presupuesto: 'Presupuesto', proforma: 'Factura proforma', albaran: 'Albarán' };

// Variables: {tipo} {numero} {cliente} {total} {vencimiento} {emisor}; las desconocidas se dejan tal cual.
function rellenarPlantilla(texto, doc) {
  const v = {
    tipo: TIPOS_DOC[doc.tipo], numero: doc.numero, cliente: doc.cliente_snapshot.nombre, total: pdf.euros(doc.total),
    vencimiento: pdf.fecha(doc.fecha_vencimiento), emisor: doc.emisor_snapshot.nombre,
  };
  return texto.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}

function emitido(db, id) {
  const doc = documentos.obtener(db, id);
  if (doc?.estado !== 'emitida') throw new Error('Solo se pueden enviar documentos emitidos.');
  return doc;
}

const RECORDATORIO = {
  asunto: 'Recordatorio de pago: {tipo} {numero}',
  cuerpo: 'Hola {cliente},\n\nTe recuerdo que la factura {numero}, con vencimiento el {vencimiento}, tiene pendiente de pago {pendiente}. Te la adjunto de nuevo.\n\nSi ya la has pagado, no tengas en cuenta este mensaje.\n\nUn saludo,\n{emisor}',
};

// Valores iniciales del diálogo "Enviar por email". modo 'recordatorio': texto para reclamar lo pendiente de una factura.
function preparar(db, documentoId, modo) {
  const doc = emitido(db, documentoId);
  if (modo === 'recordatorio') {
    const r = cobros.resumen(db, documentoId);
    if (!r?.pendiente) throw new Error('Esta factura no tiene nada pendiente de cobro.');
    const rellenar = (x) => rellenarPlantilla(x.replace('{pendiente}', pdf.euros(r.pendiente)), doc);
    return { destinatario: doc.cliente_snapshot.email, asunto: rellenar(RECORDATORIO.asunto), cuerpo: rellenar(RECORDATORIO.cuerpo) };
  }
  const { email_asunto, email_cuerpo } = config.obtener(db).ajustes;
  return { destinatario: doc.cliente_snapshot.email, asunto: rellenarPlantilla(email_asunto, doc), cuerpo: rellenarPlantilla(email_cuerpo, doc) };
}

// Los fallos habituales, en claro y con qué hacer; el texto técnico va detrás para poder consultarlo.
const CAUSAS = [
  [/EAUTH|\b53[45]\b|invalid login|authentication/i, 'El servidor ha rechazado el usuario o la contraseña. Revísalos en Configuración → Email (Gmail y Outlook piden una contraseña de aplicación).'],
  [/ENOTFOUND|EDNS|EAI_AGAIN/i, 'No se encuentra el servidor de correo. Comprueba tu conexión a internet y el servidor en Configuración → Email.'],
  [/ETIMEDOUT|ECONNREFUSED|ECONNECTION|ESOCKET|timeout/i, 'El servidor de correo no responde. Comprueba tu conexión, el puerto y la seguridad en Configuración → Email.'],
  [/EENVELOPE|\b55[0-4]\b/i, 'El servidor ha rechazado la dirección del destinatario.'],
];
function causa(e) {
  const tecnico = `${e.code ?? ''} ${e.message}`.trim();
  const clara = CAUSAS.find(([re]) => re.test(tecnico))?.[1];
  return clara ? `${clara} (${tecnico})` : e.message;
}

const registrarEnvio = (db, e) => db.prepare(`INSERT INTO envios (documento_id, fecha, destinatario, asunto, cuerpo, estado, error)
  VALUES (@documento_id, @fecha, @destinatario, @asunto, @cuerpo, @estado, @error)`).run({ ...e, fecha: fechaHoraHuso() });

// Envía el documento con el PDF adjunto. Todo intento (ok o error) queda en `envios`; si falla, lanza.
async function enviar(db, { documento_id, destinatario, asunto, cuerpo }, deps) {
  const doc = emitido(db, documento_id);
  destinatario = t(destinatario); asunto = t(asunto); cuerpo = String(cuerpo ?? '');
  if (!EMAIL.test(destinatario)) throw new Error('El email del destinatario no es válido.');
  if (!asunto || /[\r\n]/.test(asunto)) throw new Error('El asunto es obligatorio y no puede tener saltos de línea.');
  let error = null;
  try {
    const smtp = obtenerSmtp(db);
    await transporte(db, deps).sendMail({
      from: { name: doc.emisor_snapshot.nombre, address: smtp.remitente }, to: destinatario, subject: asunto, text: cuerpo,
      attachments: [{ filename: pdf.nombreArchivo(db, documento_id), content: await deps.generarPdf(documento_id), contentType: 'application/pdf' }],
    });
  } catch (e) {
    error = causa(e);
  }
  registrarEnvio(db, { documento_id, destinatario, asunto, cuerpo, estado: error ? 'error' : 'ok', error });
  if (error) throw new Error(`No se pudo enviar el email: ${error}`);
}

function reintentar(db, envioId, deps) {
  const e = db.prepare('SELECT documento_id, destinatario, asunto, cuerpo FROM envios WHERE id = ?').get(envioId);
  if (!e) throw new Error('El envío no existe.');
  // Si el fallo fue "el cliente no tiene email", se usa el que tenga ahora.
  return enviar(db, EMAIL.test(e.destinatario) ? e : { ...e, destinatario: preparar(db, e.documento_id).destinatario }, deps);
}

async function enviarPrueba(db, destinatario, deps) {
  destinatario = t(destinatario);
  if (!EMAIL.test(destinatario)) throw new Error('El email del destinatario no es válido.');
  const smtp = obtenerSmtp(db);
  try {
    await transporte(db, deps).sendMail({ from: smtp.remitente, to: destinatario, subject: 'Prueba de Facto', text: 'Si lees esto, el envío de correo funciona.' });
  } catch (e) {
    throw new Error(`No se pudo enviar el email de prueba: ${causa(e)}`);
  }
}

// Envío sin intervención (recurrentes): nunca lanza; todo resultado queda en `envios`.
async function enviarAutomatico(db, documentoId, deps) {
  const p = preparar(db, documentoId);
  if (!EMAIL.test(p.destinatario)) {
    registrarEnvio(db, { documento_id: documentoId, ...p, destinatario: p.destinatario || '(sin email)', estado: 'error', error: 'El cliente no tiene un email válido.' });
    return;
  }
  await enviar(db, { documento_id: documentoId, ...p }, deps).catch(() => {});
}

// Fallidos: documentos cuyo último envío falló (una fila por documento, aunque se haya reintentado varias veces).
const fallidos = (db) => db.prepare(`SELECT e.id, e.documento_id, d.numero, e.destinatario, e.fecha, e.error FROM envios e
  JOIN documentos d ON d.id = e.documento_id
  WHERE e.estado = 'error' AND NOT EXISTS (SELECT 1 FROM envios o WHERE o.documento_id = e.documento_id AND o.id > e.id)
  ORDER BY e.id DESC`).all();

const historial = (db, documentoId) => db.prepare('SELECT id, fecha, destinatario, estado, error FROM envios WHERE documento_id = ? ORDER BY id DESC').all(documentoId);

module.exports = { enviarAutomatico, obtenerSmtp, guardarSmtp, preparar, enviar, reintentar, enviarPrueba, fallidos, historial, rellenarPlantilla };
