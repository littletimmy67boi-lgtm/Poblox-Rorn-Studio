(() => {
  const SvgNs = 'http://www.w3.org/2000/svg';
  const ValidTools = new Set(['Select', 'Move', 'Resize']);
  const ValidResizeModes = new Set(['Single', 'Both', 'Stretch', 'BothStretch']);
  let ActiveTool = 'Select';
  let StretchEnabled = false;
  let BothToggled = false;
  let HostKeyHeld = false;
  let IsPlaying = false;
  let PlayMode = null;
  let PlaySnapshot = null;
  let PlayButton = null;
  let PlayCharacterButton = null;
  const ToolButtons = new Map();
  const ResizeModeButtons = new Map();

  function CreateSvg() {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.setAttribute('viewBox', '0 0 16 16');
    Svg.setAttribute('shape-rendering', 'crispEdges');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');
    return Svg;
  }

  function CreateRect(X, Y, Width, Height, Fill = 'currentColor') {
    const Rect = document.createElementNS(SvgNs, 'rect');
    Rect.setAttribute('x', String(X));
    Rect.setAttribute('y', String(Y));
    Rect.setAttribute('width', String(Width));
    Rect.setAttribute('height', String(Height));
    Rect.setAttribute('fill', Fill);
    return Rect;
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
      CreateRect(4, 2, 1, 11),
      CreateRect(5, 3, 1, 9),
      CreateRect(6, 4, 1, 7),
      CreateRect(7, 5, 1, 7),
      CreateRect(8, 6, 1, 8),
      CreateRect(9, 7, 1, 3),
      CreateRect(9, 12, 1, 3),
      CreateRect(10, 8, 1, 2),
      CreateRect(10, 13, 1, 1),
      CreateRect(11, 9, 2, 1)
    );
    return Svg;
  }

  function CreateMoveIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(5, 3, 2, 8),
      CreateRect(4, 4, 4, 1),
      CreateRect(3, 5, 1, 1),
      CreateRect(8, 5, 1, 1),
      CreateRect(5, 9, 9, 2),
      CreateRect(12, 8, 1, 4),
      CreateRect(11, 7, 1, 1),
      CreateRect(11, 12, 1, 1),
      CreateRect(4, 11, 2, 2),
      CreateRect(3, 12, 2, 2),
      CreateRect(2, 11, 1, 3),
      CreateRect(2, 13, 3, 1)
    );
    return Svg;
  }

  function CreateResizeIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(4, 1, 4, 4),
      CreateRect(5, 5, 2, 6),
      CreateRect(5, 9, 7, 2),
      CreateRect(11, 8, 4, 4),
      CreateRect(4, 10, 2, 2),
      CreateRect(1, 11, 4, 4)
    );
    return Svg;
  }

  function CreatePlayIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(3, 2, 2, 12, '#17752a'),
      CreateRect(5, 3, 2, 10, '#17752a'),
      CreateRect(7, 4, 2, 8, '#17752a'),
      CreateRect(9, 5, 2, 6, '#17752a'),
      CreateRect(11, 6, 2, 4, '#17752a'),
      CreateRect(13, 7, 1, 2, '#17752a'),
      CreateRect(4, 3, 1, 10, '#1f9d3a'),
      CreateRect(5, 4, 2, 8, '#1f9d3a'),
      CreateRect(7, 5, 2, 6, '#1f9d3a'),
      CreateRect(9, 6, 2, 4, '#1f9d3a'),
      CreateRect(11, 7, 1, 2, '#1f9d3a')
    );
    return Svg;
  }

  function CreatePlayCharacterIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(3, 2, 2, 12, '#a37100'),
      CreateRect(5, 3, 2, 10, '#a37100'),
      CreateRect(7, 4, 2, 8, '#a37100'),
      CreateRect(9, 5, 2, 6, '#a37100'),
      CreateRect(11, 6, 2, 4, '#a37100'),
      CreateRect(13, 7, 1, 2, '#a37100'),
      CreateRect(4, 3, 1, 10, '#f5c418'),
      CreateRect(5, 4, 2, 8, '#f5c418'),
      CreateRect(7, 5, 2, 6, '#f5c418'),
      CreateRect(9, 6, 2, 4, '#f5c418'),
      CreateRect(11, 7, 1, 2, '#f5c418')
    );
    return Svg;
  }

  function CreatePauseIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(3, 2, 4, 12, '#a61c1c'),
      CreateRect(9, 2, 4, 12, '#a61c1c'),
      CreateRect(4, 3, 2, 10, '#d12c2c'),
      CreateRect(10, 3, 2, 10, '#d12c2c')
    );
    return Svg;
  }

  function CreateHelpIcon() {
    const Svg = CreateSvg();
    Svg.append(
      CreateRect(4, 1, 8, 1, '#4b5563'),
      CreateRect(3, 2, 1, 1, '#4b5563'),
      CreateRect(2, 3, 1, 10, '#4b5563'),
      CreateRect(3, 13, 1, 1, '#4b5563'),
      CreateRect(4, 14, 7, 1, '#4b5563'),
      CreateRect(12, 2, 1, 1, '#4b5563'),
      CreateRect(13, 3, 1, 8, '#4b5563'),
      CreateRect(12, 11, 1, 1, '#4b5563'),
      CreateRect(11, 12, 1, 2, '#4b5563'),
      CreateRect(4, 2, 8, 1, '#ffffff'),
      CreateRect(3, 3, 10, 8, '#ffffff'),
      CreateRect(3, 11, 9, 2, '#ffffff'),
      CreateRect(4, 13, 7, 1, '#ffffff'),
      CreateRect(10, 11, 2, 1, '#cbd5e1'),
      CreateRect(10, 12, 1, 1, '#cbd5e1'),
      CreateRect(10, 11, 1, 1, '#64748b'),
      CreateRect(6, 4, 3, 1, '#1d5fd6'),
      CreateRect(5, 5, 2, 1, '#1d5fd6'),
      CreateRect(8, 5, 2, 2, '#1d5fd6'),
      CreateRect(7, 7, 2, 1, '#1d5fd6'),
      CreateRect(7, 8, 1, 2, '#1d5fd6'),
      CreateRect(7, 11, 1, 1, '#1d5fd6')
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
    if (PlayButton) {
      const ActivePhysics = IsPlaying && PlayMode === 'physics';
      PlayButton.dataset.playing = String(ActivePhysics);
      PlayButton.setAttribute('aria-pressed', String(ActivePhysics));
      PlayButton.setAttribute('aria-label', ActivePhysics ? 'Pause' : 'Play');
      PlayButton.title = ActivePhysics ? 'Pause (Reset changes)' : 'Play';
      PlayButton.replaceChildren(ActivePhysics ? CreatePauseIcon() : CreatePlayIcon());
    }
    if (PlayCharacterButton) {
      const ActiveChar = IsPlaying && PlayMode === 'character';
      PlayCharacterButton.dataset.playing = String(ActiveChar);
      PlayCharacterButton.setAttribute('aria-pressed', String(ActiveChar));
      PlayCharacterButton.setAttribute('aria-label', ActiveChar ? 'Pause Player' : 'Play Here (Spawn Player)');
      PlayCharacterButton.title = ActiveChar ? 'Pause (Reset changes)' : 'Play as Character';
      PlayCharacterButton.replaceChildren(ActiveChar ? CreatePauseIcon() : CreatePlayCharacterIcon());
    }
  }

  function ResetPlayState() {
    IsPlaying = false;
    PlayMode = null;
    PlaySnapshot = null;
    UpdatePlayButton();
  }

  function TogglePlayState(RequestedMode = 'physics') {
    if (!IsPlaying) {
      PlaySnapshot = window.Explorer?.GetWorkspace?.() ? window.Explorer.SnapshotScene() : null;
      IsPlaying = true;
      PlayMode = RequestedMode === 'character' ? 'character' : 'physics';
      UpdatePlayButton();
      document.dispatchEvent(new CustomEvent('StudioPlayStateChanged', {
        detail: { Playing: true, Mode: PlayMode }
      }));
      return;
    }

    const PreviousMode = PlayMode;
    const Snapshot = PlaySnapshot;
    IsPlaying = false;
    PlayMode = null;
    PlaySnapshot = null;
    UpdatePlayButton();
    window.Select?.CancelTargetPick?.();
    window.SurfaceTool?.Cancel?.();

    document.dispatchEvent(new CustomEvent('StudioPlayStateChanged', {
      detail: { Playing: false, Mode: PreviousMode }
    }));

    if (Snapshot && window.Explorer?.GetWorkspace?.() && window.Explorer?.RestoreScene) {
      const Current = window.Explorer.SnapshotScene();
      if (Current && JSON.stringify(Current) !== JSON.stringify(Snapshot)) {
        window.Explorer.RestoreScene(Snapshot).catch((Err) => {
          console.error('Unable to reset scene changes on pause.', Err);
        });
      }
    }
  }

  function SetActiveTool(Tool) {
    if (!ValidTools.has(Tool)) {
      throw new RangeError(`Unknown transform tool: ${Tool}`);
    }
    window.SurfaceTool?.Cancel?.();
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
      CreateRect(2, 3, 4, 4),
      CreateRect(3, 4, 2, 2, '#e5e5e5'),
      CreateRect(2, 9, 4, 4),
      CreateRect(3, 10, 2, 2, '#e5e5e5'),
      CreateRect(6, 5, 2, 2),
      CreateRect(6, 9, 2, 2),
      CreateRect(8, 7, 2, 2),
      CreateRect(10, 5, 2, 2),
      CreateRect(12, 4, 2, 2),
      CreateRect(10, 9, 2, 2),
      CreateRect(12, 10, 2, 2)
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
      { Name: 'Both', Title: 'Both sides resize mode (Hold Ctrl/Cmd)' },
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
    PlayButton.addEventListener('click', () => TogglePlayState('physics'));

    PlayCharacterButton = document.createElement('button');
    PlayCharacterButton.className = 'ToolbarPlayButton ToolbarPlayCharacterButton';
    PlayCharacterButton.type = 'button';
    PlayCharacterButton.addEventListener('click', () => TogglePlayState('character'));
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

    const HelpButton = document.createElement('button');
    HelpButton.className = 'ToolbarHelpButton';
    HelpButton.type = 'button';
    HelpButton.setAttribute('aria-label', 'Help');
    HelpButton.setAttribute('aria-pressed', 'false');
    HelpButton.title = 'Help';
    HelpButton.append(CreateHelpIcon());

    Tools.append(
      DeleteButton,
      CreateDivider(),
      TransformTools,
      CreateDivider(),
      ResizeModes,
      CreateDivider(),
      PlayButton,
      PlayCharacterButton,
      CreateDivider()
    );
    window.SurfaceTool?.Load(Tools);
    Tools.append(HelpButton);

    const Tabs = document.createElement('div');
    Tabs.className = 'SceneTabs';
    Tabs.setAttribute('role', 'tablist');
    Tabs.setAttribute('aria-label', 'Open places');

    const PlacePickerModal = document.createElement('div');
    PlacePickerModal.className = 'PlacePickerModal';
    PlacePickerModal.setAttribute('role', 'dialog');
    PlacePickerModal.setAttribute('aria-modal', 'true');
    PlacePickerModal.setAttribute('aria-label', 'Open place');
    PlacePickerModal.hidden = true;

    const PlacePickerCard = document.createElement('div');
    PlacePickerCard.className = 'PlacePickerCard';

    const PlacePickerHeader = document.createElement('div');
    PlacePickerHeader.className = 'PlacePickerHeader';

    const PlacePickerPrompt = document.createElement('p');
    PlacePickerPrompt.className = 'PlacePickerPrompt';
    PlacePickerPrompt.textContent = 'What place would you like to open?';

    const PlacePickerCancel = document.createElement('button');
    PlacePickerCancel.className = 'PlacePickerCancel';
    PlacePickerCancel.type = 'button';
    PlacePickerCancel.textContent = 'Cancel';
    PlacePickerCancel.hidden = true;
    PlacePickerCancel.addEventListener('click', () => {
      if (!PlacePickerCancel.hidden) {
        PlacePickerModal.hidden = true;
      }
    });
    PlacePickerHeader.append(PlacePickerPrompt, PlacePickerCancel);

    const PlacePickerList = document.createElement('div');
    PlacePickerList.className = 'PlacePickerList';
    PlacePickerList.setAttribute('role', 'list');

    const PlacePickerStatus = document.createElement('p');
    PlacePickerStatus.className = 'PlacePickerStatus';

    PlacePickerCard.append(PlacePickerHeader, PlacePickerList, PlacePickerStatus);
    PlacePickerModal.append(PlacePickerCard);
    PlacePickerModal.addEventListener('click', (Event) => {
      if (Event.target === PlacePickerModal && !PlacePickerCancel.hidden) {
        PlacePickerModal.hidden = true;
      }
    });
    Canvas.append(PlacePickerModal);

    let OpenPlaceName = 'MYDEFAULTPLACE.PBXL';
    let HasOpenPlace = true;
    let LibraryTabOpen = true;
    let HelpTabOpen = false;
    let ActiveTab = 'place';

    function SetViewportMode(Mode) {
      const RenderCanvas = Canvas.querySelector('.RenderCanvas');
      const ShowPlace = Mode === 'place';
      if (RenderCanvas) {
        RenderCanvas.hidden = !ShowPlace;
      }
      const DragHints = Canvas.querySelector('.DragKeyHints');
      if (DragHints && !ShowPlace) {
        DragHints.hidden = true;
      }
      if (Mode === 'library') {
        window.Help?.Hide?.();
        window.PlaceLibrary?.Show?.(Canvas);
      } else if (Mode === 'help') {
        window.PlaceLibrary?.Hide?.();
        window.Help?.Show?.(Canvas);
      } else {
        window.PlaceLibrary?.Hide?.();
        window.Help?.Hide?.();
        window.Render?.RequestRender?.();
      }
    }

    function StopPlayIfActive() {
      if (!IsPlaying) {
        return;
      }
      ResetPlayState();
      document.dispatchEvent(new CustomEvent('StudioPlayStateChanged', {
        detail: { Playing: false }
      }));
    }

    HelpButton.addEventListener('click', () => {
      HelpTabOpen = true;
      ActivateTab('help');
    });

    function RenderTabs() {
      Tabs.replaceChildren();
      HelpButton.setAttribute('aria-pressed', String(ActiveTab === 'help'));

      if (HasOpenPlace) {
        const PlaceTab = document.createElement('div');
        PlaceTab.className = 'SceneTab';
        PlaceTab.setAttribute('role', 'tab');
        PlaceTab.setAttribute('aria-selected', String(ActiveTab === 'place'));
        PlaceTab.dataset.place = OpenPlaceName;

        const TabName = document.createElement('button');
        TabName.className = 'SceneTabName SceneTabTrigger';
        TabName.type = 'button';
        TabName.textContent = OpenPlaceName;
        TabName.addEventListener('click', () => {
          ActivateTab('place');
        });

        const CloseButton = document.createElement('button');
        CloseButton.className = 'SceneTabClose';
        CloseButton.type = 'button';
        CloseButton.setAttribute('aria-label', `Close ${OpenPlaceName}`);
        CloseButton.title = 'Close place';
        CloseButton.textContent = 'X';
        CloseButton.addEventListener('click', (Event) => {
          Event.stopPropagation();
          StopPlayIfActive();
          const ClosedName = OpenPlaceName;
          HasOpenPlace = false;
          Canvas.removeAttribute('data-place');
          Canvas.setAttribute('aria-label', 'Blank viewport');
          document.dispatchEvent(new CustomEvent('PlaceClosed', {
            detail: { Name: ClosedName }
          }));
        });

        PlaceTab.append(TabName, CloseButton);
        Tabs.append(PlaceTab);
      }

      if (LibraryTabOpen) {
        const LibraryTab = document.createElement('div');
        LibraryTab.className = 'SceneTab SceneTabLibrary';
        LibraryTab.setAttribute('role', 'tab');
        LibraryTab.setAttribute('aria-selected', String(ActiveTab === 'library'));

        const LibraryName = document.createElement('button');
        LibraryName.className = 'SceneTabName SceneTabTrigger';
        LibraryName.type = 'button';
        LibraryName.textContent = 'Place Library';
        LibraryName.addEventListener('click', () => {
          ActivateTab('library');
        });

        const LibraryClose = document.createElement('button');
        LibraryClose.className = 'SceneTabClose';
        LibraryClose.type = 'button';
        LibraryClose.setAttribute('aria-label', 'Close Place Library');
        LibraryClose.title = 'Close Place Library';
        LibraryClose.textContent = 'X';
        LibraryClose.addEventListener('click', (Event) => {
          Event.stopPropagation();
          LibraryTabOpen = false;
          if (ActiveTab === 'library') {
            ActivateTab(HasOpenPlace ? 'place' : (HelpTabOpen ? 'help' : 'place'));
          } else {
            RenderTabs();
          }
        });

        LibraryTab.append(LibraryName, LibraryClose);
        Tabs.append(LibraryTab);
      }

      if (HelpTabOpen) {
        const HelpTab = document.createElement('div');
        HelpTab.className = 'SceneTab SceneTabHelp';
        HelpTab.setAttribute('role', 'tab');
        HelpTab.setAttribute('aria-selected', String(ActiveTab === 'help'));

        const HelpName = document.createElement('button');
        HelpName.className = 'SceneTabName SceneTabTrigger';
        HelpName.type = 'button';
        HelpName.textContent = 'Help';
        HelpName.addEventListener('click', () => {
          ActivateTab('help');
        });

        const HelpClose = document.createElement('button');
        HelpClose.className = 'SceneTabClose';
        HelpClose.type = 'button';
        HelpClose.setAttribute('aria-label', 'Close Help');
        HelpClose.title = 'Close Help';
        HelpClose.textContent = 'X';
        HelpClose.addEventListener('click', (Event) => {
          Event.stopPropagation();
          HelpTabOpen = false;
          if (ActiveTab === 'help') {
            ActivateTab(HasOpenPlace ? 'place' : (LibraryTabOpen ? 'library' : 'place'));
          } else {
            RenderTabs();
          }
        });

        HelpTab.append(HelpName, HelpClose);
        Tabs.append(HelpTab);
      }

      if (!LibraryTabOpen) {
        const OpenLibButton = document.createElement('button');
        OpenLibButton.className = 'SceneTabSwitch';
        OpenLibButton.type = 'button';
        OpenLibButton.title = 'Open Place Library tab';
        OpenLibButton.textContent = '+ Place Library';
        OpenLibButton.addEventListener('click', () => {
          LibraryTabOpen = true;
          ActivateTab('library');
        });
        Tabs.append(OpenLibButton);
      }
    }

    function ActivateTab(TabName) {
      if (TabName === 'library' && LibraryTabOpen) {
        StopPlayIfActive();
        ActiveTab = 'library';
        PlacePickerModal.hidden = true;
        SetViewportMode('library');
        Canvas.setAttribute('aria-label', 'Place Library');
        RenderTabs();
        return;
      }

      if (TabName === 'help' && HelpTabOpen) {
        StopPlayIfActive();
        ActiveTab = 'help';
        PlacePickerModal.hidden = true;
        SetViewportMode('help');
        Canvas.setAttribute('aria-label', 'Help documentation');
        RenderTabs();
        return;
      }

      ActiveTab = 'place';
      SetViewportMode('place');
      if (HasOpenPlace) {
        Canvas.dataset.place = OpenPlaceName;
        Canvas.setAttribute('aria-label', `${OpenPlaceName} viewport`);
      } else {
        Canvas.removeAttribute('data-place');
        Canvas.setAttribute('aria-label', 'Blank viewport');
        ShowPlacePicker(false);
      }
      RenderTabs();
    }

    function ShowPlaceTab(Name = 'MYDEFAULTPLACE.PBXL') {
      OpenPlaceName = Name;
      HasOpenPlace = true;
      ActiveTab = 'place';
      SetViewportMode('place');
      Canvas.dataset.place = Name;
      Canvas.setAttribute('aria-label', `${Name} viewport`);
      RenderTabs();
    }

    async function ShowPlacePicker(AllowCancel = false) {
      PlacePickerModal.hidden = false;
      PlacePickerCancel.hidden = !AllowCancel;
      PlacePickerList.replaceChildren();
      PlacePickerStatus.textContent = 'Loading places...';
      delete PlacePickerStatus.dataset.state;

      try {
        const Places = typeof window.PlaceBridge?.ListPlaces === 'function'
          ? await window.PlaceBridge.ListPlaces()
          : [];
        if (PlacePickerModal.hidden) {
          return;
        }
        if (!Array.isArray(Places) || Places.length === 0) {
          PlacePickerStatus.textContent = 'No .PBXL places found in PLACES/.';
          return;
        }
        PlacePickerStatus.textContent = '';

        const Buttons = [];
        for (const Place of Places) {
          const Option = document.createElement('button');
          Option.className = 'PlacePickerOption';
          Option.type = 'button';
          Option.setAttribute('role', 'listitem');
          Option.title = Place.RelativePath;

          const NameSpan = document.createElement('span');
          NameSpan.className = 'PlacePickerOptionName';
          NameSpan.textContent = Place.Name;
          Option.append(NameSpan);

          if (Place.RelativePath && Place.RelativePath !== Place.Name) {
            const PathSpan = document.createElement('span');
            PathSpan.className = 'PlacePickerOptionPath';
            PathSpan.textContent = Place.RelativePath;
            Option.append(PathSpan);
          }

          Option.addEventListener('click', async () => {
            StopPlayIfActive();
            for (const Button of Buttons) {
              Button.disabled = true;
            }
            PlacePickerStatus.textContent = `Opening ${Place.Name}...`;
            delete PlacePickerStatus.dataset.state;
            try {
              await window.Explorer.OpenPlace(Place.RelativePath, Place.Name);
            } catch (Err) {
              PlacePickerStatus.dataset.state = 'error';
              PlacePickerStatus.textContent = `Unable to open ${Place.Name}: ${
                Err instanceof Error ? Err.message : String(Err)
              }`;
              for (const Button of Buttons) {
                Button.disabled = false;
              }
            }
          });
          Buttons.push(Option);
          PlacePickerList.append(Option);
        }
      } catch (Err) {
        if (!PlacePickerModal.hidden) {
          PlacePickerStatus.dataset.state = 'error';
          PlacePickerStatus.textContent = `Unable to list places: ${
            Err instanceof Error ? Err.message : String(Err)
          }`;
        }
      }
    }

    document.addEventListener('PlaceClosed', () => {
      HasOpenPlace = false;
      ActiveTab = 'place';
      SetViewportMode('place');
      Canvas.removeAttribute('data-place');
      Canvas.setAttribute('aria-label', 'Blank viewport');
      RenderTabs();
      ShowPlacePicker(false);
    });

    document.addEventListener('PlaceLoaded', (Event) => {
      PlacePickerModal.hidden = true;
      PlacePickerCancel.hidden = true;
      const OpenedName = Event.detail?.Name ||
        window.Explorer?.GetCurrentPlace?.().split('/').pop() ||
        'MYDEFAULTPLACE.PBXL';
      ShowPlaceTab(OpenedName);
    });

    Toolbar.append(Tools, Tabs);
    Workspace.insertBefore(Toolbar, Canvas);
    ShowPlaceTab('MYDEFAULTPLACE.PBXL');

    return Toolbar;
  }

  window.Toolbar = {
    Load,
    GetActiveTool,
    SetActiveTool,
    GetResizeMode,
    GetResizeOptions,
    SetResizeMode,
    IsPlaying: () => IsPlaying,
    GetPlayMode: () => PlayMode
  };
})();