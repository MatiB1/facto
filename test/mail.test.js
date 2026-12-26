const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const documentos = require('../src/documentos');
const config = require('../src/config');
const mail = require('../src/mail');
const inicio = require('../src/inicio');

const SMTP = { host: 'smtp.example.com', port: 587, seguridad: 'starttls', usuario: 'ana', remitente: 'ana@example.com', password: 'secreto-123' };
const cifrado = { cifrar: (s) => Buffer.from(`cifrado:${s}`).toString('base64'), descifrar: (b) => Buffer.from(b, 'base64').toString().replace('cifrado:', '') };
const generarPdf = async () => Buffer.from('%PDF-falso');

// Transporte falso: guarda lo enviado, o falla si se le pide.
function transporte({ falla } = {}) {
  const enviados = [];
  return { enviados, crearTransporte: () => ({ sendMail: async (m) => { if (falla) throw new Error(falla); enviados.push(m); } }) };
}

function conFactura() {
  const e = entorno();
  mail.guardarSmtp(e.db, SMTP, cifrado);
  const f = documentos.emitir(e.db, e.borrador('2026-11-01').id, { hoy: '2030-01-01' });
  return { ...e, f };
}

test('SMTP: valida, guarda la contraseña cifrada y la conserva si se deja vacía', () => {
  const { db } = entorno();
  assert.throws(() => mail.guardarSmtp(db, { ...SMTP, host: '', port: 0, seguridad: 'x', remitente: 'no' }, cifrado), (e) => /servidor/.test(e.message) && /puerto/.test(e.message) && /SSL/.test(e.message) && /remitente/.test(e.message));
  const s = mail.guardarSmtp(db, SMTP, cifrado);
  assert.deepEqual([s.host, s.tiene_password, 'password' in s], ['smtp.example.com', true, false]);
  const guardado = db.prepare("SELECT valor FROM config WHERE clave = 'smtp_password'").get().valor;
  assert.equal(cifrado.descifrar(JSON.parse(guardado)), 'secreto-123');
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM config').all()).includes('secreto-123'), 'la contraseña no debe estar en claro en la BD');
  mail.guardarSmtp(db, { ...SMTP, password: '', host: 'otro.example.com' }, cifrado);
  assert.equal(cifrado.descifrar(JSON.parse(db.prepare("SELECT valor FROM config WHERE clave = 'smtp_password'").get().valor)), 'secreto-123');
});

test('preparar: destinatario del cliente y plantilla con variables', () => {
  const { db, f } = conFactura();
  config.guardarAjustes(db, { email_asunto: 'Factura {numero} ({desconocida})', email_cuerpo: '{cliente} debe {total} el {vencimiento}. {emisor}' });
  const p = mail.preparar(db, f.id);
  assert.equal(p.asunto, 'Factura F2026-0001 ({desconocida})');
  assert.equal(p.cuerpo, 'Empresa SL debe 106,00 € el 01/12/2026. Ana Pérez');
  assert.throws(() => config.guardarAjustes(db, { email_asunto: '' }), /asunto/);
  assert.throws(() => mail.preparar(db, 9999), /emitidos/);
});

test('enviar: adjunta el PDF, usa el remitente y deja registro ok', async () => {
  const { db, f } = conFactura();
  const t = transporte();
  await mail.enviar(db, { documento_id: f.id, destinatario: ' cliente@example.com ', asunto: 'Tu factura', cuerpo: 'Hola' }, { cifrado, generarPdf, ...t });
  const [m] = t.enviados;
  assert.deepEqual([m.to, m.subject, m.text, m.from], ['cliente@example.com', 'Tu factura', 'Hola', { name: 'Ana Pérez', address: 'ana@example.com' }]);
  assert.deepEqual([m.attachments[0].filename, m.attachments[0].contentType, m.attachments[0].content.toString()], ['F2026-0001 - Empresa SL.pdf', 'application/pdf', '%PDF-falso']);
  assert.deepEqual(mail.historial(db, f.id).map((e) => [e.estado, e.destinatario]), [['ok', 'cliente@example.com']]);
});

