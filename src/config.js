const { nifValido, normalizarNif } = require('./nif');

const IRPF = [0, 1, 7, 15, 19];
const IVA = [21, 10, 4];
const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const DEFECTOS = { irpf: 0, iva: 21, dias_vencimiento: 30 };
const DISENO = { plantillas: ['clasica', 'moderna', 'minimalista', 'elegante', 'talonario'], fuentes: ['sans', 'serif', 'redondeada'], logos: ['pequeno', 'mediano', 'grande'] };
// Texto del recuadro «ATENCIÓN» del modelo (el título lo pone la plantilla).
const AVISO_DEFECTO = 'Es obligación del cliente revisar la mercancía antes de firmar el conforme. Si faltase algún artículo, hágalo reflejar en la parte de atrás del documento. De no ser así, lamentablemente no se podrá atender ninguna reclamación.';
const DISENO_DEFECTO = { plantilla: 'talonario', color: '#0b4fd6', fuente: 'sans', logo: 'mediano', pie: '', aviso: AVISO_DEFECTO };

// Rejilla del albarán (a dos columnas) transcrita del modelo en papel. Cada familia lleva la unidad de sus productos.
const UNIDADES_ALBARAN = ['Litros', 'Cantidad'];
const MAX_FILAS_ALBARAN = 45; // por columna, contando cabeceras de familia y productos, para que quepa en un A4
const PLANTILLA_ALBARAN_DEFECTO = {
  columnas: [
    [
      { titulo: 'Línea de Productos Químicos', unidad: 'Litros', productos: ['Jabón lavavajillas máquina', 'Abrillantador lavavajillas', 'Jabón manual para vajilla', 'Desengrasante plancha', 'Desengrasante universal', 'Fregasuelos bioalcohol', 'Gel de manos para baños', 'Desinfectante general', 'Limpiacristales líquido', 'Jabón + abrillantador máquina', 'Lejía'] },
      { titulo: 'Línea Celulosa/Papel Aluminio/Papel Film', unidad: 'Cantidad', productos: ['Pack mecha extra', 'Pack higiénico industrial', 'Papel térmico 80x80', 'Papel térmico tpv', 'Rollo papel aluminio 30', 'Rollo papel aluminio 40', 'Pack papel film de 30', 'Pack papel film de 45', 'Toallas de papel tissu'] },
      { titulo: 'Línea Envases Comida Para Llevar', unidad: 'Cantidad', productos: ['Bolsas papel Kraft con asa', 'Cajas Kraft comida', 'Envases bisagra PP 500 c.c.', 'Envases bisagra PP 750 c.c.', 'Envases bisagra PP 1000 c.c.', 'Envase pollo + tapas', 'Tapas vasos cartón 240 c.c.', 'Vasos cartón decor 240 c.c.'] },
    ],
    [
      { titulo: 'Línea Varios/Bolsas Basura y Guantes de Nitrilo', unidad: 'Cantidad', productos: ['Bolsa basura 52x58', 'Bolsa basura 85x105', 'Bolsa basura 115x150', 'Bolsas camiseta 42x53', 'Cepillos de barrer', 'Fregonas algodón o microfibra', 'Guantes nitrilo negros', 'Guantes nitrilo azules', 'Guantes satinados', 'Gorros cocina desechables', 'Nanas industrial 60 gr.', 'Caja de piedras limpieza plancha', 'Rollo bayeta estampada', 'Rollo trapo plancha', 'Pack salvauñas grande', 'Pack de bayetas microfibra'] },
      { titulo: 'Línea de Servilletas de Papel y Manteles Polipropileno', unidad: 'Cantidad', productos: ['Mantelin 30x40', 'Servilletas 20x20', 'Servilletas 30x30', 'Servilletas 40x40', 'Servilletas miniservi', 'Servilletas'] },
    ],
  ],
};

