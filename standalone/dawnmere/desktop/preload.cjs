// The only bridge between the game page and the desktop app: window size, fullscreen, quit, achievements.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dvNative', {
  platform: process.platform,
  setFullscreen: on => ipcRenderer.send('dv:full', !!on),
  setWindowSize: (w, h) => ipcRenderer.send('dv:size', w, h),
  quit: () => ipcRenderer.send('dv:quit'),
  achievement: id => ipcRenderer.send('dv:ach', String(id)),
});
