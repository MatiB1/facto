import { el, campo, campoArea, dialogo, icono, intentar, notificar } from '../ui.js';
import { aEuros } from '../format.js';

// Diálogo «Enviar por email» de un documento emitido: { id, numero, cliente_nombre, total }.
// `alEnviar` se llama tras cada intento. Devuelve { dialogo, abrir }: el diálogo va FUERA de cualquier <form>; `abrir` carga los valores y lo muestra.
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
      campoArea('Mensaje', 'cuerpo', { rows: 8 }),
      el('div', { className: 'adjunto' }, icono('factura'), `${doc.numero}.pdf `, el('small', {}, 'Adjunto'))],
    pie: [cancelar, enviar],
  });
  d.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = { documento_id: doc.id, ...Object.fromEntries(new FormData(d.form)) };
    error.replaceChildren();
    enviar.setAttribute('aria-busy', 'true');
    enviar.replaceChildren('Enviando…');
    enviar.disabled = cancelar.disabled = true;
    try {
      await window.api.mail.enviar(datos);
      d.dialogo.close();
      notificar(`Email enviado a ${datos.destinatario}`);
    } catch (e) {
      error.replaceChildren(el('div', { className: 'error', role: 'alert' }, el('h3', {}, icono('alerta'), 'No se pudo enviar'), el('p', {}, e.message)));
      enviar.replaceChildren(icono('email'), 'Reintentar');
    } finally {
      await alEnviar?.(); // el historial refleja tanto el éxito como el fallo
      enviar.removeAttribute('aria-busy');
      enviar.disabled = cancelar.disabled = false;
    }
  });
  const abrir = async () => {
    error.replaceChildren();
    enviar.replaceChildren(icono('email'), 'Enviar');
    let p;
    if (!(await intentar(mensajesPagina, async () => { p = await window.api.mail.preparar(doc.id); }))) return;
    for (const k of ['destinatario', 'asunto', 'cuerpo']) d.form.elements[k].value = p[k] ?? '';
    d.dialogo.showModal();
  };
  return { dialogo: d.dialogo, abrir };
}
