// Helpers mínimos para construir DOM sin frameworks.
export function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...hijos.flat().filter((h) => h != null && h !== false));
  return e;
}

// Icono del sprite de index.html (#i-<nombre>).
export function icono(nombre) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'icono');
  svg.setAttribute('aria-hidden', 'true');
  const uso = document.createElementNS(NS, 'use');
  uso.setAttribute('href', `#i-${nombre}`);
  svg.append(uso);
  return svg;
}

// Cambios sin guardar: la pantalla registra una función que dice si los hay; app.js la consulta antes de cambiar de pantalla o cerrar y la olvida al salir.
let hayCambios = null;
export const vigilarCambios = (fn) => { hayCambios = fn; };
export const cambiosSinGuardar = () => !!hayCambios?.();

// Filtros de un listado: van en la URL y se recuerdan para que el enlace de vuelta de una ficha los conserve.
export const rutaListado = (ruta) => `#/${ruta}${sessionStorage.getItem(`filtros-${ruta}`) ?? ''}`;
export function guardarFiltros(ruta, form) {
  if (location.hash.slice(2).split('?')[0] !== ruta) return; // ya se ha cambiado de pantalla
  const q = new URLSearchParams([...new FormData(form)].filter(([, v]) => v)).toString();
  sessionStorage.setItem(`filtros-${ruta}`, q && `?${q}`);
  history.replaceState(null, '', rutaListado(ruta)); // no dispara hashchange: la pantalla no se recarga
}

// Mensaje flotante. Los de éxito se quitan solos a los 8 s; los de error, solo con «Cerrar».
export function notificar(texto, tipo = 'exito') {
  const li = el('li', { role: tipo === 'error' ? 'alert' : 'status', 'data-tipo': tipo },
    icono(tipo === 'error' ? 'alerta' : 'ok'), el('p', {}, texto),
    el('button', { type: 'button', 'data-tamano': 'pequeno', onclick: () => li.remove() }, 'Cerrar'));
  document.querySelector('.mensajes').append(li);
  if (tipo !== 'error') setTimeout(() => li.remove(), 8000);
}

// Aviso en línea: div.aviso con icono y texto; `extra` son nodos que van detrás (botones, enlaces).
const ICONO_AVISO = { error: 'alerta', atencion: 'alerta', exito: 'ok', info: 'info' };
export const aviso = (tipo, texto, ...extra) =>
  el('div', { className: 'aviso', 'data-tipo': tipo, role: tipo === 'error' ? 'alert' : 'status' },
    icono(ICONO_AVISO[tipo] ?? 'info'), el('p', {}, texto), ...extra);

// Campos: div.campo > label[for] + control (+ p.ayuda enlazada con aria-describedby).
let contador = 0;
function envolver(etiqueta, control, ayuda) {
  const id = `c${++contador}`;
  control.id = id;
  if (ayuda) {
    control.setAttribute('aria-describedby', `${id}-ayuda`);
  }
  return el('div', { className: 'campo' }, el('label', { htmlFor: id }, etiqueta), ayuda && el('p', { className: 'ayuda', id: `${id}-ayuda` }, ayuda), control);
}

export const campo = (etiqueta, nombre, props = {}, ayuda) => envolver(etiqueta, el('input', { name: nombre, ...props }), ayuda);

export const campoArea = (etiqueta, nombre, props = {}, ayuda) => envolver(etiqueta, el('textarea', { name: nombre, ...props }), ayuda);

export const campoSelect = (etiqueta, nombre, opciones, valor, ayuda) =>
  envolver(etiqueta, el('select', { name: nombre },
    opciones.map(([v, t]) => el('option', { value: v, selected: String(v) === String(valor) }, t))), ayuda);

// Casilla: label > input[checkbox] + span(texto + small opcional). Devuelve el label.
export const casilla = (texto, nombre, props = {}, nota) =>
  el('label', {}, el('input', { type: 'checkbox', name: nombre, ...props }), el('span', {}, texto, nota && el('small', {}, nota)));

