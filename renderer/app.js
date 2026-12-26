import { vistas } from './views/index.js';
import { el, icono, cargarEn, confirmar, vigilarCambios, cambiosSinGuardar } from './ui.js';
import { montarAsistente } from './asistente.js';
import { montarActualizacion } from './actualizacion.js';
import { montarNovedades } from './novedades.js';

const SECCIONES = [
  ['inicio', 'Inicio', 'inicio'],
  ['facturas', 'Facturas', 'factura'],
  ['presupuestos', 'Presupuestos', 'presupuesto'],
  ['albaranes', 'Albaranes', 'albaran'],
  ['recurrentes', 'Recurrentes', 'recurrente'],
  ['clientes', 'Clientes', 'clientes'],
  ['productos', 'Productos', 'productos'],
  ['cobros', 'Cobros', 'cobros'],
  ['informes', 'Informes', 'informes'],
  ['configuracion', 'Configuración', 'config'],
];
// Rutas que resaltan otra entrada del menú.
const MENU_DE = { proformas: 'presupuestos' };

const menu = document.getElementById('menu');
const contenido = document.getElementById('contenido');

const enlace = ([id, titulo, ic]) => el('li', {}, el('a', { href: `#/${id}`, 'data-seccion': id }, icono(ic), titulo));
menu.append(el('ul', {}, SECCIONES.slice(0, -1).map(enlace)), el('ul', {}, enlace(SECCIONES.at(-1))));

// Zoom manual de toda la interfaz; se recuerda entre sesiones. Hasta la 0.2.5 se guardaba en «zoom» con 0,8 como tamaño normal: se convierte una vez.
let zoom = Number(localStorage.getItem('escala')) || (Number(localStorage.getItem('zoom')) || 0.8) / 0.8;
const anchoAsistente = localStorage.getItem('zoom') && localStorage.getItem('ancho-asistente');
if (anchoAsistente) localStorage.setItem('ancho-asistente', anchoAsistente * 0.8);
localStorage.removeItem('zoom');
const aplicarZoom = (delta = 0) => {
  zoom = Math.min(2, Math.max(0.8, Math.round((zoom + delta) * 10) / 10));
  localStorage.setItem('escala', zoom);
  window.api.poner_zoom(zoom);
  porcentaje.textContent = `${Math.round(zoom * 100)} %`;
};
const porcentaje = el('span', { 'aria-live': 'polite' });
menu.append(el('div', { className: 'zoom', role: 'group', 'aria-label': 'Tamaño de la interfaz' },
  el('button', { type: 'button', 'data-tamano': 'pequeno', 'aria-label': 'Reducir tamaño', title: 'Reducir (Ctrl −)', onclick: () => aplicarZoom(-0.1) }, 'A−'),
  porcentaje,
  el('button', { type: 'button', 'data-tamano': 'pequeno', 'aria-label': 'Aumentar tamaño', title: 'Aumentar (Ctrl +)', onclick: () => aplicarZoom(0.1) }, 'A+')));
aplicarZoom();
document.addEventListener('keydown', (ev) => {
  if (!ev.ctrlKey || ev.altKey) return;
  const delta = { '+': 0.1, '=': 0.1, '-': -0.1, 0: 1 - zoom }[ev.key];
  if (delta === undefined) return;
  ev.preventDefault();
  aplicarZoom(delta);
});

// Al arrancar no hay hash: se corrige a #/inicio (con split, '' no activa el valor por defecto).
// La primera lectura de config puede tardar: cargarEn pone «Cargando…» pasados 300 ms.
function navegar() {
  const [ruta, query = ''] = location.hash.replace(/^#\//, '').split('?');
  const [seccion, ...resto] = ruta.split('/');
  if (!seccion) { location.replace('#/inicio'); return; }
  return cargarEn(contenido, () => window.api.config.obtener(), ({ emisor }) => mostrar(emisor, seccion, resto, query));
}

async function mostrar(emisor, seccion, resto, query) {
  if (!emisor && seccion !== 'asistente') { location.hash = '#/asistente'; return; }
  menu.hidden = !emisor;
  const titulo = SECCIONES.find(([id]) => id === seccion)?.[1] ?? vistas[seccion]?.titulo;
  for (const a of menu.querySelectorAll('a')) {
    if (a.dataset.seccion === (MENU_DE[seccion] ?? seccion)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  contenido.replaceChildren();
  if (!titulo) {
    contenido.textContent = 'Sección no encontrada.';
    return;
  }
  contenido.append(el('header', { className: 'cabecera-pagina' }, el('div', {}, el('h1', {}, titulo)), el('div', { className: 'barra-acciones' })));
  if (vistas[seccion]) await vistas[seccion].render(contenido, resto, new URLSearchParams(query));
  else contenido.append(el('p', {}, 'Sin contenido todavía.'));
}

// Con cambios sin guardar se pregunta antes de salir; si se cancela, se repone la ruta anterior (replaceState no vuelve a navegar).
let preguntando = false;
window.addEventListener('hashchange', async (ev) => {
  if (preguntando) return;
  if (cambiosSinGuardar()) {
    preguntando = true;
    const salir = await confirmar({ titulo: '¿Salir sin guardar?', texto: 'Se perderán los cambios que no has guardado.', aceptar: 'Salir sin guardar', cancelar: 'Seguir editando', variante: 'peligro-principal' });
    preguntando = false;
    if (!salir) { history.replaceState(null, '', new URL(ev.oldURL).hash); return; }
  }
  vigilarCambios(null);
  navegar();
});
window.addEventListener('beforeunload', (ev) => { if (cambiosSinGuardar()) ev.preventDefault(); });
montarAsistente();
montarActualizacion();
montarNovedades();
navegar();
