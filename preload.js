const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Única superficie hacia el renderer: lista cerrada de canales, nada de ipcRenderer en bruto.
// Cada entrada debe tener su manejador en src/ipc.js.
const DOMINIOS = {
  config: ['obtener', 'guardar', 'guardarAjustes'],
  verifactu: ['listar', 'verificar'],
  series: ['listar', 'crear'],
  clientes: ['listar', 'obtener', 'guardar', 'borrar', 'importar', 'plantilla'],
  productos: ['listar', 'obtener', 'guardar', 'borrar'],
  regimenes: ['listar'],
  documentos: ['nuevo', 'obtener', 'guardar', 'borrar', 'emitir', 'duplicar', 'listar', 'calcular', 'verPdf', 'guardarPdf', 'rectificar', 'convertir', 'facturarAlbaranes', 'estadoPresupuesto'],
  cobros: ['resumen', 'listar', 'registrar', 'marcarCobrada', 'borrar', 'pendientes'],
  inicio: ['resumen'],
  asistente: ['preguntar', 'sugerencias'],
  backup: ['exportar', 'restaurar'],
  informes: ['libro', 'trimestral', 'exportarLibro'],
  recurrentes: ['listar', 'obtener', 'guardar', 'borrar', 'activar', 'generarAhora'],
  mail: ['obtenerSmtp', 'guardarSmtp', 'enviarPrueba', 'preparar', 'enviar', 'reintentar', 'historial'],
};

const invocar = (canal, ...args) => ipcRenderer.invoke(canal, ...args).catch((e) => {
  throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''));
});

const api = { ping: () => invocar('ping'), poner_zoom: (f) => webFrame.setZoomFactor(f) };
for (const [dominio, metodos] of Object.entries(DOMINIOS)) {
  api[dominio] = Object.fromEntries(metodos.map((m) => [m, (...args) => invocar(`${dominio}:${m}`, ...args)]));
}

contextBridge.exposeInMainWorld('api', api);
