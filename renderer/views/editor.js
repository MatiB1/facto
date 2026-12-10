import { el, campo, campoArea, campoSelect, campoSegmentos, campoOpciones, campoBuscador, casilla, ancho, aviso, boton, dialogo, confirmar, estado, icono, intentar, notificar, rellenar, tabla, vacio, num } from '../ui.js';
import { aEuros, aTextoEditable, aCentimos, sumarDias, aFecha, hoy } from '../format.js';
import { seccionCobros } from './cobros.js';
import { dialogoEnvio } from './envio.js';

const FORMAS_PAGO = ['', 'Transferencia', 'Efectivo', 'Tarjeta', 'Bizum', 'Domiciliación'].map((f) => [f, f || '—']);
const IRPF = [0, 1, 7, 15, 19].map((n) => [n, `${n} %`]);
const IVA = [21, 10, 4].map((n) => [n, `${n} %`]);
const RECTIFICATIVAS = [
  ['R1', 'Error fundado en derecho (R1)', 'Errores en datos legales (NIF, tipo de IVA, régimen…), devoluciones, descuentos posteriores u operaciones anuladas.'],
  ['R4', 'Corrección general (R4)', 'Otros errores: importes o conceptos mal puestos.'],
];
const NOMBRES = { factura: 'Factura', rectificativa: 'Factura rectificativa', presupuesto: 'Presupuesto', proforma: 'Proforma', albaran: 'Albarán' };
const MASCULINO = { presupuesto: true, albaran: true };
const SECCIONES = { facturas: 'Facturas', presupuestos: 'Presupuestos', proformas: 'Proformas', albaranes: 'Albaranes', recurrentes: 'Recurrentes' };
const decimal = (t) => Number(String(t).trim().replace(',', '.')); // '' → 0
const nota = (tipo, nombreIcono, ...hijos) => el('div', { className: 'nota', 'data-tipo': tipo }, icono(nombreIcono), el('div', {}, hijos));

// Editor único de documentos (factura, rectificativa, presupuesto, proforma).
// def: { ruta, tipoNuevo }. Con def.plantilla = true edita la plantilla de una factura recurrente (sin fechas ni emisión).
// query: parámetros del hash; `cliente=ID` preselecciona el cliente de un documento nuevo.
export async function editor(contenedor, def, id, query) {
  const raiz = el('div');
  contenedor.append(raiz);
  const cargar = async (idDoc = id) => {
    const [regimenes, series, { emisor, defectos, ajustes }] = await Promise.all([window.api.regimenes.listar(), window.api.series.listar(), window.api.config.obtener()]);
    let rec = null;
    let doc;
    if (def.plantilla) {
      rec = idDoc ? await window.api.recurrentes.obtener(idDoc) : null;
      doc = rec ? { ...rec.plantilla, id: rec.id, tipo: 'factura', estado: 'borrador', cliente_id: rec.cliente_id, serie_id: rec.serie_id }
        : { ...(await window.api.documentos.nuevo('factura')), id: undefined };
    } else {
      doc = idDoc ? await window.api.documentos.obtener(idDoc) : await window.api.documentos.nuevo(def.tipoNuevo);
      if (!idDoc && doc && Number(query?.get('cliente'))) doc.cliente_id = Number(query.get('cliente'));
    }
    if (!doc || (def.plantilla && idDoc && !rec)) {
      raiz.replaceChildren(el('div', { className: 'error', role: 'alert' }, el('h2', {}, icono('alerta'), 'No encontrado'), el('p', {}, 'Este documento no existe o se ha borrado.')));
      return;
    }
    raiz.replaceChildren(await construir({ contenedor, def, doc, rec, regimenes, series, emisor, defectos, ajustes, recargar: cargar }));
  };
  await cargar();
}

// Emitido: los campos se ven como datos (inputs de solo lectura, selects deshabilitados que parecen texto).
function bloquear(nodo) {
  for (const c of nodo.querySelectorAll('input, textarea')) {
    if (c.type === 'checkbox' || c.type === 'radio') c.disabled = true;
    else c.readOnly = true;
  }
  for (const s of nodo.querySelectorAll('select')) { s.disabled = true; s.dataset.soloLectura = ''; }
  return nodo;
}

const botonIcono = (texto, nombreIcono, props) =>
  el('button', { type: 'button', 'data-solo-icono': '', ...props }, icono(nombreIcono), el('span', { className: 'visualmente-oculto' }, texto));

