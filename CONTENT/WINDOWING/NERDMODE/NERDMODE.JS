(() => {
  const StudioVersion = 'v0.0.1';
  let WindowEl = null;
  let RefreshTimer = null;
  let Fields = null;
  let IsOpen = false;
  let ListenersAttached = false;

  function CountSceneParts() {
    const Items = window.Explorer?.GetItems?.() ?? [];
    let Count = 0;
    for (const Item of Items) {
      if (Item?.ClassName === 'BasePart') {
        Count += 1;
      }
    }
    return Count;
  }

  function UpdateMetrics() {
    if (!IsOpen || !Fields) {
      return;
    }
    const StatsMetrics = window.Stats?.GetMetrics?.() ?? {
      Fps: 0,
      FrameTimeMs: 0,
      MinFps: 0,
      MaxFps: 0,
      PingMs: null
    };
    const HasFps = Number.isFinite(StatsMetrics.Fps) && StatsMetrics.Fps > 0;
    Fields.Fps.textContent = HasFps ? StatsMetrics.Fps.toFixed(2) : '--.--';
    Fields.FrameTime.textContent = Number.isFinite(StatsMetrics.FrameTimeMs) && StatsMetrics.FrameTimeMs > 0
      ? `${StatsMetrics.FrameTimeMs.toFixed(2)} ms`
      : '--.-- ms';
    Fields.FpsRange.textContent = Number.isFinite(StatsMetrics.MinFps) && StatsMetrics.MinFps > 0
      ? `${StatsMetrics.MinFps.toFixed(2)} - ${StatsMetrics.MaxFps.toFixed(2)}`
      : '--.--';
    Fields.Ping.textContent = Number.isFinite(StatsMetrics.PingMs)
      ? `${StatsMetrics.PingMs} ms`
      : '-- ms';

    const Contacts = window.Collision?.GetLastContactCount?.() ?? 0;
    const Playing = Boolean(window.Toolbar?.IsPlaying?.());
    Fields.Collisions.textContent = Playing ? String(Contacts) : `${Contacts} (paused)`;
    Fields.Parts.textContent = String(CountSceneParts());
    Fields.Version.textContent = `PRStudio ${StudioVersion}`;
  }

  function EnsureMounted() {
    if (WindowEl && WindowEl.isConnected) {
      return WindowEl;
    }
    const DockLeft = document.querySelector('.WindowDockLeft');
    if (!DockLeft) {
      return null;
    }

    WindowEl = document.createElement('section');
    WindowEl.className = 'Window WindowNerdMode';
    WindowEl.hidden = true;
    WindowEl.setAttribute('aria-label', 'Nerd Mode');

    const Header = document.createElement('header');
    Header.className = 'WindowHeader';

    const Title = document.createElement('h2');
    Title.className = 'WindowTitle';
    Title.textContent = 'Nerd Mode';

    const CloseBtn = document.createElement('button');
    CloseBtn.className = 'WindowClose';
    CloseBtn.type = 'button';
    CloseBtn.setAttribute('aria-label', 'Close Nerd Mode');
    CloseBtn.textContent = 'X';
    CloseBtn.addEventListener('click', () => SetOpen(false));

    Header.append(Title, CloseBtn);

    const Content = document.createElement('div');
    Content.className = 'WindowContent';
    Content.setAttribute('aria-label', 'Nerd Mode content');

    const List = document.createElement('dl');
    List.className = 'NerdModeList';

    const MakeRow = (LabelText) => {
      const Dt = document.createElement('dt');
      Dt.className = 'NerdModeLabel';
      Dt.textContent = LabelText;
      const Dd = document.createElement('dd');
      Dd.className = 'NerdModeValue';
      List.append(Dt, Dd);
      return Dd;
    };

    Fields = {
      Fps: MakeRow('FPS'),
      FrameTime: MakeRow('Frame Time'),
      FpsRange: MakeRow('FPS Min / Max'),
      Ping: MakeRow('Ping'),
      Collisions: MakeRow('Collisions'),
      Parts: MakeRow('Scene Parts'),
      Version: MakeRow('Version')
    };

    Content.append(List);
    WindowEl.append(Header, Content);
    DockLeft.append(WindowEl);
    return WindowEl;
  }

  function StopRefresh() {
    if (RefreshTimer !== null) {
      window.clearInterval(RefreshTimer);
      RefreshTimer = null;
    }
  }

  function SetOpen(NextOpen) {
    const El = EnsureMounted();
    if (!El) {
      return false;
    }
    IsOpen = Boolean(NextOpen);
    El.hidden = !IsOpen;
    StopRefresh();
    if (IsOpen) {
      UpdateMetrics();
      RefreshTimer = window.setInterval(UpdateMetrics, 200);
    }
    return IsOpen;
  }

  function Toggle() {
    return SetOpen(!IsOpen);
  }

  function IsInTextInput(Target) {
    if (!(Target instanceof Element)) {
      return false;
    }
    if (Target.closest('textarea, [contenteditable="true"]')) {
      return true;
    }
    const Input = Target.closest('input');
    if (!Input) {
      return false;
    }
    const Type = (Input.type || 'text').toLowerCase();
    return Type !== 'checkbox' && Type !== 'radio' && Type !== 'button' && Type !== 'range' && Type !== 'color';
  }

  function HandleKeyDown(Event) {
    if ((!Event.ctrlKey && !Event.metaKey) || Event.altKey || Event.shiftKey) {
      return;
    }
    if (IsInTextInput(Event.target)) {
      return;
    }
    if (Event.code !== 'KeyI' && Event.key.toLowerCase() !== 'i') {
      return;
    }
    Event.preventDefault();
    Event.stopPropagation();
    Toggle();
  }

  function Init() {
    EnsureMounted();
    if (!ListenersAttached) {
      window.addEventListener('keydown', HandleKeyDown, true);
      document.addEventListener('SceneDataChanged', UpdateMetrics);
      document.addEventListener('PlaceLoaded', UpdateMetrics);
      document.addEventListener('PlaceClosed', UpdateMetrics);
      document.addEventListener('StudioPlayStateChanged', UpdateMetrics);
      ListenersAttached = true;
    }
  }

  window.NerdMode = {
    Init,
    Toggle,
    SetOpen,
    IsOpen: () => IsOpen,
    Version: StudioVersion
  };
})();
