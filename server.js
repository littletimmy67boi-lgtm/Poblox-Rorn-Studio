const Express = require('express');
const Fs = require('node:fs/promises');
const Path = require('path');
const { strToU8, strFromU8, unzipSync, zipSync } = require('fflate');

const Port = 3000;
const Host = '0.0.0.0';
const PlacePath = Path.join(
  __dirname,
  'Content',
  'Places',
  'YourDefaultPlace',
  'MyDefaultPlace.pbxl'
);
const BrickColorPath = Path.join(__dirname, 'Content', 'BrickColor.json');
let SaveQueue = Promise.resolve();

const App = Express();
App.use(Express.json({ limit: '10mb' }));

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

App.get('/api/place-size', async (_Req, Res, Next) => {
  try {
    const Stats = await Fs.stat(PlacePath);
    Res.json({ sizeBytes: Stats.size });
  } catch (Err) {
    Next(Err);
  }
});

App.get('/api/place', async (_Req, Res, Next) => {
  try {
    const PlaceArchive = unzipSync(new Uint8Array(await Fs.readFile(PlacePath)));
    const SceneFile = PlaceArchive['Scene.json'];
    if (!SceneFile) {
      Res.status(500).json({ error: 'The PBXL place archive does not contain a root Scene.json file' });
      return;
    }
    Res.json(JSON.parse(strFromU8(SceneFile)));
  } catch (Err) {
    Next(Err);
  }
});

App.post('/api/place', async (Req, Res, Next) => {
  const Scene = Req.body;
  if (!Scene || !Array.isArray(Scene.Items)) {
    Res.status(400).json({ error: 'Scene data must contain an Items array' });
    return;
  }

  try {
    const SceneJson = `${JSON.stringify(Scene, null, 2)}\n`;
    const PlaceArchive = zipSync({ 'Scene.json': strToU8(SceneJson) });
    const Write = () => Fs.writeFile(PlacePath, PlaceArchive);
    const Pending = SaveQueue.catch(() => {}).then(Write);
    SaveQueue = Pending;
    await Pending;
    Res.json({ ok: true, sizeBytes: PlaceArchive.length });
  } catch (Err) {
    Next(Err);
  }
});

App.get(['/', '/PobloxRornStudio.html'], (_Req, Res) => {
  Res.sendFile(Path.join(__dirname, 'PobloxRornStudio.html'));
});

App.use('/Content', Express.static(Path.join(__dirname, 'Content')));
App.use('/node_modules/fflate', Express.static(Path.join(__dirname, 'node_modules', 'fflate')));

App.use((Err, _Req, Res, _Next) => {
  console.error(Err);
  Res.status(500).json({ error: Err instanceof Error ? Err.message : 'Internal server error' });
});

App.listen(Port, Host, () => {
  console.log(`Poblox Rorn Studio running on http://${Host}:${Port}`);
});
