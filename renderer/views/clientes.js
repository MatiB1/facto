import { el, intentar, rellenar, boton, tabla, vacio, icono, num, accionesCabecera, campo, ancho, dialogo, confirmar } from '../ui.js';
import { aEuros, aFecha } from '../format.js';
import { vistaCrud } from './crud.js';
import { insigniaEstado } from './documentos.js';
import { importarLista } from './importar-lista.js';

const IRPF = [['', 'El de Configuración'], ...[0, 1, 7, 15, 19].map((n) => [n, `${n} %`])];
const RUTA_DE = { factura: 'facturas', rectificativa: 'facturas', presupuesto: 'presupuestos', proforma: 'proformas', albaran: 'albaranes' };
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);

// Pantalla propia de importación: elegir archivo → importando → resultado (o error).
async function importar(contenedor) {
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: '#/clientes' }, icono('atras'), 'Clientes')),
    el('h1', {}, 'Importar clientes desde Excel'));
  const zona = el('div');
  contenedor.append(zona);
  const paso1 = (error) => rellenar(zona,
    el('section', { 'aria-labelledby': 't-p1' }, el('h2', { id: 't-p1' }, '1. Descarga la plantilla'), el('p', {}, 'Rellénala con tus clientes en Excel. Una fila por cliente.'),
      el('p', {}, boton('Descargar plantilla', { onclick: () => intentar(avisos, () => window.api.clientes.plantilla()) }, 'descargar'))),
    el('section', { 'aria-labelledby': 't-p2' }, el('h2', { id: 't-p2' }, '2. Elige tu archivo'),
      el('p', { className: 'ayuda' }, 'Formatos: Excel (.xlsx) o CSV (.csv)'),
      el('p', {}, boton('Elegir archivo', { 'data-variante': 'principal', onclick: elegir }, 'subir'))),
    avisos, error);
  const avisos = el('div');
  const elegir = async () => {
    // shortcut: sin contador de filas, el import no emite progreso; añadir eventos IPC si tarda con archivos grandes
    rellenar(zona, el('div', { className: 'cargando', role: 'status', 'aria-live': 'polite' }, el('p', {}, 'Importando clientes…'), el('progress', {})));
    let r;
    try {
      r = await window.api.clientes.importar();
    } catch (e) {
      paso1(el('div', { className: 'error', role: 'alert' }, el('h2', {}, icono('alerta'), 'No se puede leer el archivo'), el('p', {}, e.message),
        el('div', { className: 'barra-acciones' }, boton('Elegir otro archivo', { 'data-variante': 'principal', onclick: elegir }))));
      return;
    }
    if (!r) { paso1(); return; } // cerró el diálogo del sistema sin elegir
    const tarjeta = (titulo, valor, tipo, nota) => el('div', { className: 'tarjeta-resumen', 'data-tipo': tipo }, el('p', {}, titulo), el('p', { className: 'cifra' }, String(valor)), nota && el('p', {}, nota));
    rellenar(zona, el('section', { 'aria-labelledby': 't-res' }, el('h2', { id: 't-res' }, 'Importación terminada'),
      el('div', { className: 'resumen' },
        tarjeta('Importados', r.importados, 'exito'), tarjeta('Omitidos (ya existían)', r.duplicados.length, 'atencion', 'Mismo NIF que un cliente actual'), tarjeta('Filas rechazadas', r.rechazadas.length, 'error')),
      r.duplicados.length > 0 && el('details', {}, el('summary', {}, 'Filas omitidas'), el('div', {}, el('ul', {}, r.duplicados.map((d) => el('li', {}, `Fila ${d.fila}: ya existe el NIF ${d.nif}.`))))),
      r.rechazadas.length > 0 && [el('h3', {}, 'Filas rechazadas'),
        tabla([['Fila', num], 'Nombre', 'Motivo'], r.rechazadas.map((d) => el('tr', {}, el('td', num, d.fila), el('td', {}, d.nombre || '—'), el('td', { 'data-texto-largo': '' }, d.motivo))), { libre: true })],
      el('div', { className: 'barra-acciones' }, boton('Cerrar', { href: '#/clientes', 'data-variante': 'principal' }), boton('Importar otro archivo', { onclick: () => paso1() }))));
  };
  paso1();
}