test('un envío fallido queda registrado, sale en Inicio y se puede reintentar', async () => {
  const { db, f } = conFactura();
  const datos = { documento_id: f.id, destinatario: 'cliente@example.com', asunto: 'Tu factura', cuerpo: 'Hola' };
  await assert.rejects(mail.enviar(db, datos, { cifrado, generarPdf, ...transporte({ falla: 'Invalid login: 535 contraseña incorrecta' }) }), /No se pudo enviar.*535/);
  assert.deepEqual(mail.fallidos(db).map((e) => [e.numero, e.destinatario]), [['F2026-0001', 'cliente@example.com']]);
  assert.match(mail.fallidos(db)[0].error, /rechazado el usuario o la contraseña.*\(Invalid login: 535 contraseña incorrecta\)/); // qué hacer y, detrás, el texto técnico
  assert.equal(inicio.resumen(db, { hoy: '2026-11-28' }).envios_fallidos.length, 1);

  await assert.rejects(mail.reintentar(db, mail.fallidos(db)[0].id, { cifrado, generarPdf, ...transporte({ falla: 'otra vez' }) }));
  assert.equal(mail.fallidos(db).length, 1); // reintentar sin éxito no duplica el aviso

  const t = transporte();
  await mail.reintentar(db, mail.fallidos(db)[0].id, { cifrado, generarPdf, ...t });
  assert.equal(t.enviados[0].subject, 'Tu factura');
  assert.deepEqual(mail.fallidos(db), []);
  assert.deepEqual(mail.historial(db, f.id).map((e) => e.estado), ['ok', 'error', 'error']);
});

test('validaciones de envío: destinatario, asunto, borradores y SMTP sin configurar', async () => {
  const { db, f, borrador } = conFactura();
  const deps = { cifrado, generarPdf, ...transporte() };
  const envio = (extra) => mail.enviar(db, { documento_id: f.id, destinatario: 'a@example.com', asunto: 'x', cuerpo: '', ...extra }, deps);
  await assert.rejects(envio({ destinatario: 'a@example.com, b@example.com' }), /destinatario/);
  await assert.rejects(envio({ destinatario: 'sin-arroba' }), /destinatario/);
  await assert.rejects(envio({ asunto: 'Hola\nBcc: otro@example.com' }), /asunto/);
  await assert.rejects(mail.enviar(db, { documento_id: borrador('2026-11-05').id, destinatario: 'a@example.com', asunto: 'x' }, deps), /emitidos/);
  assert.equal(deps.enviados.length, 0);
  const sinSmtp = entorno();
  const f2 = documentos.emitir(sinSmtp.db, sinSmtp.borrador('2026-11-01').id, { hoy: '2030-01-01' });
  await assert.rejects(mail.enviar(sinSmtp.db, { documento_id: f2.id, destinatario: 'a@example.com', asunto: 'x' }, { cifrado, generarPdf }), /Configura primero tu correo/);
  assert.equal(mail.fallidos(sinSmtp.db).length, 1);
});

test('email de prueba', async () => {
  const { db } = conFactura();
  const t = transporte();
  await mail.enviarPrueba(db, 'ana@example.com', { cifrado, ...t });
  assert.equal(t.enviados[0].subject, 'Prueba de Facto');
  await assert.rejects(mail.enviarPrueba(db, 'ana@example.com', { cifrado, ...transporte({ falla: 'ECONNREFUSED' }) }), /prueba.*ECONNREFUSED/);
  await assert.rejects(mail.enviarPrueba(db, 'mal', { cifrado }), /destinatario/);
});

test('recordatorio de pago: importe pendiente y vencimiento; sin nada pendiente no se prepara', () => {
  const { db, emitir } = entorno();
  const f = emitir('2026-11-01', { irpf_pct: 0 }); // 121,00 €
  const cobros = require('../src/cobros');
  cobros.registrar(db, { documento_id: f.id, fecha: '2026-11-02', importe: 2100, metodo: 'bizum' }, { hoy: '2026-11-02' });
  const p = mail.preparar(db, f.id, 'recordatorio');
  assert.equal(p.asunto, 'Recordatorio de pago: Factura F2026-0001');
  assert.match(p.cuerpo, /vencimiento el 01\/12\/2026, tiene pendiente de pago 100,00 €/);
  assert.equal(mail.preparar(db, f.id).asunto, 'Factura F2026-0001 de Ana Pérez');
  cobros.marcarCobrada(db, f.id, { fecha: '2026-11-03' }, { hoy: '2026-11-03' });
  assert.throws(() => mail.preparar(db, f.id, 'recordatorio'), /nada pendiente/);
});
