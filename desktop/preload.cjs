const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexoraDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  runProject: payload => ipcRenderer.invoke('nexora:run-project', payload),
  runCommand: payload => ipcRenderer.invoke('nexora:command', payload),
  stop: () => ipcRenderer.invoke('nexora:stop'),
  onOutput: callback => {
    const listener = (_event, text) => callback(String(text));
    ipcRenderer.on('nexora:output', listener);
    return () => ipcRenderer.removeListener('nexora:output', listener);
  },
  onFiles: callback => {\n    const listener = (_event, data) => callback(data);\n    ipcRenderer.on('nexora:files', listener);\n    return () => ipcRenderer.removeListener('nexora:files', listener);\n  },\n  onExit: callback => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('nexora:exit', listener);
    return () => ipcRenderer.removeListener('nexora:exit', listener);
  }
}));
