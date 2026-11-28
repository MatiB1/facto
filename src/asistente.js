const crypto = require('node:crypto');
const conocimientoBase = require('./conocimiento');
const fueraBase = require('./asistente-fuera');
const { admite } = require('./consultas');

// Buscador semántico sobre src/conocimiento.js. Los vectores vienen de src/asistente-indice.json (scripts/indexar-asistente.js).
// `embeber` es async (texto) => Float32Array normalizado; si es null, solo puntúa la parte léxica.
const MODELO = 'multilingual-e5-small';
const PREFIJO_PREGUNTA = 'query: ';
const PREFIJO_TEXTO = 'passage: ';

// Pantallas con las que se puede abrir el asistente: secciones de renderer/app.js más las rutas que no están en el menú.
const PANTALLAS = ['inicio', 'facturas', 'presupuestos', 'albaranes', 'proformas', 'recurrentes', 'clientes', 'productos', 'cobros', 'informes', 'configuracion', 'verifactu', 'asistente'];
const SUGERENCIAS_POR_DEFECTO = ['primeros-pasos', 'crear-factura', 'quien-me-debe', 'sobre-asistente'];

// Calibrados con scripts/evaluar-asistente.js.
const PARAMETROS = { k: 5, tau: 0.05, lambdaVotos: 0.02, margenNegativo: -0.01, pesoLexico: 0.1, bonusDatos: 0.08, bonusPantalla: 0.02, umbral: 0.93, margen: 0.02, umbralLexico: 0.4, margenLexico: 0.05 };

const VACIAS = new Set(('de la el los las un una unos unas y o a en con por para que es son se mi mis tu tus su sus lo le les al del me te nos ' +
  'hay ya no si muy pero ser estar esta este esto esa ese eso e u ni').split(' '));

