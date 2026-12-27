import { aEuros } from '../format.js';
import { el, num, rellenar, boton, icono, aviso, tabla, campoSelect, ancho, intentar } from '../ui.js';

const CAMPOS = [
  ['descripcion', 'Descripción del producto'], ['precio', 'Precio sin IVA', 'Si la eliges, el precio se toma tal cual'],
  ['coste', 'Coste (neto)', 'Sin columna de precio: coste más beneficio'], ['margen', 'Beneficio (%)'],
  ['codigo', 'Código'], ['proveedor', 'Proveedor'], ['familia', 'Familia'], ['envase', 'Envase o cantidad'],
];
const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const valor = (v) => (typeof v === 'number' ? v.toLocaleString('es-ES', { maximumFractionDigits: 4 }) : String(v ?? ''));
const corto = (t) => (t.length > 40 ? `${t.slice(0, 40)}…` : t);

// Importar una lista de precios: archivo → columnas (solo si Facto duda o el usuario quiere cambiarlas) → vista previa → resultado.
// Sin cliente actualiza el catálogo; con él, son los precios propios de ese cliente.
export async function importarLista(contenedor, cliente = null) {
  const volver = cliente ? `#/clientes/${cliente.id}` : '#/productos';
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: volver }, icono('atras'), cliente ? cliente.nombre : 'Productos')),
    el('h1', {}, cliente ? `Importar la lista de precios de ${cliente.nombre}` : 'Importar lista de precios'));
  const zona = el('div');
  contenedor.append(zona);
  let lista; // lo leído del archivo: { archivo, hoja, hojas: [{ nombre, filas, cabecera, columnas, segura }] }
  let mapeo; // { hoja, cabecera, columnas }

  const inicio = (error) => rellenar(zona,
    el('section', { 'aria-labelledby': 't-p1' }, el('h2', { id: 't-p1' }, 'Cómo funciona'),
      el('ul', {},
        el('li', {}, 'Vale cualquier hoja con una fila por producto: Facto averigua qué es cada columna y, si duda, te lo pregunta.'),
        cliente
          ? [el('li', {}, `Al elegir un producto en un documento para ${cliente.nombre}, saldrá el precio de esta lista. En los productos que no estén, el general.`),
            el('li', {}, 'La lista nueva sustituye a la anterior de este cliente. Los precios generales no cambian.'),
            el('li', {}, 'Los productos que se creen desde esta lista son solo para este cliente: los demás no los ven.')]
          : [el('li', {}, 'El precio sin IVA sale de la columna de precio o, si no hay, del coste (neto) más el beneficio.'),
            el('li', {}, 'Los productos que ya existen se actualizan. Los que no están en la lista no se tocan.'),
            el('li', {}, 'Si cambiaste a mano el IVA de un producto, se respeta.')],
        el('li', {}, 'Las filas sin precio se toman como títulos de familia de los productos que van debajo.'),
        el('li', {}, 'Las facturas y albaranes ya hechos no cambian.')),
      el('p', { className: 'ayuda' }, 'Excel (.xlsx) o LibreOffice (.ods). Antes de importar verás un resumen.'),
      el('p', {}, boton('Elegir archivo', { 'data-variante': 'principal', onclick: elegir }, 'subir'))),
    error);
  const cargando = (texto) => rellenar(zona, el('div', { className: 'cargando', role: 'status', 'aria-live': 'polite' }, el('p', {}, texto), el('progress', {})));
  const fallo = (titulo, e) => inicio(el('div', { className: 'error', role: 'alert' }, el('h2', {}, icono('alerta'), titulo), el('p', {}, e.message),
    el('div', { className: 'barra-acciones' }, boton('Elegir otro archivo', { 'data-variante': 'principal', onclick: elegir }))));

  async function elegir() {
    cargando('Leyendo la lista…');
    try {
      lista = await window.api.productos.importar(cliente?.id);
    } catch (e) { fallo('No se puede leer el archivo', e); return; }
    if (!lista) { inicio(); return; } // cerró el diálogo del sistema sin elegir
    const h = lista.hojas[lista.hoja];
    mapeo = { hoja: lista.hoja, cabecera: h?.cabecera ?? 0, columnas: { ...h?.columnas } };
    if (h?.segura) await analizar();
    else columnas();
  }

  // --- Qué es cada columna ---
  const tituloColumna = (i) => {
    const { filas } = lista.hojas[mapeo.hoja];
    const titulo = valor(mapeo.cabecera ? filas[mapeo.cabecera - 1]?.[i] : '').replace(/\s+/g, ' ').trim();
    const ejemplo = valor(filas.slice(mapeo.cabecera).find((f) => (f[i] ?? '') !== '')?.[i]);
    return `${letra(i)} · ${corto(titulo || (ejemplo ? `ej.: ${ejemplo}` : 'vacía'))}`;
  };
  function columnas(error) {
    const mensajes = el('div', {}, error && aviso('error', error.message));
    const cuerpo = el('section', { 'aria-labelledby': 't-col' });
    const pintar = () => {
      const hoja = lista.hojas[mapeo.hoja];
      const alElegir = (nodo, fn) => { nodo.querySelector('select').addEventListener('change', (ev) => {
        const { name } = ev.target;
        fn(ev.target.value);
        pintar();
        cuerpo.querySelector(`[name="${name}"]`)?.focus();
      }); return nodo; };
      const elegirHoja = lista.hojas.length > 1 && alElegir(
        campoSelect('Hoja del archivo', 'hoja', [...(hoja ? [] : [['', 'Elige la hoja…']]), ...lista.hojas.map((h, i) => [i, h.nombre])], mapeo.hoja ?? ''),
        (v) => { const h = lista.hojas[v]; mapeo = { hoja: Number(v), cabecera: h.cabecera, columnas: { ...h.columnas } }; });
      if (!hoja) { rellenar(cuerpo, el('div', { className: 'rejilla-campos' }, elegirHoja)); return; }
      const totalColumnas = Math.max(0, ...hoja.filas.map((f) => f.length));
      const opciones = [['', 'No está en la lista'], ...Array.from({ length: totalColumnas }, (_, i) => [i, tituloColumna(i)])];
      const usados = CAMPOS.filter(([c]) => c in mapeo.columnas);
      const muestra = hoja.filas.slice(mapeo.cabecera).filter((f) => usados.some(([c]) => (f[mapeo.columnas[c]] ?? '') !== '')).slice(0, 8);
      rellenar(cuerpo,
        el('div', { className: 'rejilla-campos' }, elegirHoja,
          ancho(alElegir(campoSelect('Los productos empiezan', 'cabecera', [[0, 'Desde la primera fila'], ...hoja.filas.map((f, i) => [i + 1, `Después de la fila ${i + 1}: ${corto(f.map(valor).filter(Boolean).join(' · ')) || 'vacía'}`])], mapeo.cabecera),
            (v) => { mapeo.cabecera = Number(v); }), 'completo')),
        el('div', { className: 'rejilla-campos' }, CAMPOS.map(([c, etiqueta, ayuda]) => alElegir(campoSelect(etiqueta, c, opciones, mapeo.columnas[c] ?? '', ayuda),
          (v) => { if (v === '') delete mapeo.columnas[c]; else mapeo.columnas[c] = Number(v); }))),
        el('h3', {}, 'Así se leen las primeras filas'),
        usados.length && muestra.length
          ? tabla(usados.map(([, etiqueta]) => etiqueta), muestra.map((f) => el('tr', {}, usados.map(([c]) => el('td', {}, valor(f[mapeo.columnas[c]]))))), { libre: true })
          : el('p', {}, 'Elige arriba qué es cada columna.'));
    };
    pintar();
    rellenar(zona, el('section', { 'aria-labelledby': 't-col' }, el('h2', { id: 't-col' }, `Qué es cada columna de ${lista.archivo}`),
      el('p', {}, 'Revisa lo que Facto ha entendido y completa lo que falte. Hacen falta la descripción y el precio (o el coste).'),
      cuerpo, mensajes,
      el('div', { className: 'barra-acciones' }, boton('Continuar', { 'data-variante': 'principal', onclick: analizar }),
        boton('Elegir otro archivo', { onclick: elegir }), boton('Cancelar', { href: volver, 'data-variante': 'sutil' }))));
  }

  // --- Vista previa y resultado ---
  const tarjeta = (titulo, cifra, tipo) => el('div', { className: 'tarjeta-resumen', 'data-tipo': tipo }, el('p', {}, titulo), el('p', { className: 'cifra' }, String(cifra)));
  const plegada = (titulo, items, texto) => items.length > 0 && el('details', {}, el('summary', {}, `${titulo} (${items.length})`), el('div', {}, el('ul', {}, items.map((x) => el('li', {}, texto(x))))));
  const resumen = (r, hecho) => [
    el('div', { className: 'resumen' }, cliente
      ? [tarjeta('Precios de este cliente', r.leidos, 'exito'), tarjeta(hecho ? 'Productos creados' : 'No están en Productos', r.crear, 'atencion')]
      : [tarjeta(hecho ? 'Creados' : 'Nuevos', r.crear, 'exito'), tarjeta(hecho ? 'Actualizados' : 'A actualizar', r.actualizar, 'atencion'), tarjeta('Sin cambios', r.sinCambios, 'neutro')],
    tarjeta('Filas rechazadas', r.rechazadas.length, 'error')),
    plegada('Cambios de precio', r.cambiosPrecio, (c) => `${c.descripcion}: ${aEuros(c.antes)} € → ${aEuros(c.despues)} €`),
    cliente && plegada('Ya no están en la lista (vuelven al precio general; los que eran solo de este cliente dejan de salir)', r.quitados, (d) => d),
    plegada('Filas rechazadas', r.rechazadas, (d) => `Fila ${d.fila}: ${d.descripcion || '—'} — ${d.motivo}`),
    plegada('Filas repetidas en el archivo', r.duplicados, (d) => `Fila ${d.fila}: ${d.descripcion}`),
    plegada('Filas sin precio, tomadas como títulos de familia', r.familias, (f) => f),
    r.sinPareja.length > 0 && aviso('atencion', 'Estos productos tienen precio 0 y no están en la lista; puedes eliminarlos desde Productos.',
      el('ul', {}, r.sinPareja.map((p) => el('li', {}, el('a', { href: `#/productos/${p.id}` }, p.descripcion))))),
  ];

  async function analizar() {
    cargando('Analizando la lista…');
    let r;
    try {
      r = await window.api.productos.analizarImportacion(mapeo);
    } catch (e) { columnas(e); return; }
    const mensajes = el('div');
    const nuevos = cliente && r.nuevos.length > 0 && r.libres.length > 0 ? enlazar(r) : null;
    const importar = async () => {
      let enlaces;
      if (await intentar(mensajes, async () => { enlaces = nuevos?.leer(); })) await confirmar(enlaces);
    };
    const leidas = CAMPOS.filter(([c]) => c in mapeo.columnas).map(([c, etiqueta]) => `${etiqueta}: ${tituloColumna(mapeo.columnas[c])}`);
    rellenar(zona, el('section', { 'aria-labelledby': 't-res' }, el('h2', { id: 't-res' }, `Vista previa de ${r.archivo}`),
      el('p', {}, 'Todavía no se ha cambiado nada. Revisa el resumen y pulsa «Importar».'),
      el('details', { open: true }, el('summary', {}, 'Columnas reconocidas'), el('div', {},
        el('ul', {}, lista.hojas.length > 1 && el('li', {}, `Hoja: ${lista.hojas[mapeo.hoja].nombre}`), leidas.map((t) => el('li', {}, t))),
        el('p', {}, boton('Cambiar columnas', { 'data-tamano': 'pequeno', onclick: () => columnas() })))),
      r.leidos === 0 && aviso('atencion', 'No se ha encontrado ningún producto con esas columnas. Pulsa «Cambiar columnas».'),
      resumen(r, false),
      nuevos?.nodo,
      cliente && r.precios.length > 0 && [el('h3', {}, 'Precios'), tabla(['En la lista', 'En Productos', ['General', num], ['Este cliente', num]], r.precios.map((p) => () => el('tr', {},
        el('td', { 'data-texto-largo': '' }, p.descripcion), el('td', { 'data-texto-largo': '' }, p.producto), el('td', num, p.general == null ? '—' : `${aEuros(p.general)} €`), el('td', num, `${aEuros(p.precio)} €`))))],
      mensajes,
      el('div', { className: 'barra-acciones' }, r.leidos > 0 && boton('Importar', { 'data-variante': 'principal', onclick: importar }),
        boton('Elegir otro archivo', { onclick: elegir }), boton('Cancelar', { href: volver, 'data-variante': 'sutil' }))));
  }

  // Productos de la lista del cliente que no están en el catálogo: se crean, o el usuario dice a cuál equivalen (Facto sugiere si lo ve claro).
  function enlazar(r) {
    const etiqueta = (p) => [p.descripcion, p.codigo, p.proveedor].filter(Boolean).join(' · ');
    const porEtiqueta = new Map(r.libres.map((p) => [etiqueta(p), p.id]));
    const elegidos = new Map(r.nuevos.filter((n) => n.sugerido).map((n) => [n.clave, etiqueta(r.libres.find((p) => p.id === n.sugerido))]));
    const fila = (n) => () => {
      const entrada = el('input', { value: elegidos.get(n.clave) ?? '', placeholder: 'Se creará nuevo', autocomplete: 'off', 'aria-label': `Producto que corresponde a ${n.descripcion}`,
        oninput: () => elegidos.set(n.clave, entrada.value.trim()) });
      entrada.setAttribute('list', 'productos-libres'); // `list` es de solo lectura como propiedad
      return el('tr', {}, el('td', { 'data-texto-largo': '' }, n.descripcion), el('td', num, `${aEuros(n.precio)} €`), el('td', {}, entrada));
    };
    const ordenados = [...r.nuevos].sort((a, b) => !!b.sugerido - !!a.sugerido);
    return {
      nodo: el('section', { 'aria-labelledby': 't-nue' }, el('h3', { id: 't-nue' }, 'No están en Productos con ese nombre'),
        el('p', {}, 'Si alguno es un producto que ya tienes con otro nombre, elígelo. Si dejas el hueco vacío, se crea como producto nuevo solo para este cliente.',
          elegidos.size > 0 && ' Los que ya vienen rellenos son sugerencias: compruébalas.'),
        tabla(['En la lista', ['Precio', num], 'Es el mismo que'], ordenados.map(fila), { clase: 'doc-lines' }),
        el('datalist', { id: 'productos-libres' }, [...porEtiqueta.keys()].map((value) => el('option', { value })))),
      leer: () => {
        const enlaces = {};
        for (const n of r.nuevos) {
          const texto = elegidos.get(n.clave);
          if (!texto) continue;
          const id = porEtiqueta.get(texto);
          if (!id) throw new Error(`«${n.descripcion}»: «${texto}» no es ninguno de tus productos. Elígelo de la lista o deja el hueco vacío.`);
          if (Object.values(enlaces).includes(id)) throw new Error(`Has elegido «${texto}» para dos productos distintos de la lista.`);
          enlaces[n.clave] = id;
        }
        return enlaces;
      },
    };
  }

  async function confirmar(enlaces) {
    cargando('Importando…');
    let r;
    try {
      r = await window.api.productos.confirmarImportacion(enlaces);
    } catch (e) { fallo('No se pudo importar', e); return; }
    rellenar(zona, el('section', { 'aria-labelledby': 't-res' }, el('h2', { id: 't-res' }, 'Importación terminada'),
      resumen(r, true),
      el('div', { className: 'barra-acciones' }, boton(cliente ? 'Volver al cliente' : 'Volver a Productos', { href: volver, 'data-variante': 'principal' }), boton('Importar otro archivo', { onclick: () => inicio() }))));
  }
  inicio();
}
