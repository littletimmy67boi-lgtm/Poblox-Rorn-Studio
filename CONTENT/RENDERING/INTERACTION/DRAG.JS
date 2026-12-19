(() => {
  const DragThreshold = 4;
  let Canvas;
  let Candidate;
  let MovementFrame;

  function Dot(First, Second) {
    return First[0] * Second[0] + First[1] * Second[1] + First[2] * Second[2];
  }

  function RoundValue(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function GetPartHalfExtents(Item) {
    return window.PartGeometry?.GetWorldHalfExtents
      ? window.PartGeometry.GetWorldHalfExtents(Item)
      : [Item.Size[0] / 2, Item.Size[1] / 2, Item.Size[2] / 2];
  }

  function GetGroupBounds(Items, Positions) {
    const Min = [Infinity, Infinity, Infinity];
    const Max = [-Infinity, -Infinity, -Infinity];
    for (let Index = 0; Index < Items.length; Index += 1) {
      const Half = GetPartHalfExtents(Items[Index]);
      const Position = Positions[Index];
      for (let Axis = 0; Axis < 3; Axis += 1) {
        Min[Axis] = Math.min(Min[Axis], Position[Axis] - Half[Axis]);
        Max[Axis] = Math.max(Max[Axis], Position[Axis] + Half[Axis]);
      }
    }
    return {
      Min,
      Max,
      Center: [0, 1, 2].map((Axis) => (Min[Axis] + Max[Axis]) / 2),
      Size: [0, 1, 2].map((Axis) => Max[Axis] - Min[Axis])
    };
  }

  function GetHalfExtentAlongNormal(Items, Bounds, Normal) {
    if (Items.length === 1 && Items[0].Shape === 'Ball') {
      const Matrix = window.PartGeometry?.GetRotationMatrix
        ? window.PartGeometry.GetRotationMatrix(Items[0].Rotation)
        : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const LocalNormal = [
        Matrix[0] * Normal[0] + Matrix[3] * Normal[1] + Matrix[6] * Normal[2],
        Matrix[1] * Normal[0] + Matrix[4] * Normal[1] + Matrix[7] * Normal[2],
        Matrix[2] * Normal[0] + Matrix[5] * Normal[1] + Matrix[8] * Normal[2]
      ];
      const Size = Items[0].Size;
      return Math.hypot(
        LocalNormal[0] * Size[0] / 2,
        LocalNormal[1] * Size[1] / 2,
        LocalNormal[2] * Size[2] / 2
      );
    }
    return (
      Math.abs(Normal[0]) * Bounds.Size[0] +
      Math.abs(Normal[1]) * Bounds.Size[1] +
      Math.abs(Normal[2]) * Bounds.Size[2]
    ) / 2;
  }

  function IntersectPlane(Origin, Direction, PlanePoint, PlaneNormal) {
    const Denom = Dot(Direction, PlaneNormal);
    if (Math.abs(Denom) < 1e-6) {
      return null;
    }
    const T = Dot(
      PlanePoint.map((Value, Axis) => Value - Origin[Axis]),
      PlaneNormal
    ) / Denom;
    if (T <= 0) {
      return null;
    }
    return Origin.map((Value, Axis) => Value + Direction[Axis] * T);
  }

  function BeginDrag(State) {
    const CurrentSelection = window.Select.GetSelected();
    const SceneItems = new Set(window.Explorer.GetItems());
    const SelectedRaw = CurrentSelection.filter((Item) => SceneItems.has(Item));
    const ExpandedParts = window.Explorer.GetDescendantBaseParts
      ? window.Explorer.GetDescendantBaseParts(SelectedRaw)
      : SelectedRaw.filter((Item) => Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat');
    const Selection = ExpandedParts.filter((Item) =>
      SceneItems.has(Item) && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') && Item.Name !== 'Baseplate' && !Item.Lock
    );
    let SeedItems;
    if (State.Alt && !SelectedRaw.includes(State.Item)) {
      window.Explorer?.ExpandAncestors?.(State.Item);
      window.Select.Set([State.Item]);
      SeedItems = [State.Item];
    } else if (Selection.includes(State.Item)) {
      SeedItems = Selection;
    } else {
      const Target = window.Explorer?.GetTopmostModel?.(State.Item) || State.Item;
      window.Select.Set([Target]);
      const TargetParts = Target.ClassName === 'Model' && window.Explorer.GetDescendantBaseParts
        ? window.Explorer.GetDescendantBaseParts(Target)
        : [Target];
      const Movable = TargetParts.filter((Item) =>
        SceneItems.has(Item) && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') && Item.Name !== 'Baseplate' && !Item.Lock
      );
      SeedItems = Movable.includes(State.Item) ? Movable : [State.Item];
    }
    State.Items = SeedItems;

    State.OriginalPositions = State.Items.map((Item) => [...Item.Position]);
    State.OriginalTransforms = State.Items.map((Item) => ({
      Item,
      Position: [...Item.Position],
      Size: [...Item.Size],
      Rotation: Array.isArray(Item.Rotation) ? [...Item.Rotation] : null
    }));
    State.OriginalBounds = GetGroupBounds(State.Items, State.OriginalPositions);
    State.BeforeScene = window.Explorer.SnapshotScene();

    const InitialSurface = window.Render.PickSurface?.(State.X, State.Y, State.Items) ?? null;
    if (InitialSurface) {
      const Normal = InitialSurface.Normal;
      const HalfExtent = GetHalfExtentAlongNormal(State.Items, State.OriginalBounds, Normal);
      const FlushCenter = InitialSurface.Point.map(
        (Value, Axis) => Value + Normal[Axis] * HalfExtent
      );
      const Diff = State.OriginalBounds.Center.map((Value, Axis) => Value - FlushCenter[Axis]);
      const NormalProj = Dot(Diff, Normal);
      const TangentOffset = Diff.map((Value, Axis) => Value - Normal[Axis] * NormalProj);
      const MaxDim = Math.max(...State.OriginalBounds.Size, 1);
      State.InitialNormal = Normal;
      State.InitialTangentOffset = Math.hypot(...TangentOffset) <= MaxDim
        ? TangentOffset
        : [0, 0, 0];
      State.LastPlanePoint = InitialSurface.Point;
      State.LastNormal = Normal;
    } else {
      State.InitialNormal = null;
      State.InitialTangentOffset = [0, 0, 0];
      State.LastPlanePoint = [...State.OriginalBounds.Center];
      State.LastNormal = [0, 1, 0];
    }
    State.LastTargetCenter = [...State.OriginalBounds.Center];
    State.Dragging = true;
    window.Input?.SetDragHintsVisible?.(true);
    window.Input?.PositionDragHints?.(State.PointerX, State.PointerY);
  }

  function HandlePointerDown(Event) {
    if (Event.button !== 0 || window.Select?.IsPickingTarget?.() || window.SurfaceTool?.IsActive?.()) {
      return;
    }

    const Item = window.Render.Pick(Event.clientX, Event.clientY);
    if (!Item || Item.Name === 'Baseplate' || Item.Lock) {
      Candidate = undefined;
      return;
    }

    Candidate = {
      PointerId: Event.pointerId,
      Item,
      X: Event.clientX,
      Y: Event.clientY,
      PointerX: Event.clientX,
      PointerY: Event.clientY,
      Alt: Boolean(Event.altKey),
      Dragging: false
    };
  }

  function SnapTangentAxis(Value, Axis, Bounds, SurfaceItem, YStep, GridSize, OtherParts) {
    const Step = Axis === 1 ? YStep : GridSize;
    if (SurfaceItem && Array.isArray(SurfaceItem.Position) && Array.isArray(SurfaceItem.Size)) {
      const DragHalf = Bounds.HalfExtents[Axis];
      const SurfaceHalf = GetPartHalfExtents(SurfaceItem)[Axis];
      const SurfaceMin = SurfaceItem.Position[Axis] - SurfaceHalf;
      const SurfaceMax = SurfaceItem.Position[Axis] + SurfaceHalf;
      const EdgeCandidates = [
        SurfaceMin + DragHalf,
        SurfaceMax - DragHalf,
        SurfaceMin - DragHalf,
        SurfaceMax + DragHalf
      ];
      const Threshold = Axis === 1 ? Math.min(0.45, Step * 0.45) : 0.45;
      let BestEdge = null;
      let BestDistance = Threshold;
      for (const Edge of EdgeCandidates) {
        const Distance = Math.abs(Value - Edge);
        if (Distance <= BestDistance) {
          BestDistance = Distance;
          BestEdge = Edge;
        }
      }
      if (BestEdge !== null) {
        return RoundValue(BestEdge);
      }
    }

    const SurfaceSnap = window.SnapToGrid?.FindSurfaceSnap?.(
      Value,
      Axis,
      Bounds,
      OtherParts,
      Axis === 1 ? Math.min(0.38, Step * 0.48) : 0.38
    );
    if (SurfaceSnap !== null && SurfaceSnap !== undefined) {
      return SurfaceSnap;
    }

    const Half = Bounds.HalfExtents[Axis];
    const SnappedMin = window.SnapToGrid.Snap(Value - Half, Step);
    return RoundValue(SnappedMin + Half);
  }

  function FindDropSupportTop(Bounds, OtherParts, MaxTopY) {
    let MaxTop = null;
    for (const Part of OtherParts) {
      if (!Part || !Array.isArray(Part.Position) || !Array.isArray(Part.Size)) {
        continue;
      }
      const Half = GetPartHalfExtents(Part);
      const OverlapX = Math.min(Bounds.Max[0], Part.Position[0] + Half[0]) -
        Math.max(Bounds.Min[0], Part.Position[0] - Half[0]);
      const OverlapZ = Math.min(Bounds.Max[2], Part.Position[2] + Half[2]) -
        Math.max(Bounds.Min[2], Part.Position[2] - Half[2]);
      if (OverlapX <= 0.005 || OverlapZ <= 0.005) {
        continue;
      }
      const TopY = Part.Position[1] + Half[1];
      if (TopY <= MaxTopY + 0.05 && (MaxTop === null || TopY > MaxTop)) {
        MaxTop = TopY;
      }
    }
    return MaxTop;
  }

  function ApplyMovement(State) {
    const SurfaceHit = window.Render.PickSurface?.(
      State.PointerX,
      State.PointerY,
      State.Items
    ) ?? null;

    let Normal;
    let RawCenter;
    if (SurfaceHit) {
      Normal = SurfaceHit.Normal;
      State.LastPlanePoint = SurfaceHit.Point;
      State.LastNormal = Normal;
      const HalfExtent = GetHalfExtentAlongNormal(State.Items, State.OriginalBounds, Normal);
      RawCenter = SurfaceHit.Point.map((Value, Axis) => Value + Normal[Axis] * HalfExtent);
      if (State.InitialNormal && Dot(Normal, State.InitialNormal) > 0.99) {
        RawCenter = RawCenter.map((Value, Axis) => Value + State.InitialTangentOffset[Axis]);
      } else {
        State.InitialNormal = null;
      }
    } else {
      const Ray = window.Render.GetPointerRay(State.PointerX, State.PointerY, true);
      if (!Ray) {
        return;
      }
      Normal = State.LastNormal;
      const PlanePoint = State.LastTargetCenter;
      const PlaneHit = IntersectPlane(Ray.Origin, Ray.Direction, PlanePoint, Normal);
      if (!PlaneHit) {
        return;
      }
      RawCenter = PlaneHit;
    }

    const GridSize = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    const YStep = window.FormFactorSize
      ? window.FormFactorSize.GetCombinedIncrement(State.Items, 1)
      : GridSize;
    const SurfaceItem = SurfaceHit ? SurfaceHit.Item : null;
    const DraggedSet = new Set(State.Items);
    const OtherParts = window.Explorer.GetItems().filter(
      (Item) => !DraggedSet.has(Item) && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat')
    );
    const HalfExtents = State.OriginalBounds.Size.map((Value) => Value / 2);
    const TargetCenter = RawCenter.map((Value) => RoundValue(Value));
    const CurrentBounds = {
      HalfExtents,
      Center: [...TargetCenter],
      Min: [0, 1, 2].map((Axis) => TargetCenter[Axis] - HalfExtents[Axis]),
      Max: [0, 1, 2].map((Axis) => TargetCenter[Axis] + HalfExtents[Axis])
    };

    for (let Axis = 0; Axis < 3; Axis += 1) {
      if (Math.abs(Normal[Axis]) < 0.001) {
        const Snapped = SnapTangentAxis(
          RawCenter[Axis],
          Axis,
          CurrentBounds,
          SurfaceItem,
          YStep,
          GridSize,
          OtherParts
        );
        TargetCenter[Axis] = Snapped;
        CurrentBounds.Center[Axis] = Snapped;
        CurrentBounds.Min[Axis] = Snapped - HalfExtents[Axis];
        CurrentBounds.Max[Axis] = Snapped + HalfExtents[Axis];
      }
    }
    if (!SurfaceHit && Normal[1] > 0.99) {
      const SupportTop = FindDropSupportTop(
        CurrentBounds,
        OtherParts,
        TargetCenter[1] - HalfExtents[1]
      );
      if (SupportTop !== null) {
        const NextY = RoundValue(SupportTop + HalfExtents[1]);
        TargetCenter[1] = NextY;
        CurrentBounds.Center[1] = NextY;
        CurrentBounds.Min[1] = NextY - HalfExtents[1];
        CurrentBounds.Max[1] = NextY + HalfExtents[1];
      }
    }
    State.LastTargetCenter = TargetCenter;

    const Updates = State.Items.map((Item, Index) => {
      const Original = State.OriginalPositions[Index];
      return {
        Item,
        Position: [0, 1, 2].map((Axis) =>
          RoundValue(TargetCenter[Axis] + (Original[Axis] - State.OriginalBounds.Center[Axis]))
        )
      };
    });

    if (!Updates.some(({ Item, Position }) =>
      Position.some((Value, Axis) => Value !== Item.Position[Axis]))) {
      return;
    }

    window.Explorer.UpdateItemPositions(Updates, true);
    window.Sound?.Play('Snap');
  }

  function GetTiltAxis() {
    const Right = window.Render?.GetCameraRight?.() ?? [1, 0, 0];
    if (Math.abs(Right[0]) >= Math.abs(Right[2])) {
      return Right[0] >= 0 ? [1, 0, 0] : [-1, 0, 0];
    }
    return Right[2] >= 0 ? [0, 0, 1] : [0, 0, -1];
  }

  function RotateDragged(Key) {
    if (!Candidate?.Dragging || !window.PartGeometry) {
      return false;
    }

    const Axis = Key === 'R' ? [0, 1, 0] : GetTiltAxis();
    const Matrix = window.PartGeometry.AxisAngleMatrix(Axis, 90);
    const CurrentPositions = Candidate.Items.map((Item) => [...Item.Position]);
    const CurrentBounds = GetGroupBounds(Candidate.Items, CurrentPositions);
    const Pivot = CurrentBounds.Center;

    const Updates = Candidate.Items.map((Item) => {
      const Relative = [
        Item.Position[0] - Pivot[0],
        Item.Position[1] - Pivot[1],
        Item.Position[2] - Pivot[2]
      ];
      const RotatedRelative = window.PartGeometry.TransformVector(Matrix, Relative);
      return {
        Item,
        Position: [0, 1, 2].map((Coord) => RoundValue(Pivot[Coord] + RotatedRelative[Coord])),
        Size: [...Item.Size],
        Rotation: window.PartGeometry.RotateRotation(Item.Rotation, Axis, 90)
      };
    });

    window.Explorer.UpdateItemTransforms(Updates, true);
    Candidate.OriginalPositions = Candidate.Items.map((Item) => [...Item.Position]);
    Candidate.OriginalBounds = GetGroupBounds(Candidate.Items, Candidate.OriginalPositions);
    Candidate.LastTargetCenter = [...Candidate.OriginalBounds.Center];

    try {
      ApplyMovement(Candidate);
    } catch (Err) {
      console.error('Unable to align rotated scene items.', Err);
    }

    window.Sound?.Play('Snap');
    window.Input?.FlashDragHint?.(Key);
    return true;
  }

  function ScheduleMovement() {
    if (MovementFrame === undefined) {
      MovementFrame = window.requestAnimationFrame(() => {
        MovementFrame = undefined;
        if (!Candidate?.Dragging) {
          return;
        }
        try {
          ApplyMovement(Candidate);
        } catch (Err) {
          Candidate = undefined;
          window.Input?.SetDragHintsVisible?.(false);
          console.error('Unable to move selected scene items.', Err);
        }
      });
    }
  }

  function HandlePointerMove(Event) {
    if (Event.pointerId !== Candidate?.PointerId) {
      return;
    }

    Candidate.PointerX = Event.clientX;
    Candidate.PointerY = Event.clientY;
    if (Candidate.Dragging) {
      window.Input?.PositionDragHints?.(Event.clientX, Event.clientY);
    }
    if (!Candidate.Dragging) {
      if (Math.hypot(Event.clientX - Candidate.X, Event.clientY - Candidate.Y) <= DragThreshold) {
        return;
      }
      BeginDrag(Candidate);
      try {
        ApplyMovement(Candidate);
      } catch (Err) {
        Candidate = undefined;
        window.Input?.SetDragHintsVisible?.(false);
        console.error('Unable to move selected scene items.', Err);
        return;
      }
    }

    ScheduleMovement();
  }

  function RotationsDiffer(Initial, Current) {
    const First = Initial || [0, 0, 0];
    const Second = Current || [0, 0, 0];
    return First.some((Value, Axis) => Value !== Second[Axis]);
  }

  function EndPointer(Event) {
    if (Event.pointerId !== Candidate?.PointerId) {
      return;
    }
    if (Event.type === 'lostpointercapture' && (Event.buttons & 1) !== 0) {
      return;
    }

    const State = Candidate;
    Candidate = undefined;
    if (MovementFrame !== undefined) {
      window.cancelAnimationFrame(MovementFrame);
      MovementFrame = undefined;
    }
    if (!State.Dragging) {
      return;
    }

    if (Event.type === 'pointerup' && Number.isFinite(Event.clientX) && Number.isFinite(Event.clientY)) {
      State.PointerX = Event.clientX;
      State.PointerY = Event.clientY;
      try {
        ApplyMovement(State);
      } catch (Err) {
        window.Input?.SetDragHintsVisible?.(false);
        console.error('Unable to move selected scene items.', Err);
        return;
      }
    }

    window.Input?.SetDragHintsVisible?.(false);

    const Updates = State.Items.map((Item) => ({
      Item,
      Position: [...Item.Position],
      Size: [...Item.Size],
      Rotation: Array.isArray(Item.Rotation) ? [...Item.Rotation] : null
    }));
    const Changed = Updates.some(({ Item, Position, Rotation }, Index) =>
      Position.some((Value, Axis) => Value !== State.OriginalTransforms[Index].Position[Axis]) ||
      RotationsDiffer(State.OriginalTransforms[Index].Rotation, Rotation)
    );
    if (!Changed) {
      return;
    }

    window.Explorer.CommitItemTransforms(
      Updates,
      State.OriginalTransforms,
      State.BeforeScene
    ).catch((Err) => {
      console.error('Unable to save moved scene items.', Err);
    });
  }

  function Attach(Viewport) {
    if (Canvas) {
      throw new Error('Part dragging has already been attached');
    }

    Canvas = Viewport;
    Canvas.addEventListener('pointerdown', HandlePointerDown);
    Canvas.addEventListener('lostpointercapture', EndPointer);
    window.addEventListener('pointermove', HandlePointerMove);
    window.addEventListener('pointerup', EndPointer);
    window.addEventListener('pointercancel', EndPointer);
    document.addEventListener('PlaceClosed', () => {
      Candidate = undefined;
      if (MovementFrame !== undefined) {
        window.cancelAnimationFrame(MovementFrame);
        MovementFrame = undefined;
      }
      window.Input?.SetDragHintsVisible?.(false);
    });
  }

  window.Drag = {
    Attach,
    RotateDragged,
    IsDragging: () => Boolean(Candidate?.Dragging)
  };
})();