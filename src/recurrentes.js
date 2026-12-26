const documentos = require('./documentos');
const clientes = require('./clientes');
const config = require('./config');
const mail = require('./mail');
const fechas = require('./fechas');

const MESES_POR_PERIODO = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };
const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MODOS = ['borrador', 'emitir'];
const MAX_PENDIENTES = 12; // shortcut: más de 12 periodos atrasados se consideran un error de configuración, subir el límite si hay un caso real

const iso = (a, m0, d) => `${a}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Día `dia` del mes (m0: 0-11, admite desbordes), o el último si el mes no tiene tantos días (31 → 28/29 feb, 30 abr…).
function enMes(anio, m0, dia) {
  const d = new Date(Date.UTC(anio, m0, 1));
  const a = d.getUTCFullYear();
  const m = d.getUTCMonth();
  return iso(a, m, Math.min(dia, new Date(Date.UTC(a, m + 1, 0)).getUTCDate()));
}

function siguienteFecha(fecha, periodicidad, dia) {
  const [a, m] = fecha.split('-').map(Number);
  return enMes(a, m - 1 + MESES_POR_PERIODO[periodicidad], dia);
}

// Primera fecha de la serie que no es anterior a `inicio`.
function primeraFecha(inicio, dia) {
  const [a, m] = inicio.split('-').map(Number);
  const esteMes = enMes(a, m - 1, dia);
  return esteMes >= inicio ? esteMes : enMes(a, m, dia);
}

// Periodo facturado: "noviembre 2026", "octubre a diciembre 2026", "noviembre 2026 a enero 2027".
function nombrePeriodo(fecha, periodicidad) {
  const [a, m] = fecha.split('-').map(Number);
  const n = MESES_POR_PERIODO[periodicidad];
  if (n === 1) return `${NOMBRES_MES[m - 1]} ${a}`;
  const fin = new Date(Date.UTC(a, m - 1 + n - 1, 1));
  const [af, mf] = [fin.getUTCFullYear(), fin.getUTCMonth()];
  return af === a ? `${NOMBRES_MES[m - 1]} a ${NOMBRES_MES[mf]} ${a}` : `${NOMBRES_MES[m - 1]} ${a} a ${NOMBRES_MES[mf]} ${af}`;
}

// Variables de texto: {mes} {año} {periodo}. Las desconocidas se dejan tal cual.
function sustituir(texto, fecha, periodicidad) {
  const [a, m] = fecha.split('-').map(Number);
  const v = { mes: NOMBRES_MES[m - 1], año: String(a), periodo: nombrePeriodo(fecha, periodicidad) };
  return String(texto ?? '').replace(/\{(\p{L}+)\}/gu, (x, k) => v[k] ?? x);
}

function validar(db, d) {
  const r = {
    nombre: String(d.nombre ?? '').trim(), cliente_id: Number(d.cliente_id), serie_id: Number(d.serie_id), periodicidad: d.periodicidad,
    dia_del_mes: Number(d.dia_del_mes), fecha_inicio: d.fecha_inicio, fecha_fin: d.fecha_fin || null, modo: d.modo,
    enviar_email: d.modo === 'emitir' && d.enviar_email ? 1 : 0, activa: d.activa === false || d.activa === 0 ? 0 : 1,
    plantilla: {
      regimen: d.plantilla?.regimen ?? 'general', apartado_exencion: d.plantilla?.apartado_exencion ?? null, irpf_pct: Number(d.plantilla?.irpf_pct ?? 0),
      forma_pago: d.plantilla?.forma_pago ?? '', notas: d.plantilla?.notas ?? '', lineas: d.plantilla?.lineas ?? [],
      direccion_entrega: String(d.plantilla?.direccion_entrega ?? '').trim(), descuento_pp_pct: Number(d.plantilla?.descuento_pp_pct ?? 0), // el rango 0-100 lo valida calcular
    },
  };
  if (!r.nombre) throw new Error('El nombre es obligatorio.');
  if (!MESES_POR_PERIODO[r.periodicidad]) throw new Error('Periodicidad no válida.');
  if (!Number.isInteger(r.dia_del_mes) || r.dia_del_mes < 1 || r.dia_del_mes > 31) throw new Error('El día del mes debe estar entre 1 y 31.');
  if (!fechas.esFecha(r.fecha_inicio)) throw new Error('La fecha de inicio no es válida.');
  if (r.fecha_fin && (!fechas.esFecha(r.fecha_fin) || r.fecha_fin < r.fecha_inicio)) throw new Error('La fecha de fin no es válida o es anterior al inicio.');
  if (!MODOS.includes(r.modo)) throw new Error('Modo no válido.');
  const serie = db.prepare('SELECT tipo FROM series WHERE id = ?').get(r.serie_id);
  if (serie?.tipo !== 'factura') throw new Error('Elige una serie de facturas.');
  const cliente = clientes.obtener(db, r.cliente_id);
  if (!cliente) throw new Error('Elige un cliente.');
  if (!r.plantilla.lineas.length) throw new Error('Añade al menos un concepto.');
  r.plantilla.lineas.forEach((l, i) => { if (!String(l.descripcion ?? '').trim()) throw new Error(`Concepto ${i + 1}: la descripción es obligatoria.`); });
  documentos.calcularDocumento(r.plantilla, cliente); // lanza si hay importes o IVA no válidos
  return r;
}

const fila = (r) => r && { ...r, plantilla: JSON.parse(r.plantilla), enviar_email: !!r.enviar_email, activa: !!r.activa };

const listar = (db) => db.prepare(`SELECT r.*, c.nombre AS cliente_nombre FROM recurrentes r JOIN clientes c ON c.id = r.cliente_id ORDER BY r.nombre`).all().map(fila);
const obtener = (db, id) => fila(db.prepare('SELECT * FROM recurrentes WHERE id = ?').get(id)) ?? null;

// Al reactivar no se factura lo que duró la pausa: se salta a la primera fecha que no haya pasado.
function sinPausa(r, fecha, hoy) {
  while (fecha < hoy) fecha = siguienteFecha(fecha, r.periodicidad, r.dia_del_mes);
  if (r.fecha_fin && fecha > r.fecha_fin) throw new Error(`Terminó el ${r.fecha_fin.split('-').reverse().join('/')}. Cambia la fecha de fin para activarla.`);
  return fecha;
}

function guardar(db, datos, { hoy = fechas.hoy() } = {}) {
  const r = validar(db, datos);
  const valores = { ...r, plantilla: JSON.stringify(r.plantilla) };
  if (datos.id) {
    const previa = obtener(db, datos.id);
    if (!previa) throw new Error('La factura recurrente no existe.');
    // Si ya ha generado algo, nunca se vuelve atrás: se conserva el mes de la próxima fecha y solo cambia el día.
    const primera = primeraFecha(r.fecha_inicio, r.dia_del_mes);
    const sinEstrenar = previa.proxima_fecha === primeraFecha(previa.fecha_inicio, previa.dia_del_mes);
    const [a, m] = previa.proxima_fecha.split('-').map(Number);
    const mismoMes = enMes(a, m - 1, r.dia_del_mes);
    valores.proxima_fecha = sinEstrenar || mismoMes < primera ? primera : mismoMes;
    if (r.activa && !previa.activa) valores.proxima_fecha = sinPausa(r, valores.proxima_fecha, hoy);
    db.prepare(`UPDATE recurrentes SET nombre=@nombre, cliente_id=@cliente_id, serie_id=@serie_id, plantilla=@plantilla, periodicidad=@periodicidad,
      dia_del_mes=@dia_del_mes, fecha_inicio=@fecha_inicio, fecha_fin=@fecha_fin, proxima_fecha=@proxima_fecha, modo=@modo, enviar_email=@enviar_email,
      activa=@activa, ultimo_error=NULL WHERE id=@id`).run({ ...valores, id: datos.id });
    return obtener(db, datos.id);
  }
  valores.proxima_fecha = primeraFecha(r.fecha_inicio, r.dia_del_mes);
  const { lastInsertRowid } = db.prepare(`INSERT INTO recurrentes (nombre, cliente_id, serie_id, plantilla, periodicidad, dia_del_mes, fecha_inicio, fecha_fin,
    proxima_fecha, modo, enviar_email, activa) VALUES (@nombre, @cliente_id, @serie_id, @plantilla, @periodicidad, @dia_del_mes, @fecha_inicio, @fecha_fin,
    @proxima_fecha, @modo, @enviar_email, @activa)`).run(valores);
  return obtener(db, Number(lastInsertRowid));
}

// Los documentos ya generados conservan su recurrente_id (sin FK, igual que productos en líneas).
const borrar = (db, id) => { db.prepare('DELETE FROM recurrentes WHERE id = ?').run(id); };

function activar(db, id, activa, { hoy = fechas.hoy() } = {}) {
  const r = obtener(db, id);
  if (!r) throw new Error('La factura recurrente no existe.');
  const proxima = activa && !r.activa ? sinPausa(r, r.proxima_fecha, hoy) : r.proxima_fecha;
  db.prepare('UPDATE recurrentes SET activa = ?, proxima_fecha = ? WHERE id = ?').run(activa ? 1 : 0, proxima, id);
  return obtener(db, id);
}

// Crea el documento del periodo `r.proxima_fecha` y avanza la fecha, todo en una transacción (idempotente).
// La fecha de emisión es la de hoy, no la programada, para no romper el orden correlativo de la serie.
function generarUna(db, r, hoy) {
  return db.transaction(() => {
    const p = r.plantilla;
    const cliente = clientes.obtener(db, r.cliente_id);
    const dias = cliente.dias_vencimiento ?? config.obtener(db).defectos.dias_vencimiento;
    const sust = (t) => sustituir(t, r.proxima_fecha, r.periodicidad);
    const borrador = documentos.guardar(db, {
      tipo: 'factura', serie_id: r.serie_id, cliente_id: r.cliente_id, fecha_emision: hoy, fecha_vencimiento: fechas.sumarDias(hoy, dias),
      regimen: p.regimen, apartado_exencion: p.apartado_exencion, irpf_pct: p.irpf_pct, forma_pago: p.forma_pago, notas: sust(p.notas),
      direccion_entrega: p.direccion_entrega ?? '', descuento_pp_pct: p.descuento_pp_pct ?? 0, // las plantillas guardadas antes no los tienen
      lineas: p.lineas.map((l) => ({ ...l, descripcion: sust(l.descripcion) })), recurrente_id: r.id,
    });
    const doc = r.modo === 'emitir' ? documentos.emitir(db, borrador.id, { hoy }) : borrador;
    const siguiente = siguienteFecha(r.proxima_fecha, r.periodicidad, r.dia_del_mes);
    const terminada = r.fecha_fin && siguiente > r.fecha_fin;
    db.prepare('UPDATE recurrentes SET proxima_fecha = ?, activa = ?, ultimo_error = NULL WHERE id = ?').run(siguiente, terminada || !r.activa ? 0 : 1, r.id); // «Generar ahora» no reactiva una pausada
    return doc;
  })();
}

// Genera todo lo pendiente de las recurrentes activas. Un fallo en una no impide las demás ni pierde nada: queda en `ultimo_error`.
// shortcut: solo genera con la app abierta; si hace falta puntualidad exacta, añadir un servicio o una tarea programada de Windows.
async function ejecutar(db, deps, { hoy = fechas.hoy() } = {}) {
  const generadas = [];
  const errores = [];
  // Las que ya pasaron su fecha de fin se desactivan sin generar nada más.
  db.prepare('UPDATE recurrentes SET activa = 0 WHERE activa = 1 AND fecha_fin IS NOT NULL AND proxima_fecha > fecha_fin').run();
  for (const id of db.prepare('SELECT id FROM recurrentes WHERE activa = 1 ORDER BY id').all().map((x) => x.id)) {
    let r = obtener(db, id);
    const pendientes = (() => { let n = 0; let f = r.proxima_fecha; while (f <= hoy && (!r.fecha_fin || f <= r.fecha_fin) && n <= MAX_PENDIENTES) { n++; f = siguienteFecha(f, r.periodicidad, r.dia_del_mes); } return n; })();
    if (pendientes > MAX_PENDIENTES) {
      const error = `Hay más de ${MAX_PENDIENTES} periodos pendientes; revisa la fecha de inicio o usa "Generar ahora".`;
      db.prepare('UPDATE recurrentes SET ultimo_error = ? WHERE id = ?').run(error, id);
      errores.push({ recurrente_id: id, error });
      continue;
    }
    while (r.activa && r.proxima_fecha <= hoy) {
      try {
        const doc = generarUna(db, r, hoy);
        generadas.push({ recurrente_id: id, documento_id: doc.id, numero: doc.numero, enviar: doc.estado === 'emitida' && r.enviar_email });
        r = obtener(db, id);
      } catch (e) {
        db.prepare('UPDATE recurrentes SET ultimo_error = ? WHERE id = ?').run(e.message, id);
        errores.push({ recurrente_id: id, error: e.message });
        break;
      }
    }
  }
  for (const g of generadas.filter((x) => x.enviar)) await mail.enviarAutomatico(db, g.documento_id, deps); // fuera de la transacción; si falla queda en `envios`
  return { generadas: generadas.map(({ enviar, ...g }) => g), errores };
}

// "Generar ahora": el documento del próximo periodo, aunque todavía no toque.
async function generarAhora(db, id, deps, { hoy = fechas.hoy() } = {}) {
  const r = obtener(db, id);
  if (!r) throw new Error('La factura recurrente no existe.');
  if (r.fecha_fin && r.proxima_fecha > r.fecha_fin) throw new Error(`Terminó el ${r.fecha_fin.split('-').reverse().join('/')}. Cambia la fecha de fin para generar más.`);
  const doc = generarUna(db, r, hoy);
  if (doc.estado === 'emitida' && r.enviar_email) await mail.enviarAutomatico(db, doc.id, deps);
  return doc;
}

module.exports = { siguienteFecha, primeraFecha, nombrePeriodo, sustituir, listar, obtener, guardar, borrar, activar, ejecutar, generarAhora, MAX_PENDIENTES };