function normalizar(texto) {
  return String(texto).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// Raíz barata: sin palabras vacías y con las 5 primeras letras («facturar», «facturas» → «factu»).
function raices(texto) {
  const r = normalizar(texto).split(' ').filter((p) => p.length > 1 && !VACIAS.has(p)).map((p) => p.slice(0, 5));
  return [...new Set(r)];
}

const punto = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Un Buffer de base64 puede tener byteOffset no múltiplo de 4: se copia a un ArrayBuffer propio.
function decodificar(base64) {
  const b = Buffer.from(base64, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

const hashConocimiento = (conocimiento = conocimientoBase, fuera = fueraBase) => crypto.createHash('sha256').update(JSON.stringify([conocimiento, fuera])).digest('hex');

function crear({ conocimiento = conocimientoBase, indice, embeber = null, parametros = {} }) {
  const P = { ...PARAMETROS, ...parametros };
  const vectores = new Map(); // id -> Float32Array[]
  for (const e of indice?.entradas ?? []) vectores.set(e.id, [...e.preguntas, e.titulo, e.respuesta].map(decodificar));
  const porId = new Map(conocimiento.map((e) => [e.id, e]));
  const planos = []; // [posición de la entrada, vector]: todos los vecinos posibles
  conocimiento.forEach((e, i) => { for (const x of vectores.get(e.id) ?? []) planos.push([i, x]); });
  const negativos = (indice?.fuera ?? []).map(decodificar);

  // IDF sobre el título y las preguntas de cada entrada.
  const raicesDe = conocimiento.map((e) => new Set(raices([e.titulo, ...e.preguntas].join(' '))));
  const df = new Map();
  for (const s of raicesDe) for (const r of s) df.set(r, (df.get(r) ?? 0) + 1);
  const idf = (r) => Math.log(1 + conocimiento.length / (df.get(r) ?? 1));

  // Parte de la pregunta (ponderada por IDF) que aparece en la entrada: 0..1.
  function lexica(raicesPregunta, i) {
    let total = 0;
    let comun = 0;
    for (const r of raicesPregunta) {
      total += idf(r);
      if (raicesDe[i].has(r)) comun += idf(r);
    }
    return total ? comun / total : 0;
  }

  async function vectorPregunta(texto) {
    if (!embeber) return null;
    try {
      return await embeber(PREFIJO_PREGUNTA + texto);
    } catch (e) {
      console.error('Asistente: el modelo falló, se usa solo la búsqueda léxica.', e);
      return null;
    }
  }

  // Puntos semánticos por entrada: máximo coseno + lambdaVotos · votos de los k vecinos más cercanos (cada voto pesa exp((s − smax) / tau)).
  // Los vecinos incluyen las frases de otros temas: si la más parecida a la pregunta supera a cualquier entrada (más margenNegativo), `fuera`.
  function semantica(v) {
    const sims = planos.map(([i, x]) => [i, punto(v, x)]);
    const max = new Float64Array(conocimiento.length);
    for (const [i, s] of sims) if (s > max[i]) max[i] = s;
    const negMax = Math.max(-1, ...negativos.map((x) => punto(v, x)));
    const vecinos = [...sims, ...negativos.map((x) => [-1, punto(v, x)])].sort((a, b) => b[1] - a[1]).slice(0, P.k);
    const votos = new Float64Array(conocimiento.length);
    for (const [i, s] of vecinos) if (i >= 0) votos[i] += Math.exp((s - vecinos[0][1]) / P.tau);
    return { puntos: conocimiento.map((_, i) => max[i] + P.lambdaVotos * votos[i]), fuera: negMax > Math.max(...max) + P.margenNegativo };
  }

  // `slots`: lo que se reconoció en la pregunta (cliente_id, periodo, numero, documento_id); las consultas que lo admiten suben `bonusDatos`.
  async function buscar(texto, pantalla = null, { slots = [] } = {}) {
    const vacio = { respuestas: [], relacionadas: [], modo: embeber ? 'modelo' : 'lexico' };
    if (!String(texto).trim()) return vacio;
    const v = await vectorPregunta(texto);
    const modo = v ? 'modelo' : 'lexico';
    const raicesPregunta = raices(texto);
    const sem = v ? semantica(v) : null;
    const puntuadas = conocimiento.map((e, i) => {
      const lex = lexica(raicesPregunta, i);
      const bonus = (pantalla && e.pantallas?.includes(pantalla) ? P.bonusPantalla : 0) + (e.consulta && slots.some((x) => admite(e.consulta, x)) ? P.bonusDatos : 0);
      return { ...e, puntuacion: v ? sem.puntos[i] + P.pesoLexico * lex + bonus : lex + bonus };
    }).sort((a, b) => b.puntuacion - a.puntuacion);
    if (sem?.fuera) return { ...vacio, modo };
    const umbral = v ? P.umbral : P.umbralLexico;
    const margen = v ? P.margen : P.margenLexico;
    const [primera, segunda] = puntuadas;
    if (primera.puntuacion < umbral) return { ...vacio, modo };
    const respuestas = segunda.puntuacion >= primera.puntuacion - margen ? [primera, segunda] : [primera];
    return { respuestas, relacionadas: relacionadasDe(primera.id, respuestas), modo };
  }

  // Fichas «También puede interesarte»: del índice, sin repetir lo que ya se muestra.
  function relacionadasDe(id, respuestas) {
    const hechas = new Set(respuestas.map((r) => r.id));
    return (indice?.relacionadas?.[id] ?? []).filter((r) => !hechas.has(r) && porId.has(r)).slice(0, 3).map((r) => ({ id: r, titulo: porId.get(r).titulo }));
  }

  // Una respuesta concreta, sin buscar (fichas pulsadas por el usuario).
  function mostrar(id) {
    const e = porId.get(id);
    return { respuestas: e ? [{ ...e, puntuacion: 1 }] : [], relacionadas: e ? relacionadasDe(id, [e]) : [], modo: embeber ? 'modelo' : 'lexico' };
  }

  function sugerencias(pantalla) {
    const aqui = conocimiento.filter((e) => e.pantallas?.includes(pantalla));
    let lista = [...aqui.filter((e) => !e.consulta).slice(0, 2), ...aqui.filter((e) => e.consulta).slice(0, 2)]; // hasta 2 de uso y 2 de datos
    if (!lista.length) lista = SUGERENCIAS_POR_DEFECTO.map((id) => porId.get(id)).filter(Boolean);
    return lista.map(({ id, titulo }) => ({ id, titulo }));
  }

  return { buscar, sugerencias, mostrar };
}

// Carga única y perezosa del modelo. transformers es ESM, de ahí el import dinámico. Devuelve `embeber` o null si falla.
let cargando = null;
function cargarModelo(dirModelos) {
  cargando ??= (async () => {
    try {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowRemoteModels = false;
      env.localModelPath = dirModelos;
      const extractor = await pipeline('feature-extraction', MODELO, { dtype: 'q8' });
      return async (texto) => Float32Array.from((await extractor(texto, { pooling: 'mean', normalize: true })).data);
    } catch (e) {
      console.error('Asistente: no se pudo cargar el modelo.', e);
      return null;
    }
  })();
  return cargando;
}

module.exports = { hashConocimiento, normalizar, VACIAS, raices, crear, cargarModelo, decodificar, punto, MODELO, PREFIJO_PREGUNTA, PREFIJO_TEXTO, PANTALLAS, PARAMETROS };
