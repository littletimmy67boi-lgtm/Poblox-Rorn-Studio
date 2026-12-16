(() => {
  const SvgNs = 'http://www.w3.org/2000/svg';
  const SurfaceButtonDefs = [
    { Name: 'Smooth', Texture: null },
    { Name: 'Studs', Texture: 'CONTENT/TEXTURES/SURFACETYPE/STUDS.PNG' },
    { Name: 'Inlets', Texture: 'CONTENT/TEXTURES/SURFACETYPE/INLETS.PNG' },
    { Name: 'SuperGlue', Texture: 'CONTENT/TEXTURES/SURFACETYPE/SUPERGLUE.PNG' },
    { Name: 'Hinge', Texture: null },
    { Name: 'Motor', Texture: null }
  ];
  const ValidSurfaces = new Set(SurfaceButtonDefs.map((Def) => Def.Name));
  const SurfaceButtons = new Map();
  let ActiveSurface = null;
  let ActivePointer = null;
  let AttachedViewport = null;
  let GlobalListenersAttached = false;

  function CreatePixelRect(X, Y, W, H, Fill) {
    const Rect = document.createElementNS(SvgNs, 'rect');
    Rect.setAttribute('x', String(X));
    Rect.setAttribute('y', String(Y));
    Rect.setAttribute('width', String(W));
    Rect.setAttribute('height', String(H));
    Rect.setAttribute('fill', Fill);
    return Rect;
  }

  function CreateSmoothIcon() {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.classList.add('ToolbarSurfaceIcon');
    Svg.setAttribute('viewBox', '0 0 16 16');
    Svg.setAttribute('shape-rendering', 'crispEdges');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');

    Svg.append(
      CreatePixelRect(1, 1, 14, 14, '#6e6e6e'),
      CreatePixelRect(2, 2, 12, 12, '#c8c8c8'),
      CreatePixelRect(2, 2, 12, 1, '#efefef'),
      CreatePixelRect(2, 2, 1, 12, '#efefef')
    );
    return Svg;
  }

  function CreateHingeIcon() {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.classList.add('ToolbarSurfaceIcon');
    Svg.setAttribute('viewBox', '0 0 16 16');
    Svg.setAttribute('shape-rendering', 'crispEdges');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');

    Svg.append(
      CreatePixelRect(1, 3, 5, 10, '#4a4a4a'),
      CreatePixelRect(2, 4, 3, 8, '#989898'),
      CreatePixelRect(6, 5, 8, 6, '#8c6d07'),
      CreatePixelRect(6, 6, 9, 4, '#8c6d07'),
      CreatePixelRect(6, 6, 8, 4, '#f9d11f'),
      CreatePixelRect(6, 6, 8, 1, '#fff08a')
    );
    return Svg;
  }

  function CreateMotorIcon() {
    const Svg = document.createElementNS(SvgNs, 'svg');
    Svg.classList.add('ToolbarSurfaceIcon');
    Svg.setAttribute('viewBox', '0 0 16 16');
    Svg.setAttribute('shape-rendering', 'crispEdges');
    Svg.setAttribute('aria-hidden', 'true');
    Svg.setAttribute('focusable', 'false');

    Svg.append(
      CreatePixelRect(1, 3, 5, 10, '#4a4a4a'),
      CreatePixelRect(2, 4, 3, 8, '#989898'),
      CreatePixelRect(6, 5, 8, 6, '#1b4d8c'),
      CreatePixelRect(6, 6, 9, 4, '#1b4d8c'),
      CreatePixelRect(6, 6, 8, 4, '#2e84f5'),
      CreatePixelRect(6, 6, 8, 1, '#96c9ff')
    );
    return Svg;
  }

  function UpdateButtons() {
    for (const [Name, Button] of SurfaceButtons) {
      const Active = Name === ActiveSurface;
      Button.setAttribute('aria-pressed', String(Active));
      Button.dataset.active = String(Active);
    }
  }

  function Cancel() {
    if (!ActiveSurface) {
      return false;
    }
    ActiveSurface = null;
    ActivePointer = null;
    UpdateButtons();
    if (!window.Select?.IsPickingTarget?.()) {
      window.CustomCursor?.SetMode?.(null);
    }
    window.Render?.SetHoveredFace?.(null);
    window.Render?.RequestRender?.();
    return true;
  }

  function SetActiveSurface(Surface) {
    if (Surface !== null && !ValidSurfaces.has(Surface)) {
      throw new RangeError(`Unknown surface tool: ${Surface}`);
    }
    const Next = Surface === ActiveSurface ? null : Surface;
    if (!Next) {
      return Cancel();
    }
    window.Select?.CancelTargetPick?.();
    ActiveSurface = Next;
    ActivePointer = null;
    UpdateButtons();
    window.CustomCursor?.SetMode?.('Glue');
    window.Render?.SetHoveredFace?.(null);
    window.Render?.RequestRender?.();
    return true;
  }

  function IsViewportEventTarget(Target) {
    if (!(Target instanceof Element)) {
      return false;
    }
    if (Target.closest('.PlacePickerModal')) {
      return false;
    }
    return Target === AttachedViewport || Target.classList.contains('RenderCanvas');
  }

  function ApplySurfaceToFace(Item, Side, SurfaceType) {
    if (!Item || Item.ClassName !== 'BasePart' || !ValidSurfaces.has(SurfaceType)) {
      return false;
    }

    window.Sound?.Play('Hit');

    const PrevSurfaces = window.PartGeometry
      ? window.PartGeometry.GetSurfaceTypes(Item)
      : { ...(Item.SurfaceType || {}) };
    const IsWedgeSlope = Item.Shape === 'Wedge' && (Side === 'Front' || Side === 'Top');
    const OtherWedgeSlopeSide = Side === 'Front' ? 'Top' : 'Front';
    const WedgeSlopeReset = IsWedgeSlope && (
      PrevSurfaces[OtherWedgeSlopeSide] !== 'Smooth' ||
      (SurfaceType === 'Smooth' && (PrevSurfaces.Top !== 'Smooth' || PrevSurfaces.Front !== 'Smooth'))
    );
    if (PrevSurfaces[Side] === SurfaceType && !WedgeSlopeReset) {
      return false;
    }

    const BeforeScene = window.Explorer?.SnapshotScene?.();
    const NextSurfaces = { ...PrevSurfaces, [Side]: SurfaceType };
    if (IsWedgeSlope) {
      NextSurfaces[OtherWedgeSlopeSide] = 'Smooth';
    }
    Item.SurfaceType = NextSurfaces;

    window.Explorer?.ApplyJointsForParts?.([Item]);
    window.Explorer?.NotifySceneChanged?.(false);
    document.dispatchEvent(new CustomEvent('SceneSurfaceChanged', {
      detail: { Items: [Item] }
    }));

    if (!window.Toolbar?.IsPlaying?.() && window.Explorer?.SaveScene) {
      window.Explorer.SaveScene().then(() => {
        if (BeforeScene) {
          window.Undo?.Record?.(BeforeScene);
        }
      }).catch((Err) => {
        console.error('Unable to save painted surface change.', Err);
      });
    }
    return true;
  }

  function HandlePointerMove(Event) {
    if (!ActiveSurface) {
      return;
    }
    if ((Event.buttons & 2) !== 0 || !IsViewportEventTarget(Event.target)) {
      window.Render?.SetHoveredFace?.(null);
      return;
    }
    if (ActivePointer && Event.pointerId === ActivePointer.Id &&
      Math.hypot(Event.clientX - ActivePointer.X, Event.clientY - ActivePointer.Y) > 4) {
      ActivePointer.Moved = true;
    }
    const Face = window.Render?.GetPickedFace?.(Event.clientX, Event.clientY) ?? null;
    window.Render?.SetHoveredFace?.(Face);
  }

  function HandlePointerDown(Event) {
    if (!ActiveSurface || Event.button !== 0 || !IsViewportEventTarget(Event.target)) {
      return;
    }
    ActivePointer = {
      Id: Event.pointerId,
      X: Event.clientX,
      Y: Event.clientY,
      Moved: false
    };
  }

  function HandlePointerUp(Event) {
    if (!ActiveSurface || Event.pointerId !== ActivePointer?.Id) {
      return;
    }
    const Pointer = ActivePointer;
    ActivePointer = null;
    if (Event.type !== 'pointerup' || Pointer.Moved) {
      return;
    }
    const Face = window.Render?.GetPickedFace?.(Event.clientX, Event.clientY) ?? null;
    if (Face?.Item && Face?.Side) {
      ApplySurfaceToFace(Face.Item, Face.Side, ActiveSurface);
    }
  }

  function HandlePointerLeave() {
    if (ActiveSurface) {
      window.Render?.SetHoveredFace?.(null);
    }
  }

  function AttachViewport(Viewport = document.querySelector('.SceneCanvas')) {
    if (!Viewport || AttachedViewport === Viewport) {
      return;
    }
    AttachedViewport = Viewport;
    Viewport.addEventListener('pointermove', HandlePointerMove);
    Viewport.addEventListener('pointerdown', HandlePointerDown);
    Viewport.addEventListener('pointerup', HandlePointerUp);
    Viewport.addEventListener('pointercancel', HandlePointerUp);
    Viewport.addEventListener('pointerleave', HandlePointerLeave);
  }

  function AttachGlobalListeners() {
    if (GlobalListenersAttached) {
      return;
    }
    GlobalListenersAttached = true;
    document.addEventListener('keydown', (Event) => {
      if (Event.key === 'Escape' && ActiveSurface) {
        Event.preventDefault();
        Cancel();
      }
    });
    document.addEventListener('PlaceClosed', Cancel);
    document.addEventListener('StudioToolChanged', Cancel);
    document.addEventListener('StudioPlayStateChanged', (Event) => {
      if (Event.detail?.Playing) {
        Cancel();
      }
    });
  }

  function Load(Container) {
    if (!Container) {
      throw new Error('Toolbar container is required to load SurfaceType tools');
    }
    const Group = document.createElement('div');
    Group.className = 'ToolbarSurfaceTypes';
    Group.setAttribute('role', 'group');
    Group.setAttribute('aria-label', 'Surface type tools');

    SurfaceButtons.clear();
    for (const Def of SurfaceButtonDefs) {
      const Button = document.createElement('button');
      Button.className = 'ToolbarSurfaceButton';
      Button.type = 'button';
      Button.dataset.surfaceType = Def.Name;
      Button.setAttribute('aria-label', `${Def.Name} surface tool`);
      Button.setAttribute('aria-pressed', 'false');
      Button.title = `Apply ${Def.Name} surface`;

      if (Def.Texture) {
        const Icon = document.createElement('img');
        Icon.className = 'ToolbarSurfaceIcon';
        Icon.src = Def.Texture;
        Icon.alt = '';
        Icon.setAttribute('aria-hidden', 'true');
        Button.append(Icon);
      } else if (Def.Name === 'Smooth') {
        Button.append(CreateSmoothIcon());
      } else if (Def.Name === 'Motor') {
        Button.append(CreateMotorIcon());
      } else {
        Button.append(CreateHingeIcon());
      }

      Button.addEventListener('click', () => SetActiveSurface(Def.Name));
      SurfaceButtons.set(Def.Name, Button);
      Group.append(Button);
    }

    UpdateButtons();
    Container.append(Group);
    AttachViewport();
    AttachGlobalListeners();
    return Group;
  }

  window.SurfaceTool = {
    Load,
    Cancel,
    SetActiveSurface,
    GetActiveSurface: () => ActiveSurface,
    IsActive: () => Boolean(ActiveSurface),
    ApplySurfaceToFace
  };
})();