async function construir({ contenedor, def, doc, rec, regimenes, series, emisor, defectos, ajustes, recargar }) {
  const esPlantilla = !!def.plantilla;
  const emitida = doc.estado === 'emitida';
  const esAlbaran = doc.tipo === 'albaran';
  const esRectificativa = doc.tipo === 'rectificativa';
  const mensajes = el('div');
  let cliente = emitida && doc.cliente_snapshot ? doc.cliente_snapshot : doc.cliente_id ? await window.api.clientes.obtener(doc.cliente_id) : null;
  const diasVencimiento = () => cliente?.dias_vencimiento ?? defectos.dias_vencimiento;
  let emisionPrevia = doc.fecha_emision;
  let ultimoCalculo = null;
  const serie = series.find((s) => s.id === doc.serie_id);
  const bloq = (nodo) => (emitida ? bloquear(nodo) : nodo);
  const form = el('form', { className: 'doc-editor', 'aria-label': esPlantilla ? 'Plantilla recurrente' : NOMBRES[doc.tipo] });

  // --- Cabecera de la página ---
  const nombreDoc = esPlantilla ? 'Plantilla recurrente' : NOMBRES[doc.tipo];
  const insignias = esPlantilla
    ? rec && estado(rec.activa ? 'activa' : 'pausada', rec.activa ? 'Activa' : 'Pausada')
    : [estado(emitida ? 'emitida' : 'borrador', emitida ? 'Emitida' : 'Borrador'),
      emitida && doc.tipo === 'presupuesto' && (() => { const e = doc.estado_presupuesto ?? 'pendiente'; return estado(e, { aceptado: 'Aceptado', rechazado: 'Rechazado', pendiente: 'Pendiente' }[e]); })(),
      emitida && doc.tipo === 'albaran' && (doc.factura_id ? estado('aceptado', 'Facturado') : estado('pendiente', 'Pendiente de facturar')),
      emitida && doc.factura_id && ' ', emitida && doc.factura_id && el('a', { href: `#/facturas/${doc.factura_id}` }, doc.factura_numero ?? 'Factura en borrador')];
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: `#/${def.ruta}` }, icono('atras'), SECCIONES[def.ruta])),
    el('h1', {}, emitida ? `${nombreDoc} ${doc.numero}` : nombreDoc, ' ', insignias),
    el('p', {}, esPlantilla ? (rec ? `Próxima factura: ${aFecha(rec.proxima_fecha)}` : 'Se crea sola cada cierto tiempo')
      : emitida ? `Serie ${serie?.prefijo} · Emitida el ${aFecha(doc.fecha_emision)}` : `Serie ${serie?.prefijo} · El número se asigna al emitir`));

  // --- Cliente: combobox de búsqueda o tarjeta del elegido ---
  const hiddenCliente = el('input', { type: 'hidden', name: 'cliente_id', value: cliente?.id ?? '' });
  const zonaCliente = el('div');
  const direccion = (c) => [c.direccion, [c.cp, c.poblacion].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const alta = dialogoAltaRapida(async (nuevo) => { hiddenCliente.value = nuevo.id; await aplicarCliente(); });
  const pintarCliente = () => {
    if (cliente) {
      rellenar(zonaCliente,
        el('div', { className: 'cliente-elegido' },
          el('div', {}, el('p', {}, cliente.nombre), cliente.nif && el('p', {}, `NIF ${cliente.nif}`), direccion(cliente) && el('p', {}, direccion(cliente))),
          !emitida && boton('Cambiar cliente', { 'data-tamano': 'pequeno', onclick: () => {
            cliente = null;
            hiddenCliente.value = '';
            pintarCliente();
            zonaCliente.querySelector('input').focus();
            recalcular();
          } })),
        !emitida && el('p', {}, boton('Crear cliente nuevo', { 'data-variante': 'sutil', onclick: () => alta.abrir() }, 'mas')));
    } else {
      rellenar(zonaCliente, buscadorClientes({
        alElegir: async (c) => { hiddenCliente.value = c.id; await aplicarCliente(); },
        alCrear: (texto) => alta.abrir(texto),
      }));
    }
    pintarLocales();
  };
  // Si el cliente tiene locales, elegir uno rellena la dirección de entrega (el documento solo guarda ese texto).
  const zonaLocales = el('div');
  const pintarLocales = async () => {
    const id = cliente?.id;
    const lista = !emitida && id ? await window.api.locales.listar(id) : [];
    if (id !== cliente?.id) return; // cambió de cliente mientras se cargaba
    const selector = campoSelect('Local', 'local', [['', 'Elegir un local…'], ...lista.map((l) => [l.id, l.nombre])], '');
    selector.querySelector('select').addEventListener('change', (ev) => {
      const l = lista.find((x) => String(x.id) === ev.target.value);
      if (!l) return;
      const poblacion = `${[l.cp, l.poblacion].filter(Boolean).join(' ')}${l.provincia ? ` (${l.provincia})` : ''}`.trim();
      form.elements.direccion_entrega.value = [l.nombre, l.direccion, poblacion, l.telefono].filter(Boolean).join('\n');
    });
    rellenar(zonaLocales, lista.length > 0 && selector);
  };

  // --- Líneas ---
  const tbody = el('tbody', {});
  const productos = emitida ? [] : await window.api.productos.listar({});
  const entrada = (nombre, valor, etiqueta, extra = {}) => el('input', { name: nombre, value: valor, 'aria-label': etiqueta, ...extra });
  const celdaNum = (nombre, valor, etiqueta) => el('td', {}, entrada(nombre, valor, etiqueta, { inputMode: 'decimal', 'data-num': '' }));
  const actualizarOrden = () => [...tbody.rows].forEach((tr, i, filas) => {
    const [sube, baja] = tr.querySelectorAll('[data-orden]');
    if (sube) { sube.disabled = i === 0; baja.disabled = i === filas.length - 1; }
  });
  const cambioLineas = () => { actualizarOrden(); recalcular(); };
  const mover = (tr, ev, destino) => {
    destino();
    cambioLineas();
    if (ev.currentTarget.disabled) tr.querySelector('[data-orden]:not(:disabled)')?.focus(); // el foco no se pierde al llegar al extremo
  };
  const filaLinea = (l = {}) => {
    const tr = el('tr', {},
      el('td', {}, !emitida && el('div', { className: 'barra-acciones' },
        botonIcono('Subir', 'arriba', { 'data-orden': '', onclick: (ev) => mover(tr, ev, () => tr.previousElementSibling?.before(tr)) }),
        botonIcono('Bajar', 'abajo', { 'data-orden': '', onclick: (ev) => mover(tr, ev, () => tr.nextElementSibling?.after(tr)) }))),
      el('td', {}, entrada('descripcion', l.descripcion ?? '', 'Concepto', { required: true, ...(esAlbaran && { autocomplete: 'off' }) })),
      el('td', {}, entrada('cantidad', String(l.cantidad ?? 1).replace('.', ','), 'Cantidad', { inputMode: 'decimal', 'data-num': '' }), el('span', { className: 'unidad-linea' })),
      celdaNum('precio', l.precio_unitario == null ? '' : aTextoEditable(l.precio_unitario), 'Precio unidad'),
      celdaNum('descuento', String(l.descuento_pct ?? 0).replace('.', ','), 'Descuento %'),
      el('td', {}, el('select', { name: 'tipo_iva', 'aria-label': 'IVA' }, IVA.map(([v, t]) => el('option', { value: v, selected: v === Number(l.tipo_iva ?? defectos.iva) }, t)))),
      el('td', num, el('strong', { className: 'base' }, l.base == null ? '' : `${aEuros(l.base)} €`)),
      el('td', {}, !emitida && botonIcono('Quitar línea', 'papelera', { 'data-variante': 'peligro', onclick: () => { tr.remove(); cambioLineas(); } })));
    if (l.producto_id) tr.dataset.producto = l.producto_id;
    if (l.albaran_id) tr.dataset.albaran = l.albaran_id; // el PDF agrupa las líneas por albarán
    if (esAlbaran) tr.querySelector('[name=descripcion]').setAttribute('list', 'productos-albaran');
    vincular(tr, false);
    return tr;
  };
  // Si el concepto coincide con un producto: guarda su id, muestra su unidad y, con el precio vacío o a 0, pone el precio e IVA por defecto.
  function vincular(tr, rellenar) {
    const nombre = tr.querySelector('[name=descripcion]').value.trim().toLowerCase();
    const p = nombre && productos.find((x) => x.descripcion.trim().toLowerCase() === nombre);
    tr.querySelector('.unidad-linea').textContent = p ? p.unidad : '';
    if (!p) return false;
    tr.dataset.producto = p.id;
    const precio = tr.querySelector('[name=precio]');
    if (!rellenar || (precio.value.trim() && aCentimos(precio.value) !== 0)) return false;
    precio.value = aTextoEditable(p.precio);
    tr.querySelector('[name=tipo_iva]').value = p.tipo_iva;
    return true;
  }
  // Albarán: los productos de la plantilla de albarán se sugieren al escribir el concepto (atributo `list`: la propiedad es de solo lectura).
  const sugerencias = el('datalist', { id: 'productos-albaran' }, productos.map((p) => el('option', { value: p.descripcion })));
  tbody.append(...doc.lineas.map(filaLinea));
  const anadirLinea = (l) => { tbody.append(filaLinea(l)); aplicarRegimen(); cambioLineas(); };
  const catalogo = dialogoCatalogo(productos, (p) => anadirLinea({ producto_id: p.id, descripcion: p.descripcion, cantidad: 1, precio_unitario: p.precio, tipo_iva: p.tipo_iva }));

  // --- Totales ---
  const zonaTotales = el('div', { 'aria-live': 'polite' });
  const leerLineas = () => [...tbody.rows].map((tr) => ({
    producto_id: tr.dataset.producto ? Number(tr.dataset.producto) : null,
    descripcion: tr.querySelector('[name=descripcion]').value,
    cantidad: decimal(tr.querySelector('[name=cantidad]').value),
    precio_unitario: aCentimos(tr.querySelector('[name=precio]').value),
    descuento_pct: decimal(tr.querySelector('[name=descuento]').value),
    tipo_iva: Number(tr.querySelector('[name=tipo_iva]').value),
    albaran_id: tr.dataset.albaran ? Number(tr.dataset.albaran) : null,
  }));
  const leerDatos = () => {
    const f = form.elements;
    return {
      id: doc.id, tipo: doc.tipo, serie_id: Number(f.serie_id.value), fecha_emision: f.fecha_emision?.value,
      fecha_operacion: f.fecha_operacion?.value || null, fecha_vencimiento: f.fecha_vencimiento?.value || null,
      cliente_id: Number(f.cliente_id.value) || null, regimen: f.regimen.value, apartado_exencion: Number(f.apartado_exencion.value) || null,
      irpf_pct: Number(f.irpf_pct.value), forma_pago: f.forma_pago.value, notas: f.notas.value,
      direccion_entrega: f.direccion_entrega?.value ?? '', descuento_pp_pct: decimal(f.descuento_pp_pct?.value ?? ''),
      rectifica_id: doc.rectifica_id, tipo_rectificativa: f.tipo_rectificativa?.value || null, motivo: f.motivo?.value ?? null,
      origen_id: doc.origen_id, recurrente_id: doc.recurrente_id, lineas: leerLineas(),
    };
  };
  const leerRecurrente = () => {
    const f = form.elements;
    const d = leerDatos();
    return {
      id: rec?.id, nombre: f.nombre.value, cliente_id: d.cliente_id, serie_id: d.serie_id, periodicidad: f.periodicidad.value,
      dia_del_mes: Number(f.dia_del_mes.value), fecha_inicio: f.fecha_inicio.value, fecha_fin: f.fecha_fin.value || null, modo: f.modo.value,
      enviar_email: f.enviar_email.checked, activa: f.activa.checked,
      plantilla: { regimen: d.regimen, apartado_exencion: d.apartado_exencion, irpf_pct: d.irpf_pct, forma_pago: d.forma_pago, notas: d.notas, direccion_entrega: d.direccion_entrega, descuento_pp_pct: d.descuento_pp_pct, lineas: d.lineas },
    };
  };
  const pintarTotales = (r) => {
    ultimoCalculo = r;
    const dato = (t, v, nivel) => [el('dt', nivel ? { 'data-nivel': nivel } : {}, t), el('dd', {}, v)];
    rellenar(zonaTotales,
      el('dl', { className: 'totals' }, [
        r.descuento_pp > 0 && [dato('Sumas', `${aEuros(r.sumas)} €`), dato(`Dto. pronto pago (${decimal(form.elements.descuento_pp_pct.value)} %)`, `${aEuros(-r.descuento_pp)} €`)],
        dato('Base imponible', `${aEuros(r.base)} €`),
        r.desglose.filter((g) => g.tipo_iva > 0).map((g) => dato(`IVA ${g.tipo_iva} % sobre ${aEuros(g.base)} €`, `${aEuros(g.cuota)} €`, '2')),
        r.cuota_re ? dato('Recargo de equivalencia', `${aEuros(r.cuota_re)} €`) : null,
        r.retencion ? dato(`Retención IRPF (${Number(form.elements.irpf_pct.value)} %)`, `${aEuros(-r.retencion)} €`) : null,
        dato(esPlantilla ? 'Total por factura' : 'Total', `${aEuros(r.total)} €`),
      ].flat(2)),
      r.mencion && el('div', { className: 'mencion-legal' }, el('p', {}, 'Texto que aparecerá en la factura'), el('p', {}, r.mencion)));
  };
  let secuencia = 0;
  const recalcular = async () => {
    const mia = ++secuencia;
    actualizarResumenImpuestos();
    try {
      const r = await window.api.documentos.calcular(leerDatos());
      if (mia !== secuencia) return;
      pintarTotales(r);
      [...tbody.rows].forEach((tr, i) => { tr.querySelector('.base').textContent = `${aEuros(r.lineas[i].base)} €`; });
    } catch (e) {
      if (mia === secuencia) { ultimoCalculo = null; rellenar(zonaTotales, aviso('error', e.message)); }
    }
  };

  // --- Reglas del formulario ---
  const regimenActual = () => regimenes.find((r) => r.id === form.elements.regimen.value);
  const aplicarRegimen = () => {
    form.elements.apartado_exencion.closest('.campo').hidden = form.elements.regimen.value !== 'exenta';
    if (!emitida) for (const s of tbody.querySelectorAll('[name=tipo_iva]')) s.disabled = !regimenActual().conIva;
  };
  const resumenImpuestos = el('small', {});
  const actualizarResumenImpuestos = () => {
    const irpf = Number(form.elements.irpf_pct.value);
    resumenImpuestos.textContent = `${regimenActual().nombre} · ${irpf ? `retención ${irpf} %` : 'sin retención'}`;
  };
  async function aplicarCliente() {
    cliente = Number(hiddenCliente.value) ? await window.api.clientes.obtener(Number(hiddenCliente.value)) : null;
    pintarCliente();
    if (!cliente) return recalcular();
    form.elements.irpf_pct.value = cliente.irpf_pct ?? defectos.irpf;
    if (form.elements.fecha_vencimiento) form.elements.fecha_vencimiento.value = sumarDias(form.elements.fecha_emision.value, diasVencimiento());
    return recalcular();
  }

  // --- Secciones de la columna principal ---
  const f = (nombre) => doc[nombre] ?? '';
  const seriesDelTipo = series.filter((s) => s.tipo === doc.tipo).map((s) => [s.id, `${s.prefijo} – ${s.nombre}`]);
  const original = doc.rectifica_id ? await window.api.documentos.obtener(doc.rectifica_id) : null;

  const cobros = emitida && doc.tipo === 'factura' ? await seccionCobros(doc.id, mensajes) : null;
  const anulada = cobros && (await window.api.cobros.resumen(doc.id)).estado_cobro === 'anulada';
  const datosEnvio = { id: doc.id, numero: doc.numero, cliente_nombre: cliente?.nombre, total: doc.total };
  const seccionEnvios = el('section', { 'aria-labelledby': 't-envios', hidden: true });
  const pintarEnvios = async () => {
    const lista = await window.api.mail.historial(doc.id);
    seccionEnvios.hidden = !lista.length;
    rellenar(seccionEnvios, el('h2', { id: 't-envios' }, 'Envíos por email'),
      tabla(['Fecha', 'Destinatario', 'Resultado'], lista.map((e) => el('tr', {},
        el('td', {}, `${aFecha(e.fecha.slice(0, 10))} ${e.fecha.slice(11, 16)}`), el('td', {}, e.destinatario),
        el('td', {}, el('span', { className: 'envio', 'data-envio': e.estado === 'ok' ? 'enviado' : 'error' }, icono(e.estado === 'ok' ? 'ok' : 'alerta'), e.estado === 'ok' ? 'Enviada' : 'Error al enviar'),
          e.error && [' ', el('small', {}, e.error)]))), { libre: true }));
  };
  const envio = emitida ? dialogoEnvio(datosEnvio, mensajes, pintarEnvios) : null;
  if (emitida) await pintarEnvios();

  const columna = el('div', {},
    emitida && nota('info', 'info', el('p', {}, el('strong', {}, MASCULINO[doc.tipo] ? `Este ${nombreDoc.toLowerCase()} ya está emitido y no se puede modificar.` : `Esta ${nombreDoc.toLowerCase()} ya está emitida y no se puede modificar.`)),
      el('p', {}, doc.tipo === 'factura' ? 'Si hay un error, haz una factura rectificativa.' : 'Si necesitas cambios, duplícalo como borrador.')),
    cobros?.seccion, seccionEnvios,
    esPlantilla && camposRecurrencia(rec, campoSelect('Serie', 'serie_id', seriesDelTipo, doc.serie_id)),
    original && bloq(el('fieldset', {}, el('legend', {}, 'Factura que se corrige'),
      el('div', { className: 'cliente-elegido' }, el('div', {}, el('p', {}, el('a', { href: `#/facturas/${original.id}` }, original.numero)),
        el('p', {}, `Emitida el ${aFecha(original.fecha_emision)} · ${original.cliente_snapshot?.nombre ?? ''} · ${aEuros(original.total)} €`))),
      !emitida && nota('info', 'info', el('p', {}, 'Deja solo las líneas que corriges (rectificación por diferencias).')),
      campoOpciones('Tipo de corrección', 'tipo_rectificativa', RECTIFICATIVAS, doc.tipo_rectificativa ?? 'R1'),
      campoArea('Motivo de la corrección', 'motivo', { value: f('motivo'), required: true, rows: 2 }, 'Aparecerá en la factura'))),
    el('fieldset', { id: 'cli' }, el('legend', {}, 'Cliente'), hiddenCliente, zonaCliente),
    bloq(el('fieldset', {}, el('legend', {}, 'Entrega'), zonaLocales,
      campoArea('Dirección de entrega', 'direccion_entrega', { value: f('direccion_entrega'), rows: 2 }, 'Opcional. Si la dejas vacía, no sale en el PDF.'))),
    !esPlantilla && bloq(el('fieldset', {}, el('legend', {}, 'Serie y fechas'),
      el('div', { className: 'rejilla-campos', 'data-ayuda': 'debajo' },
        campoSelect('Serie', 'serie_id', seriesDelTipo, doc.serie_id),
        campo('Fecha de emisión', 'fecha_emision', { type: 'date', required: true, value: f('fecha_emision') }),
        campo(['Fecha de operación ', el('small', {}, '(opcional)')], 'fecha_operacion', { type: 'date', value: f('fecha_operacion') }, 'Solo si es distinta de la de emisión'),
        campo('Vence el', 'fecha_vencimiento', { type: 'date', value: f('fecha_vencimiento') })))),
    el('section', { 'aria-labelledby': 't-lineas' }, el('h2', { id: 't-lineas' }, 'Conceptos'),
      el('div', { className: 'tabla-listado', 'data-altura': 'libre' },
        el('table', { className: 'doc-lines' },
          el('thead', {}, el('tr', {},
            el('th', { scope: 'col' }, el('span', { className: 'visualmente-oculto' }, 'Orden')), el('th', { scope: 'col' }, 'Concepto'),
            ['Cantidad', 'Precio unidad', 'Dto. %'].map((t) => el('th', { scope: 'col', ...num }, t)),
            el('th', { scope: 'col' }, 'IVA'), el('th', { scope: 'col', ...num }, 'Base'),
            el('th', { scope: 'col' }, el('span', { className: 'visualmente-oculto' }, 'Quitar')))),
          bloq(tbody))),
      !emitida && el('div', { className: 'barra-acciones' },
        boton('Añadir concepto', { onclick: () => { anadirLinea(); tbody.lastElementChild.querySelector('input').focus(); } }, 'mas'),
        boton('Añadir desde mis productos', { onclick: () => catalogo.abrir() }, 'productos'))),
    bloq(el('details', { open: doc.regimen !== 'general' || Number(doc.irpf_pct) !== 0 },
      el('summary', {}, 'Impuestos y régimen fiscal ', resumenImpuestos),
      el('div', {},
        el('div', { className: 'rejilla-campos' },
          campoSelect('Régimen fiscal', 'regimen', regimenes.map((r) => [r.id, r.nombre]), doc.regimen),
          campoSelect('Retención IRPF', 'irpf_pct', IRPF, doc.irpf_pct),
          campo('Apartado del art. 20.Uno (opcional)', 'apartado_exencion', { type: 'number', min: 1, max: 30, value: f('apartado_exencion') }))))),
    bloq(el('fieldset', {}, el('legend', {}, 'Pago y notas'),
      el('div', { className: 'rejilla-campos' }, campoSelect('Forma de pago', 'forma_pago', FORMAS_PAGO, doc.forma_pago, emisor?.iban && `IBAN: ${emisor.iban}`),
        campo('Dto. pronto pago %', 'descuento_pp_pct', { inputMode: 'decimal', 'data-num': '', value: String(doc.descuento_pp_pct ?? 0).replace('.', ',') }, 'Sobre todo el documento')),
      campoArea(['Notas ', el('small', {}, '(opcional)')], 'notas', { value: f('notas') }))));

  // --- Acciones del panel lateral ---
  const guardar = async () => {
    const guardado = await window.api.documentos.guardar(leerDatos());
    doc.id = guardado.id;
    return guardado;
  };
  const sutil = (texto, nombreIcono, onclick) => boton(texto, { 'data-variante': 'sutil', onclick }, nombreIcono);
  const grupo = (...hijos) => el('div', { className: 'barra-acciones' }, hijos.flat(2));
  const generoDoc = MASCULINO[doc.tipo] ? 'el' : 'la';
  const emitir = async () => {
    const fiscal = doc.tipo === 'factura' || doc.tipo === 'rectificativa';
    const total = ultimoCalculo ? `${aEuros(ultimoCalculo.total)} €` : '—';
    const ok = await confirmar({
      titulo: `¿Emitir ${generoDoc} ${nombreDoc.toLowerCase()}?`,
      cuerpo: [
        el('dl', { className: 'datos' }, el('dt', {}, 'Cliente'), el('dd', {}, cliente?.nombre ?? '—'), el('dt', {}, 'Número'), el('dd', {}, `El siguiente de la serie ${serie?.prefijo}`), el('dt', {}, 'Total'), el('dd', {}, total)),
        nota(fiscal ? 'atencion' : 'info', fiscal ? 'alerta' : 'info', el('p', {}, el('strong', {}, 'Después ya no se podrá modificar.')),
          el('p', {}, fiscal ? 'Si hay un error, tendrás que hacer una factura rectificativa.' : 'Si necesitas cambios, podrás duplicarlo como borrador.'))],
      aceptar: `Sí, emitir ${nombreDoc.toLowerCase()}`, cancelar: 'Volver sin emitir',
    });
    if (!ok) return;
    let emitido;
    if (await intentar(mensajes, async () => { await guardar(); emitido = await window.api.documentos.emitir(doc.id); })) {
      notificar(`${nombreDoc} ${emitido.numero ?? ''} ${MASCULINO[doc.tipo] ? 'emitido' : 'emitida'}.`.replace('  ', ' '));
      const destino = `#/${def.ruta}/${emitido.id}`;
      if (location.hash === destino) await recargar(emitido.id);
      else location.hash = destino;
    }
  };
  const borrarBorrador = async () => {
    const ok = await confirmar({
      titulo: '¿Eliminar este borrador?', variante: 'peligro-principal', aceptar: 'Sí, eliminar',
      texto: `Se borrará ${generoDoc} ${nombreDoc.toLowerCase()} en borrador${cliente ? ` para ${cliente.nombre}` : ''}${ultimoCalculo ? ` (${aEuros(ultimoCalculo.total)} €)` : ''}. No se puede deshacer.`,
    });
    if (ok && await intentar(mensajes, () => window.api.documentos.borrar(doc.id))) location.hash = `#/${def.ruta}`;
  };
  const borrarEmitido = async () => {
    const ok = await confirmar({
      titulo: '¡Cuidado! Vas a borrar un documento emitido', variante: 'peligro-principal', aceptar: 'Sí, borrar definitivamente',
      cuerpo: [el('p', {}, el('strong', {}, `Se borrará ${generoDoc} ${nombreDoc.toLowerCase()} ${doc.numero}.`)),
        el('ul', {}, el('li', {}, 'Úsalo solo con documentos de prueba, nunca con uno real.'),
          el('li', {}, 'Se rompe la numeración correlativa (puede quedar un hueco) y la cadena del registro Verifactu.'),
          el('li', {}, 'No se puede deshacer.'))],
    });
    if (ok && await intentar(mensajes, () => window.api.documentos.borrar(doc.id, { forzar: true }))) location.hash = `#/${def.ruta}`;
  };
  const verPdf = sutil('Ver PDF', 'ver', () => intentar(mensajes, () => window.api.documentos.verPdf(doc.id)));
  const guardarPdf = sutil('Guardar PDF', 'descargar', async () => {
    let ruta;
    if (await intentar(mensajes, async () => { ruta = await window.api.documentos.guardarPdf(doc.id); }) && ruta) notificar(`PDF guardado en ${ruta}`);
  });
  const duplicar = sutil('Duplicar', 'copiar', async () => {
    let copia;
    if (await intentar(mensajes, async () => { copia = await window.api.documentos.duplicar(doc.id); })) location.hash = `#/${def.ruta}/${copia.id}`;
  });
  const convertir = el('button', { type: 'button', 'data-variante': 'principal', 'data-tamano': 'grande', onclick: async () => {
    let fac;
    if (await intentar(mensajes, async () => { fac = await window.api.documentos.convertir(doc.id); })) location.hash = `#/facturas/${fac.id}`;
  } }, 'Convertir en factura');
  const facturarAlbaran = el('button', { type: 'button', 'data-variante': 'principal', 'data-tamano': 'grande', onclick: async () => {
    let fac;
    if (await intentar(mensajes, async () => { fac = await window.api.documentos.facturarAlbaranes([doc.id]); })) location.hash = `#/facturas/${fac.id}`;
  } }, 'Facturar albarán');
  const botonEmail = envio && boton('Enviar por email', { onclick: envio.abrir }, 'email');
  const estadosPresupuesto = [['aceptado', 'Marcar como aceptado', 'ok', {}], ['rechazado', 'Marcar como rechazado', null, { 'data-variante': 'peligro' }], [null, 'Volver a pendiente', null, { 'data-variante': 'sutil' }]];

  const submit = (texto, extra = {}) => el('button', { type: 'submit', 'data-variante': 'principal', ...extra }, texto);
  let acciones;
  if (esPlantilla) {
    acciones = [
      grupo(submit('Guardar plantilla', { 'data-tamano': 'grande' }),
        rec && boton('Generar ahora', { onclick: async () => {
          if (!(await confirmar({ titulo: '¿Generar ahora?', texto: 'Se creará ahora el documento del próximo periodo.', aceptar: 'Sí, generar' }))) return;
          let d;
          if (await intentar(mensajes, async () => { d = await window.api.recurrentes.generarAhora(rec.id); })) {
            notificar(`Generado ${d.numero ?? 'un borrador'}.`);
            await recargar(rec.id);
          }
        } })),
      el('hr'),
      grupo(boton('Cancelar', { href: '#/recurrentes', 'data-variante': 'sutil' }),
        rec && boton('Eliminar plantilla', { 'data-variante': 'peligro', onclick: async () => {
          const ok = await confirmar({ titulo: '¿Eliminar esta plantilla?', texto: 'Los documentos ya generados se conservan.', aceptar: 'Sí, eliminar', variante: 'peligro-principal' });
          if (ok && await intentar(mensajes, () => window.api.recurrentes.borrar(rec.id))) location.hash = '#/recurrentes';
        } }, 'papelera')),
    ];
  } else if (!emitida) {
    acciones = [
      grupo(submit(`Emitir ${nombreDoc.toLowerCase()}`, { type: 'button', 'data-tamano': 'grande', onclick: emitir }), el('button', { type: 'submit' }, 'Guardar borrador')),
      doc.id && el('hr'),
      doc.id && grupo(verPdf, guardarPdf, doc.id && boton('Eliminar borrador', { 'data-variante': 'peligro', onclick: borrarBorrador }, 'papelera')),
    ];
  } else {
    acciones = [
      grupo(
        cobros?.acciones,
        ['presupuesto', 'proforma'].includes(doc.tipo) && convertir,
        doc.tipo === 'albaran' && !doc.factura_id && facturarAlbaran,
        doc.tipo === 'presupuesto' && estadosPresupuesto.map(([valor, texto, ic, props]) =>
          boton(texto, { ...props, disabled: (doc.estado_presupuesto ?? null) === valor, onclick: async () => {
            if (await intentar(mensajes, () => window.api.documentos.estadoPresupuesto(doc.id, valor))) await recargar(doc.id);
          } }, ic)),
        botonEmail),
      el('hr'),
      grupo(verPdf, guardarPdf, duplicar, ['factura', 'rectificativa', 'albaran'].includes(doc.tipo) && boton('Eliminar', { 'data-variante': 'peligro', onclick: borrarEmitido }, 'papelera'), doc.tipo === 'factura' && boton('Rectificar', { 'data-variante': 'sutil', onclick: async () => {
        let r;
        if (await intentar(mensajes, async () => { r = await window.api.documentos.rectificar(doc.id); })) location.hash = `#/facturas/${r.id}`;
      } }, 'factura'), doc.tipo === 'factura' && !anulada && boton('Anular factura', { 'data-variante': 'peligro', onclick: async () => {
        if (!(await confirmar({ titulo: '¿Anular esta factura?', texto: 'Se emitirá una factura rectificativa por el importe total en negativo. No se puede deshacer.', aceptar: 'Sí, anular', variante: 'peligro-principal' }))) return;
        let r;
        if (await intentar(mensajes, async () => { r = await window.api.documentos.anular(doc.id); })) location.hash = `#/facturas/${r.id}`;
      } }, 'papelera')),
    ];
  }

  form.append(columna, el('aside', { className: 'panel-totales', 'aria-label': 'Totales' }, el('h2', {}, 'Resumen'), zonaTotales, acciones, mensajes));
  form.addEventListener('input', recalcular);
  // El precio por defecto se rellena al elegir de la lista o al salir del campo, no mientras se teclea un nombre que es prefijo de otro.
  const alCambiarConcepto = (ev) => {
    if (ev.target.name !== 'descripcion') return;
    const elegido = ev.type === 'change' || !ev.inputType || ev.inputType === 'insertReplacementText';
    if (vincular(ev.target.closest('tr'), elegido)) recalcular();
  };
  tbody.addEventListener('input', alCambiarConcepto);
  tbody.addEventListener('change', alCambiarConcepto);
  form.elements.fecha_emision?.addEventListener('change', () => {
    const v = form.elements.fecha_vencimiento;
    if (v.value === sumarDias(emisionPrevia, diasVencimiento()) && form.elements.fecha_emision.value) v.value = sumarDias(form.elements.fecha_emision.value, diasVencimiento());
    emisionPrevia = form.elements.fecha_emision.value;
  });
  form.elements.regimen.addEventListener('change', () => { aplicarRegimen(); recalcular(); });
  if (esPlantilla) {
    const sincronizarEmail = () => {
      const emitirYa = form.elements.modo.value === 'emitir';
      form.elements.enviar_email.disabled = !emitirYa;
      if (!emitirYa) form.elements.enviar_email.checked = false;
    };
    form.addEventListener('change', (ev) => { if (ev.target.name === 'modo') sincronizarEmail(); });
    sincronizarEmail();
  }
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (esPlantilla) {
      if (await intentar(mensajes, () => window.api.recurrentes.guardar(leerRecurrente()))) { notificar('Plantilla guardada.'); location.hash = '#/recurrentes'; }
      return;
    }
    let guardado;
    if (!(await intentar(mensajes, async () => { guardado = await guardar(); }))) return;
    notificar('Borrador guardado.');
    if (location.hash !== `#/${def.ruta}/${guardado.id}`) location.hash = `#/${def.ruta}/${guardado.id}`;
  });

  pintarCliente();
  actualizarOrden();
  aplicarRegimen();
  actualizarResumenImpuestos();
  if (emitida) {
    const sumas = doc.lineas.reduce((t, l) => t + l.base, 0); // el documento guardado no trae `sumas`
    pintarTotales({ ...doc, mencion: '', sumas, descuento_pp: sumas - doc.base });
  }
  else if (!doc.id && cliente) await aplicarCliente();
  else await recalcular();
  return el('div', {}, form, sugerencias, cobros?.dialogo, envio?.dialogo, alta.dialogo, catalogo.dialogo);
}

