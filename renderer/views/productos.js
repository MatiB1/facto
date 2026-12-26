import { aEuros, aCentimos, aTextoEditable } from '../format.js';
import { el, num, rellenar, boton, icono, aviso, accionesCabecera } from '../ui.js';
import { vistaCrud } from './crud.js';

// Pantalla propia: explicación → analizando → vista previa → importando → resultado (o error).
async function importar(contenedor) {
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: '#/productos' }, icono('atras'), 'Productos')),
    el('h1', {}, 'Importar lista de precios'));
  const zona = el('div');
  contenedor.append(zona);
  const paso1 = (error) => rellenar(zona,
    el('section', { 'aria-labelledby': 't-p1' }, el('h2', { id: 't-p1' }, 'Cómo funciona'),
      el('ul', {},
        el('li', {}, 'Columnas que se reconocen: FABRICA (proveedor), COD (código), DESCRIPCIÓN, CANTIDAD (envase), NETO (coste) y BNF (margen en %). El precio sin IVA es el coste más el margen.'),
        el('li', {}, 'Las filas con NETO a 0 son títulos de familia: los productos que van debajo quedan en esa familia.'),
        el('li', {}, 'Los productos que ya existen se actualizan. Los que no están en la lista no se tocan.'),
        el('li', {}, 'Si cambiaste a mano el IVA de un producto, se respeta.'),
        el('li', {}, 'Las facturas y albaranes ya hechos no cambian.')),
      el('p', { className: 'ayuda' }, 'Excel (.xlsx) o LibreOffice (.ods). Antes de importar verás un resumen.'),
      el('p', {}, boton('Elegir archivo', { 'data-variante': 'principal', onclick: elegir }, 'subir'))),
    error);
  const cargando = (texto) => rellenar(zona, el('div', { className: 'cargando', role: 'status', 'aria-live': 'polite' }, el('p', {}, texto), el('progress', {})));
  const fallo = (titulo, e) => paso1(el('div', { className: 'error', role: 'alert' }, el('h2', {}, icono('alerta'), titulo), el('p', {}, e.message),
    el('div', { className: 'barra-acciones' }, boton('Elegir otro archivo', { 'data-variante': 'principal', onclick: elegir }))));
  const tarjeta = (titulo, valor, tipo) => el('div', { className: 'tarjeta-resumen', 'data-tipo': tipo }, el('p', {}, titulo), el('p', { className: 'cifra' }, String(valor)));
  const lista = (titulo, items, texto) => items.length > 0 && el('details', {}, el('summary', {}, `${titulo} (${items.length})`), el('div', {}, el('ul', {}, items.map((x) => el('li', {}, texto(x))))));
  const resumen = (r, hecho) => [
    el('div', { className: 'resumen' },
      tarjeta(hecho ? 'Creados' : 'Nuevos', r.crear, 'exito'), tarjeta(hecho ? 'Actualizados' : 'A actualizar', r.actualizar, 'atencion'),
      tarjeta('Sin cambios', r.sinCambios, 'neutro'), tarjeta('Filas rechazadas', r.rechazadas.length, 'error')),
    lista('Cambios de precio', r.cambiosPrecio, (c) => `${c.descripcion}: ${aEuros(c.antes)} € → ${aEuros(c.despues)} €`),
    lista('Filas rechazadas', r.rechazadas, (d) => `Fila ${d.fila}: ${d.descripcion || '—'} — ${d.motivo}`),
    lista('Filas repetidas en el archivo', r.duplicados, (d) => `Fila ${d.fila}: ${d.descripcion}`),
    lista('Familias detectadas', r.familias, (f) => f),
    r.sinPareja.length > 0 && aviso('atencion', 'Estos productos tienen precio 0 y no están en la lista; puedes eliminarlos desde Productos.',
      el('ul', {}, r.sinPareja.map((p) => el('li', {}, el('a', { href: `#/productos/${p.id}` }, p.descripcion))))),
  ];
  const elegir = async () => {
    cargando('Analizando la lista…');
    let r;
    try {
      r = await window.api.productos.importar();
    } catch (e) { fallo('No se puede leer el archivo', e); return; }
    if (!r) { paso1(); return; } // cerró el diálogo del sistema sin elegir
    rellenar(zona, el('section', { 'aria-labelledby': 't-res' }, el('h2', { id: 't-res' }, `Vista previa de ${r.archivo.split(/[\\/]/).pop()}`),
      el('p', {}, 'Todavía no se ha cambiado nada. Revisa el resumen y pulsa «Importar».'),
      resumen(r, false),
      el('div', { className: 'barra-acciones' }, boton('Importar', { 'data-variante': 'principal', onclick: confirmar }),
        boton('Elegir otro archivo', { onclick: elegir }), boton('Cancelar', { href: '#/productos', 'data-variante': 'sutil' }))));
  };
  const confirmar = async () => {
    cargando('Importando productos…');
    let r;
    try {
      r = await window.api.productos.confirmarImportacion();
    } catch (e) { fallo('No se pudo importar', e); return; }
    rellenar(zona, el('section', { 'aria-labelledby': 't-res' }, el('h2', { id: 't-res' }, 'Importación terminada'),
      resumen(r, true),
      el('div', { className: 'barra-acciones' }, boton('Volver a Productos', { href: '#/productos', 'data-variante': 'principal' }), boton('Importar otro archivo', { onclick: () => paso1() }))));
  };
  paso1();
}

