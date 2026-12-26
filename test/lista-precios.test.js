const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { abrir } = require('../src/db');
const productos = require('../src/productos');
const { PLANTILLA_ALBARAN } = require('../src/datos-antiguos');
const { importarProductos, leerEnvase } = require('../src/lista-precios');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'facto-lista-'));

// Como la lista real: título arriba, cabecera en la fila 12, fila de números en la 13 y datos desde la 14.
async function xlsx(ruta, netoJabon = 8.2) {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Lista');
  hoja.getCell('A10').value = 'LISTA PRECIOS GENERAL MAYO 2026 ACTIVA';
  const filas = {
    12: ['FABRICA', 'COD', 'DESCRIPCIÓN', 'CANTIDAD', 'NETO', 'BNF', 'PRECIO POR UNIDADES'],
    13: [null, null, null, null, null, null, 1, 2],
    14: [null, 'N º 91', 'JABÓN LAVAVAJILLAS MAQUINA', '10L', netoJabon, 60, { formula: 'E14*(100+F14)/100', result: netoJabon * 1.6 }],
    15: [null, null, 'PAPEL MECHA-HIGIENICO-TOALLAS', null, 0],
    16: [null, null, 'Servilletas', '6 ROLLOS', '3,50 €'],
    17: ['CELUCOLOR', null, 'SERVILLETA 40X40 BLANCA PUNTA EXTRA', '100 UNI', 2, 50],
    18: [null, null, 'SERVILLETA 40X40 BLANCA PUNTA EXTRA', '100 UNI', 1.5, 50],
    19: [null, null, 'ARTICULOS VARIOS'],
    20: [null, null, 'Guantes', '12 PARES', 'consultar', 10],
    21: [null, null, 'servilleta 40x40  blanca punta extra', '100 UNI', 1.5, 50],
    22: ['CELUCOLOR'],
    23: [null, null, 'Fregona', '1 UD', 3, 2000],
  };
  for (const [n, valores] of Object.entries(filas)) hoja.getRow(Number(n)).values = valores;
  await libro.xlsx.writeFile(ruta);
  return ruta;
}

test('lista de precios xlsx: análisis, familias, cálculo y emparejado', async () => {
  const db = abrir();
  for (const f of PLANTILLA_ALBARAN.columnas.flat()) for (const descripcion of f.productos) productos.guardar(db, { descripcion, precio: 0, unidad: f.unidad === 'Litros' ? 'l.' : 'ud.' });
  const antes = productos.listar(db);
  const servilletas = antes.find((p) => p.descripcion === 'Servilletas');
  const ruta = await xlsx(path.join(tmp(), 'lista.xlsx'));

  const r = await importarProductos(db, ruta);
  assert.equal(r.archivo, 'lista.xlsx');
  assert.deepEqual([r.crear, r.actualizar, r.sinCambios], [2, 2, 0]); // el jabón y las servilletas creados a mano se adoptan
  assert.deepEqual(r.familias, ['PAPEL MECHA-HIGIENICO-TOALLAS', 'ARTICULOS VARIOS']);
  assert.deepEqual(r.rechazadas.map((x) => x.fila), [20, 23]);
  assert.match(r.rechazadas[0].motivo, /neto/);
  assert.match(r.rechazadas[1].motivo, /1000/);
  assert.deepEqual(r.duplicados, [{ fila: 21, descripcion: 'servilleta 40x40  blanca punta extra' }]);
  assert.deepEqual(r.cambiosPrecio, [{ descripcion: 'JABÓN LAVAVAJILLAS MAQUINA', antes: 0, despues: 1312 }, { descripcion: 'Servilletas', antes: 0, despues: 350 }]);
  assert.ok(r.sinPareja.some((x) => x.descripcion === 'Desengrasante universal'));
  assert.ok(!r.sinPareja.some((x) => x.id === servilletas.id));
  assert.deepEqual(productos.listar(db), antes); // sin aplicar no se escribe nada

  await importarProductos(db, ruta, { aplicar: true });
  const todos = productos.listar(db);
  const jabon = todos.find((p) => p.descripcion === 'JABÓN LAVAVAJILLAS MAQUINA');
  assert.deepEqual(
    [jabon.precio, jabon.coste, jabon.margen_pct, jabon.unidad, jabon.envase, jabon.codigo, jabon.familia, jabon.tipo_iva],
    [1312, 820, 60, 'l.', '10 l.', 'N º 91', '', 21],
  );
  const s = productos.obtener(db, servilletas.id); // regla 3: adopta el sembrado a 0
  assert.deepEqual([s.precio, s.coste, s.margen_pct, s.familia, s.unidad], [350, 350, 0, 'PAPEL MECHA-HIGIENICO-TOALLAS', 'ud.']);
  const s40 = todos.filter((p) => p.descripcion === 'SERVILLETA 40X40 BLANCA PUNTA EXTRA');
  assert.deepEqual(s40.map((p) => [p.proveedor, p.precio]).sort(), [['', 225], ['CELUCOLOR', 300]]);
  assert.equal(todos.length, antes.length + 2);
  assert.ok(!todos.some((p) => p.descripcion === 'Jabón lavavajillas máquina'));

  // Reimportar con otro neto: actualiza el precio y respeta el IVA cambiado a mano.
  productos.guardar(db, { ...jabon, tipo_iva: 10 });
  const r2 = await importarProductos(db, await xlsx(path.join(tmp(), 'lista.xlsx'), 9), { aplicar: true });
  assert.deepEqual([r2.crear, r2.actualizar, r2.sinCambios], [0, 1, 3]);
  assert.deepEqual(r2.cambiosPrecio, [{ descripcion: 'JABÓN LAVAVAJILLAS MAQUINA', antes: 1312, despues: 1440 }]);
  const j2 = productos.obtener(db, jabon.id);
  assert.deepEqual([j2.precio, j2.tipo_iva], [1440, 10]);
});

