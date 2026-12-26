import { el, intentar, notificar, boton, tabla, celdaLarga, num, icono, accionesCabecera } from '../ui.js';
import { aEuros, aFecha } from '../format.js';
import { trimestrePorPresentar } from './informes.js';

const FECHA = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default {
  async render(contenedor) {
    const mensajes = el('div');
    const r = await window.api.inicio.resumen();
    const fecha = FECHA.format(new Date());
    contenedor.querySelector('.cabecera-pagina > div').append(el('p', {}, fecha.charAt(0).toUpperCase() + fecha.slice(1)));
    accionesCabecera(contenedor).append(
      boton('Nuevo cliente', { href: '#/clientes/nuevo' }), boton('Nuevo presupuesto', { href: '#/presupuestos/nuevo' }),
      boton('Nueva factura', { href: '#/facturas/nuevo', 'data-variante': 'principal' }, 'mas'));
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    // Primer mes de trimestre: recuerda preparar el anterior, si se facturó algo.
    const t = trimestrePorPresentar();
    const mesesDeT = t && [1, 2, 3].map((n) => `${t.anio}-${String((t.trimestre - 1) * 3 + n).padStart(2, '0')}`);
    const avisos = [
      r.vencidas.cantidad > 0 && el('li', { className: 'aviso', 'data-tipo': 'error' }, icono('alerta'),
        el('p', {}, `${plural(r.vencidas.cantidad, 'factura sin cobrar ya ha vencido', 'facturas sin cobrar ya han vencido')}: `, el('strong', {}, `${aEuros(r.vencidas.importe)} €`)),
        boton('Ver cobros', { href: '#/cobros' })),
      r.envios_fallidos.map((e) => el('li', { className: 'aviso', 'data-tipo': 'atencion' }, icono('email'),
        el('p', {}, 'No se pudo enviar ', el('strong', {}, e.numero), ` a ${e.destinatario} (${aFecha(e.fecha.slice(0, 10))}): ${e.error}`),
        boton('Volver a enviar', { onclick: async ({ currentTarget: b }) => {
          b.disabled = true;
          b.setAttribute('aria-busy', 'true');
          if (await intentar(mensajes, () => window.api.mail.reintentar(e.id))) {
            notificar(`${e.numero} enviado a ${e.destinatario}.`);
            if (b.isConnected) window.dispatchEvent(new HashChangeEvent('hashchange')); // vuelve a pintar la sección
          }
          b.disabled = false;
          b.removeAttribute('aria-busy');
        } }))),
      t && r.meses.some((m) => mesesDeT.includes(m.mes) && m.total !== 0) && el('li', { className: 'aviso', 'data-tipo': 'info' }, icono('informes'),
        el('p', {}, `Ya puedes preparar los papeles del ${t.trimestre}.º trimestre de ${t.anio} para tu gestoría`.replace(/([13])\.º/, '$1.er')),
        boton('Ver trimestre', { href: '#/informes/trimestral' })),
      r.borradores_recurrentes.length > 0 && el('li', { className: 'aviso', 'data-tipo': 'info' }, icono('recurrente'),
        el('p', {}, `${plural(r.borradores_recurrentes.length, 'factura automática espera', 'facturas automáticas esperan')} que las revises`),
        boton('Ver abajo', { href: '#t-borradores', onclick: (ev) => { ev.preventDefault(); document.getElementById('t-borradores').scrollIntoView(); } })),
    ].flat();
    contenedor.append(...[
      mensajes,
      avisos.some(Boolean) && el('section', { 'aria-label': 'Avisos' }, el('ul', { className: 'avisos' }, avisos)),
      el('section', { className: 'cuentas', 'aria-label': 'Tus cuentas' },
        el('div', { className: 'resumen' },
          tarjeta('Facturado este mes', r.facturado_mes), tarjeta('Facturado este trimestre', r.facturado_trimestre),
          tarjeta('Facturado este año', r.facturado_anio, comparar(r.facturado_anio, r.facturado_anio_anterior)),
          tarjeta('Cobrado este mes', r.cobrado_mes), tarjeta('Te deben', r.pendiente_cobro),
          tarjeta('IVA de este trimestre', r.iva_trimestre)),
        el('p', { className: 'ayuda' }, 'Lo facturado va sin IVA. Lo cobrado y lo que te deben, con IVA.')),
      r.borradores_recurrentes.length > 0 && el('section', { 'aria-labelledby': 't-borradores' }, el('h2', { id: 't-borradores' }, 'Borradores por revisar'),
        tabla(['Plantilla', 'Cliente', ['Total', num], null], r.borradores_recurrentes.map((b) => el('tr', {},
          el('td', {}, b.recurrente_nombre), celdaLarga(b.cliente_nombre), el('td', num, `${aEuros(b.total)} €`),
          el('td', {}, boton('Abrir y revisar', { href: `#/facturas/${b.id}`, 'data-tamano': 'pequeno' })))), { libre: true })),
      el('section', { 'aria-labelledby': 't-meses' }, el('h2', { id: 't-meses' }, 'Facturación de los últimos 12 meses'), graficoMeses(r.meses)),
      el('div', { className: 'graficos' },
        el('section', { 'aria-labelledby': 't-antiguedad' }, el('h2', { id: 't-antiguedad' }, 'Lo que te deben, por retraso'),
          barras([['Aún no vence', r.antiguedad.sin_vencer], ['Vencido hace 1–30 días', r.antiguedad.hasta_30, 'vencido'],
            ['Vencido hace 31–90 días', r.antiguedad.hasta_90, 'vencido'], ['Vencido hace más de 90 días', r.antiguedad.mas_90, 'vencido']],
          'No te deben nada. Todo está cobrado.')),
        el('section', { 'aria-labelledby': 't-clientes' }, el('h2', { id: 't-clientes' }, 'Tus mejores clientes este año'),
          barras(r.mejores_clientes.map((c) => [c.nombre, c.total]), 'Aún no has emitido facturas este año.'))),
    ].filter(Boolean)); // append() convertiría los false en texto
  },
};

