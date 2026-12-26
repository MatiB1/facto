import { el, campoArea, campoSegmentos, campoOpciones, aviso, boton, intentar, notificar, rellenar } from '../ui.js';

// Igual que DISENO_DEFECTO de src/config.js (el renderer no puede importarlo).
const ORIGINAL = { plantilla: 'moderna', color: '#0b4fd6', fuente: 'sans', logo: 'mediano', pie: '', aviso: '' };
const PLANTILLAS = [
  ['moderna', 'Moderna'], ['clasica', 'Clásica'], ['minimalista', 'Minimalista'], ['elegante', 'Elegante'], ['talonario', 'Talonario'],
];
const COLORES = [['#0b4fd6', 'Azul'], ['#1b7f4b', 'Verde'], ['#9b1c3a', 'Granate'], ['#d9580d', 'Naranja'], ['#6d3fc0', 'Morado'], ['#0e8a8a', 'Turquesa'], ['#475569', 'Gris pizarra'], ['#111111', 'Negro']];
const FUENTES = [['sans', 'Sans'], ['serif', 'Serif'], ['redondeada', 'Redondeada']];
const LOGOS = [['pequeno', 'Pequeño'], ['mediano', 'Mediano'], ['grande', 'Grande']];
const UNIDADES = ['Litros', 'Cantidad'];

