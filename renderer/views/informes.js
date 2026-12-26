import { el, icono, campo, campoSelect, celdaLarga, intentar, rellenar, cargarEn, tabla, vacio, boton, accionesCabecera, notificar, num, secundaria, pestanas } from '../ui.js';
import { aEuros, aFecha, hoy } from '../format.js';

const TRIMESTRES = [['1', '1.er trimestre (ene–mar)'], ['2', '2.º trimestre (abr–jun)'], ['3', '3.er trimestre (jul–sep)'], ['4', '4.º trimestre (oct–dic)'], ['0', 'Año completo']];
const ULTIMO_DIA = { 1: '03-31', 2: '06-30', 3: '09-30', 4: '12-31', 0: '12-31' };
const PRIMER_DIA = { 1: '01-01', 2: '04-01', 3: '07-01', 4: '10-01', 0: '01-01' };
const e2 = (c) => `${aEuros(c)} €`;

// Pestañas comunes a las pantallas de informes.
export const pestanasInformes = (actual) => pestanas('Informes', [['libro', 'Libro de facturas', '#/informes/libro'], ['trimestral', 'Resumen trimestral', '#/informes/trimestral']], actual);

const anios = () => {
  const actual = Number(hoy().slice(0, 4));
  return [actual, actual - 1, actual - 2].map((a) => [a, String(a)]);
};
const trimestreActual = () => Math.floor((Number(hoy().slice(5, 7)) - 1) / 3) + 1;
// Durante el primer mes de un trimestre se presentan los impuestos del anterior: { anio, trimestre }, o null el resto del año.
export function trimestrePorPresentar() {
  const [anio, mes] = hoy().split('-').map(Number);
  if (mes % 3 !== 1) return null;
  return mes === 1 ? { anio: anio - 1, trimestre: 4 } : { anio, trimestre: (mes - 1) / 3 };
}

async function libro(contenedor) {
  const zona = el('div');
  const form = el('form', { className: 'filtros', 'data-periodo': '', 'aria-label': 'Periodo' },
    campoSelect('Año', 'anio', anios(), hoy().slice(0, 4)), campoSelect('Periodo', 'trimestre', TRIMESTRES, trimestreActual()),
    campo('Desde', 'desde', { type: 'date', required: true }), campo('Hasta', 'hasta', { type: 'date', required: true }));
  const f = form.elements;
  const ponerRango = () => {
    f.desde.value = `${f.anio.value}-${PRIMER_DIA[f.trimestre.value]}`;
    f.hasta.value = `${f.anio.value}-${ULTIMO_DIA[f.trimestre.value]}`;
  };
  const filtro = () => ({ desde: f.desde.value, hasta: f.hasta.value });
  const exportar = async (formato) => {
    let ruta;
    if (await intentar(zonaErrores, async () => { ruta = await window.api.informes.exportarLibro({ ...filtro(), formato }); }) && ruta) notificar(`Guardado en ${ruta}`);
  };
  const zonaErrores = el('div');
  accionesCabecera(contenedor).append(boton('Exportar a Excel', { onclick: () => exportar('xlsx') }, 'descargar'), boton('Exportar a CSV', { onclick: () => exportar('csv') }, 'descargar'));
  const celda = (c, v) => (c.tipo === 'euros' ? el('td', num, e2(v)) : c.id === 'cliente' ? celdaLarga(v) : el('td', c.id === 'nif' ? secundaria : {}, c.tipo === 'fecha' ? aFecha(v) : v ?? ''));
  const pintar = (l) => {
    // En pantalla no se enseñan las columnas de importes que están a cero en todas las filas; el archivo exportado las lleva todas.
    const columnas = l.columnas.filter((c) => c.tipo !== 'euros' || l.filas.some((fila) => fila[c.id] !== 0));
    rellenar(zona, l.filas.length
      ? tabla(columnas.map((c) => (c.tipo === 'euros' ? [c.titulo, num] : c.id === 'nif' ? [c.titulo, secundaria] : c.titulo)), l.filas.map((fila) => () => el('tr', {}, columnas.map((c) => celda(c, fila[c.id])))), {
        caption: `${l.filas.length} ${l.filas.length === 1 ? 'factura' : 'facturas'}${columnas.length < l.columnas.length ? ' · sin las columnas que están a cero' : ''}`,
        clase: 'libro',
        pie: el('tfoot', {}, el('tr', {}, columnas.map((c) => (c.tipo === 'euros' ? el('td', num, e2(l.totales[c.id])) : el('th', { scope: 'row', ...(c.id === 'nif' && secundaria) }, c.id === 'cliente' ? 'Total' : ''))))),
      })
      : vacio('informes', 'No hay facturas en este periodo', 'Prueba con otras fechas.'));
  };
  const actualizar = () => cargarEn(zona, () => window.api.informes.libro(filtro()), pintar, 'Cargando el libro…');
  for (const nombre of ['anio', 'trimestre']) f[nombre].addEventListener('change', () => { ponerRango(); actualizar(); });
  for (const nombre of ['desde', 'hasta']) f[nombre].addEventListener('change', actualizar);
  form.addEventListener('submit', (ev) => ev.preventDefault());
  ponerRango();
  contenedor.append(form, zonaErrores, zona);
  await actualizar();
}

