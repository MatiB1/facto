const { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog } = require('electron');
const path = require('node:path');
const { abrir } = require('./src/db');
const config = require('./src/config');
const { registrar } = require('./src/ipc');
const pdf = require('./src/pdf');
const recurrentes = require('./src/recurrentes');
const backup = require('./src/backup');
const productos = require('./src/productos');

let db;
let ventana;
let copiaHecha = false; // evita repetir la copia automática al cerrar

if (!app.requestSingleInstanceLock()) {
  // Dos instancias generarían recurrentes duplicadas.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (ventana) {
      if (ventana.isMinimized()) ventana.restore();
      ventana.focus();
    }
  });

  app.whenReady().then(() => {
    db = abrir(path.join(app.getPath('userData'), 'facto.db'));
    productos.sembrar(db);
    // La contraseña SMTP solo se guarda cifrada con el almacén del sistema; si no está disponible, no se guarda.
    const cifrado = {
      cifrar: (texto) => {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Este equipo no permite guardar la contraseña de forma segura.');
        return safeStorage.encryptString(texto).toString('base64');
      },
      descifrar: (base64) => safeStorage.decryptString(Buffer.from(base64, 'base64')),
    };
    const dirBackups = path.join(app.getPath('userData'), 'backups');
    const deps = {
      cifrado,
      // Modelo del asistente: en la app instalada va en resources/ (extraResources).
      dirModelos: app.isPackaged ? path.join(process.resourcesPath, 'modelos') : path.join(__dirname, 'modelos'),
      generarPdf: (id) => pdf.generarPdf(db, id),
      // Solo con la app instalada: en desarrollo registraría electron.exe en el inicio de Windows.
      dirBackups,
      instalarActualizacion,
      reiniciar: () => { copiaHecha = true; app.relaunch(); app.exit(0); },
      aplicarInicio: (abrir) => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: abrir, args: ['--minimizada'] }); },
      // El CSS sigue a prefers-color-scheme, que Electron hace obedecer a themeSource.
      aplicarTema: (tema) => { nativeTheme.themeSource = tema; },
    };
    deps.aplicarTema(config.ajuste(db, 'tema'));
    registrar(ipcMain, db, deps);
    crearVentana();
    // Recurrentes: al arrancar y cada hora. Un PC apagado genera lo atrasado al volver a abrir la app.
    const generarRecurrentes = () => recurrentes.ejecutar(db, deps).catch((e) => console.error('Recurrentes:', e));
    generarRecurrentes();
    setInterval(generarRecurrentes, 60 * 60 * 1000);
    buscarActualizacion();
  }).catch((e) => {
    // Sin esto, un fallo al arrancar (p. ej. una BD más nueva que la app) deja el proceso vivo, sin ventana y con la instancia única bloqueada.
    dialog.showErrorBox('Facto no puede arrancar', e.message);
    app.quit();
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', pdf.cerrarVista); // ventana oculta de las vistas previas del diseño

  // Copia automática al cerrar (como mucho una al día). Se espera a que termine y se vuelve a pedir el cierre.
  app.on('before-quit', (e) => {
    if (copiaHecha || !db?.open) return;
    e.preventDefault();
    copiaHecha = true;
    backup.copiaAutomatica(db, path.join(app.getPath('userData'), 'backups'))
      .catch((err) => console.error('Copia automática:', err))
      .finally(() => app.quit());
  });
}

// Solo con la app instalada. Descarga en segundo plano y avisa dentro de la app (renderer/actualizacion.js).
// Si se pospone («Más tarde»), electron-updater la instala al cerrar (autoInstallOnAppQuit, ya en silencio y tras la copia de before-quit).
let autoUpdater;
let versionLista = null;
let ultimoEstado = null; // se reenvía si el renderer termina de cargar después del evento

// estado: { fase: 'descargando' | 'lista' | 'instalando', version, porcentaje? } o null para quitar el aviso.
function avisarActualizacion(estado) {
  ultimoEstado = estado;
  if (!ventana || ventana.isDestroyed()) return;
  ventana.webContents.send('actualizacion:estado', estado);
  if (estado?.fase === 'descargando') ventana.setProgressBar(estado.porcentaje / 100);
  else if (estado?.fase === 'instalando') ventana.setProgressBar(1, { mode: 'indeterminate' });
  else ventana.setProgressBar(-1);
}

// La copia se hace ANTES de quitAndInstall: este lanza el instalador al instante y, si Facto tarda en cerrarse, el instalador lo mata.
async function instalarActualizacion() {
  if (!versionLista) return;
  avisarActualizacion({ fase: 'instalando', version: versionLista });
  versionLista = null;
  await backup.copiaAutomatica(db, path.join(app.getPath('userData'), 'backups')).catch((err) => console.error('Copia automática:', err));
  copiaHecha = true; // before-quit ya no repite la copia
  // isSilent: sin asistente de instalación. isForceRunAfter: el instalador silencioso no reabre Facto si no se pide.
  autoUpdater.quitAndInstall(true, true);
}

function buscarActualizacion() {
  if (!app.isPackaged) return;
  ({ autoUpdater } = require('electron-updater'));
  ventana.webContents.on('did-finish-load', () => ultimoEstado && ventana.webContents.send('actualizacion:estado', ultimoEstado));
  autoUpdater.on('error', (e) => {
    console.error('Actualizaciones:', e);
    if (!versionLista) avisarActualizacion(null);
  });
  autoUpdater.on('update-available', (info) => avisarActualizacion({ fase: 'descargando', version: info.version, porcentaje: 0 }));
  autoUpdater.on('download-progress', (p) => avisarActualizacion({ ...ultimoEstado, fase: 'descargando', porcentaje: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => {
    versionLista = info.version;
    avisarActualizacion({ fase: 'lista', version: info.version });
  });
  autoUpdater.checkForUpdates().catch((e) => console.error('Actualizaciones:', e));
}

function crearVentana() {
  ventana = new BrowserWindow({
    show: false,
    width: 1320,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    icon: path.join(__dirname, 'renderer', 'icono.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  ventana.setMenuBarVisibility(false);
  // Cerrar la ventana principal cierra Facto: las ventanas ocultas (vista previa del diseño) impedirían 'window-all-closed'
  // y dejarían el proceso vivo, sin ventana y con la instancia única bloqueada.
  ventana.on('closed', () => { ventana = null; app.quit(); });
  ventana.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // FACTO_OCULTA=1: pruebas automáticas sin abrir ventana. --minimizada: arranque con Windows.
  ventana.once('ready-to-show', () => {
    if (process.env.FACTO_OCULTA === '1') return;
    if (process.argv.includes('--minimizada')) ventana.minimize();
    ventana.show();
  });
}
