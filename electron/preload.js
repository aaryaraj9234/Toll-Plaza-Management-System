const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  printReceipt: () => ipcRenderer.invoke('tpms:print'),
  getAppInfo: () => ipcRenderer.invoke('tpms:app-info'),
});
