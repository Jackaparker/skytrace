// Exposes a tiny, safe API to the renderer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('skytrace', {
  openLog: () => ipcRenderer.invoke('open-log'),
  onMenu: (callback) => ipcRenderer.on('menu', (_event, action) => callback(action)),
});
