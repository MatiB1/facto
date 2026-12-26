import { el, cargarEn, campo, campoSelect, campoBuscador, filtros, guardarFiltros, conservarScroll, tabla, celdaLarga, num, secundaria, estado, boton, vacio, menuAcciones, accionesCabecera, pestanas, intentar, rellenar, icono } from '../ui.js';
import { aEuros, aFecha } from '../format.js';
import { editor } from './editor.js';
import { ESTADOS_COBRO } from './cobros.js';
import { dialogoEnvio } from './envio.js';
import { importarAlbaran } from './importar-albaran.js';

const ESTADOS = [['', 'Todos'], ['borrador', 'Borrador'], ['emitida', 'Emitida']];
const ESTADOS_MASCULINO = [['', 'Todos'], ['borrador', 'Borrador'], ['emitida', 'Emitido']];
const ESTADOS_DE = {
  facturas: [...ESTADOS, ['pendiente', 'Pendiente de cobro'], ['parcial', 'Cobro parcial'], ['cobrada', 'Cobrada'], ['vencida', 'Vencida'], ['anulada', 'Anulada']],
  albaranes: [...ESTADOS_MASCULINO, ['pendiente', 'Pendiente de facturar'], ['facturado', 'Facturado']],
  presupuestos: ESTADOS_MASCULINO,
  proformas: ESTADOS,
};
const PRESUPUESTOS = [['presupuestos', 'Presupuestos', '#/presupuestos'], ['proformas', 'Proformas', '#/proformas']];
const ENVIO = { ok: ['enviado', 'email', 'Enviado por email'], error: ['error', 'alerta', 'No se pudo enviar por email'] };

// Insignia(s) de estado de un documento del listado.
export function insigniaEstado(d) {
  if (d.estado === 'borrador') return estado('borrador', 'Borrador');
  if (d.tipo === 'presupuesto') {
    const e = d.estado_presupuesto ?? 'pendiente';
    return estado(e, { aceptado: 'Aceptado', rechazado: 'Rechazado', pendiente: 'Pendiente' }[e]);
  }
  if (d.tipo === 'albaran') return d.factura_id ? estado('aceptado', 'Facturado') : estado('pendiente', 'Pendiente de facturar');
  return d.estado_cobro ? estado(d.estado_cobro, ESTADOS_COBRO[d.estado_cobro]) : estado('emitida', 'Emitida');
}

// Icono junto al estado: solo si el documento se ha enviado o ha fallado el envío.
const marcaEnvio = (d) => {
  const [valor, ic, texto] = ENVIO[d.ultimo_envio] ?? [];
  return valor && el('span', { className: 'envio', 'data-envio': valor, role: 'img', 'aria-label': texto, title: texto }, icono(ic));
};

