import { el, campoArea, campoSegmentos, campoOpciones, aviso, boton, intentar, notificar, rellenar } from '../ui.js';

// Igual que DISENO_DEFECTO de src/config.js (el renderer no puede importarlo).
const ORIGINAL = { plantilla: 'clasica', color: '#0b4fd6', fuente: 'sans', logo: 'mediano', pie: '' };
const PLANTILLAS = [
  ['clasica', 'Clásica', 'Filetes finos y total en caja'],
  ['moderna', 'Moderna', 'Banda de color y tabla rellena'],
  ['minimalista', 'Minimalista', 'Mucho aire, sin bordes'],
  ['elegante', 'Elegante', 'Cabecera centrada y letra con serifa'],
];
const COLORES = [['#0b4fd6', 'Azul'], ['#1b7f4b', 'Verde'], ['#9b1c3a', 'Granate'], ['#d9580d', 'Naranja'], ['#6d3fc0', 'Morado'], ['#0e8a8a', 'Turquesa'], ['#475569', 'Gris pizarra'], ['#111111', 'Negro']];
const FUENTES = [['sans', 'Sans'], ['serif', 'Serif'], ['redondeada', 'Redondeada']];
const LOGOS = [['pequeno', 'Pequeño'], ['mediano', 'Mediano'], ['grande', 'Grande']];

