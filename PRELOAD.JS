const { contextBridge: ContextBridge, ipcRenderer: IpcRenderer } = require('electron');

ContextBridge.exposeInMainWorld('PlaceBridge', {
  LoadBrickColors: () => IpcRenderer.invoke('BrickColorLoad'),
  ListPlaces: () => IpcRenderer.invoke('PlacesList'),
  ListLibraryPlaces: () => IpcRenderer.invoke('LibraryPlacesList'),
  LoadPlace: (RelativePath = null) => IpcRenderer.invoke('PlaceLoad', RelativePath),
  SavePlace: (Scene, RelativePath = null) => IpcRenderer.invoke('PlaceSave', Scene, RelativePath),
  GetPlaceSize: (RelativePath = null) => IpcRenderer.invoke('PlaceSizeLoad', RelativePath),
  async Ping() {
    const Start = performance.now();
    await IpcRenderer.invoke('BridgePing');
    return Math.max(0, Math.round(performance.now() - Start));
  }
});
