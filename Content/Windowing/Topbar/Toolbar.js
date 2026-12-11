(() => {
  const SvgNs = 'http://www.w3.org/2000/svg';
  const ValidTools = new Set(['Select', 'Move', 'Resize']);
  const ValidResizeModes = new Set(['Single', 'Both', 'Stretch', 'BothStretch']);
  let ActiveTool = 'Select';
  let StretchEnabled = false;
  let BothToggled = false;
  let HostKeyHeld = false;
  let IsPlaying = false;
  let PlaySnapshot = null;
  let PlayButton = null;
  const ToolButtons = new Map();
  const ResizeModeButtons = new Map();

  function CreateSvg() {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.setAttribute('viewBox', '0 0 18 18');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');
    return Svg;
  }

  function CreatePath(Data, Stroke, StrokeWidth = '1.5', Fill = 'none') {
    const Path = document.createElementNS(SvgNs, 'path');
    Path.setAttribute('d', Data);
    Path.setAttribute('fill', Fill);
    Path.setAttribute('stroke', Stroke);
    Path.setAttribute('stroke-width', StrokeWidth);
    Path.setAttribute('stroke-linecap', 'round');
    Path.setAttribute('stroke-linejoin', 'round');
    return Path;
  }

  function CreateCircle(Cx, Cy, Radius, Fill = 'currentColor') {
    const Circle = document.createElementNS(SvgNs, 'circle');
    Circle.setAttribute('cx', String(Cx));
    Circle.setAttribute('cy', String(Cy));
    Circle.setAttribute('r', String(Radius));
    Circle.setAttribute('fill', Fill);
    return Circle;
  }

  function CreateDivider() {
    const Divider = document.createElement('div');
    Divider.className = 'ToolbarDivider';
    Divider.setAttribute('role', 'separator');
    Divider.setAttribute('aria-orientation', 'vertical');
    return Divider;
  }

  function CreateSelectIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreatePath('M4.5 2.5v11.5l3.2-3 2.5 4.3 1.6-.9-2.5-4.3h4.4z', 'currentColor', '1.2', 'currentColor')
    );
    return Svg;
  }

  function CreateMoveIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreatePath('M6.5 11.5V3M4.4 5.1 6.5 3l2.1 2.1', 'currentColor', '1.5'),
      CreatePath('M6.5 11.5H15M12.9 9.4 15 11.5l-2.1 2.1', 'currentColor', '1.5'),
      CreatePath('M6.5 11.5 2.7 15.3M2.7 12.6v2.7h2.7', 'currentColor', '1.5')
    );
    return Svg;
  }

  function CreateResizeIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreatePath('M6.5 11.5V5.6', 'currentColor', '1.3'),
      CreatePath('M6.5 11.5h5.9', 'currentColor', '1.3'),
      CreatePath('M6.5 11.5 4.2 13.8', 'currentColor', '1.3'),
      CreateCircle(6.5, 3.8, 2, 'currentColor'),
      CreateCircle(14.2, 11.5, 2, 'currentColor'),
      CreateCircle(3, 15, 2, 'currentColor')
    );
    return Svg;
  }

  function CreatePlayIcon() {
    const Svg = CreateSvg();
    Svg.append(CreatePath('M4.5 3 14.5 9 4.5 15z', '#17752a', '1.1', '#1f9d3a'));
    return Svg;
  }

  function CreatePauseIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreatePath('M4.5 3.5h3v11h-3z', '#a61c1c', '1', '#d12c2c'),
      CreatePath('M10.5 3.5h3v11h-3z', '#a61c1c', '1', '#d12c2c')
    );
    return Svg;
  }

  function UpdateToolButtons() {
    for (const [Tool, Button] of ToolButtons) {
      const Active = Tool === ActiveTool;
      Button.setAttribute('aria-pressed', String(Active));
      Button.dataset.active = String(Active);
    }
  }

  function IsBothActive() {
    return BothToggled || HostKeyHeld;
  }

  function GetResizeOptions() {
    const Both = IsBothActive();
    const Stretch = StretchEnabled;
    let Mode = 'Single';
    if (Both && Stretch) {
      Mode = 'BothStretch';
    } else if (Both) {
      Mode = 'Both';
    } else if (Stretch) {
      Mode = 'Stretch';
    }
    return { Mode, Both, Stretch };
  }

  function GetResizeMode() {
    return GetResizeOptions().Mode;
  }

  function UpdateResizeModeButtons() {
    const { Both, Stretch } = GetResizeOptions();
    const States = {
      Single: !Both && !Stretch,
      Both,
      Stretch
    };
    for (const [Mode, Button] of ResizeModeButtons) {
      const Active = Boolean(States[Mode]);
      Button.setAttribute('aria-pressed', String(Active));
      Button.dataset.active = String(Active);
    }
  }

  function EmitResizeModeChanged(PreviousMode) {
    const Options = GetResizeOptions();
    UpdateResizeModeButtons();
    if (Options.Mode !== PreviousMode) {
      document.dispatchEvent(new CustomEvent('StudioResizeModeChanged', {
        detail: Options
      }));
    }
  }

  function SetResizeMode(Mode) {
    if (!ValidResizeModes.has(Mode)) {
      throw new RangeError(`Unknown resize mode: ${Mode}`);
    }
    const PreviousMode = GetResizeMode();
    if (Mode === 'Single') {
      BothToggled = false;
      StretchEnabled = false;
    } else if (Mode === 'Both') {
      BothToggled = true;
      StretchEnabled = false;
    } else if (Mode === 'Stretch') {
      BothToggled = false;
      StretchEnabled = true;
    } else {
      BothToggled = true;
      StretchEnabled = true;
    }
    EmitResizeModeChanged(PreviousMode);
  }

  function ToggleBothMode() {
    const PreviousMode = GetResizeMode();
    BothToggled = !BothToggled;
    EmitResizeModeChanged(PreviousMode);
  }

  function ToggleStretchMode() {
    const PreviousMode = GetResizeMode();
    StretchEnabled = !StretchEnabled;
    EmitResizeModeChanged(PreviousMode);
  }

  function UpdatePlayButton() {
    if (!PlayButton) {
      return;
    }
    PlayButton.dataset.playing = String(IsPlaying);
    PlayButton.setAttribute('aria-pressed', String(IsPlaying));
    PlayButton.setAttribute('aria-label', IsPlaying ? 'Pause' : 'Play');
    PlayButton.title = IsPlaying ? 'Pause (Reset changes)' : 'Play';
    PlayButton.replaceChildren(IsPlaying ? CreatePauseIcon() : CreatePlayIcon());
  }

  function ResetPlayState() {
    IsPlaying = false;
    PlaySnapshot = null;
    UpdatePlayButton();
  }

  function TogglePlayState() {
    if (!IsPlaying) {
      PlaySnapshot = window.Explorer?.GetWorkspace?.() ? window.Explorer.SnapshotScene() : null;
      IsPlaying = true;
      UpdatePlayButton();
      document.dispatchEvent(new CustomEvent('StudioPlayStateChanged', {
        detail: { Playing: true }
      }));
      return;
    }

    const Snapshot = PlaySnapshot;
    IsPlaying = false;
    PlaySnapshot = null;
    UpdatePlayButton();
    window.Select?.CancelTargetPick?.();

    if (Snapshot && window.Explorer?.GetWorkspace?.() && window.Explorer?.RestoreScene) {
      const Current = window.Explorer.SnapshotScene();
      if (Current && JSON.stringify(Current) !== JSON.stringify(Snapshot)) {
        window.Explorer.RestoreScene(Snapshot).catch((Err) => {
          console.error('Unable to reset scene changes on pause.', Err);
        });
      }
    }

    document.dispatchEvent(new CustomEvent('StudioPlayStateChanged', {
      detail: { Playing: false }
    }));
  }

  function SetActiveTool(Tool) {
    if (!ValidTools.has(Tool)) {
      throw new RangeError(`Unknown transform tool: ${Tool}`);
    }
    if (ActiveTool === Tool) {
      return;
    }
    ActiveTool = Tool;
    UpdateToolButtons();
    document.dispatchEvent(new CustomEvent('StudioToolChanged', {
      detail: { Tool: ActiveTool }
    }));
  }

  function GetActiveTool() {
    return ActiveTool;
  }

  const ToolShortcuts = {
    '1': 'Select',
    '2': 'Move',
    '3': 'Resize',
    Digit1: 'Select',
    Digit2: 'Move',
    Digit3: 'Resize'
  };
  let ShortcutAttached = false;

  function IsInEditableTarget(Target) {
    return Target instanceof Element &&
      Boolean(Target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function HandleKeyDown(Event) {
    const InEditable = IsInEditableTarget(Event.target);

    if ((Event.key === 'Control' || Event.key === 'Meta') && !InEditable) {
      if (!HostKeyHeld) {
        const PreviousMode = GetResizeMode();
        HostKeyHeld = true;
        EmitResizeModeChanged(PreviousMode);
      }
      return;
    }

    if ((!Event.ctrlKey && !Event.metaKey) || Event.altKey || Event.shiftKey || InEditable) {
      return;
    }

    if (Event.code === 'Backquote' || Event.key === '`' || Event.key === '~') {
      Event.preventDefault();
      ToggleBothMode();
      return;
    }

    const Tool = ToolShortcuts[Event.key] ?? ToolShortcuts[Event.code];
    if (!Tool) {
      return;
    }

    Event.preventDefault();
    SetActiveTool(Tool);
  }

  function HandleKeyUp(Event) {
    if (Event.key !== 'Control' && Event.key !== 'Meta') {
      return;
    }
    if (!Event.ctrlKey && !Event.metaKey && HostKeyHeld) {
      const PreviousMode = GetResizeMode();
      HostKeyHeld = false;
      EmitResizeModeChanged(PreviousMode);
    }
  }

  function ClearHeldHostKey() {
    if (HostKeyHeld) {
      const PreviousMode = GetResizeMode();
      HostKeyHeld = false;
      EmitResizeModeChanged(PreviousMode);
    }
  }

  function Load(Workspace = document.querySelector('.StudioWorkspace')) {
    if (!Workspace) {
      throw new Error('The studio workspace is required to load the toolbar');
    }

    const Canvas = Workspace.querySelector('.SceneCanvas');
    if (!Canvas) {
      throw new Error('The scene viewport is required to load the toolbar');
    }

    const Toolbar = document.createElement('header');
    Toolbar.className = 'StudioToolbar';
    Toolbar.setAttribute('aria-label', 'Studio toolbar');

    const Tools = document.createElement('div');
    Tools.className = 'ToolbarTools';
    window.Undo.Load(Tools);

    const DeleteButton = document.createElement('button');
    DeleteButton.className = 'ToolbarDelete';
    DeleteButton.type = 'button';
    DeleteButton.setAttribute('aria-label', 'Delete selected parts');
    DeleteButton.title = 'Delete selected parts (Delete)';
    DeleteButton.disabled = true;

    const Icon = CreateSvg();
    Icon.append(
      CreatePath('M6 6 15 13M6 12 15 5', 'currentColor', '1.5'),
      CreatePath('M5 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'currentColor', '1.5')
    );
    DeleteButton.append(Icon);

    const UpdateDeleteButton = () => {
      const SceneItems = new Set(window.Explorer?.GetItems?.() ?? []);
      DeleteButton.disabled = !window.Select?.GetSelected()
        .some((Item) => SceneItems.has(Item));
    };
    DeleteButton.addEventListener('click', () => {
      DeleteButton.disabled = true;
      window.Explorer.DeleteSelected()
        .catch((Err) => console.error('Unable to delete selected scene items.', Err))
        .finally(UpdateDeleteButton);
    });
    document.addEventListener('SceneSelectionChange', UpdateDeleteButton);
    document.addEventListener('PlaceClosed', UpdateDeleteButton);
    document.addEventListener('PlaceLoaded', UpdateDeleteButton);

    const TransformTools = document.createElement('div');
    TransformTools.className = 'ToolbarTransformTools';
    TransformTools.setAttribute('role', 'group');
    TransformTools.setAttribute('aria-label', 'Transform tools');

    const ToolDefs = [
      { Name: 'Select', Label: 'Select tool', Shortcut: '1', CreateIcon: CreateSelectIcon },
      { Name: 'Move', Label: 'Move tool', Shortcut: '2', CreateIcon: CreateMoveIcon },
      { Name: 'Resize', Label: 'Resize tool', Shortcut: '3', CreateIcon: CreateResizeIcon }
    ];
    ToolButtons.clear();
    for (const ToolDef of ToolDefs) {
      const Button = document.createElement('button');
      Button.className = 'ToolbarToolButton';
      Button.type = 'button';
      Button.dataset.tool = ToolDef.Name;
      Button.setAttribute('aria-label', ToolDef.Label);
      Button.title = `${ToolDef.Name} (Ctrl+${ToolDef.Shortcut} / Cmd+${ToolDef.Shortcut})`;
      Button.append(ToolDef.CreateIcon());
      Button.addEventListener('click', () => SetActiveTool(ToolDef.Name));
      ToolButtons.set(ToolDef.Name, Button);
      TransformTools.append(Button);
    }
    UpdateToolButtons();

    const ResizeModes = document.createElement('div');
    ResizeModes.className = 'ToolbarResizeModes';
    ResizeModes.setAttribute('role', 'group');
    ResizeModes.setAttribute('aria-label', 'Resize modes');

    const ResizeModeDefs = [
      { Name: 'Single', Title: 'Single resize mode' },
      { Name: 'Both', Title: 'Both sides resize mode (Hold Ctrl/Cmd or Ctrl+`/Cmd+`)' },
      { Name: 'Stretch', Title: 'Stretch geometry resize mode' }
    ];
    ResizeModeButtons.clear();
    for (const ModeDef of ResizeModeDefs) {
      const Button = document.createElement('button');
      Button.className = 'ToolbarResizeModeButton';
      Button.type = 'button';
      Button.dataset.resizeMode = ModeDef.Name;
      Button.textContent = ModeDef.Name;
      Button.title = ModeDef.Title;
      Button.addEventListener('click', () => {
        if (ModeDef.Name === 'Both') {
          ToggleBothMode();
        } else if (ModeDef.Name === 'Stretch') {
          ToggleStretchMode();
        } else {
          SetResizeMode('Single');
        }
      });
      ResizeModeButtons.set(ModeDef.Name, Button);
      ResizeModes.append(Button);
    }
    UpdateResizeModeButtons();

    PlayButton = document.createElement('button');
    PlayButton.className = 'ToolbarPlayButton';
    PlayButton.type = 'button';
    PlayButton.addEventListener('click', TogglePlayState);
    ResetPlayState();

    if (!ShortcutAttached) {
      document.addEventListener('keydown', HandleKeyDown);
      document.addEventListener('keyup', HandleKeyUp);
      window.addEventListener('blur', ClearHeldHostKey);
      document.addEventListener('PlaceClosed', () => {
        ClearHeldHostKey();
        ResetPlayState();
      });
      document.addEventListener('PlaceLoaded', ResetPlayState);
      ShortcutAttached = true;
    }

    Tools.append(
      DeleteButton,
      CreateDivider(),
      TransformTools,
      CreateDivider(),
      ResizeModes,
      CreateDivider(),
      PlayButton
    );

    const Tabs = document.createElement('div');
    Tabs.className = 'SceneTabs';
    Tabs.setAttribute('role', 'tablist');
    Tabs.setAttribute('aria-label', 'Open places');

    const Tab = document.createElement('div');
    Tab.className = 'SceneTab';
    Tab.setAttribute('role', 'tab');
    Tab.setAttribute('aria-selected', 'true');
    Tab.dataset.place = 'MyDefaultPlace.pbxl';

    const TabName = document.createElement('span');
    TabName.className = 'SceneTabName';
    TabName.textContent = 'MyDefaultPlace.pbxl';

    const CloseButton = document.createElement('button');
    CloseButton.className = 'SceneTabClose';
    CloseButton.type = 'button';
    CloseButton.setAttribute('aria-label', 'Close MyDefaultPlace.pbxl');
    CloseButton.title = 'Close place';
    CloseButton.textContent = 'X';
    CloseButton.addEventListener('click', () => {
      Tab.remove();
      Canvas.removeAttribute('data-place');
      Canvas.setAttribute('aria-label', 'Blank viewport');
      document.dispatchEvent(new CustomEvent('PlaceClosed', {
        detail: { Name: TabName.textContent }
      }));
    });

    Tab.append(TabName, CloseButton);
    Tabs.append(Tab);
    Toolbar.append(Tools, Tabs);
    Workspace.insertBefore(Toolbar, Canvas);
    Canvas.dataset.place = 'MyDefaultPlace.pbxl';

    return Toolbar;
  }

  window.Toolbar = {
    Load,
    GetActiveTool,
    SetActiveTool,
    GetResizeMode,
    GetResizeOptions,
    SetResizeMode,
    IsPlaying: () => IsPlaying
  };
})();