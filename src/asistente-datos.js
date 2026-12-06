const conocimiento = require('./conocimiento');
const { normalizar } = require('./asistente');
const entidades = require('./entidades');
const consultas = require('./consultas');
const clientesDb = require('./clientes');
const fechas = require('./fechas');

// Une el buscador (src/asistente.js) con las entidades (src/entidades.js) y las consultas a la BD (src/consultas.js).
// Vive aparte de asistente.js porque entidades.js ya importa de él. Todo es de solo lectura.

const RUTA = /^#\/(clientes|facturas|presupuestos|albaranes|proformas)\/(\d+)(?:[?].*)?$/;
const NUEVO = /^#\/(?:facturas|presupuestos|albaranes|proformas)\/nuevo$/;

// Números emitidos reales: las series pueden tener cualquier formato, así que se reconocen comparando con ellos.
const numerosDe = (db) => db.prepare('SELECT numero FROM documentos WHERE numero IS NOT NULL').pluck().all();

// Valida lo que manda el renderer: ids enteros que existan, ruta con el patrón esperado y número normalizado.
function validarOpciones(db, op) {
  const o = op && typeof op === 'object' ? op : {};
  const r = {};
  if (typeof o.id === 'string') r.id = o.id.slice(0, 100);
  if (Number.isInteger(o.cliente_id) && clientesDb.obtener(db, o.cliente_id)) r.cliente_id = o.cliente_id;
  if (typeof o.numero === 'string' && entidades.numeroDocumento(o.numero, numerosDe(db))) r.numero = entidades.numeroDocumento(o.numero, numerosDe(db));
  const m = typeof o.ruta === 'string' ? o.ruta.match(RUTA) : null;
  if (m && db.prepare(`SELECT 1 FROM ${m[1] === 'clientes' ? 'clientes' : 'documentos'} WHERE id = ?`).get(Number(m[2]))) r.ruta = `#/${m[1]}/${Number(m[2])}`;
  const p = o.pendiente;
  if (p && typeof p.id === 'string' && ['cliente_id', 'documento'].includes(p.slot)) r.pendiente = { id: p.id.slice(0, 100), slot: p.slot, texto: typeof p.texto === 'string' ? p.texto.slice(0, 500) : '' };
  return r;
}

// Palabras de la base de conocimiento y de periodos (por sus 4 primeras letras): lo que no está aquí puede ser el nombre de un cliente.
const PERIODO = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre ultimos ultimas proximos proximas pasado pasada anterior primer segundo tercer cuarto desde';
let vocabulario;
const conocido = (p) => {
  vocabulario ??= new Set(`${PERIODO} ${conocimiento.map((e) => normalizar([e.titulo, ...e.preguntas, ...e.respuesta].join(' '))).join(' ')}`.split(' ').map((w) => w.slice(0, 4)));
  return vocabulario.has(p.slice(0, 4));
};
const desconocidas = (texto) => entidades.palabrasDe(texto).filter((p) => p.length >= 4 && !/\d/.test(p) && !conocido(p));

// Los 6 clientes con actividad más reciente (los que no tienen documentos, al final).
const recientes = (db) => db.prepare(`SELECT c.id, c.nombre FROM clientes c LEFT JOIN (SELECT cliente_id, MAX(fecha_emision) AS f FROM documentos GROUP BY cliente_id) d ON d.cliente_id = c.id
  ORDER BY d.f DESC, c.id DESC LIMIT 6`).all();
const fichasDe = (lista) => lista.map(({ id, nombre }) => ({ id, titulo: nombre }));

// Periodo, número y clientes de la pregunta, y el texto que se busca (cliente → «el cliente», número → «la factura»; el periodo se deja).
function extraer(texto, lista, hoy, numeros) {
  // Si ya dice «presupuesto P2026-0003», el número se quita sin más; si no, pasa a ser «la factura».
  const t = entidades.sinNumero(texto, (antes) => (/(factura|presupuesto|albaran|proforma|rectificativa|abono)\s*$/.test(normalizar(antes)) ? ' ' : ' la factura '), numeros);
  const cl = entidades.clientes(t, lista);
  // La sustitución se hace sobre el texto original: el modelo distingue «año» de «ano».
  const crudas = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const alineadas = crudas.length === normalizar(t).split(' ').filter(Boolean).length;
  const busqueda = cl.encontrados.length && alineadas ? [...crudas.slice(0, cl.desde), 'el cliente', ...crudas.slice(cl.hasta + 1)].join(' ') : t;
  const n = normalizar(t);
  // `tipo` (de qué se habla: clientes, facturas…) solo cuenta como dato de la pregunta si es un «cuántos…»; `cuantos`, si la pregunta empieza así.
  return { base: t, busqueda, tipo: entidades.tipo(t), cuenta: /(^| )(cuantos|cuantas|numero de|total de|cantidad de|recuento)( |$)/.test(n), cuantos: /^(cuantos|cuantas)( |$)/.test(n), plural: /(^| )(clientes|mis clientes)( |$)/.test(n),
    numero: entidades.numeroDocumento(texto, numeros), periodo: entidades.periodo(t, hoy), cl: { parciales: [], ...cl }, cliente_id: cl.encontrados.length === 1 ? cl.encontrados[0].id : null };
}

