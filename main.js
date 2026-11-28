const { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog } = require('electron');
const path = require('node:path');
const { abrir } = require('./src/db');
const config = require('./src/config');
const { registrar } = require('./src/ipc');
const pdf = require('./src/pdf');
const recurrentes = require('./src/recurrentes');
const backup = require('./src/backup');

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
  });

  app.on('window-all-closed', () => app.quit());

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

// Solo con la app instalada. Descarga en segundo plano y pregunta antes de reiniciar; si se pospone, se instala al cerrar.
function buscarActualizacion() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('error', (e) => console.error('Actualizaciones:', e));
  autoUpdater.on('update-downloaded', (info) => {
    dialog.showMessageBox(ventana, {
      type: 'info',
      message: `Hay una nueva versión de Facto (${info.version})`,
      detail: 'Ya está descargada. Se instalará al reiniciar.',
      buttons: ['Reiniciar ahora', 'Más tarde'],
      defaultId: 0,
      cancelId: 1,
    }).then(({ response }) => { if (response === 0) autoUpdater.quitAndInstall(); });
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
  ventana.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // FACTO_OCULTA=1: pruebas automáticas sin abrir ventana. --minimizada: arranque con Windows.
  ventana.once('ready-to-show', () => {
    if (process.env.FACTO_OCULTA === '1') return;
    if (process.argv.includes('--minimizada')) ventana.minimize();
    ventana.show();
  });
}
