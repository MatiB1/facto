import { aEuros } from '../format.js';
import { num } from '../ui.js';
import { vistaCrud } from './crud.js';

export default vistaCrud({
  ruta: 'productos', api: 'productos', nombreEntidad: 'producto', plural: 'productos', titulo: 'Productos', icono: 'productos',
  columnas: [['Descripción', (p) => p.descripcion], ['Precio (sin IVA)', (p) => `${aEuros(p.precio)} €`, num], ['IVA', (p) => `${p.tipo_iva} %`]],
  vacio: { tipo_iva: 21 },
  campos: [
    { nombre: 'descripcion', etiqueta: 'Descripción', requerido: true },
    { nombre: 'precio', etiqueta: 'Precio unitario sin IVA (€)', tipo: 'euros', requerido: true },
    { nombre: 'tipo_iva', etiqueta: 'IVA por defecto', tipo: 'select', opciones: [[21, '21 %'], [10, '10 %'], [4, '4 %']] },
  ],
});
