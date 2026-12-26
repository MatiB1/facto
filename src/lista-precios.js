const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { SaxesParser } = require('saxes');
const productos = require('./productos');
const { sinAcentos, textoCelda } = require('./excel');

// Las dos lecturas devuelven la misma rejilla: filas (índice 0 = fila 1) de números, textos o '' si la celda está vacía.
// Los porcentajes salen ya en % (0,6 → 60) para que el análisis no dependa del formato.
const enPorcentaje = (v) => Math.round(v * 1e8) / 1e6;

async function rejillaXlsx(ruta) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  const filas = [];
  libro.worksheets[0]?.eachRow((fila, n) => {
    const valores = [];
    fila.eachCell((celda, c) => {
      let v = celda.value;
      if (v && typeof v === 'object' && 'result' in v) v = v.result;
      valores[c - 1] = typeof v === 'number' ? (String(celda.numFmt ?? '').includes('%') ? enPorcentaje(v) : v) : textoCelda(v);
    });
    filas[n - 1] = Array.from(valores, (v) => v ?? '');
  });
  return Array.from(filas, (f) => f ?? []);
}

async function rejillaOds(ruta) {
  const zip = await JSZip.loadAsync(fs.readFileSync(ruta));
  const xml = await zip.file('content.xml')?.async('string');
  if (!xml) throw new Error('El archivo .ods no tiene contenido.');
  const filas = [];
  // Las colas de filas y celdas vacías llegan como un solo elemento repetido miles de veces: solo se expanden si detrás hay datos.
  let tablas = 0, filasVacias = 0, fila = null, repetirFila = 1, celdasVacias = 0, celda = null, enParrafo = false, notas = 0;
  const parser = new SaxesParser();
  parser.on('opentag', ({ name, attributes: a }) => {
    if (name === 'table:table') tablas++;
    if (tablas !== 1) return;
    if (name === 'table:table-row') {
      fila = []; celdasVacias = 0; repetirFila = Number(a['table:number-rows-repeated'] ?? 1);
    } else if (name === 'table:table-cell' || name === 'table:covered-table-cell') {
      const tipo = a['office:value-type'];
      celda = {
        repetir: Number(a['table:number-columns-repeated'] ?? 1), parrafos: [],
        numero: ['float', 'percentage', 'currency'].includes(tipo) ? Number(a['office:value']) : NaN, porcentaje: tipo === 'percentage',
      };
    } else if (name === 'office:annotation') notas++;
    else if (celda && !notas && name === 'text:p') { enParrafo = true; celda.parrafos.push(''); }
    else if (enParrafo && !notas && name === 'text:s') celda.parrafos[celda.parrafos.length - 1] += ' '.repeat(Number(a['text:c'] ?? 1));
  });
  parser.on('text', (t) => {
    if (tablas === 1 && enParrafo && !notas) celda.parrafos[celda.parrafos.length - 1] += t;
  });
  parser.on('closetag', ({ name }) => {
    if (name === 'table:table') tablas++; // cualquier tabla posterior queda fuera
    if (tablas !== 1) return;
    if (name === 'office:annotation') notas--;
    else if (name === 'text:p') enParrafo = false;
    else if (name === 'table:table-cell' || name === 'table:covered-table-cell') {
      const valor = Number.isNaN(celda.numero) ? celda.parrafos.join('\n').trim() : celda.porcentaje ? enPorcentaje(celda.numero) : celda.numero;
      if (valor === '') celdasVacias += celda.repetir;
      else {
        for (; celdasVacias > 0; celdasVacias--) fila.push('');
        for (let i = 0; i < celda.repetir; i++) fila.push(valor);
      }
      celda = null;
    } else if (name === 'table:table-row') {
      if (!fila.length) filasVacias += repetirFila;
      else {
        for (; filasVacias > 0; filasVacias--) filas.push([]);
        for (let i = 0; i < repetirFila; i++) filas.push([...fila]);
      }
    }
  });
  parser.write(xml).close();
  return filas;
}

const CAMPOS = {
  fabrica: 'proveedor', proveedor: 'proveedor', cod: 'codigo', codigo: 'codigo', descripcion: 'descripcion',
  cantidad: 'envase', envase: 'envase', neto: 'coste', coste: 'coste', bnf: 'margen', beneficio: 'margen', margen: 'margen',
};

const normal = (v) => sinAcentos(v).replace(/\s+/g, ' ');

// Número o texto con coma decimal ('8,20 €', '1.234,50'); vacío o ilegible → NaN.
function numero(v) {
  if (typeof v === 'number') return v;
  const s = String(v).replace(/[€%\s]/g, '');
  return s === '' ? NaN : Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
}

// [cómo lo escribe el proveedor, cómo se muestra (singular plural), unidad de medida del producto]
const MEDIDAS = [
  ['l lt lts litro litros', 'l.', 'l.'], ['ml', 'ml', 'l.'], ['cl', 'cl', 'l.'],
  ['k kg kilo kilos', 'kg', 'kg'], ['g gr grs gramo gramos', 'g', 'kg'],
  ['u un ud uds und uni unid unids unidad unidades', 'ud.', 'ud.'],
  ['rollo rollos', 'rollo rollos', 'ud.'], ['bote botes', 'bote botes', 'ud.'], ['par pares', 'par pares', 'ud.'],
  ['paño paños', 'paño paños', 'ud.'], ['cubo cubos', 'cubo cubos', 'ud.'], ['m metro metros', 'm', 'ud.'],
].map(([palabras, forma, unidad]) => ({ palabras: palabras.split(' '), forma: forma.split(' '), unidad }));