// Combobox de clientes: ↑/↓ mueven la opción activa, Enter elige, Escape cierra. La última opción crea un cliente nuevo.
let contadorCombo = 0;
export function buscadorClientes({ alElegir, alCrear }) {
  const id = `lista-clientes-${++contadorCombo}`;
  const lista = el('ul', { role: 'listbox', id, 'aria-label': 'Clientes encontrados', hidden: true });
  const buscador = campoBuscador('Buscar cliente', 'buscar_cliente', '', {
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, 'aria-autocomplete': 'list', autocomplete: 'off',
  }, 'Escribe el nombre o el NIF');
  const input = buscador.querySelector('input');
  let items = [];
  let activo = -1;
  let secuencia = 0;
  const texto = () => input.value.trim();
  const cerrar = () => {
    lista.hidden = true;
    activo = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const pintar = () => {
    rellenar(lista,
      items.map((c, i) => el('li', { role: 'option', id: `${id}-${i}`, 'aria-selected': String(i === activo), onmousedown: (ev) => { ev.preventDefault(); alElegir(c); } },
        el('span', {}, el('strong', {}, c.nombre), el('br'), el('small', {}, [c.nif, c.poblacion].filter(Boolean).join(' · '))))),
      texto() && el('li', { role: 'option', id: `${id}-${items.length}`, 'data-accion': '', 'aria-selected': String(activo === items.length), onmousedown: (ev) => { ev.preventDefault(); alCrear(texto()); } },
        icono('mas'), `Crear cliente nuevo «${texto()}»`));
    lista.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (activo >= 0) input.setAttribute('aria-activedescendant', `${id}-${activo}`);
    else input.removeAttribute('aria-activedescendant');
    lista.children[activo]?.scrollIntoView({ block: 'nearest' });
  };
  const buscar = async () => {
    const mia = ++secuencia;
    const encontrados = (await window.api.clientes.listar({ texto: texto() })).slice(0, 8);
    if (mia !== secuencia) return;
    items = encontrados;
    activo = -1;
    pintar();
  };
  input.addEventListener('input', (ev) => { ev.stopPropagation(); buscar(); }); // no recalcula totales al teclear
  input.addEventListener('focus', buscar);
  input.addEventListener('blur', cerrar);
  input.addEventListener('keydown', (ev) => {
    const total = items.length + (texto() ? 1 : 0);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (lista.hidden) { buscar(); return; }
      if (total) { activo = ev.key === 'ArrowDown' ? Math.min(activo + 1, total - 1) : Math.max(activo - 1, 0); pintar(); }
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (activo >= 0) (activo < items.length ? alElegir(items[activo]) : alCrear(texto()));
    } else if (ev.key === 'Escape' && !lista.hidden) {
      ev.preventDefault();
      cerrar();
    }
  });
  return el('div', {}, buscador, lista);
}

