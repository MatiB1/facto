// Lee la foto de un albarán manuscrito (formulario preimpreso de José M.ª Medranda) y propone sus datos para revisarlos.
// Sin conexión: Tesseract (texto impreso) coloca el formulario, un detector de tinta decide qué celdas están vacías y
// TrOCR (manuscrito) lee solo las celdas con tinta. Los modelos están en `modelos/` (scripts/descargar-modelo.js).
//
//   leerAlbaran(ruta, plantilla_albaran, { dirModelos, alProgresar }) ->
//   { imagen: { ancho, alto },                 // tamaño de la foto normalizada en la que están las cajas `recorte`
//     numero: Campo|null, fecha: Campo|null, cliente, nif, domicilio, poblacion, provincia, cp, direccion_entrega,
//     lineas: [{ descripcion, unidad, cantidad, pvp, texto: { cantidad, pvp }, confianza, recorte: { cantidad, pvp } }],
//     otros:  [{ descripcion, cantidad, pvp, texto: { cantidad, descripcion, pvp }, confianza, recorte: { cantidad, descripcion, pvp } }],
//     avisos: [string], filas: n }
//   Campo   = { valor, texto, confianza (0-1), recorte }   (fecha: valor ISO si se entiende; nif: normalizado)
//   recorte = { x, y, w, h, imagen: 'data:image/jpeg;base64,…' }   (celda original, en píxeles de `imagen`)
//   Solo se devuelven las filas con tinta; una celda vacía da null, nunca un valor inventado.
// shortcut: la geometría es la de ESTE formulario (calibrada con la foto de referencia); si la plantilla no cuadra con el
// número de filas impresas, lanza un error. Otro formulario exigiría recalibrar COLUMNAS, CAMPOS y ANCLAS.
const path = require('node:path');
const { normalizarNif, nifValido } = require('./nif');

// ---------- Geometría del formulario (píxeles de la foto de referencia, 1200 de ancho) ----------
const ANCHO_REF = 1200;
// Palabras impresas que Tesseract encuentra siempre (títulos en negrita): centro en la referencia.
const ANCLAS = {
  quimicos: [473.5, 422.5], nitrilo: [965.5, 418], film: [528.5, 751.5], polipropileno: [977.5, 884.5],
  llevar: [506.5, 1035], conforme: [887.5, 1080], albaran: [912, 269], manteles: [910.5, 885],
};
// Cada columna: x de las 4 líneas verticales [arriba (y=450), abajo (y=1245)] y, por línea horizontal, su y en la franja de
// cantidad (x = xq) y en la de PVP (x = xp). La foto de referencia tiene perspectiva, de ahí los dos extremos.
const COLUMNAS = [
  {
    xq: 228, xp: 582, v: [[200, 200], [255, 257], [534, 546], [629, 643]],
    yq: [381, 409, 437, 465, 492, 520, 547, 575, 602, 629, 657, 685, 713, 741, 769, 798, 826, 855, 883, 912, 940, 969, 998, 1027, 1055, 1085, 1113, 1142, 1172, 1201, 1230, 1259, 1288],
    yp: [380, 407, 434, 461, 487, 514, 542, 569, 597, 624, 652, 680, 708, 736, 764, 792, 820, 847, 875, 904, 932, 960, 989, 1017, 1046, 1075, 1103, 1132, 1161, 1189, 1217, 1246, 1274],
  },
  {
    xq: 664, xp: 1011, v: [[637, 652], [691, 707], [963, 984], [1056, 1077]],
    yq: [380, 407, 433, 460, 487, 514, 541, 568, 596, 624, 652, 679, 707, 735, 763, 790, 818, 846, 874, 902, 930, 958, 987, 1015, 1044, 1073, 1101, 1129, 1158, 1186, 1214, 1242, 1271, 1299, 1327, 1355, 1381],
    yp: [377, 404, 431, 458, 485, 512, 539, 566, 593, 620, 647, 675, 702, 730, 757, 785, 812, 840, 868, 895, 923, 951, 979, 1007, 1035, 1063, 1090, 1119, 1147, 1175, 1202, 1230, 1258, 1285, 1313, 1341, 1366],
  },
];
// Cajas [x0, y0, x1, y1] de los campos manuscritos de la cabecera (a la derecha de su etiqueta impresa).
const CAMPOS = {
  fecha: { caja: [242, 250, 545, 281], modo: 'fecha' },
  cliente: { caja: [262, 291, 805, 317], modo: 'texto' },
  nif: { caja: [843, 291, 1040, 317], modo: 'nif' },
  domicilio: { caja: [273, 318, 535, 344], modo: 'texto' },
  poblacion: { caja: [610, 318, 765, 344], modo: 'texto' },
  provincia: { caja: [835, 318, 928, 344], modo: 'texto' },
  cp: { caja: [960, 318, 1040, 344], modo: 'numero' },
  direccion_entrega: { caja: [363, 345, 1040, 367], modo: 'texto' },
};
const NUMERO_CAJA = [956, 255, 1050, 283];

