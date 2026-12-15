(() => {
  const Units = ['Bits', 'Bytes', 'Megabytes', 'Gigabytes'];
  let Loaded = false;
  const LiveMetrics = {
    Fps: 0,
    FrameTimeMs: 0,
    MinFps: 0,
    MaxFps: 0,
    PingMs: null
  };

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
    FpsItem.textContent = 'FPS: --.--';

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

    const FrameDeltas = [];
    let LastRafTime = null;
    let LastDisplayUpdate = 0;
    function TickFps(Now) {
      if (!Bar.isConnected) {
        return;
      }
      if (LastRafTime !== null) {
        const Delta = Now - LastRafTime;
        if (Delta > 0.25 && Delta < 500) {
          FrameDeltas.push(Delta);
          if (FrameDeltas.length > 60) {
            FrameDeltas.shift();
          }
          if (Now - LastDisplayUpdate >= 160 && FrameDeltas.length >= 2) {
            let TotalMs = 0;
            let MinDelta = Infinity;
            let MaxDelta = 0;
            for (const Ms of FrameDeltas) {
              TotalMs += Ms;
              if (Ms < MinDelta) MinDelta = Ms;
              if (Ms > MaxDelta) MaxDelta = Ms;
            }
            const AvgMs = TotalMs / FrameDeltas.length;
            const Fps = AvgMs > 0 ? 1000 / AvgMs : 0;
            LiveMetrics.Fps = Fps;
            LiveMetrics.FrameTimeMs = AvgMs;
            LiveMetrics.MaxFps = MinDelta > 0 ? 1000 / MinDelta : 0;
            LiveMetrics.MinFps = MaxDelta > 0 ? 1000 / MaxDelta : 0;
            FpsItem.textContent = `FPS: ${Fps.toFixed(2)}`;
            LastDisplayUpdate = Now;
          }
        }
      }
      LastRafTime = Now;
      window.requestAnimationFrame(TickFps);
    }
    window.requestAnimationFrame(TickFps);

    async function SamplePing() {
      if (!Bar.isConnected) {
        return;
      }
      if (typeof window.PlaceBridge?.Ping !== 'function') {
        LiveMetrics.PingMs = null;
        PingItem.textContent = 'Ping: -- ms';
        return;
      }
      try {
        const Latency = await window.PlaceBridge.Ping();
        LiveMetrics.PingMs = Latency;
        PingItem.textContent = `Ping: ${Latency} ms`;
      } catch {
        LiveMetrics.PingMs = null;
        PingItem.textContent = 'Ping: -- ms';
      }
    }

    async function RefreshSizeFromServer() {
      if (typeof window.PlaceBridge?.GetPlaceSize === 'function') {
        try {
          CurrentBytes = await window.PlaceBridge.GetPlaceSize(
            window.Explorer?.GetCurrentPlace?.()
          );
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

    let SizeDebounceTimer = null;
    function ScheduleEstimatedSizeRefresh() {
      if (SizeDebounceTimer !== null) {
        window.clearTimeout(SizeDebounceTimer);
      }
      SizeDebounceTimer = window.setTimeout(() => {
        SizeDebounceTimer = null;
        if (window.Toolbar?.IsPlaying?.()) {
          return;
        }
        const Estimated = EstimateSceneArchiveBytes();
        if (Estimated !== null) {
          CurrentBytes = Estimated;
          RenderSize();
        }
      }, 250);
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
    document.addEventListener('PlaceLoaded', () => {
      if (SizeDebounceTimer !== null) {
        window.clearTimeout(SizeDebounceTimer);
        SizeDebounceTimer = null;
      }
      RefreshSizeFromServer();
    });
    document.addEventListener('SceneDataChanged', () => {
      if (window.Toolbar?.IsPlaying?.()) {
        return;
      }
      ScheduleEstimatedSizeRefresh();
    });
    document.addEventListener('PlaceClosed', () => {
      if (SizeDebounceTimer !== null) {
        window.clearTimeout(SizeDebounceTimer);
        SizeDebounceTimer = null;
      }
      CurrentBytes = 0;
      RenderSize();
    });

    return Bar;
  }

  window.Stats = {
    Load,
    FormatPlaceSize,
    GetMetrics: () => ({ ...LiveMetrics })
  };
})();