// <dialog> con un alta mínima de cliente; el resto de datos se completan después en Clientes.
export function dialogoAltaRapida(alCrear) {
  const errores = el('div');
  const d = dialogo({
    titulo: 'Nuevo cliente', subtitulo: 'Se añadirá al documento al guardarlo',
    cuerpo: [errores, campo('Nombre o razón social', 'nombre', { required: true }), campo('NIF', 'nif'), campo('Email', 'email', { type: 'email' })],
    pie: [el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => d.dialogo.close() }, 'Cancelar'),
      el('button', { type: 'submit', 'data-variante': 'principal' }, 'Guardar y usar')],
  });
  d.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let nuevo;
    if (await intentar(errores, async () => { nuevo = await window.api.clientes.guardar(Object.fromEntries(new FormData(d.form))); })) {
      d.form.reset();
      d.dialogo.close();
      await alCrear(nuevo);
    }
  });
  return {
    dialogo: d.dialogo,
    abrir: (nombre = '') => { errores.replaceChildren(); d.form.elements.nombre.value = nombre; d.dialogo.showModal(); d.form.elements[nombre ? 'nif' : 'nombre'].focus(); },
  };
}

// Diálogo «Añadir desde mis productos»: filtra en el cliente y deja el diálogo abierto para añadir varios.
function dialogoCatalogo(productos, alAnadir) {
  const zona = el('div');
  const ultimo = el('div', { 'aria-live': 'polite' }); // los mensajes flotantes quedan detrás de un diálogo modal
  const buscador = campoBuscador('Buscar producto', 'buscar_producto', 'Descripción');
  const pintar = () => {
    const texto = buscador.querySelector('input').value.trim().toLowerCase();
    const filas = productos.filter((p) => p.descripcion.toLowerCase().includes(texto));
    rellenar(zona, filas.length
      ? tabla(['Descripción', ['Precio', num], 'IVA', null], filas.map((p) => el('tr', {},
        el('td', {}, p.descripcion), el('td', num, `${aEuros(p.precio)} €`), el('td', {}, `${p.tipo_iva} %`),
        el('td', {}, boton('Añadir', { 'data-tamano': 'pequeno', onclick: () => { alAnadir(p); rellenar(ultimo, aviso('exito', `Añadido: ${p.descripcion}`)); } }, 'mas')))))
      : vacio('productos', productos.length ? 'Ningún producto coincide' : 'Todavía no tienes productos', productos.length ? null : 'Créalos en la sección Productos.'));
  };
  const d = dialogo({
    titulo: 'Añadir desde mis productos', tamano: 'grande', cuerpo: [buscador, ultimo, zona],
    pie: [el('button', { type: 'button', 'data-variante': 'principal', onclick: () => d.dialogo.close() }, 'Cerrar')],
  });
  d.form.addEventListener('submit', (ev) => ev.preventDefault()); // Enter en el buscador no cierra el diálogo
  buscador.addEventListener('input', pintar);
  pintar();
  return { dialogo: d.dialogo, abrir: () => { ultimo.replaceChildren(); d.dialogo.showModal(); buscador.querySelector('input').focus(); } };
}

