import { el, campo, campoArea, campoSelect, campoSegmentos, casilla, ancho, boton, confirmar, icono, intentar, notificar } from '../ui.js';
import { formularioEmisor } from './emisor.js';
import { seccionDiseno } from './diseno.js';

const TIPOS = [['factura', 'Facturas'], ['rectificativa', 'Rectificativas'], ['presupuesto', 'Presupuestos'], ['proforma', 'Proformas'], ['albaran', 'Albaranes']];
const guardar = (texto = 'Guardar cambios') => el('div', { className: 'barra-acciones' }, el('button', { type: 'submit', 'data-variante': 'principal' }, texto));
const seccion = (id, titulo, ...hijos) => el('section', { id, 'aria-labelledby': `t-${id}` }, el('h2', { id: `t-${id}` }, titulo), hijos);

// Mismos marcadores que src/series.js; el resultado es solo un ejemplo (la validación del formato es del backend).
const ejemploNumero = (formato, prefijo, ultimo) => {
  const año = String(new Date().getFullYear());
  return formato.replace(/\{(PREFIJO|AAAA|AA|N:(\d))\}/g, (_, m, k) => (m === 'PREFIJO' ? prefijo : m === 'AAAA' ? año : m === 'AA' ? año.slice(2) : String(ultimo + 1).padStart(Number(k), '0')));
};

function formularioSerie(s) {
  const mensajes = el('div');
  const ejemplo = el('strong', {});
  const f = el('form', { 'aria-label': `Serie ${s.prefijo}` },
    el('fieldset', {}, el('legend', {}, `${s.prefijo} · ${TIPOS.find(([v]) => v === s.tipo)[1]} · ${s.nombre}`),
      el('div', { className: 'rejilla-campos' },
        ancho(campo('Formato', 'formato', { required: true, maxLength: 40, value: s.formato },
          'Marcadores: {PREFIJO}, {AAAA} (año de 4 cifras), {AA} (año de 2 cifras) y {N:4} (contador, con las cifras que quieras). Hace falta el año y un solo contador.'), 'doble'),
        campo('Último número usado', 'ultimo', { type: 'number', min: 0, step: 1, required: true, value: s.ultimo }, 'De este año. El siguiente será el que sigue.')),
      el('p', {}, 'El siguiente número será ', ejemplo),
      guardar('Guardar serie'), mensajes));
  const pintar = () => { ejemplo.textContent = ejemploNumero(f.elements.formato.value, s.prefijo, Number(f.elements.ultimo.value) || 0); };
  f.addEventListener('input', pintar);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (await intentar(mensajes, () => window.api.series.actualizar(s.id, { formato: f.elements.formato.value, ultimo: Number(f.elements.ultimo.value) }))) notificar('Serie guardada.');
  });
  pintar();
  return f;
}

async function seccionSeries() {
  const zona = el('div');
  const mensajes = el('div');
  const recargar = async () => {
    const lista = await window.api.series.listar();
    zona.replaceChildren(...lista.map(formularioSerie));
  };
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
  return seccion('series', 'Series de numeración', zona, el('details', {}, el('summary', {}, 'Crear una serie nueva'), el('div', {}, form)));
}

async function seccionCorreo({ ajustes }) {
  const smtp = await window.api.mail.obtenerSmtp();
  const mensajes = el('div');
  const form = el('form', { 'aria-label': 'Servidor de correo' },
    el('div', { className: 'nota', 'data-tipo': 'info' }, icono('info'), el('div', {}, el('p', {}, el('strong', {}, '¿Usas Gmail u Outlook?')),
      el('p', {}, 'Necesitas una «contraseña de aplicación», no la contraseña normal. Se crea en la configuración de seguridad de tu cuenta.'))),
    el('fieldset', {}, el('legend', {}, 'Servidor de correo (SMTP)'),
      el('div', { className: 'rejilla-campos' },
        ancho(campo('Servidor SMTP', 'host', { required: true, value: smtp.host }), 'doble'),
        campo('Puerto', 'port', { type: 'number', min: 1, max: 65535, required: true, value: smtp.port })),
      campoSegmentos('Seguridad', 'seguridad', [['starttls', 'STARTTLS (587)'], ['ssl', 'SSL/TLS (465)']], smtp.seguridad),
      el('div', { className: 'rejilla-campos' },
        campo('Usuario', 'usuario', { value: smtp.usuario, autocomplete: 'off' }),
        campo('Contraseña', 'password', { type: 'password', autocomplete: 'new-password', placeholder: smtp.tiene_password ? '(sin cambios)' : '' }),
        ancho(campo('Email del remitente', 'remitente', { type: 'email', required: true, value: smtp.remitente }), 'completo'))),
    guardar('Guardar correo'));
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
        el('ul', { className: 'variables' }, ['numero', 'cliente', 'total', 'vencimiento', 'emisor'].map((v) => el('li', {}, el('code', {}, `{${v}}`)))))),
    guardar('Guardar plantilla'));
  plantilla.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (await intentar(mensajes, () => window.api.config.guardarAjustes(Object.fromEntries(new FormData(plantilla))))) notificar('Plantilla guardada.');
  });
  return seccion('email', 'Email', form,
    el('div', { className: 'barra-acciones' }, prueba, boton('Enviar email de prueba', { onclick: async () => {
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
    el('p', {}, 'Las facturas recurrentes se generan al abrir la app y cada hora mientras está abierta; con esta opción no se te pasa ninguna.'), mensajes);
}

function seccionCopias() {
  const mensajes = el('div');
  return seccion('copias', 'Copias de seguridad',
    el('p', {}, 'Facto guarda una copia automática al cerrar (una al día, las 10 últimas) en la carpeta de datos de la aplicación.'),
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
    const secciones = [seccion('emisor', 'Emisor', emisor), diseno, await seccionSeries(), await seccionCorreo(config), seccionSistema(config), seccionCopias()];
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
    } }, s.querySelector('h2').textContent.replace('Series de numeración', 'Series').replace('Diseño de los documentos', 'Diseño')));
    contenedor.append(el('nav', { className: 'pestanas', 'aria-label': 'Secciones' }, enlaces), ...secciones);
    mostrar(Math.max(0, secciones.findIndex((s) => s.id === params?.get('seccion'))));
  },
};
