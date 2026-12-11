const { contextBridge: ContextBridge, ipcRenderer: IpcRenderer } = require('electron');

ContextBridge.exposeInMainWorld('PlaceBridge', {
  LoadBrickColors: () => IpcRenderer.invoke('BrickColorLoad'),
  LoadPlace: () => IpcRenderer.invoke('PlaceLoad'),
  SavePlace: (Scene) => IpcRenderer.invoke('PlaceSave', Scene),
  GetPlaceSize: () => IpcRenderer.invoke('PlaceSizeLoad'),
  async Ping() {
    const Start = performance.now();
    await IpcRenderer.invoke('BridgePing');
    return Math.max(0, Math.round(performance.now() - Start));
  }
});
