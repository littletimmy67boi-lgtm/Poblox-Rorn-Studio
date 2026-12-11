(() => {
  const Acceleration = 50;
  const Substeps = 4;
  const MaxFrameDt = 1 / 30;
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  let Running = false;
  let FrameHandle = null;
  let LastTime = 0;
  let UpdatingScene = false;
  const BodiesByItem = new Map();

  function IsAnchored(Item) {
    if (!Item || Item.ClassName !== 'BasePart') {
      return true;
    }
    if (Item.Anchored === undefined) {
      return Item.Name === 'Baseplate';
    }
    return Boolean(Item.Anchored);
  }

  function ComputeInertiaLocal(Shape, Size, Mass) {
    const [Sx, Sy, Sz] = Size;
    if (Shape === 'Ball' && Math.abs(Sx - Sy) < 1e-4 && Math.abs(Sx - Sz) < 1e-4) {
      const R = Sx / 2;
      const I = 0.4 * Mass * R * R;
      return [I, I, I];
    }
    if (Shape === 'Cylinder') {
      const Rx = Sx / 2;
      const Rz = Sz / 2;
      return [
        Mass * (3 * Rz * Rz + Sy * Sy) / 12,
        0.5 * Mass * Rx * Rz,
        Mass * (3 * Rx * Rx + Sy * Sy) / 12
      ];
    }
    return [
      Mass * (Sy * Sy + Sz * Sz) / 12,
      Mass * (Sx * Sx + Sz * Sz) / 12,
      Mass * (Sx * Sx + Sy * Sy) / 12
    ];
  }

  function ComputeInvInertiaWorld(Matrix, InvLocal) {
    const [Ix, Iy, Iz] = InvLocal;
    if (Ix === 0 && Iy === 0 && Iz === 0) {
      return [0, 0, 0, 0, 0, 0, 0, 0, 0];
    }
    const Out = new Array(9);
    for (let Row = 0; Row < 3; Row += 1) {
      const R0 = Matrix[Row * 3];
      const R1 = Matrix[Row * 3 + 1];
      const R2 = Matrix[Row * 3 + 2];
      for (let Col = 0; Col < 3; Col += 1) {
        Out[Row * 3 + Col] =
          R0 * Matrix[Col * 3] * Ix +
          R1 * Matrix[Col * 3 + 1] * Iy +
          R2 * Matrix[Col * 3 + 2] * Iz;
      }
    }
    return Out;
  }

  function Orthonormalize(Matrix) {
    const X = [Matrix[0], Matrix[3], Matrix[6]];
    const Y = [Matrix[1], Matrix[4], Matrix[7]];
    const LenX = Math.hypot(X[0], X[1], X[2]) || 1;
    X[0] /= LenX;
    X[1] /= LenX;
    X[2] /= LenX;
    const DotXY = X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2];
    Y[0] -= X[0] * DotXY;
    Y[1] -= X[1] * DotXY;
    Y[2] -= X[2] * DotXY;
    const LenY = Math.hypot(Y[0], Y[1], Y[2]) || 1;
    Y[0] /= LenY;
    Y[1] /= LenY;
    Y[2] /= LenY;
    const Z = [
      X[1] * Y[2] - X[2] * Y[1],
      X[2] * Y[0] - X[0] * Y[2],
      X[0] * Y[1] - X[1] * Y[0]
    ];
    return [
      X[0], Y[0], Z[0],
      X[1], Y[1], Z[1],
      X[2], Y[2], Z[2]
    ];
  }

  function IntegrateRotation(Matrix, AngVel, Dt) {
    const Speed = Math.hypot(AngVel[0], AngVel[1], AngVel[2]);
    if (Speed < 1e-7) {
      return Matrix;
    }
    const Angle = Math.min(Speed * Dt, 0.5);
    const Ax = AngVel[0] / Speed;
    const Ay = AngVel[1] / Speed;
    const Az = AngVel[2] / Speed;
    const Cos = Math.cos(Angle);
    const Sin = Math.sin(Angle);
    const OneMinusCos = 1 - Cos;
    const Step = [
      OneMinusCos * Ax * Ax + Cos, OneMinusCos * Ax * Ay - Az * Sin, OneMinusCos * Ax * Az + Ay * Sin,
      OneMinusCos * Ax * Ay + Az * Sin, OneMinusCos * Ay * Ay + Cos, OneMinusCos * Ay * Az - Ax * Sin,
      OneMinusCos * Ax * Az - Ay * Sin, OneMinusCos * Ay * Az + Ax * Sin, OneMinusCos * Az * Az + Cos
    ];
    const Next = new Array(9);
    for (let Row = 0; Row < 3; Row += 1) {
      for (let Col = 0; Col < 3; Col += 1) {
        Next[Row * 3 + Col] =
          Step[Row * 3] * Matrix[Col] +
          Step[Row * 3 + 1] * Matrix[3 + Col] +
          Step[Row * 3 + 2] * Matrix[6 + Col];
      }
    }
    return Orthonormalize(Next);
  }

  function RoundValue(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function SyncBodyFromItem(Item, Existing = null) {
    const Shape = Item.Shape || 'Block';
    const Size = [...Item.Size];
    const Half = [Size[0] / 2, Size[1] / 2, Size[2] / 2];
    const Anchored = IsAnchored(Item);
    const CanCollide = window.Collision ? window.Collision.CanCollide(Item) : Item.CanCollide !== false;
    const Mass = Anchored ? 0 : Math.max(0.25, Size[0] * Size[1] * Size[2]);
    const InvMass = Anchored ? 0 : 1 / Mass;
    const InertiaLocal = Anchored ? [0, 0, 0] : ComputeInertiaLocal(Shape, Size, Mass);
    const InvInertiaLocal = Anchored
      ? [0, 0, 0]
      : InertiaLocal.map((Val) => (Val > 1e-6 ? 1 / Val : 0));
    const Matrix = window.PartGeometry?.GetRotationMatrix
      ? [...window.PartGeometry.GetRotationMatrix(Item.Rotation)]
      : [...IdentityMatrix];

    const Body = Existing || {
      Item,
      Velocity: [0, 0, 0],
      AngularVelocity: [0, 0, 0]
    };
    Body.Shape = Shape;
    Body.Size = Size;
    Body.Half = Half;
    Body.Position = [...Item.Position];
    Body.Matrix = Matrix;
    Body.Anchored = Anchored;
    Body.CanCollide = CanCollide;
    Body.InvMass = InvMass;
    Body.InvInertiaLocal = InvInertiaLocal;
    Body.InvInertiaWorld = ComputeInvInertiaWorld(Matrix, InvInertiaLocal);
    if (Anchored) {
      Body.Velocity[0] = 0;
      Body.Velocity[1] = 0;
      Body.Velocity[2] = 0;
      Body.AngularVelocity[0] = 0;
      Body.AngularVelocity[1] = 0;
      Body.AngularVelocity[2] = 0;
    }
    return Body;
  }

  function SyncAllBodies() {
    const Items = window.Explorer?.GetItems?.() ?? [];
    const ActiveItems = new Set();
    const Bodies = [];
    for (const Item of Items) {
      if (!Item || Item.ClassName !== 'BasePart' ||
        !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
        continue;
      }
      ActiveItems.add(Item);
      const Body = SyncBodyFromItem(Item, BodiesByItem.get(Item));
      BodiesByItem.set(Item, Body);
      Bodies.push(Body);
    }
    for (const Item of BodiesByItem.keys()) {
      if (!ActiveItems.has(Item)) {
        BodiesByItem.delete(Item);
      }
    }
    return Bodies;
  }

  function MatrixDiffers(A, B) {
    for (let I = 0; I < 9; I += 1) {
      if (Math.abs(A[I] - B[I]) > 1e-4) {
        return true;
      }
    }
    return false;
  }

  function StepPhysics(DeltaSeconds) {
    const Bodies = [...BodiesByItem.values()];
    if (Bodies.length === 0) {
      return;
    }

    const HasDynamic = Bodies.some((Body) => !Body.Anchored);
    if (!HasDynamic) {
      return;
    }

    const SubDt = DeltaSeconds / Substeps;
    const LinDamp = Math.max(0, 1 - 0.15 * SubDt);
    const AngDamp = Math.max(0, 1 - 0.4 * SubDt);

    for (let StepIndex = 0; StepIndex < Substeps; StepIndex += 1) {
      for (const Body of Bodies) {
        if (Body.Anchored) {
          continue;
        }
        Body.Velocity[1] -= Acceleration * SubDt;
        Body.Velocity[0] *= LinDamp;
        Body.Velocity[1] *= LinDamp;
        Body.Velocity[2] *= LinDamp;
        Body.AngularVelocity[0] *= AngDamp;
        Body.AngularVelocity[1] *= AngDamp;
        Body.AngularVelocity[2] *= AngDamp;

        Body.Position[0] += Body.Velocity[0] * SubDt;
        Body.Position[1] += Body.Velocity[1] * SubDt;
        Body.Position[2] += Body.Velocity[2] * SubDt;
        Body.Matrix = IntegrateRotation(Body.Matrix, Body.AngularVelocity, SubDt);
        Body.InvInertiaWorld = ComputeInvInertiaWorld(Body.Matrix, Body.InvInertiaLocal);
      }

      window.Collision?.Step(Bodies);
      for (const Body of Bodies) {
        if (!Body.Anchored) {
          Body.InvInertiaWorld = ComputeInvInertiaWorld(Body.Matrix, Body.InvInertiaLocal);
        }
      }
    }

    const Updates = [];
    for (const Body of Bodies) {
      if (Body.Anchored) {
        continue;
      }
      const NextPos = Body.Position.map(RoundValue);
      const Item = Body.Item;
      const PosChanged = NextPos.some((Val, Axis) => Math.abs(Val - Item.Position[Axis]) > 1e-4);
      const ItemMat = window.PartGeometry?.GetRotationMatrix
        ? window.PartGeometry.GetRotationMatrix(Item.Rotation)
        : IdentityMatrix;
      const RotChanged = MatrixDiffers(Body.Matrix, ItemMat);
      if (!PosChanged && !RotChanged) {
        continue;
      }

      let NextRotation;
      if (RotChanged && window.PartGeometry?.MatrixToRotation) {
        const Rot = window.PartGeometry.MatrixToRotation(Body.Matrix);
        NextRotation = Rot.every((Angle) => Math.abs(Angle) < 1e-4) ? null : Rot;
      }
      Updates.push({
        Item,
        Position: NextPos,
        Size: [...Item.Size],
        Rotation: NextRotation
      });
    }

    if (Updates.length > 0 && window.Explorer?.UpdateItemTransforms) {
      UpdatingScene = true;
      try {
        window.Explorer.UpdateItemTransforms(Updates, true);
      } finally {
        UpdatingScene = false;
      }
    }
  }

  function Tick(Now) {
    FrameHandle = null;
    if (!Running) {
      return;
    }
    const Dt = LastTime > 0 ? Math.min((Now - LastTime) / 1000, MaxFrameDt) : 1 / 60;
    LastTime = Now;
    if (Dt > 0) {
      StepPhysics(Dt);
    }
    if (Running) {
      FrameHandle = window.requestAnimationFrame(Tick);
    }
  }

  function Start() {
    if (Running) {
      return;
    }
    Running = true;
    BodiesByItem.clear();
    SyncAllBodies();
    LastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    FrameHandle = window.requestAnimationFrame(Tick);
  }

  function Stop() {
    Running = false;
    if (FrameHandle !== null) {
      window.cancelAnimationFrame(FrameHandle);
      FrameHandle = null;
    }
    BodiesByItem.clear();
  }

  document.addEventListener('StudioPlayStateChanged', (Event) => {
    if (Event.detail?.Playing) {
      Start();
    } else {
      Stop();
    }
  });

  document.addEventListener('PlaceClosed', Stop);

  document.addEventListener('SceneDataChanged', () => {
    if (Running && !UpdatingScene) {
      SyncAllBodies();
    }
  });

  window.Gravity = {
    Acceleration,
    IsAnchored,
    IsRunning: () => Running,
    Step: StepPhysics,
    Start,
    Stop
  };
})();
