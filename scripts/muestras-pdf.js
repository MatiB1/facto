// Herramienta de desarrollo: genera PDF y PNG de muestra de las plantillas de documento.
// Uso: electron scripts/muestras-pdf.js <carpeta>   (necesita Electron completo, no el modo Node: usa ventanas ocultas)
// Solo escribe en <carpeta>; usa una BD en memoria y un userData temporal.
// Un fallo no capturado sale por consola: en Electron abriría un diálogo visible.
process.on('uncaughtException', (e) => { console.error(e); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error(e); process.exit(1); });
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app } = require('electron');

const destino = path.resolve(process.argv[2] ?? '');
if (!process.argv[2]) {
  console.error('Uso: electron scripts/muestras-pdf.js <carpeta>');
  process.exit(1);
}
const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'facto-muestras-'));
app.setPath('userData', temporal);
app.disableHardwareAcceleration(); // sin GPU: las ventanas ocultas se pintan por software
app.on('window-all-closed', () => {}); // las ventanas se abren y se cierran una a una: no salir entre medias

// Logo de prueba (PNG apaisado 3:1) dibujado en la ventana de vista previa.
async function logoDePrueba(pdf) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="450" height="150"><rect width="450" height="150" fill="#fff"/>'
    + '<circle cx="75" cy="75" r="55" fill="#e8590c"/><path d="M45 100 L75 40 L105 100 Z" fill="#fff"/>'
    + '<text x="150" y="72" font-family="Georgia" font-size="46" font-weight="bold" fill="#1f2937">Estudio</text>'
    + '<text x="150" y="115" font-family="Georgia" font-size="46" fill="#e8590c">Norte</text></svg>';
  const imagen = await pdf.capturarHtml(`<body style="margin:0">${svg}</body>`);
  const { width } = imagen.getSize();
  const f = width / 794; // la captura puede venir escalada por el DPI de la pantalla
  return `data:image/png;base64,${imagen.crop({ x: 0, y: 0, width: Math.round(450 * f), height: Math.round(150 * f) }).toPNG().toString('base64')}`;
}

async function main() {
  const { abrir } = require('../src/db');
  const config = require('../src/config');
  const clientes = require('../src/clientes');
  const documentos = require('../src/documentos');
  const pdf = require('../src/pdf');
  fs.mkdirSync(destino, { recursive: true });

  const db = abrir();
  config.guardar(db, {
    emisor: {
      nombre: 'Estudio Norte, S.L.', nif: 'B12345674', calle: 'Calle Mayor 14, 2º B', cp: '28013', poblacion: 'Madrid', provincia: 'Madrid',
      email: 'hola@estudionorte.example', telefono: '910 000 000', iban: 'ES9121000418450200051332', logo: await logoDePrueba(pdf),
    },
    defectos: { irpf: 15, iva: 21, dias_vencimiento: 30 },
  });
  const cliente = clientes.guardar(db, { nombre: 'Cliente de ejemplo, S.L.', nif: 'B76543214', calle: 'Calle de Ejemplo 12', cp: '28001', poblacion: 'Madrid', provincia: 'Madrid' });
  const hoy = '2030-01-01';
  const crear = (tipo, extra = {}) => documentos.emitir(db, documentos.guardar(db, {
    ...documentos.nuevo(db, tipo, { hoy: '2026-11-02' }), cliente_id: cliente.id, forma_pago: 'Transferencia', notas: 'Gracias por su confianza.',
    lineas: [{ descripcion: 'Servicio de consultoría', cantidad: 10, precio_unitario: 6500, tipo_iva: 21 }, { descripcion: 'Material', cantidad: 2, precio_unitario: 1500, descuento_pct: 10, tipo_iva: 10 }],
    ...extra,
  }).id, { hoy }).id;

  const guardar = async (nombre, html) => {
    const imagen = await pdf.capturarHtml(html);
    fs.writeFileSync(path.join(destino, `${nombre}.png`), imagen.toPNG());
    const buffer = await pdf.imprimirHtml(html);
    fs.writeFileSync(path.join(destino, `${nombre}.pdf`), buffer);
    const paginas = (buffer.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    console.log(`${nombre}: ${paginas} página(s), PNG ${imagen.getSize().width}x${imagen.getSize().height}`);
  };
  const base = config.DISENO_DEFECTO;
  for (const plantilla of config.DISENO.plantillas) await guardar(plantilla, await pdf.htmlEjemplo(db, { ...base, plantilla }));
  for (const plantilla of ['talonario', 'clasica']) await guardar(`${plantilla}-albaran-ejemplo`, await pdf.htmlEjemplo(db, { ...base, plantilla }, 'albaran'));
  await guardar('moderna-amarillo', await pdf.htmlEjemplo(db, { ...base, plantilla: 'moderna', color: '#f2d94e' }));

  const original = crear('factura');
  const diseno = { ...base, plantilla: 'clasica' };
  await guardar('clasica-rectificativa', await pdf.construirHtml(db, crear('rectificativa', {
    rectifica_id: original, tipo_rectificativa: 'R1', motivo: 'Precio mal aplicado', lineas: [{ descripcion: 'Servicio de consultoría', cantidad: -1, precio_unitario: 6500, tipo_iva: 21 }],
  }), diseno));
  await guardar('clasica-proforma', await pdf.construirHtml(db, crear('proforma'), diseno));
  await guardar('clasica-albaran', await pdf.construirHtml(db, crear('albaran'), diseno));
}

app.whenReady().then(main).then(() => 0, (e) => { console.error(e.stack ?? e); return 1; }).then((codigo) => {
  require('../src/pdf').cerrarVista();
  // Electron mantiene bloqueado el userData hasta salir: lo borra un proceso aparte (modo Node, sin ventanas) unos segundos después.
  spawn(process.execPath, ['-e', 'setTimeout(() => require("fs").rmSync(process.argv[1], { recursive: true, force: true }), 4000)', temporal],
    { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
  app.exit(codigo);
});
