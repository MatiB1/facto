import { el, campo, campoArea, campoSelect, campoSegmentos, campoOpciones, campoBuscador, casilla, ancho, aviso, boton, dialogo, confirmar, estado, icono, intentar, menuAcciones, notificar, rellenar, rutaListado, tabla, vacio, vigilarCambios, num } from '../ui.js';
import { aEuros, aTextoEditable, aCentimos, aNumero, sumarDias, aFecha, hoy } from '../format.js';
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
const conComa = (n) => String(n ?? 0).replace('.', ',');
const direccion = (c) => [c.direccion, [c.cp, c.poblacion].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const sutil = (texto, nombreIcono, onclick) => boton(texto, { 'data-variante': 'sutil', onclick }, nombreIcono);
const grupo = (...hijos) => el('div', { className: 'barra-acciones' }, hijos.flat(2));

// Editor único de documentos (factura, rectificativa, presupuesto, proforma, albarán).
// def: { ruta, tipoNuevo }. Con def.plantilla = true edita la plantilla de una factura recurrente (sin fechas ni emisión).
// id: null = documento nuevo. query: parámetros del hash; `cliente=ID` preselecciona el cliente de un documento nuevo.
export async function editor(contenedor, def, id, query) {
  const raiz = el('div', { className: 'zona-editor' });
  contenedor.append(raiz);
  const cargar = async (idDoc = id) => {
    const [regimenes, series, { emisor, defectos }] = await Promise.all([window.api.regimenes.listar(), window.api.series.listar(), window.api.config.obtener()]);
    const existente = Number.isInteger(idDoc);
    let rec = null;
    let doc = null;
    if (def.plantilla) {
      rec = existente ? await window.api.recurrentes.obtener(idDoc) : null;
      if (rec) doc = { ...rec.plantilla, id: rec.id, tipo: 'factura', estado: 'borrador', cliente_id: rec.cliente_id, serie_id: rec.serie_id };
      else if (idDoc === null) doc = { ...(await window.api.documentos.nuevo('factura')), id: undefined };
    } else if (existente) {
      doc = await window.api.documentos.obtener(idDoc);
    } else if (idDoc === null) {
      doc = await window.api.documentos.nuevo(def.tipoNuevo);
      if (Number(query?.get('cliente'))) doc.cliente_id = Number(query.get('cliente'));
    }
    if (!doc) {
      raiz.replaceChildren(el('div', { className: 'error', role: 'alert' }, el('h2', {}, icono('alerta'), 'No encontrado'), el('p', {}, 'Este documento no existe o se ha eliminado.'),
        grupo(boton(`Ir a ${SECCIONES[def.ruta]}`, { href: `#/${def.ruta}` }))));
      return;
    }
    const ctx = { contenedor, raiz, def, doc, rec, regimenes, series, emisor, defectos, recargar: cargar };
    raiz.replaceChildren(await (doc.estado === 'emitida' ? construirEmitido(ctx) : construirBorrador(ctx)));
  };
  await cargar();
}

function pintarCabecera(contenedor, def, titulo, insignias, subtitulo) {
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: rutaListado(def.ruta) }, icono('atras'), SECCIONES[def.ruta])),
    el('h1', {}, titulo, ' ', insignias), el('p', {}, subtitulo));
}

// Panel lateral de totales y acciones. `trabajar` lo desactiva entero mientras dura una acción: un doble clic no emite, guarda ni envía dos veces.
function crearPanel(...hijos) {
  const panel = el('aside', { className: 'panel-totales', 'aria-label': 'Totales' }, el('h2', {}, 'Resumen'), hijos);
  const trabajar = (accion) => async (ev) => {
    if (panel.inert) return;
    const origen = ev.currentTarget;
    panel.inert = true;
    try {
      await accion();
    } finally {
      panel.inert = false;
      if (document.activeElement === document.body) origen.focus();
    }
  };
  return { panel, trabajar };
}

// Lista de totales. d: { irpf_pct, descuento_pp_pct } del documento, para las etiquetas.
function listaTotales(r, d, etiquetaTotal = 'Total') {
  const dato = (t, v, nivel) => [el('dt', nivel ? { 'data-nivel': nivel } : {}, t), el('dd', {}, v)];
  const grupos = r.desglose.filter((g) => g.tipo_iva > 0);
  return el('dl', { className: 'totals' }, [
    r.descuento_pp > 0 && [dato('Sumas', `${aEuros(r.sumas)} €`), dato(`Dto. pronto pago (${conComa(d.descuento_pp_pct)} %)`, `${aEuros(-r.descuento_pp)} €`)],
    dato('Base imponible', `${aEuros(r.base)} €`),
    grupos.map((g) => dato(`IVA ${g.tipo_iva} %${grupos.length > 1 ? ` sobre ${aEuros(g.base)} €` : ''}`, `${aEuros(g.cuota)} €`, '2')),
    r.cuota_re ? dato('Recargo de equivalencia', `${aEuros(r.cuota_re)} €`) : null,
    r.retencion ? dato(`IRPF (${d.irpf_pct} %)`, `${aEuros(-r.retencion)} €`) : null,
    dato(etiquetaTotal, `${aEuros(r.total)} €`),
  ].flat(2));
}

