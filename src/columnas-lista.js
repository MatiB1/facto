// Deduce qué es cada columna de una lista de precios: primero por los títulos y, lo que falte, por el contenido.
const { sinAcentos } = require('./excel');

const FILAS_CABECERA = 30;
const FILAS_MUESTRA = 200;

const normal = (v) => sinAcentos(v).replace(/\s+/g, ' ');

// Número o texto con coma decimal ('8,20 €', '1.234,50', '3,50 €/ud'); vacío o ilegible → NaN.
function numero(v) {
  if (typeof v === 'number') return v;
  const s = String(v).replace(/\/.*$|€|%|\s|eur(os)?/gi, '');
  return s === '' ? NaN : Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
}

// En orden: «Código de producto» es un código y «Precio neto», un coste.
const TITULOS = [
  ['codigo', /\b(cod|codigo|ref|referencia|sku|ean)\b/],
  ['margen', /\b(bnf|beneficio|margen)\b/],
  ['coste', /\b(neto|coste|costo|compra)\b/],
  ['precio', /\b(precios?|pvp|p\.v\.p|tarifa|venta|importe|euros?)\b|€/],
  ['proveedor', /\b(fabrica|fabricante|proveedor|marca)\b/],
  ['familia', /\b(familia|categoria|seccion)\b/],
  ['descripcion', /\b(descripcion|productos?|articulos?|conceptos?|denominacion|nombre|detalle)\b/],
  ['envase', /\b(cantidad|envase|formato|presentacion|contenido|capacidad|medida|uds?|unidad(es)?)\b/],
];
const SIN_IVA = /(sin|\+|mas|no incl\w*\.?) ?(el )?iva|iva (no incl|aparte)/;
const CON_IVA = (t) => /\biva\b/.test(t) && !SIN_IVA.test(t); // Facto trabaja sin IVA: esas columnas nunca se proponen
const palabras = (v) => normal(v).split(/[^a-z0-9ñ]+/).filter(Boolean);

// «Bar Juan» o «Precio Juan» nombran al cliente «Bar Juan, S.L.»; «Precio» no nombra a nadie.
function nombraA(texto, cliente) {
  const propias = palabras(texto).filter((p) => !/^(precios?|pvp|tarifa|lista|cliente|hoja|de|del|para|sin|iva|sl|sa)$/.test(p));
  const nombre = palabras(cliente);
  return propias.some((p) => p.length >= 3) && propias.every((p) => nombre.includes(p));
}

// Títulos de una fila: { columnas, precios: todas las que parecen un precio, ignoradas }.
function leerTitulos(fila, cliente) {
  const columnas = {}, precios = [], ignoradas = [];
  let delCliente;
  fila.forEach((v, i) => {
    const t = normal(v);
    if (typeof v !== 'string' || !t || t.length > 40) return;
    if (CON_IVA(t) || /\btotal\b/.test(t)) return void ignoradas.push(i);
    const campo = TITULOS.find(([, re]) => re.test(t))?.[0];
    if (campo && campo !== 'precio') { if (!(campo in columnas)) columnas[campo] = i; } else if (cliente && nombraA(t, cliente)) delCliente ??= i;
    else if (campo) precios.push(i);
  });
  if (delCliente !== undefined) columnas.precio = delCliente;
  // Con neto y beneficio el precio se calcula: así es la lista general, que además trae columnas de «Precio por unidades».
  else if (precios.length && !('coste' in columnas && 'margen' in columnas)) {
    // Varias columnas de precio en la lista de un cliente: adivinar sería cobrarle mal, así que se pregunta.
    if (precios.length === 1 || !cliente) columnas.precio = precios[0];
  }
  return { columnas, precios, ignoradas };
}

