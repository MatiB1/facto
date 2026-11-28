import { el, campo, campoSelect, campoSegmentos, campoOpciones, ancho, aviso, icono, rellenar } from '../ui.js';

const IRPF = [0, 1, 7, 15, 19].map((n) => [n, `${n} %`]);
const IRPF_DESCRIPCION = ['Sin retención', 'Algunas actividades en módulos', 'Profesionales que empiezan (3 primeros años)', 'Profesionales, caso general', 'Alquileres y otros'];
const IVA = [21, 10, 4].map((n) => [n, `${n} %`]);
const TITULOS = ['Tus datos fiscales', 'Tu dirección', 'Cobro y logo', 'Valores por defecto'];
const INTRO = [
  'Estos datos aparecerán en todas tus facturas. Podrás cambiarlos después en Configuración.',
  'La dirección que aparecerá en tus facturas.',
  'El IBAN aparecerá en las facturas para que te paguen por transferencia. El logo es opcional.',
  'Se usarán en cada factura nueva. Puedes cambiarlos en cada documento.',
];
// Qué paso contiene el campo al que se refiere un error del backend.
const PASO_DE = [[/nif|nombre|email|tel[eé]fono/i, 0], [/calle|postal|poblaci|provincia/i, 1], [/iban|logo/i, 2]];

