// Skytrace — Electron main process
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

let win;

function send(action) {
  if (win && !win.isDestroyed()) win.webContents.send('menu', action);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0a0e13',
    title: 'Skytrace',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'index.html'));

  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('open-log', async (event) => {
  const parent = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showOpenDialog(parent, {
    title: 'Open flight log',
    filters: [
      { name: 'Flight logs (CSV)', extensions: ['csv', 'txt', 'log'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const file = result.filePaths[0];
  const text = await fs.readFile(file, 'utf8');
  return { name: path.basename(file), text };
});

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Flight Log…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Load Demo Flight', accelerator: 'CmdOrCtrl+D', click: () => send('demo') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Playback',
      submenu: [
        { label: 'Play / Pause', accelerator: 'Space', registerAccelerator: false, click: () => send('toggle') },
        { label: 'Back 5 s', accelerator: 'Left', registerAccelerator: false, click: () => send('back') },
        { label: 'Forward 5 s', accelerator: 'Right', registerAccelerator: false, click: () => send('fwd') },
        { label: 'Jump to Start', accelerator: 'Home', registerAccelerator: false, click: () => send('start') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Orbit Camera', accelerator: '1', registerAccelerator: false, click: () => send('view-orbit') },
        { label: 'Chase Camera', accelerator: '2', registerAccelerator: false, click: () => send('view-chase') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'CSV Format Help', click: () => send('help') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