// ---------- Utilidades puras ----------
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Distancia de Levenshtein (para casar las palabras impresas que Tesseract lee con algún error).
function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return fila[b.length];
}

// ¿Es `leida` (palabra del OCR) la palabra impresa `esperada`? Tolera 1 error por cada 6 letras.
const coincide = (leida, esperada) => {
  const a = normalizar(leida), b = normalizar(esperada);
  return b.length >= 4 && distancia(a, b) <= Math.floor(b.length / 6);
};

// Lo que el modelo lee a mano se parece a un número: corrige confusiones típicas y devuelve un número o null.
const CONFUSIONES = { O: '0', o: '0', Q: '0', D: '0', l: '1', I: '1', '|': '1', i: '1', Z: '2', z: '2', S: '5', s: '5', G: '6', b: '6', B: '8', g: '9', q: '9' };
function aNumero(texto) {
  let t = String(texto ?? '').replace(/[€\s]|eur(os?)?/gi, '');
  if ((t.match(/[a-z]/gi) ?? []).length > (t.match(/\d/g) ?? []).length) return null; // más letras que cifras: no es un número
  t = t.replace(/[OoQDlI|iZzSsGbBgq]/g, (c) => CONFUSIONES[c]).replace(/[^0-9.,]/g, '');
  if (!/\d/.test(t)) return null;
  const ultima = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  // Último separador con 1-2 cifras detrás = decimal; con 3 y otro separador antes = miles; si no, decimal ("2.5", "2,500" = 2,5 / 2500 es ambiguo: se prefiere decimal salvo "1.250,00").
  const decimales = ultima < 0 ? 0 : t.length - ultima - 1;
  if (ultima >= 0 && (decimales <= 2 || !/[.,]/.test(t.slice(0, ultima)) && decimales !== 3)) t = t.slice(0, ultima).replace(/[.,]/g, '') + '.' + t.slice(ultima + 1);
  else t = t.replace(/[.,]/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// "5/12/26", "05-12-2026", "5.12.2026" -> "2026-12-05"; null si no se entiende. TrOCR suele leer cada "/" como un "1"
// ("9/8/2026" -> "91812026"): si no hay separadores se prueba a tratar los unos como barras.
function aFecha(texto) {
  const iso = (d, m, a) => {
    const y = Number(String(a).length === 2 ? `20${a}` : a), f = new Date(Date.UTC(y, Number(m) - 1, Number(d)));
    return f.getUTCFullYear() === y && f.getUTCMonth() === Number(m) - 1 && f.getUTCDate() === Number(d) ? f.toISOString().slice(0, 10) : null;
  };
  const t = String(texto ?? '');
  const m = t.match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4}|\d{2})/);
  if (m) return iso(m[1], m[2], m[3]);
  const s = t.replace(/\D/g, '');
  for (let i = 1; i <= 2; i++) {
    for (let j = i + 2; j <= i + 3; j++) {
      if (s[i] !== '1' || s[j] !== '1' || ![2, 4].includes(s.length - j - 1)) continue;
      const f = iso(s.slice(0, i), s.slice(i + 1, j), s.slice(j + 1));
      if (f) return f;
    }
  }
  return null;
}

// NIF/CIF/NIE normalizado. En un DNI la letra se puede calcular, y TrOCR la confunde a menudo con una cifra (Z -> 2).
function aNif(texto) {
  const s = normalizarNif(texto).replace(/[^A-Z0-9]/g, '');
  const m = s.match(/^(\d{8})[A-Z0-9]$/);
  return m && !nifValido(s) ? m[1] + 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(m[1]) % 23] : s;
}