// Documento emitido: es inmutable, así que se lee como un documento (datos y tabla), no como un formulario.
async function construirEmitido({ contenedor, def, doc, regimenes, recargar }) {
  const nombreDoc = NOMBRES[doc.tipo];
  const [articulo, emitido] = MASCULINO[doc.tipo] ? ['el', 'Emitido'] : ['la', 'Emitida'];
  const mensajes = el('div');
  const cliente = doc.cliente_snapshot ?? await window.api.clientes.obtener(doc.cliente_id);
  const estadoPresupuesto = doc.estado_presupuesto ?? 'pendiente';
  pintarCabecera(contenedor, def, `${nombreDoc} ${doc.numero}`, [
    doc.tipo === 'presupuesto' ? estado(estadoPresupuesto, { aceptado: 'Aceptado', rechazado: 'Rechazado', pendiente: 'Pendiente' }[estadoPresupuesto])
      : doc.tipo === 'albaran' ? (doc.factura_id ? estado('aceptado', 'Facturado') : estado('pendiente', 'Pendiente de facturar'))
        : estado('emitida', emitido),
    doc.factura_id && ' ', doc.factura_id && el('a', { href: `#/facturas/${doc.factura_id}` }, doc.factura_numero ?? 'Factura en borrador')], `${emitido} el ${aFecha(doc.fecha_emision)}`);

  const cobros = doc.tipo === 'factura' ? await seccionCobros(doc.id, mensajes) : null;
  const anulada = cobros && (await window.api.cobros.resumen(doc.id)).estado_cobro === 'anulada';
  const original = doc.rectifica_id ? await window.api.documentos.obtener(doc.rectifica_id) : null;
  const seccionEnvios = el('section', { 'aria-labelledby': 't-envios', hidden: true });
  const pintarEnvios = async () => {
    const lista = await window.api.mail.historial(doc.id);
    seccionEnvios.hidden = !lista.length;
    rellenar(seccionEnvios, el('h2', { id: 't-envios' }, 'Envíos por email'),
      tabla(['Fecha', 'Destinatario', 'Resultado'], lista.map((e) => el('tr', {},
        el('td', {}, `${aFecha(e.fecha.slice(0, 10))} ${e.fecha.slice(11, 16)}`), el('td', {}, e.destinatario),
        el('td', {}, el('span', { className: 'envio', 'data-envio': e.estado === 'ok' ? 'enviado' : 'error' }, icono(e.estado === 'ok' ? 'ok' : 'alerta'), e.estado === 'ok' ? 'Enviado' : 'Error al enviar'),
          e.error && [' ', el('small', {}, e.error)]))), { libre: true }));
  };
  const envio = dialogoEnvio({ id: doc.id, numero: doc.numero, cliente_nombre: cliente.nombre, total: doc.total }, mensajes, pintarEnvios);
  await pintarEnvios();

  const dato = (t, v) => v && [el('dt', {}, t), el('dd', {}, v)];
  const conDto = doc.lineas.some((l) => Number(l.descuento_pct));
  const columna = el('div', {},
    cobros?.seccion,
    el('section', { 'aria-labelledby': 't-datos' }, el('h2', { id: 't-datos' }, 'Datos'),
      el('dl', { className: 'datos' }, [
        original && [dato('Corrige', el('a', { href: `#/facturas/${original.id}` }, original.numero)),
          dato('Tipo de corrección', RECTIFICATIVAS.find(([v]) => v === doc.tipo_rectificativa)?.[1]), dato('Motivo', doc.motivo)],
        dato('Cliente', cliente.nombre), dato('NIF', cliente.nif), dato('Dirección', direccion(cliente)), dato('Entrega', doc.direccion_entrega),
        dato('Fecha de operación', aFecha(doc.fecha_operacion)), dato('Vence el', aFecha(doc.fecha_vencimiento)), dato('Forma de pago', doc.forma_pago),
        doc.regimen !== 'general' && dato('Régimen fiscal', regimenes.find((r) => r.id === doc.regimen)?.nombre), dato('Notas', doc.notas),
      ].flat(3))),
    el('section', { 'aria-labelledby': 't-lineas' }, el('h2', { id: 't-lineas' }, 'Conceptos'),
      tabla(['Concepto', ['Cantidad', num], ['Precio', num], conDto && ['Dto.', num], ['IVA', num], ['Base', num]].filter(Boolean), doc.lineas.map((l) => el('tr', {},
        el('td', { 'data-texto-largo': '' }, l.descripcion), el('td', num, l.cantidad.toLocaleString('es-ES', { useGrouping: 'always' })), el('td', num, `${aEuros(l.precio_unitario)} €`),
        conDto && el('td', num, Number(l.descuento_pct) ? `${conComa(l.descuento_pct)} %` : ''), el('td', num, `${l.tipo_iva} %`), el('td', num, `${aEuros(l.base)} €`))), { libre: true })),
    seccionEnvios);

  const zonaAcciones = el('div', { className: 'acciones-panel' });
  const sumas = doc.lineas.reduce((t, l) => t + l.base, 0); // el documento guardado no trae `sumas`
  const { panel, trabajar } = crearPanel(listaTotales({ ...doc, sumas, descuento_pp: sumas - doc.base }, doc), zonaAcciones, mensajes);
  // Ejecuta la acción y abre el documento que devuelve.
  const abrir = (ruta, accion) => trabajar(async () => {
    let d;
    if (await intentar(mensajes, async () => { d = await accion(); })) location.hash = `#/${ruta}/${d.id}`;
  });
  const principal = (texto, onclick) => boton(texto, { 'data-variante': 'principal', 'data-tamano': 'grande', onclick });
  const marcar = (valor, texto, props = {}, ic) => boton(texto, { ...props, onclick: trabajar(async () => {
    if (await intentar(mensajes, () => window.api.documentos.estadoPresupuesto(doc.id, valor))) await recargar(doc.id);
  }) }, ic);
  const anular = trabajar(async () => {
    const motivo = campoArea('Motivo', 'motivo', { rows: 2, required: true, maxLength: 500 }, 'Aparecerá en la factura rectificativa');
    if (!(await confirmar({ titulo: `¿Anular la factura ${doc.numero}?`, aceptar: 'Sí, anular', variante: 'peligro-principal',
      cuerpo: [el('p', {}, 'Se emitirá una factura rectificativa por el importe total en negativo. No se puede deshacer.'), motivo] }))) return;
    let r;
    if (await intentar(mensajes, async () => { r = await window.api.documentos.anular(doc.id, motivo.querySelector('textarea').value.trim()); })) location.hash = `#/facturas/${r.id}`;
  });
  const eliminar = trabajar(async () => {
    const ok = await confirmar({ titulo: `¿Eliminar ${articulo} ${nombreDoc.toLowerCase()} ${doc.numero}?`, variante: 'peligro-principal', aceptar: 'Sí, eliminar',
      texto: 'Hazlo solo si es una prueba: deja un hueco en la numeración. No se puede deshacer.' });
    if (ok && await intentar(mensajes, () => window.api.documentos.borrar(doc.id, { forzar: true }))) location.hash = `#/${def.ruta}`;
  });
  const esPresupuesto = doc.tipo === 'presupuesto';
  rellenar(zonaAcciones,
    grupo(cobros?.acciones,
      ['presupuesto', 'proforma'].includes(doc.tipo) && principal('Convertir en factura', abrir('facturas', () => window.api.documentos.convertir(doc.id))),
      doc.tipo === 'albaran' && !doc.factura_id && principal('Facturar albarán', abrir('facturas', () => window.api.documentos.facturarAlbaranes([doc.id]))),
      esPresupuesto && estadoPresupuesto !== 'aceptado' && marcar('aceptado', 'Marcar como aceptado', {}, 'ok'),
      boton('Enviar por email', { onclick: () => envio.abrir() }, 'email')),
    grupo(sutil('Ver PDF', 'ver', trabajar(() => intentar(mensajes, () => window.api.documentos.verPdf(doc.id)))),
      sutil('Guardar PDF', 'descargar', trabajar(() => guardarPdf(mensajes, doc.id))),
      menuAcciones(
        esPresupuesto && estadoPresupuesto !== 'rechazado' && marcar('rechazado', 'Marcar como rechazado'),
        esPresupuesto && estadoPresupuesto !== 'pendiente' && marcar(null, 'Volver a pendiente'),
        doc.tipo !== 'rectificativa' && boton('Duplicar', { onclick: abrir(def.ruta, () => window.api.documentos.duplicar(doc.id)) }, 'copiar'),
        doc.tipo === 'factura' && boton('Rectificar', { onclick: abrir('facturas', () => window.api.documentos.rectificar(doc.id)) }, 'factura'),
        doc.tipo === 'factura' && !anulada && boton('Anular factura', { 'data-variante': 'peligro', onclick: anular }, 'cerrar'),
        ['factura', 'rectificativa', 'albaran'].includes(doc.tipo) && boton('Eliminar', { 'data-variante': 'peligro', onclick: eliminar }, 'papelera'))));
  return el('div', {}, el('div', { className: 'doc-editor' }, columna, panel), cobros?.dialogo, envio.dialogo);
}

