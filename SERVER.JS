const Express = require('express');
const Fs = require('node:fs/promises');
const Path = require('path');
const { strToU8, strFromU8, unzipSync, zipSync } = require('fflate');

const Port = 3000;
const Host = '0.0.0.0';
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
    const Err = new Error('Invalid place path');
    Err.status = 400;
    throw Err;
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

async function ReadPlaceScene(FilePath) {
  const Data = await Fs.readFile(FilePath);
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

const App = Express();
App.use(Express.json({ limit: '50mb' }));

App.get('/api/brick-colors', async (_Req, Res, Next) => {
  try {
    const Data = JSON.parse(await Fs.readFile(BrickColorPath, 'utf8'));
    Res.json(Data);
  } catch (Err) {
    Next(Err);
  }
});

App.get('/api/ping', (_Req, Res) => {
  Res.status(204).end();
});

App.get('/api/places', async (_Req, Res, Next) => {
  try {
    const AllPlaces = await CollectPlaces(PlacesRoot);
    const UserPlaces = AllPlaces.filter((Place) => !Place.RelativePath.toUpperCase().startsWith('DEFAULTPLACES/'));
    Res.json({ places: UserPlaces });
  } catch (Err) {
    Next(Err);
  }
});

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

App.get('/api/library-places', async (_Req, Res, Next) => {
  try {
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
        const Scene = await ReadPlaceScene(FullPath);
        Places.push(BuildLibraryMetadata(Entry, Scene, OverridesByRel.get(Entry.RelativePath)));
      } catch (Err) {
        console.warn(`Skipping invalid library place ${Entry.RelativePath}:`, Err);
      }
    }
    Res.json({ places: Places });
  } catch (Err) {
    Next(Err);
  }
});

App.get('/api/place-size', async (Req, Res, Next) => {
  try {
    const TargetPath = ResolvePlacePath(Req.query.path);
    const Stats = await Fs.stat(TargetPath);
    Res.json({ sizeBytes: Stats.size });
  } catch (Err) {
    Next(Err);
  }
});

App.get('/api/place', async (Req, Res, Next) => {
  try {
    const TargetPath = ResolvePlacePath(Req.query.path);
    const Scene = await ReadPlaceScene(TargetPath);
    CurrentPlacePath = TargetPath;
    Res.json(Scene);
  } catch (Err) {
    Next(Err);
  }
});

App.post('/api/place', async (Req, Res, Next) => {
  const Scene = Req.body?.Scene ?? Req.body;
  if (!Scene || !Array.isArray(Scene.Items)) {
    Res.status(400).json({ error: 'Scene data must contain an Items array' });
    return;
  }

  try {
    const TargetPath = ResolvePlacePath(Req.query.path || Req.body?.path);
    CurrentPlacePath = TargetPath;
    const SceneJson = `${JSON.stringify(Scene, null, 2)}\n`;
    let WrittenSize = 0;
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
      WrittenSize = PlaceArchive.length;
    };
    const Pending = SaveQueue.catch(() => {}).then(Write);
    SaveQueue = Pending;
    await Pending;
    Res.json({ ok: true, sizeBytes: WrittenSize });
  } catch (Err) {
    Next(Err);
  }
});

App.get(['/', '/POBLOXRORNSTUDIO.HTML', '/PobloxRornStudio.html'], (_Req, Res) => {
  Res.sendFile(Path.join(__dirname, 'POBLOXRORNSTUDIO.HTML'));
});

App.use('/CONTENT', Express.static(Path.join(__dirname, 'CONTENT')));
App.use('/node_modules/fflate', Express.static(Path.join(__dirname, 'node_modules', 'fflate')));

App.use((Err, _Req, Res, _Next) => {
  console.error(Err);
  Res.status(Err?.status || 500).json({
    error: Err instanceof Error ? Err.message : 'Internal server error'
  });
});

App.listen(Port, Host, () => {
  console.log(`Poblox Rorn Studio running on http://${Host}:${Port}`);
});