// Componentes conexos (8 vecinos) de una máscara binaria: [{ x0, y0, x1, y1, n }] con x1/y1 inclusivos.
function componentes(mascara, w, h) {
  const visto = new Uint8Array(w * h), out = [], pila = [];
  for (let i0 = 0; i0 < w * h; i0++) {
    if (!mascara[i0] || visto[i0]) continue;
    const c = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    visto[i0] = 1; pila.push(i0);
    while (pila.length) {
      const i = pila.pop(), x = i % w, y = (i - x) / w;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && mascara[j] && !visto[j]) { visto[j] = 1; pila.push(j); }
      }
    }
    out.push(c);
  }
  return out;
}

// ¿Hay tinta en la caja [x0,y0,x1,y1] de la imagen en grises? Tinta = mucho más oscuro que el papel (las líneas verdes
// impresas ya vienen borradas). Hay tinta si algún trazo tiene masa (minPx) y tamaño; las motas se ignoran.
// Devuelve { hay, comps (trazos, en coordenadas de la imagen), caja ajustada a la tinta, umbral }.
function tintaEn(gris, ancho, [x0, y0, x1, y1], { factor = 0.72, minPx = 40 } = {}) {
  const w = x1 - x0, h = y1 - y0;
  if (w < 1 || h < 1) return { hay: false, comps: [], caja: null, umbral: 0 };
  const valores = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) valores[y * w + x] = gris[(y0 + y) * ancho + x0 + x];
  const papel = Uint8Array.from(valores).sort()[Math.floor(valores.length * 0.9)], umbral = papel * factor;
  // Se descartan los trazos que recorren el borde de la caja (restos de las líneas impresas) y los que no llegan a ser
  // oscuros de verdad (una línea verde mal borrada sale gris; el bolígrafo, negro o azul oscuro).
  const esBorde = (c) => ((c.x0 === 0 || c.x1 === w - 1) && c.y1 - c.y0 + 1 >= 0.85 * h) || ((c.y0 === 0 || c.y1 === h - 1) && c.x1 - c.x0 + 1 >= 0.85 * w);
  const minimo = (c) => { let m = 255; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) m = Math.min(m, valores[y * w + x]); return m; };
  const comps = componentes(valores.map((v) => (v < umbral ? 1 : 0)), w, h).filter((c) => c.n >= minPx / 4 && !esBorde(c) && (minimo(c) <= 0.55 * papel || Math.max(c.x1 - c.x0, c.y1 - c.y0) + 1 < 0.25 * h)) // las comas finas pueden ser claras
    .map((c) => ({ ...c, x0: c.x0 + x0, x1: c.x1 + x0, y0: c.y0 + y0, y1: c.y1 + y0 }));
  const hay = comps.some((c) => c.n >= minPx && Math.max(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1) >= 0.25 * h);
  const caja = hay ? [Math.min(...comps.map((c) => c.x0)), Math.min(...comps.map((c) => c.y0)), Math.max(...comps.map((c) => c.x1)) + 1, Math.max(...comps.map((c) => c.y1)) + 1] : null;
  return { hay, comps: hay ? comps : [], caja, umbral };
}

// Una coma o punto decimal manuscrito es un trazo pequeño, en la parte baja, entre cifras. TrOCR suele omitirlo, así que se
// localiza aparte: devuelve { izq: [trazos], der: [trazos] } o null si no hay separador claro.
function separadorDecimal(comps) {
  const alto = Math.max(...comps.map((c) => c.y1 - c.y0 + 1), 0);
  if (!alto) return null;
  const arriba = Math.min(...comps.map((c) => c.y0));
  const pequeno = (c) => c.y1 - c.y0 + 1 <= 0.5 * alto && c.x1 - c.x0 + 1 <= 0.5 * alto && (c.y0 + c.y1) / 2 >= arriba + 0.65 * alto;
  const altos = comps.filter((c) => c.y1 - c.y0 + 1 >= 0.6 * alto);
  for (const s of comps.filter(pequeno)) {
    const cx = (s.x0 + s.x1) / 2;
    if (!altos.some((c) => c.x1 <= cx) || !altos.some((c) => c.x0 >= cx)) continue;
    const resto = comps.filter((c) => !(pequeno(c) && Math.abs((c.x0 + c.x1) / 2 - cx) <= 0.6 * alto)); // la coma puede venir en 2 trazos
    return { izq: resto.filter((c) => (c.x0 + c.x1) / 2 < cx), der: resto.filter((c) => (c.x0 + c.x1) / 2 > cx) };
  }
  return null;
}