// Campos propios de la recurrencia (solo en modo plantilla).
function camposRecurrencia(rec, campoSerie) {
  const r = rec ?? { nombre: '', periodicidad: 'mensual', dia_del_mes: 1, fecha_inicio: hoy(), fecha_fin: null, modo: 'borrador', enviar_email: false, activa: true };
  return el('fieldset', {}, el('legend', {}, 'Programación'),
    el('div', { className: 'rejilla-campos' }, ancho(campo('Nombre de la plantilla', 'nombre', { required: true, value: r.nombre }), 'doble'), campoSerie),
    campoSegmentos('Cada cuánto', 'periodicidad', [['mensual', 'Mensual'], ['trimestral', 'Trimestral'], ['semestral', 'Semestral'], ['anual', 'Anual']], r.periodicidad),
    el('div', { className: 'rejilla-campos' },
      campo('Día del mes', 'dia_del_mes', { type: 'number', min: 1, max: 31, required: true, value: r.dia_del_mes }, 'Del 1 al 31'),
      campo('Empieza el', 'fecha_inicio', { type: 'date', required: true, value: r.fecha_inicio }),
      campo(['Termina el ', el('small', {}, '(opcional)')], 'fecha_fin', { type: 'date', value: r.fecha_fin ?? '' }, 'Déjalo vacío si no termina')),
    campoOpciones('¿Qué hacer cada vez?', 'modo', [
      ['borrador', 'Crear un borrador', 'Lo revisas y lo emites. Aparecerá en Inicio.'],
      ['emitir', 'Emitir directamente', 'Se emite sola con el siguiente número.']], r.modo),
    casilla('Enviar por email al cliente', 'enviar_email', { checked: r.enviar_email }, 'Solo disponible si se emite directamente'),
    casilla('Plantilla activa', 'activa', { checked: r.activa }),
    nota('info', 'info',
      el('p', {}, 'En conceptos y notas puedes usar ', el('code', {}, '{mes}'), ' ', el('code', {}, '{año}'), ' ', el('code', {}, '{periodo}'), '.'),
      el('p', { className: 'ayuda' }, 'Ejemplo: «Mantenimiento {mes} {año}» se convierte en «Mantenimiento diciembre 2026».')),
    rec?.ultimo_error && aviso('error', `Último error: ${rec.ultimo_error}`));
}
