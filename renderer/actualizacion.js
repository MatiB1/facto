import { el, aviso, boton } from './ui.js';

// Aviso de actualización (esquina inferior). El proceso principal manda el estado: { fase: 'descargando' | 'lista' | 'instalando', version, porcentaje } o null.
export function montarActualizacion() {
  const barra = el('progress', { max: 100, 'aria-label': 'Progreso de la descarga' });
  const porcentaje = el('span', { 'aria-hidden': 'true' }); // fuera de la voz: si no, el lector anunciaría cada 1 %
  const acciones = el('div', { className: 'barra-acciones' });
  const caja = aviso('info', '', barra, acciones);
  caja.classList.add('actualizacion');
  caja.hidden = true;
  const texto = caja.querySelector('p');
  let fase = null;

  // El texto y los botones se rehacen solo al cambiar de fase; en la descarga solo se mueve la barra.
  const cambiarFase = ({ fase: nueva, version }) => {
    barra.hidden = nueva !== 'descargando';
    if (nueva === 'descargando') {
      texto.replaceChildren(`Descargando la versión ${version}… `, porcentaje);
      acciones.replaceChildren();
    } else if (nueva === 'lista') {
      texto.replaceChildren(`Versión ${version} lista`);
      acciones.replaceChildren(
        boton('Reiniciar y actualizar', { 'data-variante': 'principal', onclick: () => window.api.actualizacion.instalar().catch((e) => console.error(e)) }),
        boton('Más tarde', { 'data-variante': 'sutil', onclick: () => { caja.hidden = true; } }));
    } else {
      texto.replaceChildren('Instalando… Facto se abrirá solo en unos segundos');
      acciones.replaceChildren();
    }
  };

  window.api.actualizacion.alCambiar((estado) => {
    caja.hidden = !estado;
    if (!estado) { fase = null; return; }
    if (estado.fase !== fase) { fase = estado.fase; cambiarFase(estado); }
    if (fase === 'descargando') {
      barra.value = estado.porcentaje;
      porcentaje.textContent = `${estado.porcentaje} %`;
    }
  });
  document.body.append(caja);
}