// Lo que los títulos no dicen: la descripción es la columna de textos más largos; el precio, la única con números (o con decimales).
function deducirPorContenido(datos, columnas, ignoradas, dudaPrecio) {
  const ancho = Math.max(0, ...datos.map((f) => f.length));
  const libres = Array.from({ length: ancho }, (_, i) => i).filter((i) => !Object.values(columnas).includes(i) && !ignoradas.includes(i));
  const valores = (i) => datos.map((f) => f[i] ?? '').filter((v) => v !== '');
  if (!('descripcion' in columnas)) {
    const [mejor] = libres.map((i) => {
      const textos = valores(i).filter((v) => typeof v === 'string' && /[a-zñ]{3}/.test(normal(v)));
      return { i, letras: new Set(textos).size < 2 && datos.length > 2 ? 0 : textos.join('').length };
    }).sort((a, b) => b.letras - a.letras);
    if (mejor?.letras > 0) columnas.descripcion = mejor.i;
  }
  if (!('descripcion' in columnas) || 'precio' in columnas || 'coste' in columnas || dudaPrecio) return;
  const conNumeros = libres.filter((i) => i !== columnas.descripcion).map((i) => ({ i, todos: valores(i), nums: valores(i).map(numero).filter((n) => n > 0) }))
    .filter(({ todos, nums }) => nums.length && nums.length >= todos.length * 0.6);
  const conDecimales = conNumeros.filter(({ nums }) => nums.some((n) => !Number.isInteger(n)));
  const unica = conNumeros.length === 1 ? conNumeros[0] : conDecimales.length === 1 ? conDecimales[0] : null;
  if (unica) columnas.precio = unica.i;
}

const utilizable = (c) => 'descripcion' in c && ('precio' in c || 'coste' in c);
const firma = (fila) => JSON.stringify(Array.from(fila, normal));

// Propuesta para una hoja: { cabecera: los productos empiezan después de esta fila (0 = desde el principio), columnas, segura }.
// segura: se ha entendido por los títulos (o es una lista ya importada antes) y no hace falta preguntar.
function proponer(filas, { cliente = '', guardado = null } = {}) {
  const primeras = filas.slice(0, FILAS_CABECERA);
  const conocida = guardado ? primeras.findIndex((f) => f.length && firma(f) === guardado.firma) : -1;
  if (conocida >= 0) return { cabecera: conocida + 1, columnas: guardado.columnas, segura: true };

  let mejor = { n: 0, i: -1, titulos: { columnas: {}, precios: [], ignoradas: [] } };
  primeras.forEach((f, i) => {
    const titulos = leerTitulos(f, cliente);
    const n = Object.keys(titulos.columnas).length + (titulos.precios.length > 0 && !('precio' in titulos.columnas) ? 1 : 0);
    if (n > mejor.n && (n > 1 || 'descripcion' in titulos.columnas)) mejor = { n, i, titulos };
  });
  // Un solo título reconocido puede ser un producto («Detalle de Navidad»): solo cuenta si no lleva números al lado.
  if (mejor.n === 1 && filas[mejor.i].some((v) => numero(v) > 0)) mejor = { n: 0, i: -1, titulos: { columnas: {}, precios: [], ignoradas: [] } };
  const { columnas, precios, ignoradas } = mejor.titulos;
  const segura = utilizable(columnas);
  const datos = filas.slice(mejor.i + 1).filter((f) => f.length).slice(0, FILAS_MUESTRA);
  if (!segura) deducirPorContenido(datos, columnas, ignoradas, precios.length > 1);
  let cabecera = mejor.i + 1;
  if (mejor.i < 0 && utilizable(columnas)) { // sin títulos reconocibles: empieza en la primera fila con descripción y precio
    cabecera = Math.max(0, filas.findIndex((f) => String(f[columnas.descripcion] ?? '') && numero(f[columnas.precio] ?? '') > 0));
  }
  return { cabecera, columnas, segura };
}

// Hoja que toca: la recordada, la que se llama como el cliente, o la única que se entiende. null = que elija el usuario.
function proponerHoja(hojas, { cliente = '', guardado = null } = {}) {
  const buscar = (fn) => { const i = hojas.findIndex(fn); return i < 0 ? null : i; };
  const recordada = guardado && buscar((h) => h.nombre === guardado.hoja);
  if (recordada != null) return recordada;
  if (hojas.length === 1) return 0;
  const suya = cliente ? buscar((h) => nombraA(h.nombre, cliente)) : null;
  if (suya !== null) return suya;
  const claras = hojas.filter((h) => utilizable(h.columnas));
  if (claras.length === 1) return hojas.indexOf(claras[0]);
  return cliente ? null : Math.max(0, hojas.indexOf(claras[0]));
}

module.exports = { proponer, proponerHoja, firma, normal, numero, palabras };
