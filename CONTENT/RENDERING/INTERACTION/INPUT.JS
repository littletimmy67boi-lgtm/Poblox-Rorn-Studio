(() => {
  const MovementKeys = new Set(['w', 'a', 's', 'd']);
  const VehicleKeys = new Set(['u', 'h', 'j', 'k', 'i', 'l', 'o', ';', 'y', 'g']);
  let Canvas;
  let ActivePointer;
  let PreviousPointer;
  let RightClickCandidate = null;
  let PointerInsideCanvas = false;
  let CurrentCanvasPointer = null;
  let LastAnchorPointer = null;
  let HeldKeys = new Set();
  let MovementFrame;
  let PreviousFrameTime;
  let DragHints;
  const DragHintBoxes = new Map();
  const DragHintTimers = new Map();

  function RecordCanvasPointer(Event, AsAnchor = false) {
    if (!Number.isFinite(Event?.clientX) || !Number.isFinite(Event?.clientY)) {
      return;
    }
    PointerInsideCanvas = true;
    CurrentCanvasPointer = { X: Event.clientX, Y: Event.clientY };
    if (AsAnchor) {
      LastAnchorPointer = { X: Event.clientX, Y: Event.clientY };
    }
  }

  function ClearSpawnAnchor() {
    LastAnchorPointer = null;
  }

  function GetSpawnPointer() {
    if (PointerInsideCanvas && CurrentCanvasPointer) {
      return { ...CurrentCanvasPointer };
    }
    if (LastAnchorPointer) {
      return { ...LastAnchorPointer };
    }
    return null;
  }

  function ClearKeys() {
    HeldKeys.clear();
    PreviousFrameTime = undefined;
    if (MovementFrame !== undefined) {
      window.cancelAnimationFrame(MovementFrame);
      MovementFrame = undefined;
    }
    window.PlayerCharacterController?.ClearInput?.();
    window.HingeJoint?.ClearControllerKeys?.();
  }

  function SetDragHintsVisible(Visible) {
    if (!DragHints) {
      return;
    }
    DragHints.hidden = !Visible;
    if (!Visible) {
      for (const [Key, Box] of DragHintBoxes.entries()) {
        delete Box.dataset.active;
        const Timer = DragHintTimers.get(Key);
        if (Timer !== undefined) {
          window.clearTimeout(Timer);
          DragHintTimers.delete(Key);
        }
      }
    }
  }

  function PositionDragHints(ClientX, ClientY) {
    if (!DragHints || !Number.isFinite(ClientX) || !Number.isFinite(ClientY)) {
      return;
    }

    const Bounds = DragHints.parentElement.getBoundingClientRect();
    const HintWidth = DragHints.offsetWidth;
    const HintHeight = DragHints.offsetHeight;
    const Offset = 14;
    const LocalX = ClientX - Bounds.left;
    const LocalY = ClientY - Bounds.top;
    const MaxLeft = Math.max(8, Bounds.width - HintWidth - 8);
    const MaxTop = Math.max(8, Bounds.height - HintHeight - 8);
    const Left = LocalX + Offset + HintWidth <= Bounds.width - 8
      ? LocalX + Offset
      : LocalX - HintWidth - Offset;
    const Top = LocalY + Offset + HintHeight <= Bounds.height - 8
      ? LocalY + Offset
      : LocalY - HintHeight - Offset;

    DragHints.style.left = `${Math.min(Math.max(8, Left), MaxLeft)}px`;
    DragHints.style.top = `${Math.min(Math.max(8, Top), MaxTop)}px`;
  }

  function FlashDragHint(Key) {
    const Upper = String(Key || '').toUpperCase();
    const Box = DragHintBoxes.get(Upper);
    if (!Box) {
      return;
    }
    Box.dataset.active = 'true';
    const Existing = DragHintTimers.get(Upper);
    if (Existing !== undefined) {
      window.clearTimeout(Existing);
    }
    const Timer = window.setTimeout(() => {
      DragHintTimers.delete(Upper);
      delete Box.dataset.active;
    }, 140);
    DragHintTimers.set(Upper, Timer);
  }

  function CreateDragHints(Viewport) {
    const Container = Viewport.closest?.('.SceneCanvas') || Viewport.parentElement;
    if (!Container) {
      return;
    }
    DragHints = document.createElement('div');
    DragHints.className = 'DragKeyHints';
    DragHints.hidden = true;
    DragHints.setAttribute('aria-hidden', 'true');

    for (const Key of ['R', 'T']) {
      const Box = document.createElement('div');
      Box.className = 'DragKeyBox';
      Box.dataset.key = Key;
      Box.textContent = Key;
      DragHints.append(Box);
      DragHintBoxes.set(Key, Box);
    }
    Container.append(DragHints);
  }

  function GetMovement() {
    let Forward = Number(HeldKeys.has('w')) - Number(HeldKeys.has('s'));
    let Strafe = Number(HeldKeys.has('d')) - Number(HeldKeys.has('a'));
    const Length = Math.hypot(Forward, Strafe);
    if (Length > 1) {
      Forward /= Length;
      Strafe /= Length;
    }
    return [Forward, Strafe];
  }

  function MoveWhileKeysHeld(Time) {
    MovementFrame = undefined;
    if (!Canvas?.isConnected || HeldKeys.size === 0) {
      PreviousFrameTime = undefined;
      return;
    }

    const DeltaSeconds = PreviousFrameTime === undefined
      ? 0
      : Math.min((Time - PreviousFrameTime) / 1000, 0.1);
    PreviousFrameTime = Time;
    const [Forward, Strafe] = GetMovement();
    window.Render.MoveLocal(Forward, Strafe, DeltaSeconds);
    MovementFrame = window.requestAnimationFrame(MoveWhileKeysHeld);
  }

  function StartMovement() {
    if (MovementFrame === undefined) {
      PreviousFrameTime = window.performance.now();
      MovementFrame = window.requestAnimationFrame(MoveWhileKeysHeld);
    }
  }

  function HandlePointerDown(Event) {
    Canvas.focus({ preventScroll: true });
    RecordCanvasPointer(Event, true);
    if (Event.button !== 2 || window.HandleGiz?.IsDragging?.()) {
      return;
    }

    Event.preventDefault();
    ActivePointer = Event.pointerId;
    PreviousPointer = [Event.clientX, Event.clientY];
    RightClickCandidate = {
      PointerId: Event.pointerId,
      StartX: Event.clientX,
      StartY: Event.clientY,
      Moved: false
    };
    Canvas.setPointerCapture(Event.pointerId);
  }

  function HandlePointerMove(Event) {
    RecordCanvasPointer(Event, false);
    if (RightClickCandidate && Event.pointerId === RightClickCandidate.PointerId &&
      !RightClickCandidate.Moved &&
      Math.hypot(Event.clientX - RightClickCandidate.StartX, Event.clientY - RightClickCandidate.StartY) > 4) {
      RightClickCandidate.Moved = true;
    }
    if (ActivePointer === undefined || Event.pointerId !== ActivePointer) {
      return;
    }

    const DeltaX = Event.clientX - PreviousPointer[0];
    const DeltaY = Event.clientY - PreviousPointer[1];
    PreviousPointer = [Event.clientX, Event.clientY];
    window.Render.Orbit(DeltaX, -DeltaY);
  }

  function HandlePointerLeave() {
    PointerInsideCanvas = false;
    CurrentCanvasPointer = null;
  }

  function EndPointer(Event) {
    const ClickState = RightClickCandidate && Event.pointerId === RightClickCandidate.PointerId
      ? RightClickCandidate
      : null;
    if (ClickState) {
      RightClickCandidate = null;
    }
    if (Event.pointerId === ActivePointer) {
      ActivePointer = undefined;
      PreviousPointer = undefined;
    }

    if (Event.type === 'pointerup' && ClickState && !ClickState.Moved &&
      window.Explorer?.IsPlaceOpen?.() &&
      !window.HandleGiz?.IsDragging?.() &&
      !window.Drag?.IsDragging?.() &&
      !window.Select?.IsPickingTarget?.() &&
      !window.SurfaceTool?.IsActive?.()) {
      const Hit = window.Render?.Pick?.(Event.clientX, Event.clientY) || null;
      let TargetItem = Hit;
      if (Hit) {
        const TopModel = Event.altKey ? null : window.Explorer?.GetTopmostModel?.(Hit);
        const Resolved = TopModel || Hit;
        TargetItem = Resolved;
        if (!window.Select.GetSelected().includes(Resolved)) {
          window.Select.Set([Resolved]);
        }
      } else {
        window.Select?.Clear?.();
      }
      window.ContextMenu?.OpenViewport?.(Event.clientX, Event.clientY, {
        Pointer: { X: Event.clientX, Y: Event.clientY },
        TargetItem
      });
    }
  }

  function HandleKeyDown(Event) {
    const Target = Event.target;
    const InEditable = Target instanceof Element &&
      Target.closest('input, textarea, select, [contenteditable="true"]');

    if ((Event.ctrlKey || Event.metaKey) && !Event.altKey && !Event.shiftKey) {
      if (InEditable) {
        return;
      }

      const ShortcutKey = Event.key.toLowerCase();
      if (ShortcutKey === 'x') {
        Event.preventDefault();
        window.Explorer?.CutSelected?.().catch((Err) => {
          console.error('Unable to cut selected scene items.', Err);
        });
        return;
      }
      if (ShortcutKey === 'c') {
        if (window.Explorer?.CopySelected?.()) {
          Event.preventDefault();
        }
        return;
      }
      if (ShortcutKey === 'v') {
        Event.preventDefault();
        window.Explorer?.PasteClipboard?.().catch((Err) => {
          console.error('Unable to paste scene items.', Err);
        });
        return;
      }
      if (ShortcutKey === 'd') {
        Event.preventDefault();
        window.Explorer?.DuplicateSelected?.().catch((Err) => {
          console.error('Unable to duplicate selected scene items.', Err);
        });
        return;
      }
      if (ShortcutKey === 'g') {
        Event.preventDefault();
        window.Explorer?.GroupSelected?.().catch((Err) => {
          console.error('Unable to group selected scene items.', Err);
        });
        return;
      }
      return;
    }

    if (!Event.ctrlKey && !Event.metaKey && !Event.altKey && !InEditable) {
      const DragKey = Event.key.toLowerCase();
      if (DragKey === 'r' || DragKey === 't') {
        const Upper = DragKey.toUpperCase();
        if (window.Drag?.IsDragging?.()) {
          if (window.Drag.RotateDragged?.(Upper)) {
            Event.preventDefault();
          }
          return;
        }
        if (window.HandleGiz?.IsMoveDragging?.()) {
          if (window.HandleGiz.RotateDragged?.(Upper)) {
            Event.preventDefault();
          }
          return;
        }
      }
      if (DragKey === 'f' && !Event.shiftKey) {
        const Selected = window.Select?.GetSelected?.() ?? [];
        if (Selected.length > 0 && window.Render?.FocusOnItems?.(Selected)) {
          Event.preventDefault();
        }
        return;
      }
      if (DragKey === 'y' && !Event.shiftKey &&
        window.PlayerCharacterController?.IsActive?.() &&
        !window.HingeJoint?.UsesControllerKey?.('y')) {
        if (window.Render?.ResetCharacterCameraZoom?.()) {
          Event.preventDefault();
        }
        return;
      }
      if (Event.key === 'F2' && !Event.shiftKey) {
        const Selected = window.Select?.GetSelected?.() ?? [];
        if (Selected.length === 1 && window.Explorer?.StartRename?.(Selected[0])) {
          Event.preventDefault();
        }
        return;
      }
    }

    if (Event.key === 'Delete' || Event.key === 'Backspace') {
      if (InEditable) {
        return;
      }

      const SceneItems = new Set(window.Explorer.GetItems());
      if (!window.Select.GetSelected().some((Item) => SceneItems.has(Item))) {
        return;
      }

      Event.preventDefault();
      window.Explorer.DeleteSelected().catch((Err) => {
        console.error('Unable to delete selected scene items.', Err);
      });
      return;
    }

    const Key = (Event.key === ' ' || Event.code === 'Space')
      ? ' '
      : (Event.key === ':' || Event.code === 'Semicolon')
        ? ';'
        : Event.key.toLowerCase();

    if (window.Toolbar?.IsPlaying?.() &&
      !InEditable && !Event.ctrlKey && !Event.metaKey && !Event.altKey &&
      Canvas && !Canvas.hidden && VehicleKeys.has(Key)) {
      window.HingeJoint?.SetControllerKey?.(Key, true);
      if (window.HingeJoint?.UsesControllerKey?.(Key)) {
        Event.preventDefault();
      }
    }

    if (window.PlayerCharacterController?.IsActive?.()) {
      if (!InEditable && !Event.ctrlKey && !Event.metaKey && !Event.altKey &&
        Canvas && !Canvas.hidden && (MovementKeys.has(Key) || Key === ' ')) {
        Event.preventDefault();
        window.PlayerCharacterController.SetKey(Key, true);
      }
      return;
    }

    if (!MovementKeys.has(Key) || document.activeElement !== Canvas) {
      return;
    }

    Event.preventDefault();
    HeldKeys.add(Key);
    StartMovement();
  }

  function HandleKeyUp(Event) {
    const Key = (Event.key === ' ' || Event.code === 'Space')
      ? ' '
      : (Event.key === ':' || Event.code === 'Semicolon')
        ? ';'
        : Event.key.toLowerCase();
    if (VehicleKeys.has(Key)) {
      window.HingeJoint?.SetControllerKey?.(Key, false);
    }
    if (MovementKeys.has(Key) || Key === ' ') {
      window.PlayerCharacterController?.SetKey?.(Key, false);
    }
    if (HeldKeys.delete(Key) && HeldKeys.size === 0) {
      ClearKeys();
    }
  }

  function HandleWheel(Event) {
    Event.preventDefault();
    RecordCanvasPointer(Event, true);
    if (window.HandleGiz?.IsDragging?.()) {
      return;
    }
    window.Render.Zoom(Event.deltaY, Event.clientX, Event.clientY);
  }

  function Attach(Viewport) {
    if (Canvas) {
      throw new Error('Viewport input has already been attached');
    }

    Canvas = Viewport;
    Canvas.tabIndex = 0;
    Canvas.setAttribute(
      'aria-label',
      '3D viewport. Click parts to select, left-drag to move them, press R or T while dragging to rotate or tilt, right-drag to rotate camera, WASD to move, and scroll to zoom.'
    );
    CreateDragHints(Viewport);
    Canvas.addEventListener('pointerdown', HandlePointerDown);
    Canvas.addEventListener('pointermove', HandlePointerMove);
    Canvas.addEventListener('pointerleave', HandlePointerLeave);
    Canvas.addEventListener('pointerup', EndPointer);
    Canvas.addEventListener('pointercancel', EndPointer);
    Canvas.addEventListener('lostpointercapture', EndPointer);
    Canvas.addEventListener('contextmenu', (Event) => Event.preventDefault());
    Canvas.addEventListener('wheel', HandleWheel, { passive: false });
    Canvas.addEventListener('blur', ClearKeys);
    document.addEventListener('keydown', HandleKeyDown);
    document.addEventListener('keyup', HandleKeyUp);
    document.addEventListener('PlaceClosed', () => {
      PointerInsideCanvas = false;
      CurrentCanvasPointer = null;
      LastAnchorPointer = null;
      RightClickCandidate = null;
      ClearKeys();
      SetDragHintsVisible(false);
    });
    document.addEventListener('StudioPlayStateChanged', (Event) => {
      if (!Event.detail?.Playing) {
        window.HingeJoint?.ClearControllerKeys?.();
      }
    });
    document.addEventListener('PlaceLoaded', ClearSpawnAnchor);
    window.addEventListener('blur', ClearKeys);
  }

  window.Input = {
    Attach,
    SetDragHintsVisible,
    PositionDragHints,
    FlashDragHint,
    GetSpawnPointer,
    ClearSpawnAnchor
  };
})();