import { el, campo, campoArea, campoSelect, conservarScroll, dialogo, intentar, rellenar, cargarEn, celdaLarga, confirmar, estado, boton, vacio, tabla, num, secundaria, icono, notificar } from '../ui.js';
import { aEuros, aCentimos, aTextoEditable, aFecha, hoy } from '../format.js';
import { dialogoEnvio } from './envio.js';

const METODOS = [['transferencia', 'Transferencia'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['bizum', 'Bizum'], ['domiciliacion', 'Domiciliación']];
export const ESTADOS_COBRO = { pendiente: 'Pendiente', parcial: 'Cobro parcial', vencida: 'Vencida', cobrada: 'Cobrada', anulada: 'Anulada' };

const tarjeta = (titulo, valor, tipo, nota) => el('div', { className: 'tarjeta-resumen', ...(tipo && { 'data-tipo': tipo }) }, el('p', {}, titulo), el('p', { className: 'cifra' }, `${aEuros(valor)} €`), nota && el('p', {}, nota));

const confirmarCobrada = (f) => confirmar({ titulo: `¿Marcar ${f.numero} como cobrada?`, aceptar: 'Marcar como cobrada',
  texto: `Se apuntará un cobro de ${aEuros(f.pendiente)} € de ${f.cliente_nombre}, por transferencia y con fecha de hoy.` });

// Cobros de una factura emitida. Devuelve { seccion, acciones, dialogo }:
// la sección va en la columna principal del editor; los botones, en su panel lateral; el diálogo, fuera del <form>.
export async function seccionCobros(documentoId, mensajes) {
  const seccion = el('section', { 'aria-labelledby': 't-cobros' });
  const registrar = el('button', { type: 'button', 'data-variante': 'principal' }, 'Registrar cobro');
  const cobrada = el('button', { type: 'button' }, icono('ok'), 'Marcar como cobrada');
  const errores = el('div');
  const campos = {
    fecha: campo('Fecha del cobro', 'fecha', { type: 'date', required: true }),
    importe: campo('Importe cobrado', 'importe', { required: true, inputMode: 'decimal', 'data-num': '' }, 'Por defecto, todo lo pendiente'),
    metodo: campoSelect('Método de pago', 'metodo', METODOS, 'transferencia'),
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
    const vencida = resumen.estado_cobro === 'vencida';
    rellenar(seccion,
      el('h2', { id: 't-cobros' }, 'Cobros'),
      el('p', { className: 'linea-cobros' }, `Total ${aEuros(resumen.total)} € · Cobrado ${aEuros(resumen.cobrado)} € · Pendiente `, el('strong', {}, `${aEuros(resumen.pendiente)} €`),
        resumen.pendiente > 0 && resumen.fecha_vencimiento && [' · ', el('span', vencida ? { className: 'vencido' } : {}, `${vencida ? 'venció' : 'vence'} el ${aFecha(resumen.fecha_vencimiento)}`)]),
      resumen.a_devolver > 0 && el('div', { className: 'nota', 'data-tipo': 'atencion', role: 'note' }, icono('alerta'), el('div', {}, el('p', {}, 'A devolver ', el('strong', {}, `${aEuros(resumen.a_devolver)} €`), ': has cobrado más de lo que queda en la factura.'))),
      lista.length > 0
        ? tabla(['Fecha', ['Importe', num], 'Método', 'Notas', null], lista.map((c) => el('tr', {},
          el('td', {}, aFecha(c.fecha)), el('td', num, `${aEuros(c.importe)} €`), el('td', {}, METODOS.find(([v]) => v === c.metodo)[1]), el('td', { 'data-texto-largo': '' }, c.notas),
          el('td', {}, el('button', { type: 'button', 'data-variante': 'sutil', 'data-solo-icono': '', 'aria-label': `Borrar el cobro del ${aFecha(c.fecha)}`, title: 'Borrar', onclick: async () => {
            if (!(await confirmar({ titulo: '¿Borrar este cobro?', texto: `Se borrará el cobro de ${aEuros(c.importe)} € del ${aFecha(c.fecha)}.`, aceptar: 'Sí, borrar', variante: 'peligro-principal' }))) return;
            if (await intentar(mensajes, () => window.api.cobros.borrar(c.id))) await pintar();
          } }, icono('papelera'))))), { libre: true })
        : null);
    registrar.disabled = cobrada.disabled = resumen.pendiente === 0;
    dlg.sub.textContent = `${resumen.numero} · ${resumen.cliente_nombre} · Pendiente: ${aEuros(resumen.pendiente)} €`;
    dlg.sub.hidden = false;
  };
  registrar.addEventListener('click', () => {
    errores.replaceChildren();
    const f = dlg.form.elements;
    f.fecha.value = hoy();
    f.importe.value = aTextoEditable(resumenActual.pendiente);
    f.notas.value = '';
    dlg.dialogo.showModal();
  });
  cobrada.addEventListener('click', async () => {
    if (!(await confirmarCobrada(resumenActual))) return;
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
          ? tabla(['Factura', 'Cliente', 'Vence', ['Total', { ...num, ...secundaria }], ['Cobrado', { ...num, ...secundaria }], ['Pendiente', num], 'Estado', null], p.facturas.map((f) => () => el('tr', {},
            el('td', {}, el('a', { href: `#/facturas/${f.id}` }, f.numero)), celdaLarga(f.cliente_nombre), el('td', {}, aFecha(f.fecha_vencimiento)),
            el('td', { ...num, ...secundaria }, `${aEuros(f.total)} €`), el('td', { ...num, ...secundaria }, `${aEuros(f.cobrado)} €`), el('td', num, el('strong', {}, `${aEuros(f.pendiente)} €`)),
            el('td', {}, estado(f.estado_cobro, ESTADOS_COBRO[f.estado_cobro])),
            el('td', {}, el('div', { className: 'barra-acciones' },
              f.estado_cobro === 'vencida' && boton('Recordar pago', { 'data-tamano': 'pequeno', onclick: () => recordar(f) }, 'email'),
              boton('Cobrada', { 'data-tamano': 'pequeno', title: 'Marcar como cobrada', 'aria-label': `Marcar ${f.numero} como cobrada`, onclick: async () => {
                if (!(await confirmarCobrada(f))) return;
                if (await intentar(mensajes, () => window.api.cobros.marcarCobrada(f.id))) { notificar(`${f.numero} marcada como cobrada.`); await conservarScroll(zona, recargar); }
              } }, 'ok'))))),
          { caption: `${nFacturas(p.facturas.length)} por cobrar` })
          : vacio('ok', 'No hay nada pendiente de cobro', 'Todas tus facturas emitidas están cobradas.'));
    };
    const recordar = (f) => {
      const e = dialogoEnvio(f, mensajes);
      e.dialogo.addEventListener('close', () => e.dialogo.remove());
      contenedor.append(e.dialogo);
      return e.abrir('recordatorio');
    };
    const recargar = () => cargarEn(zona, () => window.api.cobros.pendientes(), pintar, 'Cargando cobros…');
    contenedor.append(mensajes, zona);
    await recargar();
  },
};
