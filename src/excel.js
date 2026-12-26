const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const ExcelJS = require('exceljs');
const clientes = require('./clientes');

const CABECERAS = ['Nombre', 'NIF', 'Dirección', 'CP', 'Población', 'Provincia', 'País', 'Email', 'Teléfono'];
const CAMPO_POR_CABECERA = {
  nombre: 'nombre', nif: 'nif', direccion: 'direccion', cp: 'cp', poblacion: 'poblacion',
  provincia: 'provincia', pais: 'pais', email: 'email', telefono: 'telefono',
};

const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// Una celda de exceljs puede ser texto, número, fecha, enlace (email), texto enriquecido o fórmula.
function textoCelda(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return textoCelda(v.result);
    if ('text' in v) return textoCelda(v.text);
    return '';
  }
  return String(v).trim();
}

// «CSV (delimitado por comas)» de Excel en español no es UTF-8 sino Windows-1252: sin esto se pierden tildes y eñes.
function textoCsv(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

async function leerHoja(ruta) {
  const libro = new ExcelJS.Workbook();
  if (path.extname(ruta).toLowerCase() === '.csv') {
    // Excel en español guarda CSV con ';'; se detecta por la primera línea.
    const texto = textoCsv(fs.readFileSync(ruta));
    const primera = texto.split(/\r?\n/)[0];
    const delimiter = primera.split(';').length > primera.split(',').length ? ';' : ',';
    await libro.csv.read(Readable.from([texto]), { parserOptions: { delimiter } });
  } else {
    await libro.xlsx.readFile(ruta);
  }
  return libro.worksheets[0];
}

function normalizarPais(p) {
  const s = sinAcentos(p);
  return s === '' || s === 'espana' ? 'ES' : p;
}

// Importa clientes válidos en una sola transacción. Devuelve { importados, rechazadas, duplicados }.
async function importarClientes(db, ruta) {
  const hoja = await leerHoja(ruta);
  if (!hoja) throw new Error('El archivo no tiene ninguna hoja.');

  const columnas = {}; // nº de columna -> campo
  hoja.getRow(1).eachCell((celda, n) => {
    const campo = CAMPO_POR_CABECERA[sinAcentos(textoCelda(celda.value))];
    if (campo) columnas[n] = campo;
  });
  if (!Object.values(columnas).includes('nombre')) throw new Error('No se encuentra la columna "Nombre" en la primera fila.');

  const existe = db.prepare("SELECT 1 FROM clientes WHERE pais = ? AND nif = ?");
  const vistos = new Set();
  const validos = [];
  const rechazadas = [];
  const duplicados = [];

  hoja.eachRow((fila, n) => {
    if (n === 1) return;
    const datos = {};
    for (const [col, campo] of Object.entries(columnas)) datos[campo] = textoCelda(fila.getCell(Number(col)).value);
    if (Object.values(datos).every((v) => !v)) return; // fila vacía
    datos.pais = normalizarPais(datos.pais ?? '');
    if (/^\d{4}$/.test(datos.cp ?? '')) datos.cp = datos.cp.padStart(5, '0'); // Excel pierde el 0 inicial de los CP numéricos
    let c;
    try {
      c = clientes.validar(datos);
    } catch (e) {
      rechazadas.push({ fila: n, nombre: datos.nombre ?? '', motivo: e.message });
      return;
    }
    if (c.nif) {
      const clave = `${c.pais}:${c.nif}`;
      if (vistos.has(clave) || existe.get(c.pais, c.nif)) {
        duplicados.push({ fila: n, nif: c.nif });
        return;
      }
      vistos.add(clave);
    }
    validos.push(c);
  });

  const insertar = db.prepare(`INSERT INTO clientes (${clientes.COLUMNAS.join(', ')}) VALUES (${clientes.COLUMNAS.map((k) => `@${k}`).join(', ')})`);
  db.transaction(() => validos.forEach((c) => insertar.run(c)))();
  return { importados: validos.length, rechazadas, duplicados };
}

async function plantillaClientes(ruta) {
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Clientes').addRow(CABECERAS);
  await libro.xlsx.writeFile(ruta);
}

module.exports = { importarClientes, plantillaClientes, sinAcentos, textoCelda };

// ---- Libro de facturas emitidas ----
const eurosTexto = (c) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`;
const fechaTexto = (iso) => iso.split('-').reverse().join('/');

async function exportarLibroXlsx(libro, ruta) {
  const wb = new ExcelJS.Workbook();
  const hoja = wb.addWorksheet('Facturas emitidas');
  hoja.columns = libro.columnas.map((c) => ({ header: c.titulo, key: c.id, width: c.tipo === 'euros' ? 16 : c.id === 'cliente' ? 32 : 14,
    style: c.tipo === 'euros' ? { numFmt: '#,##0.00' } : c.tipo === 'fecha' ? { numFmt: 'dd/mm/yyyy' } : {} }));
  hoja.getRow(1).font = { bold: true };
  const valor = (c, f) => (c.tipo === 'euros' ? f[c.id] / 100 : c.tipo === 'fecha' ? new Date(`${f[c.id]}T00:00:00Z`) : f[c.id]);
  for (const f of libro.filas) hoja.addRow(Object.fromEntries(libro.columnas.map((c) => [c.id, valor(c, f)])));
  const total = hoja.addRow({ cliente: 'TOTAL', ...Object.fromEntries(libro.columnas.filter((c) => c.tipo === 'euros').map((c) => [c.id, libro.totales[c.id] / 100])) });
  total.font = { bold: true };
  await wb.xlsx.writeFile(ruta);
}

// Una celda de texto que empiece por = + - @ la interpretaría Excel como fórmula (inyección CSV): se neutraliza con una comilla.
const celdaCsv = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// CSV para Excel en español: separador ';', coma decimal y BOM UTF-8.
function exportarLibroCsv(libro, ruta) {
  const linea = (celdas) => celdas.join(';');
  const filas = [linea(libro.columnas.map((c) => celdaCsv(c.titulo)))];
  for (const f of libro.filas) {
    filas.push(linea(libro.columnas.map((c) => (c.tipo === 'euros' ? eurosTexto(f[c.id]) : c.tipo === 'fecha' ? fechaTexto(f[c.id]) : celdaCsv(f[c.id])))));
  }
  filas.push(linea(libro.columnas.map((c) => (c.id === 'cliente' ? 'TOTAL' : c.tipo === 'euros' ? eurosTexto(libro.totales[c.id]) : ''))));
  fs.writeFileSync(ruta, `\uFEFF${filas.join('\r\n')}\r\n`, 'utf8');
}

module.exports.exportarLibroXlsx = exportarLibroXlsx;
module.exports.exportarLibroCsv = exportarLibroCsv;
