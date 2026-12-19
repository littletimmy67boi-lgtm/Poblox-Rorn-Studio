(() => {
  const DragThreshold = 2;
  const HandleSpecs = [
    { Id: '+X', Axis: 0, Sign: 1, Dir: [1, 0, 0] },
    { Id: '-X', Axis: 0, Sign: -1, Dir: [-1, 0, 0] },
    { Id: '+Y', Axis: 1, Sign: 1, Dir: [0, 1, 0] },
    { Id: '-Y', Axis: 1, Sign: -1, Dir: [0, -1, 0] },
    { Id: '+Z', Axis: 2, Sign: 1, Dir: [0, 0, 1] },
    { Id: '-Z', Axis: 2, Sign: -1, Dir: [0, 0, -1] }
  ];
  const AxisDirs = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];
  const HandleColor = {
    Base: [0.22, 0.55, 0.98],
    Active: [0.46, 0.76, 1.0],
    Disabled: [0.55, 0.60, 0.68]
  };

  let Canvas;
  let Renderer;
  let HoveredHandleId = null;
  let ActiveDrag = null;

  function Dot(A, B) {
    return A[0] * B[0] + A[1] * B[1] + A[2] * B[2];
  }

  function Sub(A, B) {
    return [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
  }

  function AddScaled(Origin, Dir, Distance) {
    return [
      Origin[0] + Dir[0] * Distance,
      Origin[1] + Dir[1] * Distance,
      Origin[2] + Dir[2] * Distance
    ];
  }

  function RoundValue(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function GetActiveMode() {
    if (window.SurfaceTool?.IsActive?.()) {
      return null;
    }
    const Tool = window.Toolbar?.GetActiveTool?.();
    return Tool === 'Move' || Tool === 'Resize' ? Tool : null;
  }

  function GetSelectedParts() {
    if (!window.Select || !window.Explorer) {
      return [];
    }
    const SceneItems = new Set(window.Explorer.GetItems());
    const Selected = window.Select.GetSelected().filter((Item) => SceneItems.has(Item));
    const Parts = window.Explorer.GetDescendantBaseParts
      ? window.Explorer.GetDescendantBaseParts(Selected)
      : Selected.filter((Item) => Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat');
    return Parts.filter((Item) =>
      SceneItems.has(Item) &&
      (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') &&
      Array.isArray(Item.Position) && Item.Position.length === 3 &&
      Array.isArray(Item.Size) && Item.Size.length === 3 &&
      Item.Size.every((Value) => Number.isFinite(Value) && Value > 0)
    );
  }

  function GetPartHalfExtents(Part) {
    return window.PartGeometry?.GetWorldHalfExtents
      ? window.PartGeometry.GetWorldHalfExtents(Part)
      : [Part.Size[0] / 2, Part.Size[1] / 2, Part.Size[2] / 2];
  }

  function GetSelectionBounds(Parts) {
    const Min = [Infinity, Infinity, Infinity];
    const Max = [-Infinity, -Infinity, -Infinity];
    for (const Part of Parts) {
      const Half = GetPartHalfExtents(Part);
      for (let Axis = 0; Axis < 3; Axis += 1) {
        Min[Axis] = Math.min(Min[Axis], Part.Position[Axis] - Half[Axis]);
        Max[Axis] = Math.max(Max[Axis], Part.Position[Axis] + Half[Axis]);
      }
    }
    const Center = [0, 1, 2].map((Axis) => (Min[Axis] + Max[Axis]) / 2);
    const HalfExtents = [0, 1, 2].map((Axis) => (Max[Axis] - Min[Axis]) / 2);
    return { Min, Max, Center, HalfExtents };
  }

  function GetLocalAxis(Item, WorldAxis) {
    return window.PartGeometry?.GetLocalAxisForWorldAxis
      ? window.PartGeometry.GetLocalAxisForWorldAxis(Item, WorldAxis)
      : WorldAxis;
  }

  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  function RotationsEqual(First, Second) {
    const A = Array.isArray(First) ? First : [0, 0, 0];
    const B = Array.isArray(Second) ? Second : [0, 0, 0];
    return Math.abs((A[0] || 0) - (B[0] || 0)) < 1e-4 &&
      Math.abs((A[1] || 0) - (B[1] || 0)) < 1e-4 &&
      Math.abs((A[2] || 0) - (B[2] || 0)) < 1e-4;
  }

  function GetGizmoFrame(Mode, Parts) {
    if (Mode !== 'Resize' || Parts.length === 0) {
      const Bounds = GetSelectionBounds(Parts);
      return {
        SameRotation: false,
        Matrix: IdentityMatrix,
        Axes: AxisDirs,
        ...Bounds
      };
    }

    const RefRotation = Parts[0].Rotation;
    const SameRotation = Parts.every((Part) => RotationsEqual(Part.Rotation, RefRotation));
    if (!SameRotation) {
      const Bounds = GetSelectionBounds(Parts);
      return {
        SameRotation: false,
        Matrix: IdentityMatrix,
        Axes: AxisDirs,
        ...Bounds
      };
    }

    const Matrix = window.PartGeometry?.GetRotationMatrix
      ? window.PartGeometry.GetRotationMatrix(RefRotation)
      : IdentityMatrix;
    const Transform = window.PartGeometry?.TransformVector || ((_, Vec) => Vec);
    const Axes = AxisDirs.map((Dir) => Transform(Matrix, Dir));

    if (Parts.length === 1) {
      const Part = Parts[0];
      const HalfExtents = [Part.Size[0] / 2, Part.Size[1] / 2, Part.Size[2] / 2];
      const Center = [...Part.Position];
      const Min = [0, 1, 2].map((Axis) => Dot(Center, Axes[Axis]) - HalfExtents[Axis]);
      const Max = [0, 1, 2].map((Axis) => Dot(Center, Axes[Axis]) + HalfExtents[Axis]);
      return {
        SameRotation: true,
        Matrix,
        Axes,
        Min,
        Max,
        Center,
        HalfExtents
      };
    }

    const Min = [Infinity, Infinity, Infinity];
    const Max = [-Infinity, -Infinity, -Infinity];
    for (const Part of Parts) {
      for (let Axis = 0; Axis < 3; Axis += 1) {
        const Proj = Dot(Part.Position, Axes[Axis]);
        const Half = Part.Size[Axis] / 2;
        Min[Axis] = Math.min(Min[Axis], Proj - Half);
        Max[Axis] = Math.max(Max[Axis], Proj + Half);
      }
    }
    const FrameCenter = [0, 1, 2].map((Axis) => (Min[Axis] + Max[Axis]) / 2);
    const HalfExtents = [0, 1, 2].map((Axis) => (Max[Axis] - Min[Axis]) / 2);
    const Center = [0, 1, 2].map((Coord) =>
      Axes[0][Coord] * FrameCenter[0] +
      Axes[1][Coord] * FrameCenter[1] +
      Axes[2][Coord] * FrameCenter[2]
    );
    return {
      SameRotation: true,
      Matrix,
      Axes,
      Min,
      Max,
      Center,
      HalfExtents
    };
  }

  function GetResizeOptions() {
    if (window.Toolbar?.GetResizeOptions) {
      return window.Toolbar.GetResizeOptions();
    }
    const Mode = window.Toolbar?.GetResizeMode?.() || 'Single';
    return {
      Mode,
      Both: Mode === 'Both' || Mode === 'BothStretch',
      Stretch: Mode === 'Stretch' || Mode === 'BothStretch'
    };
  }

  function IsAxisEnabled(Mode, Parts, Axis, SameRotation = false) {
    if (Mode !== 'Resize' || GetResizeOptions().Stretch) {
      return true;
    }
    return Parts.some((Part) =>
      window.FormFactorSize?.CanResizeAxis(
        Part,
        SameRotation ? Axis : GetLocalAxis(Part, Axis)
      ) !== false
    );
  }

  function BuildHandles(Mode, Parts, CameraEye) {
    if (!Mode || Parts.length === 0) {
      return [];
    }
    const Frame = GetGizmoFrame(Mode, Parts);
    const { Center, HalfExtents } = Frame;
    const MaxExtent = Math.max(HalfExtents[0], HalfExtents[1], HalfExtents[2]) * 2;
    const CameraDistance = Math.hypot(...Sub(CameraEye, Center));
    const Scale = Math.max(0.75, Math.min(4.5, Math.max(CameraDistance * 0.085, MaxExtent * 0.1)));

    return HandleSpecs.map((Spec) => {
      const Dir = Frame.Axes[Spec.Axis].map((Value) => Value * Spec.Sign);
      const Enabled = IsAxisEnabled(Mode, Parts, Spec.Axis, Frame.SameRotation);
      const Highlighted = ActiveDrag
        ? ActiveDrag.HandleId === Spec.Id
        : HoveredHandleId === Spec.Id;
      const StartOffset = HalfExtents[Spec.Axis] + 0.08 * Scale;
      const Start = AddScaled(Center, Dir, StartOffset);
      const EndOffset = Mode === 'Move' ? Scale : 0.35 * Scale;
      const End = AddScaled(Start, Dir, EndOffset);
      const Color = !Enabled
        ? HandleColor.Disabled
        : Highlighted
          ? HandleColor.Active
          : HandleColor.Base;

      return {
        ...Spec,
        Dir,
        Rotation: Frame.SameRotation ? Frame.Matrix : null,
        Enabled,
        Scale,
        Start,
        End,
        Color
      };
    });
  }

  function RaySegmentDistance(RayOrigin, RayDir, SegStart, SegEnd) {
    const U = RayDir;
    const V = Sub(SegEnd, SegStart);
    const W = Sub(RayOrigin, SegStart);
    const A = Dot(U, U);
    const B = Dot(U, V);
    const C = Dot(V, V);
    const D = Dot(U, W);
    const E = Dot(V, W);
    const Denom = A * C - B * B;

    let Sc;
    let Tc;
    if (Denom < 1e-6) {
      Sc = 0;
      Tc = B > C ? D / B : E / C;
    } else {
      Sc = (B * E - C * D) / Denom;
      Tc = (A * E - B * D) / Denom;
    }
    Sc = Math.max(0, Sc);
    Tc = Math.max(0, Math.min(1, Tc));

    const ClosestRay = AddScaled(RayOrigin, U, Sc);
    const ClosestSeg = AddScaled(SegStart, V, Tc);
    return {
      Distance: Math.hypot(...Sub(ClosestRay, ClosestSeg)),
      RayT: Sc
    };
  }

  function RaySphereHit(RayOrigin, RayDir, SphereCenter, Radius) {
    const Offset = Sub(RayOrigin, SphereCenter);
    const B = Dot(Offset, RayDir);
    const C = Dot(Offset, Offset) - Radius * Radius;
    const Discriminant = B * B - C;
    if (Discriminant < 0) {
      return null;
    }
    const T = -B - Math.sqrt(Discriminant);
    if (T > 0) {
      return T;
    }
    const TFar = -B + Math.sqrt(Discriminant);
    return TFar > 0 ? TFar : null;
  }

  function PickHandle(ClientX, ClientY) {
    const Mode = GetActiveMode();
    if (!Mode || !window.Render) {
      return null;
    }
    const Parts = GetSelectedParts();
    if (Parts.length === 0) {
      return null;
    }
    const Ray = window.Render.GetPointerRay(ClientX, ClientY);
    if (!Ray) {
      return null;
    }

    const Handles = BuildHandles(Mode, Parts, window.Render.GetCameraEye());
    let BestHandle = null;
    let BestT = Infinity;

    for (const Handle of Handles) {
      if (Mode === 'Move') {
        const Hit = RaySegmentDistance(Ray.Origin, Ray.Direction, Handle.Start, Handle.End);
        if (Hit.RayT > 0 && Hit.Distance <= 0.24 * Handle.Scale && Hit.RayT < BestT) {
          BestHandle = Handle;
          BestT = Hit.RayT;
        }
      } else {
        const SphereT = RaySphereHit(Ray.Origin, Ray.Direction, Handle.End, 0.26 * Handle.Scale);
        if (SphereT !== null && SphereT < BestT) {
          BestHandle = Handle;
          BestT = SphereT;
        }
      }
    }

    return BestHandle ? { Handle: BestHandle, Mode, Parts } : null;
  }

  function ComputeAxisParam(ClientX, ClientY, Origin, AxisDir, AllowOutside = false) {
    const Ray = window.Render.GetPointerRay(ClientX, ClientY, AllowOutside);
    if (!Ray) {
      return null;
    }
    const W0 = Sub(Origin, Ray.Origin);
    const B = Dot(AxisDir, Ray.Direction);
    const Denom = 1 - B * B;
    if (Denom > 0.025) {
      const D = Dot(AxisDir, W0);
      const E = Dot(Ray.Direction, W0);
      return (B * E - D) / Denom;
    }

    const P0 = window.Render.ProjectToViewport(Origin);
    const P1 = window.Render.ProjectToViewport(AddScaled(Origin, AxisDir, 1));
    if (!P0 || !P1) {
      return null;
    }
    const ScreenDir = [P1.X - P0.X, P1.Y - P0.Y];
    const ScreenLengthSq = ScreenDir[0] * ScreenDir[0] + ScreenDir[1] * ScreenDir[1];
    if (ScreenLengthSq < 1e-4) {
      return null;
    }
    return ((ClientX - P0.X) * ScreenDir[0] + (ClientY - P0.Y) * ScreenDir[1]) / ScreenLengthSq;
  }

  function ComputeMoveUpdates(Drag, RawDelta) {
    const Round = window.FormFactorSize ? window.FormFactorSize.RoundValue : RoundValue;
    const GridSize = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    const Step = Drag.Axis === 1 ? 0.4 : GridSize;
    const Threshold = Drag.Axis === 1 ? 0.24 : 0.42;
    const OtherParts = window.Explorer.GetItems().filter(
      (Item) => !Drag.ItemSet.has(Item) && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat')
    );
    const SnapTarget = window.SnapToGrid?.FindSurfaceSnap?.(
      Drag.Bounds.Center[Drag.Axis] + RawDelta,
      Drag.Axis,
      Drag.Bounds,
      OtherParts,
      Threshold
    );

    let Updates;
    if (SnapTarget !== null && SnapTarget !== undefined) {
      const Delta = Round(SnapTarget - Drag.Bounds.Center[Drag.Axis]);
      Updates = Drag.OriginalTransforms.map(({ Item, Position }) => {
        const Next = [...Position];
        Next[Drag.Axis] = Round(Position[Drag.Axis] + Delta);
        return { Item, Position: Next };
      });
    } else {
      const Anchor = Drag.Bounds.Min[Drag.Axis];
      const SnappedAnchor = Round(window.SnapToGrid.Snap(Anchor + RawDelta, Step));
      const Delta = Round(SnappedAnchor - Anchor);
      Updates = Drag.OriginalTransforms.map(({ Item, Position }) => {
        const Next = [...Position];
        Next[Drag.Axis] = Round(Position[Drag.Axis] + Delta);
        return { Item, Position: Next };
      });
    }

    const Key = Updates
      .map(({ Position }) => Position[Drag.Axis])
      .join('|');
    return { Key, Updates };
  }

  function ComputeResizeUpdates(Drag, RawGrowth) {
    const Axis = Drag.Axis;
    const Sign = Drag.Sign;
    const IsStretch = Boolean(Drag.ResizeStretch);
    const IsBoth = Boolean(Drag.ResizeBoth);
    const SameRotation = Boolean(Drag.Frame?.SameRotation);
    const ResolveLocalAxis = (Item) => (SameRotation ? Axis : GetLocalAxis(Item, Axis));
    const Resizable = IsStretch
      ? Drag.OriginalTransforms
      : Drag.OriginalTransforms.filter(({ Item }) =>
        window.FormFactorSize.CanResizeAxis(Item, ResolveLocalAxis(Item))
      );
    if (Resizable.length === 0) {
      return null;
    }

    const Round = window.FormFactorSize ? window.FormFactorSize.RoundValue : RoundValue;
    const GridSize = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    const ShiftPosition = (Position, Delta) => (
      SameRotation
        ? AddScaled(Position, Drag.AxisDir, Delta).map(Round)
        : Position.map((Value, Coord) => (Coord === Axis ? Round(Value + Delta) : Value))
    );

    let Updates;
    if (Drag.OriginalTransforms.length === 1) {
      const { Item, Position, Size } = Drag.OriginalTransforms[0];
      const LocalAxis = ResolveLocalAxis(Item);
      const Shape = Item.Shape || 'Block';
      let NextPos = [...Position];
      const NextSize = [...Size];
      if (IsStretch) {
        if (IsBoth) {
          const RawTarget = Size[LocalAxis] + RawGrowth * 2;
          if (RawTarget < GridSize) {
            NextSize[LocalAxis] = Round(Math.max(0.2, window.SnapToGrid.Snap(RawTarget, 0.2)));
          } else {
            const SideStep = window.SnapToGrid.Snap(RawGrowth, GridSize);
            NextSize[LocalAxis] = Round(Math.max(GridSize, Size[LocalAxis] + SideStep * 2));
          }
        } else {
          const RawTarget = Size[LocalAxis] + RawGrowth;
          const StretchStep = RawTarget < GridSize ? 0.2 : GridSize;
          const NewSize = Round(Math.max(0.2, window.SnapToGrid.Snap(RawTarget, StretchStep)));
          const Growth = NewSize - Size[LocalAxis];
          NextSize[LocalAxis] = NewSize;
          NextPos = ShiftPosition(Position, Sign * Growth / 2);
        }
      } else if (Shape === 'Ball') {
        const MinGrowth = Math.max(
          window.FormFactorSize.GetMinSize(Item, 0) - Size[0],
          window.FormFactorSize.GetMinSize(Item, 1) - Size[1],
          window.FormFactorSize.GetMinSize(Item, 2) - Size[2]
        );
        const Step = window.FormFactorSize.GetAxisIncrement(Item, LocalAxis);
        const SideDelta = IsBoth ? Math.round(RawGrowth / Step) * Step : RawGrowth;
        const TargetAxisSize = window.FormFactorSize.SnapAxisSize(
          Item,
          LocalAxis,
          Size[LocalAxis] + SideDelta * 2
        );
        const AppliedGrowth = Round(Math.max(MinGrowth, TargetAxisSize - Size[LocalAxis]));
        NextSize[0] = Round(Size[0] + AppliedGrowth);
        NextSize[1] = Round(Size[1] + AppliedGrowth);
        NextSize[2] = Round(Size[2] + AppliedGrowth);
      } else if (Shape === 'Cylinder' && (LocalAxis === 0 || LocalAxis === 2)) {
        const MinGrowth = Math.max(
          window.FormFactorSize.GetMinSize(Item, 0) - Size[0],
          window.FormFactorSize.GetMinSize(Item, 2) - Size[2]
        );
        const Step = window.FormFactorSize.GetAxisIncrement(Item, LocalAxis);
        const SideDelta = IsBoth ? Math.round(RawGrowth / Step) * Step : RawGrowth;
        const TargetAxisSize = window.FormFactorSize.SnapAxisSize(
          Item,
          LocalAxis,
          Size[LocalAxis] + SideDelta * 2
        );
        const AppliedGrowth = Round(Math.max(MinGrowth, TargetAxisSize - Size[LocalAxis]));
        NextSize[0] = Round(Size[0] + AppliedGrowth);
        NextSize[2] = Round(Size[2] + AppliedGrowth);
      } else if (IsBoth) {
        const Step = window.FormFactorSize.GetAxisIncrement(Item, LocalAxis);
        const SideGrowth = Math.round(RawGrowth / Step) * Step;
        NextSize[LocalAxis] = window.FormFactorSize.SnapAxisSize(
          Item,
          LocalAxis,
          Size[LocalAxis] + SideGrowth * 2
        );
      } else {
        const NewSize = window.FormFactorSize.SnapAxisSize(
          Item,
          LocalAxis,
          Size[LocalAxis] + RawGrowth
        );
        const Growth = NewSize - Size[LocalAxis];
        NextSize[LocalAxis] = NewSize;
        NextPos = ShiftPosition(Position, Sign * Growth / 2);
      }
      Updates = [{ Item, Position: NextPos, Size: NextSize }];
    } else {
      const FrameBounds = Drag.Frame || Drag.Bounds;
      const BoundsMin = FrameBounds.Min[Axis];
      const BoundsMax = FrameBounds.Max[Axis];
      const BoundsLength = BoundsMax - BoundsMin;
      const AnchorEdge = IsBoth
        ? (BoundsMin + BoundsMax) / 2
        : (Sign > 0 ? BoundsMin : BoundsMax);

      if (IsStretch) {
        const Growth = IsBoth
          ? Round(window.SnapToGrid.Snap(RawGrowth, GridSize) * 2)
          : Round(window.SnapToGrid.Snap(RawGrowth, GridSize));
        const TargetLength = Round(
          Math.max(0.2 * Drag.OriginalTransforms.length, BoundsLength + Growth)
        );
        const ScaleFactor = BoundsLength > 0 ? TargetLength / BoundsLength : 1;
        Updates = Drag.OriginalTransforms.map(({ Item, Position, Size }) => {
          const LocalAxis = ResolveLocalAxis(Item);
          const NextSize = [...Size];
          NextSize[LocalAxis] = Round(Math.max(0.2, Size[LocalAxis] * ScaleFactor));
          const ProjPos = SameRotation ? Dot(Position, Drag.AxisDir) : Position[Axis];
          const Shift = AnchorEdge + (ProjPos - AnchorEdge) * ScaleFactor - ProjPos;
          return { Item, Position: ShiftPosition(Position, Shift), Size: NextSize };
        });
      } else {
        const FirstStep = window.FormFactorSize.GetAxisIncrement(
          Resizable[0].Item,
          ResolveLocalAxis(Resizable[0].Item)
        );
        const Uniform = Resizable.every(({ Item }) =>
          window.FormFactorSize.GetAxisIncrement(Item, ResolveLocalAxis(Item)) === FirstStep
        );
        const Step = Uniform ? FirstStep : GridSize;
        const MinLength = Math.max(
          ...Resizable.map((Entry) =>
            window.FormFactorSize.GetMinSize(Entry.Item, ResolveLocalAxis(Entry.Item))
          )
        );
        const SideDelta = Math.round(RawGrowth / Step) * Step;
        const SnappedLength = IsBoth
          ? Round(Math.max(MinLength, BoundsLength + SideDelta * 2))
          : Round(Math.max(MinLength, Math.round((BoundsLength + RawGrowth) / Step) * Step));
        const ScaleFactor = BoundsLength > 0 ? SnappedLength / BoundsLength : 1;

        Updates = Drag.OriginalTransforms.map(({ Item, Position, Size }) => {
          const LocalAxis = ResolveLocalAxis(Item);
          if (!window.FormFactorSize.CanResizeAxis(Item, LocalAxis)) {
            return { Item, Position: [...Position], Size: [...Size] };
          }
          const Shape = Item.Shape || 'Block';
          const NextSize = [...Size];
          if (Shape === 'Ball') {
            for (let Comp = 0; Comp < 3; Comp += 1) {
              NextSize[Comp] = window.FormFactorSize.SnapAxisSize(Item, Comp, Size[Comp] * ScaleFactor);
            }
          } else if (Shape === 'Cylinder' && (LocalAxis === 0 || LocalAxis === 2)) {
            NextSize[0] = window.FormFactorSize.SnapAxisSize(Item, 0, Size[0] * ScaleFactor);
            NextSize[2] = window.FormFactorSize.SnapAxisSize(Item, 2, Size[2] * ScaleFactor);
          } else {
            NextSize[LocalAxis] = window.FormFactorSize.SnapAxisSize(
              Item,
              LocalAxis,
              Size[LocalAxis] * ScaleFactor
            );
          }
          const ProjPos = SameRotation ? Dot(Position, Drag.AxisDir) : Position[Axis];
          const Shift = AnchorEdge + (ProjPos - AnchorEdge) * ScaleFactor - ProjPos;
          return { Item, Position: ShiftPosition(Position, Shift), Size: NextSize };
        });
      }
    }

    const Key = Updates
      .map(({ Position, Size }) => `${Size.join(',')}:${Position.join(',')}`)
      .join('|');
    return { Key, Updates };
  }

  function ApplyDrag(Drag, ClientX, ClientY) {
    const CurrentS = ComputeAxisParam(ClientX, ClientY, Drag.AnchorOrigin, Drag.AxisDir, true);
    if (CurrentS === null) {
      return;
    }
    const RawDelta = CurrentS - Drag.StartS;

    if (Drag.Mode === 'Move') {
      const Result = ComputeMoveUpdates(Drag, RawDelta);
      if (Result.Key === Drag.LastSnapKey) {
        return;
      }
      const Changed = Result.Updates.some(({ Item, Position }) =>
        Position.some((Value, Axis) => Value !== Item.Position[Axis])
      );
      Drag.LastSnapKey = Result.Key;
      if (!Changed) {
        return;
      }
      window.Explorer.UpdateItemPositions(Result.Updates, true);
      window.Sound?.Play('Snap');
    } else {
      const Result = ComputeResizeUpdates(Drag, Drag.Sign * RawDelta);
      if (!Result || Result.Key === Drag.LastSnapKey) {
        return;
      }
      const Changed = Result.Updates.some(({ Item, Position, Size }) =>
        Position.some((Value, Axis) => Value !== Item.Position[Axis]) ||
        Size.some((Value, Axis) => Value !== Item.Size[Axis])
      );
      Drag.LastSnapKey = Result.Key;
      if (!Changed) {
        return;
      }
      window.Explorer.UpdateItemTransforms(Result.Updates, true);
      window.Sound?.Play('Snap');
    }
  }

  function GetTiltAxis() {
    const Right = window.Render?.GetCameraRight?.() ?? [1, 0, 0];
    if (Math.abs(Right[0]) >= Math.abs(Right[2])) {
      return Right[0] >= 0 ? [1, 0, 0] : [-1, 0, 0];
    }
    return Right[2] >= 0 ? [0, 0, 1] : [0, 0, -1];
  }

  function RotateDragged(Key) {
    if (!ActiveDrag || ActiveDrag.Mode !== 'Move' || !window.PartGeometry) {
      return false;
    }

    const Parts = ActiveDrag.OriginalTransforms.map(({ Item }) => Item);
    const Axis = Key === 'R' ? [0, 1, 0] : GetTiltAxis();
    const Matrix = window.PartGeometry.AxisAngleMatrix(Axis, 90);
    const Pivot = GetSelectionBounds(Parts).Center;

    const Updates = Parts.map((Item) => {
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

    const GridSize = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    for (const Coord of [0, 2]) {
      let MinCoord = Infinity;
      for (const Entry of Updates) {
        const Half = GetPartHalfExtents(Entry);
        MinCoord = Math.min(MinCoord, Entry.Position[Coord] - Half[Coord]);
      }
      const SnappedMin = window.SnapToGrid
        ? window.SnapToGrid.Snap(MinCoord, GridSize)
        : Math.round(MinCoord);
      const Shift = RoundValue(SnappedMin - MinCoord);
      if (Shift !== 0) {
        for (const Entry of Updates) {
          Entry.Position[Coord] = RoundValue(Entry.Position[Coord] + Shift);
        }
      }
    }

    window.Explorer.UpdateItemTransforms(Updates, true);
    ActiveDrag.OriginalTransforms = Parts.map((Item) => ({
      Item,
      Position: [...Item.Position],
      Size: [...Item.Size],
      Rotation: Array.isArray(Item.Rotation) ? [...Item.Rotation] : null
    }));
    ActiveDrag.Bounds = GetSelectionBounds(Parts);
    const NextStartS = ComputeAxisParam(
      ActiveDrag.LastX,
      ActiveDrag.LastY,
      ActiveDrag.AnchorOrigin,
      ActiveDrag.AxisDir,
      true
    );
    if (NextStartS !== null) {
      ActiveDrag.StartS = NextStartS;
    }
    ActiveDrag.LastSnapKey = null;
    window.Sound?.Play('Snap');
    window.Input?.FlashDragHint?.(Key);
    window.Render.RequestRender();
    return true;
  }

  function HandlePointerDown(Event) {
    if (Event.button !== 0 || ActiveDrag || window.Select?.IsPickingTarget?.() ||
      window.SurfaceTool?.IsActive?.()) {
      return;
    }
    const Picked = PickHandle(Event.clientX, Event.clientY);
    if (!Picked) {
      return;
    }

    Event.preventDefault();
    Event.stopImmediatePropagation();

    const { Handle, Mode, Parts } = Picked;
    if (Parts.length === 0) {
      return;
    }
    const Frame = GetGizmoFrame(Mode, Parts);
    const AxisDir = Frame.Axes[Handle.Axis];
    const StartS = ComputeAxisParam(Event.clientX, Event.clientY, Handle.Start, AxisDir);
    if (StartS === null) {
      return;
    }

    const InitialTransforms = Parts.map((Item) => ({
      Item,
      Position: [...Item.Position],
      Size: [...Item.Size],
      Rotation: Array.isArray(Item.Rotation) ? [...Item.Rotation] : null
    }));
    const OriginalTransforms = InitialTransforms.map((Entry) => ({
      Item: Entry.Item,
      Position: [...Entry.Position],
      Size: [...Entry.Size],
      Rotation: Entry.Rotation ? [...Entry.Rotation] : null
    }));
    const InitialKey = Mode === 'Move'
      ? OriginalTransforms.map(({ Position }) => Position[Handle.Axis]).join('|')
      : OriginalTransforms
        .map(({ Position, Size }) => `${Size.join(',')}:${Position.join(',')}`)
        .join('|');

    const ResizeOptions = GetResizeOptions();
    ActiveDrag = {
      PointerId: Event.pointerId,
      Mode,
      ResizeMode: ResizeOptions.Mode,
      ResizeBoth: ResizeOptions.Both,
      ResizeStretch: ResizeOptions.Stretch,
      HandleId: Handle.Id,
      Axis: Handle.Axis,
      Sign: Handle.Sign,
      AxisDir,
      Frame,
      AnchorOrigin: [...Handle.Start],
      StartX: Event.clientX,
      StartY: Event.clientY,
      LastX: Event.clientX,
      LastY: Event.clientY,
      StartS,
      Moved: false,
      ItemSet: new Set(Parts),
      InitialTransforms,
      OriginalTransforms,
      Bounds: GetSelectionBounds(Parts),
      BeforeScene: window.Explorer.SnapshotScene(),
      LastSnapKey: InitialKey
    };

    HoveredHandleId = Handle.Id;
    if (Mode === 'Move') {
      window.Input?.SetDragHintsVisible?.(true);
    }
    try {
      Canvas.setPointerCapture(Event.pointerId);
    } catch {
    }
    window.Render.RequestRender();
  }

  function HandleCanvasPointerMove(Event) {
    if (ActiveDrag) {
      return;
    }

    const Picked = PickHandle(Event.clientX, Event.clientY);
    const NextHover = Picked ? Picked.Handle.Id : null;
    if (NextHover !== HoveredHandleId) {
      HoveredHandleId = NextHover;
      window.Render?.RequestRender();
    }
  }

  function HandleWindowPointerMove(Event) {
    if (!ActiveDrag || Event.pointerId !== ActiveDrag.PointerId) {
      return;
    }
    ActiveDrag.LastX = Event.clientX;
    ActiveDrag.LastY = Event.clientY;
    if (!ActiveDrag.Moved &&
      Math.hypot(Event.clientX - ActiveDrag.StartX, Event.clientY - ActiveDrag.StartY) <= DragThreshold) {
      return;
    }
    ActiveDrag.Moved = true;
    ApplyDrag(ActiveDrag, Event.clientX, Event.clientY);
  }

  function RotationsDiffer(Initial, Current) {
    const First = Initial || [0, 0, 0];
    const Second = Current || [0, 0, 0];
    return First.some((Value, Axis) => Value !== Second[Axis]);
  }

  function CommitDrag(Drag) {
    if (Drag.Mode === 'Move') {
      window.Input?.SetDragHintsVisible?.(false);
    }
    const Changed = Drag.InitialTransforms.some(({ Item, Position, Size, Rotation }) =>
      Position.some((Value, Axis) => Value !== Item.Position[Axis]) ||
      Size.some((Value, Axis) => Value !== Item.Size[Axis]) ||
      RotationsDiffer(Rotation, Item.Rotation)
    );
    window.Render.RequestRender();
    if (!Changed) {
      return;
    }

    const Updates = Drag.InitialTransforms.map(({ Item }) => ({
      Item,
      Position: [...Item.Position],
      Size: [...Item.Size],
      Rotation: Array.isArray(Item.Rotation) ? [...Item.Rotation] : null
    }));
    window.Explorer.CommitItemTransforms(Updates, Drag.InitialTransforms, Drag.BeforeScene)
      .catch((Err) => console.error('Unable to save transformed scene items.', Err));
  }

  function EndPointer(Event) {
    if (!ActiveDrag || Event.pointerId !== ActiveDrag.PointerId) {
      return;
    }
    if (Event.type === 'lostpointercapture' && (Event.buttons & 1) !== 0) {
      return;
    }

    const Drag = ActiveDrag;
    ActiveDrag = null;
    HoveredHandleId = null;

    if (Event.type === 'pointerup' && Drag.Moved && Number.isFinite(Event.clientX) && Number.isFinite(Event.clientY)) {
      ApplyDrag(Drag, Event.clientX, Event.clientY);
    }

    CommitDrag(Drag);
  }

  function HandlePointerLeave() {
    if (!ActiveDrag && HoveredHandleId !== null) {
      HoveredHandleId = null;
      window.Render?.RequestRender();
    }
  }

  function Attach(Gl, Viewport) {
    if (Canvas) {
      throw new Error('HandleGiz has already been attached');
    }

    Canvas = Viewport;
    Renderer = window.HandleGizGeometry.CreateRenderer(Gl);
    Canvas.addEventListener('pointerdown', HandlePointerDown);
    Canvas.addEventListener('pointermove', HandleCanvasPointerMove);
    Canvas.addEventListener('lostpointercapture', EndPointer);
    Canvas.addEventListener('pointerleave', HandlePointerLeave);
    window.addEventListener('pointermove', HandleWindowPointerMove);
    window.addEventListener('pointerup', EndPointer);
    window.addEventListener('pointercancel', EndPointer);

    document.addEventListener('StudioToolChanged', () => {
      HoveredHandleId = null;
      window.Render?.RequestRender();
    });
    document.addEventListener('StudioResizeModeChanged', (Event) => {
      const Options = Event.detail || GetResizeOptions();
      if (ActiveDrag && ActiveDrag.Mode === 'Resize') {
        ActiveDrag.ResizeMode = Options.Mode;
        ActiveDrag.ResizeBoth = Boolean(Options.Both);
        ActiveDrag.ResizeStretch = Boolean(Options.Stretch);
        ActiveDrag.LastSnapKey = null;
        if (ActiveDrag.Moved) {
          ApplyDrag(ActiveDrag, ActiveDrag.LastX, ActiveDrag.LastY);
        }
      }
      window.Render?.RequestRender();
    });
    document.addEventListener('PlaceClosed', () => {
      ActiveDrag = null;
      HoveredHandleId = null;
      window.Input?.SetDragHintsVisible?.(false);
      window.Render?.RequestRender();
    });
  }

  function Draw(ViewProjection, CameraEye) {
    if (!Renderer) {
      return;
    }
    const Mode = GetActiveMode();
    if (!Mode) {
      return;
    }
    const Parts = GetSelectedParts();
    if (Parts.length === 0) {
      return;
    }
    const Handles = BuildHandles(Mode, Parts, CameraEye);
    Renderer.Draw(Mode, ViewProjection, Handles);
  }

  window.HandleGiz = {
    Attach,
    Draw,
    IsDragging: () => Boolean(ActiveDrag),
    IsMoveDragging: () => Boolean(ActiveDrag && ActiveDrag.Mode === 'Move'),
    RotateDragged,
    PickHandle
  };
})();
