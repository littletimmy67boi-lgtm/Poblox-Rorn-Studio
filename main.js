const { app: App, BrowserWindow, ipcMain: IpcMain } = require('electron');
const Fs = require('node:fs/promises');
const Path = require('path');
const { strToU8, strFromU8, unzipSync, zipSync } = require('fflate');

const PlacePath = Path.join(
  __dirname,
  'Content',
  'Places',
  'YourDefaultPlace',
  'MyDefaultPlace.pbxl'
);
const BrickColorPath = Path.join(__dirname, 'Content', 'BrickColor.json');
let SaveQueue = Promise.resolve();

IpcMain.handle('BrickColorLoad', async () =>
  JSON.parse(await Fs.readFile(BrickColorPath, 'utf8'))
);

IpcMain.handle('PlaceSizeLoad', async () =>
  (await Fs.stat(PlacePath)).size
);

IpcMain.handle('BridgePing', () => undefined);

IpcMain.handle('PlaceLoad', async () => {
  const PlaceArchive = unzipSync(new Uint8Array(await Fs.readFile(PlacePath)));
  const SceneFile = PlaceArchive['Scene.json'];
  if (!SceneFile) {
    throw new Error('The PBXL place archive does not contain a root Scene.json file');
  }
  return JSON.parse(strFromU8(SceneFile));
});

IpcMain.handle('PlaceSave', (_Event, Scene) => {
  if (!Scene || !Array.isArray(Scene.Items)) {
    throw new TypeError('Scene data must contain an Items array');
  }

  const SceneJson = `${JSON.stringify(Scene, null, 2)}\n`;
  const PlaceArchive = zipSync({ 'Scene.json': strToU8(SceneJson) });
  const Write = () => Fs.writeFile(PlacePath, PlaceArchive);
  const Pending = SaveQueue.catch(() => {}).then(Write);
  SaveQueue = Pending;
  return Pending;
});

function CreateWindow() {
  const Win = new BrowserWindow({
    width: 800,
    height: 600,
    maximizable: true,
    fullscreen: false,
    fullscreenable: false,
    webPreferences: {
      contextIsolation: true,
      preload: Path.join(__dirname, 'preload.js')
    }
  });

  Win.webContents.on('preload-error', (_Event, PreloadPath, Err) => {
    console.error(`Failed to load preload script ${PreloadPath}.`, Err);
  });

  Win.loadFile(Path.join(__dirname, 'PobloxRornStudio.html'));
}

App.whenReady().then(() => {
  CreateWindow();

  App.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      CreateWindow();
    }
  });
});

App.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    App.quit();
  }
});
