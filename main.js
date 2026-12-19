const { app: App, BrowserWindow, ipcMain: IpcMain } = require('electron');
const Fs = require('node:fs/promises');
const Path = require('path');
const { strToU8, strFromU8, unzipSync, zipSync } = require('fflate');

const PlacesRoot = Path.join(__dirname, 'CONTENT', 'PLACES');
const DefaultPlaceRelPath = 'YOURDEFAULTPLACE/MyDefaultPlace.pbxl';
const BrickColorPath = Path.join(
  __dirname,
  'CONTENT',
  'WINDOWING',
  'PROPERTIES',
  'BRICKCOLOR',
  'BRICKCOLOR.JSON'
);
let CurrentPlacePath = Path.join(PlacesRoot, ...DefaultPlaceRelPath.split('/'));
let SaveQueue = Promise.resolve();

function ResolvePlacePath(RelativePath) {
  if (typeof RelativePath !== 'string' || !RelativePath.trim()) {
    return CurrentPlacePath;
  }
  const Clean = RelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const Resolved = Path.resolve(PlacesRoot, Clean);
  if (!Resolved.startsWith(`${PlacesRoot}${Path.sep}`) || !Resolved.toLowerCase().endsWith('.pbxl')) {
    throw new Error('Invalid place path');
  }
  return Resolved;
}

async function CollectPlaces(DirPath) {
  const Results = [];
  let Entries = [];
  try {
    Entries = await Fs.readdir(DirPath, { withFileTypes: true });
  } catch {
    return Results;
  }
  Entries.sort((A, B) => A.name.localeCompare(B.name));
  for (const Entry of Entries) {
    const FullPath = Path.join(DirPath, Entry.name);
    if (Entry.isDirectory()) {
      Results.push(...await CollectPlaces(FullPath));
    } else if (Entry.isFile() && Entry.name.toLowerCase().endsWith('.pbxl')) {
      const Stats = await Fs.stat(FullPath);
      Results.push({
        Name: Entry.name,
        RelativePath: Path.relative(PlacesRoot, FullPath).split(Path.sep).join('/'),
        SizeBytes: Stats.size
      });
    }
  }
  return Results;
}

IpcMain.handle('BrickColorLoad', async () =>
  JSON.parse(await Fs.readFile(BrickColorPath, 'utf8'))
);

IpcMain.handle('PlacesList', async () => {
  const AllPlaces = await CollectPlaces(PlacesRoot);
  return AllPlaces.filter((Place) => !Place.RelativePath.toUpperCase().startsWith('DEFAULTPLACES/'));
});

async function ReadPlaceArchive(TargetPath) {
  const Data = await Fs.readFile(TargetPath);
  if (Data.length === 0) {
    return {
      Workspace: {
        Id: 'Workspace',
        Name: 'Workspace',
        ClassName: 'Workspace',
        Culling: true
      },
      Items: []
    };
  }
  const PlaceArchive = unzipSync(new Uint8Array(Data));
  const SceneKey = Object.keys(PlaceArchive).find((Key) => Key.toLowerCase() === 'scene.json');
  const SceneFile = SceneKey ? PlaceArchive[SceneKey] : null;
  if (!SceneFile) {
    throw new Error('The PBXL place archive does not contain a root Scene.json file');
  }
  return JSON.parse(strFromU8(SceneFile));
}

