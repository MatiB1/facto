import { el, aviso, campo, campoArea, campoSelect, campoSegmentos, casilla, ancho, boton, confirmar, intentar, notificar, num, tabla } from '../ui.js';
import { formularioEmisor } from './emisor.js';
import { seccionDiseno, seccionAlbaran } from './diseno.js';

const TIPOS = [['factura', 'Facturas'], ['rectificativa', 'Rectificativas'], ['presupuesto', 'Presupuestos'], ['proforma', 'Proformas'], ['albaran', 'Albaranes']];
const guardar = (texto = 'Guardar cambios') => el('div', { className: 'barra-acciones' }, el('button', { type: 'submit', 'data-variante': 'principal' }, texto));
const seccion = (id, titulo, ...hijos) => el('section', { id, 'aria-labelledby': `t-${id}` }, el('h2', { id: `t-${id}`, className: 'visualmente-oculto' }, titulo), hijos); // el título ya está en la pestaña

// Mismos marcadores que src/series.js; el resultado es solo un ejemplo (la validación del formato es del backend).
const ejemploNumero = (formato, prefijo, ultimo) => {
  const año = String(new Date().getFullYear());
  return formato.replace(/\{(PREFIJO|AAAA|AA|N:(\d))\}/g, (_, m, k) => (m === 'PREFIJO' ? prefijo : m === 'AAAA' ? año : m === 'AA' ? año.slice(2) : String(ultimo + 1).padStart(Number(k), '0')));
};

// Todas las series en una tabla con un solo «Guardar», que envía únicamente las filas cambiadas.
function tablaSeries(lista, mensajes, recargar) {
  const filas = lista.map((s) => {
    const entrada = (etiqueta, props) => el('input', { 'aria-label': `${etiqueta} de la serie ${s.prefijo}`, required: true, ...props });
    const formato = entrada('Formato', { maxLength: 40, value: s.formato, 'aria-describedby': 'ayuda-formato' });
    const ultimo = entrada('Último número', { type: 'number', min: 0, step: 1, value: s.ultimo, 'data-num': '' });
    const siguiente = el('td', {}, s.siguiente);
    const tipo = TIPOS.find(([v]) => v === s.tipo)[1];
    const tr = el('tr', {}, el('td', {}, el('strong', {}, s.prefijo), ` ${s.nombre}`, s.nombre !== tipo && [el('br'), el('small', {}, tipo)]),
      el('td', {}, formato), el('td', num, ultimo), siguiente);
    tr.addEventListener('input', () => { siguiente.textContent = ejemploNumero(formato.value, s.prefijo, Number(ultimo.value) || 0); });
    return { s, tr, formato, ultimo };
  });
  const form = el('form', { 'aria-label': 'Series de numeración', className: 'tabla-series' },
    el('p', { className: 'ayuda', id: 'ayuda-formato' }, 'Formato: {PREFIJO}, {AAAA} o {AA} para el año y {N:4} para el contador (4 cifras). El último número es el de este año.'),
    tabla(['Serie', 'Formato', ['Último', num], 'Siguiente'], filas.map((f) => f.tr), { libre: true }), guardar());
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fallos = [];
    const cambiadas = filas.filter((f) => f.formato.value !== f.s.formato || Number(f.ultimo.value) !== f.s.ultimo);
    for (const { s, formato, ultimo } of cambiadas) {
      try {
        Object.assign(s, await window.api.series.actualizar(s.id, { formato: formato.value, ultimo: Number(ultimo.value) }));
      } catch (e) { fallos.push(`${s.prefijo}: ${e.message}`); }
    }
    mensajes.replaceChildren(...fallos.map((f) => aviso('error', f)));
    if (fallos.length) return;
    notificar('Series guardadas.');
    await recargar();
  });
  return form;
}

async function seccionSeries() {
  const zona = el('div');
  const mensajesTabla = el('div');
  const mensajes = el('div');
  const recargar = async () => zona.replaceChildren(tablaSeries(await window.api.series.listar(), mensajesTabla, recargar));
  const form = el('form', { 'aria-label': 'Nueva serie' },
    el('div', { className: 'rejilla-campos' },
      campoSelect('Tipo de documento', 'tipo', TIPOS, 'factura'),
      campo('Prefijo', 'prefijo', { required: true, maxLength: 4, pattern: '[A-Za-z]{1,4}', placeholder: 'Ej.: FA' }),
      campo('Nombre', 'nombre', { required: true })),
    guardar('Crear serie'), mensajes);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (await intentar(mensajes, () => window.api.series.crear(Object.fromEntries(new FormData(form))))) {
      form.reset();
      notificar('Serie creada.');
      await recargar();
    }
  });
  await recargar();
  return seccion('series', 'Series', zona, mensajesTabla, el('details', {}, el('summary', {}, 'Nueva serie'), el('div', {}, form)));
}

