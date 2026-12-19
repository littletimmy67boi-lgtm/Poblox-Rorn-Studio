(() => {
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
  let ShowPlacePickerRef = null;
  let ConfirmPlaceUpdateRef = null;

  function CreateDivider() {
    const Divider = document.createElement('div');
    Divider.className = 'ToolbarDivider';
    Divider.setAttribute('role', 'separator');
    Divider.setAttribute('aria-orientation', 'vertical');
    return Divider;
  }

  function CreateMaskIcon(IconName) {
    const Icon = document.createElement('span');
    Icon.className = 'ToolbarIcon';
    Icon.dataset.icon = IconName;
    Icon.setAttribute('aria-hidden', 'true');
    return Icon;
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
      PlayButton.replaceChildren(CreateMaskIcon(ActivePhysics ? 'pause' : 'play'));
    }
    if (PlayCharacterButton) {
      const ActiveChar = IsPlaying && PlayMode === 'character';
      PlayCharacterButton.dataset.playing = String(ActiveChar);
      PlayCharacterButton.setAttribute('aria-pressed', String(ActiveChar));
      PlayCharacterButton.setAttribute('aria-label', ActiveChar ? 'Pause Player' : 'Play Here (Spawn Player)');
      PlayCharacterButton.title = ActiveChar ? 'Pause (Reset changes)' : 'Play as Character';
      PlayCharacterButton.replaceChildren(CreateMaskIcon(ActiveChar ? 'pause' : 'play-character'));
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

    DeleteButton.append(CreateMaskIcon('cut'));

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
      { Name: 'Select', Label: 'Select tool', Shortcut: '1', IconName: 'select' },
      { Name: 'Move', Label: 'Move tool', Shortcut: '2', IconName: 'move' },
      { Name: 'Resize', Label: 'Resize tool', Shortcut: '3', IconName: 'resize' }
    ];
    ToolButtons.clear();
    for (const ToolDef of ToolDefs) {
      const Button = document.createElement('button');
      Button.className = 'ToolbarToolButton';
      Button.type = 'button';
      Button.dataset.tool = ToolDef.Name;
      Button.setAttribute('aria-label', ToolDef.Label);
      Button.title = `${ToolDef.Name} (Ctrl+${ToolDef.Shortcut} / Cmd+${ToolDef.Shortcut})`;
      Button.append(CreateMaskIcon(ToolDef.IconName));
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
    HelpButton.append(CreateMaskIcon('help'));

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

    const PlaceUpdateModal = document.createElement('div');
    PlaceUpdateModal.className = 'PlacePickerModal PlaceUpdateModal';
    PlaceUpdateModal.setAttribute('role', 'dialog');
    PlaceUpdateModal.setAttribute('aria-modal', 'true');
    PlaceUpdateModal.setAttribute('aria-label', 'Update place');
    PlaceUpdateModal.hidden = true;

    const PlaceUpdateCard = document.createElement('div');
    PlaceUpdateCard.className = 'PlacePickerCard PlaceUpdateCard';
    PlaceUpdateModal.append(PlaceUpdateCard);
    Canvas.append(PlaceUpdateModal);

    const PopupCss = `
      html, body {
        margin: 0;
        padding: 0;
        height: 100%;
        background: #ededed;
        color: rgb(80, 80, 80);
        font: 12px/1.35 "Courier", "Courier New", "Nimbus Mono PS", serif, monospace;
        box-sizing: border-box;
      }
      *, *::before, *::after { box-sizing: border-box; }
      body {
        display: flex;
        flex-direction: column;
        padding: 12px;
        gap: 8px;
        overflow: hidden;
      }
      .PopupHeader {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .PopupPrompt {
        margin: 0;
        font-size: 13px;
        font-weight: 500;
      }
      .PopupList {
        display: flex;
        flex: 1 1 auto;
        min-height: 0;
        flex-direction: column;
        gap: 4px;
        overflow-y: auto;
      }
      .PopupOption {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
        width: 100%;
        padding: 6px 8px;
        border: 1px solid #888;
        border-radius: 0;
        background: #e5e5e5;
        color: rgb(80, 80, 80);
        text-align: left;
        font: 12px/1.25 "Courier", "Courier New", "Nimbus Mono PS", serif, monospace;
        cursor: pointer;
      }
      .PopupOption:hover:not(:disabled) {
        border-color: #4f7ec9;
        background: #c5dcf5;
      }
      .PopupOption:disabled {
        color: #666;
        cursor: default;
      }
      .PopupOptionPath {
        font-size: 11px;
      }
      .PopupStatus {
        margin: 0;
        font-size: 12px;
      }
      .PopupStatus[data-state="error"] {
        color: #b00000;
      }
      .PopupMessage {
        margin: 0;
        line-height: 1.4;
      }
      .PopupNote {
        margin: 0;
        padding: 6px 8px;
        border: 1px solid #929292;
        background: #e5e5e5;
        line-height: 1.35;
      }
      .PopupReasons {
        margin: 0;
        padding: 0 0 0 18px;
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        font-size: 11px;
        line-height: 1.45;
      }
      .PopupActions {
        display: flex;
        justify-content: flex-end;
        gap: 6px;
        margin-top: auto;
      }
      .PopupBtn {
        padding: 5px 12px;
        border: 1px solid #888;
        border-radius: 0;
        background: #e5e5e5;
        color: rgb(80, 80, 80);
        font: 12px/1.2 "Courier", "Courier New", "Nimbus Mono PS", serif, monospace;
        cursor: pointer;
      }
      .PopupBtn:hover { background: #d7d7d7; }
      .PopupBtnPrimary {
        border-color: #4f7ec9;
        background: #c5dcf5;
        font-weight: 500;
      }
      .PopupBtnPrimary:hover { background: #b1cef0; }
    `;

    let PlacePickerPopup = null;
    let PlacePickerPopupWatcher = null;
    let PlacePickerRequestId = 0;
    let UpdatePopup = null;
    let ActiveUpdateCleanup = null;

    function ClosePopup(PopupRef) {
      if (!PopupRef) {
        return;
      }
      try {
        if (!PopupRef.closed) {
          PopupRef.close();
        }
      } catch {
        // Ignore popup close failures inside restricted environments.
      }
    }

    function ClosePlacePickerPopup() {
      if (PlacePickerPopupWatcher) {
        window.clearInterval(PlacePickerPopupWatcher);
        PlacePickerPopupWatcher = null;
      }
      ClosePopup(PlacePickerPopup);
      PlacePickerPopup = null;
    }

    function TryOpenPopup(ExistingPopup, Name, Title, Width, Height) {
      let Popup = null;
      try {
        if (ExistingPopup && !ExistingPopup.closed) {
          Popup = ExistingPopup;
        } else {
          Popup = window.open(
            '',
            Name,
            `popup=yes,width=${Width},height=${Height},resizable=yes,scrollbars=yes`
          );
        }
      } catch {
        return null;
      }
      if (!Popup || Popup.closed) {
        return null;
      }
      try {
        const Doc = Popup.document;
        if (!Doc || !Doc.head || !Doc.body) {
          return null;
        }
        Doc.head.replaceChildren();
        const TitleEl = Doc.createElement('title');
        TitleEl.textContent = Title;
        const Style = Doc.createElement('style');
        Style.textContent = PopupCss;
        Doc.head.append(TitleEl, Style);
        Doc.title = Title;
        Doc.body.replaceChildren();
        Popup.focus?.();
        return Popup;
      } catch {
        ClosePopup(Popup);
        return null;
      }
    }

    window.addEventListener('beforeunload', () => {
      ClosePlacePickerPopup();
      if (ActiveUpdateCleanup) {
        ActiveUpdateCleanup(false);
      } else {
        ClosePopup(UpdatePopup);
        UpdatePopup = null;
      }
    });

    let OpenPlaceName = 'MyDefaultPlace.pbxl';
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
        ClosePlacePickerPopup();
        SetViewportMode('library');
        Canvas.setAttribute('aria-label', 'Place Library');
        RenderTabs();
        return;
      }

      if (TabName === 'help' && HelpTabOpen) {
        StopPlayIfActive();
        ActiveTab = 'help';
        PlacePickerModal.hidden = true;
        ClosePlacePickerPopup();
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

    function ShowPlaceTab(Name = 'MyDefaultPlace.pbxl') {
      OpenPlaceName = Name;
      HasOpenPlace = true;
      ActiveTab = 'place';
      SetViewportMode('place');
      Canvas.dataset.place = Name;
      Canvas.setAttribute('aria-label', `${Name} viewport`);
      RenderTabs();
    }

    function PopulatePlacePickerUI(Doc, Container, ListEl, StatusEl, Places, RequestId) {
      ListEl.replaceChildren();
      if (!Array.isArray(Places) || Places.length === 0) {
        StatusEl.textContent = 'No .pbxl places found in PLACES/.';
        return;
      }
      StatusEl.textContent = '';
      delete StatusEl.dataset.state;

      const Buttons = [];
      for (const Place of Places) {
        const Option = Doc.createElement('button');
        Option.className = Doc === document ? 'PlacePickerOption' : 'PopupOption';
        Option.type = 'button';
        Option.setAttribute('role', 'listitem');
        Option.title = Place.RelativePath;

        const NameSpan = Doc.createElement('span');
        NameSpan.className = Doc === document ? 'PlacePickerOptionName' : 'PopupOptionName';
        NameSpan.textContent = Place.Name;
        Option.append(NameSpan);

        if (Place.RelativePath && Place.RelativePath !== Place.Name) {
          const PathSpan = Doc.createElement('span');
          PathSpan.className = Doc === document ? 'PlacePickerOptionPath' : 'PopupOptionPath';
          PathSpan.textContent = Place.RelativePath;
          Option.append(PathSpan);
        }

        Option.addEventListener('click', async () => {
          if (RequestId !== PlacePickerRequestId) {
            return;
          }
          StopPlayIfActive();
          for (const Button of Buttons) {
            Button.disabled = true;
          }
          StatusEl.textContent = `Opening ${Place.Name}...`;
          delete StatusEl.dataset.state;
          try {
            await window.Explorer.OpenPlace(Place.RelativePath, Place.Name);
          } catch (Err) {
            if (RequestId !== PlacePickerRequestId || !Container.isConnected) {
              return;
            }
            StatusEl.dataset.state = 'error';
            StatusEl.textContent = `Unable to open ${Place.Name}: ${
              Err instanceof Error ? Err.message : String(Err)
            }`;
            for (const Button of Buttons) {
              Button.disabled = false;
            }
          }
        });
        Buttons.push(Option);
        ListEl.append(Option);
      }
    }

    async function ShowPlacePicker(AllowCancel = false) {
      const RequestId = ++PlacePickerRequestId;
      PlacePickerModal.hidden = true;
      PlacePickerCancel.hidden = !AllowCancel;

      const Popup = TryOpenPopup(
        PlacePickerPopup,
        'PobloxPlacePicker',
        'Open Place...',
        420,
        460
      );

      let TargetDoc = document;
      let TargetList = PlacePickerList;
      let TargetStatus = PlacePickerStatus;
      let TargetContainer = PlacePickerModal;
      let UsingPopup = false;

      if (Popup) {
        UsingPopup = true;
        PlacePickerPopup = Popup;
        TargetDoc = Popup.document;
        const Header = TargetDoc.createElement('div');
        Header.className = 'PopupHeader';
        const Prompt = TargetDoc.createElement('p');
        Prompt.className = 'PopupPrompt';
        Prompt.textContent = 'What place would you like to open?';
        Header.append(Prompt);
        if (AllowCancel) {
          const CancelBtn = TargetDoc.createElement('button');
          CancelBtn.className = 'PopupBtn';
          CancelBtn.type = 'button';
          CancelBtn.textContent = 'Cancel';
          CancelBtn.addEventListener('click', () => {
            ClosePlacePickerPopup();
          });
          Header.append(CancelBtn);
        }
        TargetList = TargetDoc.createElement('div');
        TargetList.className = 'PopupList';
        TargetList.setAttribute('role', 'list');
        TargetStatus = TargetDoc.createElement('p');
        TargetStatus.className = 'PopupStatus';
        TargetDoc.body.append(Header, TargetList, TargetStatus);
        TargetContainer = TargetDoc.body;

        if (PlacePickerPopupWatcher) {
          window.clearInterval(PlacePickerPopupWatcher);
        }
        PlacePickerPopupWatcher = window.setInterval(() => {
          if (!PlacePickerPopup || PlacePickerPopup.closed) {
            window.clearInterval(PlacePickerPopupWatcher);
            PlacePickerPopupWatcher = null;
            PlacePickerPopup = null;
          }
        }, 250);
      } else {
        ClosePlacePickerPopup();
        PlacePickerModal.hidden = false;
        PlacePickerList.replaceChildren();
      }

      TargetStatus.textContent = 'Loading places...';
      delete TargetStatus.dataset.state;

      try {
        const Places = typeof window.PlaceBridge?.ListPlaces === 'function'
          ? await window.PlaceBridge.ListPlaces()
          : [];
        if (RequestId !== PlacePickerRequestId) {
          return;
        }
        if (UsingPopup && (!PlacePickerPopup || PlacePickerPopup.closed)) {
          return;
        }
        if (!UsingPopup && PlacePickerModal.hidden) {
          return;
        }
        PopulatePlacePickerUI(TargetDoc, TargetContainer, TargetList, TargetStatus, Places, RequestId);
      } catch (Err) {
        if (RequestId !== PlacePickerRequestId) {
          return;
        }
        if (UsingPopup && (!PlacePickerPopup || PlacePickerPopup.closed)) {
          return;
        }
        if (!UsingPopup && PlacePickerModal.hidden) {
          return;
        }
        TargetStatus.dataset.state = 'error';
        TargetStatus.textContent = `Unable to list places: ${
          Err instanceof Error ? Err.message : String(Err)
        }`;
      }
    }

    function BuildUpdateDialogContent(Doc, UsingPopup, Options, OnDecision) {
      const Name = Options?.Name || 'this place';
      const Report = Options?.Report || {};
      const PartCount = Number.isFinite(Report.PartCount) ? Report.PartCount : 0;
      const ItemCount = Number.isFinite(Report.ItemCount) ? Report.ItemCount : 0;
      const Reasons = Array.isArray(Report.Reasons) ? Report.Reasons : [];

      const Header = Doc.createElement('div');
      Header.className = UsingPopup ? 'PopupHeader' : 'PlacePickerHeader';
      const Title = Doc.createElement('p');
      Title.className = UsingPopup ? 'PopupPrompt' : 'PlacePickerPrompt';
      Title.textContent = 'Update outdated place?';
      Header.append(Title);

      const Message = Doc.createElement('p');
      Message.className = UsingPopup ? 'PopupMessage' : 'PlaceUpdateMessage';
      const VersionLabel = Report.OldVersion !== null && Report.OldVersion !== undefined
        ? `v${Report.OldVersion}`
        : 'an older format';
      Message.textContent = `"${Name}" uses ${VersionLabel}. Would you like to update it to the current engine format?`;

      const Note = Doc.createElement('p');
      Note.className = UsingPopup ? 'PopupNote' : 'PlaceUpdateNote';
      const PartWord = PartCount === 1 ? 'part' : 'parts';
      const ItemWord = ItemCount === 1 ? 'item' : 'items';
      Note.textContent = `No parts will be removed. All ${PartCount} ${PartWord} (${ItemCount} total ${ItemWord}) will be kept.`;

      const Elements = [Header, Message, Note];

      if (Reasons.length > 0) {
        const List = Doc.createElement('ul');
        List.className = UsingPopup ? 'PopupReasons' : 'PlaceUpdateReasons';
        for (const Reason of Reasons) {
          const Item = Doc.createElement('li');
          Item.textContent = String(Reason);
          List.append(Item);
        }
        Elements.push(List);
      }

      const Actions = Doc.createElement('div');
      Actions.className = UsingPopup ? 'PopupActions' : 'PlaceUpdateActions';

      const IgnoreBtn = Doc.createElement('button');
      IgnoreBtn.className = UsingPopup ? 'PopupBtn' : 'PlaceUpdateBtn';
      IgnoreBtn.type = 'button';
      IgnoreBtn.textContent = 'Ignore';
      IgnoreBtn.addEventListener('click', () => OnDecision(false));

      const UpdateBtn = Doc.createElement('button');
      UpdateBtn.className = UsingPopup ? 'PopupBtn PopupBtnPrimary' : 'PlaceUpdateBtn PlaceUpdateBtnPrimary';
      UpdateBtn.type = 'button';
      UpdateBtn.textContent = 'Update';
      UpdateBtn.addEventListener('click', () => OnDecision(true));

      Actions.append(IgnoreBtn, UpdateBtn);
      Elements.push(Actions);
      return Elements;
    }

    function ConfirmPlaceUpdate(Options = {}) {
      if (ActiveUpdateCleanup) {
        ActiveUpdateCleanup(false);
      }
      PlacePickerModal.hidden = true;

      return new Promise((Resolve) => {
        let Settled = false;
        let Watcher = null;
        let Popup = TryOpenPopup(
          UpdatePopup,
          'PobloxUpdatePlace',
          'Update Place',
          440,
          300
        );

        const Finish = (ShouldUpdate) => {
          if (Settled) {
            return;
          }
          Settled = true;
          if (Watcher) {
            window.clearInterval(Watcher);
            Watcher = null;
          }
          if (Popup) {
            ClosePopup(Popup);
            if (UpdatePopup === Popup) {
              UpdatePopup = null;
            }
            Popup = null;
          }
          PlaceUpdateModal.hidden = true;
          PlaceUpdateCard.replaceChildren();
          if (ActiveUpdateCleanup === Finish) {
            ActiveUpdateCleanup = null;
          }
          Resolve(Boolean(ShouldUpdate));
        };

        ActiveUpdateCleanup = Finish;

        if (Popup) {
          UpdatePopup = Popup;
          const Doc = Popup.document;
          const Content = BuildUpdateDialogContent(Doc, true, Options, Finish);
          Doc.body.append(...Content);
          Watcher = window.setInterval(() => {
            if (!Popup || Popup.closed) {
              Finish(false);
            }
          }, 250);
          return;
        }

        const Content = BuildUpdateDialogContent(document, false, Options, Finish);
        PlaceUpdateCard.replaceChildren(...Content);
        PlaceUpdateModal.hidden = false;
      });
    }

    ShowPlacePickerRef = ShowPlacePicker;
    ConfirmPlaceUpdateRef = ConfirmPlaceUpdate;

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
      PlacePickerRequestId += 1;
      PlacePickerModal.hidden = true;
      PlacePickerCancel.hidden = true;
      ClosePlacePickerPopup();
      const OpenedName = Event.detail?.Name ||
        window.Explorer?.GetCurrentPlace?.().split('/').pop() ||
        'MyDefaultPlace.pbxl';
      ShowPlaceTab(OpenedName);
    });

    Toolbar.append(Tools, Tabs);
    Workspace.insertBefore(Toolbar, Canvas);
    ShowPlaceTab('MyDefaultPlace.pbxl');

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
    GetPlayMode: () => PlayMode,
    ShowPlacePicker: (...Args) => ShowPlacePickerRef?.(...Args),
    ConfirmPlaceUpdate: (...Args) => ConfirmPlaceUpdateRef?.(...Args)
  };
})();