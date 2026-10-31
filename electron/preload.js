const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectPowerPointFolder: () => ipcRenderer.invoke('powerpoint:select-folder'),
  selectPowerPointFile: () => ipcRenderer.invoke('powerpoint:select-file'),
  openPowerPointFile: (filePath) => ipcRenderer.invoke('powerpoint:open-file', filePath),
  openWorshipPowerPoint: (worshipType) => ipcRenderer.invoke('powerpoint:open-worship', worshipType),
  findSongPowerPoints: (request) => ipcRenderer.invoke('powerpoint:find-songs', request),
  mergePowerPointFiles: (request) => ipcRenderer.invoke('powerpoint:merge-files', request),
  controlPowerPoint: (request) => ipcRenderer.invoke('powerpoint:control', request),
  watchPowerPoint: (filePath) => ipcRenderer.invoke('powerpoint:watch', filePath),
  onPowerPointPosition: (callback) => {
    const listener = (_event, position) => callback(position);
    ipcRenderer.on('powerpoint:position', listener);
    return () => ipcRenderer.removeListener('powerpoint:position', listener);
  },
  onPowerPointFolderSelected: (callback) => {
    const listener = (_event, folderPath) => callback(folderPath);
    ipcRenderer.on('powerpoint:folder-selected', listener);
    return () => ipcRenderer.removeListener('powerpoint:folder-selected', listener);
  },
});
