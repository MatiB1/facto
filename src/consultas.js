const fs = require('node:fs');
const cobros = require('./cobros');
const inicio = require('./inicio');
const informes = require('./informes');
const documentos = require('./documentos');
const clientesDb = require('./clientes');
const recurrentes = require('./recurrentes');
const config = require('./config');
const mail = require('./mail');
const series = require('./series');
const fechas = require('./fechas');

// Consultas de solo lectura sobre los datos del usuario. Cada una devuelve un resultado ya redactado:
// { titulo, frases: [string], filas: [{ texto, detalle, ruta }], mas, ir: [[texto, ruta]], vacio }
// El renderer solo lo pinta. `requiere`: slots obligatorios (un array = basta uno de ellos); `admite`: slots opcionales.
const MAX_FILAS = 8;

const euros = (c) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`;
const aFecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000);
const SECCION = { factura: 'facturas', rectificativa: 'facturas', presupuesto: 'presupuestos', albaran: 'albaranes', proforma: 'proformas' };
const NOMBRE_TIPO = { factura: 'Factura', rectificativa: 'Factura rectificativa', presupuesto: 'Presupuesto', albaran: 'Albarán', proforma: 'Proforma' };
const NOMBRES = { factura: ['factura', 'facturas'], rectificativa: ['rectificativa', 'rectificativas'], presupuesto: ['presupuesto', 'presupuestos'], albaran: ['albarán', 'albaranes'], proforma: ['proforma', 'proformas'] };
const rutaDoc = (d) => `#/${SECCION[d.tipo]}/${d.id}`;
const nombreCliente = (db, id) => clientesDb.obtener(db, id)?.nombre ?? '';
const textoPeriodo = (p) => `Periodo: del ${aFecha(p.desde)} al ${aFecha(p.hasta)}`;

// Recorta a MAX_FILAS y cuenta las que no se muestran.
function resultado({ titulo, frases = [], filas = [], ir = [], periodo = null, vacio = false }) {
  return { titulo, frases: periodo ? [...frases, textoPeriodo(periodo)] : frases, filas: filas.slice(0, MAX_FILAS), mas: Math.max(filas.length - MAX_FILAS, 0), ir, vacio };
}

const sufijoCliente = (db, s) => (s.cliente_id ? ` de ${nombreCliente(db, s.cliente_id)}` : '');
const conCliente = (s, alias = '') => (s.cliente_id ? { sql: ` AND ${alias}cliente_id = ?`, args: [s.cliente_id] } : { sql: '', args: [] });
const irFacturas = (s, texto) => (s.cliente_id ? [[texto, `#/facturas?cliente=${s.cliente_id}`]] : []);

const filaFactura = (f, hoy) => {
  const d = f.fecha_vencimiento ? dias(f.fecha_vencimiento, hoy) : 0;
  const venc = f.estado_cobro === 'vencida' ? `vencida hace ${plural(d, 'día', 'días')}` : f.fecha_vencimiento ? `vence el ${aFecha(f.fecha_vencimiento)}` : 'sin vencimiento';
  return { texto: `${f.numero} · ${f.cliente_nombre}`, detalle: `${euros(f.pendiente)} · ${venc}`, ruta: `#/facturas/${f.id}` };
};

// Facturas con algo pendiente, ya filtradas por cliente.
const pendientesDe = (db, s, hoy) => cobros.pendientes(db, { hoy }).facturas.filter((f) => !s.cliente_id || f.cliente_id === s.cliente_id);
const suma = (l) => l.reduce((t, f) => t + f.pendiente, 0);

// Total, base, IVA, RE y retención de facturas y rectificativas emitidas (las rectificativas restan porque se guardan en negativo).
function totales(db, { desde, hasta }, s) {
  const c = conCliente(s);
  return db.prepare(`SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(base), 0) AS base, COALESCE(SUM(cuota_iva), 0) AS iva, COALESCE(SUM(cuota_re), 0) AS re,
      COALESCE(SUM(retencion), 0) AS retencion, COALESCE(SUM(tipo = 'factura'), 0) AS facturas, COALESCE(SUM(tipo = 'rectificativa'), 0) AS rectificativas
    FROM documentos WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?${c.sql}`).get(desde, hasta, ...c.args);
}

const anioActual = (hoy) => ({ desde: `${hoy.slice(0, 4)}-01-01`, hasta: `${hoy.slice(0, 4)}-12-31`, etiqueta: 'este año' });
const mesActual = (hoy) => { const [a, m] = hoy.split('-'); return { desde: `${a}-${m}-01`, hasta: new Date(Date.UTC(+a, +m, 0)).toISOString().slice(0, 10), etiqueta: 'este mes' }; };

