const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { abrir } = require('../src/db');
const clientes = require('../src/clientes');
const productos = require('../src/productos');
const locales = require('../src/locales');
const { importarClientes, plantillaClientes } = require('../src/excel');

const fixture = (f) => path.join(__dirname, 'fixtures', f);

test('CRUD de clientes con búsqueda y validación', () => {
  const db = abrir();
  const a = clientes.guardar(db, { nombre: ' Ana ', nif: '12345678z', cp: '28001', irpf_pct: '15', recargo_equivalencia: true });
  assert.equal(a.nif, '12345678Z'); assert.equal(a.irpf_pct, 15); assert.equal(a.recargo_equivalencia, 1);
  assert.equal(clientes.guardar(db, { id: a.id, nombre: 'Ana B', nif: '12345678Z' }).nombre, 'Ana B');
  assert.equal(clientes.listar(db, { texto: 'ana' }).length, 1);
  assert.equal(clientes.listar(db, { texto: 'zzz' }).length, 0);
  assert.throws(() => clientes.guardar(db, { nombre: 'Otra', nif: '12345678Z' }), /Ya existe/);
  assert.throws(() => clientes.guardar(db, { nombre: 'X', nif: '12345678A' }), /NIF/);
  assert.throws(() => clientes.guardar(db, { nombre: '' }), /nombre/);
  assert.doesNotThrow(() => clientes.guardar(db, { nombre: 'Extranjero', pais: 'pt', nif: 'PT 999' }));
  clientes.borrar(db, a.id);
  assert.equal(clientes.obtener(db, a.id), null);
});

test('CRUD de productos', () => {
  const db = abrir();
  const p = productos.guardar(db, { descripcion: 'Consultoría', precio: 5000, tipo_iva: 21 });
  assert.equal(productos.guardar(db, { id: p.id, descripcion: 'Consultoría', precio: 6000, tipo_iva: 10 }).precio, 6000);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 12.5, tipo_iva: 21 }), /precio válido/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, tipo_iva: 5 }), /IVA/);
  productos.borrar(db, p.id);
  assert.equal(productos.listar(db).length, 0);
});

test('productos: unidad (ud./l./kg) y envase', () => {
  const db = abrir();
  const p = productos.guardar(db, { descripcion: 'Lejía', precio: 300, tipo_iva: 21 });
  assert.deepEqual([p.unidad, p.envase], ['ud.', '']);
  const q = productos.guardar(db, { id: p.id, descripcion: 'Lejía', precio: 300, tipo_iva: 21, unidad: 'l.', envase: ' Garrafa 3 l ' });
  assert.deepEqual([q.unidad, q.envase], ['l.', 'Garrafa 3 l']);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, unidad: 'm' }), /unidad/);
});

test('una instalación nueva no trae ningún dato de inicio', () => {
  const db = abrir();
  const { ajustes } = require('../src/config').obtener(db);
  assert.equal(productos.listar(db).length + clientes.listar(db).length, 0);
  assert.deepEqual([ajustes.diseno_pdf.aviso, ajustes.diseno_pdf.pie, ajustes.plantilla_albaran], ['', '', { columnas: [[], []] }]);
});

test('las búsquedas no distinguen tildes ni mayúsculas, y los productos se buscan también por código', () => {
  const db = abrir();
  clientes.guardar(db, { nombre: 'CAFETERÍA Núñez', nif: '12345678Z' });
  productos.guardar(db, { descripcion: 'Lejía', precio: 250, codigo: 'QX-7' });
  for (const texto of ['cafeteria', 'Cafetería', 'NUÑEZ', 'nunez']) assert.equal(clientes.listar(db, { texto }).length, 1, texto);
  for (const texto of ['lejia', 'LEJÍA', 'qx-7']) assert.equal(productos.listar(db, { texto }).length, 1, texto);
  assert.throws(() => clientes.guardar(db, { nombre: 'X', email: 'a@x.es;b@x.es' }), /solo se admite uno/);
});

