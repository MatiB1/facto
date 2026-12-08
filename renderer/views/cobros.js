import { el, campo, campoArea, campoOpciones, dialogo, intentar, rellenar, cargarEn, confirmar, estado, boton, vacio, tabla, num, icono, notificar } from '../ui.js';
import { aEuros, aCentimos, aFecha, hoy } from '../format.js';

const METODOS = [['transferencia', 'Transferencia'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['bizum', 'Bizum'], ['domiciliacion', 'Domiciliación']];
export const ESTADOS_COBRO = { pendiente: 'Pendiente', parcial: 'Cobro parcial', vencida: 'Vencida', cobrada: 'Cobrada', anulada: 'Anulada' };

const tarjeta = (titulo, valor, tipo, nota) => el('div', { className: 'tarjeta-resumen', ...(tipo && { 'data-tipo': tipo }) }, el('p', {}, titulo), el('p', { className: 'cifra' }, `${aEuros(valor)} €`), nota && el('p', {}, nota));

// Cobros de una factura emitida. Devuelve { seccion, acciones, dialogo }:
// la sección va en la columna principal del editor; los botones, en su panel lateral; el diálogo, fuera del <form>.
export async function seccionCobros(documentoId, mensajes) {
  const seccion = el('section', { 'aria-labelledby': 't-cobros' });
  const registrar = el('button', { type: 'button', 'data-variante': 'principal', 'data-tamano': 'grande' }, 'Registrar cobro');
  const cobrada = el('button', { type: 'button' }, icono('ok'), 'Marcar como cobrada');
  const errores = el('div');
  const campos = {
    fecha: campo('Fecha del cobro', 'fecha', { type: 'date', required: true }),
    importe: campo('Importe cobrado', 'importe', { required: true, inputMode: 'decimal', 'data-num': '' }, 'Por defecto, todo lo pendiente'),
    metodo: campoOpciones('¿Cómo le han pagado?', 'metodo', METODOS, 'transferencia'),
    notas: campoArea('Notas (opcional)', 'notas', { rows: 2 }),
  };
  const dlg = dialogo({
    titulo: 'Registrar un cobro',
    cuerpo: [el('div', { className: 'rejilla-campos' }, campos.fecha, campos.importe), campos.metodo, campos.notas, errores],
    pie: [el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => dlg.dialogo.close() }, 'Cancelar'),
      el('button', { type: 'submit', 'data-variante': 'principal' }, 'Guardar cobro')],
  });
  let resumenActual;
  const pintar = async () => {
    const [resumen, lista] = await Promise.all([window.api.cobros.resumen(documentoId), window.api.cobros.listar(documentoId)]);
    resumenActual = resumen;
    const vence = resumen.fecha_vencimiento && `vence el ${aFecha(resumen.fecha_vencimiento)}`;
    rellenar(seccion,
      el('h2', { id: 't-cobros' }, 'Cobros'),
      el('div', { className: 'resumen' },
        tarjeta('Total', resumen.total), tarjeta('Cobrado', resumen.cobrado),
        tarjeta(`Pendiente${vence ? ` · ${vence}` : ''}`, resumen.pendiente, resumen.estado_cobro === 'vencida' ? 'error' : resumen.pendiente === 0 ? 'exito' : null)),
      lista.length > 0
        ? tabla(['Fecha', ['Importe', num], 'Método', 'Notas', null], lista.map((c) => el('tr', {},
          el('td', {}, aFecha(c.fecha)), el('td', num, `${aEuros(c.importe)} €`), el('td', {}, METODOS.find(([v]) => v === c.metodo)[1]), el('td', { 'data-texto-largo': '' }, c.notas),
          el('td', {}, el('button', { type: 'button', 'data-variante': 'peligro', 'data-tamano': 'pequeno', onclick: async () => {
            if (!(await confirmar({ titulo: '¿Borrar este cobro?', texto: `Se borrará el cobro de ${aEuros(c.importe)} € del ${aFecha(c.fecha)}.`, aceptar: 'Sí, borrar', variante: 'peligro-principal' }))) return;
            if (await intentar(mensajes, () => window.api.cobros.borrar(c.id))) await pintar();
          } }, icono('papelera'), 'Borrar')))), { libre: true })
        : el('div', { className: 'vacio', 'data-tamano': 'pequeno' }, el('p', {}, 'Todavía no hay cobros registrados para esta factura.')));
    registrar.disabled = cobrada.disabled = resumen.pendiente === 0;
    dlg.sub.textContent = `${resumen.numero} · ${resumen.cliente_nombre} · Pendiente: ${aEuros(resumen.pendiente)} €`;
    dlg.sub.hidden = false;
  };
  registrar.addEventListener('click', () => {
    errores.replaceChildren();
    const f = dlg.form.elements;
    f.fecha.value = hoy();
    f.importe.value = aEuros(resumenActual.pendiente).replace(/\./g, '');
    f.notas.value = '';
    dlg.dialogo.showModal();
  });
  cobrada.addEventListener('click', async () => {
    if (await intentar(mensajes, () => window.api.cobros.marcarCobrada(documentoId))) { notificar('Factura marcada como cobrada.'); await pintar(); }
  });
  dlg.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = dlg.form.elements;
    const datos = { documento_id: documentoId, fecha: f.fecha.value, importe: aCentimos(f.importe.value), metodo: f.metodo.value, notas: f.notas.value };
    if (await intentar(errores, () => window.api.cobros.registrar(datos))) { dlg.dialogo.close(); notificar('Cobro registrado.'); await pintar(); }
  });
  await pintar();
  return { seccion, acciones: [registrar, cobrada], dialogo: dlg.dialogo };
}

