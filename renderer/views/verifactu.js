import { el, intentar, rellenar, cargarEn, tabla, vacio, aviso, boton, accionesCabecera, num } from '../ui.js';
import { aEuros } from '../format.js';
import { pestanasInformes } from './informes.js';

// Pantalla de solo lectura con la cadena de registros de facturación (Verifactu fase 1).
export default {
  titulo: 'Informes',
  async render(contenedor) {
    const resultado = el('div', { 'aria-live': 'polite' });
    const zona = el('div');
    const importeAeat = (t) => `${aEuros(Math.round(Number(t) * 100))} €`;
    const verificar = boton('Verificar cadena', { 'data-variante': 'principal' }, 'escudo');
    verificar.addEventListener('click', async () => {
      verificar.setAttribute('aria-busy', 'true');
      verificar.disabled = true;
      // shortcut: sin contador de registros, la verificación no emite progreso; añadir eventos IPC si la cadena crece mucho
      rellenar(resultado, el('div', { className: 'aviso', 'data-tipo': 'neutro', role: 'status' }, el('p', {}, 'Comprobando la cadena de registros…'), el('progress', {})));
      let r;
      const ok = await intentar(resultado, async () => { r = await window.api.verifactu.verificar(); });
      verificar.removeAttribute('aria-busy');
      verificar.disabled = false;
      if (!ok) return;
      rellenar(resultado, r.ok
        ? aviso('exito', `Cadena correcta: ${r.total} registros verificados.`)
        : aviso('error', `Registro roto: nº ${r.roto.id} (${r.roto.num_serie}). ${r.roto.motivo}`,
          boton('Ir al registro', { href: `#reg-${r.roto.id}`, 'data-variante': 'peligro-principal', onclick: (ev) => { ev.preventDefault(); document.getElementById(`reg-${r.roto.id}`)?.scrollIntoView({ block: 'center' }); } })));
      zona.querySelector(`#reg-${r.roto?.id}`)?.toggleAttribute('data-roto', true);
    });
    accionesCabecera(contenedor).append(verificar);
    contenedor.querySelector('.cabecera-pagina').after(pestanasInformes('verifactu'));
    const pintar = (registros) => rellenar(zona, registros.length
      ? tabla([['Nº', num], 'Factura', 'Expedición', 'Tipo', ['Cuota total', num], ['Importe total', num], 'Huella', 'Generado', 'Envío AEAT'], registros.map((r) => el('tr', { id: `reg-${r.id}` },
        el('td', num, r.id), el('td', {}, r.num_serie), el('td', {}, r.fecha_expedicion), el('td', {}, r.tipo_factura),
        el('td', num, importeAeat(r.cuota_total)), el('td', num, importeAeat(r.importe_total)),
        el('td', {}, el('code', { title: r.huella }, `${r.huella.slice(0, 16)}…`)), el('td', {}, r.fecha_hora_huso), el('td', {}, r.estado_envio))),
      { caption: `${registros.length} ${registros.length === 1 ? 'registro' : 'registros'}` })
      : vacio('escudo', 'Aún no hay registros', 'Se crea un registro cada vez que emites una factura.'));
    contenedor.append(
      el('p', {}, 'Cada factura emitida deja un registro que no se puede modificar: su huella (SHA-256) incluye la del registro anterior. «Verificar cadena» comprueba que ninguno ha sido alterado.'),
      resultado, zona);
    await cargarEn(zona, () => window.api.verifactu.listar(), pintar, 'Cargando registros…');
  },
};
