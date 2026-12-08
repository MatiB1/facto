import { el, cargarEn, campo, campoSelect, campoBuscador, filtros, tabla, num, estado, boton, vacio, menuAcciones, accionesCabecera, intentar, rellenar, icono } from '../ui.js';
import { aEuros, aFecha } from '../format.js';
import { editor } from './editor.js';
import { ESTADOS_COBRO } from './cobros.js';
import { dialogoEnvio } from './envio.js';
import { importarAlbaran } from './importar-albaran.js';

const ESTADOS = [['', 'Todos'], ['borrador', 'Borrador'], ['emitida', 'Emitida']];
const ESTADOS_FACTURA = [...ESTADOS, ['pendiente', 'Pendiente de cobro'], ['parcial', 'Cobro parcial'], ['cobrada', 'Cobrada'], ['vencida', 'Vencida'], ['anulada', 'Anulada']];
const ESTADOS_ALBARAN = [...ESTADOS, ['pendiente', 'Pendiente de facturar'], ['facturado', 'Facturado']];
const ENVIO = { ok: ['enviado', 'ok', 'Enviada'], error: ['error', 'alerta', 'Error al enviar'] };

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

const celdaEnvio = (d) => {
  const [valor, ic, texto] = ENVIO[d.ultimo_envio] ?? ['no', null, 'No enviada'];
  return el('span', { className: 'envio', 'data-envio': valor }, ic && icono(ic), texto);
};

async function listado(contenedor, def, query) {
  const mensajes = el('div');
  const zona = el('div');
  const esFactura = def.tipos.includes('factura');
  const esAlbaran = def.tipos.includes('albaran');
  const clientes = await window.api.clientes.listar({});
  const seleccion = new Set();
  const facturarSeleccion = esAlbaran && boton('Facturar seleccionados', { disabled: true, onclick: () => facturar([...seleccion]) }, 'factura');
  accionesCabecera(contenedor).append(...[facturarSeleccion, esAlbaran && boton('Importar albarán escaneado', { href: '#/albaranes/importar' }, 'subir')].filter(Boolean), boton(def.nuevo, { href: `#/${def.ruta}/nuevo`, 'data-variante': 'principal' }, 'mas'));
  const form = filtros([
    campoBuscador('Buscar', 'texto', 'Número o cliente'), campo('Desde', 'desde', { type: 'date', value: query?.get('desde') ?? '' }), campo('Hasta', 'hasta', { type: 'date', value: query?.get('hasta') ?? '' }),
    campoSelect('Cliente', 'cliente_id', [['', 'Todos los clientes'], ...clientes.map((c) => [c.id, c.nombre])], query?.get('cliente') ?? ''),
    campoSelect('Estado', 'estado', esFactura ? ESTADOS_FACTURA : esAlbaran ? ESTADOS_ALBARAN : ESTADOS, query?.get('estado') ?? '')], () => recargar());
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
  const quitar = () => { form.vaciar(); recargar(); };
  const enviar = (d) => {
    const e = dialogoEnvio(d, mensajes);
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
      facturarSeleccion.disabled = !seleccion.size;
    } });
  };
  const pintar = (filas, hayFiltros) => {
    seleccion.clear();
    if (facturarSeleccion) facturarSeleccion.disabled = true;
    if (!filas.length) {
      rellenar(zona, hayFiltros
        ? vacio('buscar', `No hay ${def.ruta} que coincidan`, 'Prueba con otros filtros.', boton('Quitar filtros', { onclick: quitar }))
        : vacio('factura', `Todavía no hay ${def.ruta}`, null, boton(def.nuevo, { href: `#/${def.ruta}/nuevo`, 'data-variante': 'principal', 'data-tamano': 'grande' }, 'mas')));
      return;
    }
    rellenar(zona, tabla([esAlbaran && [el('span', { className: 'visualmente-oculto' }, 'Seleccionar'), {}], 'Número', 'Fecha', 'Cliente', ['Base', num], ['Total', num], 'Estado', esFactura && 'Cobro', esAlbaran && 'Facturación', 'Email', null].filter((c) => c !== false), filas.map((d) => el('tr', {},
      esAlbaran && el('td', {}, casillaFila(d)),
      el('td', {}, el('a', { href: `#/${def.ruta}/${d.id}` }, d.numero ?? 'Borrador'), d.tipo === 'rectificativa' && [' ', el('span', { className: 'etiqueta', 'data-tipo': 'suave' }, 'Rectificativa')]),
      el('td', {}, aFecha(d.fecha_emision)), el('td', {}, d.cliente_nombre), el('td', num, `${aEuros(d.base)} €`), el('td', num, `${aEuros(d.total)} €`),
      el('td', {}, d.estado === 'borrador' ? estado('borrador', 'Borrador') : d.tipo === 'presupuesto' ? insigniaEstado(d) : estado('emitida', 'Emitida')),
      esFactura && el('td', {}, d.estado_cobro ? estado(d.estado_cobro, ESTADOS_COBRO[d.estado_cobro]) : '—'),
      esAlbaran && el('td', {}, d.estado === 'borrador' ? '—' : [insigniaEstado(d), d.factura_id && ' ', d.factura_id && el('a', { href: `#/facturas/${d.factura_id}` }, d.factura_numero ?? 'en borrador')]),
      el('td', {}, celdaEnvio(d)),
      el('td', {}, el('div', { className: 'barra-acciones' },
        boton('Ver PDF', { 'data-tamano': 'pequeno', onclick: () => intentar(mensajes, () => window.api.documentos.verPdf(d.id)) }, 'ver'),
        menuAcciones(
          boton('Abrir', { href: `#/${def.ruta}/${d.id}` }, 'ver'),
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
  await recargar();
}

// Listado + editor para un tipo de documento. def: { ruta, tipos, tipoNuevo, nombre, nuevo }
export function vistaDocumentos(def) {
  return {
    async render(contenedor, [id], query) {
      if (id === undefined) await listado(contenedor, def, query);
      else if (def.ruta === 'albaranes' && id === 'importar') await importarAlbaran(contenedor);
      else await editor(contenedor, def, id === 'nuevo' ? null : Number(id), query);
    },
  };
}