const CONSULTAS = {
  pendiente_cobro: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s, { hoy }) {
      const lista = pendientesDe(db, s, hoy);
      const vencidas = lista.filter((f) => f.estado_cobro === 'vencida');
      const quien = s.cliente_id ? nombreCliente(db, s.cliente_id) : null;
      const ir = s.cliente_id ? irFacturas(s, 'Ver sus facturas') : [['Ir a Cobros', '#/cobros']];
      if (!lista.length) return resultado({ titulo: 'Pendiente de cobro', frases: [quien ? `${quien} no te debe nada.` : 'Nadie te debe nada: no tienes facturas pendientes de cobro.'], ir, vacio: true });
      const frase = quien
        ? `${quien} te debe ${euros(suma(lista))} en ${plural(lista.length, 'factura', 'facturas')}${vencidas.length ? `; ${euros(suma(vencidas))} ya vencido (${plural(vencidas.length, 'factura', 'facturas')})` : ''}.`
        : `Te deben ${euros(suma(lista))} en ${plural(lista.length, 'factura', 'facturas')}; ${euros(suma(vencidas))} ya vencido (${plural(vencidas.length, 'factura', 'facturas')}).`;
      return resultado({ titulo: 'Pendiente de cobro', frases: [frase], filas: lista.map((f) => filaFactura(f, hoy)), ir });
    },
  },

  vencidas: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s, { hoy }) {
      const lista = pendientesDe(db, s, hoy).filter((f) => f.estado_cobro === 'vencida');
      const ir = [['Ir a Cobros', '#/cobros']];
      if (!lista.length) return resultado({ titulo: 'Facturas vencidas', frases: [`No tienes facturas vencidas${sufijoCliente(db, s)}.`], ir, vacio: true });
      return resultado({ titulo: 'Facturas vencidas', frases: [`Tienes ${plural(lista.length, 'factura vencida', 'facturas vencidas')}${sufijoCliente(db, s)}, por ${euros(suma(lista))}.`], filas: lista.map((f) => filaFactura(f, hoy)), ir });
    },
  },

  vencen_pronto: {
    requiere: [], admite: ['periodo', 'cliente_id'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? { desde: hoy, hasta: new Date(Date.parse(hoy) + 6 * 86400000).toISOString().slice(0, 10) };
      const lista = pendientesDe(db, s, hoy).filter((f) => f.fecha_vencimiento >= p.desde && f.fecha_vencimiento <= p.hasta);
      const ir = [['Ir a Cobros', '#/cobros']];
      if (!lista.length) return resultado({ titulo: 'Vencimientos próximos', frases: [`No vence ninguna factura${sufijoCliente(db, s)} en ese periodo.`], ir, periodo: p, vacio: true });
      return resultado({ titulo: 'Vencimientos próximos', frases: [`Vencen ${euros(suma(lista))} en ${plural(lista.length, 'factura', 'facturas')}${sufijoCliente(db, s)}.`], filas: lista.map((f) => filaFactura(f, hoy)), ir, periodo: p });
    },
  },

  facturado: {
    requiere: [], admite: ['periodo', 'cliente_id'],
    ejecutar(db, s, { hoy }) {
      const ir = [['Libro de facturas', '#/informes/libro'], ...irFacturas(s, 'Ver sus facturas')];
      if (!s.periodo && !s.cliente_id && !s.contar) {
        const r = inicio.resumen(db, { hoy });
        const frases = [`Este mes llevas facturado ${euros(r.facturado_mes)}, este trimestre ${euros(r.facturado_trimestre)} y este año ${euros(r.facturado_anio)}, sin IVA.`];
        if (r.facturado_anio_anterior > 0) {
          const pct = Math.round(((r.facturado_anio - r.facturado_anio_anterior) / r.facturado_anio_anterior) * 100);
          frases.push(`Respecto al mismo periodo del año pasado: ${pct >= 0 ? '+' : '−'}${Math.abs(pct)} %.`);
        }
        return resultado({ titulo: 'Facturado', frases, ir, vacio: r.facturado_anio === 0 && r.facturado_trimestre === 0 && r.facturado_mes === 0 });
      }
      const p = s.periodo ?? anioActual(hoy);
      const t = totales(db, p, s);
      const quien = s.cliente_id ? ` a ${nombreCliente(db, s.cliente_id)}` : '';
      if (!t.facturas && !t.rectificativas) return resultado({ titulo: 'Facturado', frases: [`No has facturado nada${quien} en ese periodo.`], ir, periodo: p, vacio: true });
      const resta = t.rectificativas ? `${plural(t.rectificativas, 'rectificativa', 'rectificativas')} restando` : '';
      // «¿Cuántas facturas…?»: el número va delante.
      const frases = [s.contar ? `${cap(p.etiqueta ?? 'en ese periodo')} has emitido ${plural(t.facturas, 'factura', 'facturas')}${quien} por ${euros(t.base)} sin IVA${resta ? ` (${resta})` : ''}.`
        : `Has facturado${quien} ${euros(t.base)} sin IVA (${plural(t.facturas, 'factura', 'facturas')}${resta ? ` y ${resta}` : ''}).`,
        `IVA: ${euros(t.iva)}${t.re ? `; recargo de equivalencia: ${euros(t.re)}` : ''}${t.retencion ? `; retención de IRPF: ${euros(t.retencion)}` : ''}; total: ${euros(t.total)}.`];
      return resultado({ titulo: 'Facturado', frases, ir, periodo: p });
    },
  },

  cobrado: {
    requiere: [], admite: ['periodo', 'cliente_id'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? mesActual(hoy);
      const c = conCliente(s, 'd.');
      const filas = db.prepare(`SELECT c.fecha, c.importe, c.metodo, d.id, d.numero, json_extract(d.cliente_snapshot, '$.nombre') AS cliente
        FROM cobros c JOIN documentos d ON d.id = c.documento_id WHERE c.fecha BETWEEN ? AND ?${c.sql} ORDER BY c.fecha DESC, c.id DESC`).all(p.desde, p.hasta, ...c.args);
      const ir = [['Ir a Cobros', '#/cobros']];
      if (!filas.length) return resultado({ titulo: 'Cobrado', frases: [`No has cobrado nada${sufijoCliente(db, s)} en ese periodo.`], ir, periodo: p, vacio: true });
      return resultado({
        titulo: 'Cobrado', frases: [`Has cobrado ${euros(filas.reduce((t, f) => t + f.importe, 0))}${sufijoCliente(db, s)} en ${plural(filas.length, 'cobro', 'cobros')}.`], ir, periodo: p,
        filas: filas.map((f) => ({ texto: `${aFecha(f.fecha)} · ${f.numero} · ${f.cliente}`, detalle: `${euros(f.importe)} · ${f.metodo}`, ruta: `#/facturas/${f.id}` })),
      });
    },
  },

  iva_periodo: {
    requiere: [], admite: ['periodo'],
    ejecutar(db, s, { hoy }) {
      const ref = s.periodo?.desde ?? hoy;
      const anio = Number(ref.slice(0, 4));
      const q = Math.ceil(Number(ref.slice(5, 7)) / 3);
      const r = informes.resumenTrimestral(db, { anio, trimestre: q });
      const frases = [];
      if (s.periodo && (s.periodo.desde !== r.desde || s.periodo.hasta !== r.hasta)) frases.push(`El IVA se declara por trimestres: te enseño el ${q}T de ${anio}, del ${aFecha(r.desde)} al ${aFecha(r.hasta)}.`);
      const m = r.modelo303;
      frases.push(`IVA repercutido en el ${q}T de ${anio}: ${euros(m.cuota_total)}.`);
      for (const tipo of [21, 10, 4]) if (m.iva[tipo].base) frases.push(`Al ${tipo} %: base ${euros(m.iva[tipo].base)}, cuota ${euros(m.iva[tipo].cuota)}.`);
      if (m.recargo_equivalencia) frases.push(`Recargo de equivalencia: ${euros(m.recargo_equivalencia)}.`);
      const sinIva = m.exentas + m.intracomunitarias + m.exportaciones + m.inversion_sujeto_pasivo + m.no_sujetas;
      if (sinIva > 0) frases.push(`Operaciones sin IVA (exentas, intracomunitarias, exportaciones, inversión del sujeto pasivo, no sujetas): ${euros(sinIva)}.`);
      if (r.modelo130.retenciones_acumuladas) frases.push(`Retenciones de IRPF acumuladas en el año hasta esa fecha: ${euros(r.modelo130.retenciones_acumuladas)}.`);
      frases.push('Es el IVA de tus ventas: lo que pagues será esto menos el IVA de tus gastos.');
      return resultado({ titulo: 'IVA del trimestre', frases, ir: [['Resumen trimestral', '#/informes/trimestral']], periodo: { desde: r.desde, hasta: r.hasta }, vacio: r.documentos === 0 });
    },
  },

  mejores_clientes: {
    requiere: [], admite: ['periodo'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? anioActual(hoy);
      const filas = db.prepare(`SELECT c.id, c.nombre, SUM(d.base) AS total FROM documentos d JOIN clientes c ON c.id = d.cliente_id
        WHERE d.tipo IN ('factura', 'rectificativa') AND d.estado = 'emitida' AND d.fecha_emision BETWEEN ? AND ?
        GROUP BY c.id HAVING SUM(d.base) > 0 ORDER BY SUM(d.base) DESC, c.id LIMIT 5`).all(p.desde, p.hasta);
      const ir = [['Ir a Clientes', '#/clientes']];
      if (!filas.length) return resultado({ titulo: 'Mejores clientes', frases: ['No has facturado a nadie en ese periodo.'], ir, periodo: p, vacio: true });
      return resultado({
        titulo: 'Mejores clientes', frases: [`Tu mejor cliente es ${filas[0].nombre}, con ${euros(filas[0].total)} facturados sin IVA.`], ir, periodo: p,
        filas: filas.map((f) => ({ texto: f.nombre, detalle: euros(f.total), ruta: `#/clientes/${f.id}` })),
      });
    },
  },

  mayores_deudores: {
    requiere: [], admite: [],
    ejecutar(db, s, { hoy }) {
      const por = new Map();
      for (const f of cobros.pendientes(db, { hoy }).facturas) {
        const x = por.get(f.cliente_id) ?? { id: f.cliente_id, nombre: f.cliente_nombre, pendiente: 0, n: 0 };
        x.pendiente += f.pendiente; x.n++;
        por.set(f.cliente_id, x);
      }
      const orden = [...por.values()].sort((a, b) => b.pendiente - a.pendiente || a.id - b.id).slice(0, 5);
      const ir = [['Ir a Cobros', '#/cobros']];
      if (!orden.length) return resultado({ titulo: 'Quién te debe más', frases: ['Nadie te debe nada.'], ir, vacio: true });
      return resultado({
        titulo: 'Quién te debe más', frases: [`El cliente que más te debe es ${orden[0].nombre}: ${euros(orden[0].pendiente)}.`], ir,
        filas: orden.map((x) => ({ texto: x.nombre, detalle: `${euros(x.pendiente)} · ${plural(x.n, 'factura', 'facturas')}`, ruta: `#/clientes/${x.id}` })),
      });
    },
  },

  documento: {
    requiere: [['numero', 'documento_id']], admite: ['numero', 'documento_id'],
    ejecutar(db, s, { hoy }) {
      const id = s.documento_id ?? db.prepare('SELECT id FROM documentos WHERE numero = ?').get(s.numero)?.id;
      const d = id ? documentos.obtener(db, id) : null;
      if (!d) return resultado({ titulo: 'Documento', frases: [`No encuentro ningún documento con el número ${s.numero}.`], vacio: true });
      const titulo = `${NOMBRE_TIPO[d.tipo]} ${d.numero ?? '(borrador)'}`;
      const frases = [`${titulo}, de ${d.cliente_snapshot?.nombre ?? nombreCliente(db, d.cliente_id)}, del ${aFecha(d.fecha_emision)}, por ${euros(d.total)}.`];
      if (d.estado === 'borrador') frases.push('Es un borrador: todavía no está emitido.');
      else if (d.tipo === 'factura') {
        const r = cobros.resumen(db, d.id, hoy);
        frases.push(r.estado_cobro === 'cobrada' ? 'Está cobrada.'
          : `Pendiente de cobro: ${euros(r.pendiente)} de ${euros(r.total)}${r.estado_cobro === 'vencida' ? `; vencida hace ${plural(dias(r.fecha_vencimiento, hoy), 'día', 'días')}` : r.fecha_vencimiento ? `; vence el ${aFecha(r.fecha_vencimiento)}` : ''}.`);
      } else if (d.tipo === 'presupuesto') {
        const factura = db.prepare("SELECT numero FROM documentos WHERE origen_id = ? AND tipo = 'factura'").get(d.id);
        frases.push(d.estado_presupuesto === 'aceptado' ? `Aceptado${factura ? `; facturado en ${factura.numero}` : ', sin facturar todavía'}.` : d.estado_presupuesto === 'rechazado' ? 'Rechazado por el cliente.' : 'Sin respuesta del cliente.');
      } else if (d.tipo === 'albaran') frases.push(d.factura_numero ? `Facturado en ${d.factura_numero}.` : 'Pendiente de facturar.');
      const envio = mail.historial(db, d.id)[0];
      frases.push(envio ? `Último envío: el ${aFecha(envio.fecha.slice(0, 10))} a ${envio.destinatario} (${envio.estado === 'ok' ? 'enviado' : `falló: ${envio.error}`}).` : 'No se ha enviado por email.');
      return resultado({ titulo, frases, ir: [[`Abrir ${d.numero ?? 'el borrador'}`, rutaDoc(d)]] });
    },
  },

  ultima_factura: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s) {
      const c = conCliente(s);
      const d = db.prepare(`SELECT id, tipo, numero, fecha_emision, total, json_extract(cliente_snapshot, '$.nombre') AS cliente FROM documentos
        WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida'${c.sql} ORDER BY fecha_emision DESC, id DESC LIMIT 1`).get(...c.args);
      if (!d) return resultado({ titulo: 'Última factura', frases: [`Todavía no has emitido ninguna factura${sufijoCliente(db, s)}.`], vacio: true, ir: [['Ir a Facturas', '#/facturas']] });
      return resultado({ titulo: 'Última factura', frases: [`La última es ${d.numero}, a ${d.cliente}, del ${aFecha(d.fecha_emision)}, por ${euros(d.total)}.`], filas: [{ texto: d.numero, detalle: euros(d.total), ruta: rutaDoc(d) }], ir: [['Ir a Facturas', '#/facturas']] });
    },
  },

  siguiente_numero: {
    requiere: [], admite: [],
    ejecutar(db, s, { hoy }) {
      const anio = Number(hoy.slice(0, 4));
      const filas = series.listar(db).filter((x) => x.tipo === 'factura').map((x) => {
        const ultimo = db.prepare('SELECT ultimo FROM contadores WHERE serie_id = ? AND anio = ?').get(x.id, anio)?.ultimo ?? 0;
        const siguiente = series.formatear(x.formato, x.prefijo, anio, ultimo + 1);
        return { texto: `${x.nombre} (${x.prefijo})`, detalle: ultimo ? `última: ${series.formatear(x.formato, x.prefijo, anio, ultimo)} · siguiente: ${siguiente} · ${plural(ultimo, 'emitida', 'emitidas')} en ${anio}` : `sin emitir en ${anio} · siguiente: ${siguiente}`, ruta: '#/facturas', siguiente };
      });
      const [una] = filas;
      return resultado({
        titulo: 'Numeración', ir: [['Configuración → Series', '#/configuracion?seccion=series']],
        frases: [filas.length === 1 ? `La siguiente factura será la ${una.siguiente}.` : `Tienes ${filas.length} series de facturas; cada una lleva su propia numeración.`],
        filas: filas.map(({ siguiente, ...f }) => f),
      });
    },
  },

  presupuestos_pendientes: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s) {
      const c = conCliente(s, 'd.');
      const consulta = (extra) => db.prepare(`SELECT d.id, d.tipo, d.numero, d.fecha_emision, d.total, json_extract(d.cliente_snapshot, '$.nombre') AS cliente FROM documentos d
        WHERE d.tipo = 'presupuesto' AND d.estado = 'emitida' AND ${extra}${c.sql} ORDER BY d.fecha_emision, d.id`).all(...c.args);
      const sinRespuesta = consulta('d.estado_presupuesto IS NULL');
      const sinFacturar = consulta("d.estado_presupuesto = 'aceptado' AND NOT EXISTS (SELECT 1 FROM documentos f WHERE f.origen_id = d.id AND f.tipo = 'factura')");
      const ir = [['Ir a Presupuestos', '#/presupuestos']];
      if (!sinRespuesta.length && !sinFacturar.length) return resultado({ titulo: 'Presupuestos pendientes', frases: [`No tienes presupuestos pendientes${sufijoCliente(db, s)}.`], ir, vacio: true });
      const fila = (d, que) => ({ texto: `${d.numero} · ${d.cliente}`, detalle: `${euros(d.total)} · ${que}`, ruta: rutaDoc(d) });
      return resultado({
        titulo: 'Presupuestos pendientes', ir,
        frases: [`${plural(sinRespuesta.length, 'presupuesto sin respuesta', 'presupuestos sin respuesta')} (${euros(sinRespuesta.reduce((t, d) => t + d.total, 0))}) y ${plural(sinFacturar.length, 'aceptado sin facturar', 'aceptados sin facturar')} (${euros(sinFacturar.reduce((t, d) => t + d.total, 0))}).`],
        filas: [...sinFacturar.map((d) => fila(d, 'aceptado sin facturar')), ...sinRespuesta.map((d) => fila(d, 'sin respuesta'))],
      });
    },
  },

  albaranes_sin_facturar: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s) {
      const c = conCliente(s, 'd.');
      const lista = db.prepare(`SELECT d.id, d.tipo, d.numero, d.fecha_emision, d.total, json_extract(d.cliente_snapshot, '$.nombre') AS cliente FROM documentos d
        WHERE d.tipo = 'albaran' AND d.estado = 'emitida' AND d.factura_id IS NULL${c.sql} ORDER BY d.fecha_emision, d.id`).all(...c.args);
      const ir = [['Ver todos', `#/albaranes?estado=pendiente${s.cliente_id ? `&cliente=${s.cliente_id}` : ''}`]];
      if (!lista.length) return resultado({ titulo: 'Albaranes sin facturar', frases: [`No tienes albaranes pendientes de facturar${sufijoCliente(db, s)}.`], ir, vacio: true });
      return resultado({
        titulo: 'Albaranes sin facturar', ir, frases: [`Tienes ${plural(lista.length, 'albarán', 'albaranes')} sin facturar${sufijoCliente(db, s)}, por ${euros(lista.reduce((t, d) => t + d.total, 0))}.`],
        filas: lista.map((d) => ({ texto: `${d.numero} · ${d.cliente}`, detalle: `${euros(d.total)} · del ${aFecha(d.fecha_emision)}`, ruta: rutaDoc(d) })),
      });
    },
  },

  borradores: {
    requiere: [], admite: [],
    ejecutar(db) {
      const lista = db.prepare(`SELECT d.id, d.tipo, d.total, d.recurrente_id, d.fecha_emision, COALESCE(json_extract(d.cliente_snapshot, '$.nombre'), c.nombre) AS cliente
        FROM documentos d JOIN clientes c ON c.id = d.cliente_id WHERE d.estado = 'borrador' ORDER BY d.tipo, d.id`).all();
      const ir = [['Ir a Facturas', '#/facturas']];
      if (!lista.length) return resultado({ titulo: 'Borradores', frases: ['No tienes borradores pendientes.'], ir, vacio: true });
      const porTipo = Object.keys(NOMBRE_TIPO).map((t) => [t, lista.filter((d) => d.tipo === t)]).filter(([, l]) => l.length);
      const partes = porTipo.map(([t, l]) => `${plural(l.length, ...NOMBRES[t])}${l.some((d) => d.recurrente_id) ? ` (${l.filter((d) => d.recurrente_id).length} de recurrentes)` : ''}`);
      return resultado({
        titulo: 'Borradores', ir, frases: [`Tienes ${plural(lista.length, 'borrador', 'borradores')}: ${partes.join(', ')}.`],
        filas: lista.map((d) => ({ texto: `${NOMBRE_TIPO[d.tipo]} · ${d.cliente}`, detalle: `${euros(d.total)}${d.recurrente_id ? ' · de una recurrente' : ''}`, ruta: rutaDoc(d) })),
      });
    },
  },

  recurrentes: {
    requiere: [], admite: ['cliente_id'],
    ejecutar(db, s) {
      const todas = recurrentes.listar(db).filter((r) => !s.cliente_id || r.cliente_id === s.cliente_id);
      const activas = todas.filter((r) => r.activa).sort((a, b) => a.proxima_fecha.localeCompare(b.proxima_fecha));
      const conError = todas.filter((r) => r.ultimo_error);
      const ir = [['Ir a Recurrentes', '#/recurrentes']];
      if (!todas.length) return resultado({ titulo: 'Facturas recurrentes', frases: [`No tienes facturas recurrentes${sufijoCliente(db, s)}.`], ir, vacio: true });
      const frases = [activas.length ? `La próxima se genera el ${aFecha(activas[0].proxima_fecha)}: ${activas[0].nombre}.` : 'No tienes ninguna recurrente activa.'];
      if (conError.length) frases.push(`${plural(conError.length, 'recurrente tiene un error', 'recurrentes tienen un error')}: ${conError.map((r) => `${r.nombre} (${r.ultimo_error})`).join('; ')}`);
      const pausadas = todas.filter((r) => !r.activa).length;
      if (pausadas) frases.push(`${plural(pausadas, 'pausada', 'pausadas')}.`);
      return resultado({
        titulo: 'Facturas recurrentes', ir, frases,
        filas: activas.map((r) => ({ texto: `${r.nombre} · ${r.cliente_nombre}`, detalle: `${aFecha(r.proxima_fecha)} · ${r.modo === 'emitir' ? 'se emite sola' : 'queda como borrador'}`, ruta: `#/recurrentes/${r.id}` })),
      });
    },
  },

  envios_fallidos: {
    requiere: [], admite: [],
    ejecutar(db) {
      const lista = mail.fallidos(db);
      const ir = [['Ir a Inicio', '#/inicio']];
      if (!lista.length) return resultado({ titulo: 'Envíos fallidos', frases: ['No hay ningún email pendiente de reenviar: todos los envíos han llegado.'], ir, vacio: true });
      return resultado({
        titulo: 'Envíos fallidos', ir, frases: [`Tienes ${plural(lista.length, 'email sin enviar', 'emails sin enviar')}.`],
        filas: lista.map((e) => ({ texto: `${e.numero} · ${e.destinatario}`, detalle: `${aFecha(e.fecha.slice(0, 10))} · ${e.error}`, ruta: `#/facturas/${e.documento_id}` })),
      });
    },
  },

  ficha_cliente: {
    requiere: ['cliente_id'], admite: ['cliente_id'],
    ejecutar(db, s) {
      const c = clientesDb.obtener(db, s.cliente_id);
      const direccion = [c.direccion, [c.cp, c.poblacion].filter(Boolean).join(' '), c.provincia].filter(Boolean).join(', ');
      const frases = [`${c.nombre}${c.nif ? ` · ${c.nif}` : ''}.`, direccion ? `Dirección: ${direccion}.` : 'Sin dirección.', `Email: ${c.email || 'sin email'}. Teléfono: ${c.telefono || 'sin teléfono'}.`];
      const cond = [c.recargo_equivalencia ? 'recargo de equivalencia' : '', c.irpf_pct != null ? `retención del ${c.irpf_pct} %` : '', c.dias_vencimiento != null ? `vencimiento a ${c.dias_vencimiento} días` : ''].filter(Boolean);
      if (cond.length) frases.push(`Condiciones especiales: ${cond.join(', ')}.`);
      return resultado({ titulo: c.nombre, frases, ir: [['Abrir la ficha', `#/clientes/${c.id}`]] });
    },
  },

  resumen_cliente: {
    requiere: ['cliente_id'], admite: ['cliente_id'],
    ejecutar(db, s, { hoy }) {
      const c = clientesDb.obtener(db, s.cliente_id);
      const anio = totales(db, anioActual(hoy), s).base;
      const total = totales(db, { desde: '0000-01-01', hasta: '9999-12-31' }, s).base;
      const lista = pendientesDe(db, s, hoy);
      const vencidas = lista.filter((f) => f.estado_cobro === 'vencida');
      const cuantos = db.prepare("SELECT tipo, COUNT(*) AS n FROM documentos WHERE cliente_id = ? AND estado = 'emitida' GROUP BY tipo").all(s.cliente_id).sort((a, b) => Object.keys(NOMBRES).indexOf(a.tipo) - Object.keys(NOMBRES).indexOf(b.tipo));
      const recientes = db.prepare('SELECT id, tipo, numero, fecha_emision, total, estado FROM documentos WHERE cliente_id = ? ORDER BY fecha_emision DESC, id DESC LIMIT 5').all(s.cliente_id);
      const ultima = db.prepare("SELECT numero, fecha_emision FROM documentos WHERE cliente_id = ? AND tipo IN ('factura', 'rectificativa') AND estado = 'emitida' ORDER BY fecha_emision DESC, id DESC LIMIT 1").get(s.cliente_id);
      const frases = [`Con ${c.nombre} llevas ${euros(anio)} facturados este año y ${euros(total)} en total, sin IVA.`,
        lista.length ? `Te debe ${euros(suma(lista))}${vencidas.length ? `, de los que ${euros(suma(vencidas))} están vencidos` : ''}.` : 'No te debe nada.',
        cuantos.length ? `Documentos emitidos: ${cuantos.map((x) => plural(x.n, ...NOMBRES[x.tipo])).join(', ')}.` : 'Todavía no hay documentos emitidos.'];
      if (ultima) frases.push(`Última factura: ${ultima.numero}, del ${aFecha(ultima.fecha_emision)}.`);
      return resultado({
        titulo: c.nombre, frases, ir: [['Abrir la ficha', `#/clientes/${c.id}`], ...irFacturas(s, 'Ver sus facturas')], vacio: !recientes.length,
        filas: recientes.map((d) => ({ texto: `${NOMBRE_TIPO[d.tipo]} ${d.numero ?? '(borrador)'}`, detalle: `${euros(d.total)} · ${aFecha(d.fecha_emision)}`, ruta: rutaDoc(d) })),
      });
    },
  },

  // shortcut: las descripciones con {mes} de recurrentes salen separadas; agrupar por producto_id si molesta.
  mas_vendido: {
    requiere: [], admite: ['periodo'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? anioActual(hoy);
      const filas = db.prepare(`SELECT MIN(l.descripcion) AS descripcion, SUM(l.base) AS base, SUM(l.cantidad) AS cantidad FROM lineas l JOIN documentos d ON d.id = l.documento_id
        WHERE d.tipo = 'factura' AND d.estado = 'emitida' AND d.fecha_emision BETWEEN ? AND ? GROUP BY lower(trim(l.descripcion)) ORDER BY SUM(l.base) DESC, MIN(l.id) LIMIT ?`).all(p.desde, p.hasta, MAX_FILAS);
      const ir = [['Ir a Productos', '#/productos']];
      if (!filas.length) return resultado({ titulo: 'Lo que más vendes', frases: ['No hay ventas en ese periodo.'], ir, periodo: p, vacio: true });
      return resultado({
        titulo: 'Lo que más vendes', ir, periodo: p, frases: [`Lo que más vendes es «${filas[0].descripcion}»: ${euros(filas[0].base)} en base.`],
        filas: filas.map((f) => ({ texto: f.descripcion, detalle: `${euros(f.base)} · ${f.cantidad.toLocaleString('es-ES')} uds.`, ruta: '#/productos' })),
      });
    },
  },

  ultima_copia: {
    requiere: [], admite: [],
    ejecutar(db, s, { deps = {} }) {
      const ir = [['Copias de seguridad', '#/configuracion?seccion=copias']];
      let archivos = [];
      try { archivos = fs.readdirSync(deps.dirBackups); } catch { /* sin carpeta: aún no hay copias */ }
      const auto = archivos.filter((f) => /^facto-\d{4}-\d{2}-\d{2}\.facto-backup$/.test(f)).sort();
      const pre = archivos.some((f) => /^pre-restauracion-.*\.facto-backup$/.test(f));
      if (!auto.length) return resultado({ titulo: 'Copias de seguridad', frases: ['Todavía no hay copias automáticas: Facto guarda una al día mientras lo usas y al cerrarlo.'], ir, vacio: true });
      const frases = [`Tu última copia automática es del ${aFecha(auto[auto.length - 1].slice(6, 16))}. Tienes ${plural(auto.length, 'copia', 'copias')} guardadas.`];
      if (pre) frases.push('Hay también una copia de antes de restaurar, por si hubo que volver atrás.');
      return resultado({ titulo: 'Copias de seguridad', frases, ir });
    },
  },

  mis_datos: {
    requiere: [], admite: [],
    ejecutar(db) {
      const { emisor: e, defectos: d } = config.obtener(db);
      const ir = [['Configuración → Emisor', '#/configuracion?seccion=emisor']];
      if (!e) return resultado({ titulo: 'Tus datos', frases: ['Todavía no has rellenado tus datos de emisor.'], ir, vacio: true });
      return resultado({
        titulo: 'Tus datos', ir, frases: [`${e.nombre} · ${e.nif}.`, `Dirección: ${e.calle}, ${e.cp} ${e.poblacion} (${e.provincia}).`, `Email: ${e.email}${e.iban ? `. IBAN: ${e.iban}` : '. Sin IBAN'}.`,
          `Por defecto: IVA del ${d.iva} %, retención del ${d.irpf} % y vencimiento a ${d.dias_vencimiento} días.`],
      });
    },
  },

  resumen_general: {
    requiere: [], admite: [],
    ejecutar(db, s, { hoy }) {
      const r = inicio.resumen(db, { hoy });
      const frases = [`Facturado: ${euros(r.facturado_mes)} este mes, ${euros(r.facturado_trimestre)} este trimestre y ${euros(r.facturado_anio)} este año, sin IVA.`];
      if (r.facturado_anio_anterior > 0) {
        const pct = Math.round(((r.facturado_anio - r.facturado_anio_anterior) / r.facturado_anio_anterior) * 100);
        frases[0] += ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct)} % respecto al mismo periodo del año pasado)`;
      }
      frases.push(`Cobrado este mes: ${euros(r.cobrado_mes)}. Pendiente de cobro: ${euros(r.pendiente_cobro)}${r.vencidas.cantidad ? `, de los que ${euros(r.vencidas.importe)} están vencidos (${plural(r.vencidas.cantidad, 'factura', 'facturas')})` : ''}.`);
      frases.push(`IVA repercutido este trimestre, hasta hoy: ${euros(r.iva_trimestre)}.`);
      return resultado({ titulo: 'Cómo va tu negocio', frases, ir: [['Ir a Inicio', '#/inicio']] });
    },
  },

  // «¿Cuántos clientes tengo?», «¿cuántas facturas he hecho este año?»: según el tipo; sin tipo, un recuento general.
  contar: {
    requiere: [], admite: ['tipo', 'periodo', 'cliente_id'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? anioActual(hoy);
      const et = cap(p.etiqueta ?? 'en ese periodo');
      const c = conCliente(s);
      const n = (sql, ...args) => db.prepare(sql).get(...args).n;
      const emitidos = (tipo) => n(`SELECT COUNT(*) AS n FROM documentos WHERE tipo = ? AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?${c.sql}`, tipo, p.desde, p.hasta, ...c.args);
      const borradores = (tipo) => n(`SELECT COUNT(*) AS n FROM documentos WHERE tipo = ? AND estado = 'borrador'${c.sql}`, tipo, ...c.args);
      const clientes = () => n('SELECT COUNT(*) AS n FROM clientes');
      const conFacturas = () => n("SELECT COUNT(DISTINCT cliente_id) AS n FROM documentos WHERE tipo IN ('factura', 'rectificativa') AND estado = 'emitida' AND fecha_emision BETWEEN ? AND ?", p.desde, p.hasta);
      const productos = () => n('SELECT COUNT(*) AS n FROM productos');
      const recs = () => db.prepare(`SELECT COALESCE(SUM(activa), 0) AS activas, COUNT(*) AS total FROM recurrentes WHERE 1 = 1${c.sql}`).get(...c.args);
      const RUTA = { clientes: '#/clientes', productos: '#/productos', facturas: '#/facturas', presupuestos: '#/presupuestos', albaranes: '#/albaranes', proformas: '#/proformas', recurrentes: '#/recurrentes' };
      const DOC = { facturas: ['factura', 'factura', 'facturas'], presupuestos: ['presupuesto', 'presupuesto', 'presupuestos'], albaranes: ['albaran', 'albarán', 'albaranes'], proformas: ['proforma', 'proforma', 'proformas'] };
      const tipo = s.tipo;
      if (tipo === 'clientes') {
        const total = clientes();
        const con = conFacturas();
        return resultado({
          titulo: 'Cuántos clientes', ir: [['Ir a Clientes', RUTA.clientes]], periodo: p, vacio: !total,
          frases: [`Tienes ${plural(total, 'cliente', 'clientes')}.`, total ? `${et} has emitido facturas a ${con} de ellos y a ${total - con} no.` : 'Todavía no has dado de alta ningún cliente.'],
        });
      }
      if (tipo === 'productos') {
        const total = productos();
        return resultado({ titulo: 'Cuántos productos', ir: [['Ir a Productos', RUTA.productos]], frases: [`Tienes ${plural(total, 'producto', 'productos')}.`], vacio: !total });
      }
      if (tipo === 'recurrentes') {
        const r = recs();
        return resultado({
          titulo: 'Cuántas recurrentes', ir: [['Ir a Recurrentes', RUTA.recurrentes]], vacio: !r.total,
          frases: [r.total ? `Tienes ${plural(r.activas, 'recurrente activa', 'recurrentes activas')} y ${plural(r.total - r.activas, 'pausada', 'pausadas')}${sufijoCliente(db, s)}.` : `No tienes facturas recurrentes${sufijoCliente(db, s)}.`],
        });
      }
      if (DOC[tipo]) {
        const [clave, uno, varios] = DOC[tipo];
        const b = borradores(clave);
        const frases = [];
        let hechos;
        if (tipo === 'facturas') {
          const t = totales(db, p, s);
          hechos = t.facturas;
          frases.push(`${et} has emitido ${plural(t.facturas, uno, varios)}${sufijoCliente(db, s)} por ${euros(t.base)} sin IVA${t.rectificativas ? ` (y ${plural(t.rectificativas, 'rectificativa', 'rectificativas')} restando)` : ''}.`);
        } else {
          hechos = emitidos(clave);
          frases.push(`${et} has emitido ${plural(hechos, uno, varios)}${sufijoCliente(db, s)}.`);
        }
        if (b) frases.push(`Tienes ${plural(b, 'borrador', 'borradores')} sin emitir.`);
        return resultado({ titulo: `Cuántas ${varios}`, frases, ir: [[`Ir a ${cap(tipo)}`, s.cliente_id ? `${RUTA[tipo]}?cliente=${s.cliente_id}` : RUTA[tipo]]], periodo: p, vacio: !hechos && !b });
      }
      // Sin tipo: recuento general, una fila por tipo.
      const r = recs();
      const filas = [
        { texto: 'Clientes', detalle: String(clientes()), ruta: RUTA.clientes },
        { texto: 'Productos', detalle: String(productos()), ruta: RUTA.productos },
        ...Object.entries(DOC).map(([k, [clave]]) => {
          const b = borradores(clave);
          return { texto: cap(k), detalle: `${emitidos(clave)} emitidos${b ? ` · ${plural(b, 'borrador', 'borradores')}` : ''}`, ruta: RUTA[k] };
        }),
        { texto: 'Recurrentes', detalle: `${r.activas} activas · ${r.total - r.activas} pausadas`, ruta: RUTA.recurrentes },
      ];
      return resultado({
        titulo: 'Recuento', filas, periodo: p,
        frases: [`Tienes ${plural(clientes(), 'cliente', 'clientes')}, ${plural(productos(), 'producto', 'productos')} y ${plural(r.activas, 'recurrente activa', 'recurrentes activas')}. ${et} has emitido ${plural(emitidos('factura'), 'factura', 'facturas')}.`],
      });
    },
  },

  // Lo que está listo para facturar o a punto de estarlo, agrupado por cliente.
  por_facturar: {
    requiere: [], admite: ['periodo', 'cliente_id'],
    ejecutar(db, s, { hoy }) {
      const p = s.periodo ?? mesActual(hoy);
      const c = conCliente(s, 'd.');
      const por = new Map();
      const de = (id, nombre) => { if (!por.has(id)) por.set(id, { id, nombre, total: 0, partes: [] }); return por.get(id); };
      const base = 'SELECT d.cliente_id, c.nombre, COUNT(*) AS n, SUM(d.total) AS total FROM documentos d JOIN clientes c ON c.id = d.cliente_id WHERE ';
      const grupo = (donde, texto) => {
        for (const f of db.prepare(`${base}${donde}${c.sql} GROUP BY d.cliente_id`).all(...c.args)) { const x = de(f.cliente_id, f.nombre); x.total += f.total; x.partes.push(texto(f.n)); }
      };
      grupo("d.tipo = 'albaran' AND d.estado = 'emitida' AND d.factura_id IS NULL", (k) => plural(k, 'albarán', 'albaranes'));
      grupo("d.tipo = 'presupuesto' AND d.estado = 'emitida' AND d.estado_presupuesto = 'aceptado' AND NOT EXISTS (SELECT 1 FROM documentos f WHERE f.origen_id = d.id AND f.tipo = 'factura')",
        (k) => plural(k, 'presupuesto aceptado', 'presupuestos aceptados'));
      const activas = recurrentes.listar(db).filter((r) => r.activa && r.proxima_fecha >= p.desde && r.proxima_fecha <= p.hasta && (!s.cliente_id || r.cliente_id === s.cliente_id));
      for (const r of activas.sort((a, b) => a.proxima_fecha.localeCompare(b.proxima_fecha))) {
        const x = de(r.cliente_id, r.cliente_nombre);
        x.total += documentos.calcularDocumento(r.plantilla, clientesDb.obtener(db, r.cliente_id)).total;
        x.partes.push(`1 recurrente el ${aFecha(r.proxima_fecha).slice(0, 5)}`);
      }
      grupo("d.tipo = 'factura' AND d.estado = 'borrador'", (k) => plural(k, 'borrador de factura', 'borradores de factura'));
      const lista = [...por.values()].sort((a, b) => b.total - a.total || a.id - b.id);
      const ir = [['Albaranes pendientes', `#/albaranes?estado=pendiente${s.cliente_id ? `&cliente=${s.cliente_id}` : ''}`], ['Ir a Presupuestos', '#/presupuestos'], ['Ir a Recurrentes', '#/recurrentes']];
      if (!lista.length) return resultado({ titulo: 'Por facturar', frases: [`No tienes nada pendiente de facturar${sufijoCliente(db, s)}.`], ir, periodo: p, vacio: true });
      return resultado({
        titulo: 'Por facturar', ir, periodo: p,
        frases: [`Tienes ${plural(lista.length, 'cliente', 'clientes')} con algo por facturar (${euros(lista.reduce((t, x) => t + x.total, 0))}).`],
        filas: lista.map((x) => ({ texto: x.nombre, detalle: `${x.partes.join(', ')} · ${euros(x.total)}`, ruta: `#/clientes/${x.id}` })),
      });
    },
  },
};

const admite =(nombre, slot) => CONSULTAS[nombre].admite.includes(slot) || CONSULTAS[nombre].requiere.flat().includes(slot);

// Slots obligatorios que faltan (un grupo se cumple con cualquiera de sus slots).
const falta = (nombre, slots) => CONSULTAS[nombre].requiere.filter((r) => ![r].flat().some((k) => slots[k] != null));

function ejecutar(db, nombre, slots, { hoy = fechas.hoy(), deps } = {}) {
  if (!CONSULTAS[nombre]) throw new Error(`Consulta desconocida: ${nombre}`);
  return CONSULTAS[nombre].ejecutar(db, slots, { hoy, deps });
}

module.exports = { CONSULTAS, ejecutar, admite, falta };
