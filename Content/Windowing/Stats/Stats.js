(() => {
  const Units = ['Bits', 'Bytes', 'Megabytes', 'Gigabytes'];
  let Loaded = false;

  function FormatPlaceSize(Bytes, Unit) {
    const SafeBytes = Number.isFinite(Bytes) && Bytes >= 0 ? Bytes : 0;
    if (Unit === 'Bits') {
      return `${SafeBytes * 8} bits`;
    }
    if (Unit === 'Megabytes') {
      return `${(SafeBytes / (1024 * 1024)).toFixed(4)} MB`;
    }
    if (Unit === 'Gigabytes') {
      return `${(SafeBytes / (1024 * 1024 * 1024)).toFixed(7)} GB`;
    }
    return `${SafeBytes} bytes`;
  }

  function EstimateSceneArchiveBytes() {
    if (!window.fflate || !window.Explorer?.SnapshotScene) {
      return null;
    }
    const Snapshot = window.Explorer.SnapshotScene();
    if (!Snapshot) {
      return 0;
    }
    const SceneJson = `${JSON.stringify(Snapshot, null, 2)}\n`;
    return window.fflate.zipSync({
      'Scene.json': window.fflate.strToU8(SceneJson)
    }).byteLength;
  }

  function Load(Workspace = document.querySelector('.StudioWorkspace')) {
    if (!Workspace) {
      throw new Error('The studio workspace is required to load stats');
    }
    if (Loaded) {
      return Workspace.querySelector('.StatsBar');
    }
    Loaded = true;

    const Bar = document.createElement('footer');
    Bar.className = 'StatsBar';
    Bar.setAttribute('aria-label', 'Studio stats');

    const FpsItem = document.createElement('span');
    FpsItem.className = 'StatsMetric StatsFps';
    FpsItem.textContent = 'FPS: --';

    const PingItem = document.createElement('span');
    PingItem.className = 'StatsMetric StatsPing';
    PingItem.textContent = 'Ping: -- ms';

    const SizeGroup = document.createElement('span');
    SizeGroup.className = 'StatsMetric StatsPlaceSize';

    const SizeText = document.createElement('span');
    SizeText.className = 'StatsPlaceSizeValue';

    let CurrentBytes = 0;
    let CurrentUnit = 'Bytes';

    function RenderSize() {
      SizeText.textContent = `Place Size: ${FormatPlaceSize(CurrentBytes, CurrentUnit)}`;
    }

    const UnitDropdown = window.Dropdown.Create({
      Options: Units,
      Value: CurrentUnit,
      ShowValue: true,
      AriaLabel: 'Choose place size unit',
      OnChange(NextUnit) {
        CurrentUnit = NextUnit;
        RenderSize();
      }
    });

    SizeGroup.append(SizeText, UnitDropdown.Element);
    Bar.append(FpsItem, PingItem, SizeGroup);
    Workspace.append(Bar);
    RenderSize();

    let FrameCount = 0;
    let SampleStart = performance.now();
    function TickFps(Now) {
      if (!Bar.isConnected) {
        return;
      }
      FrameCount += 1;
      const Elapsed = Now - SampleStart;
      if (Elapsed >= 500) {
        const Fps = Math.round(FrameCount / (Elapsed / 1000));
        FpsItem.textContent = `FPS: ${Fps}`;
        FrameCount = 0;
        SampleStart = Now;
      }
      window.requestAnimationFrame(TickFps);
    }
    window.requestAnimationFrame(TickFps);

    async function SamplePing() {
      if (!Bar.isConnected) {
        return;
      }
      if (typeof window.PlaceBridge?.Ping !== 'function') {
        PingItem.textContent = 'Ping: -- ms';
        return;
      }
      try {
        const Latency = await window.PlaceBridge.Ping();
        PingItem.textContent = `Ping: ${Latency} ms`;
      } catch {
        PingItem.textContent = 'Ping: -- ms';
      }
    }

    async function RefreshSizeFromServer() {
      if (typeof window.PlaceBridge?.GetPlaceSize === 'function') {
        try {
          CurrentBytes = await window.PlaceBridge.GetPlaceSize();
          RenderSize();
          return;
        } catch {
        }
      }
      const Estimated = EstimateSceneArchiveBytes();
      if (Estimated !== null) {
        CurrentBytes = Estimated;
        RenderSize();
      }
    }

    SamplePing();
    const PingTimer = window.setInterval(() => {
      if (!Bar.isConnected) {
        window.clearInterval(PingTimer);
        return;
      }
      SamplePing();
    }, 2000);

    window.addEventListener('PlaceSizeUpdated', (Event) => {
      if (Number.isFinite(Event.detail?.SizeBytes)) {
        CurrentBytes = Event.detail.SizeBytes;
        RenderSize();
      }
    });
    document.addEventListener('PlaceLoaded', RefreshSizeFromServer);
    document.addEventListener('SceneDataChanged', () => {
      const Estimated = EstimateSceneArchiveBytes();
      if (Estimated !== null) {
        CurrentBytes = Estimated;
        RenderSize();
      }
    });
    document.addEventListener('PlaceClosed', () => {
      CurrentBytes = 0;
      RenderSize();
    });

    return Bar;
  }

  window.Stats = { Load, FormatPlaceSize };
})();
