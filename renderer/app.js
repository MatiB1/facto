import { vistas } from './views/index.js';
import { el, icono, cargarEn } from './ui.js';
import { botonAyuda } from './ayuda.js';
import { montarAsistente } from './asistente.js';
import { montarActualizacion } from './actualizacion.js';

const SECCIONES = [
  ['inicio', 'Inicio', 'inicio'],
  ['facturas', 'Facturas', 'factura'],
  ['presupuestos', 'Presupuestos', 'presupuesto'],
  ['albaranes', 'Albaranes', 'productos'],
  ['proformas', 'Proformas', 'proforma'],
  ['recurrentes', 'Recurrentes', 'recurrente'],
  ['clientes', 'Clientes', 'clientes'],
  ['productos', 'Productos', 'productos'],
  ['cobros', 'Cobros', 'cobros'],
  ['informes', 'Informes', 'informes'],
  ['configuracion', 'Configuración', 'config'],
];
// Rutas que resaltan otra entrada del menú.
const MENU_DE = { verifactu: 'informes' };

const menu = document.getElementById('menu');
const contenido = document.getElementById('contenido');

const enlace = ([id, titulo, ic]) => el('li', {}, el('a', { href: `#/${id}`, 'data-seccion': id }, icono(ic), titulo));
menu.append(el('ul', {}, SECCIONES.slice(0, -1).map(enlace)), el('ul', {}, enlace(SECCIONES.at(-1))));

// Zoom manual de toda la interfaz (0,8 = tamaño normal de una app de escritorio); se recuerda entre sesiones.
let zoom = Number(localStorage.getItem('zoom')) || 0.8;
const aplicarZoom = (delta = 0) => {
  zoom = Math.min(1.6, Math.max(0.6, Math.round((zoom + delta) * 10) / 10));
  localStorage.setItem('zoom', zoom);
  window.api.poner_zoom(zoom);
  porcentaje.textContent = `${Math.round(zoom * 100)} %`;
};
const porcentaje = el('span', { 'aria-live': 'polite' });
menu.append(el('div', { className: 'zoom', role: 'group', 'aria-label': 'Tamaño de la interfaz' },
  el('button', { type: 'button', 'data-tamano': 'pequeno', 'aria-label': 'Reducir tamaño', onclick: () => aplicarZoom(-0.1) }, 'A−'),
  porcentaje,
  el('button', { type: 'button', 'data-tamano': 'pequeno', 'aria-label': 'Aumentar tamaño', onclick: () => aplicarZoom(0.1) }, 'A+')));
aplicarZoom();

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
  contenido.append(el('header', { className: 'cabecera-pagina' }, el('div', {}, el('h1', {}, titulo)), el('div', { className: 'barra-acciones' }), botonAyuda(seccion, resto[0], titulo)));
  if (vistas[seccion]) await vistas[seccion].render(contenido, resto, new URLSearchParams(query));
  else contenido.append(el('p', {}, 'Sin contenido todavía.'));
}

window.addEventListener('hashchange', navegar);
montarAsistente();
montarActualizacion();
navegar();
