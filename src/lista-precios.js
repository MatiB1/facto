const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { SaxesParser } = require('saxes');
const productos = require('./productos');
const config = require('./config');
const clientes = require('./clientes');
const { textoCelda } = require('./excel');
const { proponer, proponerHoja, firma, normal, numero, palabras } = require('./columnas-lista');

// Las dos lecturas devuelven las hojas del archivo como [{ nombre, filas }], con la misma rejilla: filas (índice 0 = fila 1) de números, textos o '' si la celda está vacía.
// Los porcentajes salen ya en % (0,6 → 60) para que el análisis no dependa del formato.
const enPorcentaje = (v) => Math.round(v * 1e8) / 1e6;

async function hojasXlsx(ruta) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(ruta);
  return libro.worksheets.map((hoja) => ({ nombre: hoja.name, filas: rejillaXlsx(hoja) }));
}

function rejillaXlsx(hoja) {
  const filas = [];
  hoja.eachRow((fila, n) => {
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

async function hojasOds(ruta) {
  const zip = await JSZip.loadAsync(fs.readFileSync(ruta));
  const xml = await zip.file('content.xml')?.async('string');
  if (!xml) throw new Error('El archivo .ods no tiene contenido.');
  const hojas = [];
  let filas;
  // Las colas de filas y celdas vacías llegan como un solo elemento repetido miles de veces: solo se expanden si detrás hay datos.
  let nivel = 0, filasVacias = 0, fila = null, repetirFila = 1, celdasVacias = 0, celda = null, enParrafo = false, notas = 0;
  const parser = new SaxesParser();
  parser.on('opentag', ({ name, attributes: a }) => {
    if (name === 'table:table' && ++nivel === 1) {
      filas = []; filasVacias = 0;
      hojas.push({ nombre: a['table:name'] ?? '', filas });
    }
    if (nivel !== 1) return; // fuera de una hoja, o en una tabla dentro de una celda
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
    if (nivel === 1 && enParrafo && !notas) celda.parrafos[celda.parrafos.length - 1] += t;
  });
  parser.on('closetag', ({ name }) => {
    if (name === 'table:table') { nivel--; return; }
    if (nivel !== 1) return;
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
  return hojas;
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
const CAMPOS = ['descripcion', 'codigo', 'precio', 'coste', 'margen', 'proveedor', 'familia', 'envase'];

const claveDe = (p) => [p.codigo, p.descripcion, p.proveedor].map(normal).join('\n');
const conMargen = (coste, margen) => Math.round(coste * (100 + margen) / 100);
const mismaDescripcion = (p, e) => normal(e.descripcion) === normal(p.descripcion);

// Emparejado con productos existentes; cada existente se usa una vez como mucho.
const REGLAS = [
  // El mismo código en otro proveedor es otro producto.
  (p, e) => p.codigo !== '' && normal(e.codigo) === normal(p.codigo) && (e.proveedor === '' || normal(e.proveedor) === normal(p.proveedor)),
  (p, e) => mismaDescripcion(p, e) && normal(e.proveedor) === normal(p.proveedor),
  // Adopta los productos creados a mano.
  (p, e) => mismaDescripcion(p, e) && e.proveedor === '' && e.coste === null,
];
// Si la lista no dice el proveedor, basta la descripción o el código, siempre que solo haya un producto así.
const REGLAS_SIN_PROVEEDOR = [mismaDescripcion, (p, e) => p.codigo !== '' && normal(e.codigo) === normal(p.codigo)];

function emparejar(leidos, existentes, { conProveedor, claves, enlaces }) {
  const libres = new Set(existentes);
  const pareja = new Map();
  const unir = (p, e) => { if (e && libres.has(e) && !pareja.has(p)) { pareja.set(p, e); libres.delete(e); } };
  const porId = new Map(existentes.map((e) => [e.id, e]));
  for (const p of leidos) unir(p, porId.get(enlaces[claveDe(p)] ?? claves.get(claveDe(p))));
  // Por pasadas: una regla más fuerte gana aunque su fila venga después.
  for (const regla of REGLAS) for (const p of leidos) if (!pareja.has(p)) unir(p, [...libres].find((e) => regla(p, e)));
  if (!conProveedor) {
    for (const regla of REGLAS_SIN_PROVEEDOR) {
      for (const p of leidos) {
        if (pareja.has(p)) continue;
        const iguales = existentes.filter((e) => regla(p, e));
        if (iguales.length === 1) unir(p, iguales[0]);
      }
    }
  }
  return { pareja, libres };
}

// «Jabón lavavaj. máquina» → «JABÓN LAVAVAJILLAS MAQUINA»: cada palabra del nombre corto empieza una del largo y las cifras son las mismas.
// Solo si hay un único candidato, y solo como sugerencia: decide el usuario.
function parecido(p, candidatos) {
  const a = palabras(p.descripcion);
  const cifras = (l) => l.filter((x) => /\d/.test(x)).sort().join(' ');
  const cabe = (corto, largo) => corto.every((x) => largo.some((y) => (x.length >= 3 ? y.startsWith(x) : y === x)));
  const buenos = candidatos.filter(({ b }) => a.length > 1 && b.length > 1 && cifras(a) === cifras(b) && (cabe(a, b) || cabe(b, a)));
  return buenos.length === 1 ? buenos[0].e.id : null;
}

// Un campo que la lista no trae conserva lo que ya tenía el producto.
function fusionar(p, e, col, hayFamilias) {
  const m = { ...p, id: e.id, tipo_iva: e.tipo_iva };
  if (!('codigo' in col)) m.codigo = e.codigo;
  if (!('proveedor' in col)) m.proveedor = e.proveedor;
  if (!('envase' in col)) Object.assign(m, { envase: e.envase, unidad: e.unidad });
  if (!hayFamilias) m.familia = e.familia;
  if ('precio' in col) {
    if (!('coste' in col)) m.coste = e.coste;
    if (!('margen' in col)) m.margen_pct = m.precio === e.precio && m.coste === e.coste ? e.margen_pct : null; // el margen viejo ya no cuadraría
  } else if (!('margen' in col) && e.margen_pct !== null) {
    m.margen_pct = e.margen_pct;
    m.precio = conMargen(m.coste, e.margen_pct);
  }
  return m;
}

async function leerHojas(ruta) {
  const ext = path.extname(ruta).toLowerCase();
  if (ext !== '.xlsx' && ext !== '.ods') throw new Error('Formato no admitido: elige un archivo .xlsx u .ods.');
  const hojas = ext === '.ods' ? await hojasOds(ruta) : await hojasXlsx(ruta);
  if (!hojas.length) throw new Error('El archivo no tiene ninguna hoja.');
  return hojas;
}

// Columnas elegidas la última vez en la lista general y en la de cada cliente: { [cliente o 'general']: { hoja, firma, columnas } }.
const recordadas = (db) => config.leer(db, 'columnas_listas') ?? {};

function proponerHojas(db, hojas, clienteId) {
  const cliente = clienteId ? clientes.obtener(db, clienteId) : null;
  if (clienteId && !cliente) throw new Error('El cliente no existe.');
  const op = { cliente: cliente?.nombre, guardado: recordadas(db)[clienteId ?? 'general'] };
  const conPropuesta = hojas.map((h) => ({ ...h, ...proponer(h.filas, op) }));
  return { hoja: proponerHoja(conPropuesta, op), hojas: conPropuesta };
}

// Lo que necesita la pantalla para enseñar (y corregir) las columnas: las primeras filas de cada hoja y la propuesta.
async function leerLista(db, ruta, clienteId = null) {
  const r = proponerHojas(db, await leerHojas(ruta), clienteId);
  return { archivo: path.basename(ruta), hoja: r.hoja, hojas: r.hojas.map((h) => ({ ...h, filas: h.filas.slice(0, 60) })) };
}

function validarMapeo(m, hojas) {
  const entero = (v) => Number.isInteger(v) && v >= 0;
  if (!hojas[m.hoja]) throw new Error('Elige la hoja que quieres importar.');
  const columnas = Object.fromEntries(CAMPOS.filter((k) => entero(m.columnas?.[k])).map((k) => [k, m.columnas[k]]));
  if (!('descripcion' in columnas)) throw new Error('Indica qué columna es la descripción.');
  if (!('precio' in columnas) && !('coste' in columnas)) throw new Error('Indica qué columna es el precio o el coste (neto).');
  if (!entero(m.cabecera)) throw new Error('Indica en qué fila empiezan los productos.');
  return { hoja: m.hoja, cabecera: m.cabecera, columnas };
}

// Analiza una lista de precios (.xlsx u .ods) y, con aplicar, la guarda en una transacción.
// Sin clienteId actualiza el catálogo general. Con él, la lista son los precios de ese cliente: sustituye a la anterior y lo que falte se crea como producto suyo.
// Los productos propios de otros clientes no cuentan: ni se emparejan, ni se actualizan, ni se sugieren.
// mapeo: { hoja, cabecera, columnas } (sin él, la propuesta automática). enlaces: { clave de la fila: id de producto } que ha indicado el usuario.
async function importarProductos(db, ruta, { aplicar = false, mapeo, clienteId = null, enlaces = {} } = {}) {
  const hojas = await leerHojas(ruta);
  if (!mapeo) {
    const r = proponerHojas(db, hojas, clienteId);
    mapeo = { ...r.hojas[r.hoja], hoja: r.hoja };
  }
  const { hoja, cabecera, columnas: col } = validarMapeo(mapeo, hojas);
  const { nombre, filas } = hojas[hoja];
  const principal = 'precio' in col ? 'precio' : 'coste';

  const resumen = { archivo: path.basename(ruta), leidos: 0, crear: 0, actualizar: 0, sinCambios: 0, familias: [], cambiosPrecio: [], rechazadas: [], duplicados: [], sinPareja: [] };
  const leidos = [];
  const vistos = new Set();
  let familia = '';
  filas.slice(cabecera).forEach((f, i) => {
    const fila = cabecera + i + 1;
    const celda = (campo) => (campo in col ? f[col[campo]] ?? '' : '');
    const texto = (campo) => String(celda(campo)).trim();
    const descripcion = texto('descripcion');
    if (!descripcion) return;
    // Las filas de familia son títulos sin neto.
    if (texto(principal) === '' || numero(celda(principal)) === 0) {
      familia = descripcion;
      if (!resumen.familias.includes(familia)) resumen.familias.push(familia);
      return;
    }
    const rechazar = (motivo) => { resumen.rechazadas.push({ fila, descripcion, motivo }); };
    const importe = numero(celda(principal));
    const margen = texto('margen') === '' ? 0 : numero(celda('margen'));
    if (!(importe >= 0)) return rechazar(principal === 'precio' ? 'El precio no es un importe válido.' : 'El neto no es un importe válido.');
    if (!(margen >= 0 && margen <= 1000)) return rechazar('El beneficio debe estar entre 0 y 1000 %.');
    const neto = Math.round(numero(celda('coste')) * 100);
    const precios = principal === 'precio'
      ? { precio: Math.round(importe * 100), coste: neto >= 0 ? neto : null, margen_pct: texto('margen') === '' ? null : margen }
      : { precio: conMargen(neto, margen), coste: neto, margen_pct: margen };
    const { envase, unidad } = leerEnvase(texto('envase').slice(0, 100));
    let p;
    try {
      p = productos.validar({ descripcion, codigo: texto('codigo'), proveedor: texto('proveedor'), familia: texto('familia') || familia, envase, unidad, ...precios, tipo_iva: 21 });
    } catch (e) {
      return rechazar(e.message);
    }
    const clave = claveDe(p);
    if (vistos.has(clave)) return void resumen.duplicados.push({ fila, descripcion });
    vistos.add(clave);
    leidos.push(p);
  });
  resumen.leidos = leidos.length;
  if (aplicar && !leidos.length) throw new Error('No hay ningún producto que importar con esas columnas.');

  const anteriores = clienteId ? clientes.precios(db, clienteId) : [];
  const suyos = new Set(anteriores.map((a) => a.producto_id));
  const existentes = productos.listar(db).filter((e) => e.cliente_id === null || e.cliente_id === clienteId || suyos.has(e.id));
  const { pareja, libres } = emparejar(leidos, existentes, { conProveedor: 'proveedor' in col, claves: new Map(anteriores.map((a) => [a.clave_lista, a.producto_id])), enlaces });
  const sinEnlazar = leidos.find((p) => enlaces[claveDe(p)] && pareja.get(p)?.id !== enlaces[claveDe(p)]);
  if (sinEnlazar) throw new Error(`«${sinEnlazar.descripcion}»: el producto elegido ya no existe o ya corresponde a otra fila de la lista.`);
  const recordar = () => {
    if (cabecera) config.escribir(db, 'columnas_listas', { ...recordadas(db), [clienteId ?? 'general']: { hoja: nombre, firma: firma(filas[cabecera - 1] ?? []), columnas: col } });
  };

  if (clienteId) {
    const antes = new Map(anteriores.map((a) => [a.producto_id, a.precio]));
    const candidatos = [...libres].map((e) => ({ e, b: palabras(e.descripcion) }));
    resumen.precios = leidos.filter((p) => pareja.has(p)).map((p) => ({ descripcion: p.descripcion, producto: pareja.get(p).descripcion, general: pareja.get(p).cliente_id ? null : pareja.get(p).precio, precio: p.precio }));
    resumen.nuevos = leidos.filter((p) => !pareja.has(p)).map((p) => ({ clave: claveDe(p), descripcion: p.descripcion, precio: p.precio, sugerido: parecido(p, candidatos) }));
    resumen.libres = [...libres].map(({ id, descripcion, codigo, proveedor }) => ({ id, descripcion, codigo, proveedor }));
    resumen.crear = resumen.nuevos.length;
    for (const [p, e] of pareja) {
      const previo = antes.get(e.id);
      if (previo !== undefined && previo !== p.precio) resumen.cambiosPrecio.push({ descripcion: p.descripcion, antes: previo, despues: p.precio });
      antes.delete(e.id);
    }
    resumen.quitados = anteriores.filter((a) => antes.has(a.producto_id)).map((a) => a.descripcion);
    if (aplicar) {
      db.transaction(() => {
        db.prepare('DELETE FROM precios_cliente WHERE cliente_id = ?').run(clienteId);
        const insertar = db.prepare('INSERT INTO precios_cliente (cliente_id, producto_id, precio, clave_lista) VALUES (?, ?, ?, ?)');
        const actualizar = db.prepare('UPDATE productos SET precio = ?, coste = COALESCE(?, coste), margen_pct = ? WHERE id = ? AND cliente_id = ?'); // solo sus productos; los generales no se tocan
        for (const p of leidos) {
          const e = pareja.get(p) ?? productos.guardar(db, { ...p, cliente_id: clienteId });
          actualizar.run(p.precio, p.coste, p.margen_pct, e.id, clienteId);
          insertar.run(clienteId, e.id, p.precio, claveDe(p));
        }
        recordar();
      })();
    }
    return resumen;
  }

  const cambios = [];
  for (const p of leidos) {
    const e = pareja.get(p);
    if (!e) { resumen.crear++; cambios.push(p); continue; }
    const m = fusionar(p, e, col, 'familia' in col || resumen.familias.length > 0);
    if (COMPARADOS.every((k) => e[k] === m[k])) { resumen.sinCambios++; continue; }
    resumen.actualizar++;
    if (e.precio !== m.precio) resumen.cambiosPrecio.push({ descripcion: m.descripcion, antes: e.precio, despues: m.precio });
    cambios.push(m);
  }
  resumen.sinPareja = [...libres].filter((e) => e.precio === 0 && e.coste === null).map(({ id, descripcion }) => ({ id, descripcion }));
  if (aplicar) db.transaction(() => { cambios.forEach((p) => productos.guardar(db, p)); recordar(); })();
  return resumen;
}

module.exports = { importarProductos, leerLista, leerEnvase };