// Ancho de un .campo dentro de .rejilla-campos: 'completo' | 'doble' | 'corto'.
export const ancho = (nodo, valor) => { nodo.dataset.ancho = valor; return nodo; };

// Ejecuta una acción async; si falla, muestra el mensaje en un aviso de error y devuelve false.
export async function intentar(zonaMensajes, accion) {
  zonaMensajes.replaceChildren();
  try {
    await accion();
    return true;
  } catch (e) {
    zonaMensajes.append(aviso('error', e.message));
    return false;
  }
}

// Como replaceChildren, pero aplana arrays y descarta null/false/'' (útil con `cond && el(...)`).
export const rellenar = (nodo, ...hijos) =>
  nodo.replaceChildren(...hijos.flat().filter((h) => h != null && h !== false && h !== ''));

// Insignia de estado: span.estado[data-estado].
export const estado = (valor, texto) => el('span', { className: 'estado', 'data-estado': valor }, texto);

// Botón o enlace con icono opcional: boton('Ver PDF', { onclick, 'data-variante': 'sutil' }, 'ver'). Con href, es un a.boton.
export const boton = (texto, props = {}, nombreIcono) =>
  el(props.href ? 'a' : 'button', { ...(props.href ? { className: 'boton' } : { type: 'button' }), ...props }, nombreIcono && icono(nombreIcono), texto);

// Estado vacío: div.vacio con icono, título, texto y acciones.
export const vacio = (nombreIcono, titulo, texto, ...acciones) =>
  el('div', { className: 'vacio' }, icono(nombreIcono), el('h2', {}, titulo), texto && el('p', {}, texto),
    acciones.length > 0 && el('div', { className: 'barra-acciones' }, acciones));

// Pestañas de una sección (enlaces): lista de [id, texto, href].
export const pestanas = (etiqueta, lista, actual) => el('nav', { className: 'pestanas', 'aria-label': etiqueta },
  lista.map(([id, texto, href]) => el('a', { href, ...(id === actual && { 'aria-current': 'page' }) }, texto)));

// Barra de acciones de la cabecera de la página (la crea app.js).
export const accionesCabecera = (contenedor) => contenedor.querySelector('.cabecera-pagina > .barra-acciones');

// Menú «Más acciones» por fila: items = nodos <button>/<a> (null/false se descartan).
export const menuAcciones = (...items) =>
  el('details', { className: 'menu-acciones' }, el('summary', {}, 'Más', el('span', { className: 'visualmente-oculto' }, ' acciones')),
    el('ul', {}, items.flat().filter(Boolean).map((i) => el('li', {}, i))));

// Un solo menú abierto a la vez. La lista va en position:fixed para no quedar recortada por el scroll de la tabla
// (con pocas filas no cabía ni arriba ni abajo); se abre hacia arriba si no cabe por debajo en la ventana.
const cerrarMenus = () => document.querySelectorAll('.menu-acciones[open]').forEach((m) => { m.open = false; });
document.addEventListener('toggle', (ev) => {
  const d = ev.target;
  if (!d.matches?.('.menu-acciones') || !d.open) return;
  for (const otro of document.querySelectorAll('.menu-acciones[open]')) if (otro !== d) otro.open = false;
  const ul = d.querySelector('ul');
  const r = d.getBoundingClientRect();
  const arriba = r.bottom + 6 + ul.offsetHeight > innerHeight && r.top - 6 - ul.offsetHeight > 0;
  Object.assign(ul.style, { position: 'fixed', right: `${innerWidth - r.right}px`, top: arriba ? 'auto' : `${r.bottom + 6}px`, bottom: arriba ? `${innerHeight - r.top + 6}px` : 'auto' });
}, true);
// Se cierra al pulsar fuera, al elegir una acción y con Escape.
document.addEventListener('click', (ev) => { if (!ev.target.closest?.('.menu-acciones > summary')) cerrarMenus(); });
document.addEventListener('keydown', (ev) => {
  const abierto = ev.key === 'Escape' && document.querySelector('.menu-acciones[open]');
  if (!abierto) return;
  cerrarMenus();
  abierto.querySelector('summary').focus();
});
// Al desplazar o redimensionar, la posición fija dejaría de coincidir con el botón.
addEventListener('scroll', (ev) => { if (!ev.target.closest?.('.menu-acciones')) cerrarMenus(); }, true);
addEventListener('resize', cerrarMenus);