// Responde a una pregunta del usuario. `motor` es el de asistente.crear(); `op` ya pasó por validarOpciones.
// Devuelve lo de motor.buscar y, si la entrada tiene `consulta`: `datos` (resultado), `avisos` y `slots` (lo usado), o `pregunta` ({ id, slot, texto, fichas }) si falta algo.
async function preguntar(motor, db, texto, pantalla, op = {}, { hoy = fechas.hoy(), deps } = {}) {
  const limpio = typeof texto === 'string' ? texto.trim().slice(0, 500) : '';
  const lista = db.prepare('SELECT id, nombre, nif FROM clientes').all(); // shortcut: la lista entera en cada pregunta (ver entidades.clientes)
  const numeros = numerosDe(db);
  const e = extraer(limpio, lista, hoy, numeros);
  const doc = op.ruta?.match(/^#\/(?!clientes)\w+\/(\d+)$/);
  const cli = op.ruta?.match(/^#\/clientes\/(\d+)$/);
  const ruta = { cliente: cli ? Number(cli[1]) : null, documento: doc ? Number(doc[1]) : null };
  const resolver = (r, ent) => resolverConsulta(db, r, ent, { ruta, hoy, deps });

  // Respuesta a «¿de qué cliente?» / «¿qué documento?»: se repite la consulta pendiente con el periodo de la pregunta original.
  const p = op.pendiente;
  if (p && limpio && (p.slot === 'cliente_id' ? e.cliente_id : e.numero)) {
    const r = motor.mostrar(p.id);
    if (r.respuestas[0]?.consulta) {
      const antes = extraer(p.texto, lista, hoy, numeros);
      return resolver(r, { ...antes, numero: e.numero ?? antes.numero, cliente_id: e.cliente_id ?? antes.cliente_id, cl: { encontrados: [], parciales: [] } });
    }
  }

  // Ficha pulsada (sugerencias, «También puede interesarte», clientes de «¿de qué cliente?»); `limpio` es la pregunta original, si la hay.
  if (op.id) {
    const r = motor.mostrar(op.id);
    return r.respuestas[0]?.consulta ? resolver(r, { ...e, cliente_id: op.cliente_id ?? e.cliente_id, numero: op.numero ?? e.numero }) : r;
  }
  if (!limpio) return motor.mostrar('');

  const slots = [];
  if (e.cl.encontrados.length || ruta.cliente) slots.push('cliente_id');
  if (e.periodo) slots.push('periodo');
  if (e.tipo && e.cuenta) slots.push('tipo');
  if (e.numero || ruta.documento) slots.push('numero', 'documento_id');
  const r = await motor.buscar(e.busqueda, pantalla, { slots });
  // «¿Cuántos clientes…?», «mis clientes»: en plural no se habla de un cliente, así que una consulta que lo exige cede el sitio a la siguiente respuesta.
  const exige = (x) => consultas.CONSULTAS[x.consulta]?.requiere.includes('cliente_id');
  const alternativa = e.plural && !e.cliente_id && exige(r.respuestas[0] ?? {}) ? r.respuestas.find((x) => !exige(x)) : null;
  if (alternativa) r.respuestas = [alternativa, ...r.respuestas.filter((x) => x !== alternativa)];
  const [primera] = r.respuestas;
  if (primera?.consulta) return resolver(r, e);
  if (primera?.ir && e.cliente_id) r.respuestas[0] = { ...primera, ir: primera.ir.map(([t, ruta]) => [t, NUEVO.test(ruta) ? `${ruta}?cliente=${e.cliente_id}` : ruta]) };
  return r;
}

// Rellena los slots de la consulta de la primera entrada (pregunta lo que falte, avisa de lo que no encuentra) y la ejecuta.
function resolverConsulta(db, r, e, { ruta, hoy, deps }) {
  const [entrada] = r.respuestas;
  const def = consultas.CONSULTAS[entrada.consulta];
  const admite = (s) => consultas.admite(entrada.consulta, s);
  const slots = {};
  const avisos = [];
  const preguntar = (slot, texto, fichas) => ({ ...r, pregunta: { id: entrada.id, slot, texto, fichas }, slots });

  if (e.periodo && admite('periodo')) slots.periodo = e.periodo;
  if (e.tipo && admite('tipo')) slots.tipo = e.tipo;
  if (e.cuantos && entrada.consulta === 'facturado') slots.contar = true;
  if (admite('cliente_id')) {
    const raras = e.cliente_id || (entrada.consulta === 'contar' && e.tipo) ? [] : desconocidas(e.base);
    if (e.cliente_id) slots.cliente_id = e.cliente_id;
    else if (e.cl.encontrados.length > 1) return preguntar('cliente_id', 'He encontrado varios clientes. ¿Cuál?', fichasDe(e.cl.encontrados));
    else if (e.cl.parciales.length) return preguntar('cliente_id', 'No tengo claro de qué cliente hablas. ¿Cuál de estos?', fichasDe(e.cl.parciales));
    else if (raras.length && def.requiere.includes('cliente_id')) return preguntar('cliente_id', `No encuentro ningún cliente llamado «${raras.join(' ')}». ¿De qué cliente?`, fichasDe(recientes(db)));
    else if (raras.length) avisos.push(`No encuentro ningún cliente llamado «${raras.join(' ')}»; te enseño el total.`);
    else if (ruta.cliente) slots.cliente_id = ruta.cliente;
    else if (def.requiere.includes('cliente_id')) return preguntar('cliente_id', '¿De qué cliente?', fichasDe(recientes(db)));
  }
  if (admite('numero')) {
    if (e.numero) slots.numero = e.numero;
    else if (ruta.documento) slots.documento_id = ruta.documento;
    else return preguntar('documento', '¿Qué documento? Escribe su número, como F2026-0007', []);
  }
  return { ...r, datos: consultas.ejecutar(db, entrada.consulta, slots, { hoy, deps }), avisos, slots };
}

module.exports = { preguntar, validarOpciones };
