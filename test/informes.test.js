const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ExcelJS = require('exceljs');
const { entorno } = require('./helpers');
const clientes = require('../src/clientes');
const documentos = require('../src/documentos');
const informes = require('../src/informes');
const excel = require('../src/excel');

const EMIT = { hoy: '2030-01-01' };
const linea = (euros, tipo_iva = 21) => ({ descripcion: 'Servicio', cantidad: 1, precio_unitario: euros * 100, tipo_iva });

// Conjunto del plan: facturas de distintos tipos, una rectificativa y facturas de otros trimestres.
function datos() {
  const e = entorno();
  const fr = clientes.guardar(e.db, { nombre: 'Société FR', pais: 'FR', tipo_id: 'NIF-IVA', nif: 'FR12345678901' });
  const re = clientes.guardar(e.db, { nombre: '=Comercio RE', nif: '12345678Z', recargo_equivalencia: true });
  const emitir = (fecha, extra) => documentos.emitir(e.db, e.borrador(fecha, extra).id, EMIT);
  emitir('2026-07-10', { lineas: [linea(100)] }); // 3T
  const a = emitir('2026-10-05', { lineas: [linea(100)] });
  emitir('2026-10-20', { irpf_pct: 0, lineas: [linea(200, 10), linea(50, 4)] });
  emitir('2026-11-03', { cliente_id: re.id, lineas: [linea(100)] });
  emitir('2026-11-10', { regimen: 'exenta', lineas: [linea(300)] });
  emitir('2026-11-15', { cliente_id: fr.id, regimen: 'intracom_entrega', lineas: [linea(400)] });
  emitir('2026-11-20', { cliente_id: fr.id, regimen: 'exportacion', lineas: [linea(500)] });
  emitir('2026-12-01', { regimen: 'isp', lineas: [linea(600)] });
  const rect = documentos.guardar(e.db, { ...documentos.rectificar(e.db, a.id, { hoy: '2026-12-05' }), motivo: 'Anulación' });
  documentos.emitir(e.db, rect.id, EMIT);
  emitir('2027-01-05', { lineas: [linea(100)] }); // 1T del año siguiente
  e.borrador('2026-12-10', { lineas: [linea(999)] }); // borrador: no cuenta
  documentos.emitir(e.db, e.borrador('2026-11-30', { lineas: [linea(999)] }, 'presupuesto').id); // presupuesto: no cuenta
  return e;
}

test('libro de emitidas: solo facturas y rectificativas del rango, rectificativa en negativo, totales exactos', () => {
  const { db } = datos();
  const { desde, hasta } = informes.rango(2026, 4);
  assert.deepEqual([desde, hasta], ['2026-10-01', '2026-12-31']);
  const libro = informes.libroEmitidas(db, { desde, hasta });
  assert.deepEqual(libro.filas.map((f) => f.numero), ['F2026-0002', 'F2026-0003', 'F2026-0004', 'F2026-0005', 'F2026-0006', 'F2026-0007', 'F2026-0008', 'R2026-0001']);
  const r = libro.filas.at(-1);
  assert.deepEqual([r.base_21, r.cuota_21, r.retencion, r.total], [-10000, -2100, -1500, -10600]);
  const b = libro.filas[1]; // multitipo, sin IRPF
  assert.deepEqual([b.base_10, b.cuota_10, b.base_4, b.cuota_4, b.total], [20000, 2000, 5000, 200, 27200]);
  assert.equal(libro.filas[2].cuota_re, 520);
  assert.equal(libro.filas[3].base_0, 30000); // exenta
  // los totales coinciden con la suma manual de cada columna y con los importes de los documentos
  assert.deepEqual(libro.totales, {
    base_21: 10000, cuota_21: 2100, base_10: 20000, cuota_10: 2000, base_4: 5000, cuota_4: 200, base_0: 180000,
    cuota_re: 520, retencion: 1500 + 0 + 1500 + 4500 + 6000 + 7500 + 9000 - 1500, total: libro.filas.reduce((s, f) => s + f.total, 0),
  });
  const delBd = db.prepare("SELECT SUM(total) AS t FROM documentos WHERE tipo IN ('factura','rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?").get(desde, hasta).t;
  assert.equal(libro.totales.total, delBd);
  assert.throws(() => informes.libroEmitidas(db, { desde: '2026-12-01', hasta: '2026-01-01' }), /rango/);
});

test('resumen trimestral 303: bases y cuotas por tipo, recargo y operaciones sin IVA por separado', () => {
  const { db } = datos();
  const r = informes.resumenTrimestral(db, { anio: 2026, trimestre: 4 });
  assert.equal(r.documentos, 8);
  assert.deepEqual(r.modelo303.iva, { 21: { base: 10000, cuota: 2100 }, 10: { base: 20000, cuota: 2000 }, 4: { base: 5000, cuota: 200 } });
  assert.deepEqual([r.modelo303.recargo_equivalencia, r.modelo303.cuota_total], [520, 2100 + 2000 + 200 + 520]);
  assert.deepEqual([r.modelo303.exentas, r.modelo303.intracomunitarias, r.modelo303.exportaciones, r.modelo303.inversion_sujeto_pasivo, r.modelo303.no_sujetas],
    [30000, 40000, 50000, 60000, 0]);
});

