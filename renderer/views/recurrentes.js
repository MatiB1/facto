import { el, intentar, rellenar, cargarEn, confirmar, tabla, celdaLarga, estado, boton, vacio, icono, secundaria, accionesCabecera, notificar } from '../ui.js';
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
    ? tabla(['Nombre', 'Cliente', 'Cada cuánto', 'Próxima', ['Qué hace', secundaria], 'Estado', null], filas.map((r) => el('tr', {},
      el('td', {}, el('a', { href: `#/recurrentes/${r.id}` }, r.nombre)), celdaLarga(r.cliente_nombre),
      el('td', {}, `${PERIODOS[r.periodicidad]}, día ${r.dia_del_mes}`), el('td', {}, aFecha(r.proxima_fecha)),
      el('td', secundaria, r.modo !== 'emitir' ? 'Borrador para revisar' : r.enviar_email ? 'Emite y envía por email' : 'Emite la factura'),
      el('td', r.ultimo_error ? { 'data-texto-largo': '' } : {}, estado(r.activa ? 'activa' : 'pausada', r.activa ? 'Activa' : 'Pausada'), r.ultimo_error && el('p', { className: 'error-campo' }, icono('alerta'), r.ultimo_error)),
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
          let nueva;
          if (!(await intentar(mensajes, async () => { nueva = await window.api.recurrentes.activar(r.id, !r.activa); }))) return;
          if (!r.activa) notificar(`«${r.nombre}» activada. Próxima factura: ${aFecha(nueva.proxima_fecha)}.`);
          await recargar();
        } }))))),
    { caption: `${filas.length} ${filas.length === 1 ? 'plantilla' : 'plantillas'}` })
    : vacio('recurrente', 'Todavía no hay facturas recurrentes', 'Crea una plantilla y Facto hará la factura sola cada cierto tiempo.', boton('Nueva recurrente', { href: '#/recurrentes/nuevo', 'data-variante': 'principal' }, 'mas')));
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