async function guardarPdf(mensajes, id) {
  let ruta;
  if (await intentar(mensajes, async () => { ruta = await window.api.documentos.guardarPdf(id); }) && ruta) notificar(`PDF guardado en ${ruta}`);
}

const botonIcono = (texto, nombreIcono, props) =>
  el('button', { type: 'button', 'data-solo-icono': '', ...props }, icono(nombreIcono), el('span', { className: 'visualmente-oculto' }, texto));

const plegable = (titulo, abierto, resumen, ...hijos) =>
  el('details', { open: abierto }, el('summary', {}, `${titulo} `, resumen), el('div', {}, hijos));

async function construirBorrador({ contenedor, raiz, def, doc, rec, regimenes, series, emisor, defectos, recargar }) {
  const esPlantilla = !!def.plantilla;
  const esAlbaran = doc.tipo === 'albaran';
  const nombreDoc = esPlantilla ? 'Plantilla recurrente' : NOMBRES[doc.tipo];
  const articulo = MASCULINO[doc.tipo] ? 'el' : 'la';
  const mensajes = el('div');
  let cliente = doc.cliente_id ? await window.api.clientes.obtener(doc.cliente_id) : null;
  const pedirPrecios = async (c) => new Map((c ? await window.api.clientes.precios(c.id) : []).map((x) => [x.producto_id, x.precio]));
  let preciosCliente = await pedirPrecios(cliente);
  const precioDe = (p) => preciosCliente.get(p.id) ?? p.precio; // el de la lista del cliente o, si no tiene, el general
  // Un producto creado al importar la lista de un cliente solo se ofrece a ese cliente, y mientras siga en ella.
  const disponible = (p) => p.cliente_id == null || (!!cliente && preciosCliente.has(p.id));
  const diasVencimiento = () => cliente?.dias_vencimiento ?? defectos.dias_vencimiento;
  let emisionPrevia = doc.fecha_emision;
  let ultimoCalculo = null;
  const form = el('form', { className: 'doc-editor', 'aria-label': nombreDoc });

  const serieElegida = (lista = series) => lista.find((s) => s.id === Number(form.elements.serie_id.value));
  const cabecera = () => pintarCabecera(contenedor, def, nombreDoc,
    esPlantilla ? rec && estado(rec.activa ? 'activa' : 'pausada', rec.activa ? 'Activa' : 'Pausada') : estado('borrador', 'Borrador'),
    esPlantilla ? (rec ? `Próxima factura: ${aFecha(rec.proxima_fecha)}` : 'Se crea sola cada cierto tiempo') : `Siguiente número: ${serieElegida().siguiente}`);

  // --- Cliente: combobox de búsqueda o datos del elegido ---
  const hiddenCliente = el('input', { type: 'hidden', name: 'cliente_id', value: cliente?.id ?? '' });
  const zonaCliente = el('div');
  const sugerencias = el('datalist', { id: 'productos-albaran' }); // albarán: productos que se sugieren al escribir el concepto
  const alta = dialogoAltaRapida(async (nuevo) => { hiddenCliente.value = nuevo.id; await aplicarCliente(); });
  const pintarCliente = () => {
    rellenar(zonaCliente, cliente
      ? el('div', { className: 'cliente-elegido' },
        el('div', {}, el('p', {}, cliente.nombre), cliente.nif && el('p', {}, `NIF ${cliente.nif}`), direccion(cliente) && el('p', {}, direccion(cliente))),
        boton('Cambiar cliente', { 'data-tamano': 'pequeno', onclick: () => {
          cliente = null;
          hiddenCliente.value = '';
          pintarCliente();
          zonaCliente.querySelector('input').focus();
          recalcular();
        } }))
      : buscadorClientes({
        alElegir: async (c) => { hiddenCliente.value = c.id; await aplicarCliente(); },
        alCrear: (texto) => alta.abrir(texto),
      }));
    pintarLocales();
    rellenar(sugerencias, productos.filter(disponible).map((p) => el('option', { value: p.descripcion })));
  };
  // Si el cliente tiene locales, elegir uno rellena la dirección de entrega (el documento solo guarda ese texto).
  const zonaLocales = el('div');
  const pintarLocales = async () => {
    const id = cliente?.id;
    const lista = id ? await window.api.locales.listar(id) : [];
    if (id !== cliente?.id) return; // cambió de cliente mientras se cargaba
    const selector = campoSelect('Local', '', [['', 'Elegir un local…'], ...lista.map((l) => [l.id, l.nombre])], '');
    selector.querySelector('select').addEventListener('change', (ev) => {
      const l = lista.find((x) => String(x.id) === ev.target.value);
      if (!l) return;
      const poblacion = `${[l.cp, l.poblacion].filter(Boolean).join(' ')}${l.provincia ? ` (${l.provincia})` : ''}`.trim();
      form.elements.direccion_entrega.value = [l.nombre, l.direccion, poblacion, l.telefono].filter(Boolean).join('\n');
      actualizarResumenes();
    });
    rellenar(zonaLocales, lista.length > 0 && selector);
    if (lista.length) entrega.open = true;
  };

  // --- Conceptos ---
  const tbody = el('tbody', {});
  const zonaFallos = el('p', { className: 'error-campo', role: 'alert', id: 'fallos-conceptos', hidden: true });
  const productos = await window.api.productos.listar({});
  const entrada = (nombre, valor, etiqueta, extra = {}) => el('input', { name: nombre, value: valor, 'aria-label': etiqueta, ...extra });
  const celdaNum = (nombre, valor, etiqueta) => el('td', {}, entrada(nombre, valor, etiqueta, { inputMode: 'decimal', 'data-num': '' }));
  const actualizarOrden = () => [...tbody.rows].forEach((tr, i, filas) => {
    const [sube, baja] = tr.querySelectorAll('[data-orden]');
    sube.disabled = i === 0;
    baja.disabled = i === filas.length - 1;
  });
  const cambioLineas = () => { actualizarOrden(); recalcular(); };
  const mover = (tr, ev, destino) => {
    destino();
    cambioLineas();
    if (ev.currentTarget.disabled) tr.querySelector('[data-orden]:not(:disabled)')?.focus(); // el foco no se pierde al llegar al extremo
  };
  const filaLinea = (l = {}) => {
    const tr = el('tr', {},
      el('td', {}, el('div', { className: 'barra-acciones' },
        botonIcono('Subir', 'arriba', { 'data-orden': '', onclick: (ev) => mover(tr, ev, () => tr.previousElementSibling?.before(tr)) }),
        botonIcono('Bajar', 'abajo', { 'data-orden': '', onclick: (ev) => mover(tr, ev, () => tr.nextElementSibling?.after(tr)) }))),
      el('td', {}, entrada('descripcion', l.descripcion ?? '', 'Concepto', esAlbaran ? { autocomplete: 'off' } : {})),
      el('td', {}, entrada('cantidad', conComa(l.cantidad ?? 1), 'Cantidad', { inputMode: 'decimal', 'data-num': '' }), el('span', { className: 'unidad-linea' })),
      celdaNum('precio', l.precio_unitario == null ? '' : aTextoEditable(l.precio_unitario), 'Precio unidad'),
      celdaNum('descuento', conComa(l.descuento_pct), 'Descuento %'),
      el('td', {}, el('select', { name: 'tipo_iva', 'aria-label': 'IVA' }, IVA.map(([v, t]) => el('option', { value: v, selected: v === Number(l.tipo_iva ?? defectos.iva) }, t)))),
      el('td', num, el('strong', { className: 'base' }, l.base == null ? '' : `${aEuros(l.base)} €`)),
      el('td', {}, botonIcono('Quitar concepto', 'papelera', { 'data-variante': 'sutil', onclick: () => { tr.remove(); cambioLineas(); } })));
    if (l.producto_id) tr.dataset.producto = l.producto_id;
    if (l.albaran_id) tr.dataset.albaran = l.albaran_id; // el PDF agrupa las líneas por albarán
    if (esAlbaran) tr.querySelector('[name=descripcion]').setAttribute('list', 'productos-albaran');
    vincular(tr, false);
    return tr;
  };
  // Si el concepto coincide con un producto, muestra su unidad. Al terminar de elegirlo (`elegido`) guarda su id y pone su precio e IVA,
  // salvo los que se hayan retocado a mano: se considera intacto el precio vacío, a 0 o igual al del producto anterior de la línea.
  function vincular(tr, elegido) {
    const c = (n) => tr.querySelector(`[name=${n}]`);
    const nombre = c('descripcion').value.trim().toLowerCase();
    const iguales = nombre ? productos.filter((x) => disponible(x) && x.descripcion.trim().toLowerCase() === nombre) : [];
    const p = iguales.find((x) => preciosCliente.has(x.id)) ?? iguales[0];
    tr.querySelector('.unidad-linea').textContent = p ? p.unidad : '';
    if (!p || !elegido || p.id === Number(tr.dataset.producto)) return false;
    const previo = productos.find((x) => x.id === Number(tr.dataset.producto));
    const sinPrecio = !c('precio').value.trim() || aCentimos(c('precio').value) === 0;
    if (previo ? Number(c('tipo_iva').value) === previo.tipo_iva : sinPrecio) c('tipo_iva').value = p.tipo_iva;
    if (sinPrecio || (previo && aCentimos(c('precio').value) === precioDe(previo))) c('precio').value = aTextoEditable(precioDe(p));
    tr.dataset.producto = p.id;
    return true;
  }

  // Lee las filas de la tabla sin las que siguen en blanco. fallos: [control, motivo]; calculable: sus números se entienden.
  const leerFilas = () => [...tbody.rows].map((tr, i) => {
    const c = (n) => tr.querySelector(`[name=${n}]`);
    const linea = {
      producto_id: tr.dataset.producto ? Number(tr.dataset.producto) : null,
      descripcion: c('descripcion').value.trim(),
      cantidad: aNumero(c('cantidad').value),
      precio_unitario: aCentimos(c('precio').value),
      descuento_pct: aNumero(c('descuento').value.trim() || '0'),
      tipo_iva: Number(c('tipo_iva').value),
      albaran_id: tr.dataset.albaran ? Number(tr.dataset.albaran) : null,
    };
    const numero = (n, nombre, mal) => (!c(n).value.trim() ? [c(n), `falta ${nombre}`] : mal && [c(n), `${nombre} no es válid${n === 'cantidad' ? 'a' : 'o'}`]);
    const numericos = [
      numero('cantidad', 'la cantidad', !(Math.abs(linea.cantidad * 1000 - Math.round(linea.cantidad * 1000)) < 1e-6)), // hasta 3 decimales, como src/calc.js
      numero('precio', 'el precio', Number.isNaN(linea.precio_unitario)),
      !(linea.descuento_pct >= 0 && linea.descuento_pct <= 100) && [c('descuento'), 'el descuento debe estar entre 0 y 100 %'],
    ].filter(Boolean);
    return { tr, linea, n: i + 1, calculable: !numericos.length, fallos: [!linea.descripcion && [c('descripcion'), 'falta el concepto'], ...numericos].filter(Boolean),
      vacia: !linea.descripcion && !c('precio').value.trim() };
  }).filter((f) => !f.vacia);
  // Marca los campos con fallos y los explica bajo la tabla. Mientras se escribe solo se señala lo que está mal, no lo que aún falta.
  const marcarFallos = (filas, tambienVacios) => {
    for (const c of tbody.querySelectorAll('[aria-invalid]')) { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); }
    const malos = filas.flatMap(({ n, fallos }) => fallos.filter(([c]) => tambienVacios || c.value.trim()).map(([c, motivo]) => [c, `Concepto ${n}: ${motivo}.`]));
    for (const [c] of malos) { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', zonaFallos.id); }
    zonaFallos.textContent = malos.map(([, texto]) => texto).join(' ');
    zonaFallos.hidden = !malos.length;
    return malos;
  };
  const conceptosValidos = () => {
    const [primero] = marcarFallos(leerFilas(), true);
    primero?.[0].focus();
    return !primero;
  };
  const anadirLinea = (l) => { tbody.append(filaLinea(l)); aplicarRegimen(); cambioLineas(); };
  const catalogo = dialogoCatalogo(productos, disponible, precioDe, (p) => {
    const conDatos = new Set(leerFilas().map((f) => f.tr));
    for (const tr of [...tbody.rows]) if (!conDatos.has(tr)) tr.remove(); // el producto ocupa el sitio de la fila en blanco
    anadirLinea({ producto_id: p.id, descripcion: p.descripcion, cantidad: 1, precio_unitario: precioDe(p), tipo_iva: p.tipo_iva });
  });

  // --- Totales ---
  const zonaTotales = el('div', { 'aria-live': 'polite' });
  const leerDatos = () => {
    const f = form.elements;
    return {
      id: doc.id, tipo: doc.tipo, serie_id: Number(f.serie_id.value), fecha_emision: f.fecha_emision?.value,
      fecha_operacion: f.fecha_operacion?.value || null, fecha_vencimiento: f.fecha_vencimiento?.value || null,
      cliente_id: Number(f.cliente_id.value) || null, regimen: f.regimen.value, apartado_exencion: Number(f.apartado_exencion.value) || null,
      irpf_pct: Number(f.irpf_pct.value), forma_pago: f.forma_pago.value, notas: f.notas.value,
      direccion_entrega: f.direccion_entrega.value, descuento_pp_pct: aNumero(f.descuento_pp_pct.value.trim() || '0'),
      rectifica_id: doc.rectifica_id, tipo_rectificativa: f.tipo_rectificativa?.value || null, motivo: f.motivo?.value ?? null,
      origen_id: doc.origen_id, recurrente_id: doc.recurrente_id, lineas: leerFilas().map((x) => x.linea),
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
  let secuencia = 0;
  const recalcular = async () => {
    const mia = ++secuencia;
    actualizarResumenes();
    const filas = leerFilas();
    marcarFallos(filas, false);
    const calculables = filas.filter((f) => f.calculable); // un concepto a medias no borra los totales del resto
    const datos = { ...leerDatos(), lineas: calculables.map((f) => f.linea) };
    try {
      const r = await window.api.documentos.calcular(datos);
      if (mia !== secuencia) return;
      ultimoCalculo = r;
      rellenar(zonaTotales, listaTotales(r, datos, esPlantilla ? 'Total por factura' : 'Total'),
        r.mencion && el('div', { className: 'mencion-legal' }, el('p', {}, 'Texto que aparecerá en la factura'), el('p', {}, r.mencion)));
      for (const tr of tbody.rows) tr.querySelector('.base').textContent = '';
      calculables.forEach((f, i) => { f.tr.querySelector('.base').textContent = `${aEuros(r.lineas[i].base)} €`; });
    } catch (e) {
      if (mia === secuencia) { ultimoCalculo = null; rellenar(zonaTotales, aviso('error', e.message)); }
    }
  };

  // --- Reglas del formulario ---
  const regimenActual = () => regimenes.find((r) => r.id === form.elements.regimen.value);
  const aplicarRegimen = () => {
    form.elements.apartado_exencion.closest('.campo').hidden = form.elements.regimen.value !== 'exenta';
    for (const s of tbody.querySelectorAll('[name=tipo_iva]')) s.disabled = !regimenActual().conIva;
  };
  const resumenImpuestos = el('small', {});
  const resumenEntrega = el('small', {});
  const actualizarResumenes = () => {
    const irpf = Number(form.elements.irpf_pct.value);
    resumenImpuestos.textContent = `${regimenActual().nombre} · ${irpf ? `retención ${irpf} %` : 'sin retención'}`;
    resumenEntrega.textContent = form.elements.direccion_entrega.value.trim().split('\n')[0] || 'Sin dirección de entrega';
  };
  // Al cambiar de cliente, las líneas pasan a sus precios, salvo las retocadas a mano, las que vienen de un albarán y las rectificativas.
  const aplicarPrecios = (nuevos) => {
    for (const tr of tbody.rows) {
      const p = productos.find((x) => x.id === Number(tr.dataset.producto));
      const precio = tr.querySelector('[name=precio]');
      if (!p || tr.dataset.albaran || original) continue;
      // El producto propio de otro cliente se cambia por el que se llama igual en la lista del nuevo o, si no, en los generales.
      const iguales = productos.filter((x) => x.descripcion.trim().toLowerCase() === p.descripcion.trim().toLowerCase());
      const q = p.cliente_id == null || nuevos.has(p.id) ? p : iguales.find((x) => nuevos.has(x.id)) ?? iguales.find((x) => x.cliente_id == null) ?? p;
      if (aCentimos(precio.value) === precioDe(p)) precio.value = aTextoEditable(nuevos.get(q.id) ?? q.precio);
      tr.dataset.producto = q.id;
    }
    preciosCliente = nuevos;
  };
  async function aplicarCliente() {
    cliente = Number(hiddenCliente.value) ? await window.api.clientes.obtener(Number(hiddenCliente.value)) : null;
    if (cliente) aplicarPrecios(await pedirPrecios(cliente));
    pintarCliente();
    if (!cliente) return recalcular();
    form.elements.irpf_pct.value = cliente.irpf_pct ?? defectos.irpf;
    if (form.elements.fecha_vencimiento) form.elements.fecha_vencimiento.value = sumarDias(form.elements.fecha_emision.value, diasVencimiento());
    return recalcular();
  }

  // --- Secciones de la columna principal: primero lo que se rellena siempre; lo ocasional, plegado ---
  const f = (nombre) => doc[nombre] ?? '';
  const seriesDelTipo = series.filter((s) => s.tipo === doc.tipo).map((s) => [s.id, `${s.prefijo} – ${s.nombre}`]);
  const campoSerie = campoSelect('Serie', 'serie_id', seriesDelTipo, doc.serie_id);
  const original = doc.rectifica_id ? await window.api.documentos.obtener(doc.rectifica_id) : null;
  const entrega = plegable('Entrega', !!f('direccion_entrega'), resumenEntrega, zonaLocales,
    campoArea('Dirección de entrega', 'direccion_entrega', { value: f('direccion_entrega'), rows: 2 }));

  const columna = el('div', {},
    esPlantilla && camposRecurrencia(rec, campoSerie),
    original && el('fieldset', {}, el('legend', {}, 'Factura que se corrige'),
      el('div', { className: 'cliente-elegido' }, el('div', {}, el('p', {}, el('a', { href: `#/facturas/${original.id}` }, original.numero)),
        el('p', {}, `Emitida el ${aFecha(original.fecha_emision)} · ${original.cliente_snapshot?.nombre ?? ''} · ${aEuros(original.total)} €`))),
      campoOpciones('Tipo de corrección', 'tipo_rectificativa', RECTIFICATIVAS, doc.tipo_rectificativa ?? 'R1'),
      campoArea('Motivo de la corrección', 'motivo', { value: f('motivo'), required: true, rows: 2 }, 'Aparecerá en la factura')),
    el('fieldset', { id: 'cli' }, el('legend', {}, 'Cliente'), hiddenCliente, zonaCliente),
    !esPlantilla && el('fieldset', {}, el('legend', {}, 'Serie y fechas'),
      el('div', { className: 'rejilla-campos' },
        campoSerie,
        campo('Fecha de emisión', 'fecha_emision', { type: 'date', required: true, value: f('fecha_emision') }),
        campo('Fecha de operación', 'fecha_operacion', { type: 'date', value: f('fecha_operacion') }, 'Si es distinta'),
        campo('Vence el', 'fecha_vencimiento', { type: 'date', value: f('fecha_vencimiento') }))),
    el('section', { 'aria-labelledby': 't-lineas' }, el('h2', { id: 't-lineas' }, 'Conceptos'),
      original && el('p', { className: 'ayuda' }, 'Deja solo los conceptos que corriges (rectificación por diferencias).'),
      el('div', { className: 'tabla-listado', 'data-altura': 'libre' },
        el('table', { className: 'doc-lines' },
          el('thead', {}, el('tr', {},
            el('th', { scope: 'col' }, el('span', { className: 'visualmente-oculto' }, 'Orden')), el('th', { scope: 'col' }, 'Concepto'),
            ['Cantidad', 'Precio', 'Dto. %'].map((t) => el('th', { scope: 'col', ...num }, t)),
            el('th', { scope: 'col' }, 'IVA'), el('th', { scope: 'col', ...num }, 'Base'),
            el('th', { scope: 'col' }, el('span', { className: 'visualmente-oculto' }, 'Quitar')))),
          tbody)),
      zonaFallos,
      el('div', { className: 'barra-acciones' },
        boton('Añadir concepto', { onclick: () => { anadirLinea(); tbody.lastElementChild.querySelector('input').focus(); } }, 'mas'),
        boton('Añadir desde mis productos', { onclick: () => catalogo.abrir() }, 'productos'))),
    el('fieldset', {}, el('legend', {}, 'Pago y notas'),
      el('div', { className: 'rejilla-campos' }, campoSelect('Forma de pago', 'forma_pago', FORMAS_PAGO, doc.forma_pago, emisor?.iban && `IBAN: ${emisor.iban}`),
        campo('Dto. pronto pago %', 'descuento_pp_pct', { inputMode: 'decimal', 'data-num': '', value: conComa(doc.descuento_pp_pct) }, 'Sobre todo el documento')),
      campoArea('Notas', 'notas', { value: f('notas'), rows: 2 })),
    plegable('Impuestos y régimen fiscal', doc.regimen !== 'general', resumenImpuestos,
      el('div', { className: 'rejilla-campos' },
        campoSelect('Régimen fiscal', 'regimen', regimenes.map((r) => [r.id, r.nombre]), doc.regimen),
        campoSelect('Retención IRPF', 'irpf_pct', IRPF, doc.irpf_pct),
        campo('Apartado del art. 20.Uno', 'apartado_exencion', { type: 'number', min: 1, max: 30, value: f('apartado_exencion') }, 'Opcional'))),
    entrega);

  // --- Cambios sin guardar: se compara lo escrito con lo último guardado ---
  const foto = () => JSON.stringify(esPlantilla ? leerRecurrente() : leerDatos());
  let guardado = null; // null = nada que vigilar
  const marcarGuardado = () => { guardado = foto(); };
  const olvidarCambios = () => { guardado = null; };
  const hayCambios = () => guardado !== null && foto() !== guardado;

  // --- Acciones del panel lateral ---
  const guardar = async () => {
    const d = await window.api.documentos.guardar(leerDatos());
    doc.id = d.id;
    marcarGuardado();
    return d;
  };
  const valido = () => form.reportValidity() && conceptosValidos();
  const zonaAcciones = el('div', { className: 'acciones-panel' });
  const { panel, trabajar } = crearPanel(zonaTotales, zonaAcciones, mensajes);
  const emitir = async () => {
    if (!valido()) return;
    const listo = await intentar(mensajes, () => {
      if (!cliente) throw new Error('Elige un cliente.');
      if (!leerFilas().length) throw new Error('Añade al menos un concepto.');
    });
    if (!listo) return;
    await recalcular();
    if (!ultimoCalculo) return; // el motivo ya está a la vista en los totales
    const fiscal = doc.tipo === 'factura' || doc.tipo === 'rectificativa';
    const serie = serieElegida(await window.api.series.listar());
    const esteAnio = form.elements.fecha_emision.value.slice(0, 4) === hoy().slice(0, 4); // `siguiente` es el del año en curso
    const ok = await confirmar({
      titulo: `¿Emitir ${articulo} ${nombreDoc.toLowerCase()}?`,
      cuerpo: [
        el('dl', { className: 'datos' }, el('dt', {}, 'Cliente'), el('dd', {}, cliente.nombre), el('dt', {}, 'Número'), el('dd', {}, esteAnio ? serie.siguiente : `El siguiente de la serie ${serie.prefijo}`),
          el('dt', {}, 'Total'), el('dd', {}, el('strong', {}, `${aEuros(ultimoCalculo.total)} €`))),
        el('p', {}, `Después no se podrá modificar${fiscal ? '; un error se corrige con una factura rectificativa' : ', pero sí duplicar'}.`)],
      aceptar: `Emitir ${nombreDoc.toLowerCase()}`,
    });
    if (!ok) return;
    let emitido;
    if (await intentar(mensajes, async () => { await guardar(); emitido = await window.api.documentos.emitir(doc.id); })) {
      olvidarCambios();
      notificar(`${nombreDoc} ${emitido.numero} ${MASCULINO[doc.tipo] ? 'emitido' : 'emitida'}.`);
      const destino = `#/${def.ruta}/${emitido.id}`;
      if (location.hash === destino) await recargar(emitido.id);
      else location.hash = destino;
    }
  };
  const eliminarBorrador = async () => {
    const ok = await confirmar({
      titulo: '¿Eliminar este borrador?', variante: 'peligro-principal', aceptar: 'Sí, eliminar',
      texto: `${nombreDoc}${cliente ? ` para ${cliente.nombre}` : ''}${ultimoCalculo ? ` (${aEuros(ultimoCalculo.total)} €)` : ''}. No se puede deshacer.`,
    });
    if (ok && await intentar(mensajes, () => window.api.documentos.borrar(doc.id))) { olvidarCambios(); location.hash = `#/${def.ruta}`; }
  };
  // El PDF sale de lo guardado: se guarda antes para que coincida con lo que hay en pantalla.
  const conPdf = (accion) => trabajar(async () => { if (valido() && await intentar(mensajes, guardar)) await accion(); });
  const guardarPlantilla = async () => {
    const r = await window.api.recurrentes.guardar(leerRecurrente());
    marcarGuardado();
    return r;
  };
  const eliminarPlantilla = async () => {
    const ok = await confirmar({ titulo: '¿Eliminar esta plantilla?', texto: 'Los documentos ya generados se conservan.', aceptar: 'Sí, eliminar', variante: 'peligro-principal' });
    if (ok && await intentar(mensajes, () => window.api.recurrentes.borrar(rec.id))) { olvidarCambios(); location.hash = '#/recurrentes'; }
  };
  const generarAhora = async () => {
    if (!valido() || !(await confirmar({ titulo: '¿Generar ahora?', texto: 'Se guardará la plantilla y se creará el documento del próximo periodo.', aceptar: 'Sí, generar' }))) return;
    let d;
    if (await intentar(mensajes, async () => { await guardarPlantilla(); d = await window.api.recurrentes.generarAhora(rec.id); })) {
      notificar(`Generado ${d.numero ?? 'un borrador'}.`);
      await recargar(rec.id);
    }
  };
  rellenar(zonaAcciones, esPlantilla
    ? [grupo(el('button', { type: 'submit', 'data-variante': 'principal', 'data-tamano': 'grande' }, 'Guardar plantilla'), rec && boton('Generar ahora', { onclick: trabajar(generarAhora) })),
      rec && grupo(boton('Eliminar plantilla', { 'data-variante': 'peligro', onclick: trabajar(eliminarPlantilla) }, 'papelera'))]
    : [grupo(boton(`Emitir ${nombreDoc.toLowerCase()}`, { 'data-variante': 'principal', 'data-tamano': 'grande', onclick: trabajar(emitir) }), el('button', { type: 'submit' }, 'Guardar borrador')),
      doc.id && grupo(sutil('Ver PDF', 'ver', conPdf(() => intentar(mensajes, () => window.api.documentos.verPdf(doc.id)))), sutil('Guardar PDF', 'descargar', conPdf(() => guardarPdf(mensajes, doc.id))),
        menuAcciones(boton('Eliminar borrador', { 'data-variante': 'peligro', onclick: trabajar(eliminarBorrador) }, 'papelera')))]);

  form.append(columna, panel);
  tbody.append(...(doc.lineas.length ? doc.lineas : [{}]).map(filaLinea));
  form.addEventListener('input', recalcular);
  // El producto se aplica al elegirlo de la lista o al salir del campo, no mientras se teclea un nombre que es prefijo de otro.
  const alCambiarConcepto = (ev) => {
    if (ev.target.name !== 'descripcion') return;
    const elegido = ev.type === 'change' || !ev.inputType || ev.inputType === 'insertReplacementText';
    if (vincular(ev.target.closest('tr'), elegido)) recalcular();
  };
  tbody.addEventListener('input', alCambiarConcepto);
  tbody.addEventListener('change', alCambiarConcepto);
  form.elements.fecha_emision?.addEventListener('change', () => {
    const emision = form.elements.fecha_emision.value;
    if (!emision) return; // fecha a medio escribir
    const v = form.elements.fecha_vencimiento;
    if (v.value === sumarDias(emisionPrevia, diasVencimiento())) v.value = sumarDias(emision, diasVencimiento());
    emisionPrevia = emision;
  });
  if (!esPlantilla) form.elements.serie_id.addEventListener('change', cabecera);
  form.elements.regimen.addEventListener('change', () => { aplicarRegimen(); recalcular(); });
  // Un campo no válido dentro de una sección plegada no se puede enfocar: se abre antes.
  form.addEventListener('invalid', (ev) => { const d = ev.target.closest('details'); if (d) d.open = true; }, true);
  if (esPlantilla) {
    const sincronizarEmail = () => {
      const emitirYa = form.elements.modo.value === 'emitir';
      form.elements.enviar_email.disabled = !emitirYa;
      if (!emitirYa) form.elements.enviar_email.checked = false;
    };
    form.addEventListener('change', (ev) => { if (ev.target.name === 'modo') sincronizarEmail(); });
    sincronizarEmail();
  }
  const enviarFormulario = trabajar(async () => {
    if (!conceptosValidos()) return;
    if (esPlantilla) {
      if (await intentar(mensajes, guardarPlantilla)) { notificar('Plantilla guardada.'); location.hash = '#/recurrentes'; }
      return;
    }
    if (!(await intentar(mensajes, guardar))) return;
    notificar('Borrador guardado.');
    if (location.hash !== `#/${def.ruta}/${doc.id}`) location.hash = `#/${def.ruta}/${doc.id}`;
  });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); enviarFormulario(ev); });

  cabecera();
  pintarCliente();
  actualizarOrden();
  aplicarRegimen();
  if (!doc.id && cliente) await aplicarCliente();
  else await recalcular();
  marcarGuardado();
  if (raiz.isConnected) vigilarCambios(hayCambios); // si ya se ha ido a otra pantalla, no pisa lo que vigile esa
  return el('div', {}, form, sugerencias, alta.dialogo, catalogo.dialogo);
}