// Primer problema de la plantilla del albarán, o null si es válida.
function errorPlantillaAlbaran(v) {
  if (!Array.isArray(v?.columnas) || v.columnas.length !== 2) return 'La plantilla del albarán debe tener exactamente 2 columnas.';
  for (const [c, familias] of v.columnas.entries()) {
    if (!Array.isArray(familias) || !familias.length) return `La columna ${c + 1} necesita al menos una familia de productos.`;
    for (const [f, fam] of familias.entries()) {
      const donde = `Columna ${c + 1}, familia ${f + 1}`;
      if (!texto(fam?.titulo, 200)) return `${donde}: el título es obligatorio.`;
      if (!UNIDADES_ALBARAN.includes(fam.unidad)) return `${donde} («${fam.titulo}»): la unidad debe ser Litros o Cantidad.`;
      if (!Array.isArray(fam.productos) || !fam.productos.length) return `${donde} («${fam.titulo}»): necesita al menos un producto.`;
      if (!fam.productos.every((p) => texto(p, 200))) return `${donde} («${fam.titulo}»): los productos no pueden estar vacíos.`;
    }
    const filas = familias.reduce((n, fam) => n + 1 + fam.productos.length, 0);
    if (filas > MAX_FILAS_ALBARAN) return `La columna ${c + 1} tiene ${filas} filas (familias y productos) y el máximo es ${MAX_FILAS_ALBARAN} para que quepa en un A4.`;
  }
  return null;
}

function ibanValido(iban) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const numerico = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  return BigInt(numerico) % 97n === 1n;
}

// Devuelve { emisor, defectos } normalizados o lanza Error con todos los problemas.
function validar({ emisor: e = {}, defectos: d = {} }) {
  const errores = [];
  const t = (v) => String(v ?? '').trim();
  const emisor = {
    nombre: t(e.nombre), nif: normalizarNif(e.nif), calle: t(e.calle), cp: t(e.cp),
    poblacion: t(e.poblacion), provincia: t(e.provincia), email: t(e.email),
    telefono: t(e.telefono), iban: t(e.iban).toUpperCase().replace(/\s/g, ''), logo: e.logo || '',
  };
  for (const [campo, nombre] of [['nombre', 'El nombre o razón social'], ['calle', 'La calle'], ['poblacion', 'La población'], ['provincia', 'La provincia']]) {
    if (!emisor[campo]) errores.push(`${nombre} es obligatorio.`);
  }
  if (!nifValido(emisor.nif)) errores.push('El NIF no es válido.');
  if (!/^\d{5}$/.test(emisor.cp)) errores.push('El código postal debe tener 5 cifras.');
  if (!/^\S+@\S+\.\S+$/.test(emisor.email)) errores.push('El email no es válido.');
  if (emisor.iban && !ibanValido(emisor.iban)) errores.push('El IBAN no es válido.');
  if (emisor.logo && (!LOGO_RE.test(emisor.logo) || emisor.logo.length > 700_000)) errores.push('El logo debe ser una imagen PNG o JPG de menos de 500 KB.');

  const defectos = { irpf: Number(d.irpf), iva: Number(d.iva), dias_vencimiento: Number(d.dias_vencimiento) };
  if (!IRPF.includes(defectos.irpf)) errores.push('El IRPF por defecto debe ser 0, 1, 7, 15 o 19 %.');
  if (!IVA.includes(defectos.iva)) errores.push('El IVA por defecto debe ser 21, 10 o 4 %.');
  if (!Number.isInteger(defectos.dias_vencimiento) || defectos.dias_vencimiento < 0 || defectos.dias_vencimiento > 365) errores.push('Los días de vencimiento deben estar entre 0 y 365.');

  if (errores.length) throw new Error(errores.join(' '));
  return { emisor, defectos };
}

function leer(db, clave) {
  const fila = db.prepare('SELECT valor FROM config WHERE clave = ?').get(clave);
  return fila ? JSON.parse(fila.valor) : null;
}

function escribir(db, clave, valor) {
  db.prepare('INSERT INTO config (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor')
    .run(clave, JSON.stringify(valor));
}

