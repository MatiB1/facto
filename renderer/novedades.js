import { el, dialogo, icono } from './ui.js';

// Lo que se enseña una vez tras actualizar. Antes de publicar una versión con cambios que se noten, añade un bloque arriba con el id siguiente:
// quien se haya saltado versiones ve todos los bloques que le falten. Puntos: [icono, título, texto].
const NOVEDADES = [
  { id: 3, puntos: [
    ['papelera', 'Eliminar varios productos a la vez', 'En Productos, marca los que quieras (o todos) y pulsa «Eliminar seleccionados».'],
  ] },
  { id: 2, puntos: [
    ['clientes', 'Cada lista de precios, por separado', 'La lista de un cliente ya no se mezcla con las de los demás: los productos creados al importarla solo salen en los documentos de ese cliente.'],
  ] },
  { id: 1, puntos: [
    ['clientes', 'Precios para cada cliente', 'En la ficha de cada cliente, «Sus precios» importa su lista desde Excel. Al elegir un producto en un albarán, factura o presupuesto sale ya su precio.'],
    ['subir', 'Importa cualquier lista de precios', 'Facto averigua qué es cada columna, sea cual sea el formato de la hoja. Si algo no cuadra, lo corriges tú en un momento.'],
    ['ver', 'Todo más compacto', 'Cabe más en cada pantalla. Si lo prefieres más grande, usa A− y A+, abajo en el menú: el tamaño se queda guardado.'],
    ['inicio', 'Lo facturado, sin IVA', 'En Inicio, lo facturado va ahora sin IVA. Por eso verás cifras más bajas que antes.'],
    ['presupuesto', 'Proformas, dentro de Presupuestos', 'Ya no están en el menú: ahora son una pestaña de Presupuestos.'],
    ['email', 'Recordar pago', 'En Cobros, las facturas vencidas tienen un botón que abre un email al cliente ya escrito.'],
    ['descargar', 'Preparar trimestre', 'En Informes → Resumen trimestral, guarda en una carpeta el libro en Excel y los PDF para tu gestoría.'],
    ['buscar', 'Buscar encuentra más', 'Busca facturas también por concepto o importe, y sin preocuparte de los acentos.'],
    ['recurrente', 'Recurrentes corregidas', 'Ya no se crean facturas de más al cambiar el día, al reactivarlas o después de su fecha de fin.'],
  ] },
];

// Se da por visto al cerrarlo, no al abrirlo: si Facto arranca minimizado, espera a que lo leas.
export async function montarNovedades() {
  const visto = Number(localStorage.getItem('novedades'));
  const nuevas = NOVEDADES.filter((n) => n.id > visto);
  if (!nuevas.length) return;
  const marcar = () => localStorage.setItem('novedades', NOVEDADES[0].id);
  const { emisor } = await window.api.config.obtener();
  if (!emisor) { marcar(); return; } // instalación nueva: nada es novedad
  const { dialogo: d } = dialogo({
    tamano: 'grande',
    titulo: 'Novedades de Facto',
    subtitulo: 'Esto es lo que ha cambiado con la actualización.',
    cuerpo: el('ul', { className: 'novedades' }, nuevas.flatMap((n) => n.puntos).map(([ic, titulo, texto]) =>
      el('li', {}, icono(ic), el('div', {}, el('strong', {}, titulo), el('p', {}, texto))))),
    pie: [el('button', { type: 'submit', 'data-variante': 'principal', autofocus: true }, 'Entendido')],
  });
  // «close» llega tarde (y no llega con la ventana oculta): los botones marcan en el propio clic; «close» cubre Escape.
  d.addEventListener('click', (ev) => { if (ev.target.closest('button')) marcar(); });
  d.addEventListener('close', () => { marcar(); d.remove(); });
  document.body.append(d);
  d.showModal();
}