test('importar un CSV de Excel en Windows-1252 conserva tildes y eñes', async () => {
  const db = abrir();
  const ruta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'facto-csv-')), 'c.csv');
  fs.writeFileSync(ruta, Buffer.from('Nombre;NIF;Dirección;Población\r\nPeñalver Muñoz;12345678Z;Calle Ávila 1;Cádiz\r\n', 'latin1'));
  assert.equal((await importarClientes(db, ruta)).importados, 1);
  const [c] = clientes.listar(db);
  assert.deepEqual([c.nombre, c.direccion, c.poblacion], ['Peñalver Muñoz', 'Calle Ávila 1', 'Cádiz']);
});

test('importar xlsx: válidas, NIF inválido, sin nombre y duplicados', async () => {
  const db = abrir();
  const r = await importarClientes(db, fixture('clientes.xlsx'));
  assert.equal(r.importados, 3); // Ana, Empresa SL, Portugal
  assert.equal(r.rechazadas.length, 2);
  assert.match(r.rechazadas.find((x) => x.fila === 4).motivo, /NIF/);
  assert.match(r.rechazadas.find((x) => x.fila === 6).motivo, /nombre/);
  assert.deepEqual(r.duplicados, [{ fila: 5, nif: '12345678Z' }]);
  const ana = clientes.listar(db, { texto: 'Ana' })[0];
  assert.equal(ana.cp, '08001'); assert.equal(ana.email, 'ana@example.com'); assert.equal(ana.pais, 'ES');
  // reimportar: todo lo válido pasa a duplicado, no se inserta nada
  const r2 = await importarClientes(db, fixture('clientes.xlsx'));
  assert.equal(r2.importados, 0); assert.equal(r2.duplicados.length, 4);
  assert.equal(clientes.listar(db).length, 3);
});

test('importar csv español (BOM, ";", cabeceras con acento)', async () => {
  const db = abrir();
  const r = await importarClientes(db, fixture('clientes.csv'));
  assert.equal(r.importados, 1);
  assert.equal(clientes.listar(db)[0].poblacion, 'Sevilla');
});

test('la plantilla se puede importar sin filas', async () => {
  const db = abrir();
  const ruta = path.join(os.tmpdir(), `plantilla-${process.pid}.xlsx`);
  await plantillaClientes(ruta);
  assert.deepEqual(await importarClientes(db, ruta), { importados: 0, rechazadas: [], duplicados: [] });
});

test('importar: las filas rechazadas llevan el nombre que traían', async () => {
  const r = await importarClientes(abrir(), fixture('clientes.xlsx'));
  assert.equal(typeof r.rechazadas.find((x) => x.fila === 4).nombre, 'string');
  assert.notEqual(r.rechazadas.find((x) => x.fila === 4).nombre, '');
  assert.equal(r.rechazadas.find((x) => x.fila === 6).nombre, ''); // la rechazada por no tener nombre
});

test('locales de un cliente: guardar, listar, borrar y cascada al borrar el cliente', () => {
  const db = abrir();
  const c = clientes.guardar(db, { nombre: 'Restauración SL' });
  const bar = locales.guardar(db, { cliente_id: c.id, nombre: ' Bar Paquito ', telefono: '600000000' });
  locales.guardar(db, { cliente_id: c.id, nombre: 'Asador' });
  assert.equal(bar.nombre, 'Bar Paquito');
  assert.deepEqual(locales.listar(db, c.id).map((l) => l.nombre), ['Asador', 'Bar Paquito']);
  assert.equal(locales.guardar(db, { id: bar.id, nombre: 'Bar Paco', cp: '41001' }).cp, '41001');
  assert.throws(() => locales.guardar(db, { cliente_id: c.id, nombre: '  ' }), /nombre/);
  locales.borrar(db, bar.id);
  assert.deepEqual(locales.listar(db, c.id).map((l) => l.nombre), ['Asador']);
  clientes.borrar(db, c.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM locales').get().n, 0);
});