// Atributos para th/td numéricos: el('td', num, '1,00 €').
export const num = { 'data-num': '' };
// Celda o columna que se oculta cuando la tabla no tiene ancho suficiente.
export const secundaria = { 'data-secundaria': '' };
// Celda de texto largo: ocupa el ancho sobrante y se corta con «…»; el texto entero va en el title.
export const celdaLarga = (texto) => el('td', { className: 'recortable', title: texto ?? '' }, texto);

// Campo de búsqueda con icono (div.buscador dentro del .campo).
export function campoBuscador(etiqueta, nombre, placeholder, props = {}, ayuda) {
  const c = campo(etiqueta, nombre, { type: 'search', placeholder, ...props }, ayuda);
  const input = c.querySelector('input');
  const envoltura = el('div', { className: 'buscador' }, icono('buscar'));
  input.replaceWith(envoltura);
  envoltura.append(input);
  return c;
}

// form.filtros: recarga 200 ms después del último cambio; «Quitar filtros» (solo visible si hay alguno) lo vacía (form.vaciar) y recarga.
export function filtros(campos, recargar) {
  let espera;
  const quitar = el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => { form.vaciar(); recargar(); } }, 'Quitar filtros');
  const form = el('form', { className: 'filtros', role: 'search', 'aria-label': 'Filtrar' }, campos, quitar);
  const ajustar = () => { quitar.hidden = ![...form.elements].some((c) => c.name && c.value); };
  // reset() volvería al valor inicial (p. ej. un cliente preseleccionado); aquí se vacía de verdad.
  form.vaciar = () => {
    clearTimeout(espera);
    for (const c of form.elements) if (c.name) c.value = '';
    ajustar();
  };
  ajustar();
  form.addEventListener('input', () => {
    ajustar();
    clearTimeout(espera);
    espera = setTimeout(() => form.isConnected && recargar(), 200);
  });
  form.addEventListener('submit', (ev) => ev.preventDefault());
  return form;
}

// Tabla de listado en div.tabla-listado. cabeceras: 'Texto' | ['Texto', num] | null (columna de acciones).
// filas: nodos <tr>, o funciones que los crean (listas largas). Se pintan de 200 en 200 con «Mostrar más».
const MAX_FILAS = 200;
export function tabla(cabeceras, filas, { caption, libre, pie, clase } = {}) {
  const th = (c) => (c === null
    ? el('th', { scope: 'col', 'data-acciones': '' }, el('span', { className: 'visualmente-oculto' }, 'Acciones'))
    : el('th', { scope: 'col', ...(Array.isArray(c) ? c[1] : {}) }, Array.isArray(c) ? c[0] : c));
  const quedan = filas.slice();
  const tbody = el('tbody');
  const mas = el('button', { type: 'button', className: 'mostrar-mas', 'data-variante': 'sutil', onclick: () => anadir() });
  const anadir = () => {
    tbody.append(...quedan.splice(0, MAX_FILAS).filter(Boolean).map((f) => (typeof f === 'function' ? f() : f)));
    mas.textContent = `Mostrar más (quedan ${quedan.length})`;
    if (!quedan.length) mas.remove();
  };
  const caja = el('div', { className: 'tabla-listado', ...(libre && { 'data-altura': 'libre' }) },
    el('table', clase ? { className: clase } : {},
      caption && el('caption', {}, caption),
      el('thead', {}, el('tr', {}, cabeceras.map(th))),
      tbody,
      pie),
    mas);
  anadir();
  return caja;
}

// Repite la carga de un listado sin perder la posición de desplazamiento de su tabla.
export async function conservarScroll(zona, recargar) {
  const y = zona.querySelector('.tabla-listado')?.scrollTop ?? 0;
  await recargar();
  zona.querySelector('.tabla-listado')?.scrollTo(0, y);
}

