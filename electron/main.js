const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');

let mainWindow = null;
let backendHandle = null;

function resolveBackendPaths() {
  if (app.isPackaged) {
    process.env.NODE_ENV = process.env.NODE_ENV || 'production';
    process.env.SEED_DEMO_DATA = process.env.SEED_DEMO_DATA || 'false';
    process.env.LOG_DIR = process.env.LOG_DIR || path.join(app.getPath('userData'), 'logs');
    process.env.JWT_SECRET_FILE = process.env.JWT_SECRET_FILE || path.join(app.getPath('userData'), '.jwt_secret');
    return {
      serverPath: path.join(process.resourcesPath, 'backend', 'src', 'server.js'),
      staticDir: path.join(process.resourcesPath, 'frontend', 'dist'),
      dbPath: path.join(app.getPath('userData'), 'toll_plaza.db'),
    };
  }
  return {
    serverPath: path.resolve(__dirname, '../backend/src/server.js'),
    staticDir: path.resolve(__dirname, '../frontend/dist'),
    dbPath: path.resolve(__dirname, '../backend/data/toll_plaza.db'),
  };
}

async function createWindow() {
  const isDev = process.argv.includes('--dev');
  const { serverPath, staticDir, dbPath } = resolveBackendPaths();

  let targetUrl = process.env.VITE_DEV_URL || 'http://localhost:5173';

  if (!isDev) {
    const { startServer } = require(serverPath);
    backendHandle = await startServer({
      port: 0,
      host: '127.0.0.1',
      dbPath,
      staticDir,
      serveStatic: true,
    });
    targetUrl = `http://127.0.0.1:${backendHandle.port}`;
  }

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    title: 'Toll Plaza Management System',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('tpms:print', async () => {
  if (!mainWindow) return false;
  return new Promise((resolve) => {
    mainWindow.webContents.print({ silent: false, printBackground: true }, (success) => {
      resolve(success);
    });
  });
});

ipcMain.handle('tpms:app-info', () => ({
  version: app.getVersion(),
  packaged: app.isPackaged,
  platform: process.platform,
}));

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (backendHandle?.server) {
    backendHandle.server.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
