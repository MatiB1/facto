import { el, icono, boton, cargarEn } from './ui.js';

// Panel lateral «Asistente»: busca en la base de conocimiento del proceso principal (src/asistente.js). Todo el texto va con textContent.
const NOTA_FISCAL = 'Orientativo. Si tienes dudas sobre tu caso, consúltalo con tu gestor.';

const pantallaActual = () => location.hash.replace(/^#\//, '').split(/[/?]/)[0] || 'inicio';
const ANCHO = { normal: 360, min: 280, max: 900, paso: 20 }; // px

export function montarAsistente() {
  let vacia = true; // sin preguntas todavía: se muestra el saludo y se refrescan las sugerencias al cambiar de pantalla
  let ocupado = false;
  let pendiente = null; // { id, slot, texto }: la pregunta de aclaración («¿de qué cliente?») que espera respuesta

  const conversacion = el('div', { className: 'asistente-conversacion', role: 'log', 'aria-live': 'polite' });
  const campoTexto = el('input', { id: 'asistente-pregunta', type: 'text', maxLength: 500, autocomplete: 'off', placeholder: 'Escribe tu pregunta' });
  const enviar = boton('', { type: 'submit', 'data-variante': 'principal', 'data-solo-icono': '', 'aria-label': 'Enviar pregunta', title: 'Enviar' }, 'enviar');
  const formulario = el('form', { className: 'asistente-formulario' },
    el('label', { for: 'asistente-pregunta', className: 'visualmente-oculto' }, 'Escribe tu pregunta'),
    el('div', { className: 'asistente-caja' }, campoTexto, enviar));
  // Tirador del borde izquierdo: arrastrar, flechas del teclado o doble clic (vuelve al ancho normal). El ancho se recuerda.
  const tirador = el('div', { className: 'asistente-tirador', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Ancho del asistente',
    'aria-valuemin': ANCHO.min, 'aria-valuemax': ANCHO.max, tabIndex: 0, title: 'Arrastra para cambiar el ancho. Doble clic: ancho normal.' });
  const panel = el('aside', { id: 'panel-asistente', className: 'asistente-ayuda', 'aria-label': 'Asistente de ayuda', hidden: true },
    tirador,
    el('header', {},
      el('div', {}, el('h2', {}, 'Asistente'), el('small', {}, 'Funciona sin internet. Lo que escribes no sale de tu ordenador.')),
      boton('', { 'data-solo-icono': '', 'data-variante': 'sutil', 'aria-label': 'Cerrar el asistente', onclick: () => cerrar() }, 'cerrar')),
    conversacion, formulario);
  const lanzador = boton('Asistente', { 'aria-expanded': 'false', 'aria-controls': 'panel-asistente', title: 'Asistente (F1)', onclick: () => alternar() }, 'asistente');

  const fichas = (lista, alElegir) => el('ul', { className: 'asistente-fichas' },
    lista.map(({ id, titulo }) => el('li', {}, boton(titulo, { 'data-variante': 'sutil', 'data-tamano': 'pequeno', onclick: () => alElegir(id, titulo) }))));

  // Cada pregunta lleva la ruta actual: dentro de una ficha de cliente o de un documento, «este cliente» y «esta factura» se entienden.
  const preguntar = (texto, opciones = {}) => window.api.asistente.preguntar(texto, pantallaActual(), { ruta: location.hash, ...opciones });

  async function sugerencias() {
    try {
      return await window.api.asistente.sugerencias(pantallaActual());
    } catch {
      return []; // las sugerencias son un extra: sin ellas el campo de texto sigue sirviendo
    }
  }

  async function pintarInicio() {
    const lista = await sugerencias();
    if (!vacia) return;
    conversacion.replaceChildren(el('div', { className: 'asistente-inicial' },
      el('article', { className: 'asistente-tarjeta' }, el('p', {}, 'Hola, soy el asistente de Facto. Pregúntame cómo se hace algo, una duda de facturación o por tus datos: cuánto te deben, qué has facturado…')),
      lista.length > 0 && el('h3', {}, 'Preguntas frecuentes en esta pantalla'),
      lista.length > 0 && fichas(lista, (id, titulo) => consultar(titulo, () => preguntar('', { id })))));
  }

  const botonesIr = (ir) => ir?.length > 0 && el('div', { className: 'barra-acciones' }, ir.map(([texto, ruta]) => boton(texto, { href: ruta, 'data-tamano': 'pequeno' })));
  const aviso = (texto) => el('div', { className: 'nota', 'data-tipo': 'atencion' }, icono('alerta'), el('div', {}, el('p', {}, texto)));

  function cuerpoRespuesta(lineas) {
    const cuerpo = [];
    for (const linea of lineas) {
      if (!linea.startsWith('- ')) cuerpo.push(el('p', {}, linea));
      else {
        if (cuerpo.at(-1)?.tagName !== 'UL') cuerpo.push(el('ul'));
        cuerpo.at(-1).append(el('li', {}, linea.slice(2)));
      }
    }
    return cuerpo;
  }

  function tarjeta(r) {
    return el('article', { className: 'asistente-tarjeta' }, el('h3', {}, r.titulo), cuerpoRespuesta(r.respuesta), botonesIr(r.ir), r.fiscal && aviso(NOTA_FISCAL));
  }

  // Resultado de una consulta a los datos del usuario (ya redactado en el proceso principal): la primera frase destacada, el periodo y los avisos aparte.
  function tarjetaDatos(datos, avisos, entrada) {
    const [primera, ...resto] = datos.frases;
    return el('article', { className: 'asistente-tarjeta', 'data-tipo': 'datos' }, el('h3', {}, datos.titulo),
      avisos.map(aviso),
      primera && el('p', { className: 'asistente-dato' }, primera),
      resto.map((f) => el('p', { className: f.startsWith('Periodo: ') ? 'asistente-periodo' : '' }, f)),
      datos.filas.length > 0 && el('ul', { className: 'asistente-filas' }, datos.filas.map((fila) => el('li', {},
        el('a', { href: fila.ruta }, el('span', {}, fila.texto), el('span', { className: 'asistente-detalle' }, fila.detalle))))),
      datos.mas > 0 && el('p', { className: 'asistente-periodo' }, `y ${datos.mas} más`),
      botonesIr(datos.ir),
      entrada.respuesta && el('details', {}, el('summary', {}, 'Cómo se hace en Facto'), cuerpoRespuesta(entrada.respuesta)));
  }

  // Pregunta de aclaración: al pulsar una ficha se repite la consulta con ese cliente; si no, se contesta escribiendo.
  function tarjetaPregunta(p, textoOriginal) {
    return el('article', { className: 'asistente-tarjeta' }, el('p', {}, p.texto),
      p.fichas.length > 0 && fichas(p.fichas, (id, titulo) => consultar(titulo, () => preguntar(textoOriginal, { id: p.id, cliente_id: id }))));
  }

  function pintarResultado(zona, resultado, textoOriginal) {
    const [primera, segunda] = resultado.respuestas;
    if (resultado.pregunta) {
      zona.replaceChildren(tarjetaPregunta(resultado.pregunta, textoOriginal));
      return;
    }
    if (!primera) {
      zona.replaceChildren(el('article', { className: 'asistente-tarjeta' },
        el('p', {}, 'No tengo una respuesta para eso. Puedo ayudarte con el uso de Facto y con dudas de facturación. Prueba con otras palabras o con una de estas:'),
        fichas(resultado.sugerencias, (id, titulo) => consultar(titulo, () => preguntar('', { id })))));
      return;
    }
    const otras = [...(segunda ? [{ id: segunda.id, titulo: segunda.titulo }] : []), ...resultado.relacionadas];
    zona.replaceChildren(resultado.datos ? tarjetaDatos(resultado.datos, resultado.avisos, primera) : tarjeta(primera), ...(otras.length > 0 ? [el('div', { className: 'asistente-relacionadas' },
      el('h4', {}, 'También puede interesarte'),
      fichas(otras, (id, titulo) => consultar(titulo, () => preguntar('', { id }))))] : []));
  }

  // La primera vez, mientras carga el modelo, cargarEn muestra «Preparando el asistente…» pasados 300 ms.
  async function consultar(texto, buscar, original = texto) {
    if (ocupado) return;
    ocupado = true;
    enviar.setAttribute('aria-busy', 'true');
    if (vacia) conversacion.replaceChildren();
    vacia = false;
    const zona = el('div', { className: 'asistente-respuesta' });
    conversacion.append(el('p', { className: 'asistente-mensaje' }, texto), zona);
    zona.scrollIntoView({ block: 'nearest' });
    try {
      const carga = async () => {
        const r = await buscar();
        pendiente = r.pregunta ? { id: r.pregunta.id, slot: r.pregunta.slot, texto: original } : null;
        if (r.respuestas.length === 0) r.sugerencias = await sugerencias();
        return r;
      };
      await cargarEn(zona, carga, (r) => {
        pintarResultado(zona, r, original);
        zona.scrollIntoView({ block: 'start' });
      }, 'Preparando el asistente…');
    } finally {
      ocupado = false;
      enviar.removeAttribute('aria-busy');
    }
  }

  formulario.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const texto = campoTexto.value.trim();
    if (!texto) return;
    campoTexto.value = '';
    const previa = pendiente;
    consultar(texto, () => preguntar(texto, previa ? { pendiente: previa } : {}));
  });

  function abrir() {
    panel.hidden = false;
    lanzador.setAttribute('aria-expanded', 'true');
    if (vacia) pintarInicio();
    campoTexto.focus();
  }
  function cerrar() {
    panel.hidden = true;
    lanzador.setAttribute('aria-expanded', 'false');
    lanzador.focus();
  }
  const alternar = () => (panel.hidden ? abrir() : cerrar());

  panel.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cerrar(); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'F1') return;
    ev.preventDefault();
    alternar();
  });
  window.addEventListener('hashchange', () => { if (vacia && !panel.hidden) pintarInicio(); });

  // El ancho vive en --ancho-asistente de :root: lo usan el panel y el hueco que deja al contenido.
  // Al arrastrar no pasa del 70 % de la ventana; al arrancar no se recorta (la ventana puede abrirse minimizada) y el CSS lo limita al 90 %.
  function ponerAncho(px, tope = window.innerWidth * 0.7) {
    const ancho = Math.round(Math.min(Math.max(px, ANCHO.min), ANCHO.max, Math.max(tope, ANCHO.min)));
    document.documentElement.style.setProperty('--ancho-asistente', `${ancho}px`);
    tirador.setAttribute('aria-valuenow', ancho);
    localStorage.setItem('ancho-asistente', ancho);
  }
  const anchoActual = () => panel.getBoundingClientRect().width;
  tirador.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    tirador.setPointerCapture(ev.pointerId);
    panel.classList.add('redimensionando');
    const mover = (e) => ponerAncho(window.innerWidth - e.clientX);
    tirador.addEventListener('pointermove', mover);
    tirador.addEventListener('lostpointercapture', () => {
      tirador.removeEventListener('pointermove', mover);
      panel.classList.remove('redimensionando');
    }, { once: true });
  });
  tirador.addEventListener('dblclick', () => ponerAncho(ANCHO.normal));
  tirador.addEventListener('keydown', (ev) => {
    const delta = { ArrowLeft: ANCHO.paso, ArrowRight: -ANCHO.paso }[ev.key];
    if (!delta) return;
    ev.preventDefault();
    ponerAncho(anchoActual() + delta);
  });
  ponerAncho(Number(localStorage.getItem('ancho-asistente')) || ANCHO.normal, Infinity);

  document.querySelector('#menu ul:last-of-type').prepend(el('li', {}, lanzador)); // encima de Configuración
  document.body.append(panel);
}
