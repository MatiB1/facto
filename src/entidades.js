const { normalizar, VACIAS } = require('./asistente');

// Reconoce en una pregunta periodos, números de documento y clientes. Puro: no toca la BD (la lista de clientes la pasa quien llama).

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ORDINALES = { primer: 1, primero: 1, '1er': 1, '1': 1, segundo: 2, '2': 2, tercer: 3, tercero: 3, '3er': 3, '3': 3, cuarto: 4, '4': 4 };

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.toISOString().slice(0, 10);
const fecha = (a, m, d) => new Date(Date.UTC(a, m - 1, d)); // m 1..12; el día 0 de m+1 es el último de m
const mas = (d, dias) => new Date(d.getTime() + dias * 86400000);
const finMes = (a, m) => fecha(a, m + 1, 0);
const rango = (desde, hasta, etiqueta) => ({ desde: iso(desde), hasta: iso(hasta), etiqueta });
const mes = (a, m) => rango(fecha(a, m, 1), finMes(a, m), `en ${MESES[m - 1]} de ${a}`);
const trimestre = (a, q) => rango(fecha(a, 3 * q - 2, 1), finMes(a, 3 * q), `en el ${q}T de ${a}`);
const como = (r, etiqueta) => ({ ...r, etiqueta }); // «este mes» se muestra como tal, no como «en noviembre de 2026»
const anio = (a) => rango(fecha(a, 1, 1), fecha(a, 12, 31), `en ${a}`);

// Sin año, el último mes (o trimestre) cuyo inicio no sea futuro.
const anioDe = (mesInicio, a, m, anioExplicito) => anioExplicito ?? (mesInicio <= m ? a : a - 1);

// `hoy`: 'AAAA-MM-DD' o Date. Devuelve { desde, hasta, etiqueta } (fechas ISO) o null.
function periodo(texto, hoy) {
  const h = typeof hoy === 'string' ? new Date(`${hoy}T00:00:00Z`) : hoy;
  const a = h.getUTCFullYear();
  const m = h.getUTCMonth() + 1;
  const t = normalizar(texto).replace(/\b[a-z]{1,4} ?\d{4} \d{1,4}\b/g, ' '); // un número de documento no es un año
  const anioTexto = (t.match(/\b(?:de |del |en )?(20\d{2})\b/) ?? [])[1];
  const anioExp = anioTexto ? +anioTexto : undefined;
  let r;

  if ((r = t.match(/\bultim[oa]s (\d+) (dias?|semanas?|mes(?:es)?)\b/))) {
    const n = +r[1];
    const desde = r[2].startsWith('dia') ? mas(h, 1 - n) : r[2].startsWith('sem') ? mas(h, 1 - 7 * n) : mas(fecha(a, m - n, h.getUTCDate()), 1);
    return rango(desde, h, `en los últimos ${n} ${r[2].replace(/^dia/, 'día')}`);
  }
  if ((r = t.match(/\bproxim[oa]s (\d+) dias?\b/))) return rango(h, mas(h, +r[1] - 1), `en los próximos ${r[1]} días`);
  if ((r = t.match(new RegExp(`\\bdesde (?:el )?(?:mes de )?(${MESES.join('|')})\\b`)))) {
    const mm = MESES.indexOf(r[1]) + 1;
    const aa = anioDe(mm, a, m, anioExp);
    return rango(fecha(aa, mm, 1), h, `desde ${r[1]} de ${aa}`);
  }
  // Trimestres: «primer trimestre», «1T», «1er trimestre», «T3», «este trimestre», «el trimestre pasado».
  const q = t.match(/\b(primer|primero|segundo|tercer|tercero|cuarto|1er|3er|[1-4]) ?(?:trimestre|t)\b/) ?? t.match(/\bt([1-4])\b/);
  if (q) {
    const n = ORDINALES[q[1]] ?? +q[1];
    return trimestre(anioDe(3 * n - 2, a, m, anioExp), n);
  }
  if (/\b(?:este|actual) trimestre\b/.test(t)) return como(trimestre(a, Math.ceil(m / 3)), 'este trimestre');
  if (/\btrimestre (?:pasado|anterior)\b|\bultimo trimestre\b/.test(t)) {
    const n = Math.ceil(m / 3) - 1;
    return como(n ? trimestre(a, n) : trimestre(a - 1, 4), 'el trimestre pasado');
  }
  if ((r = t.match(new RegExp(`\\b(${MESES.join('|')})\\b`)))) {
    const mm = MESES.indexOf(r[1]) + 1;
    return mes(anioDe(mm, a, m, anioExp), mm);
  }
  if (/\bsemana pasada\b/.test(t)) { const lunes = mas(h, -((h.getUTCDay() + 6) % 7) - 7); return rango(lunes, mas(lunes, 6), 'la semana pasada'); }
  if (/\besta semana\b/.test(t)) { const lunes = mas(h, -((h.getUTCDay() + 6) % 7)); return rango(lunes, mas(lunes, 6), 'esta semana'); }
  if (/\bmes (?:pasado|anterior)\b/.test(t)) return como(m === 1 ? mes(a - 1, 12) : mes(a, m - 1), 'el mes pasado');
  if (/\beste mes\b/.test(t)) return como(mes(a, m), 'este mes');
  if (/\bano (?:pasado|anterior)\b/.test(t)) return como(anio(a - 1), 'el año pasado');
  if (/\beste ano\b/.test(t)) return como(anio(a), 'este año');
  if (anioExp) return anio(anioExp);
  if (/\bayer\b/.test(t)) return rango(mas(h, -1), mas(h, -1), 'ayer');
  if (/\bhoy\b/.test(t)) return rango(h, h, 'hoy');
  return null;
}

