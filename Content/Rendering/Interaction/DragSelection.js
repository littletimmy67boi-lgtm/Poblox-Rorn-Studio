(() => {
  const DragThreshold = 4;
  const Attached = new WeakSet();
  let Active;
  let GlobalListenersAttached = false;

  function GetBounds(State) {
    const Left = Math.min(State.StartX, State.PointerX);
    const Top = Math.min(State.StartY, State.PointerY);
    return {
      Left,
      Top,
      Right: Math.max(State.StartX, State.PointerX),
      Bottom: Math.max(State.StartY, State.PointerY)
    };
  }

  function UpdateOverlay(State) {
    const Bounds = State.Container.getBoundingClientRect();
    const Selection = GetBounds(State);
    State.Overlay.style.left = `${
      Selection.Left - Bounds.left + State.Container.scrollLeft
    }px`;
    State.Overlay.style.top = `${
      Selection.Top - Bounds.top + State.Container.scrollTop
    }px`;
    State.Overlay.style.width = `${Selection.Right - Selection.Left}px`;
    State.Overlay.style.height = `${Selection.Bottom - Selection.Top}px`;
    State.Overlay.hidden = false;
  }

  function SelectItems(Items, Additive) {
    if (Additive) {
      Items = [...new Set([...window.Select.GetSelected(), ...Items])];
    }
    window.Select.Set(Items);
  }

  function CompleteSelection(State) {
    const Bounds = GetBounds(State);
    const Items = [];
    if (State.Mode === 'viewport') {
      for (const Item of window.Explorer.GetItems()) {
        if (Item.ClassName !== 'BasePart' || Item.Lock || !Array.isArray(Item.Position)) {
          continue;
        }
        const Point = window.Render.ProjectToViewport(Item.Position);
        if (Point && Point.X >= Bounds.Left && Point.X <= Bounds.Right &&
          Point.Y >= Bounds.Top && Point.Y <= Bounds.Bottom) {
          Items.push(Item);
        }
      }
    } else {
      for (const Bar of State.Rows.querySelectorAll(
        '.ExplorerItem, .ExplorerFolderSelect'
      )) {
        const Rect = Bar.getBoundingClientRect();
        if (Rect.width > 0 && Rect.height > 0 &&
          Rect.left >= Bounds.Left && Rect.right <= Bounds.Right &&
          Rect.top >= Bounds.Top && Rect.bottom <= Bounds.Bottom) {
          Items.push(Bar.SceneItem);
        }
      }
    }
    SelectItems(Items, State.Additive);
  }

  function Begin(Event, Mode, Target, Container, Rows) {
    if (Event.button !== 0 || Active || window.Select?.IsPickingTarget?.()) {
      return;
    }
    if (Mode === 'viewport') {
      const Item = window.Render.Pick(Event.clientX, Event.clientY);
      if (Item && Item.Name !== 'Baseplate') {
        return;
      }
    }
    if (Mode === 'explorer' && Event.target instanceof Element &&
      Event.target.closest('.ExplorerExpand, .ExplorerItem, .ExplorerDraggable')) {
      return;
    }

    Active = {
      Mode,
      Container,
      Rows,
      Overlay: Container.querySelector('.SelectionMarquee'),
      PointerId: Event.pointerId,
      StartX: Event.clientX,
      StartY: Event.clientY,
      PointerX: Event.clientX,
      PointerY: Event.clientY,
      Additive: Event.shiftKey || Event.metaKey || Event.ctrlKey,
      Moved: false
    };
  }

  function HandlePointerMove(Event) {
    if (Event.pointerId !== Active?.PointerId) {
      return;
    }

    Active.PointerX = Event.clientX;
    Active.PointerY = Event.clientY;
    if (!Active.Moved &&
      Math.hypot(Event.clientX - Active.StartX, Event.clientY - Active.StartY) <= DragThreshold) {
      return;
    }

    Active.Moved = true;
    Event.preventDefault();
    UpdateOverlay(Active);
  }

  function EndPointer(Event) {
    if (Event.pointerId !== Active?.PointerId) {
      return;
    }

    const State = Active;
    Active = undefined;
    State.Overlay.hidden = true;
    if (Event.type !== 'pointerup' || !State.Moved) {
      return;
    }

    State.PointerX = Event.clientX;
    State.PointerY = Event.clientY;
    CompleteSelection(State);
  }

  function AttachListeners() {
    if (GlobalListenersAttached) {
      return;
    }
    GlobalListenersAttached = true;
    document.addEventListener('pointermove', HandlePointerMove, true);
    document.addEventListener('pointerup', EndPointer, true);
    document.addEventListener('pointercancel', EndPointer, true);
  }

  function Attach(Mode, Target, Container, Rows) {
    if (Attached.has(Target)) {
      throw new Error('Drag selection has already been attached to this area');
    }
    Attached.add(Target);
    Container.classList.add('DragSelectionHost');
    const Overlay = document.createElement('div');
    Overlay.className = 'SelectionMarquee';
    Overlay.hidden = true;
    Container.append(Overlay);
    Target.addEventListener('pointerdown', (Event) =>
      Begin(Event, Mode, Target, Container, Rows)
    );
    AttachListeners();
  }

  function AttachViewport(Canvas) {
    if (!Canvas.parentElement) {
      throw new Error('The viewport canvas must be attached before selection');
    }
    Attach('viewport', Canvas, Canvas.parentElement, null);
  }

  function AttachExplorer(Rows) {
    if (!Rows.parentElement) {
      throw new Error('The Explorer list must be attached before selection');
    }
    Attach('explorer', Rows.parentElement, Rows.parentElement, Rows);
  }

  window.DragSelection = { AttachViewport, AttachExplorer };
})();