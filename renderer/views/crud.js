import { el, cargarEn, campo, campoSelect, campoSegmentos, campoArea, casilla, ancho, aviso, confirmar, campoBuscador, filtros, tabla, num, boton, vacio, accionesCabecera, intentar, icono, rellenar, rutaListado, guardarFiltros, vigilarCambios } from '../ui.js';
import { aTextoEditable, aCentimos } from '../format.js';

// Vista de listado + alta/edición para una entidad simple.
// def: { ruta, api, nombreEntidad, plural, columnas: [[cabecera, fila => texto, num?]],
//        campos: [{ nombre, etiqueta, tipo, opciones, requerido, min, max, ayuda }], vacio: valores iniciales,
//        extras?: (recargar) => nodo, alCambiar?: (form, control) => void (en cada «input» del formulario),
//        ficha: { grupos: [titulo...] (cada campo lleva `grupo`; los de `desplegables` van en un <details>, abierto si tiene datos), desplegables?: [titulo],
//                 titulo(actual), acciones?(id), lateral?(id) => Promise<nodo>, errores?: [[regex, campo]] } }
export function vistaCrud(def) {
  return {
    async render(contenedor, [id], query) {
      if (id === undefined) await listado(contenedor, def, query);
      else await formulario(contenedor, def, id === 'nuevo' ? null : Number(id));
    },
  };
}

async function listado(contenedor, def, query) {
  const zona = el('div');
  const nuevo = boton(`Nuevo ${def.nombreEntidad}`, { href: `#/${def.ruta}/nuevo`, 'data-variante': 'principal' }, 'mas');
  accionesCabecera(contenedor).append(nuevo);
  const form = filtros([campoBuscador(`Buscar ${def.nombreEntidad}`, 'texto', '', { value: query?.get('texto') ?? '' })], () => { guardarFiltros(def.ruta, form); return recargar(); });
  const recargar = () => {
    const texto = form.elements.texto.value;
    return cargarEn(zona, () => window.api[def.api].listar({ texto }), (filas) => pintar(filas, texto), `Cargando ${def.plural}…`);
  };
  const pintar = (filas, texto) => {
    rellenar(zona, filas.length
      ? tabla(def.columnas.map(([c, , n]) => (n ? [c, num] : c)), filas.map((f) => el('tr', {},
        def.columnas.map(([, v, n], i) => el('td', n ? num : i === 0 ? { className: 'recortable', title: [v(f)].flat()[0] } : {}, i === 0 ? el('a', { href: `#/${def.ruta}/${f.id}` }, v(f)) : v(f))))),
      { caption: `${filas.length} ${filas.length === 1 ? def.nombreEntidad : def.plural}` })
      : texto
        ? vacio('buscar', 'No hay resultados', `No encontramos nada con «${texto}».`, boton('Quitar filtros', { onclick: () => { form.vaciar(); guardarFiltros(def.ruta, form); recargar(); } }))
        : vacio(def.icono, `Todavía no hay ${def.plural}`, null, nuevo.cloneNode(true)));
  };
  if (def.extras) contenedor.append(def.extras(() => recargar()));
  contenedor.append(form, zona);
  await recargar();
}

function controlCampo(c, valor) {
  const nodo = tipoCampo(c, valor);
  return c.ancho ? ancho(nodo, c.ancho) : nodo;
}

function tipoCampo(c, valor) {
  if (c.tipo === 'segmentos') return campoSegmentos(c.etiqueta, c.nombre, c.opciones, valor ?? c.opciones[0][0]);
  if (c.tipo === 'select') return campoSelect(c.etiqueta, c.nombre, c.opciones, valor ?? '', c.ayuda);
  if (c.tipo === 'checkbox') return casilla(c.etiqueta, c.nombre, { checked: !!valor });
  if (c.tipo === 'textarea') return campoArea(c.etiqueta, c.nombre, { value: valor ?? '' });
  const props = { required: !!c.requerido, value: valor ?? '' };
  if (c.tipo === 'euros') { props.value = valor == null ? '' : aTextoEditable(valor); props.inputMode = 'decimal'; props['data-num'] = ''; }
  if (c.tipo === 'number') Object.assign(props, { type: 'number', min: c.min, max: c.max, step: c.step ?? 1 });
  return campo(c.etiqueta, c.nombre, props, c.ayuda);
}