// Combobox de clientes: ↑/↓ mueven la opción activa, Enter elige (sin moverse, si solo hay un cliente que coincida), Escape cierra. La última opción crea un cliente nuevo.
let contadorCombo = 0;
export function buscadorClientes({ alElegir, alCrear }) {
  const id = `lista-clientes-${++contadorCombo}`;
  const lista = el('ul', { role: 'listbox', id, 'aria-label': 'Clientes encontrados', hidden: true });
  const buscador = campoBuscador('Buscar cliente', 'buscar_cliente', 'Nombre o NIF', {
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, 'aria-autocomplete': 'list', autocomplete: 'off',
  });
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
  input.addEventListener('keydown', async (ev) => {
    const total = items.length + (texto() ? 1 : 0);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (lista.hidden) { buscar(); return; }
      if (total) { activo = ev.key === 'ArrowDown' ? Math.min(activo + 1, total - 1) : Math.max(activo - 1, 0); pintar(); }
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      if (activo >= 0) { (activo < items.length ? alElegir(items[activo]) : alCrear(texto())); return; }
      if (!texto()) return;
      await buscar(); // la lista a la vista puede ser la de un texto anterior
      if (items.length === 1) alElegir(items[0]);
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
function dialogoCatalogo(productos, disponible, precioDe, alAnadir) {
  const zona = el('div');
  const ultimo = el('div', { 'aria-live': 'polite' }); // los mensajes flotantes quedan detrás de un diálogo modal
  const buscador = campoBuscador('Buscar producto', 'buscar_producto', 'Descripción');
  const pintar = () => {
    const texto = buscador.querySelector('input').value.trim().toLowerCase();
    const disponibles = productos.filter(disponible);
    const filas = disponibles.filter((p) => p.descripcion.toLowerCase().includes(texto));
    rellenar(zona, filas.length
      ? tabla(['Descripción', ['Precio', num], 'IVA', null], filas.map((p) => el('tr', {},
        el('td', {}, p.descripcion), el('td', num, `${aEuros(precioDe(p))} €`), el('td', {}, `${p.tipo_iva} %`),
        el('td', {}, boton('Añadir', { 'data-tamano': 'pequeno', onclick: () => { alAnadir(p); rellenar(ultimo, aviso('exito', `Añadido: ${p.descripcion}`)); } }, 'mas')))))
      : disponibles.length ? vacio('productos', 'Ningún producto coincide')
        : productos.length ? vacio('productos', 'No hay productos que ofrecer', 'Elige un cliente con lista de precios o crea productos en la sección Productos.')
          : vacio('productos', 'Todavía no tienes productos', 'Créalos en la sección Productos.'));
  };
  const d = dialogo({
    titulo: 'Añadir desde mis productos', tamano: 'grande', cuerpo: [buscador, ultimo, zona],
    pie: [el('button', { type: 'button', 'data-variante': 'principal', onclick: () => d.dialogo.close() }, 'Cerrar')],
  });
  d.form.addEventListener('submit', (ev) => ev.preventDefault()); // Enter en el buscador no cierra el diálogo
  buscador.addEventListener('input', pintar);
  pintar();
  return { dialogo: d.dialogo, abrir: () => { ultimo.replaceChildren(); pintar(); d.dialogo.showModal(); buscador.querySelector('input').focus(); } };
}

// Campos propios de la recurrencia (solo en modo plantilla).
function camposRecurrencia(rec, campoSerie) {
  const r = rec ?? { nombre: '', periodicidad: 'mensual', dia_del_mes: 1, fecha_inicio: hoy(), fecha_fin: null, modo: 'borrador', enviar_email: false, activa: true };
  return el('fieldset', {}, el('legend', {}, 'Programación'),
    el('div', { className: 'rejilla-campos' }, ancho(campo('Nombre de la plantilla', 'nombre', { required: true, value: r.nombre }), 'doble'), campoSerie),
    campoSegmentos('Cada cuánto', 'periodicidad', [['mensual', 'Mensual'], ['trimestral', 'Trimestral'], ['semestral', 'Semestral'], ['anual', 'Anual']], r.periodicidad),
    el('div', { className: 'rejilla-campos' },
      campo('Día del mes', 'dia_del_mes', { type: 'number', min: 1, max: 31, required: true, value: r.dia_del_mes }),
      campo('Empieza el', 'fecha_inicio', { type: 'date', required: true, value: r.fecha_inicio }),
      campo('Termina el', 'fecha_fin', { type: 'date', value: r.fecha_fin ?? '' }, 'Déjalo vacío si no termina')),
    campoOpciones('¿Qué hacer cada vez?', 'modo', [
      ['borrador', 'Crear un borrador', 'Lo revisas y lo emites. Aparecerá en Inicio.'],
      ['emitir', 'Emitir directamente', 'Se emite sola con el siguiente número.']], r.modo),
    casilla('Enviar por email al cliente', 'enviar_email', { checked: r.enviar_email }, 'Solo disponible si se emite directamente'),
    casilla('Plantilla activa', 'activa', { checked: r.activa }),
    el('p', { className: 'ayuda' }, 'En conceptos y notas puedes usar ', el('code', {}, '{mes}'), ' ', el('code', {}, '{año}'), ' ', el('code', {}, '{periodo}'), ': «Mantenimiento {mes} {año}» se convierte en «Mantenimiento diciembre 2026».'),
    rec?.ultimo_error && aviso('error', `Último error: ${rec.ultimo_error}`));
}