// Transformación afín por mínimos cuadrados: pares [[x, y], [x', y']]. Con menos de 4 pares se limita a semejanza.
function resolver(A, b) { // eliminación gaussiana, A cuadrada pequeña
  const n = b.length, M = A.map((f, i) => [...f, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-9) return null;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const k = M[r][i] / M[i][i];
      for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c];
    }
  }
  return M.map((f, i) => f[n] / f[i]);
}

function ajustarAfin(pares) {
  if (pares.length < 2) return null;
  let t; // t = [a, b, c, d, e, f]: x' = a x + b y + c; y' = d x + e y + f
  if (pares.length >= 4) {
    const filas = pares.map(([[x, y]]) => [x, y, 1]);
    const N = [0, 1, 2].map((i) => [0, 1, 2].map((j) => filas.reduce((s, f) => s + f[i] * f[j], 0)));
    const px = [0, 1, 2].map((i) => filas.reduce((s, f, k) => s + f[i] * pares[k][1][0], 0));
    const py = [0, 1, 2].map((i) => filas.reduce((s, f, k) => s + f[i] * pares[k][1][1], 0));
    const sx = resolver(N, px), sy = resolver(N, py);
    if (!sx || !sy) return null;
    t = [...sx, ...sy];
  } else { // semejanza: x' = p x - q y + tx; y' = q x + p y + ty
    const A = [], b = [];
    for (const [[x, y], [u, v]] of pares) { A.push([x, -y, 1, 0]); b.push(u); A.push([y, x, 0, 1]); b.push(v); }
    const N = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => A.reduce((s, f) => s + f[i] * f[j], 0)));
    const s = resolver(N, [0, 1, 2, 3].map((i) => A.reduce((acc, f, k) => acc + f[i] * b[k], 0)));
    if (!s) return null;
    t = [s[0], -s[1], s[2], s[1], s[0], s[3]];
  }
  return t;
}
const aplicar = (t, [x, y]) => [t[0] * x + t[1] * y + t[2], t[3] * x + t[4] * y + t[5]];

// Ajuste robusto: quita el par peor mientras su error pase de `tol` píxeles y queden pares suficientes.
function ajustarRobusto(pares, tol = 12) {
  let usados = pares.slice();
  for (;;) {
    const t = ajustarAfin(usados);
    if (!t) return null;
    const errores = usados.map(([p, q]) => Math.hypot(...aplicar(t, p).map((v, i) => v - q[i])));
    const peor = errores.indexOf(Math.max(...errores));
    if (errores[peor] <= tol || usados.length <= 3) return { t, usados: usados.length, error: Math.max(...errores) };
    usados.splice(peor, 1);
  }
}

// ---------- Geometría de las celdas ----------
// Esquinas (en la referencia) de la celda entre las líneas verticales j y j+1 y las horizontales k y k+1.
function esquinas(col, j0, j1, k0, k1) {
  const y = (k, x) => col.yq[k] + (x - col.xq) * (col.yp[k] - col.yq[k]) / (col.xp - col.xq);
  const x = (j, yy) => col.v[j][0] + (yy - 450) * (col.v[j][1] - col.v[j][0]) / (1245 - 450);
  const punto = (j, k) => { let xx = col.v[j][0], yy = y(k, xx); for (let i = 0; i < 3; i++) { xx = x(j, yy); yy = y(k, xx); } return [xx, yy]; };
  return [punto(j0, k0), punto(j1, k0), punto(j1, k1), punto(j0, k1)];
}

// Filas impresas de una columna según la plantilla: cabecera, familias y productos (+ "Otros productos" en la última).
function filasDe(plantilla, c) {
  const filas = [{ tipo: 'cab' }];
  for (const fam of plantilla.columnas[c]) {
    filas.push({ tipo: 'fam' });
    for (const p of fam.productos) filas.push({ tipo: 'prod', descripcion: p, unidad: fam.unidad });
  }
  const libres = COLUMNAS[c].yq.length - 1 - filas.length;
  if (c === COLUMNAS.length - 1 && libres > 0) { filas.push({ tipo: 'otros-cab' }); for (let i = 1; i < libres; i++) filas.push({ tipo: 'otro' }); }
  if (filas.length !== COLUMNAS[c].yq.length - 1) throw new Error(`La plantilla del albarán no coincide con el formulario impreso (columna ${c + 1}: ${filas.length} filas y el formulario tiene ${COLUMNAS[c].yq.length - 1}).`);
  return filas;
}

