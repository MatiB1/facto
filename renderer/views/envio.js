import { el, campo, campoArea, dialogo, icono, intentar, notificar } from '../ui.js';
import { aEuros } from '../format.js';

// Diálogo «Enviar por email» de un documento emitido: { id, numero, cliente_nombre, total }.
// `alEnviar` se llama tras cada intento. Devuelve { dialogo, abrir }: el diálogo va FUERA de cualquier <form>.
// `abrir(modo?)` carga los valores y lo muestra; con modo 'recordatorio', el texto reclama lo pendiente de cobro.
export function dialogoEnvio(doc, mensajesPagina, alEnviar) {
  const error = el('div');
  const cancelar = el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => d.dialogo.close() }, 'Cancelar');
  const enviar = el('button', { type: 'submit', 'data-variante': 'principal' }, icono('email'), 'Enviar');
  const d = dialogo({
    titulo: 'Enviar por email',
    subtitulo: `${doc.numero} · ${doc.cliente_nombre} · ${aEuros(doc.total)} €`,
    cuerpo: [error,
      campo('Para', 'destinatario', { type: 'email', required: true }),
      campo('Asunto', 'asunto', { required: true }),
      campoArea('Mensaje', 'cuerpo', { rows: 10 }),
      el('div', { className: 'adjunto' }, icono('factura'), `${doc.numero}.pdf `, el('small', {}, 'Adjunto'))],
    pie: [cancelar, enviar],
  });
  // Mientras se envía no se puede cerrar (ni con la X ni con Escape): el resultado siempre se ve.
  const cerrar = d.form.querySelector('header button');
  const bloquear = (si) => { d.dialogo.closedBy = si ? 'none' : 'closerequest'; enviar.disabled = cancelar.disabled = cerrar.disabled = si; };
  d.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = { documento_id: doc.id, ...Object.fromEntries(new FormData(d.form)) };
    error.replaceChildren();
    enviar.setAttribute('aria-busy', 'true');
    enviar.replaceChildren('Enviando…');
    bloquear(true);
    try {
      await window.api.mail.enviar(datos);
      d.dialogo.close();
      notificar(`Email enviado a ${datos.destinatario}`);
    } catch (e) {
      if (!d.dialogo.isConnected) notificar(e.message, 'error'); // se cambió de pantalla durante el envío
      error.replaceChildren(el('div', { className: 'error', role: 'alert' }, el('p', {}, e.message)));
      enviar.replaceChildren(icono('email'), 'Reintentar');
    } finally {
      enviar.removeAttribute('aria-busy');
      bloquear(false);
      await alEnviar?.(); // el historial refleja tanto el éxito como el fallo
    }
  });
  const abrir = async (modo) => {
    error.replaceChildren();
    enviar.replaceChildren(icono('email'), 'Enviar');
    let p;
    if (!(await intentar(mensajesPagina, async () => { p = await window.api.mail.preparar(doc.id, modo); }))) return;
    for (const k of ['destinatario', 'asunto', 'cuerpo']) d.form.elements[k].value = p[k] ?? '';
    d.dialogo.showModal();
  };
  return { dialogo: d.dialogo, abrir };
}
