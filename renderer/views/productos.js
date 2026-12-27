import { aEuros, aCentimos, aTextoEditable } from '../format.js';
import { el, num, boton, accionesCabecera } from '../ui.js';
import { vistaCrud } from './crud.js';
import { importarLista } from './importar-lista.js';

const crud = vistaCrud({
  ruta: 'productos', api: 'productos', nombreEntidad: 'producto', plural: 'productos', titulo: 'Productos', icono: 'productos',
  columnas: [
    ['Descripción', (p) => [p.descripcion, ...(p.codigo || p.proveedor || p.cliente ? [el('br'), el('small', {}, [p.codigo, p.proveedor, p.cliente && `Solo para ${p.cliente}`].filter(Boolean).join(' · '))] : [])]],
    ['Familia', (p) => p.familia],
    ['Unidad', (p) => p.envase || p.unidad],
    ['Coste', (p) => (p.coste == null ? '—' : `${aEuros(p.coste)} €`), num],
    ['Margen', (p) => (p.margen_pct == null ? '—' : `${p.margen_pct.toLocaleString('es-ES')} %`), num],
    ['Precio (sin IVA)', (p) => `${aEuros(p.precio)} €`, num],
    ['IVA', (p) => `${p.tipo_iva} %`],
  ],
  borrarVarios: 'También se quitan de las listas de precios de los clientes. Las facturas y demás documentos ya hechos no cambian.',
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
    if (partes[0] === 'importar') return importarLista(contenedor);
    await crud.render(contenedor, partes, query);
    if (partes[0] === undefined) accionesCabecera(contenedor).prepend(boton('Importar lista de precios', { href: '#/productos/importar' }, 'subir'));
  },
};
