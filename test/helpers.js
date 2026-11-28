const { abrir } = require('../src/db');
const config = require('../src/config');
const clientes = require('../src/clientes');
const documentos = require('../src/documentos');

// BD con emisor, un cliente y utilidades para crear/emitir facturas.
function entorno(ruta) {
  const db = abrir(ruta);
  config.guardar(db, {
    emisor: { nombre: 'Ana Pérez', nif: '12345678Z', calle: 'Mayor 1', cp: '28001', poblacion: 'Madrid', provincia: 'Madrid', email: 'ana@example.com' },
    defectos: { irpf: 15, iva: 21, dias_vencimiento: 30 },
  });
  const cliente = clientes.guardar(db, { nombre: 'Empresa SL', nif: 'B12345674', poblacion: 'Sevilla' });
  const borrador = (fecha, extra = {}, tipo = 'factura') => documentos.guardar(db, {
    ...documentos.nuevo(db, tipo, { hoy: fecha }), cliente_id: cliente.id,
    lineas: [{ descripcion: 'Servicio', cantidad: 1, precio_unitario: 10000, tipo_iva: 21 }], ...extra,
  });
  const emitir = (fecha, extra, tipo) => documentos.emitir(db, borrador(fecha, extra, tipo).id, { hoy: '2030-01-01' });
  return { db, cliente, borrador, emitir };
}

module.exports = { entorno };
