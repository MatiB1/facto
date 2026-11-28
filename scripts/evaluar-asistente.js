// Pasa test/fixtures/asistente-evaluacion.json por el buscador, con el modelo real y solo con la parte léxica.
// Uso: npm run evaluar-asistente [-- --fallos] [--datos] [--json '{"umbral":0.8}'] (parámetros de prueba sin tocar el código)
// --datos añade la evaluación de las preguntas sobre los datos del usuario (test/fixtures/asistente-datos.json) con una BD temporal.
const path = require('node:path');
const conocimiento = require('../src/conocimiento');
const fuera = require('../src/asistente-fuera');
const indice = require('../src/asistente-indice.json');
const { crear, cargarModelo, hashConocimiento } = require('../src/asistente');
const evaluacion = require('../test/fixtures/asistente-evaluacion.json');
const datos = require('../test/fixtures/asistente-datos.json');
const { abrir } = require('../src/db');
const entidades = require('../src/entidades');
const { preguntar, validarOpciones } = require('../src/asistente-datos');

const args = process.argv.slice(2);
const parametros = args.includes('--json') ? JSON.parse(args[args.indexOf('--json') + 1]) : {};
const pc = (n, t) => `${n}/${t} (${((100 * n) / t).toFixed(1)} %)`;

async function evaluar(titulo, embeber) {
  const a = crear({ conocimiento, indice, embeber, parametros });
  const validas = evaluacion.filter((p) => p.esperado);
  const fueraDeTema = evaluacion.filter((p) => !p.esperado);
  let top1 = 0, top3 = 0, rechazadas = 0, fueraRechazadas = 0;
  const fallos = [];
  for (const p of validas) {
    const r = await a.buscar(p.pregunta, null);
    const ids = r.respuestas.map((x) => x.id);
    if (!ids.length) rechazadas++;
    const en3 = [...ids, ...r.relacionadas.map((x) => x.id)].slice(0, 5).includes(p.esperado);
    if (ids[0] === p.esperado) top1++;
    else fallos.push(`  ${en3 ? '(en top-3)' : '(FUERA)'} «${p.pregunta}» esperaba ${p.esperado}; devolvió ${ids.length ? r.respuestas.map((x) => `${x.id} (${x.puntuacion.toFixed(3)})`).join(', ') : 'nada'}`);
    if (en3) top3++;
  }
  const dudosas = [];
  for (const p of fueraDeTema) {
    const r = await a.buscar(p.pregunta, null);
    if (!r.respuestas.length) fueraRechazadas++;
    else dudosas.push(`  - «${p.pregunta}» devolvió ${r.respuestas[0].id} (${r.respuestas[0].puntuacion.toFixed(3)})`);
  }
  console.log(`\n== ${titulo} ==`);
  console.log(`top-1: ${pc(top1, validas.length)}`);
  console.log(`top-3: ${pc(top3, validas.length)}`);
  console.log(`válidas rechazadas: ${pc(rechazadas, validas.length)}`);
  console.log(`fuera de tema rechazadas: ${fueraRechazadas}/${fueraDeTema.length}`);
  if (args.includes('--fallos')) {
    console.log(`Fallos top-1 (${fallos.length}):\n${fallos.join('\n')}`);
    console.log(`Fuera de tema aceptadas (${dudosas.length}):\n${dudosas.join('\n')}`);
  }
}