async function listado(contenedor, def, query) {
  const mensajes = el('div');
  const zona = el('div');
  const esAlbaran = def.tipos.includes('albaran');
  const [clientes, { ajustes }] = await Promise.all([window.api.clientes.listar({}), window.api.config.obtener()]);
  const hayPlantilla = ajustes.plantilla_albaran?.columnas.some((c) => c.length); // sin productos en la plantilla no hay nada que reconocer en la foto
  const seleccion = new Set();
  const facturarSeleccion = esAlbaran && boton('Facturar seleccionados', { hidden: true, onclick: () => facturar([...seleccion]) }, 'factura');
  accionesCabecera(contenedor).append(...[facturarSeleccion, esAlbaran && hayPlantilla && boton('Importar albarán escaneado', { href: '#/albaranes/importar' }, 'subir')].filter(Boolean), boton(def.nuevo, { href: `#/${def.ruta}/nuevo`, 'data-variante': 'principal' }, 'mas'));
  if (PRESUPUESTOS.some(([id]) => id === def.ruta)) contenedor.querySelector('.cabecera-pagina').after(pestanas('Presupuestos y proformas', PRESUPUESTOS, def.ruta));
  const form = filtros([
    campoBuscador('Buscar', 'texto', 'Número, cliente, concepto o importe', { value: query?.get('texto') ?? '' }), campo('Desde', 'desde', { type: 'date', value: query?.get('desde') ?? '' }), campo('Hasta', 'hasta', { type: 'date', value: query?.get('hasta') ?? '' }),
    campoSelect('Cliente', 'cliente_id', [['', 'Todos los clientes'], ...clientes.map((c) => [c.id, c.nombre])], query?.get('cliente_id') ?? query?.get('cliente') ?? ''),
    campoSelect('Estado', 'estado', ESTADOS_DE[def.ruta], query?.get('estado') ?? '')], () => { guardarFiltros(def.ruta, form); return recargar(); });
  // «Estado» mezcla el estado del documento y el de cobro: el backend los recibe por separado.
  const leerFiltro = () => {
    const { estado: e, ...resto } = Object.fromEntries([...new FormData(form)].filter(([, v]) => v));
    if (resto.cliente_id) resto.cliente_id = Number(resto.cliente_id);
    return { filtro: { ...resto, ...(['borrador', 'emitida'].includes(e) ? { estado: e } : !e ? {} : esAlbaran ? { estado_albaran: e } : { estado_cobro: e }) }, hayFiltros: Object.keys(resto).length > 0 || !!e };
  };
  const recargar = () => {
    const { filtro, hayFiltros } = leerFiltro();
    return cargarEn(zona, () => window.api.documentos.listar({ tipos: def.tipos, ...filtro }), (filas) => pintar(filas, hayFiltros), `Cargando ${def.ruta}…`);
  };
  const quitar = () => { form.vaciar(); guardarFiltros(def.ruta, form); recargar(); };
  const enviar = (d) => {
    const e = dialogoEnvio(d, mensajes, () => conservarScroll(zona, recargar));
    e.dialogo.addEventListener('close', () => e.dialogo.remove());
    contenedor.append(e.dialogo);
    return e.abrir();
  };
  const facturar = async (ids) => {
    let f;
    if (await intentar(mensajes, async () => { f = await window.api.documentos.facturarAlbaranes(ids); })) location.hash = `#/facturas/${f.id}`;
  };
  const casillaFila = (d) => {
    const libre = d.estado === 'emitida' && !d.factura_id;
    return el('input', { type: 'checkbox', disabled: !libre, 'aria-label': `Seleccionar ${d.numero ?? 'borrador'}`, onchange: (ev) => {
      seleccion[ev.target.checked ? 'add' : 'delete'](d.id);
      facturarSeleccion.hidden = !seleccion.size;
    } });
  };
  const pintar = (filas, hayFiltros) => {
    seleccion.clear();
    if (facturarSeleccion) facturarSeleccion.hidden = true;
    if (!filas.length) {
      rellenar(zona, hayFiltros
        ? vacio('buscar', `No hay ${def.ruta} que coincidan`, 'Prueba con otros filtros.', boton('Quitar filtros', { onclick: quitar }))
        : vacio('factura', `Todavía no hay ${def.ruta}`, null, boton(def.nuevo, { href: `#/${def.ruta}/nuevo`, 'data-variante': 'principal' }, 'mas')));
      return;
    }
    rellenar(zona, tabla([esAlbaran && [el('span', { className: 'visualmente-oculto' }, 'Seleccionar'), {}], 'Número', 'Fecha', 'Cliente', ['Base', { ...num, ...secundaria }], ['Total', num], 'Estado', null].filter((c) => c !== false), filas.map((d) => () => el('tr', {},
      esAlbaran && el('td', {}, casillaFila(d)),
      el('td', {}, el('a', { href: `#/${def.ruta}/${d.id}` }, d.numero ?? 'Borrador'), d.tipo === 'rectificativa' && [' ', el('span', { className: 'etiqueta', 'data-tipo': 'suave' }, 'Rectificativa')]),
      el('td', {}, aFecha(d.fecha_emision)), celdaLarga(d.cliente_nombre), el('td', { ...num, ...secundaria }, `${aEuros(d.base)} €`), el('td', num, `${aEuros(d.total)} €`),
      el('td', {}, insigniaEstado(d), marcaEnvio(d), d.factura_id && [' ', el('a', { href: `#/facturas/${d.factura_id}` }, d.factura_numero ?? 'en borrador')]),
      el('td', {}, el('div', { className: 'barra-acciones' },
        boton('', { 'data-solo-icono': '', 'data-variante': 'sutil', 'aria-label': `Ver PDF de ${d.numero ?? 'borrador'}`, title: 'Ver PDF', onclick: () => intentar(mensajes, () => window.api.documentos.verPdf(d.id)) }, 'ver'),
        menuAcciones(
          boton('Duplicar como borrador', { onclick: async () => {
            let copia;
            if (await intentar(mensajes, async () => { copia = await window.api.documentos.duplicar(d.id); })) location.hash = `#/${def.ruta}/${copia.id}`;
          } }, 'copiar'),
          boton('Guardar PDF', { onclick: () => intentar(mensajes, () => window.api.documentos.guardarPdf(d.id)) }, 'descargar'),
          esAlbaran && d.estado === 'emitida' && !d.factura_id && boton('Facturar', { onclick: () => facturar([d.id]) }, 'factura'),
          d.estado === 'emitida' && boton('Enviar por email', { onclick: () => enviar(d) }, 'email'),
          d.tipo === 'factura' && d.estado === 'emitida' && boton('Rectificar', { onclick: async () => {
            let r;
            if (await intentar(mensajes, async () => { r = await window.api.documentos.rectificar(d.id); })) location.hash = `#/facturas/${r.id}`;
          } }, 'factura')))))),
    { caption: `${filas.length} ${filas.length === 1 ? def.nombre : def.ruta}` }));
  };
  contenedor.append(form, mensajes, zona);
  guardarFiltros(def.ruta, form);
  await recargar();
}

// Listado + editor para un tipo de documento. def: { ruta, tipos, tipoNuevo, nombre, nuevo }
export function vistaDocumentos(def) {
  return {
    titulo: def.titulo,
    async render(contenedor, [id], query) {
      if (id === undefined) await listado(contenedor, def, query);
      else if (def.ruta === 'albaranes' && id === 'importar') await importarAlbaran(contenedor);
      else await editor(contenedor, def, id === 'nuevo' ? null : Number(id), query);
    },
  };
}