// Servidores conocidos: [valor, texto, host]. Los dos van por el 587 con STARTTLS.
const PROVEEDORES = [['gmail', 'Gmail', 'smtp.gmail.com'], ['outlook', 'Outlook', 'smtp-mail.outlook.com'], ['otro', 'Otro']];
const PUERTOS = { starttls: '587', ssl: '465' };

async function seccionCorreo({ ajustes }) {
  const smtp = await window.api.mail.obtenerSmtp();
  const mensajes = el('div');
  // Un servidor conocido con sus valores estándar no enseña los datos técnicos.
  const inicial = !smtp.host ? '' : PROVEEDORES.find(([, , h]) => h === smtp.host && smtp.port === 587 && smtp.seguridad === 'starttls')?.[0] ?? 'otro';
  const proveedor = campoSegmentos('¿Con qué correo envías?', 'proveedor', PROVEEDORES, inicial);
  proveedor.querySelectorAll('input').forEach((i) => { i.required = true; });
  const servidor = el('div', {}, el('div', { className: 'rejilla-campos' },
    ancho(campo('Servidor SMTP', 'host', { required: true, value: smtp.host }), 'doble'),
    campo('Puerto', 'port', { type: 'number', min: 1, max: 65535, required: true, value: smtp.port })),
  campoSegmentos('Seguridad', 'seguridad', [['starttls', 'STARTTLS (587)'], ['ssl', 'SSL/TLS (465)']], smtp.seguridad));
  const ayudaPassword = el('span');
  const form = el('form', { 'aria-label': 'Servidor de correo' },
    el('fieldset', {}, el('legend', {}, 'Cuenta de correo'),
      proveedor, servidor,
      el('div', { className: 'rejilla-campos' },
        ancho(campo('Tu email', 'remitente', { type: 'email', required: true, value: smtp.remitente }), 'completo'),
        campo('Usuario', 'usuario', { value: smtp.usuario, autocomplete: 'off' }, 'Suele ser el mismo email'),
        campo('Contraseña', 'password', { type: 'password', autocomplete: 'new-password', placeholder: smtp.tiene_password ? '(sin cambios)' : '' }, ayudaPassword))),
    guardar('Guardar correo'));
  const { host, port, seguridad, remitente, usuario } = form.elements;
  const pintarServidor = () => {
    const p = form.elements.proveedor.value;
    servidor.hidden = p !== 'otro';
    ayudaPassword.textContent = p === 'gmail' || p === 'outlook' ? 'Una «contraseña de aplicación», no la normal. Se crea en la seguridad de tu cuenta.' : '';
  };
  proveedor.addEventListener('change', () => {
    const [, , conocido] = PROVEEDORES.find(([v]) => v === form.elements.proveedor.value);
    if (conocido) { host.value = conocido; seguridad.value = 'starttls'; port.value = PUERTOS.starttls; }
    pintarServidor();
  });
  // El puerto acompaña a la seguridad mientras sea uno de los dos estándar.
  servidor.addEventListener('change', (ev) => { if (ev.target.name === 'seguridad' && Object.values(PUERTOS).includes(port.value)) port.value = PUERTOS[seguridad.value]; });
  remitente.addEventListener('change', () => { if (!usuario.value) usuario.value = remitente.value; });
  pintarServidor();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (await intentar(mensajes, () => window.api.mail.guardarSmtp(Object.fromEntries(new FormData(form))))) notificar('Correo guardado.');
  });
  const prueba = campo('Enviar prueba a', 'prueba', { type: 'email', value: smtp.remitente });
  const plantilla = el('form', { 'aria-label': 'Plantilla del email' },
    el('fieldset', {}, el('legend', {}, 'Plantilla del email'),
      campo('Asunto', 'email_asunto', { required: true, value: ajustes.email_asunto }),
      campoArea('Mensaje', 'email_cuerpo', { rows: 6, value: ajustes.email_cuerpo }),
      el('div', { className: 'campo' }, el('span', { className: 'etiqueta-campo' }, 'Datos que puedes usar'),
        el('ul', { className: 'variables' }, ['tipo', 'numero', 'cliente', 'total', 'vencimiento', 'emisor'].map((v) => el('li', {}, el('code', {}, `{${v}}`)))))),
    guardar('Guardar plantilla'));
  plantilla.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (await intentar(mensajes, () => window.api.config.guardarAjustes(Object.fromEntries(new FormData(plantilla))))) notificar('Plantilla guardada.');
  });
  return seccion('email', 'Email', form,
    el('div', { className: 'barra-acciones prueba-correo' }, prueba, boton('Enviar email de prueba', { onclick: async () => {
      if (await intentar(mensajes, () => window.api.mail.enviarPrueba(prueba.querySelector('input').value))) notificar('Email de prueba enviado.');
    } }, 'email')),
    mensajes, plantilla);
}