// '250UNID' → { envase: '250 ud.', unidad: 'ud.' }; '12L' → '12 l.'; '80U APROX' → '80 ud. aprox'. Lo que no se reconoce queda tal cual.
function leerEnvase(texto) {
  const t = String(texto).trim().replace(/\s+/g, ' ');
  const m = t.match(/^(\d+(?:[.,]\d+)*) ?([a-zñ]+)\.?(.*)$/i);
  const medida = m && MEDIDAS.find((x) => x.palabras.includes(m[2].toLowerCase()));
  if (!medida) return { envase: t, unidad: 'ud.' };
  const forma = medida.forma[m[1] === '1' ? 0 : medida.forma.length - 1];
  return { envase: [m[1], forma, m[3].trim().toLowerCase()].filter(Boolean).join(' '), unidad: medida.unidad };
}

const COMPARADOS = ['descripcion', 'codigo', 'proveedor', 'familia', 'envase', 'unidad', 'coste', 'margen_pct', 'precio'];

// Emparejado con productos existentes; cada existente se usa una vez como mucho.
const REGLAS = [
  // El mismo código en otro proveedor es otro producto.
  (p, e) => p.codigo !== '' && normal(e.codigo) === normal(p.codigo) && (e.proveedor === '' || normal(e.proveedor) === normal(p.proveedor)),
  (p, e) => normal(e.descripcion) === normal(p.descripcion) && normal(e.proveedor) === normal(p.proveedor),
  // Adopta los productos creados a mano.
  (p, e) => normal(e.descripcion) === normal(p.descripcion) && e.proveedor === '' && e.coste === null,
];

// Analiza una lista de precios de proveedor (.xlsx u .ods) y, con aplicar, la vuelca al catálogo en una transacción.
async function importarProductos(db, ruta, { aplicar = false } = {}) {
  const ext = path.extname(ruta).toLowerCase();
  if (ext !== '.xlsx' && ext !== '.ods') throw new Error('Formato no admitido: elige un archivo .xlsx u .ods.');
  const filas = ext === '.ods' ? await rejillaOds(ruta) : await rejillaXlsx(ruta);

  const inicio = filas.slice(0, 30).findIndex((f) => f.some((v) => normal(v) === 'descripcion'));
  if (inicio < 0) throw new Error('No se encuentra la columna "Descripción" en las 30 primeras filas.');
  const col = {};
  filas[inicio].forEach((v, i) => {
    const campo = CAMPOS[normal(v)];
    if (campo && !(campo in col)) col[campo] = i;
  });
  if (!('coste' in col)) throw new Error('No se encuentra la columna "Neto".');

  const resumen = { archivo: path.basename(ruta), crear: 0, actualizar: 0, sinCambios: 0, familias: [], cambiosPrecio: [], rechazadas: [], duplicados: [], sinPareja: [] };
  const leidos = [];
  const vistos = new Set();
  let familia = '';
  filas.slice(inicio + 1).forEach((f, i) => {
    const fila = inicio + i + 2;
    const celda = (campo) => (campo in col ? f[col[campo]] ?? '' : '');
    const texto = (campo) => String(celda(campo)).trim();
    const descripcion = texto('descripcion');
    if (!descripcion) return;
    // Las filas de familia son títulos sin neto.
    if (texto('coste') === '' || numero(celda('coste')) === 0) {
      familia = descripcion;
      if (!resumen.familias.includes(familia)) resumen.familias.push(familia);
      return;
    }
    const rechazar = (motivo) => { resumen.rechazadas.push({ fila, descripcion, motivo }); };
    const neto = numero(celda('coste'));
    const margen = texto('margen') === '' ? 0 : numero(celda('margen'));
    if (!(neto >= 0)) return rechazar('El neto no es un importe válido.');
    if (!(margen >= 0 && margen <= 1000)) return rechazar('El beneficio debe estar entre 0 y 1000 %.');
    const coste = Math.round(neto * 100);
    const { envase, unidad } = leerEnvase(texto('envase').slice(0, 100));
    let p;
    try {
      p = productos.validar({
        descripcion, codigo: texto('codigo'), proveedor: texto('proveedor'), familia, envase, unidad,
        coste, margen_pct: margen, precio: Math.round(coste * (100 + margen) / 100), tipo_iva: 21,
      });
    } catch (e) {
      return rechazar(e.message);
    }
    const clave = [p.codigo, p.descripcion, p.proveedor].map(normal).join('\n');
    if (vistos.has(clave)) return void resumen.duplicados.push({ fila, descripcion });
    vistos.add(clave);
    leidos.push(p);
  });

  const libres = new Set(productos.listar(db));
  const pareja = new Map();
  // Por pasadas: una regla más fuerte gana aunque su fila venga después.
  for (const regla of REGLAS) {
    for (const p of leidos) {
      if (pareja.has(p)) continue;
      const e = [...libres].find((x) => regla(p, x));
      if (e) { pareja.set(p, e); libres.delete(e); }
    }
  }

  const cambios = [];
  for (const p of leidos) {
    const e = pareja.get(p);
    if (!e) { resumen.crear++; cambios.push(p); continue; }
    if (COMPARADOS.every((k) => e[k] === p[k])) { resumen.sinCambios++; continue; }
    resumen.actualizar++;
    if (e.precio !== p.precio) resumen.cambiosPrecio.push({ descripcion: p.descripcion, antes: e.precio, despues: p.precio });
    cambios.push({ ...p, id: e.id, tipo_iva: e.tipo_iva });
  }
  resumen.sinPareja = [...libres].filter((e) => e.precio === 0 && e.coste === null).map(({ id, descripcion }) => ({ id, descripcion }));
  if (aplicar) db.transaction(() => cambios.forEach((p) => productos.guardar(db, p)))();
  return resumen;
}

module.exports = { importarProductos, leerEnvase };