// «Sus documentos» en la ficha: los 5 últimos del cliente.
async function documentosDe(id) {
  const docs = await window.api.documentos.listar({ cliente_id: id });
  const rutas = [...new Set(Object.values(RUTA_DE))].map((r) => [r, docs.filter((d) => RUTA_DE[d.tipo] === r).length]).filter(([, n]) => n);
  return el('aside', { 'aria-labelledby': 't-docs-cli' }, el('h2', { id: 't-docs-cli' }, 'Sus documentos'),
    docs.length
      ? [tabla(['Documento', ['Total', num], 'Estado'], docs.slice(0, 5).map((d) => el('tr', {},
        el('td', {}, el('a', { href: `#/${RUTA_DE[d.tipo]}/${d.id}` }, d.numero ?? 'Borrador'), el('br'), el('small', {}, aFecha(d.fecha_emision))), el('td', num, `${aEuros(d.total)} €`), el('td', {}, insigniaEstado(d)))), { libre: true }),
      el('div', { className: 'barra-acciones' }, rutas.map(([r, n]) => boton(`${mayuscula(r)} (${n})`, { href: `#/${r}?cliente=${id}`, 'data-variante': 'sutil', 'data-tamano': 'pequeno' })))]
      : vacio('factura', 'Todavía no hay documentos', null));
}

// «Locales» en la ficha: establecimientos del cliente para rellenar la dirección de entrega de sus documentos.
const CAMPOS_LOCAL = ['nombre', 'direccion', 'cp', 'poblacion', 'provincia', 'telefono'];
async function localesDe(clienteId) {
  const zona = el('div');
  const mensajes = el('div');
  const errores = el('div');
  let editando = null;
  const dlg = dialogo({
    titulo: 'Local',
    cuerpo: [el('div', { className: 'rejilla-campos' },
      ancho(campo('Nombre', 'nombre', { required: true }), 'completo'), ancho(campo('Calle y número', 'direccion'), 'completo'),
      campo('Código postal', 'cp'), campo('Población', 'poblacion'), campo('Provincia', 'provincia'), campo('Teléfono', 'telefono')), errores],
    pie: [el('button', { type: 'button', 'data-variante': 'sutil', onclick: () => dlg.dialogo.close() }, 'Cancelar'),
      el('button', { type: 'submit', 'data-variante': 'principal' }, 'Guardar local')],
  });
  const abrir = (l) => {
    editando = l;
    errores.replaceChildren();
    dlg.form.querySelector('h2').textContent = l ? 'Editar local' : 'Nuevo local';
    for (const k of CAMPOS_LOCAL) dlg.form.elements[k].value = l?.[k] ?? '';
    dlg.dialogo.showModal();
  };
  const pintar = async () => {
    const lista = await window.api.locales.listar(clienteId);
    rellenar(zona, lista.length
      // Botones bajo el nombre: el lateral es estrecho y en otra columna se salían del panel.
      ? tabla(['Local'], lista.map((l) => el('tr', {},
        el('td', {}, el('strong', {}, l.nombre), [l.direccion, l.poblacion].some(Boolean) && [el('br'), el('small', {}, [l.direccion, l.poblacion].filter(Boolean).join(', '))],
          el('div', { className: 'barra-acciones' }, boton('Editar', { 'data-tamano': 'pequeno', onclick: () => abrir(l) }),
            boton('Eliminar', { 'data-variante': 'peligro', 'data-tamano': 'pequeno', onclick: async () => {
              if (!(await confirmar({ titulo: `¿Eliminar el local «${l.nombre}»?`, texto: 'Los documentos ya hechos no cambian.', aceptar: 'Eliminar', variante: 'peligro-principal' }))) return;
              if (await intentar(mensajes, () => window.api.locales.borrar(l.id))) await pintar();
            } }, 'papelera'))))), { libre: true })
      : el('div', { className: 'vacio', 'data-tamano': 'pequeno' }, el('p', {}, 'Si tiene varios establecimientos, añádelos para elegirlos como dirección de entrega.')));
  };
  dlg.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = { id: editando?.id, cliente_id: clienteId, ...Object.fromEntries(CAMPOS_LOCAL.map((k) => [k, dlg.form.elements[k].value])) };
    if (await intentar(errores, () => window.api.locales.guardar(datos))) { dlg.dialogo.close(); await pintar(); }
  });
  await pintar();
  return el('section', { 'aria-labelledby': 't-locales' }, el('h2', { id: 't-locales' }, 'Locales'), zona,
    el('p', {}, boton('Añadir local', { 'data-variante': 'sutil', onclick: () => abrir(null) }, 'mas')), mensajes, dlg.dialogo);
}