const celda = (v) => `<table:table-cell office:value-type="string"><text:p>${v}</text:p></table:table-cell>`;
const vacias = (n) => `<table:table-cell table:number-columns-repeated="${n}"/>`;

test('lista de precios ods: filas y columnas repetidas, celda combinada y porcentaje', async () => {
  const contenido = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:spreadsheet>
<table:table table:name="Lista">
<table:table-row table:number-rows-repeated="2">${vacias(1024)}</table:table-row>
<table:table-row>${celda('FABRICA')}${celda('COD')}${celda('DESCRIPCIÓN')}${celda('CANTIDAD')}${celda('NETO')}${celda('BNF')}<table:table-cell table:number-columns-spanned="2"><text:p>PRECIO POR UNIDADES</text:p></table:table-cell><table:covered-table-cell/>${vacias(16000)}</table:table-row>
<table:table-row>${vacias(2)}<table:table-cell><text:p>LEJÍA<text:s/>CONCENTRADA</text:p><office:annotation><text:p>nota</text:p></office:annotation></table:table-cell>${celda('5 KG')}<table:table-cell office:value-type="float" office:value="10"><text:p>10,00</text:p></table:table-cell><table:table-cell office:value-type="percentage" office:value="0.25"><text:p>25 %</text:p></table:table-cell>${vacias(16000)}</table:table-row>
<table:table-row table:number-rows-repeated="1048000">${vacias(16384)}</table:table-row>
</table:table>
<table:table table:name="Otra"><table:table-row>${celda('DESCRIPCIÓN')}${celda('NETO')}</table:table-row><table:table-row>${celda('No')}${celda('1')}</table:table-row></table:table>
</office:spreadsheet></office:body></office:document-content>`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.spreadsheet');
  zip.file('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>');
  zip.file('content.xml', contenido);
  const ruta = path.join(tmp(), 'lista.ods');
  fs.writeFileSync(ruta, await zip.generateAsync({ type: 'nodebuffer' }));

  const db = abrir();
  const r = await importarProductos(db, ruta, { aplicar: true });
  assert.deepEqual([r.crear, r.rechazadas, r.familias], [1, [], []]);
  const [p] = productos.listar(db);
  assert.deepEqual(
    [p.descripcion, p.envase, p.unidad, p.coste, p.margen_pct, p.precio, p.proveedor, p.codigo],
    ['LEJÍA CONCENTRADA', '5 kg', 'kg', 1000, 25, 1250, '', ''],
  );
});

test('lista de precios: formato y columnas obligatorias', async () => {
  const db = abrir();
  await assert.rejects(importarProductos(db, 'lista.csv'), /\.xlsx u \.ods/);
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('x').addRow(['Descripción', 'Precio']);
  const ruta = path.join(tmp(), 'sin-neto.xlsx');
  await libro.xlsx.writeFile(ruta);
  await assert.rejects(importarProductos(db, ruta), /"Neto"/);
});

test('envase y unidad desde la columna CANTIDAD', () => {
  // Todas las variantes de la lista real del cliente, más algunas de peso.
  const casos = {
    '10L': ['10 l.', 'l.'], '5L': ['5 l.', 'l.'], '16L': ['16 l.', 'l.'], '750ML': ['750 ml', 'l.'], '5 litros': ['5 l.', 'l.'],
    '2 KG': ['2 kg', 'kg'], '500 GR': ['500 g', 'kg'],
    '75U': ['75 ud.', 'ud.'], '3000UNID': ['3000 ud.', 'ud.'], '100 UNI': ['100 ud.', 'ud.'], '11.200 UNI': ['11.200 ud.', 'ud.'],
    ' 100 UNID': ['100 ud.', 'ud.'], '1000UN': ['1000 ud.', 'ud.'], '100UND': ['100 ud.', 'ud.'], '1 UNID': ['1 ud.', 'ud.'],
    '80U APROX': ['80 ud. aprox', 'ud.'],
    '6 BOTES': ['6 botes', 'ud.'], '6 ROLLOS': ['6 rollos', 'ud.'], '1 ROLLO': ['1 rollo', 'ud.'], '1ROLLO': ['1 rollo', 'ud.'],
    '12 PARES': ['12 pares', 'ud.'], '10 PAÑOS': ['10 paños', 'ud.'], '6 METROS': ['6 m', 'ud.'], '1 CUBO': ['1 cubo', 'ud.'],
    '': ['', 'ud.'], 'GARRAFA': ['GARRAFA', 'ud.'],
  };
  for (const [texto, [envase, unidad]] of Object.entries(casos)) assert.deepEqual(leerEnvase(texto), { envase, unidad }, texto);
});

test('productos: código, proveedor, familia, coste y margen', () => {
  const db = abrir();
  const p = productos.guardar(db, { descripcion: 'Lejía', precio: 480, codigo: ' L1 ', proveedor: 'Acme', familia: 'Limpieza', coste: 300, margen_pct: '60' });
  assert.deepEqual([p.codigo, p.proveedor, p.familia, p.coste, p.margen_pct, p.precio], ['L1', 'Acme', 'Limpieza', 300, 60, 480]);
  const q = productos.guardar(db, { ...p, coste: '', margen_pct: null });
  assert.deepEqual([q.coste, q.margen_pct, q.precio], [null, null, 480]);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, codigo: 'c'.repeat(51) }), /código/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, proveedor: 'p'.repeat(101) }), /proveedor/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, familia: 'f'.repeat(101) }), /familia/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, coste: 1.5 }), /coste/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, coste: -1 }), /coste/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, margen_pct: 1001 }), /margen/);
  assert.throws(() => productos.guardar(db, { descripcion: 'x', precio: 1, margen_pct: 'abc' }), /margen/);
});

test('el mismo código de otro proveedor no pisa el producto existente', async () => {
  const db = abrir();
  const mio = productos.guardar(db, { descripcion: 'Lejía 5 l', precio: 300, codigo: 'N º 91', proveedor: 'ACME' });
  await importarProductos(db, await xlsx(path.join(tmp(), 'lista.xlsx')), { aplicar: true });
  assert.equal(productos.obtener(db, mio.id).descripcion, 'Lejía 5 l');
});
