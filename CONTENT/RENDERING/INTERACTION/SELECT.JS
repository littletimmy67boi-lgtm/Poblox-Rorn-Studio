(() => {
  const OutlineColor = [97 / 255, 165 / 255, 255 / 255];
  const OutlineThickness = 4;
  let Canvas;
  let SelectedItems = [];
  let ActivePointer;
  let TargetPick = null;

  function UpdateSelection(Items) {
    SelectedItems = [...new Set(Items)];
    document.dispatchEvent(new CustomEvent('SceneSelectionChange', {
      detail: { Items: [...SelectedItems] }
    }));
  }

  function Clear() {
    UpdateSelection([]);
  }

  function Click(Item, Additive = false) {
    if (TargetPick) {
      return;
    }
    if (!Item) {
      if (!Additive) {
        Clear();
      }
      return;
    }

    if (Additive) {
      UpdateSelection(SelectedItems.includes(Item)
        ? SelectedItems.filter((Selected) => Selected !== Item)
        : [...SelectedItems, Item]);
    } else if (SelectedItems.length === 1 && SelectedItems[0] === Item) {
      Clear();
    } else {
      UpdateSelection([Item]);
    }
  }

  function StopTargetPick() {
    TargetPick = null;
    window.CustomCursor?.SetMode?.(null);
    window.Render?.SetHoveredItem?.(null);
  }

  function CancelTargetPick() {
    if (!TargetPick) {
      return false;
    }
    const Cancelled = TargetPick;
    StopTargetPick();
    Cancelled.OnCancel?.();
    return true;
  }

  function StartTargetPick(Options) {
    if (!Options || typeof Options.OnPick !== 'function') {
      throw new TypeError('Target pick requires an OnPick callback');
    }
    window.SurfaceTool?.Cancel?.();
    CancelTargetPick();
    TargetPick = {
      Filter: typeof Options.Filter === 'function' ? Options.Filter : null,
      OnPick: Options.OnPick,
      OnCancel: Options.OnCancel,
      IncludeLocked: Options.IncludeLocked !== false
    };
    window.CustomCursor?.SetMode?.('Glue');
  }

  function PickTarget(Item) {
    if (!TargetPick) {
      return false;
    }
    if (TargetPick.Filter && !TargetPick.Filter(Item)) {
      return false;
    }
    const Current = TargetPick;
    StopTargetPick();
    window.Sound?.Play('Beep');
    Current.OnPick(Item);
    return true;
  }

  function ResolveViewportTarget(Item, AltKey = false) {
    if (!Item) {
      return null;
    }
    if (AltKey) {
      if (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') {
        window.Explorer?.ExpandAncestors?.(Item);
      }
      return Item;
    }
    return window.Explorer?.GetTopmostModel?.(Item) || Item;
  }

  function HandlePointerDown(Event) {
    if (Event.button !== 0 || window.SurfaceTool?.IsActive?.()) {
      return;
    }

    ActivePointer = {
      Id: Event.pointerId,
      X: Event.clientX,
      Y: Event.clientY,
      Moved: false,
      Additive: Event.shiftKey || Event.metaKey || Event.ctrlKey,
      Alt: Boolean(Event.altKey)
    };
    Canvas.setPointerCapture(Event.pointerId);
  }

  function HandlePointerMove(Event) {
    if (TargetPick && !ActivePointer) {
      const Hit = window.Render.Pick(Event.clientX, Event.clientY, TargetPick.IncludeLocked);
      const ValidHit = Hit && (!TargetPick.Filter || TargetPick.Filter(Hit)) ? Hit : null;
      window.Render.SetHoveredItem?.(ValidHit);
    }

    if (Event.pointerId !== ActivePointer?.Id) {
      return;
    }

    if (Math.hypot(Event.clientX - ActivePointer.X, Event.clientY - ActivePointer.Y) > 4) {
      ActivePointer.Moved = true;
    }
  }

  function HandlePointerLeave() {
    if (TargetPick) {
      window.Render?.SetHoveredItem?.(null);
    }
  }

  function EndPointer(Event) {
    if (Event.pointerId !== ActivePointer?.Id) {
      return;
    }

    const Pointer = ActivePointer;
    ActivePointer = undefined;
    if (!Pointer.Moved && Event.type === 'pointerup') {
      const Hit = window.Render.Pick(
        Event.clientX,
        Event.clientY,
        Boolean(TargetPick && TargetPick.IncludeLocked)
      );
      if (TargetPick) {
        if (Hit) {
          PickTarget(Hit);
        }
        return;
      }
      const Resolved = ResolveViewportTarget(Hit, Pointer.Alt || Boolean(Event.altKey));
      Click(Resolved, Pointer.Additive);
    }
  }

  function HandleKeyDown(Event) {
    if (Event.key === 'Escape' && TargetPick) {
      Event.preventDefault();
      CancelTargetPick();
    }
  }

  function Attach(Viewport) {
    if (Canvas) {
      throw new Error('Viewport selection has already been attached');
    }

    Canvas = Viewport;
    Canvas.addEventListener('pointerdown', HandlePointerDown);
    Canvas.addEventListener('pointermove', HandlePointerMove);
    Canvas.addEventListener('pointerleave', HandlePointerLeave);
    Canvas.addEventListener('pointerup', EndPointer);
    Canvas.addEventListener('pointercancel', EndPointer);
    Canvas.addEventListener('lostpointercapture', EndPointer);
    document.addEventListener('keydown', HandleKeyDown);
    document.addEventListener('PlaceClosed', () => {
      CancelTargetPick();
    });
  }

  window.Select = {
    Attach,
    Set: UpdateSelection,
    Clear,
    Click,
    StartTargetPick,
    CancelTargetPick,
    PickTarget,
    IsPickingTarget: () => Boolean(TargetPick),
    GetSelected: () => [...SelectedItems],
    OutlineColor,
    OutlineThickness
  };
})();