const tarjeta = (titulo, valor, nota) => el('div', { className: 'tarjeta-resumen' }, el('p', {}, titulo), el('p', { className: 'cifra' }, `${aEuros(valor)} €`), nota && el('p', {}, nota));

const comparar = (actual, anterior) => {
  if (anterior <= 0) return null;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  return `${pct > 0 ? '+' : ''}${pct.toLocaleString('es-ES')} % sobre el año pasado`;
};

const MES = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const MES_LARGO = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Columnas de 12 meses. El importe sale al pasar el ratón o con el foco; el texto oculto lo lee el lector de pantalla.
function graficoMeses(meses) {
  const max = Math.max(...meses.map((m) => m.total), 1);
  return el('ol', { className: 'grafico-meses' }, meses.map((m, i) => {
    const d = new Date(`${m.mes}-01T00:00:00Z`);
    const valor = `${aEuros(m.total)} €`;
    return el('li', { tabIndex: 0, 'data-valor': valor, ...(i === meses.length - 1 && { 'data-actual': '' }) },
      el('span', { className: 'columna' }, el('span', { className: 'barra', style: `height:${(Math.max(m.total, 0) / max) * 100}%` })),
      el('span', { className: 'mes', 'aria-hidden': 'true' }, MES.format(d).replace('.', '')),
      el('span', { className: 'visualmente-oculto' }, `${MES_LARGO.format(d)}: ${valor}`));
  }));
}

// Barras horizontales con el importe al lado: filas = [etiqueta, céntimos, tipo?].
function barras(filas, textoVacio) {
  if (!filas.some(([, v]) => v > 0)) return el('p', { className: 'grafico-vacio' }, textoVacio);
  const max = Math.max(...filas.map(([, v]) => v));
  return el('ul', { className: 'grafico-barras' }, filas.map(([etiqueta, v, tipo]) => el('li', { ...(tipo && { 'data-tipo': tipo }) },
    el('span', { className: 'etiqueta-barra' }, etiqueta), el('span', { className: 'importe' }, `${aEuros(v)} €`),
    el('span', { className: 'pista', 'aria-hidden': 'true' }, el('span', { className: 'barra', style: `width:${(v / max) * 100}%` })))));
}