const sinEspacios = (s) => s.replace(/\s+/g, '').toUpperCase();

// `numeros`: los números reales de la BD (cualquier formato de serie). Se compara por palabras (o 2-3 seguidas), sin espacios ni mayúsculas.
// shortcut: el Map se reconstruye en cada llamada; con decenas de miles de documentos, cachearlo.
function numeroReal(texto, numeros) {
  const reales = new Map(numeros.map((n) => [sinEspacios(n), n]));
  const palabras = [...texto.matchAll(/[^\s¿¡?!,;:()"]+/g)].map((p) => ({ index: p.index, texto: p[0].replace(/\.+$/, '') }));
  for (let largo = 3; largo >= 1; largo--) {
    for (let i = 0; i + largo <= palabras.length; i++) {
      const [a, b] = [palabras[i], palabras[i + largo - 1]];
      const tramo = texto.slice(a.index, b.index + b.texto.length);
      if (largo > 1 && /\S/.test(texto.slice(a.index + a.texto.length, b.index))) continue; // solo espacios entre palabras
      const real = reales.get(sinEspacios(tramo));
      if (real) return { index: a.index, 0: tramo, numero: real };
    }
  }
  return null;
}

// Un número con espacio ante el año solo vale con prefijo de una letra («F 2026-12»), para no confundir «de 2026-1».
function buscarNumero(texto, numeros = []) {
  texto = String(texto);
  const real = numeros.length && numeroReal(texto, numeros);
  if (real) return real;
  for (const m of texto.matchAll(/\b([A-Z]{1,4})( ?)(\d{4})-(\d{1,4})\b/gi)) {
    if (!(m[2] && m[1].length > 1)) return { index: m.index, 0: m[0], numero: `${m[1].toUpperCase()}${m[3]}-${m[4].padStart(4, '0')}` };
  }
  return null;
}

// «f2026-12» → «F2026-0012». Con `numeros` (los reales de la BD) reconoce además los de cualquier formato, p. ej. «0260687».
const numeroDocumento = (texto, numeros) => buscarNumero(texto, numeros)?.numero ?? null;

// El mismo texto con el número de documento sustituido por `por` (un texto o una función del texto que lo precede).
function sinNumero(texto, por, numeros) {
  const m = buscarNumero(texto, numeros);
  if (!m) return texto;
  const antes = texto.slice(0, m.index);
  return antes + (typeof por === 'function' ? por(antes) : por) + texto.slice(m.index + m[0].length);
}

const FORMAS = new Set('sl slu slp sa sll cb scp sc sociedad limitada anonima civil cooperativa'.split(' '));
const DOMINIO = new Set(('factura facturas cliente clientes cobro cobros iva mes meses ano anos presupuesto presupuestos albaran albaranes proforma proformas ' +
  'borrador borradores pago pagos pendiente pendientes trimestre trimestres semana dia dias hoy ayer total importe numero').split(' '));

const palabrasDe = (texto) => normalizar(texto).split(' ').filter((p) => p && !VACIAS.has(p) && !FORMAS.has(p) && !DOMINIO.has(p));

// Igual, o a distancia de edición 1 si tienen 5 letras o más.
function parecida(a, b) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

const UMBRAL_CLIENTE = 0.4; // el plan decía 0,5, pero con 0,5 «lopez» no alcanzaba a ninguno de los dos López y no se detectaba la ambigüedad
// Clientes con alguna palabra en común aunque no lleguen al umbral («garcia» sola): quien llama puede preguntar «¿cuál?» en vez de ignorarlos.
const parciales = (util, lista, palabras) => lista.filter((c, i) => palabras[i].some((p) => util.some((q) => q && parecida(q, p)))).map(({ id, nombre }) => ({ id, nombre }));

// `lista`: [{ id, nombre, nif }]. Devuelve { encontrados: [{ id, nombre, puntuacion }], tramo, desde, hasta, parciales? } (tramo = texto normalizado que coincidió).
// Más de un encontrado = ambigüedad. shortcut: se recorre la lista entera en cada pregunta; con decenas de miles de clientes, cachear las palabras.
function clientes(texto, lista) {
  const tokens = normalizar(texto).split(' ').filter(Boolean);
  const util = tokens.map((p) => (!VACIAS.has(p) && !FORMAS.has(p) && !DOMINIO.has(p) ? p : null));
  const palabras = lista.map((c) => [...new Set(palabrasDe(c.nombre))]);
  const df = new Map();
  for (const ps of palabras) for (const p of ps) df.set(p, (df.get(p) ?? 0) + 1);
  const peso = (p) => Math.log(1 + lista.length / df.get(p));

  const puntuados = lista.map((c, i) => {
    const nif = normalizar(c.nif ?? '').replace(/ /g, '');
    if (nif && tokens.includes(nif)) return { c, puntuacion: 1, usados: [tokens.indexOf(nif)] };
    const usados = [];
    let comun = 0;
    let total = 0;
    for (const p of palabras[i]) {
      total += peso(p);
      const j = util.findIndex((q) => q && parecida(q, p));
      if (j >= 0) { comun += peso(p); usados.push(j); }
    }
    return { c, puntuacion: total ? comun / total : 0, usados };
  }).filter((x) => x.puntuacion >= UMBRAL_CLIENTE).sort((a, b) => b.puntuacion - a.puntuacion);

  if (!puntuados.length) return { encontrados: [], tramo: '', parciales: parciales(util, lista, palabras) };
  const elegidos = puntuados.filter((x) => x.puntuacion > puntuados[0].puntuacion - 0.15);
  const usados = elegidos.flatMap((x) => x.usados);
  return {
    encontrados: elegidos.map(({ c, puntuacion }) => ({ id: c.id, nombre: c.nombre, puntuacion })),
    tramo: tokens.slice(Math.min(...usados), Math.max(...usados) + 1).join(' '),
    desde: Math.min(...usados), // posiciones del tramo entre las palabras de la pregunta
    hasta: Math.max(...usados),
  };
}

// De qué se habla en «¿cuántos clientes tengo?»: clientes, productos, facturas, presupuestos, albaranes, proformas o recurrentes (singular o plural, con o sin tilde).
// Si hay varias, gana «recurrentes» («facturas recurrentes») y, si no, la primera. null si no se nombra ninguna.
const TIPOS = [['recurrentes', /\brecurrentes?\b/], ['clientes', /\bclientes?\b/], ['productos', /\bproductos?\b/], ['facturas', /\bfacturas?\b/],
  ['presupuestos', /\bpresupuestos?\b/], ['albaranes', /\balbaran(?:es)?\b/], ['proformas', /\bproformas?\b/]];
function tipo(texto) {
  const t = normalizar(texto);
  if (TIPOS[0][1].test(t)) return 'recurrentes';
  const hallados = TIPOS.slice(1).map(([nombre, re]) => [nombre, t.search(re)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
  return hallados[0]?.[0] ?? null;
}

module.exports = { periodo, numeroDocumento, sinNumero, clientes, palabrasDe, parecida, tipo };