async function trimestral(contenedor) {
  const zona = el('div');
  const mensajes = el('div');
  const inicial = trimestrePorPresentar() ?? { anio: hoy().slice(0, 4), trimestre: trimestreActual() };
  const form = el('form', { className: 'filtros', 'data-periodo': '', 'aria-label': 'Periodo' }, campoSelect('Año', 'anio', anios(), inicial.anio), campoSelect('Trimestre', 'trimestre', TRIMESTRES.slice(0, 4), inicial.trimestre));
  const periodo = () => ({ anio: Number(form.elements.anio.value), trimestre: Number(form.elements.trimestre.value) });
  // Carpeta para la gestoría: el libro en Excel y todos los PDF del trimestre elegido.
  const preparar = boton('Preparar trimestre', { 'data-variante': 'principal', title: 'Guarda en una carpeta el libro en Excel y los PDF de las facturas', onclick: async () => {
    preparar.setAttribute('aria-busy', 'true');
    preparar.disabled = true;
    let r;
    const ok = await intentar(mensajes, async () => { r = await window.api.informes.prepararTrimestre(periodo()); });
    preparar.removeAttribute('aria-busy');
    preparar.disabled = false;
    if (ok && r) notificar(`Libro y ${r.documentos} ${r.documentos === 1 ? 'factura' : 'facturas'} en PDF guardados en ${r.carpeta}`);
  } }, 'descargar');
  accionesCabecera(contenedor).append(preparar);
  const fila = (a, b, c) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', num, b), c !== undefined && el('td', num, c));
  const pintar = (r) => {
    const m = r.modelo303;
    rellenar(zona,
      el('section', { className: 'informe', 'aria-labelledby': 't-303' }, el('h2', { id: 't-303' }, 'Modelo 303 · IVA repercutido'), el('p', {}, `IVA de las facturas emitidas en el ${TRIMESTRES[r.trimestre - 1][1].replace(/ \(.*/, '')} de ${r.anio}, las hayas cobrado o no.`),
        tabla(['Concepto', ['Base', num], ['Cuota', num]], [
          ...[21, 10, 4].map((t) => fila(`IVA ${t} %`, e2(m.iva[t].base), e2(m.iva[t].cuota))),
          fila('Recargo de equivalencia', '', e2(m.recargo_equivalencia))], { libre: true, pie: el('tfoot', {}, fila('Cuota total devengada', '', e2(m.cuota_total))) }),
        el('h3', {}, 'Otras operaciones (sin IVA)'),
        tabla(['Concepto', ['Importe', num]], [
          fila('Operaciones exentas', e2(m.exentas)), fila('Entregas y servicios intracomunitarios', e2(m.intracomunitarias)), fila('Exportaciones', e2(m.exportaciones)),
          fila('Inversión del sujeto pasivo', e2(m.inversion_sujeto_pasivo)), fila('No sujetas', e2(m.no_sujetas))], { libre: true })),
      el('section', { className: 'informe', 'aria-labelledby': 't-130' }, el('h2', { id: 't-130' }, 'Modelo 130 · acumulado desde el 1 de enero'),
        tabla(['Concepto', ['Importe', num]], [fila('Ingresos acumulados', e2(r.modelo130.ingresos_acumulados)), fila('Retenciones soportadas acumuladas', e2(r.modelo130.retenciones_acumuladas))], { libre: true }),
        el('div', { className: 'nota', 'data-tipo': 'atencion', role: 'note' }, icono('alerta'), el('div', {}, el('p', {}, r.modelo130.aviso)))));
  };
  const actualizar = () => cargarEn(zona, () => window.api.informes.trimestral(periodo()), pintar, 'Calculando el resumen…');
  form.addEventListener('change', actualizar);
  form.addEventListener('submit', (ev) => ev.preventDefault());
  contenedor.append(form, mensajes, zona);
  await actualizar();
}

export default {
  async render(contenedor, [sub = 'libro']) {
    const pantalla = sub === 'trimestral' ? trimestral : libro;
    contenedor.querySelector('.cabecera-pagina').after(pestanasInformes(pantalla === libro ? 'libro' : 'trimestral'));
    await pantalla(contenedor);
  },
};
