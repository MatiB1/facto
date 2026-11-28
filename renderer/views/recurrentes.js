import { el, intentar, rellenar, cargarEn, confirmar, tabla, estado, boton, vacio, aviso, accionesCabecera, notificar } from '../ui.js';
import { aFecha } from '../format.js';
import { editor } from './editor.js';

const PERIODOS = { mensual: 'Mensual', trimestral: 'Trimestral', semestral: 'Semestral', anual: 'Anual' };
const DEF = { ruta: 'recurrentes', plantilla: true };

async function listado(contenedor) {
  const mensajes = el('div');
  const zona = el('div');
  const nueva = boton('Nueva recurrente', { href: '#/recurrentes/nuevo', 'data-variante': 'principal' }, 'mas');
  accionesCabecera(contenedor).append(nueva);
  const pintar = (filas) => rellenar(zona, filas.length
    ? tabla(['Nombre', 'Cliente', 'Cada cuánto', 'Próxima', 'Qué hace', 'Email', 'Estado', null], filas.map((r) => el('tr', {},
      el('td', {}, el('a', { href: `#/recurrentes/${r.id}` }, r.nombre)), el('td', {}, r.cliente_nombre),
      el('td', {}, `${PERIODOS[r.periodicidad]}, día ${r.dia_del_mes}`), el('td', {}, aFecha(r.proxima_fecha)),
      el('td', {}, r.modo === 'emitir' ? 'Emite la factura' : 'Borrador para revisar'), el('td', {}, r.modo === 'emitir' && r.enviar_email ? 'Sí' : 'No'),
      el('td', {}, estado(r.activa ? 'activa' : 'pausada', r.activa ? 'Activa' : 'Pausada'), r.ultimo_error && aviso('error', r.ultimo_error)),
      el('td', {}, el('div', { className: 'barra-acciones' },
        boton('Generar ahora', { 'data-tamano': 'pequeno', onclick: async () => {
          if (!(await confirmar({ titulo: '¿Generar ahora?', texto: 'Se creará ahora el documento del próximo periodo.', aceptar: 'Sí, generar' }))) return;
          let d;
          if (await intentar(mensajes, async () => { d = await window.api.recurrentes.generarAhora(r.id); })) {
            notificar(`Generado ${d.numero ?? 'un borrador'}.`);
            await recargar();
          }
        } }),
        boton(r.activa ? 'Pausar' : 'Activar', { 'data-variante': 'sutil', 'data-tamano': 'pequeno', onclick: async () => {
          if (await intentar(mensajes, () => window.api.recurrentes.activar(r.id, !r.activa))) await recargar();
        } }))))),
    { caption: `${filas.length} ${filas.length === 1 ? 'plantilla' : 'plantillas'}` })
    : vacio('recurrente', 'Todavía no hay facturas recurrentes', 'Crea una plantilla y Facto hará la factura sola cada cierto tiempo.', boton('Nueva recurrente', { href: '#/recurrentes/nuevo', 'data-variante': 'principal', 'data-tamano': 'grande' }, 'mas')));
  const recargar = () => cargarEn(zona, () => window.api.recurrentes.listar(), pintar, 'Cargando recurrentes…');
  contenedor.append(mensajes, zona);
  await recargar();
}

export default {
  async render(contenedor, [id]) {
    if (id === undefined) await listado(contenedor);
    else await editor(contenedor, DEF, id === 'nuevo' ? null : Number(id));
  },
};