const crud = vistaCrud({
  ruta: 'productos', api: 'productos', nombreEntidad: 'producto', plural: 'productos', titulo: 'Productos', icono: 'productos',
  columnas: [
    ['Descripción', (p) => [p.descripcion, (p.codigo || p.proveedor) && [el('br'), el('small', {}, [p.codigo, p.proveedor].filter(Boolean).join(' · '))]]],
    ['Familia', (p) => p.familia],
    ['Unidad', (p) => p.envase || p.unidad],
    ['Coste', (p) => (p.coste == null ? '—' : `${aEuros(p.coste)} €`), num],
    ['Margen', (p) => (p.margen_pct == null ? '—' : `${p.margen_pct.toLocaleString('es-ES')} %`), num],
    ['Precio (sin IVA)', (p) => `${aEuros(p.precio)} €`, num],
    ['IVA', (p) => `${p.tipo_iva} %`],
  ],
  vacio: { tipo_iva: 21, unidad: 'ud.' },
  ficha: {
    grupos: ['Producto', 'Coste y proveedor'],
    desplegables: ['Coste y proveedor'],
    titulo: (p) => p.descripcion,
  },
  campos: [
    { nombre: 'descripcion', etiqueta: 'Descripción', requerido: true, grupo: 'Producto', ancho: 'completo' },
    { nombre: 'precio', etiqueta: 'Precio sin IVA (€)', tipo: 'euros', requerido: true, grupo: 'Producto' },
    { nombre: 'tipo_iva', etiqueta: 'IVA', tipo: 'select', opciones: [[21, '21 %'], [10, '10 %'], [4, '4 %']], grupo: 'Producto' },
    { nombre: 'unidad', etiqueta: 'Unidad', tipo: 'select', opciones: [['ud.', 'Unidades (ud.)'], ['l.', 'Litros (l.)'], ['kg', 'Kilos (kg)']], grupo: 'Producto' },
    { nombre: 'coste', etiqueta: 'Coste sin IVA (€)', tipo: 'euros', grupo: 'Coste y proveedor' },
    { nombre: 'margen_pct', etiqueta: 'Margen (%)', ayuda: 'Con coste y margen se calcula el precio.', tipo: 'number', step: 'any', grupo: 'Coste y proveedor' },
    { nombre: 'codigo', etiqueta: 'Código', grupo: 'Coste y proveedor' },
    { nombre: 'proveedor', etiqueta: 'Proveedor', grupo: 'Coste y proveedor' },
    { nombre: 'familia', etiqueta: 'Familia', grupo: 'Coste y proveedor' },
    { nombre: 'envase', etiqueta: 'Envase', ayuda: 'Por ejemplo, Garrafa 3 l', grupo: 'Coste y proveedor' },
  ],
  // Misma fórmula que la lista del proveedor; el precio sigue siendo editable a mano después.
  alCambiar(form, control) {
    if (control.name !== 'coste' && control.name !== 'margen_pct') return;
    const coste = aCentimos(form.elements.coste.value);
    const margen = form.elements.margen_pct.value;
    if (Number.isNaN(coste) || margen === '') return;
    form.elements.precio.value = aTextoEditable(Math.round(coste * (100 + Number(margen)) / 100));
  },
});

export default {
  async render(contenedor, partes, query) {
    if (partes[0] === 'importar') return importar(contenedor);
    await crud.render(contenedor, partes, query);
    if (partes[0] === undefined) accionesCabecera(contenedor).prepend(boton('Importar lista de precios', { href: '#/productos/importar' }, 'subir'));
  },
};