// Pantalla Cobros: facturas con algo pendiente y su total.
export default {
  async render(contenedor) {
    const mensajes = el('div');
    const zona = el('div');
    const pintar = (p) => {
      const vencidas = p.facturas.filter((f) => f.estado_cobro === 'vencida').length;
      const nFacturas = (n) => `${n} ${n === 1 ? 'factura' : 'facturas'}`;
      rellenar(zona,
        el('div', { className: 'resumen' },
          tarjeta('Pendiente de cobro', p.total_pendiente, null, nFacturas(p.facturas.length)),
          tarjeta('De eso, ya vencido', p.total_vencido, p.total_vencido > 0 ? 'error' : null, nFacturas(vencidas))),
        p.facturas.length
          ? tabla(['Factura', 'Cliente', 'Vence', ['Total', num], ['Cobrado', num], ['Pendiente', num], 'Estado', null], p.facturas.map((f) => el('tr', {},
            el('td', {}, el('a', { href: `#/facturas/${f.id}` }, f.numero)), el('td', {}, f.cliente_nombre), el('td', {}, aFecha(f.fecha_vencimiento)),
            el('td', num, `${aEuros(f.total)} €`), el('td', num, `${aEuros(f.cobrado)} €`), el('td', num, el('strong', {}, `${aEuros(f.pendiente)} €`)),
            el('td', {}, estado(f.estado_cobro, ESTADOS_COBRO[f.estado_cobro])),
            el('td', {}, el('div', { className: 'barra-acciones' },
              boton('Marcar como cobrada', { 'data-tamano': 'pequeno', onclick: async () => {
                if (await intentar(mensajes, () => window.api.cobros.marcarCobrada(f.id))) { notificar(`${f.numero} marcada como cobrada.`); await recargar(); }
              } }, 'ok'),
              boton('Abrir', { href: `#/facturas/${f.id}`, 'data-variante': 'sutil', 'data-tamano': 'pequeno' }))))),
          { caption: `${nFacturas(p.facturas.length)} por cobrar` })
          : vacio('ok', 'No hay nada pendiente de cobro', 'Todas tus facturas emitidas están cobradas.'));
    };
    const recargar = () => cargarEn(zona, () => window.api.cobros.pendientes(), pintar, 'Cargando cobros…');
    contenedor.append(mensajes, zona);
    await recargar();
  },
};
