// Registro de vistas por sección. Cada fase añade aquí la suya: { titulo?, render(contenedor, partes) }.
import asistente from './asistente.js';
import configuracion from './configuracion.js';
import clientes from './clientes.js';
import productos from './productos.js';
import { vistaDocumentos } from './documentos.js';
import verifactu from './verifactu.js';
import inicio from './inicio.js';
import cobros from './cobros.js';
import recurrentes from './recurrentes.js';
import informes from './informes.js';

export const vistas = {
  asistente, configuracion, clientes, productos, verifactu, inicio, cobros, recurrentes, informes,
  facturas: vistaDocumentos({ ruta: 'facturas', tipos: ['factura', 'rectificativa'], tipoNuevo: 'factura', nombre: 'factura', nuevo: 'Nueva factura' }),
  presupuestos: vistaDocumentos({ ruta: 'presupuestos', tipos: ['presupuesto'], tipoNuevo: 'presupuesto', nombre: 'presupuesto', nuevo: 'Nuevo presupuesto' }),
  albaranes: vistaDocumentos({ ruta: 'albaranes', tipos: ['albaran'], tipoNuevo: 'albaran', nombre: 'albarán', nuevo: 'Nuevo albarán' }),
  proformas: vistaDocumentos({ ruta: 'proformas', tipos: ['proforma'], tipoNuevo: 'proforma', nombre: 'proforma', nuevo: 'Nueva proforma' }),
};