// «Sus precios» en la ficha: la lista de precios propia del cliente, que se importa desde una hoja de cálculo.
async function preciosDe(id) {
  const zona = el('div');
  const mensajes = el('div');
  const pintar = async () => {
    const lista = await window.api.clientes.precios(id);
    rellenar(zona, lista.length
      ? [el('p', {}, `${lista.length} ${lista.length === 1 ? 'producto' : 'productos'} con precio propio. En el resto se usa el general.`),
        el('details', {}, el('summary', {}, 'Ver precios'), el('div', {}, tabla(['Producto', ['Precio', num]], lista.map((p) => () => el('tr', {},
          el('td', { 'data-texto-largo': '' }, p.descripcion), el('td', num, `${aEuros(p.precio)} €`))))))]
      : el('div', { className: 'vacio', 'data-tamano': 'pequeno' }, el('p', {}, 'Si le cobras precios distintos, importa su lista: se pondrán solos al elegir cada producto.')),
    el('div', { className: 'barra-acciones' }, boton('Importar lista de precios', { href: `#/clientes/${id}/precios`, 'data-variante': 'sutil' }, 'subir'),
      lista.length > 0 && boton('Quitar', { 'data-variante': 'peligro', 'data-tamano': 'pequeno', onclick: async () => {
        if (!(await confirmar({ titulo: '¿Quitar los precios de este cliente?', texto: 'Se usarán los precios generales y los productos que son solo de este cliente dejarán de salir en sus documentos. Los documentos ya hechos no cambian.', aceptar: 'Quitar', variante: 'peligro-principal' }))) return;
        if (await intentar(mensajes, () => window.api.clientes.quitarPrecios(id))) await pintar();
      } }, 'papelera')));
  };
  await pintar();
  return el('section', { 'aria-labelledby': 't-precios' }, el('h2', { id: 't-precios' }, 'Sus precios'), zona, mensajes);
}

const crud = vistaCrud({
  ruta: 'clientes', api: 'clientes', nombreEntidad: 'cliente', plural: 'clientes', titulo: 'Clientes', icono: 'clientes',
  columnas: [['Nombre', (c) => c.nombre], ['NIF', (c) => c.nif], ['Población', (c) => c.poblacion], ['Email', (c) => c.email]],
  vacio: { pais: 'ES', tipo_id: 'NIF', recargo_equivalencia: 0, irpf_pct: null },
  ficha: {
    grupos: ['Datos fiscales', 'Dirección', 'Contacto', 'Condiciones especiales'],
    desplegables: ['Condiciones especiales'],
    titulo: (c) => c.nombre,
    acciones: (id) => boton('Nueva factura', { href: `#/facturas/nuevo?cliente=${id}`, 'data-variante': 'principal' }, 'mas'),
    lateral: async (id) => { const aside = await documentosDe(id); aside.append(await preciosDe(id), await localesDe(id)); return aside; },
    errores: [[/NIF|identificaci/i, 'nif']],
  },
  campos: [
    { nombre: 'nombre', etiqueta: 'Nombre o razón social', requerido: true, grupo: 'Datos fiscales', ancho: 'completo' },
    { nombre: 'tipo_id', etiqueta: 'Tipo de identificación', tipo: 'segmentos', opciones: [['NIF', 'NIF (España)'], ['NIF-IVA', 'NIF-IVA (UE)'], ['PASAPORTE', 'Pasaporte'], ['OTRO', 'Otro']], grupo: 'Datos fiscales', ancho: 'completo' },
    { nombre: 'nif', etiqueta: 'Identificación fiscal', grupo: 'Datos fiscales' },
    { nombre: 'direccion', etiqueta: 'Calle y número', grupo: 'Dirección', ancho: 'completo' },
    { nombre: 'cp', etiqueta: 'Código postal', grupo: 'Dirección' },
    { nombre: 'poblacion', etiqueta: 'Población', grupo: 'Dirección' },
    { nombre: 'provincia', etiqueta: 'Provincia', grupo: 'Dirección' },
    { nombre: 'pais', etiqueta: 'País (2 letras)', requerido: true, grupo: 'Dirección' },
    { nombre: 'email', etiqueta: 'Email', grupo: 'Contacto' },
    { nombre: 'telefono', etiqueta: 'Teléfono', grupo: 'Contacto' },
    { nombre: 'recargo_equivalencia', etiqueta: 'Recargo de equivalencia', tipo: 'checkbox', grupo: 'Condiciones especiales', ancho: 'completo' },
    { nombre: 'irpf_pct', etiqueta: 'Retención IRPF', tipo: 'select', opciones: IRPF, grupo: 'Condiciones especiales' },
    { nombre: 'dias_vencimiento', etiqueta: 'Días para pagar', ayuda: 'Vacío: los de Configuración', tipo: 'number', min: 0, max: 365, grupo: 'Condiciones especiales' },
    { nombre: 'notas', etiqueta: 'Notas internas', tipo: 'textarea', grupo: 'Condiciones especiales', ancho: 'completo' },
  ],
});

export default {
  async render(contenedor, partes, query) {
    if (partes[0] === 'importar') return importar(contenedor);
    if (partes[1] === 'precios') {
      const cliente = await window.api.clientes.obtener(Number(partes[0]));
      if (cliente) return importarLista(contenedor, cliente);
    }
    // El botón de importar va en la cabecera del listado, junto a «Nuevo cliente».
    await crud.render(contenedor, partes, query);
    if (partes[0] === undefined) accionesCabecera(contenedor).prepend(boton('Importar desde Excel', { href: '#/clientes/importar' }, 'subir'));
  },
};