function FormatPlaceTitle(FileName) {
  return FileName
    .replace(/\.pbxl$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function FormatCategoryName(RelPath) {
  const Parts = String(RelPath || '').split('/');
  if (Parts.length >= 3) {
    return Parts[1]
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .trim() || 'General';
  }
  return 'General';
}

function BuildLibraryMetadata(Entry, Scene, Override = null) {
  const Items = Array.isArray(Scene?.Items) ? Scene.Items : [];
  let PartCount = 0;
  let ModelCount = 0;
  let GlueCount = 0;
  let SnapCount = 0;
  let HingeCount = 0;
  let MotorCount = 0;
  for (const Item of Items) {
    if (!Item || typeof Item !== 'object') {
      continue;
    }
    if (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') PartCount += 1;
    else if (Item.ClassName === 'Model') ModelCount += 1;
    else if (Item.ClassName === 'Glue') GlueCount += 1;
    else if (Item.ClassName === 'Snap') SnapCount += 1;
    else if (Item.ClassName === 'RotateV') HingeCount += 1;
    else if (Item.ClassName === 'RotateM') MotorCount += 1;
  }

  return {
    Name: Entry.Name,
    RelativePath: Entry.RelativePath,
    SizeBytes: Entry.SizeBytes,
    Title: Override?.Title || FormatPlaceTitle(Entry.Name),
    Category: Override?.Category || FormatCategoryName(Entry.RelativePath),
    Description: Override?.Description || `${PartCount} parts in ${FormatCategoryName(Entry.RelativePath)}.`,
    Tip: Override?.Tip || '',
    PartCount,
    ModelCount,
    GlueCount,
    SnapCount,
    HingeCount,
    MotorCount,
    JointCount: GlueCount + SnapCount + HingeCount + MotorCount,
    TimeOfDay: Scene?.Lighting?.TimeOfDay || '14:00:00',
    Scene
  };
}

IpcMain.handle('LibraryPlacesList', async () => {
  const DefaultDir = Path.join(PlacesRoot, 'DEFAULTPLACES');
  const AllDefault = await CollectPlaces(DefaultDir);
  let OverridesByRel = new Map();
  try {
    const IndexPath = Path.join(DefaultDir, 'LIBRARYINDEX.JSON');
    const Entries = JSON.parse(await Fs.readFile(IndexPath, 'utf8'));
    if (Array.isArray(Entries)) {
      OverridesByRel = new Map(Entries.map((Item) => [Item.RelativePath, Item]));
    }
  } catch (Err) {
    if (Err?.code !== 'ENOENT') {
      throw Err;
    }
  }

  const Places = [];
  for (const Entry of AllDefault) {
    try {
      const FullPath = ResolvePlacePath(Entry.RelativePath);
      const Scene = await ReadPlaceArchive(FullPath);
      Places.push(BuildLibraryMetadata(Entry, Scene, OverridesByRel.get(Entry.RelativePath)));
    } catch (Err) {
      console.warn(`Skipping invalid library place ${Entry.RelativePath}:`, Err);
    }
  }
  return Places;
});

IpcMain.handle('PlaceSizeLoad', async (_Event, RelativePath) =>
  (await Fs.stat(ResolvePlacePath(RelativePath))).size
);

IpcMain.handle('BridgePing', () => undefined);

IpcMain.handle('PlaceLoad', async (_Event, RelativePath) => {
  const TargetPath = ResolvePlacePath(RelativePath);
  const Scene = await ReadPlaceArchive(TargetPath);
  CurrentPlacePath = TargetPath;
  return Scene;
});

IpcMain.handle('PlaceSave', (_Event, Scene, RelativePath) => {
  if (!Scene || !Array.isArray(Scene.Items)) {
    throw new TypeError('Scene data must contain an Items array');
  }

  const TargetPath = ResolvePlacePath(RelativePath);
  CurrentPlacePath = TargetPath;
  const SceneJson = `${JSON.stringify(Scene, null, 2)}\n`;
  const Write = async () => {
    let ArchiveEntries = {};
    try {
      const Existing = await Fs.readFile(TargetPath);
      if (Existing.length > 0) {
        ArchiveEntries = unzipSync(new Uint8Array(Existing));
      }
    } catch {
      ArchiveEntries = {};
    }
    for (const Key of Object.keys(ArchiveEntries)) {
      if (Key.toLowerCase() === 'scene.json' && Key !== 'Scene.json') {
        delete ArchiveEntries[Key];
      }
    }
    ArchiveEntries['Scene.json'] = strToU8(SceneJson);
    const PlaceArchive = zipSync(ArchiveEntries);
    await Fs.mkdir(Path.dirname(TargetPath), { recursive: true });
    const TempPath = `${TargetPath}.tmp.${process.pid}.${Date.now()}`;
    try {
      await Fs.writeFile(TempPath, PlaceArchive);
      await Fs.rename(TempPath, TargetPath);
    } catch (Err) {
      await Fs.unlink(TempPath).catch(() => {});
      throw Err;
    }
  };
  const Pending = SaveQueue.catch(() => {}).then(Write);
  SaveQueue = Pending;
  return Pending;
});

function CreateWindow() {
  const Win = new BrowserWindow({
    width: 1200,
    height: 780,
    show: false,
    maximizable: true,
    fullscreen: false,
    fullscreenable: false,
    webPreferences: {
      contextIsolation: true,
      preload: Path.join(__dirname, 'PRELOAD.JS')
    }
  });

  Win.once('ready-to-show', () => {
    Win.show();
    Win.focus();
    if (process.platform === 'darwin') {
      App.focus({ steal: true });
    }
  });

  Win.webContents.on('preload-error', (_Event, PreloadPath, Err) => {
    console.error(`Failed to load preload script ${PreloadPath}.`, Err);
  });

  Win.webContents.on('did-fail-load', (_Event, ErrorCode, ErrorDescription) => {
    console.error(`Failed to load studio window (${ErrorCode}): ${ErrorDescription}`);
  });

  Win.loadFile(Path.join(__dirname, 'POBLOXRORNSTUDIO.HTML'));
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
