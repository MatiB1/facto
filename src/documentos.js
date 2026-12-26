const { calcular } = require('./calc');
const { REGIMENES } = require('./regimenes');
const config = require('./config');
const clientes = require('./clientes');
const { nifValido } = require('./nif');
const fechas = require('./fechas');
const verifactu = require('./verifactu');
const cobros = require('./cobros');
const series = require('./series');
const { TRIGGERS, sinTildes } = require('./db');

const TIPOS = ['factura', 'rectificativa', 'presupuesto', 'proforma', 'albaran'];
const FISCALES = ['factura', 'rectificativa']; // con efectos fiscales: numeración correlativa, inmutables, registro Verifactu
const CAMPOS = ['tipo', 'serie_id', 'fecha_emision', 'fecha_operacion', 'fecha_vencimiento', 'cliente_id', 'regimen',
  'apartado_exencion', 'irpf_pct', 'forma_pago', 'notas', 'rectifica_id', 'tipo_rectificativa', 'motivo', 'origen_id', 'recurrente_id'];
const COLUMNAS_LINEA = 'id, orden, producto_id, descripcion, cantidad, precio_unitario, descuento_pct, tipo_iva, base, albaran_id';

const fila = (db, id) => db.prepare('SELECT * FROM documentos WHERE id = ?').get(id);
const serieDeTipo = (db, tipo) => db.prepare('SELECT id FROM series WHERE tipo = ? ORDER BY id LIMIT 1').get(tipo)?.id;
const lineasDe = (db, id) => db.prepare(`SELECT ${COLUMNAS_LINEA} FROM lineas WHERE documento_id = ? ORDER BY orden`).all(id);

function obtener(db, id) {
  const f = db.prepare('SELECT d.*, (SELECT f.numero FROM documentos f WHERE f.id = d.factura_id) AS factura_numero FROM documentos d WHERE d.id = ?').get(id);
  if (!f) return null;
  const json = (s) => (s ? JSON.parse(s) : null);
  return { ...f, desglose: json(f.desglose) ?? [], cliente_snapshot: json(f.cliente_snapshot), emisor_snapshot: json(f.emisor_snapshot), lineas: lineasDe(db, id),
    // también los de sus líneas: al anular la factura los albaranes se liberan, pero su PDF sigue citándolos
    albaranes: db.prepare(`SELECT id, numero, fecha_emision FROM documentos WHERE factura_id = @id
      OR id IN (SELECT albaran_id FROM lineas WHERE documento_id = @id) ORDER BY fecha_emision, id`).all({ id }) };
}

// Valores iniciales de un documento nuevo; el editor los completa al elegir cliente.
function nuevo(db, tipo, { hoy = fechas.hoy() } = {}) {
  if (!TIPOS.includes(tipo)) throw new Error('Tipo de documento no válido.');
  const { defectos, emisor } = config.obtener(db);
  return {
    tipo, serie_id: serieDeTipo(db, tipo), fecha_emision: hoy, fecha_operacion: null,
    fecha_vencimiento: fechas.sumarDias(hoy, defectos.dias_vencimiento), cliente_id: null, regimen: 'general',
    apartado_exencion: null, irpf_pct: defectos.irpf, forma_pago: emisor?.iban ? 'Transferencia' : '', notas: '', direccion_entrega: '', descuento_pp_pct: 0, lineas: [],
  };
}

function calcularDocumento(d, cliente) {
  return calcular({
    lineas: d.lineas ?? [], regimen: d.regimen, recargo_equivalencia: !!cliente?.recargo_equivalencia,
    irpf_pct: d.irpf_pct, descuento_pp_pct: d.descuento_pp_pct, apartado: d.apartado_exencion,
  });
}

// El recargo de equivalencia de una rectificativa es el de la factura que rectifica, aunque la ficha del cliente haya cambiado después.
function clienteDeCalculo(db, d, cliente) {
  const original = d.tipo === 'rectificativa' && d.rectifica_id ? fila(db, d.rectifica_id) : null;
  return original?.cliente_snapshot ? { ...cliente, recargo_equivalencia: JSON.parse(original.cliente_snapshot).recargo_equivalencia } : cliente;
}

