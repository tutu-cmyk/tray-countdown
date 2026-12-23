'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('countdown', {
  getState: () => ipcRenderer.invoke('countdown:get-state'),
  setDuration: (ms) => ipcRenderer.invoke('countdown:set-duration', ms),
  start: () => ipcRenderer.invoke('countdown:start'),
  pause: () => ipcRenderer.invoke('countdown:pause'),
  resume: () => ipcRenderer.invoke('countdown:resume'),
  reset: () => ipcRenderer.invoke('countdown:reset'),
  acknowledge: () => ipcRenderer.invoke('countdown:acknowledge'),
  hide: () => ipcRenderer.invoke('window:hide'),
  getAlarm: () => ipcRenderer.invoke('alarm:get'),
  reportAlarmFailed: () => ipcRenderer.invoke('alarm:failed'),
  // 不返回取消函数：contextBridge 无法传递函数返回值
  onState: (callback) => {
    ipcRenderer.on('countdown:state', (_event, state) => callback(state));
  }
});