function seccionSistema({ ajustes }) {
  const mensajes = el('div');
  const check = casilla('Abrir Facto al iniciar Windows (minimizada)', 'abrir_al_iniciar', { checked: ajustes.abrir_al_iniciar });
  check.addEventListener('change', async (ev) => {
    if (await intentar(mensajes, () => window.api.config.guardarAjustes({ abrir_al_iniciar: ev.target.checked }))) notificar('Guardado.');
    else ev.target.checked = !ev.target.checked;
  });
  const tema = campoSegmentos('Aspecto', 'tema', [['light', 'Claro'], ['dark', 'Oscuro'], ['system', 'Como Windows']], ajustes.tema);
  tema.addEventListener('change', async (ev) => {
    if (await intentar(mensajes, () => window.api.config.guardarAjustes({ tema: ev.target.value }))) notificar('Aspecto guardado.');
  });
  return seccion('sistema', 'Sistema', tema, check,
    el('p', {}, 'Así las facturas recurrentes se generan a su hora aunque no abras la app.'), mensajes);
}

function seccionCopias() {
  const mensajes = el('div');
  return seccion('copias', 'Copias de seguridad',
    el('p', {}, 'Facto guarda solo una copia al día en este ordenador, siempre con lo último, y conserva las 10 más recientes. Exporta una de vez en cuando a otro disco.'),
    el('div', { className: 'barra-acciones' },
      boton('Exportar copia', { onclick: async () => {
        let ruta;
        if (await intentar(mensajes, async () => { ruta = await window.api.backup.exportar(); }) && ruta) notificar(`Copia guardada en ${ruta}`);
      } }, 'descargar'),
      boton('Restaurar copia', { 'data-variante': 'peligro', onclick: async () => {
        const ok = await confirmar({
          titulo: '¿Restaurar una copia de seguridad?', aceptar: 'Restaurar copia', variante: 'peligro-principal',
          cuerpo: [el('p', {}, el('strong', {}, 'Antes de seguir, ten en cuenta:')),
            el('ul', {}, el('li', {}, 'Se reemplazarán ', el('strong', {}, 'todos'), ' los datos que tienes ahora.'),
              el('li', {}, 'Antes, Facto hará una copia automática de tus datos actuales.'), el('li', {}, 'La aplicación se reiniciará al terminar.'))],
        });
        if (ok) await intentar(mensajes, () => window.api.backup.restaurar());
      } })),
    mensajes);
}

export default {
  async render(contenedor, _partes, params) {
    const config = await window.api.config.obtener();
    const diseno = seccionDiseno(config);
    const emisor = formularioEmisor(config, async () => {
      notificar('Cambios del emisor guardados.');
      diseno.alCambiarEmisor((await window.api.config.obtener()).emisor); // el logo puede haber cambiado
    });
    const secciones = [seccion('emisor', 'Emisor', emisor), diseno, seccion('albaran', 'Albarán', seccionAlbaran(config)), await seccionSeries(), await seccionCorreo(config), seccionSistema(config), seccionCopias()];
    // Pestañas: solo se ve la sección elegida. La URL lleva ?seccion=<id> (replaceState no dispara el enrutador):
    // así los botones del asistente abren una pestaña concreta y recargar mantiene la pestaña.
    const mostrar = (i) => {
      secciones.forEach((s, j) => { s.hidden = j !== i; });
      for (const a of enlaces) a.removeAttribute('aria-current');
      enlaces[i].setAttribute('aria-current', 'page');
      history.replaceState(null, '', `#/configuracion?seccion=${secciones[i].id}`);
    };
    const enlaces = secciones.map((s, i) => el('a', { href: `#/configuracion?seccion=${s.id}`, 'aria-controls': s.id, onclick: (ev) => {
      ev.preventDefault();
      mostrar(i);
    } }, s.querySelector('h2').textContent));
    contenedor.append(el('nav', { className: 'pestanas', 'aria-label': 'Secciones' }, enlaces), ...secciones);
    mostrar(Math.max(0, secciones.findIndex((s) => s.id === params?.get('seccion'))));
  },
};