async function formulario(contenedor, def, id) {
  const actual = id === null ? { ...def.vacio } : await window.api[def.api].obtener(id); // «#/clientes/abc» llega como NaN: no existe
  const ficha = def.ficha;
  const mensajes = el('div');
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: rutaListado(def.ruta) }, icono('atras'), def.titulo)),
    el('h1', {}, !actual ? 'No encontrado' : id ? ficha.titulo(actual) : `Nuevo ${def.nombreEntidad}`));
  if (!actual) { contenedor.append(el('p', {}, `Este ${def.nombreEntidad} no existe o se ha eliminado.`)); return; }
  if (id && ficha.acciones) accionesCabecera(contenedor).append(ficha.acciones(id));
  const rejilla = (campos) => el('div', { className: 'rejilla-campos' }, campos.map((c) => controlCampo(c, actual[c.nombre])));
  const relleno = (c) => (c.tipo === 'checkbox' ? !!actual[c.nombre] : (actual[c.nombre] ?? '') !== '');
  const cuerpo = ficha.grupos.map((g) => {
    const campos = def.campos.filter((c) => c.grupo === g);
    return ficha.desplegables?.includes(g)
      ? el('details', { open: campos.some(relleno) }, el('summary', {}, g), el('div', {}, rejilla(campos)))
      : el('fieldset', {}, el('legend', {}, g), rejilla(campos));
  });
  const form = el('form', { className: `${def.api}-form`, 'aria-label': def.nombreEntidad },
    cuerpo,
    el('div', { className: 'barra-acciones' },
      el('button', { type: 'submit', 'data-variante': 'principal' }, id ? 'Guardar cambios' : 'Guardar'),
      boton('Cancelar', { href: rutaListado(def.ruta), 'data-variante': 'sutil' }),
      id && [el('span', { className: 'separador' }), el('button', {
        type: 'button',
        'data-variante': 'peligro',
        onclick: async () => {
          const ok = await confirmar({ titulo: `¿Eliminar este ${def.nombreEntidad}?`, texto: 'No se puede deshacer.', aceptar: 'Eliminar', variante: 'peligro-principal' });
          if (ok && await intentar(mensajes, () => window.api[def.api].borrar(id))) salir();
        },
      }, icono('papelera'), 'Eliminar')]),
    mensajes);
  const foto = () => JSON.stringify([...new FormData(form)]);
  const inicial = foto();
  vigilarCambios(() => foto() !== inicial);
  const salir = () => { vigilarCambios(null); location.hash = rutaListado(def.ruta); };
  if (def.alCambiar) form.addEventListener('input', (ev) => def.alCambiar(form, ev.target));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = { id: id ?? undefined };
    for (const c of def.campos) {
      const control = form.elements[c.nombre];
      if (c.tipo === 'checkbox') datos[c.nombre] = control.checked;
      else if (c.tipo === 'euros') datos[c.nombre] = control.value.trim() === '' ? null : aCentimos(control.value);
      else if (c.tipo === 'number') datos[c.nombre] = control.value === '' ? null : Number(control.value);
      else datos[c.nombre] = control.value;
    }
    for (const p of form.querySelectorAll('.error-campo')) p.remove();
    for (const c of form.querySelectorAll('[aria-invalid]')) c.removeAttribute('aria-invalid');
    try {
      mensajes.replaceChildren();
      await window.api[def.api].guardar(datos);
    } catch (e) {
      // Un error de un campo concreto (p. ej. el NIF) va bajo ese campo; el resto, como aviso.
      const campoError = ficha.errores?.find(([re]) => re.test(e.message))?.[1];
      const control = campoError && form.elements[campoError];
      if (control) {
        control.setAttribute('aria-invalid', 'true');
        control.setAttribute('aria-describedby', `${control.id}-error`);
        control.closest('.campo').append(el('p', { className: 'error-campo', id: `${control.id}-error` }, icono('alerta'), e.message));
        control.focus();
      } else {
        mensajes.append(aviso('error', e.message));
      }
      return;
    }
    salir();
  });
  if (!ficha.lateral || !id) { contenedor.append(form); return; }
  contenedor.append(el('div', { className: 'ficha-cliente' }, form, await ficha.lateral(id)));
}