// Crea o actualiza un borrador, recalculando y guardando sus totales.
function guardar(db, d) {
  const previo = d.id ? fila(db, d.id) : null;
  if (d.id && !previo) throw new Error('El documento no existe.');
  if (previo && previo.estado !== 'borrador') throw new Error('Solo se pueden editar los borradores.');
  const tipo = previo?.tipo ?? d.tipo;
  const regimen = d.regimen ?? 'general';

  if (!TIPOS.includes(tipo)) throw new Error('Tipo de documento no válido.');
  if (!REGIMENES[regimen]) throw new Error('Régimen fiscal no válido.');
  const serie = db.prepare('SELECT tipo FROM series WHERE id = ?').get(d.serie_id);
  if (!serie || serie.tipo !== tipo) throw new Error('La serie no corresponde al tipo de documento.');
  if (!fechas.esFecha(d.fecha_emision)) throw new Error('La fecha de emisión no es válida.');
  for (const [campo, nombre] of [['fecha_operacion', 'de operación'], ['fecha_vencimiento', 'de vencimiento']]) {
    if (d[campo] && !fechas.esFecha(d[campo])) throw new Error(`La fecha ${nombre} no es válida.`);
  }
  const cliente = d.cliente_id ? clientes.obtener(db, d.cliente_id) : null;
  if (!cliente) throw new Error('Elige un cliente.');
  if (tipo === 'rectificativa' && d.rectifica_id) {
    const original = fila(db, d.rectifica_id);
    if (original?.tipo !== 'factura' || original.estado !== 'emitida') throw new Error('Solo se puede rectificar una factura emitida.');
  }
  const lineas = d.lineas ?? [];
  lineas.forEach((l, i) => { if (!String(l.descripcion ?? '').trim()) throw new Error(`Concepto ${i + 1}: la descripción es obligatoria.`); });

  const r = calcularDocumento({ ...d, regimen }, clienteDeCalculo(db, { ...d, tipo }, cliente)); // lanza si hay importes o IVA no válidos
  const valores = Object.fromEntries(CAMPOS.map((k) => [k, d[k] ?? null]));
  Object.assign(valores, {
    tipo, regimen, irpf_pct: Number(d.irpf_pct ?? 0), forma_pago: d.forma_pago ?? '', notas: d.notas ?? '',
    direccion_entrega: String(d.direccion_entrega ?? '').trim(), descuento_pp_pct: Number(d.descuento_pp_pct ?? 0),
    base: r.base, cuota_iva: r.cuota_iva, cuota_re: r.cuota_re, retencion: r.retencion, total: r.total, desglose: JSON.stringify(r.desglose),
  });
  const columnas = Object.keys(valores);

  return db.transaction(() => {
    let id = d.id;
    if (id) {
      db.prepare(`UPDATE documentos SET ${columnas.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...valores, id });
      db.prepare('DELETE FROM lineas WHERE documento_id = ?').run(id);
    } else {
      id = Number(db.prepare(`INSERT INTO documentos (${columnas.join(', ')}) VALUES (${columnas.map((k) => `@${k}`).join(', ')})`).run(valores).lastInsertRowid);
    }
    const insertar = db.prepare(`INSERT INTO lineas (documento_id, orden, producto_id, descripcion, cantidad, precio_unitario, descuento_pct, tipo_iva, base, albaran_id)
      VALUES (@documento_id, @orden, @producto_id, @descripcion, @cantidad, @precio_unitario, @descuento_pct, @tipo_iva, @base, @albaran_id)`);
    r.lineas.forEach((l, i) => insertar.run({
      documento_id: id, orden: i, producto_id: l.producto_id ?? null, descripcion: String(l.descripcion).trim(),
      cantidad: Number(l.cantidad), precio_unitario: l.precio_unitario, descuento_pct: Number(l.descuento_pct ?? 0), tipo_iva: l.tipo_iva, base: l.base,
      albaran_id: l.albaran_id ?? null,
    }));
    return obtener(db, id);
  })();
}

// Un borrador se borra sin más. Un documento emitido solo con { forzar: true } (pruebas): rompe la numeración correlativa y el registro Verifactu.
function borrar(db, id, { forzar = false } = {}) {
  const f = fila(db, id);
  if (!f) return;
  if (f.estado === 'borrador') {
    db.prepare('DELETE FROM documentos WHERE id = ?').run(id);
    return;
  }
  if (!forzar) throw new Error('Este documento está emitido. Para borrarlo hay que confirmarlo.');
  const ref = db.prepare('SELECT tipo, numero FROM documentos WHERE rectifica_id = ? OR origen_id = ?').get(id, id);
  if (ref) throw new Error(`Borra antes la ${ref.tipo} ${ref.numero ?? '(en borrador)'}.`);
  db.transaction(() => { // el DDL también se deshace si algo falla, así que los triggers nunca quedan sin crear
    const quitados = Object.keys(TRIGGERS);
    quitados.forEach((t) => db.exec(`DROP TRIGGER ${t}`));
    for (const t of ['cobros', 'envios', 'registros_facturacion']) db.prepare(`DELETE FROM ${t} WHERE documento_id = ?`).run(id);
    db.prepare('DELETE FROM documentos WHERE id = ?').run(id);
    quitados.forEach((t) => db.exec(TRIGGERS[t]));
    // Si era el último número de su serie y año, la siguiente factura lo reutiliza.
    const serie = db.prepare('SELECT * FROM series WHERE id = ?').get(f.serie_id);
    const anio = Number(f.fecha_emision.slice(0, 4));
    const c = db.prepare('SELECT ultimo FROM contadores WHERE serie_id = ? AND anio = ?').get(f.serie_id, anio);
    if (c && f.numero === series.formatear(serie.formato, serie.prefijo, anio, c.ultimo)) {
      db.prepare('UPDATE contadores SET ultimo = ultimo - 1 WHERE serie_id = ? AND anio = ?').run(f.serie_id, anio);
    }
  })();
}

function validarIdentificacionCliente(c, reg) {
  if (!c.nif) throw new Error(`Falta el NIF o identificación fiscal de ${c.nombre}. Añádelo en su ficha para poder emitir.`);
  const nacional = c.pais === 'ES' && c.tipo_id === 'NIF';
  if (nacional && !nifValido(c.nif)) throw new Error('El NIF del cliente no es válido.');
  if (reg.exigeNifIva && (c.tipo_id !== 'NIF-IVA' || c.pais === 'ES')) {
    throw new Error('Este régimen exige un cliente de otro país de la UE con tipo de identificación NIF-IVA.');
  }
}

// Asigna número, congela los datos de cliente y emisor y deja el documento emitido. Todo en una transacción.
function emitir(db, id, { hoy = fechas.hoy(), ahora = new Date() } = {}) {
  return db.transaction(() => {
    const doc = obtener(db, id);
    if (!doc) throw new Error('El documento no existe.');
    if (doc.estado !== 'borrador') throw new Error('El documento ya está emitido.');
    if (!doc.lineas.length) throw new Error('Añade al menos un concepto.');
    const { emisor } = config.obtener(db);
    if (!emisor) throw new Error('Configura primero los datos del emisor.');
    const cliente = clientes.obtener(db, doc.cliente_id);
    const serie = db.prepare('SELECT * FROM series WHERE id = ?').get(doc.serie_id);
    const fiscal = FISCALES.includes(doc.tipo);

    if (fiscal) {
      validarIdentificacionCliente(cliente, REGIMENES[doc.regimen]);
      if (doc.fecha_emision > hoy) throw new Error('La fecha de emisión no puede ser futura.');
      const ultima = db.prepare("SELECT MAX(fecha_emision) AS f FROM documentos WHERE serie_id = ? AND estado = 'emitida'").get(serie.id).f;
      if (ultima && doc.fecha_emision < ultima) {
        throw new Error(`La última factura de la serie ${serie.prefijo} es del ${ultima.split('-').reverse().join('/')}. Pon esa fecha o una posterior.`);
      }
    }
    if (doc.tipo === 'rectificativa') {
      if (!doc.rectifica_id) throw new Error('Indica la factura que se rectifica.');
      if (!doc.tipo_rectificativa) throw new Error('Indica el tipo de rectificación.');
      if (!String(doc.motivo ?? '').trim()) throw new Error('Indica el motivo de la rectificación.');
    }

    const r = calcularDocumento(doc, clienteDeCalculo(db, doc, cliente));
    const neto = doc.tipo === 'rectificativa' ? cobros.resumen(db, doc.rectifica_id).total + r.total : null;
    if (r.total < 0 && neto < 0) throw new Error('La rectificativa resta más de lo que queda por rectificar de la factura original. Revisa los importes o elimina este borrador.');
    const anio = Number(doc.fecha_emision.slice(0, 4));
    const { ultimo } = db.prepare(`INSERT INTO contadores (serie_id, anio, ultimo) VALUES (?, ?, 1)
      ON CONFLICT (serie_id, anio) DO UPDATE SET ultimo = ultimo + 1 RETURNING ultimo`).get(serie.id, anio);
    const numero = series.formatear(serie.formato, serie.prefijo, anio, ultimo);
    const otro = db.prepare('SELECT s.prefijo FROM documentos d JOIN series s ON s.id = d.serie_id WHERE d.numero = ?').get(numero);
    if (otro) throw new Error(`El número ${numero} ya existe (serie ${otro.prefijo}). Cambia el formato o el último número en Configuración → Series.`);

    db.prepare(`UPDATE documentos SET numero = @numero, estado = 'emitida', cliente_snapshot = @cliente, emisor_snapshot = @emisor,
      base = @base, cuota_iva = @cuota_iva, cuota_re = @cuota_re, retencion = @retencion, total = @total, desglose = @desglose WHERE id = @id`)
      .run({ id, numero, cliente: JSON.stringify(cliente), emisor: JSON.stringify(emisor), base: r.base, cuota_iva: r.cuota_iva,
        cuota_re: r.cuota_re, retencion: r.retencion, total: r.total, desglose: JSON.stringify(r.desglose) });
    // Factura anulada por completo: sus albaranes vuelven a estar pendientes de facturar.
    if (neto === 0) db.prepare('UPDATE documentos SET factura_id = NULL WHERE factura_id = ?').run(doc.rectifica_id);
    const emitido = obtener(db, id);
    if (fiscal) verifactu.registrarAlta(db, emitido, { ahora }); // misma transacción: sin registro no hay factura
    return emitido;
  })();
}

// Nuevo borrador a partir de otro documento (duplicar, convertir, rectificar, recurrentes). `cambios` pisa cualquier campo.
function crearBorradorDesde(db, origenId, cambios = {}, { hoy = fechas.hoy() } = {}) {
  const o = obtener(db, origenId);
  if (!o) throw new Error('El documento de origen no existe.');
  const tipo = cambios.tipo ?? o.tipo;
  const cliente = clientes.obtener(db, cambios.cliente_id ?? o.cliente_id);
  const dias = cliente.dias_vencimiento ?? config.obtener(db).defectos.dias_vencimiento;
  return guardar(db, {
    tipo, serie_id: tipo === o.tipo ? o.serie_id : serieDeTipo(db, tipo), fecha_emision: hoy, fecha_operacion: null,
    fecha_vencimiento: fechas.sumarDias(hoy, dias), cliente_id: o.cliente_id, regimen: o.regimen, apartado_exencion: o.apartado_exencion,
    irpf_pct: o.irpf_pct, forma_pago: o.forma_pago, notas: o.notas, direccion_entrega: o.direccion_entrega, descuento_pp_pct: o.descuento_pp_pct,
    lineas: copiarLineas(o.lineas),
    ...cambios,
  });
}

// Sin albaran_id: un duplicado, una rectificativa o una conversión no tiene albaranes enlazados.
const copiarLineas = (lineas, factor = 1) => lineas.map(({ producto_id, descripcion, cantidad, precio_unitario, descuento_pct, tipo_iva }) =>
  ({ producto_id, descripcion, cantidad: cantidad * factor, precio_unitario, descuento_pct, tipo_iva }));

// Rectificación por diferencias: borrador con todas las líneas en negativo; el usuario deja solo las que corrige.
function rectificar(db, facturaId, opciones) {
  const f = obtener(db, facturaId);
  if (f?.tipo !== 'factura' || f.estado !== 'emitida') throw new Error('Solo se puede rectificar una factura emitida.');
  return crearBorradorDesde(db, facturaId, {
    tipo: 'rectificativa', rectifica_id: facturaId, tipo_rectificativa: 'R1', motivo: '', lineas: copiarLineas(f.lineas, -1),
  }, opciones);
}

// Anula una factura emitida con una rectificativa R1 por el total en negativo, emitida en la misma transacción.
function anular(db, facturaId, motivo, opciones) {
  motivo = String(motivo ?? '').trim();
  return db.transaction(() => {
    const f = obtener(db, facturaId);
    if (f?.tipo !== 'factura' || f.estado !== 'emitida') throw new Error('Solo se puede anular una factura emitida.');
    const neto = cobros.resumen(db, facturaId);
    if (neto.estado_cobro === 'anulada') throw new Error('La factura ya está anulada.');
    if (neto.total !== f.total) throw new Error('La factura ya tiene rectificativas emitidas; anúlala con una rectificativa manual.');
    if (!motivo) throw new Error('Indica el motivo de la anulación.');
    const r = rectificar(db, facturaId, opciones);
    guardar(db, { ...r, motivo });
    return emitir(db, r.id, opciones);
  })();
}

// Presupuesto o proforma emitido -> borrador de factura enlazado (origen_id). El presupuesto pasa a aceptado.
function convertir(db, id, opciones) {
  const o = obtener(db, id);
  if (!['presupuesto', 'proforma'].includes(o?.tipo) || o.estado !== 'emitida') throw new Error('Solo se puede convertir un presupuesto o proforma emitido.');
  const previa = db.prepare("SELECT id, numero FROM documentos WHERE origen_id = ? AND tipo = 'factura'").all(id)
    .find((f) => cobros.resumen(db, f.id)?.estado_cobro !== 'anulada'); // si se anuló, se puede volver a facturar
  if (previa) throw new Error(`Ya existe la factura ${previa.numero ?? '(en borrador)'} creada desde este documento.`);
  return db.transaction(() => {
    const factura = crearBorradorDesde(db, id, { tipo: 'factura', origen_id: id }, opciones);
    if (o.tipo === 'presupuesto') db.prepare("UPDATE documentos SET estado_presupuesto = 'aceptado' WHERE id = ?").run(id);
    return factura;
  })();
}

// Albaranes emitidos del mismo cliente -> un borrador de factura. Los albaranes quedan enlazados (factura_id) al crearlo;
// si se borra el borrador vuelven a pendientes (ON DELETE SET NULL).
// shortcut: facturación parcial = editar el borrador; lo que se quite no se reasigna a otro albarán. Upgrade: líneas con albaran_linea_id.
function facturarAlbaranes(db, ids, opciones) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('Elige al menos un albarán.');
  return db.transaction(() => {
    const albaranes = [...new Set(ids)].map((id) => {
      const a = obtener(db, id);
      if (a?.tipo !== 'albaran') throw new Error('El documento no es un albarán.');
      if (a.estado !== 'emitida') throw new Error(`El albarán del ${a.fecha_emision} está en borrador: emítelo antes de facturarlo.`);
      if (a.factura_id) throw new Error(`El albarán ${a.numero} ya está facturado en ${a.factura_numero ?? 'una factura en borrador'}.`);
      return a;
    }).sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision) || a.id - b.id);
    const [primero] = albaranes;
    for (const a of albaranes) {
      if (a.cliente_id !== primero.cliente_id) throw new Error(`El albarán ${a.numero} es de otro cliente que ${primero.numero}: una factura es de un solo cliente.`);
      if (a.regimen !== primero.regimen || a.apartado_exencion !== primero.apartado_exencion || a.irpf_pct !== primero.irpf_pct) {
        throw new Error(`Los albaranes ${primero.numero} y ${a.numero} tienen distinto régimen o IRPF: no se pueden mezclar en una factura.`);
      }
    }
    const distinto = albaranes.find((a) => a.descuento_pp_pct !== primero.descuento_pp_pct);
    if (distinto) throw new Error(`Los albaranes ${primero.numero} y ${distinto.numero} tienen distinto descuento por pronto pago: no se pueden mezclar en una factura.`);
    const lista = `Albaranes: ${albaranes.map((a) => a.numero).join(', ')}`;
    const factura = crearBorradorDesde(db, primero.id, {
      tipo: 'factura', origen_id: null, lineas: albaranes.flatMap((a) => copiarLineas(a.lineas).map((l) => ({ ...l, albaran_id: a.id }))),
      notas: primero.notas ? `${lista}
${primero.notas}` : lista,
    }, opciones);
    db.prepare(`UPDATE documentos SET factura_id = ? WHERE id IN (${albaranes.map(() => '?').join(', ')})`).run(factura.id, ...albaranes.map((a) => a.id));
    return factura;
  })();
}

function estadoPresupuesto(db, id, estado) {
  const o = fila(db, id);
  if (o?.tipo !== 'presupuesto' || o.estado !== 'emitida') throw new Error('Solo un presupuesto emitido tiene aceptación.');
  if (![null, 'aceptado', 'rechazado'].includes(estado)) throw new Error('Estado de presupuesto no válido.');
  db.prepare('UPDATE documentos SET estado_presupuesto = ? WHERE id = ?').run(estado, id);
  return obtener(db, id);
}

// '1.234,56' -> ese importe exacto en céntimos; '1234' -> de 1.234,00 a 1.234,99. Si no es un importe, un rango imposible.
function importeBuscado(texto) {
  const m = texto.trim().replace(/\s*€$/, '').match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/);
  if (!m) return [1, 0];
  const euros = Number(m[1].replace(/\./g, '')) * 100;
  return m[2] === undefined ? [euros, euros + 99] : Array(2).fill(euros + Number(m[2].padEnd(2, '0')));
}

// filtros: { tipos: [...], estado, desde, hasta, cliente_id, texto (número, cliente, concepto o importe) }
function listar(db, { tipos = TIPOS, estado, desde, hasta, cliente_id, texto, estado_cobro, estado_albaran } = {}) {
  const donde = [`d.tipo IN (${tipos.map(() => '?').join(', ')})`];
  const params = [...tipos];
  const filtro = (cond, ...valores) => { donde.push(cond); params.push(...valores); };
  if (estado) filtro('d.estado = ?', estado);
  if (desde) filtro('d.fecha_emision >= ?', desde);
  if (hasta) filtro('d.fecha_emision <= ?', hasta);
  if (cliente_id) filtro('d.cliente_id = ?', cliente_id);
  if (texto?.trim()) {
    const like = `%${sinTildes(texto.trim())}%`;
    const [desdeImporte, hastaImporte] = importeBuscado(texto);
    filtro(`(sin_tildes(d.numero) LIKE ? OR sin_tildes(COALESCE(json_extract(d.cliente_snapshot, '$.nombre'), c.nombre)) LIKE ?
      OR EXISTS (SELECT 1 FROM lineas l WHERE l.documento_id = d.id AND sin_tildes(l.descripcion) LIKE ?) OR ABS(d.total) BETWEEN ? AND ?)`, like, like, like, desdeImporte, hastaImporte);
  }
  if (estado_albaran) filtro(estado_albaran === 'facturado' ? 'd.factura_id IS NOT NULL' : "d.factura_id IS NULL AND d.estado = 'emitida'");
  const estadosCobro = tipos.includes('factura') ? cobros.estados(db) : null;
  return db.prepare(`SELECT d.id, d.tipo, d.numero, d.estado, d.estado_presupuesto, d.fecha_emision, d.fecha_vencimiento, d.base, d.total, d.cliente_id, d.factura_id,
      (SELECT f.numero FROM documentos f WHERE f.id = d.factura_id) AS factura_numero,
      COALESCE(json_extract(d.cliente_snapshot, '$.nombre'), c.nombre) AS cliente_nombre,
      (SELECT e.estado FROM envios e WHERE e.documento_id = d.id ORDER BY e.id DESC LIMIT 1) AS ultimo_envio
    FROM documentos d JOIN clientes c ON c.id = d.cliente_id
    WHERE ${donde.join(' AND ')} ORDER BY d.fecha_emision DESC, d.id DESC`).all(params)
    .map((d) => (d.tipo === 'factura' && d.estado === 'emitida' ? { ...d, estado_cobro: estadosCobro.get(d.id) } : d))
    .filter((d) => !estado_cobro || d.estado_cobro === estado_cobro);
}

module.exports = { nuevo, obtener, guardar, borrar, emitir, crearBorradorDesde, rectificar, anular, convertir, facturarAlbaranes, estadoPresupuesto, listar, calcularDocumento, clienteDeCalculo, serieDeTipo, TIPOS, FISCALES };
