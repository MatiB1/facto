import { aEuros } from '../format.js';
import { num } from '../ui.js';
import { vistaCrud } from './crud.js';

export default vistaCrud({
  ruta: 'productos', api: 'productos', nombreEntidad: 'producto', plural: 'productos', titulo: 'Productos', icono: 'productos',
  columnas: [['Descripción', (p) => p.descripcion], ['Unidad', (p) => (p.envase ? `${p.unidad} · ${p.envase}` : p.unidad)], ['Precio (sin IVA)', (p) => `${aEuros(p.precio)} €`, num], ['IVA', (p) => `${p.tipo_iva} %`]],
  vacio: { tipo_iva: 21, unidad: 'ud.' },
  campos: [
    { nombre: 'descripcion', etiqueta: 'Descripción', requerido: true },
    { nombre: 'precio', etiqueta: 'Precio unitario por defecto sin IVA (€)', ayuda: 'Se rellena solo al añadir el producto a albaranes y facturas.', tipo: 'euros', requerido: true },
    { nombre: 'unidad', etiqueta: 'Unidad de medida', tipo: 'select', opciones: [['ud.', 'Unidades (ud.)'], ['l.', 'Litros (l.)'], ['kg', 'Kilos (kg)']] },
    { nombre: 'envase', etiqueta: 'Envase (opcional)', ayuda: 'p. ej. Garrafa 3 l' },
    { nombre: 'tipo_iva', etiqueta: 'IVA por defecto', tipo: 'select', opciones: [[21, '21 %'], [10, '10 %'], [4, '4 %']] },
  ],
});