// <dialog> con la estructura del diseño: header (título, subtítulo, cerrar) + cuerpo + footer.
// Devuelve { dialogo, form, sub }; el diálogo debe ir FUERA de cualquier otro <form>.
export function dialogo({ titulo, subtitulo, cuerpo = [], pie = [], tamano }) {
  const id = `dlg${++contador}`;
  const sub = el('p', { hidden: !subtitulo }, subtitulo ?? '');
  const form = el('form', { method: 'dialog' },
    el('header', {}, el('div', {}, el('h2', { id }, titulo), sub),
      el('button', { type: 'button', 'data-variante': 'sutil', 'data-solo-icono': '', onclick: () => d.close() }, icono('cerrar'), el('span', { className: 'visualmente-oculto' }, 'Cerrar'))),
    cuerpo, el('footer', {}, pie));
  const d = el('dialog', { 'aria-labelledby': id, ...(tamano && { 'data-tamano': tamano }) }, form);
  return { dialogo: d, form, sub };
}

// Confirmación propia (sustituye a confirm()). Resuelve true solo si se pulsa el botón de aceptar.
export function confirmar({ titulo, texto, cuerpo, aceptar = 'Aceptar', cancelar = 'Cancelar', variante = 'principal' }) {
  return new Promise((resolver) => {
    const no = el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => d.close('no') }, cancelar);
    const si = el('button', { type: 'submit', 'data-variante': variante }, aceptar);
    const { dialogo: d, form } = dialogo({ titulo, cuerpo: cuerpo ?? el('p', {}, texto), pie: [no, si] });
    form.addEventListener('submit', (ev) => { ev.preventDefault(); d.close('si'); });
    d.addEventListener('close', () => { resolver(d.returnValue === 'si'); d.remove(); });
    document.body.append(d);
    d.showModal();
    (variante.startsWith('peligro') ? no : si).focus();
  });
}

// Pantalla de carga/error: pone «Cargando…» si tarda más de 300 ms, y si falla, un error con «Reintentar».
// Ignora respuestas de llamadas anteriores si ya hay una más nueva sobre la misma zona.
export async function cargarEn(zona, carga, pintar, textoCarga = 'Cargando…') {
  const mia = (zona._carga = (zona._carga ?? 0) + 1);
  const vigente = () => mia === zona._carga;
  const espera = setTimeout(() => vigente() && rellenar(zona, el('div', { className: 'cargando', role: 'status', 'aria-live': 'polite' }, textoCarga)), 300);
  try {
    const datos = await carga();
    clearTimeout(espera);
    if (vigente()) await pintar(datos);
  } catch (e) {
    if (vigente()) {
      rellenar(zona, el('div', { className: 'error', role: 'alert' },
        el('h2', {}, icono('alerta'), 'No se ha podido cargar'), el('p', {}, e.message),
        el('div', { className: 'barra-acciones' }, el('button', { type: 'button', 'data-variante': 'principal', onclick: () => cargarEn(zona, carga, pintar, textoCarga) }, 'Reintentar'))));
    }
  } finally {
    clearTimeout(espera);
  }
}

// Grupo de radios como tarjetas (.opciones) o selector segmentado (.segmentos). lista: [valor, texto, descripción?].
function campoRadios(clase, etiqueta, nombre, lista, valor) {
  const id = `g${++contador}`;
  return el('div', { className: 'campo' }, el('span', { className: 'etiqueta-campo', id }, etiqueta),
    el('div', { className: clase, role: 'radiogroup', 'aria-labelledby': id },
      lista.map(([v, t, desc]) => el('label', {}, el('input', { type: 'radio', name: nombre, value: v, checked: String(v) === String(valor) }),
        clase === 'opciones' ? el('span', {}, el('strong', {}, t), desc && el('small', {}, desc)) : t))));
}
export const campoOpciones = (...a) => campoRadios('opciones', ...a);
export const campoSegmentos = (...a) => campoRadios('segmentos', ...a);
