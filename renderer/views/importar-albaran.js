import { el, icono, campo, campoArea, aviso, boton, estado, intentar, rellenar, rutaListado, tabla, num } from '../ui.js';
import { aTextoEditable, aCentimos, aNumero, aFecha, hoy } from '../format.js';
import { buscadorClientes, dialogoAltaRapida } from './editor.js';

const CONFIANZA_MINIMA = 0.75;
const normalizarNif = (t) => String(t ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

// Importar albarán escaneado: lee la foto (OCR sin conexión, en el proceso principal), el usuario revisa y se crea un BORRADOR de albarán.
export async function importarAlbaran(contenedor) {
  const mensajes = el('div');
  const zona = el('div');
  contenedor.querySelector('.cabecera-pagina > div').replaceChildren(
    el('p', { className: 'migas' }, el('a', { href: rutaListado('albaranes') }, icono('atras'), 'Albaranes')),
    el('h1', {}, 'Importar albarán escaneado'));
  contenedor.append(mensajes, zona);
  const { defectos, ajustes } = await window.api.config.obtener();
  if (!ajustes.plantilla_albaran.columnas.flat().some((f) => f.productos.length)) {
    rellenar(zona, el('p', {}, 'Para leer albaranes escaneados hace falta la rejilla de productos del formulario.'), el('p', {}, boton('Rellenar la rejilla', { href: '#/configuracion?seccion=albaran' })));
    return;
  }
  const base = await window.api.documentos.nuevo('albaran');

  const leer = boton('Elegir foto del albarán', { 'data-variante': 'principal', onclick: async () => {
    leer.disabled = true;
    rellenar(zona, aviso('info', 'Leyendo el albarán… puede tardar medio minuto.'));
    let lectura;
    const ok = await intentar(mensajes, async () => { lectura = await window.api.documentos.leerAlbaranFoto(); });
    if (ok && lectura) await revisar(lectura);
    else { leer.disabled = false; inicio(); }
  } }, 'subir');
  const inicio = () => rellenar(zona, el('p', {}, 'Haz una foto del albarán escrito a mano: entero, derecho y con buena luz. Solo funciona con el formulario impreso con tu rejilla de productos. Antes de crear el borrador podrás revisar lo leído.'), el('p', {}, leer));
  inicio();

  async function revisar(l) {
    mensajes.replaceChildren();
    let cliente = null;
    const nif = normalizarNif(l.nif?.valor);
    if (nif) cliente = (await window.api.clientes.listar({ texto: l.nif.valor })).find((c) => normalizarNif(c.nif) === nif) ?? null;
    const zonaCliente = el('div');
    const productos = await window.api.productos.listar({});
    const sugerencias = el('datalist', { id: 'productos-albaran' });
    // Los generales y, de los creados desde una lista, solo los de la lista del cliente elegido.
    const pintarSugerencias = async () => {
      const elegido = cliente;
      const suyos = new Set((elegido ? await window.api.clientes.precios(elegido.id) : []).map((x) => x.producto_id));
      if (elegido !== cliente) return; // cambió de cliente mientras se cargaba
      rellenar(sugerencias, productos.filter((p) => p.cliente_id == null || suyos.has(p.id)).map((p) => el('option', { value: p.descripcion })));
    };
    const alta = dialogoAltaRapida((nuevo) => { cliente = nuevo; pintarCliente(); });
    const pintarCliente = () => { pintarSugerencias(); rellenar(zonaCliente,
      cliente
        ? el('div', { className: 'cliente-elegido' }, el('div', {}, el('p', {}, cliente.nombre), cliente.nif && el('p', {}, `NIF ${cliente.nif}`)),
          boton('Cambiar cliente', { 'data-tamano': 'pequeno', onclick: () => { cliente = null; pintarCliente(); zonaCliente.querySelector('input').focus(); } }))
        : buscadorClientes({ alElegir: (c) => { cliente = c; pintarCliente(); }, alCrear: (t) => alta.abrir(t) }),
      (l.cliente || l.nif) && el('p', { className: 'ayuda' }, [l.cliente && `Cliente leído: «${l.cliente.texto}»`, l.nif && `NIF leído: ${l.nif.valor ?? l.nif.texto}`].filter(Boolean).join(' · '))); };
    pintarCliente();

    // Cada fila: un renglón del papel, con los recortes de lo escrito y sus campos editables. Se marcan los dudosos.
    const filas = [...l.lineas, ...l.otros].map((x) => {
      const dudosa = x.confianza < CONFIANZA_MINIMA;
      const marca = (valor) => (dudosa || valor == null ? { 'data-atencion': '' } : {});
      const manuscrito = 'descripcion' in x.recorte; // «otros»: descripción escrita a mano
      const nombre = x.descripcion || 'producto sin nombre';
      const recorte = (r, cual) => r && el('img', { className: 'recorte', src: r.imagen, alt: `Recorte: ${cual} de ${nombre}` });
      const incluir = el('input', { type: 'checkbox', checked: x.cantidad != null, 'aria-label': `Incluir ${nombre}` });
      const tr = el('tr', {},
        el('td', {}, incluir, (dudosa || x.cantidad == null || x.pvp == null) && [' ', estado('pendiente', 'Revisar')]),
        el('td', {}, recorte(x.recorte.cantidad, 'cantidad'), recorte(x.recorte.pvp, 'PVP'), manuscrito && recorte(x.recorte.descripcion, 'producto')),
        el('td', {}, el('input', { name: 'cantidad', value: x.cantidad == null ? '' : String(x.cantidad).replace('.', ','), inputMode: 'decimal', 'data-num': '', 'aria-label': `Cantidad de ${nombre}`, ...marca(x.cantidad) })),
        el('td', {}, el('input', { name: 'descripcion', value: x.descripcion ?? '', autocomplete: 'off', 'aria-label': `Producto (${nombre})`, ...marca(x.descripcion || null) })),
        el('td', {}, el('input', { name: 'pvp', value: x.pvp == null ? '' : aTextoEditable(Math.round(x.pvp * 100)), inputMode: 'decimal', 'data-num': '', 'aria-label': `PVP unidad de ${nombre}`, ...marca(x.pvp) })));
      tr.querySelector('[name=descripcion]').setAttribute('list', 'productos-albaran'); // `list` es de solo lectura como propiedad
      return { tr, incluir };
    });

    const form = el('form', { 'aria-label': 'Revisar albarán escaneado' },
      el('fieldset', {}, el('legend', {}, 'Cliente'), zonaCliente),
      el('fieldset', {}, el('legend', {}, 'Fecha y entrega'),
        campo('Fecha de emisión', 'fecha_emision', { type: 'date', required: true, value: l.fecha?.valor ?? hoy() }, l.fecha ? `Leída en el papel: «${l.fecha.texto}»${l.fecha.valor ? ` (${aFecha(l.fecha.valor)})` : ''}` : 'No se leyó la fecha: se pone la de hoy.'),
        campoArea('Dirección de entrega', 'direccion_entrega', { rows: 2, value: l.direccion_entrega?.texto ?? '' })),
      el('section', { 'aria-labelledby': 't-lineas' }, el('h2', { id: 't-lineas' }, 'Conceptos leídos'),
        l.avisos.map((a) => aviso('atencion', a)),
        aviso('info', 'Compara cada recorte con lo que se ha leído. Las casillas y campos marcados son dudosos. El PVP es el precio de una unidad.'),
        filas.length
          ? tabla([['Incluir', {}], 'Lo escrito', ['Cantidad', num], 'Producto', ['PVP (€)', num]], filas.map((f) => f.tr), { libre: true, clase: 'doc-lines' })
          : aviso('atencion', 'No se ha leído ningún concepto escrito.')),
      el('div', { className: 'barra-acciones' }, el('button', { type: 'submit', 'data-variante': 'principal' }, 'Crear borrador de albarán'), boton('Cancelar', { href: '#/albaranes', 'data-variante': 'sutil' })));

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      ev.submitter.disabled = true; // un doble clic no crea dos borradores
      let creado;
      if (await intentar(mensajes, async () => {
        if (!cliente) throw new Error('Elige un cliente.');
        const lineas = filas.filter((f) => f.incluir.checked).map(({ tr }, i) => {
          const v = (n) => tr.querySelector(`[name=${n}]`).value;
          const linea = { descripcion: v('descripcion').trim(), cantidad: aNumero(v('cantidad')), precio_unitario: aCentimos(v('pvp')), tipo_iva: defectos.iva };
          if (!linea.descripcion) throw new Error(`Concepto ${i + 1}: falta el producto.`);
          if (!(linea.cantidad > 0)) throw new Error(`Concepto ${i + 1} (${linea.descripcion}): la cantidad no es un número válido.`);
          if (Number.isNaN(linea.precio_unitario) || linea.precio_unitario < 0) throw new Error(`Concepto ${i + 1} (${linea.descripcion}): el PVP no es un importe válido.`);
          return linea;
        });
        if (!lineas.length) throw new Error('Marca al menos un concepto para incluir.');
        creado = await window.api.documentos.guardar({ ...base, cliente_id: cliente.id, irpf_pct: cliente.irpf_pct ?? defectos.irpf, fecha_emision: form.elements.fecha_emision.value, direccion_entrega: form.elements.direccion_entrega.value, lineas });
      })) location.hash = `#/albaranes/${creado.id}`;
      else ev.submitter.disabled = false;
    });
    rellenar(zona, form, sugerencias, alta.dialogo);
  }
}
