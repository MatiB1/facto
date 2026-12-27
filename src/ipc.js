const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { dialog, BrowserWindow, shell } = require('electron');
const config = require('./config');
const series = require('./series');
const clientes = require('./clientes');
const locales = require('./locales');
const productos = require('./productos');
const excel = require('./excel');
const listaPrecios = require('./lista-precios');
const documentos = require('./documentos');
const verifactu = require('./verifactu');
const pdf = require('./pdf');
const cobros = require('./cobros');
const inicio = require('./inicio');
const mail = require('./mail');
const recurrentes = require('./recurrentes');
const informes = require('./informes');
const backup = require('./backup');
const asistente = require('./asistente');
const asistenteDatos = require('./asistente-datos');
const fechas = require('./fechas');
const ocr = require('./ocr');
const { REGIMENES } = require('./regimenes');

// Canal 'dominio:método'. preload.js debe declarar los mismos nombres.
// deps: { cifrado, generarPdf } (ver main.js); lo necesitan el correo y, más adelante, las recurrentes.
function registrar(ipcMain, db, deps) {
  const ventana = () => BrowserWindow.getFocusedWindow() ?? undefined;
  let importacionPendiente = null; // { ruta, clienteId, mapeo } de 'productos:importar', a la espera de confirmación
  // El modelo se carga solo la primera vez que hace falta (ver 'asistente:sugerencias'); sin él, el asistente busca solo por palabras.
  const indice = require('./asistente-indice.json');
  const guia = asistente.crear({ indice });
  let motor;
  const buscador = () => (motor ??= asistente.cargarModelo(deps.dirModelos).then((embeber) => asistente.crear({ indice, embeber })));
  const abrirPdf = async (nombre, buffer) => {
    const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'facto-')), nombre);
    fs.writeFileSync(archivo, buffer);
    const error = await shell.openPath(archivo);
    if (error) throw new Error(`No se pudo abrir el PDF: ${error}`);
  };
  const manejadores = {
    'ping': () => 'pong',
    'config:obtener': () => config.obtener(db),
    'config:guardar': (datos) => config.guardar(db, datos),
    'config:guardarAjustes': (cambios) => {
      const r = config.guardarAjustes(db, cambios);
      if ('abrir_al_iniciar' in cambios) deps.aplicarInicio(cambios.abrir_al_iniciar);
      if ('tema' in cambios) deps.aplicarTema(cambios.tema);
      return r;
    },
    // Vista previa del diseño: PNG (data URL) de una factura de ejemplo. El diseño se valida igual que al guardar.
    'config:vistaPrevia': async (diseno, tipo) => (await pdf.capturarHtml(await pdf.htmlEjemplo(db, diseno, tipo === 'albaran' ? 'albaran' : 'factura'))).toDataURL(),
    'config:verEjemploPdf': async (diseno, tipo) => abrirPdf('Ejemplo de diseño.pdf', await pdf.imprimirHtml(await pdf.htmlEjemplo(db, diseno, tipo === 'albaran' ? 'albaran' : 'factura'))),
    'backup:exportar': async () => {
      const r = await dialog.showSaveDialog(ventana(), { defaultPath: `facto-${fechas.hoy()}${backup.EXTENSION}`, filters: [{ name: 'Copia de Facto', extensions: ['facto-backup'] }] });
      if (r.canceled) return null;
      await backup.exportar(db, r.filePath);
      return r.filePath;
    },
    'backup:restaurar': async () => {
      const r = await dialog.showOpenDialog(ventana(), { properties: ['openFile'], filters: [{ name: 'Copia de Facto', extensions: ['facto-backup'] }] });
      if (r.canceled) return null;
      try {
        await backup.restaurar(db, r.filePaths[0], deps.dirBackups);
      } catch (e) {
        if (!db.open) deps.reiniciar(); // falló después de cerrar la BD: la app no puede seguir sin reiniciar
        throw e;
      }
      deps.reiniciar();
      return true;
    },
    'informes:libro': (filtro) => informes.libroEmitidas(db, filtro),
    'informes:trimestral': (filtro) => informes.resumenTrimestral(db, filtro),
    'informes:exportarLibro': async ({ desde, hasta, formato }) => {
      if (!['xlsx', 'csv'].includes(formato)) throw new Error('Formato no válido.');
      const libro = informes.libroEmitidas(db, { desde, hasta });
      const r = await dialog.showSaveDialog(ventana(), {
        defaultPath: `facturas-emitidas_${desde}_${hasta}.${formato}`, filters: [{ name: formato === 'xlsx' ? 'Excel' : 'CSV', extensions: [formato] }],
      });
      if (r.canceled) return null;
      if (formato === 'xlsx') await excel.exportarLibroXlsx(libro, r.filePath);
      else excel.exportarLibroCsv(libro, r.filePath);
      return r.filePath;
    },
    'informes:prepararTrimestre': async (filtro) => {
      const r = await dialog.showOpenDialog(ventana(), { title: 'Elige dónde guardar la carpeta del trimestre', properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? null : informes.guardarTrimestre(db, filtro, r.filePaths[0], deps.generarPdf);
    },
    'recurrentes:listar': () => recurrentes.listar(db),
    'recurrentes:obtener': (id) => recurrentes.obtener(db, id),
    'recurrentes:guardar': (datos) => recurrentes.guardar(db, datos),
    'recurrentes:borrar': (id) => recurrentes.borrar(db, id),
    'recurrentes:activar': (id, activa) => recurrentes.activar(db, id, activa),
    'recurrentes:generarAhora': (id) => recurrentes.generarAhora(db, id, deps),
    'verifactu:listar': () => verifactu.listar(db),
    'verifactu:verificar': () => verifactu.verificarCadena(db),
    'series:listar': () => series.listar(db),
    'series:crear': (datos) => series.crear(db, datos),
    'series:actualizar': (id, datos) => series.actualizar(db, id, datos),
    'clientes:listar': (filtro) => clientes.listar(db, filtro),
    'clientes:obtener': (id) => clientes.obtener(db, id),
    'clientes:guardar': (datos) => clientes.guardar(db, datos),
    'clientes:borrar': (id) => clientes.borrar(db, id),
    'clientes:precios': (id) => clientes.precios(db, id),
    'clientes:quitarPrecios': (id) => clientes.quitarPrecios(db, id),
    'locales:listar': (clienteId) => locales.listar(db, clienteId),
    'locales:guardar': (datos) => locales.guardar(db, datos),
    'locales:borrar': (id) => locales.borrar(db, id),
    'clientes:importar': async () => {
      const r = await dialog.showOpenDialog(ventana(), { properties: ['openFile'], filters: [{ name: 'Excel o CSV', extensions: ['xlsx', 'csv'] }] });
      return r.canceled ? null : excel.importarClientes(db, r.filePaths[0]);
    },
    'clientes:plantilla': async () => {
      const r = await dialog.showSaveDialog(ventana(), { defaultPath: 'plantilla-clientes.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
      if (r.canceled) return null;
      await excel.plantillaClientes(r.filePath);
      return r.filePath;
    },
    'regimenes:listar': () => Object.entries(REGIMENES).map(([id, r]) => ({ id, nombre: r.nombre, conIva: r.conIva })),
    'documentos:nuevo': (tipo) => documentos.nuevo(db, tipo),
    'documentos:obtener': (id) => documentos.obtener(db, id),
    'documentos:guardar': (datos) => documentos.guardar(db, datos),
    'documentos:borrar': (id, opciones) => documentos.borrar(db, id, opciones),
    'documentos:emitir': (id) => documentos.emitir(db, id),
    'documentos:duplicar': (id) => documentos.crearBorradorDesde(db, id),
    'documentos:verPdf': async (id) => abrirPdf(pdf.nombreArchivo(db, id), await pdf.generarPdf(db, id)),
    'documentos:guardarPdf': async (id) => {
      const r = await dialog.showSaveDialog(ventana(), { defaultPath: pdf.nombreArchivo(db, id), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (r.canceled) return null;
      fs.writeFileSync(r.filePath, await pdf.generarPdf(db, id));
      return r.filePath;
    },
    // Foto de un albarán escrito a mano: la ruta la elige el usuario en el diálogo (nunca viene del renderer). Devuelve la lectura para revisarla.
    'documentos:leerAlbaranFoto': async () => {
      const r = await dialog.showOpenDialog(ventana(), { properties: ['openFile'], filters: [{ name: 'Imágenes', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
      return r.canceled ? null : ocr.leerAlbaran(r.filePaths[0], config.ajuste(db, 'plantilla_albaran'), { dirModelos: deps.dirModelos });
    },
    'documentos:rectificar': (id) => documentos.rectificar(db, id),
    'documentos:anular': (id, motivo) => documentos.anular(db, id, motivo),
    'documentos:convertir': (id) => documentos.convertir(db, id),
    'documentos:facturarAlbaranes': (ids) => documentos.facturarAlbaranes(db, ids),
    'documentos:estadoPresupuesto': (id, estado) => documentos.estadoPresupuesto(db, id, estado),
    'cobros:resumen': (id) => cobros.resumen(db, id),
    'cobros:listar': (id) => cobros.listar(db, id),
    'cobros:registrar': (datos) => cobros.registrar(db, datos),
    'cobros:marcarCobrada': (id, datos) => cobros.marcarCobrada(db, id, datos),
    'cobros:borrar': (id) => cobros.borrar(db, id),
    'cobros:pendientes': () => cobros.pendientes(db),
    'actualizacion:instalar': () => deps.instalarActualizacion(),
    'mail:obtenerSmtp': () => mail.obtenerSmtp(db),
    'mail:guardarSmtp': (datos) => mail.guardarSmtp(db, datos, deps.cifrado),
    'mail:enviarPrueba': (destinatario) => mail.enviarPrueba(db, destinatario, deps),
    'mail:preparar': (id, modo) => mail.preparar(db, id, modo),
    'mail:enviar': (datos) => mail.enviar(db, datos, deps),
    'mail:reintentar': (id) => mail.reintentar(db, id, deps),
    'mail:historial': (documentoId) => mail.historial(db, documentoId),
    'inicio:resumen': () => inicio.resumen(db),
    // opciones: { ruta?, id?, cliente_id?, numero?, pendiente? }. id = respuesta concreta (fichas), sin buscar; el resto, ver src/asistente-datos.js.
    'asistente:preguntar': async (texto, pantalla, opciones) => {
      const sitio = asistente.PANTALLAS.includes(pantalla) ? pantalla : null;
      const op = asistenteDatos.validarOpciones(db, opciones);
      const buscaTexto = typeof texto === 'string' && texto.trim() && !op.id; // una ficha pulsada no necesita el modelo
      return asistenteDatos.preguntar(buscaTexto ? await buscador() : guia, db, texto, sitio, op, { deps });
    },
    'asistente:sugerencias': (pantalla) => {
      buscador(); // carga el modelo en segundo plano: cuando el usuario escriba, ya estará listo
      return guia.sugerencias(asistente.PANTALLAS.includes(pantalla) ? pantalla : null);
    },
    'documentos:listar': (filtro) => documentos.listar(db, filtro),
    // Totales en vivo para el editor: el cliente aporta el recargo de equivalencia.
    'documentos:calcular': (datos) => documentos.calcularDocumento(datos, documentos.clienteDeCalculo(db, datos, datos.cliente_id ? clientes.obtener(db, datos.cliente_id) : null)),
    'productos:listar': (filtro) => productos.listar(db, filtro),
    'productos:obtener': (id) => productos.obtener(db, id),
    'productos:guardar': (datos) => productos.guardar(db, datos),
    'productos:borrar': (ids) => productos.borrar(db, ids),
    // Por pasos: se lee el archivo y se proponen las columnas, se analiza sin escribir y, al confirmar, se relee y se aplica.
    // Con clienteId, la lista son los precios de ese cliente.
    'productos:importar': async (clienteId = null) => {
      const r = await dialog.showOpenDialog(ventana(), { properties: ['openFile'], filters: [{ name: 'Hoja de cálculo', extensions: ['xlsx', 'ods'] }] });
      if (r.canceled) return null;
      importacionPendiente = null;
      const lista = await listaPrecios.leerLista(db, r.filePaths[0], clienteId);
      importacionPendiente = { ruta: r.filePaths[0], clienteId };
      return lista;
    },
    'productos:analizarImportacion': (mapeo) => {
      if (!importacionPendiente) throw new Error('No hay ninguna importación pendiente.');
      importacionPendiente.mapeo = mapeo;
      const { ruta, clienteId } = importacionPendiente;
      return listaPrecios.importarProductos(db, ruta, { mapeo, clienteId });
    },
    'productos:confirmarImportacion': (enlaces) => {
      if (!importacionPendiente?.mapeo) throw new Error('No hay ninguna importación pendiente.');
      const { ruta, clienteId, mapeo } = importacionPendiente;
      importacionPendiente = null;
      return listaPrecios.importarProductos(db, ruta, { aplicar: true, mapeo, clienteId, enlaces });
    },
  };
  for (const [canal, fn] of Object.entries(manejadores)) ipcMain.handle(canal, (_e, ...args) => fn(...args));
}

module.exports = { registrar };
