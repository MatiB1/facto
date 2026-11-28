// Genera src/asistente-indice.json: vectores de cada pregunta, título y respuesta de src/conocimiento.js.
// Ejecutar tras tocar el conocimiento: cross-env ELECTRON_RUN_AS_NODE=1 electron scripts/indexar-asistente.js
const fs = require('node:fs');
const path = require('node:path');
const conocimiento = require('../src/conocimiento');
const fuera = require('../src/asistente-fuera');
const { cargarModelo, hashConocimiento, punto, MODELO, PREFIJO_PREGUNTA, PREFIJO_TEXTO } = require('../src/asistente');

const aBase64 = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');

(async () => {
  const embeber = await cargarModelo(path.join(__dirname, '..', 'modelos'));
  if (!embeber) throw new Error('No se pudo cargar el modelo. Ejecuta node scripts/descargar-modelo.js');
  const entradas = [];
  const medios = [];
  for (const e of conocimiento) {
    const preguntas = [];
    for (const p of e.preguntas) preguntas.push(await embeber(PREFIJO_PREGUNTA + p));
    const titulo = await embeber(PREFIJO_PREGUNTA + e.titulo);
    const respuesta = await embeber(PREFIJO_TEXTO + e.respuesta.join('\n'));
    const todos = [...preguntas, titulo, respuesta];
    const medio = new Float32Array(titulo.length);
    for (const v of todos) v.forEach((x, i) => { medio[i] += x / todos.length; });
    const norma = Math.sqrt(punto(medio, medio));
    medios.push(medio.map((x) => x / norma));
    entradas.push({ id: e.id, preguntas: preguntas.map(aBase64), titulo: aBase64(titulo), respuesta: aBase64(respuesta) });
  }
  const negativos = [];
  for (const f of fuera) negativos.push(aBase64(await embeber(PREFIJO_PREGUNTA + f)));
  const relacionadas = Object.fromEntries(conocimiento.map((e, i) => [e.id, medios
    .map((m, j) => [conocimiento[j].id, j === i ? -1 : punto(medios[i], m)])
    .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id)]));
  const salida = path.join(__dirname, '..', 'src', 'asistente-indice.json');
  fs.writeFileSync(salida, JSON.stringify({ modelo: MODELO, hash: hashConocimiento(conocimiento, fuera), entradas, fuera: negativos, relacionadas }));
  const vectores = entradas.reduce((n, e) => n + e.preguntas.length + 2, 0);
  console.log(`${vectores} vectores de ${entradas.length} entradas y ${negativos.length} negativos, ${(fs.statSync(salida).size / 1048576).toFixed(2)} MB en src/asistente-indice.json`);
})().catch((e) => { console.error(e.message); process.exit(1); });
