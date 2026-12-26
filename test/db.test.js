const test = require('node:test');
const assert = require('node:assert/strict');
const { abrir, MIGRACIONES } = require('../src/db');

test('abre una BD en memoria y aplica las migraciones', () => {
  const db = abrir(':memory:');
  assert.equal(db.pragma('user_version', { simple: true }), MIGRACIONES.length);
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  db.prepare("INSERT INTO config (clave, valor) VALUES ('a', '1')").run();
  assert.equal(db.prepare("SELECT valor FROM config WHERE clave='a'").get().valor, '1');
});

test('rechaza una BD más nueva que la app', () => {
  const db = abrir(':memory:');
  db.pragma('user_version = 999');
  assert.throws(() => require('../src/db').migrar(db), /más nueva/);
});

test('la migración 9 conserva líneas, cobros y registros de una factura emitida', () => {
  const Database = require('better-sqlite3');
  const { migrar } = require('../src/db');
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  for (const m of MIGRACIONES.slice(0, 8)) db.exec(m);
  db.pragma('user_version = 8');
  db.exec(`INSERT INTO clientes (nombre, nif) VALUES ('Empresa SL', 'B12345674');
    INSERT INTO documentos (tipo, serie_id, numero, estado, fecha_emision, cliente_id, base, total)
      VALUES ('factura', 1, 'F2026-0001', 'borrador', '2026-11-01', 1, 20000, 24200);
    INSERT INTO lineas (documento_id, orden, descripcion, cantidad, precio_unitario, tipo_iva, base) VALUES
      (1, 0, 'Uno', 1, 10000, 21, 10000), (1, 1, 'Dos', 1, 10000, 21, 10000);
    UPDATE documentos SET estado = 'emitida';
    INSERT INTO cobros (documento_id, fecha, importe, metodo) VALUES (1, '2026-11-02', 5000, 'efectivo');
    INSERT INTO registros_facturacion (documento_id, tipo_registro, id_emisor, num_serie, fecha_expedicion, tipo_factura, cuota_total,
      importe_total, huella_anterior, huella, fecha_hora_huso, payload) VALUES (1, 'alta', 'X', 'F2026-0001', '01-11-2026', 'F1', '4200.00',
      '24200.00', '', 'abc', 'ahora', '{}');`);

  migrar(db);

  assert.equal(db.pragma('user_version', { simple: true }), MIGRACIONES.length);
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.deepEqual(db.prepare('SELECT descripcion FROM lineas ORDER BY orden').all().map((l) => l.descripcion), ['Uno', 'Dos']);
  assert.equal(db.prepare('SELECT importe FROM cobros').get().importe, 5000);
  assert.equal(db.prepare('SELECT huella FROM registros_facturacion').get().huella, 'abc');
  assert.throws(() => db.prepare("UPDATE documentos SET notas = 'x' WHERE id = 1").run(), /no se puede modificar/);
  assert.equal(db.prepare("SELECT prefijo FROM series WHERE tipo = 'albaran'").get().prefijo, 'A');
  db.prepare("INSERT INTO documentos (tipo, serie_id, fecha_emision, cliente_id) VALUES ('albaran', 5, '2026-11-01', 1)").run();
  // migración 10: columnas nuevas con valores neutros para lo ya existente
  assert.deepEqual(db.prepare('SELECT direccion_entrega, descuento_pp_pct FROM documentos WHERE id = 1').get(), { direccion_entrega: '', descuento_pp_pct: 0 });
  assert.equal(db.prepare('SELECT formato FROM series WHERE id = 1').get().formato, '{PREFIJO}{AAAA}-{N:4}');
  // migración 11: unidad y envase con valores neutros
  db.prepare("INSERT INTO productos (descripcion, precio, tipo_iva) VALUES ('P', 100, 21)").run();
  assert.deepEqual(db.prepare('SELECT unidad, envase FROM productos').get(), { unidad: 'ud.', envase: '' });
});

test('la migración 15 conserva el diseño y la rejilla a quien ya usaba Facto, y no añade nada a una instalación nueva', () => {
  const Database = require('better-sqlite3');
  const antiguos = require('../src/datos-antiguos');
  const { migrar } = require('../src/db');
  const v14 = (filas) => {
    const db = new Database(':memory:');
    for (const m of MIGRACIONES.slice(0, 14)) db.exec(m);
    db.pragma('user_version = 14');
    for (const [k, v] of Object.entries(filas)) db.prepare('INSERT INTO config VALUES (?, ?)').run(k, JSON.stringify(v));
    migrar(db);
    return Object.fromEntries(db.prepare('SELECT * FROM config').all().map((f) => [f.clave, JSON.parse(f.valor)]));
  };
  assert.deepEqual(v14({}), {});
  assert.deepEqual(v14({ emisor: { nombre: 'JM' } }), { emisor: { nombre: 'JM' }, diseno_pdf: antiguos.DISENO, plantilla_albaran: antiguos.PLANTILLA_ALBARAN });
  const propio = { plantilla: 'elegante', color: '#112233' }; // guardado antes de que existiera el aviso: se imprimía el de serie
  const suya = { columnas: [[], []] };
  const r = v14({ emisor: { nombre: 'JM' }, diseno_pdf: propio, plantilla_albaran: suya });
  assert.deepEqual([r.diseno_pdf, r.plantilla_albaran], [{ ...propio, aviso: antiguos.AVISO }, suya]);
});