// Sección «Diseño de los documentos» de Configuración: controles a la izquierda, vista previa en vivo a la derecha.
export function seccionDiseno({ emisor, ajustes }) {
  let estado = { ...ORIGINAL, ...ajustes.diseno_pdf };
  let tieneLogo = !!emisor?.logo;
  let pedida = 0; // las respuestas de peticiones anteriores se descartan
  let temporizador;
  const mensajes = el('div');

  // Controles. Cada uno vuelca su valor en `estado` y pide una vista previa nueva.
  const plantilla = campoOpciones('Plantilla', 'plantilla', PLANTILLAS, estado.plantilla);
  plantilla.querySelectorAll('label').forEach((l) => l.querySelector('input').after(el('span', { className: 'miniatura', 'data-plantilla': l.querySelector('input').value, 'aria-hidden': 'true' })));
  plantilla.querySelector('.opciones').classList.add('plantillas');
  const fuente = campoSegmentos('Tipografía', 'fuente', FUENTES, estado.fuente);
  const logo = campoSegmentos('Tamaño del logo', 'logo', LOGOS, estado.logo);
  const notaLogo = el('p', { className: 'ayuda' }, 'Añade tu logo en Emisor para poder cambiar su tamaño.');
  const pie = campoArea('Texto del pie (opcional)', 'pie', { rows: 3, maxLength: 300, value: estado.pie },
    'Por ejemplo «Gracias por su confianza» o los datos del Registro Mercantil. Máximo 300 caracteres y 4 líneas.');

  const colores = el('div', { className: 'colores', role: 'radiogroup', 'aria-labelledby': 'diseno-colores' },
    COLORES.map(([hex, nombre]) => {
      const radio = el('input', { type: 'radio', name: 'color', value: hex });
      const muestra = el('span', { className: 'muestra' });
      muestra.style.setProperty('--muestra', hex);
      return el('label', { title: nombre }, radio, muestra, el('span', { className: 'visualmente-oculto' }, nombre));
    }));
  const libre = el('input', { type: 'color', id: 'diseno-color-libre', 'aria-describedby': 'diseno-color-libre-ayuda' });
  const campoColor = el('div', { className: 'campo' }, el('span', { className: 'etiqueta-campo', id: 'diseno-colores' }, 'Color'), colores,
    el('div', { className: 'color-libre' }, libre, el('label', { htmlFor: 'diseno-color-libre' }, 'Otro color'),
      el('span', { className: 'ayuda', id: 'diseno-color-libre-ayuda' }, 'Si es muy claro, el texto se oscurece solo para que se lea.')));

  const papel = el('div', { className: 'diseno-papel' });
  const marcar = (grupo, valor) => grupo.querySelectorAll('input').forEach((i) => { i.checked = i.value === valor; });
  const pintarControles = () => {
    marcar(plantilla, estado.plantilla);
    marcar(fuente, estado.fuente);
    marcar(logo, estado.logo);
    marcar(colores, estado.color.toLowerCase());
    libre.value = estado.color.toLowerCase();
    pie.querySelector('textarea').value = estado.pie;
    logo.querySelectorAll('input').forEach((i) => { i.disabled = !tieneLogo; });
    notaLogo.hidden = tieneLogo;
    seccionDiseno.style.setProperty('--acento-mini', estado.color);
  };

  const formulario = el('form', { 'aria-label': 'Diseño de los documentos', className: 'diseno-controles' }, plantilla, campoColor, fuente, logo, notaLogo, pie);
  formulario.addEventListener('submit', (ev) => ev.preventDefault());
  formulario.addEventListener('input', (ev) => {
    const c = ev.target;
    if (c.name === 'pie') estado.pie = c.value;
    else if (c === libre) estado.color = c.value;
    else if (c.name) estado[c.name] = c.value;
    pintarControles();
    programar();
  });

  // Vista previa: espera 300 ms sin cambios; mientras llega la nueva, la anterior se queda atenuada.
  const pintarPapel = (...hijos) => rellenar(papel, hijos);
  async function actualizar() {
    const mia = ++pedida;
    if ((estado.pie.match(/\n/g) ?? []).length > 3) {
      pintarPapel(aviso('atencion', 'El texto del pie admite como máximo 4 líneas.'));
      return;
    }
    const anterior = papel.querySelector('img');
    if (anterior) papel.dataset.estado = 'cargando';
    else pintarPapel(el('div', { className: 'cargando', role: 'status' }, 'Cargando la vista previa…'));
    try {
      const url = await window.api.config.vistaPrevia({ ...estado });
      if (mia !== pedida) return;
      delete papel.dataset.estado;
      pintarPapel(el('img', { src: url, alt: 'Vista previa del diseño' }));
    } catch (e) {
      if (mia !== pedida) return;
      delete papel.dataset.estado;
      const zona = el('div');
      pintarPapel(aviso('error', `No se ha podido generar la vista previa. ${e.message}`,
        boton('Ver ejemplo en PDF', { onclick: () => intentar(zona, () => window.api.config.verEjemploPdf({ ...estado })) }, 'ver')), zona);
    }
  }
  const programar = () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(actualizar, 300);
  };

  const guardar = async (diseno, texto) => {
    if (await intentar(mensajes, async () => { estado = { ...(await window.api.config.guardarAjustes({ diseno_pdf: diseno })).diseno_pdf }; })) notificar(texto);
    pintarControles();
  };
  const acciones = el('div', { className: 'barra-acciones' },
    el('button', { type: 'button', 'data-variante': 'principal', onclick: () => guardar({ ...estado }, 'Diseño guardado.') }, 'Guardar diseño'),
    boton('Restaurar el diseño original', { onclick: async () => {
      estado = { ...ORIGINAL };
      pintarControles();
      await guardar({ ...ORIGINAL }, 'Diseño original restaurado.');
      programar();
    } }));

  const seccionDiseno = el('section', { id: 'diseno', 'aria-labelledby': 't-diseno', className: 'diseno' },
    el('h2', { id: 't-diseno' }, 'Diseño de los documentos'),
    el('p', {}, 'Así se verán tus facturas, presupuestos, proformas y albaranes. El cambio vale para todos los PDF, también los ya emitidos.'),
    el('div', { className: 'diseno-rejilla' },
      el('div', { className: 'diseno-columna' }, formulario, acciones, mensajes),
      el('div', { className: 'diseno-vista' }, papel)));
  pintarControles();
  actualizar();
  // Si el logo cambia en la sección Emisor, se activa o desactiva el tamaño y se repinta.
  seccionDiseno.alCambiarEmisor = (nuevo) => { tieneLogo = !!nuevo?.logo; pintarControles(); actualizar(); };
  return seccionDiseno;
}
