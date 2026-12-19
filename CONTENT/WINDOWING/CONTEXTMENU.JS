(() => {
  const ShapeChoices = ['Block', 'Ball', 'Cylinder', 'Wedge', 'SpawnLocation', 'Seat'];
  const JointChoices = ['RotateV', 'RotateM', 'LinearBodyVelocity', 'AngularBodyVelocity', 'Glue', 'Snap', 'Flag', 'Image2D'];
  const CameraChoices = ['DCamera'];
  const SvgNs = 'http://www.w3.org/2000/svg';

  let MenuRoot = null;
  let SubmenuRoot = null;
  let InsertTrigger = null;
  let CloseTimer = null;
  let OpenState = false;
  let ListenersBound = false;

  function CreateMaskIcon(IconName) {
    const Span = document.createElement('span');
    Span.className = 'ContextMenuMaskIcon';
    Span.dataset.icon = IconName;
    Span.setAttribute('aria-hidden', 'true');
    return Span;
  }

  function CreateInlineSvg(Kind) {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.setAttribute('viewBox', '0 0 16 16');
    Svg.setAttribute('width', '14');
    Svg.setAttribute('height', '14');
    Svg.setAttribute('class', 'ContextMenuSvgIcon');
    Svg.setAttribute('shape-rendering', 'crispEdges');
    Svg.setAttribute('aria-hidden', 'true');

    if (Kind === 'rename') {
      const Frame = document.createElementNS(SvgNs, 'rect');
      Frame.setAttribute('x', '1');
      Frame.setAttribute('y', '4');
      Frame.setAttribute('width', '14');
      Frame.setAttribute('height', '8');
      Frame.setAttribute('fill', 'none');
      Frame.setAttribute('stroke', 'currentColor');
      Frame.setAttribute('stroke-width', '1.2');
      const Caret = document.createElementNS(SvgNs, 'path');
      Caret.setAttribute('d', 'M10 2V14M8.5 2H11.5M8.5 14H11.5');
      Caret.setAttribute('fill', 'none');
      Caret.setAttribute('stroke', 'currentColor');
      Caret.setAttribute('stroke-width', '1.2');
      Svg.append(Frame, Caret);
    } else {
      const Mark = document.createElementNS(SvgNs, 'path');
      Mark.setAttribute('d', 'M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5');
      Mark.setAttribute('fill', 'none');
      Mark.setAttribute('stroke', '#a62626');
      Mark.setAttribute('stroke-width', '2');
      Svg.append(Mark);
    }
    return Svg;
  }

  function ClampPosition(El, X, Y) {
    const Margin = 4;
    const Rect = El.getBoundingClientRect();
    const MaxX = Math.max(Margin, window.innerWidth - Rect.width - Margin);
    const MaxY = Math.max(Margin, window.innerHeight - Rect.height - Margin);
    El.style.left = `${Math.min(Math.max(Margin, X), MaxX)}px`;
    El.style.top = `${Math.min(Math.max(Margin, Y), MaxY)}px`;
  }

  function ClearCloseTimer() {
    if (CloseTimer !== null) {
      window.clearTimeout(CloseTimer);
      CloseTimer = null;
    }
  }

  function HideSubmenu() {
    ClearCloseTimer();
    if (SubmenuRoot) {
      SubmenuRoot.hidden = true;
    }
    if (InsertTrigger) {
      delete InsertTrigger.dataset.open;
      InsertTrigger.setAttribute('aria-expanded', 'false');
    }
  }

  function Close() {
    ClearCloseTimer();
    HideSubmenu();
    if (MenuRoot) {
      MenuRoot.hidden = true;
      MenuRoot.replaceChildren();
    }
    if (SubmenuRoot) {
      SubmenuRoot.replaceChildren();
    }
    InsertTrigger = null;
    OpenState = false;
  }

  function EnsureElements() {
    if (!MenuRoot) {
      MenuRoot = document.createElement('div');
      MenuRoot.className = 'ContextMenu';
      MenuRoot.setAttribute('role', 'menu');
      MenuRoot.hidden = true;
      MenuRoot.addEventListener('contextmenu', (Event) => Event.preventDefault());
      document.body.append(MenuRoot);
    }
    if (!SubmenuRoot) {
      SubmenuRoot = document.createElement('div');
      SubmenuRoot.className = 'ContextMenu ContextSubmenu';
      SubmenuRoot.setAttribute('role', 'menu');
      SubmenuRoot.hidden = true;
      SubmenuRoot.addEventListener('contextmenu', (Event) => Event.preventDefault());
      SubmenuRoot.addEventListener('pointerenter', ClearCloseTimer);
      SubmenuRoot.addEventListener('pointerleave', ScheduleHideSubmenu);
      document.body.append(SubmenuRoot);
    }
    if (!ListenersBound) {
      ListenersBound = true;
      document.addEventListener('pointerdown', (Event) => {
        if (!OpenState) {
          return;
        }
        const Target = Event.target;
        if (Target instanceof Element &&
          (MenuRoot?.contains(Target) || SubmenuRoot?.contains(Target))) {
          return;
        }
        Close();
      }, true);
      document.addEventListener('keydown', (Event) => {
        if (OpenState && Event.key === 'Escape') {
          Event.preventDefault();
          Event.stopPropagation();
          Close();
        }
      }, true);
      window.addEventListener('blur', Close);
      window.addEventListener('resize', Close);
      document.addEventListener('PlaceClosed', Close);
    }
  }

  function ScheduleHideSubmenu() {
    ClearCloseTimer();
    CloseTimer = window.setTimeout(() => {
      HideSubmenu();
    }, 120);
  }

  function ShowSubmenu() {
    if (!OpenState || !InsertTrigger || !SubmenuRoot || InsertTrigger.disabled) {
      return;
    }
    ClearCloseTimer();
    InsertTrigger.dataset.open = 'true';
    InsertTrigger.setAttribute('aria-expanded', 'true');
    SubmenuRoot.hidden = false;

    const AnchorRect = InsertTrigger.getBoundingClientRect();
    const SubRect = SubmenuRoot.getBoundingClientRect();
    const Margin = 4;
    let Left = AnchorRect.right - 2;
    if (Left + SubRect.width > window.innerWidth - Margin) {
      Left = AnchorRect.left - SubRect.width + 2;
    }
    let Top = AnchorRect.top - 2;
    if (Top + SubRect.height > window.innerHeight - Margin) {
      Top = window.innerHeight - SubRect.height - Margin;
    }
    SubmenuRoot.style.left = `${Math.max(Margin, Left)}px`;
    SubmenuRoot.style.top = `${Math.max(Margin, Top)}px`;
  }

  function CreateMenuButton({ Label, Icon, Shortcut = '', Arrow = false, Disabled = false, OnClick }) {
    const Button = document.createElement('button');
    Button.className = 'ContextMenuItem';
    Button.type = 'button';
    Button.setAttribute('role', 'menuitem');
    Button.disabled = Boolean(Disabled);

    const IconSlot = document.createElement('span');
    IconSlot.className = 'ContextMenuIconSlot';
    if (Icon) {
      IconSlot.append(Icon);
    }

    const TextSpan = document.createElement('span');
    TextSpan.className = 'ContextMenuLabel';
    TextSpan.textContent = Label;
    Button.append(IconSlot, TextSpan);

    if (Shortcut) {
      const ShortcutSpan = document.createElement('span');
      ShortcutSpan.className = 'ContextMenuShortcut';
      ShortcutSpan.textContent = Shortcut;
      Button.append(ShortcutSpan);
    }
    if (Arrow) {
      const ArrowSpan = document.createElement('span');
      ArrowSpan.className = 'ContextMenuArrow';
      ArrowSpan.textContent = '>';
      ArrowSpan.setAttribute('aria-hidden', 'true');
      Button.append(ArrowSpan);
    }

    if (OnClick) {
      Button.addEventListener('click', (Event) => {
        Event.stopPropagation();
        if (Button.disabled) {
          return;
        }
        Close();
        Promise.resolve(OnClick()).catch((Err) => {
          console.error(`Context menu action "${Label}" failed.`, Err);
        });
      });
    }
    return Button;
  }

  function CreateDivider() {
    const Divider = document.createElement('div');
    Divider.className = 'ContextMenuDivider';
    Divider.setAttribute('role', 'separator');
    return Divider;
  }

  function BuildInsertSubmenu(InsertConfig) {
    SubmenuRoot.replaceChildren();

    const AppendGroup = (Choices, GroupKind) => {
      for (const Shape of Choices) {
        const Icon = window.ClassIcons?.Create ? window.ClassIcons.Create(Shape) : null;
        const ItemButton = CreateMenuButton({
          Label: Shape,
          Icon,
          OnClick: async () => {
            if (!window.Explorer?.AddItem) {
              return;
            }
            const Options = {};
            const TargetParentId = GroupKind === 'camera'
              ? 'Lighting'
              : GroupKind === 'joint'
                ? InsertConfig.JointParentId
                : InsertConfig.ShapeParentId;
            if (TargetParentId) {
              Options.ParentId = TargetParentId;
            }
            if (GroupKind === 'shape' && InsertConfig.Pointer) {
              Options.Pointer = InsertConfig.Pointer;
            }
            await window.Explorer.AddItem(Shape, Options);
            window.Sound?.Play?.('SprayPart');
          }
        });
        SubmenuRoot.append(ItemButton);
      }
    };

    AppendGroup(ShapeChoices, 'shape');
    SubmenuRoot.append(CreateDivider());
    AppendGroup(JointChoices, 'joint');
    SubmenuRoot.append(CreateDivider());
    AppendGroup(CameraChoices, 'camera');
  }

  function OpenMenu(ClientX, ClientY, Config) {
    if (!window.Explorer?.IsPlaceOpen?.()) {
      Close();
      return;
    }

    EnsureElements();
    HideSubmenu();
    MenuRoot.replaceChildren();

    const Selected = window.Select?.GetSelected?.() ?? [];
    const CanCopy = Boolean(window.Explorer.CanCopySelected?.());
    const CanPaste = Boolean(window.Explorer.HasClipboard?.());
    const CanDelete = Boolean(window.Explorer.CanDeleteSelected?.());
    const SingleSelected = Selected.length === 1 ? Selected[0] : null;
    const CanRename = Boolean(SingleSelected && window.Explorer.CanRenameItem?.(SingleSelected));

    BuildInsertSubmenu(Config.Insert);

    InsertTrigger = CreateMenuButton({
      Label: 'Insert Part',
      Icon: CreateMaskIcon('insert'),
      Arrow: true
    });
    InsertTrigger.setAttribute('aria-haspopup', 'menu');
    InsertTrigger.setAttribute('aria-expanded', 'false');
    InsertTrigger.addEventListener('pointerenter', ShowSubmenu);
    InsertTrigger.addEventListener('pointerleave', ScheduleHideSubmenu);
    InsertTrigger.addEventListener('click', (Event) => {
      Event.stopPropagation();
      if (SubmenuRoot.hidden) {
        ShowSubmenu();
      } else {
        HideSubmenu();
      }
    });

    const CutButton = CreateMenuButton({
      Label: 'Cut',
      Icon: CreateMaskIcon('cut'),
      Shortcut: 'Ctrl+X',
      Disabled: !CanCopy,
      OnClick: () => window.Explorer.CutSelected()
    });
    const CopyButton = CreateMenuButton({
      Label: 'Copy',
      Icon: CreateMaskIcon('copy'),
      Shortcut: 'Ctrl+C',
      Disabled: !CanCopy,
      OnClick: () => window.Explorer.CopySelected()
    });
    const PasteButton = CreateMenuButton({
      Label: 'Paste',
      Icon: CreateMaskIcon('paste'),
      Shortcut: 'Ctrl+V',
      Disabled: !CanPaste,
      OnClick: () => window.Explorer.PasteClipboard(Config.PasteParentId)
    });
    const DuplicateButton = CreateMenuButton({
      Label: 'Duplicate',
      Icon: CreateMaskIcon('duplicate'),
      Shortcut: 'Ctrl+D',
      Disabled: !CanCopy,
      OnClick: () => window.Explorer.DuplicateSelected()
    });
    const RenameButton = CreateMenuButton({
      Label: 'Rename',
      Icon: CreateInlineSvg('rename'),
      Shortcut: 'F2',
      Disabled: !CanRename,
      OnClick: () => window.Explorer.StartRename(SingleSelected)
    });
    const DeleteButton = CreateMenuButton({
      Label: 'Delete',
      Icon: CreateInlineSvg('delete'),
      Shortcut: 'Del',
      Disabled: !CanDelete,
      OnClick: () => window.Explorer.DeleteSelected()
    });

    for (const Btn of [CutButton, CopyButton, PasteButton, DuplicateButton, RenameButton, DeleteButton]) {
      Btn.addEventListener('pointerenter', HideSubmenu);
    }

    MenuRoot.append(
      InsertTrigger,
      CreateDivider(),
      CutButton,
      CopyButton,
      PasteButton,
      DuplicateButton,
      CreateDivider(),
      RenameButton,
      DeleteButton
    );

    OpenState = true;
    MenuRoot.hidden = false;
    ClampPosition(MenuRoot, ClientX, ClientY);
  }

  function ResolveContainerParentId(ClickedItem) {
    if (!ClickedItem || !window.Explorer) {
      return 'Workspace';
    }
    const Workspace = window.Explorer.GetWorkspace?.();
    const Game = window.Explorer.GetGame?.();
    const Lighting = window.Explorer.GetLighting?.();
    const Players = window.Explorer.GetPlayers?.();
    if (ClickedItem === Workspace || ClickedItem === Game || ClickedItem === Lighting || ClickedItem === Players) {
      return 'Workspace';
    }
    if (ClickedItem.ClassName === 'Model' || ClickedItem.ClassName === 'GameFolder') {
      return ClickedItem.Id;
    }
    if (typeof ClickedItem.ParentId === 'string' && ClickedItem.ParentId && ClickedItem.ParentId !== 'Players') {
      return ClickedItem.ParentId;
    }
    return 'Workspace';
  }

  function OpenExplorer(ClientX, ClientY, ClickedItem = null) {
    const ContainerParentId = ResolveContainerParentId(ClickedItem);
    const IsExplicitContainer = Boolean(
      ClickedItem &&
      (ClickedItem === window.Explorer?.GetWorkspace?.() ||
        ClickedItem.ClassName === 'Model' ||
        ClickedItem.ClassName === 'GameFolder')
    );

    OpenMenu(ClientX, ClientY, {
      Insert: {
        ShapeParentId: ContainerParentId,
        JointParentId: IsExplicitContainer ? ContainerParentId : null,
        Pointer: null
      },
      PasteParentId: ContainerParentId
    });
  }

  function OpenViewport(ClientX, ClientY, Options = {}) {
    const TargetItem = Options?.TargetItem || null;
    const ParentId = TargetItem && typeof TargetItem.ParentId === 'string' && TargetItem.ParentId
      ? TargetItem.ParentId
      : 'Workspace';

    OpenMenu(ClientX, ClientY, {
      Insert: {
        ShapeParentId: ParentId,
        JointParentId: null,
        Pointer: Options?.Pointer || { X: ClientX, Y: ClientY }
      },
      PasteParentId: ParentId
    });
  }

  window.ContextMenu = {
    OpenExplorer,
    OpenViewport,
    Close,
    IsOpen: () => OpenState
  };
})();