// ---------- Modelos ----------
const MODELO_MANUSCRITO = 'trocr-small-handwritten';
const EOS = 2;
const BONUS_EOS = 5; // en campos numéricos TrOCR tiende a añadir una cifra de más al final: se favorece terminar
const PERMITIDOS = { entero: /^[0-9]+$/, numero: /^[0-9.,]+$/, fecha: /^[0-9/.\-]+$/ }; // el resto de modos: texto libre

let cargandoManuscrito = null;
function cargarManuscrito(dirModelos) {
  cargandoManuscrito ??= (async () => {
    const { VisionEncoderDecoderModel, AutoTokenizer, AutoProcessor, RawImage, env } = await import('@huggingface/transformers');
    env.allowRemoteModels = false;
    env.localModelPath = dirModelos;
    const [model, tok, proc] = await Promise.all([
      VisionEncoderDecoderModel.from_pretrained(MODELO_MANUSCRITO, { dtype: 'q8' }),
      AutoTokenizer.from_pretrained(MODELO_MANUSCRITO),
      AutoProcessor.from_pretrained(MODELO_MANUSCRITO),
    ]);
    // Para campos numéricos solo se permiten los tokens que son cifras y separadores: así no se inventa texto.
    const permitidos = {};
    const tam = model.config.decoder.vocab_size;
    const piezas = Array.from({ length: tam }, (_, i) => tok.decode([i]).trim());
    for (const [modo, re] of Object.entries(PERMITIDOS)) {
      permitidos[modo] = new Uint8Array(tam);
      piezas.forEach((p, i) => { if (p && re.test(p)) permitidos[modo][i] = 1; });
      permitidos[modo][EOS] = 1;
    }
    return { model, tok, proc, RawImage, permitidos };
  })().catch((e) => { cargandoManuscrito = null; throw e; });
  return cargandoManuscrito;
}

// Lee una imagen en grises (Uint8Array w*h) con TrOCR. Devuelve { texto, confianza } (confianza = prob. media del token elegido).
// Si se da `maxCifras` (nº de trazos grandes), se quita la última cifra cuando sobra y el modelo no está seguro de ella.
async function leerManuscrito(m, gris, w, h, modo, maxCifras) {
  const rgb = new Uint8ClampedArray(w * h * 3);
  for (let i = 0; i < w * h; i++) rgb[3 * i] = rgb[3 * i + 1] = rgb[3 * i + 2] = gris[i];
  const { pixel_values } = await m.proc(new m.RawImage(rgb, w, h, 3));
  const pasos = [];
  const mascara = m.permitidos[modo];
  const procesar = (_ids, logits) => {
    const d = logits.data;
    if (mascara) { for (let i = 0; i < d.length; i++) if (!mascara[i]) d[i] = -1e9; d[EOS] += BONUS_EOS; }
    let max = -Infinity, id = 0;
    for (let i = 0; i < d.length; i++) if (d[i] > max) { max = d[i]; id = i; }
    let suma = 0;
    for (let i = 0; i < d.length; i++) suma += Math.exp(d[i] - max);
    pasos.push({ id, p: 1 / suma });
    return logits;
  };
  const salida = await m.model.generate({ inputs: pixel_values, max_new_tokens: modo === 'texto' ? 32 : 12, no_repeat_ngram_size: modo === 'texto' ? 3 : 0, logits_processor: [procesar] });
  let texto = m.tok.batch_decode(salida, { skip_special_tokens: true })[0].trim();
  if (maxCifras && mascara) {
    const piezas = pasos.filter((p) => p.id !== EOS).map((p) => ({ ...p, t: m.tok.decode([p.id]).trim() }));
    const cifras = () => piezas.reduce((n, p) => n + p.t.replace(/\D/g, '').length, 0);
    while (piezas.length > 1 && cifras() > maxCifras && /^\d+$/.test(piezas.at(-1).t) && piezas.at(-1).p < 0.6) pasos.splice(pasos.indexOf(piezas.pop()), 1);
    texto = piezas.map((p) => p.t).join('');
  }
  return { texto, confianza: pasos.length ? pasos.reduce((x, p) => x + p.p, 0) / pasos.length : 0 };
}