// Formulario compartido por el asistente de primer arranque y Configuración.
// Con { pasos: true } se reparte en 4 pasos (solo se ve uno): `alPaso(n)` avisa del paso visible (0-3).
export function formularioEmisor({ emisor, defectos }, alGuardar, { pasos = false, alPaso } = {}) {
  const e = emisor ?? {};
  let logo = e.logo ?? '';
  let paso = 0;
  const mensajes = el('div');
  const zonaLogo = el('div', { className: 'subida' });
  const archivo = el('input', {
    type: 'file', accept: 'image/png,image/jpeg', id: 'logo-emisor', 'aria-describedby': 'logo-emisor-ayuda',
    onchange: () => {
      const f = archivo.files[0];
      if (!f) return;
      const lector = new FileReader();
      lector.onload = () => { logo = lector.result; pintarLogo(); };
      lector.readAsDataURL(f);
    },
  });
  const pintarLogo = () => rellenar(zonaLogo,
    logo ? el('img', { alt: 'Logo', src: logo }) : el('div', { className: 'hueco-imagen' }, 'Sin logo'),
    el('div', {}, el('label', { htmlFor: 'logo-emisor' }, pasos ? 'Elige una imagen' : 'Logo'), el('p', { className: 'ayuda', id: 'logo-emisor-ayuda' }, 'PNG o JPG, máx. 500 KB. Es opcional.'), archivo));
  pintarLogo();

  const rejilla = (...campos) => el('div', { className: 'rejilla-campos' }, campos);
  const requerido = (etiqueta, nombre, props = {}) => campo(etiqueta, nombre, { required: true, value: e[nombre] ?? '', ...props });
  const grupo = (titulo, ...hijos) => el('fieldset', {}, el('legend', pasos ? { className: 'visualmente-oculto' } : {}, titulo), hijos.flat());
  const irpf = pasos
    ? campoOpciones('Retención IRPF por defecto', 'irpf', IRPF.map(([v, t], i) => [v, t, IRPF_DESCRIPCION[i]]), defectos.irpf)
    : campoSelect('Retención IRPF', 'irpf', IRPF, defectos.irpf);
  const iva = pasos ? campoSegmentos('IVA por defecto', 'iva', IVA, defectos.iva) : campoSelect('IVA', 'iva', IVA, defectos.iva);
  const dias = ancho(campo(pasos ? 'Días para que te paguen' : 'Días para pagar', 'dias_vencimiento', { type: 'number', min: 0, max: 365, required: true, value: defectos.dias_vencimiento },
    pasos ? 'Fecha de vencimiento = fecha de la factura + estos días' : undefined), 'corto');

  const secciones = [
    grupo('Datos fiscales', rejilla(ancho(requerido('Nombre o razón social', 'nombre'), 'completo'), requerido('NIF', 'nif'),
      requerido('Email', 'email', { type: 'email' }), campo(['Teléfono ', el('small', {}, '(opcional)')], 'telefono', { type: 'tel', value: e.telefono ?? '' }))),
    grupo('Dirección', rejilla(ancho(requerido('Calle y número', 'calle'), 'completo'), requerido('Código postal', 'cp', { pattern: '\\d{5}', inputMode: 'numeric' }),
      requerido('Población', 'poblacion'), requerido('Provincia', 'provincia'))),
    grupo('Cobro y logo', campo('IBAN', 'iban', { value: e.iban ?? '' }), zonaLogo),
    grupo('Valores por defecto', pasos ? [iva, irpf, dias] : rejilla(iva, irpf, dias)),
  ];

  const lista = el('ol', { className: 'pasos' }, TITULOS.map((t) => el('li', {}, t)));
  const atras = el('button', { type: 'button', onclick: () => irA(paso - 1) }, icono('atras'), 'Atrás');
  const siguiente = el('button', { type: 'submit', 'data-variante': 'principal', 'data-tamano': 'grande' });
  const intro = el('p', {});
  const errores = el('div');
  const irA = (n) => {
    paso = n;
    secciones.forEach((s, i) => { s.hidden = i !== n; });
    lista.querySelectorAll('li').forEach((li, i) => {
      li.toggleAttribute('data-hecho', i < n);
      if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    atras.hidden = n === 0;
    siguiente.textContent = n === secciones.length - 1 ? 'Finalizar' : 'Siguiente';
    intro.textContent = INTRO[n];
    errores.replaceChildren();
    mensajes.replaceChildren();
    alPaso?.(n);
  };

  // Valida solo los campos del paso visible; marca cada uno y lista los fallos arriba.
  const validarPaso = () => {
    errores.replaceChildren();
    for (const p of secciones[paso].querySelectorAll('.error-campo')) p.remove();
    const malos = [...secciones[paso].querySelectorAll('input, select')].filter((c) => !c.checkValidity());
    for (const c of secciones[paso].querySelectorAll('[aria-invalid]')) c.removeAttribute('aria-invalid');
    if (!malos.length) return true;
    for (const c of malos) {
      c.setAttribute('aria-invalid', 'true');
      c.setAttribute('aria-describedby', `${c.id}-error`);
      c.closest('.campo').append(el('p', { className: 'error-campo', id: `${c.id}-error` }, icono('alerta'), c.validationMessage));
    }
    errores.append(el('div', { className: 'error', role: 'alert' },
      el('h2', {}, icono('alerta'), `Revisa ${malos.length === 1 ? '1 dato' : `${malos.length} datos`} antes de continuar`),
      el('ul', {}, malos.map((c) => el('li', {}, el('a', { href: `#${c.id}`, onclick: (ev) => { ev.preventDefault(); c.focus(); } },
        `${c.closest('.campo').querySelector('label').textContent.replace(/\s*\(opcional\)/, '')}: ${c.validationMessage}`))))));
    malos[0].focus();
    return false;
  };

  const form = el('form', { className: 'emisor-form', noValidate: pasos },
    pasos && [lista, errores, intro], secciones,
    pasos
      ? el('div', { className: 'barra-acciones', 'data-alineacion': 'separada' }, atras, el('span'), siguiente)
      : el('div', { className: 'barra-acciones' }, el('button', { type: 'submit', 'data-variante': 'principal' }, 'Guardar cambios')),
    mensajes);
  if (pasos) irA(0);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (pasos) {
      if (!validarPaso()) return;
      if (paso < secciones.length - 1) { irA(paso + 1); return; }
    }
    const { irpf: irpfValor, iva: ivaValor, dias_vencimiento, ...resto } = Object.fromEntries(new FormData(form));
    mensajes.replaceChildren();
    try {
      await window.api.config.guardar({ emisor: { ...resto, logo }, defectos: { irpf: irpfValor, iva: ivaValor, dias_vencimiento } });
    } catch (err) {
      if (pasos) {
        const destino = PASO_DE.find(([re]) => re.test(err.message))?.[1];
        if (destino !== undefined && destino !== paso) irA(destino);
      }
      mensajes.append(aviso('error', err.message));
      return;
    }
    alGuardar();
  });
  return form;
}