// Ajustes sueltos clave/valor con su valor por defecto y validación. Cada fase añade los suyos aquí.
const texto = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const disenoValido = (v) => v !== null && typeof v === 'object' && Object.keys(v).sort().join() === Object.keys(DISENO_DEFECTO).sort().join()
  && DISENO.plantillas.includes(v.plantilla) && DISENO.fuentes.includes(v.fuente) && DISENO.logos.includes(v.logo)
  && /^#[0-9a-f]{6}$/i.test(v.color) && typeof v.pie === 'string' && v.pie.length <= 300 && (v.pie.match(/\n/g) ?? []).length <= 3
  && typeof v.aviso === 'string' && v.aviso.length <= 500 && (v.aviso.match(/\n/g) ?? []).length <= 8;
const AJUSTES = {
  email_asunto: { defecto: '{numero} de {emisor}', valido: (v) => texto(v, 200), error: 'El asunto del email es obligatorio (máximo 200 caracteres).' },
  email_cuerpo: {
    defecto: 'Hola {cliente},\n\nTe adjunto el documento {numero} por importe de {total}.\n\nUn saludo,\n{emisor}',
    valido: (v) => texto(v, 5000), error: 'El cuerpo del email es obligatorio (máximo 5000 caracteres).',
  },
  abrir_al_iniciar: { defecto: false, valido: (v) => typeof v === 'boolean', error: 'El ajuste de inicio con Windows debe ser sí o no.' },
  verifactu_entorno: { defecto: 'pruebas', valido: (v) => ['pruebas', 'produccion'].includes(v), error: 'El entorno de Verifactu debe ser "pruebas" o "produccion".' },
  // Valores de nativeTheme.themeSource de Electron.
  tema: { defecto: 'system', valido: (v) => ['system', 'light', 'dark'].includes(v), error: 'El tema debe ser claro, oscuro o el del sistema.' },
  diseno_pdf: { defecto: DISENO_DEFECTO, valido: disenoValido, error: 'El diseño de los documentos no es válido (el pie admite 300 caracteres y 3 saltos de línea como máximo; el aviso, 500 y 8).',
    // Un diseño guardado antes de que existiera un campo se completa con los valores por defecto al leerlo.
    leido: (v) => (v !== null && typeof v === 'object' ? { ...DISENO_DEFECTO, ...v } : v),
  },
  plantilla_albaran: { defecto: PLANTILLA_ALBARAN_DEFECTO, valido: (v) => !errorPlantillaAlbaran(v), error: errorPlantillaAlbaran },
};

const ajuste = (db, clave) => { const v = leer(db, clave); return v === null ? AJUSTES[clave].defecto : (AJUSTES[clave].leido?.(v) ?? v); };
const ajustes = (db) => Object.fromEntries(Object.keys(AJUSTES).map((k) => [k, ajuste(db, k)]));

function guardarAjustes(db, cambios) {
  for (const [k, v] of Object.entries(cambios)) {
    if (!AJUSTES[k]) throw new Error(`Ajuste desconocido: ${k}.`);
    if (!AJUSTES[k].valido(v)) throw new Error(typeof AJUSTES[k].error === 'function' ? AJUSTES[k].error(v) : AJUSTES[k].error);
  }
  db.transaction(() => Object.entries(cambios).forEach(([k, v]) => escribir(db, k, v)))();
  return ajustes(db);
}

function obtener(db) {
  return { emisor: leer(db, 'emisor'), defectos: leer(db, 'defectos') ?? DEFECTOS, ajustes: ajustes(db), plantilla_albaran_defecto: PLANTILLA_ALBARAN_DEFECTO };
}

function guardar(db, datos) {
  const { emisor, defectos } = validar(datos);
  db.transaction(() => {
    escribir(db, 'emisor', emisor);
    escribir(db, 'defectos', defectos);
  })();
  return obtener(db);
}

module.exports = { obtener, guardar, guardarAjustes, ajuste, leer, escribir, validar, ibanValido, IRPF, IVA, DEFECTOS, DISENO, DISENO_DEFECTO, PLANTILLA_ALBARAN_DEFECTO, disenoValido };