// Recorte con solo la tinta (el resto en blanco) y un margen pequeño, sin relleno: TrOCR añade cifras de más si hay mucho blanco.
function prepararRecorte(gris, ancho, caja, umbral, k) {
  const m = Math.round(1.5 * k);
  const [x0, y0, x1, y1] = caja;
  const w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  const out = new Uint8Array(w * h).fill(255);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = gris[y * ancho + x]; if (v < umbral) out[(y - y0 + m) * w + (x - x0 + m)] = v; }
  return { gris: out, w, h };
}

// ---------- Lectura ----------
async function cargarImagen(ruta) {
  const sharp = require('sharp');
  const { data, info } = await sharp(ruta).rotate().resize({ width: 2 * ANCHO_REF }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const gris = new Uint8Array(info.width * info.height);
  for (let i = 0; i < gris.length; i++) gris[i] = (data[3 * i] * 77 + data[3 * i + 1] * 150 + data[3 * i + 2] * 29) >> 8;
  return { rgb: data, gris, ancho: info.width, alto: info.height };
}

// Tesseract sobre los canales rojo (los trazos verdes salen oscuros) para encontrar las palabras-ancla y registrar la foto.
async function registrar(img, dirModelos, avisos) {
  const sharp = require('sharp');
  const { createWorker, PSM } = require('tesseract.js');
  const rojo = Buffer.alloc(img.ancho * img.alto);
  for (let i = 0; i < rojo.length; i++) rojo[i] = img.rgb[3 * i];
  const png = await sharp(rojo, { raw: { width: img.ancho, height: img.alto, channels: 1 } }).normalise().png().toBuffer();
  const worker = await createWorker('spa', 1, { langPath: path.join(dirModelos, 'tessdata'), gzip: false, cacheMethod: 'none' });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await worker.recognize(png, {}, { blocks: true });
    const palabras = data.blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
    const pares = [];
    for (const [clave, ref] of Object.entries(ANCLAS)) {
      const w = palabras.find((p) => p.confidence > 60 && coincide(p.text, clave));
      if (w) pares.push([ref.map((v) => v * (img.ancho / ANCHO_REF)), [(w.bbox.x0 + w.bbox.x1) / 2, (w.bbox.y0 + w.bbox.y1) / 2]]);
    }
    if (pares.length < 2) throw new Error('No se reconoce el formulario del albarán en la foto. Comprueba que se ve entero, derecho y con buena luz.');
    const ajuste = ajustarRobusto(pares, 8 * (img.ancho / ANCHO_REF));
    if (!ajuste) throw new Error('No se pudo ajustar la foto al formulario.');
    if (ajuste.usados < 4) avisos.push(`Solo se reconocieron ${ajuste.usados} referencias del formulario: la posición de las celdas puede ser imprecisa.`);
    return { aplicarRef: (p) => aplicar(ajuste.t, p), ajuste, worker };
  } catch (e) { await worker.terminate(); throw e; }
}