test('modelo 130: ingresos y retenciones acumulados desde el 1 de enero hasta el fin del trimestre', () => {
  const { db } = datos();
  const q4 = informes.resumenTrimestral(db, { anio: 2026, trimestre: 4 }).modelo130;
  assert.deepEqual([q4.ingresos_acumulados, q4.retenciones_acumuladas], [225000, 30000]); // incluye el 3T; excluye 2027
  assert.match(q4.aviso, /gastos/);
  const q3 = informes.resumenTrimestral(db, { anio: 2026, trimestre: 3 });
  assert.deepEqual([q3.modelo130.ingresos_acumulados, q3.modelo303.iva[21].base], [10000, 10000]);
  const q1 = informes.resumenTrimestral(db, { anio: 2027, trimestre: 1 });
  assert.deepEqual([q1.documentos, q1.modelo130.ingresos_acumulados], [1, 10000]); // el acumulado de 2027 no arrastra 2026
  assert.throws(() => informes.resumenTrimestral(db, { anio: 2026, trimestre: 5 }), /trimestre/);
});

test('rangos: trimestre, año completo y validación', () => {
  assert.deepEqual(informes.rango(2026, 0), { desde: '2026-01-01', hasta: '2026-12-31' });
  assert.deepEqual(informes.rango(2028, 1), { desde: '2028-01-01', hasta: '2028-03-31' });
  assert.deepEqual(informes.rango(2026, 2), { desde: '2026-04-01', hasta: '2026-06-30' });
  assert.throws(() => informes.rango(1990, 1), /año/);
});

test('CSV: ; como separador, coma decimal, BOM UTF-8 y sin inyección de fórmulas', () => {
  const { db } = datos();
  const libro = informes.libroEmitidas(db, informes.rango(2026, 4));
  const ruta = path.join(os.tmpdir(), `libro-${process.pid}.csv`);
  excel.exportarLibroCsv(libro, ruta);
  const bytes = fs.readFileSync(ruta);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  const lineas = bytes.toString('utf8').slice(1).trimEnd().split('\r\n');
  assert.equal(lineas.length, 1 + 8 + 1);
  assert.match(lineas[0], /^Fecha;Número;Cliente;NIF;Base 21 %;/);
  const cols = lineas[1].split(';');
  assert.deepEqual([cols[0], cols[1], cols[4], cols[5]], ['05/10/2026', 'F2026-0002', '100,00', '21,00']);
  assert.ok(lineas.at(-2).includes(';-100,00;-21,00;'), 'la rectificativa sale en negativo con coma decimal');
  assert.ok(lineas[3].includes(";'=Comercio RE;"), 'un nombre que empieza por = se neutraliza');
  assert.ok(lineas.at(-1).includes(';TOTAL;'));
  fs.unlinkSync(ruta);
});

test('XLSX: importes como números, fechas como fechas y fila de totales', async () => {
  const { db } = datos();
  const libro = informes.libroEmitidas(db, informes.rango(2026, 4));
  const ruta = path.join(os.tmpdir(), `libro-${process.pid}.xlsx`);
  await excel.exportarLibroXlsx(libro, ruta);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(ruta);
  const h = wb.worksheets[0];
  assert.equal(h.rowCount, 1 + 8 + 1);
  assert.deepEqual([h.getCell('B2').value, h.getCell('E2').value, h.getCell('F2').value], ['F2026-0002', 100, 21]);
  assert.ok(h.getCell('A2').value instanceof Date);
  assert.equal(h.getCell('E9').value, -100); // rectificativa
  assert.equal(h.getCell('C10').value, 'TOTAL');
  assert.equal(h.getCell('N10').value, libro.totales.total / 100);
  fs.unlinkSync(ruta);
});

test('guardarTrimestre deja el libro y un PDF por factura en una carpeta', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'facto-trimestre-'));
  const e = entorno();
  e.emitir('2026-09-30'); // otro trimestre
  e.emitir('2026-10-01');
  e.emitir('2026-12-31');
  const r = await require('../src/informes').guardarTrimestre(e.db, { anio: 2026, trimestre: 4 }, dir, async () => Buffer.from('%PDF'));
  assert.equal(r.documentos, 2);
  assert.deepEqual(fs.readdirSync(r.carpeta).sort(), ['F2026-0002 - Empresa SL.pdf', 'F2026-0003 - Empresa SL.pdf', 'Libro de facturas emitidas 4T 2026.xlsx']);
  await assert.rejects(require('../src/informes').guardarTrimestre(e.db, { anio: 2025, trimestre: 1 }, dir, async () => ''), /No hay facturas/);
});