// Rejilla del albarán como texto: «# Título | Litros» abre una familia y cada línea siguiente es un producto.
const columnaATexto = (familias) => familias.map((f) => [`# ${f.titulo} | ${f.unidad}`, ...f.productos].join('\n')).join('\n');
function textoAColumna(texto, n) {
  const familias = [];
  texto.split('\n').forEach((linea, i) => {
    const t = linea.trim();
    const donde = `Columna ${n}, línea ${i + 1}`;
    if (!t) return;
    if (!t.startsWith('#')) {
      if (!familias.length) throw new Error(`${donde}: «${t}» es un producto, pero antes hace falta una línea de familia, por ejemplo «# Mi familia | Cantidad».`);
      familias.at(-1).productos.push(t);
      return;
    }
    const corte = t.lastIndexOf('|');
    const titulo = (corte < 0 ? t.slice(1) : t.slice(1, corte)).trim();
    const unidad = corte < 0 ? '' : t.slice(corte + 1).trim();
    const valida = UNIDADES.find((u) => u.toLowerCase() === unidad.toLowerCase());
    if (!titulo) throw new Error(`${donde}: la familia no tiene título.`);
    if (!valida) throw new Error(`${donde}: la unidad de «${titulo}» tiene que ser Litros o Cantidad, por ejemplo «# ${titulo} | Cantidad».`);
    familias.push({ titulo, unidad: valida, productos: [] });
  });
  return familias;
}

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
  const pie = campoArea('Texto del pie', 'pie', { rows: 2, maxLength: 300, value: estado.pie },
    'Por ejemplo, los datos del Registro Mercantil. Hasta 4 líneas.');
  const campoAviso = campoArea('Recuadro «ATENCIÓN»', 'aviso', { rows: 3, maxLength: 500, value: estado.aviso },
    'Sale en la cabecera. Vacío, no aparece. Hasta 9 líneas.');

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
    campoAviso.querySelector('textarea').value = estado.aviso;
    campoAviso.hidden = !['talonario', 'clasica'].includes(estado.plantilla);
    logo.querySelectorAll('input').forEach((i) => { i.disabled = !tieneLogo; });
    notaLogo.hidden = tieneLogo;
    seccionDiseno.style.setProperty('--acento-mini', estado.color);
  };

  // Sin name: no forma parte del diseño, solo elige qué ejemplo se pinta.
  const verComo = el('select', { id: 'diseno-ver-como' }, el('option', { value: 'factura' }, 'Factura'), el('option', { value: 'albaran' }, 'Albarán'));
  verComo.addEventListener('change', () => programar());
  const campoVerComo = el('div', { className: 'campo' }, el('label', { htmlFor: 'diseno-ver-como' }, 'Vista previa como'), verComo);
  const formulario = el('form', { 'aria-label': 'Diseño de los documentos', className: 'diseno-controles' }, plantilla, campoColor, fuente, logo, notaLogo, pie, campoAviso);
  formulario.addEventListener('submit', (ev) => ev.preventDefault());
  formulario.addEventListener('input', (ev) => {
    const c = ev.target;
    if (c.name === 'pie' || c.name === 'aviso') estado[c.name] = c.value;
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
    if ((estado.aviso.match(/\n/g) ?? []).length > 8) {
      pintarPapel(aviso('atencion', 'El aviso admite como máximo 9 líneas.'));
      return;
    }
    const anterior = papel.querySelector('img');
    if (anterior) papel.dataset.estado = 'cargando';
    else pintarPapel(el('div', { className: 'cargando', role: 'status' }, 'Cargando la vista previa…'));
    try {
      const url = await window.api.config.vistaPrevia({ ...estado }, verComo.value);
      if (mia !== pedida) return;
      delete papel.dataset.estado;
      pintarPapel(el('img', { src: url, alt: 'Vista previa del diseño' }));
    } catch (e) {
      if (mia !== pedida) return;
      delete papel.dataset.estado;
      const zona = el('div');
      pintarPapel(aviso('error', `No se ha podido generar la vista previa. ${e.message}`,
        boton('Ver ejemplo en PDF', { onclick: () => intentar(zona, () => window.api.config.verEjemploPdf({ ...estado }, verComo.value)) }, 'ver')), zona);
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
    // Solo cambia los controles y la vista previa: hasta «Guardar diseño» no se pierde nada.
    boton('Restaurar el original', { 'data-variante': 'sutil', onclick: () => { estado = { ...ORIGINAL }; pintarControles(); programar(); } }));

  const seccionDiseno = el('section', { id: 'diseno', 'aria-labelledby': 't-diseno', className: 'diseno' },
    el('h2', { id: 't-diseno', className: 'visualmente-oculto' }, 'Diseño'),
    el('p', {}, 'Vale para todos los PDF, también los ya emitidos.'),
    el('div', { className: 'diseno-rejilla' },
      el('div', { className: 'diseno-columna' }, formulario, acciones, mensajes),
      el('div', { className: 'diseno-vista' }, campoVerComo, papel)));
  pintarControles();
  actualizar();
  // Si el logo cambia en la sección Emisor, se activa o desactiva el tamaño y se repinta.
  seccionDiseno.alCambiarEmisor = (nuevo) => { tieneLogo = !!nuevo?.logo; pintarControles(); actualizar(); };
  return seccionDiseno;
}

// Rejilla de productos del albarán (opcional): dos columnas de texto. Se valida en el backend; aquí solo se traduce el texto a la estructura.
export function seccionAlbaran({ ajustes }) {
  const mensajes = el('div');
  const columnas = [1, 2].map((n) => campoArea(`Columna ${n}`, `columna${n}`, { rows: 8, spellcheck: false, placeholder: '# Bebidas | Litros\nAgua\nZumo' }));
  const pintar = (plantilla) => columnas.forEach((c, i) => { c.querySelector('textarea').value = columnaATexto(plantilla.columnas[i]); });
  const form = el('form', { 'aria-label': 'Rejilla de productos del albarán', className: 'rejilla-albaran' },
    el('p', {}, 'Opcional. Si siempre sirves los mismos productos, los albaranes con la plantilla Talonario pueden salir con todos impresos en una rejilla, y podrás importar albaranes escaneados. Vacía, el albarán lleva la tabla normal.'),
    el('p', { className: 'ayuda' }, 'Cada familia empieza con ', el('code', {}, '# Nombre | Litros'), ' o ', el('code', {}, '# Nombre | Cantidad'), ' y debajo va un producto por línea.'),
    el('div', { className: 'rejilla-campos' }, columnas),
    el('div', { className: 'barra-acciones' }, el('button', { type: 'submit', 'data-variante': 'principal' }, 'Guardar rejilla')), mensajes);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let guardada;
    if (await intentar(mensajes, async () => {
      const nueva = { columnas: columnas.map((c, i) => textoAColumna(c.querySelector('textarea').value, i + 1)) };
      guardada = (await window.api.config.guardarAjustes({ plantilla_albaran: nueva })).plantilla_albaran;
    })) { pintar(guardada); notificar('Rejilla del albarán guardada.'); }
  });
  pintar(ajustes.plantilla_albaran);
  return form;
}