async function leerAlbaran(ruta, plantilla, { dirModelos = path.join(__dirname, '..', 'modelos'), alProgresar } = {}) {
  const avisos = [];
  const progreso = (t) => alProgresar?.(t);
  progreso('Cargando la foto');
  const img = await cargarImagen(ruta);
  const k = img.ancho / ANCHO_REF; // píxeles de la imagen por píxel de la referencia
  const todas = [0, 1].map((c) => filasDe(plantilla, c));

  progreso('Buscando el formulario');
  const reg = await registrar(img, dirModelos, avisos);
  // Las anclas se dieron en la referencia escalada; las cajas también (ver `mapa`).
  const mapa = (p) => reg.aplicarRef([p[0] * k, p[1] * k]);

  const sharp = require('sharp');
  // Celda = cuadrilátero de la referencia; se endereza en un parche rectangular (corrige giro y perspectiva locales).
  // Las líneas impresas (verdes) se borran del gris para que solo cuente la tinta del bolígrafo.
  const parche = (quad, ins = 3) => {
    const [tl, tr, br, bl] = quad.map(mapa);
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const W = Math.max(2, Math.round(Math.max(dist(tl, tr), dist(bl, br)))), H = Math.max(2, Math.round(Math.max(dist(tl, bl), dist(tr, br))));
    const i = Math.round(ins * k), w = W - 2 * i, h = H - 2 * i;
    const rgb = Buffer.alloc(Math.max(0, w * h) * 3), gris = new Uint8Array(Math.max(0, w * h));
    if (w < 4 || h < 4) return { rgb, gris, w: 0, h: 0, caja: [0, 0, 0, 0] };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (i + x + 0.5) / W, v = (i + y + 0.5) / H;
        const px = tl[0] + u * (tr[0] - tl[0]) + v * (bl[0] - tl[0]) + u * v * (tl[0] - tr[0] + br[0] - bl[0]);
        const py = tl[1] + u * (tr[1] - tl[1]) + v * (bl[1] - tl[1]) + u * v * (tl[1] - tr[1] + br[1] - bl[1]);
        const x0 = Math.min(img.ancho - 2, Math.max(0, Math.floor(px))), y0 = Math.min(img.alto - 2, Math.max(0, Math.floor(py)));
        const fx = Math.min(1, Math.max(0, px - x0)), fy = Math.min(1, Math.max(0, py - y0));
        const c = [0, 0, 0].map((ch) => {
          const o = 3 * (y0 * img.ancho + x0) + ch, d = 3 * img.ancho;
          return (img.rgb[o] * (1 - fx) + img.rgb[o + 3] * fx) * (1 - fy) + (img.rgb[o + d] * (1 - fx) + img.rgb[o + d + 3] * fx) * fy;
        });
        rgb[3 * (y * w + x)] = c[0]; rgb[3 * (y * w + x) + 1] = c[1]; rgb[3 * (y * w + x) + 2] = c[2];
        gris[y * w + x] = c[1] - Math.max(c[0], c[2]) > 12 ? 255 : (c[0] * 77 + c[1] * 150 + c[2] * 29) / 256; // verde = línea impresa
      }
    }
    const xs = [tl, tr, br, bl].map((p) => p[0]), ys = [tl, tr, br, bl].map((p) => p[1]);
    return { rgb, gris, w, h, caja: [Math.round(Math.min(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...xs)), Math.round(Math.max(...ys))] };
  };
  const recorte = async (p) => {
    const jpg = await sharp(p.rgb, { raw: { width: p.w, height: p.h, channels: 3 } }).jpeg({ quality: 80 }).toBuffer();
    const [x, y, x1, y1] = p.caja;
    return { x, y, w: x1 - x, h: y1 - y, imagen: `data:image/jpeg;base64,${jpg.toString('base64')}` };
  };

  let manuscrito;
  const leerCelda = async (quad, modo, ins = 3) => {
    const p = parche(quad, ins);
    const t = p.w ? tintaEn(p.gris, p.w, [0, 0, p.w, p.h], { minPx: 10 * k * k }) : { hay: false };
    if (!t.hay) return null;
    manuscrito ??= await cargarManuscrito(dirModelos);
    const leer = async (comps, modoLectura = modo) => {
      const caja = [Math.min(...comps.map((c) => c.x0)), Math.min(...comps.map((c) => c.y0)), Math.max(...comps.map((c) => c.x1)) + 1, Math.max(...comps.map((c) => c.y1)) + 1];
      const alto = Math.max(...comps.map((c) => c.y1 - c.y0 + 1));
      const r = prepararRecorte(p.gris, p.w, caja, t.umbral, k);
      const lectura = await leerManuscrito(manuscrito, r.gris, r.w, r.h, modoLectura, comps.filter((c) => c.y1 - c.y0 + 1 >= 0.5 * alto).length);
      return lectura;
    };
    let lectura;
    const sep = modo === 'numero' ? separadorDecimal(t.comps) : null;
    if (sep) { // "13,90": entero y decimales por separado
      const [e, d] = [await leer(sep.izq, 'entero'), await leer(sep.der, 'entero')];
      const [ce, cd] = [e.texto.replace(/\D/g, ''), d.texto.replace(/\D/g, '')];
      if (ce && cd) lectura = { texto: `${ce},${cd}`, confianza: Math.min(e.confianza, d.confianza) };
    }
    lectura ??= await leer(t.comps);
    return { ...lectura, recorte: await recorte(p) };
  };
  const numerico = async (c) => {
    const r = await leerCelda(c, 'numero');
    return r && { valor: aNumero(r.texto), texto: r.texto, confianza: r.confianza, recorte: r.recorte };
  };

  const lineas = [], otros = [];
  try {
    for (const [c, filas] of todas.entries()) {
      const col = COLUMNAS[c];
      for (const [i, fila] of filas.entries()) {
        if (!['prod', 'otro'].includes(fila.tipo)) continue;
        progreso(`Leyendo columna ${c + 1}, fila ${i}/${filas.length - 1}`);
        const celda = (j0, j1) => esquinas(col, j0, j1, i, i + 1);
        const cantidad = await numerico(celda(0, 1));
        const pvp = await numerico(celda(2, 3));
        const descripcion = fila.tipo === 'otro' ? await leerCelda(celda(1, 2), 'texto') : null;
        if (!cantidad && !pvp && !descripcion) continue;
        const confs = [cantidad, pvp, descripcion].filter(Boolean).map((r) => r.confianza);
        const base = {
          cantidad: cantidad?.valor ?? null, pvp: pvp?.valor ?? null,
          confianza: Math.min(...confs) * (cantidad && cantidad.valor === null ? 0.3 : 1) * (pvp && pvp.valor === null ? 0.3 : 1),
        };
        if (fila.tipo === 'prod') {
          lineas.push({ descripcion: fila.descripcion, unidad: fila.unidad, ...base, texto: { cantidad: cantidad?.texto ?? null, pvp: pvp?.texto ?? null }, recorte: { cantidad: cantidad?.recorte ?? null, pvp: pvp?.recorte ?? null } });
        } else {
          otros.push({ descripcion: descripcion?.texto ?? '', ...base, texto: { cantidad: cantidad?.texto ?? null, descripcion: descripcion?.texto ?? null, pvp: pvp?.texto ?? null }, recorte: { cantidad: cantidad?.recorte ?? null, descripcion: descripcion?.recorte ?? null, pvp: pvp?.recorte ?? null } });
        }
      }
    }

    const campos = {};
    for (const [nombre, { caja: b, modo }] of Object.entries(CAMPOS)) {
      progreso(`Leyendo ${nombre}`);
      const r = await leerCelda([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], modo, 1);
      campos[nombre] = r && {
        valor: modo === 'fecha' ? (aFecha(r.texto) ?? r.texto) : modo === 'nif' ? aNif(r.texto) : r.texto,
        texto: r.texto, confianza: modo === 'fecha' && !aFecha(r.texto) ? r.confianza * 0.3 : r.confianza, recorte: r.recorte,
      };
    }

    // Número impreso (cifras rojas): Tesseract sobre el canal verde, donde el rojo sale oscuro.
    progreso('Leyendo el número');
    let numero = null;
    const pn = parche([[NUMERO_CAJA[0], NUMERO_CAJA[1]], [NUMERO_CAJA[2], NUMERO_CAJA[1]], [NUMERO_CAJA[2], NUMERO_CAJA[3]], [NUMERO_CAJA[0], NUMERO_CAJA[3]]], 0);
    const verde = Buffer.alloc(pn.w * pn.h);
    for (let i = 0; i < verde.length; i++) verde[i] = pn.rgb[3 * i + 1];
    const png = await sharp(verde, { raw: { width: pn.w, height: pn.h, channels: 1 } }).normalise().resize({ height: 120 }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 255, g: 255, b: 255 } }).png().toBuffer();
    const { PSM } = require('tesseract.js');
    await reg.worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789 ' });
    const { data } = await reg.worker.recognize(png);
    const digitos = data.text.replace(/\D/g, '');
    if (digitos.length >= 4) numero = { valor: digitos, texto: data.text.trim(), confianza: data.confidence / 100, recorte: await recorte(pn) };

    return { imagen: { ancho: img.ancho, alto: img.alto }, numero, ...campos, lineas, otros, avisos, filas: todas.reduce((n, f) => n + f.filter((x) => x.tipo === 'prod' || x.tipo === 'otro').length, 0) };
  } finally {
    await reg.worker.terminate();
  }
}

module.exports = { leerAlbaran, componentes, separadorDecimal, normalizar, distancia, coincide, aNumero, aFecha, aNif, tintaEn, ajustarAfin, ajustarRobusto, aplicar, esquinas, filasDe, COLUMNAS, ANCLAS, CAMPOS, MODELO_MANUSCRITO };