// Cada caso de asistente-datos.json pasa por el flujo completo (entidades, búsqueda, consulta) contra una BD temporal con los 6 clientes.
async function evaluarDatos(titulo, embeber) {
  const db = abrir(':memory:');
  for (const nombre of datos.clientes) db.prepare('INSERT INTO clientes (nombre) VALUES (?)').run(nombre);
  for (let i = 0; i < 12; i++) db.prepare("INSERT INTO documentos (tipo, serie_id, estado, fecha_emision, cliente_id) VALUES ('factura', 1, 'borrador', ?, 1)").run(datos.hoy);
  const motor = crear({ conocimiento, indice, embeber, parametros });
  const nombreDe = (id) => datos.clientes[id - 1] ?? null;
  const cat = { entrada: [0, 0], cliente: [0, 0], periodo: [0, 0], numero: [0, 0], documento_id: [0, 0], tipo: [0, 0] };
  const fallos = [];
  let equivocados = 0;
  let avisosFalsos = 0;
  for (const c of datos.casos) {
    const r = await preguntar(motor, db, c.pregunta, null, validarOpciones(db, { ruta: c.ruta }), { hoy: datos.hoy, deps: {} });
    const mal = [];
    const marcar = (k, ok, msg) => { cat[k][1]++; if (ok) cat[k][0]++; else mal.push(msg); };
    const id = r.respuestas[0]?.id;
    marcar('entrada', [].concat(c.entrada).includes(id), `entrada ${id} (esperaba ${[].concat(c.entrada).join('/')})`);
    const aviso = [...(r.avisos ?? []), r.pregunta?.texto ?? ''].some((t) => t.includes('No encuentro'));
    const ambiguo = /varios clientes|No tengo claro/.test(r.pregunta?.texto ?? '');
    // El cliente reconocido: el de la consulta o, en las entradas de uso, el que lleva puesto el botón «?cliente=ID».
    const enIr = Number(r.respuestas[0]?.ir?.map(([, ruta]) => ruta.match(/[?&]cliente=(\d+)/)?.[1]).find(Boolean));
    const cliente = r.slots?.cliente_id ?? (enIr || null);
    if ('cliente' in c) {
      const esperado = c.cliente;
      const ok = esperado === 'AMBIGUO' ? ambiguo : esperado === 'DESCONOCIDO' ? aviso && !cliente : esperado === null ? !cliente && !ambiguo : nombreDe(cliente) === esperado;
      if (cliente && nombreDe(cliente) !== esperado) equivocados++;
      if (esperado === null && aviso) avisosFalsos++;
      marcar('cliente', ok, `cliente ${ambiguo ? 'AMBIGUO' : aviso ? 'DESCONOCIDO' : nombreDe(cliente)} (esperaba ${esperado})`);
    }
    if ('periodo' in c) {
      // Si la entrada no usa el periodo no queda en `slots`: se mira lo que reconoce entidades.js.
      const p = r.slots?.periodo ?? entidades.periodo(entidades.sinNumero(c.pregunta, ' '), datos.hoy);
      marcar('periodo', c.periodo === null ? !p : p?.desde === c.periodo.desde && p?.hasta === c.periodo.hasta, `periodo ${p ? `${p.desde}..${p.hasta}` : null}`);
    }
    if ('numero' in c) {
      const n = r.slots?.numero ?? entidades.numeroDocumento(c.pregunta);
      marcar('numero', n === c.numero, `número ${n}`);
    }
    if ('tipo' in c) {
      const t = r.slots?.tipo ?? entidades.tipo(c.pregunta);
      marcar('tipo', t === c.tipo, `tipo ${t}`);
    }
    if ('documento_id' in c) marcar('documento_id', r.slots?.documento_id === c.documento_id, `documento_id ${r.slots?.documento_id}`);
    if (mal.length) fallos.push(`  «${c.pregunta}»: ${mal.join('; ')}`);
  }
  console.log(`\n== Datos (${titulo}) ==`);
  for (const [k, v] of Object.entries(cat)) console.log(`${k}: ${pc(...v)}`);
  console.log(`clientes equivocados: ${equivocados}; avisos de «no encuentro» donde no tocaba: ${avisosFalsos}`);
  if (fallos.length) console.log(`Fallos (${fallos.length}):\n${fallos.join('\n')}`);
  db.close();
}

(async () => {
  if (indice.hash !== hashConocimiento(conocimiento, fuera)) throw new Error('Ejecuta node scripts/indexar-asistente.js');
  const embeber = await cargarModelo(path.join(__dirname, '..', 'modelos'));
  if (!embeber) throw new Error('No se pudo cargar el modelo.');
  await evaluar('Con modelo', embeber);
  await evaluar('Solo léxico', null);
  if (args.includes('--datos')) {
    await evaluarDatos('con modelo', embeber);
    await evaluarDatos('solo léxico', null);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
