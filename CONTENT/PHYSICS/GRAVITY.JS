(() => {
  // Stud-scale world gravity (defaults to 196.2 studs/s^2, configurable via Players.Gravity).
  let Acceleration = 196.2;
  const Substeps = 6;
  const MaxFrameDt = 1 / 30;
  const SleepSpeedThreshold = 0.45;
  const SleepAngThreshold = 0.35;
  const SleepDelay = 0.35;
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  let Running = false;
  let FrameHandle = null;
  let LastTime = 0;
  let UpdatingScene = false;
  let PendingExplorerRender = false;
  const BodiesByItem = new Map();
  const BrokenJoints = new Set();
  let Clusters = [];

  function IsAnchored(Item) {
    if (!Item || (Item.ClassName !== 'BasePart' && Item.ClassName !== 'SpawnLocation' && Item.ClassName !== 'Seat')) {
      return true;
    }
    if (Item.Anchored === undefined) {
      return Item.Name === 'Baseplate' || Item.ClassName === 'SpawnLocation';
    }
    return Boolean(Item.Anchored);
  }

  function Cross(A, B) {
    return [
      A[1] * B[2] - A[2] * B[1],
      A[2] * B[0] - A[0] * B[2],
      A[0] * B[1] - A[1] * B[0]
    ];
  }

  function MulMat3(A, B) {
    const Out = new Array(9);
    for (let Row = 0; Row < 3; Row += 1) {
      const A0 = A[Row * 3];
      const A1 = A[Row * 3 + 1];
      const A2 = A[Row * 3 + 2];
      for (let Col = 0; Col < 3; Col += 1) {
        Out[Row * 3 + Col] = A0 * B[Col] + A1 * B[3 + Col] + A2 * B[6 + Col];
      }
    }
    return Out;
  }

  function MulMat3Vec(M, V) {
    return [
      M[0] * V[0] + M[1] * V[1] + M[2] * V[2],
      M[3] * V[0] + M[4] * V[1] + M[5] * V[2],
      M[6] * V[0] + M[7] * V[1] + M[8] * V[2]
    ];
  }

  function InvertMat3(M) {
    const A00 = M[0];
    const A01 = M[1];
    const A02 = M[2];
    const A10 = M[3];
    const A11 = M[4];
    const A12 = M[5];
    const A20 = M[6];
    const A21 = M[7];
    const A22 = M[8];

    const B01 = A22 * A11 - A12 * A21;
    const B11 = -A22 * A10 + A12 * A20;
    const B21 = A21 * A10 - A11 * A20;
    const Det = A00 * B01 + A01 * B11 + A02 * B21;
    if (Math.abs(Det) < 1e-10) {
      return [0, 0, 0, 0, 0, 0, 0, 0, 0];
    }
    const InvDet = 1 / Det;
    return [
      B01 * InvDet,
      (-A22 * A01 + A02 * A21) * InvDet,
      (A12 * A01 - A02 * A11) * InvDet,
      B11 * InvDet,
      (A22 * A00 - A02 * A20) * InvDet,
      (-A12 * A00 + A02 * A10) * InvDet,
      B21 * InvDet,
      (-A21 * A00 + A01 * A20) * InvDet,
      (A11 * A00 - A01 * A10) * InvDet
    ];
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

  function ComputeInvInertiaWorldMat3(Matrix, InvMat3) {
    const Temp = MulMat3(Matrix, InvMat3);
    const Out = new Array(9);
    for (let Row = 0; Row < 3; Row += 1) {
      const T0 = Temp[Row * 3];
      const T1 = Temp[Row * 3 + 1];
      const T2 = Temp[Row * 3 + 2];
      for (let Col = 0; Col < 3; Col += 1) {
        Out[Row * 3 + Col] =
          T0 * Matrix[Col * 3] +
          T1 * Matrix[Col * 3 + 1] +
          T2 * Matrix[Col * 3 + 2];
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

  function SyncClusterMembers(Cluster) {
    if (!Cluster || Cluster.Anchored) {
      return;
    }
    const Cm = Cluster.Matrix;
    const Cp = Cluster.Position;
    const Cv = Cluster.Velocity;
    const Cw = Cluster.AngularVelocity;
    const Cm0 = Cm[0], Cm1 = Cm[1], Cm2 = Cm[2];
    const Cm3 = Cm[3], Cm4 = Cm[4], Cm5 = Cm[5];
    const Cm6 = Cm[6], Cm7 = Cm[7], Cm8 = Cm[8];

    for (const Member of Cluster.Members) {
      const Co = Member.ClusterOffset;
      const Ox = Cm0 * Co[0] + Cm1 * Co[1] + Cm2 * Co[2];
      const Oy = Cm3 * Co[0] + Cm4 * Co[1] + Cm5 * Co[2];
      const Oz = Cm6 * Co[0] + Cm7 * Co[1] + Cm8 * Co[2];

      Member.Position[0] = Cp[0] + Ox;
      Member.Position[1] = Cp[1] + Oy;
      Member.Position[2] = Cp[2] + Oz;

      const Lm = Member.ClusterLocalMatrix;
      if (!Member.Matrix) {
        Member.Matrix = new Array(9);
      }
      const Mm = Member.Matrix;
      Mm[0] = Cm0 * Lm[0] + Cm1 * Lm[3] + Cm2 * Lm[6];
      Mm[1] = Cm0 * Lm[1] + Cm1 * Lm[4] + Cm2 * Lm[7];
      Mm[2] = Cm0 * Lm[2] + Cm1 * Lm[5] + Cm2 * Lm[8];
      Mm[3] = Cm3 * Lm[0] + Cm4 * Lm[3] + Cm5 * Lm[6];
      Mm[4] = Cm3 * Lm[1] + Cm4 * Lm[4] + Cm5 * Lm[7];
      Mm[5] = Cm3 * Lm[2] + Cm4 * Lm[5] + Cm5 * Lm[8];
      Mm[6] = Cm6 * Lm[0] + Cm7 * Lm[3] + Cm8 * Lm[6];
      Mm[7] = Cm6 * Lm[1] + Cm7 * Lm[4] + Cm8 * Lm[7];
      Mm[8] = Cm6 * Lm[2] + Cm7 * Lm[5] + Cm8 * Lm[8];

      Member.Velocity[0] = Cv[0] + Cw[1] * Oz - Cw[2] * Oy;
      Member.Velocity[1] = Cv[1] + Cw[2] * Ox - Cw[0] * Oz;
      Member.Velocity[2] = Cv[2] + Cw[0] * Oy - Cw[1] * Ox;
      Member.AngularVelocity[0] = Cw[0];
      Member.AngularVelocity[1] = Cw[1];
      Member.AngularVelocity[2] = Cw[2];
      Member.InvInertiaWorld = ComputeInvInertiaWorld(Mm, Member.InvInertiaLocal);
    }
  }

  function RebuildClusters() {
    const Bodies = [...BodiesByItem.values()];
    for (const Body of Bodies) {
      Body.Cluster = null;
      Body.ClusterOffset = null;
      Body.ClusterLocalMatrix = null;
    }
    Clusters = [];
    if (Bodies.length === 0) {
      return Clusters;
    }

    const Items = window.Explorer?.GetItems?.() ?? [];
    const Links = [
      ...(window.SnapJoint?.GetActiveLinks?.(Items, BodiesByItem) ?? []),
      ...(window.GlueJoint?.GetActiveLinks?.(Items, BodiesByItem, BrokenJoints) ?? [])
    ];
    if (Links.length === 0) {
      window.HingeJoint?.BuildConstraints?.(Items, BodiesByItem);
      return Clusters;
    }

    const Parent = new Map();
    for (const Body of Bodies) {
      Parent.set(Body, Body);
    }

    function Find(Body) {
      let Root = Body;
      while (Parent.get(Root) !== Root) {
        Root = Parent.get(Root);
      }
      let Curr = Body;
      while (Curr !== Root) {
        const Next = Parent.get(Curr);
        Parent.set(Curr, Root);
        Curr = Next;
      }
      return Root;
    }

    for (const { BodyA, BodyB } of Links) {
      const RootA = Find(BodyA);
      const RootB = Find(BodyB);
      if (RootA !== RootB) {
        Parent.set(RootB, RootA);
      }
    }

    const Groups = new Map();
    for (const Body of Bodies) {
      const Root = Find(Body);
      let Group = Groups.get(Root);
      if (!Group) {
        Group = [];
        Groups.set(Root, Group);
      }
      Group.push(Body);
    }

    for (const Members of Groups.values()) {
      if (Members.length < 2) {
        continue;
      }

      const ClusterAnchored = Members.some((Member) => Member.Anchored);
      if (ClusterAnchored) {
        const Cluster = {
          Members,
          Anchored: true,
          Sleeping: false,
          SleepTimer: 0,
          Position: [0, 0, 0],
          Matrix: [...IdentityMatrix],
          Velocity: [0, 0, 0],
          PreGravityVelocity: [0, 0, 0],
          AngularVelocity: [0, 0, 0],
          InvMass: 0,
          InvInertiaLocalMat: [0, 0, 0, 0, 0, 0, 0, 0, 0],
          InvInertiaWorld: [0, 0, 0, 0, 0, 0, 0, 0, 0]
        };
        for (const Member of Members) {
          Member.Cluster = Cluster;
          Member.ClusterOffset = [...Member.Position];
          Member.ClusterLocalMatrix = [...Member.Matrix];
          Member.Velocity[0] = 0;
          Member.Velocity[1] = 0;
          Member.Velocity[2] = 0;
          Member.AngularVelocity[0] = 0;
          Member.AngularVelocity[1] = 0;
          Member.AngularVelocity[2] = 0;
        }
        Clusters.push(Cluster);
        continue;
      }

      let TotalMass = 0;
      const COM = [0, 0, 0];
      const LinMom = [0, 0, 0];
      for (const Member of Members) {
        TotalMass += Member.Mass;
        COM[0] += Member.Mass * Member.Position[0];
        COM[1] += Member.Mass * Member.Position[1];
        COM[2] += Member.Mass * Member.Position[2];
        LinMom[0] += Member.Mass * Member.Velocity[0];
        LinMom[1] += Member.Mass * Member.Velocity[1];
        LinMom[2] += Member.Mass * Member.Velocity[2];
      }
      COM[0] /= TotalMass;
      COM[1] /= TotalMass;
      COM[2] /= TotalMass;

      const Velocity = [LinMom[0] / TotalMass, LinMom[1] / TotalMass, LinMom[2] / TotalMass];
      const InertiaWorld = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      const AngMom = [0, 0, 0];

      for (const Member of Members) {
        const Dx = Member.Position[0] - COM[0];
        const Dy = Member.Position[1] - COM[1];
        const Dz = Member.Position[2] - COM[2];
        Member.ClusterOffset = [Dx, Dy, Dz];
        Member.ClusterLocalMatrix = [...Member.Matrix];

        const MemberInertiaWorld = ComputeInvInertiaWorld(Member.Matrix, Member.InertiaLocal);
        const Shift01 = -Member.Mass * Dx * Dy;
        const Shift02 = -Member.Mass * Dx * Dz;
        const Shift12 = -Member.Mass * Dy * Dz;

        InertiaWorld[0] += MemberInertiaWorld[0] + Member.Mass * (Dy * Dy + Dz * Dz);
        InertiaWorld[1] += MemberInertiaWorld[1] + Shift01;
        InertiaWorld[2] += MemberInertiaWorld[2] + Shift02;
        InertiaWorld[3] += MemberInertiaWorld[3] + Shift01;
        InertiaWorld[4] += MemberInertiaWorld[4] + Member.Mass * (Dx * Dx + Dz * Dz);
        InertiaWorld[5] += MemberInertiaWorld[5] + Shift12;
        InertiaWorld[6] += MemberInertiaWorld[6] + Shift02;
        InertiaWorld[7] += MemberInertiaWorld[7] + Shift12;
        InertiaWorld[8] += MemberInertiaWorld[8] + Member.Mass * (Dx * Dx + Dy * Dy);

        const Orbital = Cross([Dx, Dy, Dz], Member.Velocity);
        const Spin = MulMat3Vec(MemberInertiaWorld, Member.AngularVelocity);
        AngMom[0] += Member.Mass * Orbital[0] + Spin[0];
        AngMom[1] += Member.Mass * Orbital[1] + Spin[1];
        AngMom[2] += Member.Mass * Orbital[2] + Spin[2];
      }

      const InvInertiaLocalMat = InvertMat3(InertiaWorld);
      const AngularVelocity = MulMat3Vec(InvInertiaLocalMat, AngMom);
      const Cluster = {
        Members,
        Anchored: false,
        Sleeping: false,
        SleepTimer: 0,
        Position: COM,
        Matrix: [...IdentityMatrix],
        Velocity,
        PreGravityVelocity: [...Velocity],
        AngularVelocity,
        InvMass: 1 / TotalMass,
        InvInertiaLocalMat,
        InvInertiaWorld: [...InvInertiaLocalMat]
      };
      for (const Member of Members) {
        Member.Cluster = Cluster;
        Member.Sleeping = false;
        Member.SleepTimer = 0;
      }
      SyncClusterMembers(Cluster);
      Clusters.push(Cluster);
    }

    window.HingeJoint?.BuildConstraints?.(Items, BodiesByItem);
    return Clusters;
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
      PreGravityVelocity: [0, 0, 0],
      AngularVelocity: [0, 0, 0],
      Cluster: null,
      Sleeping: false,
      SleepTimer: 0
    };
    if (!Body.PreGravityVelocity) {
      Body.PreGravityVelocity = [0, 0, 0];
    }
    Body.Shape = Shape;
    Body.Size = Size;
    Body.Half = Half;
    Body.Position = [...Item.Position];
    Body.Matrix = Matrix;
    Body.Anchored = Anchored;
    Body.CanCollide = CanCollide;
    Body.Mass = Mass;
    Body.InvMass = InvMass;
    Body.InertiaLocal = InertiaLocal;
    Body.InvInertiaLocal = InvInertiaLocal;
    Body.InvInertiaWorld = ComputeInvInertiaWorld(Matrix, InvInertiaLocal);
    Body.Sleeping = false;
    Body.SleepTimer = 0;
    if (Anchored) {
      Body.Velocity[0] = 0;
      Body.Velocity[1] = 0;
      Body.Velocity[2] = 0;
      Body.PreGravityVelocity[0] = 0;
      Body.PreGravityVelocity[1] = 0;
      Body.PreGravityVelocity[2] = 0;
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
      if (!Item || (Item.ClassName !== 'BasePart' && Item.ClassName !== 'SpawnLocation' && Item.ClassName !== 'Seat') ||
        !Array.isArray(Item.Position) || !Array.isArray(Item.Size) ||
        window.PlayerCharacterController?.IsControlledPart?.(Item)) {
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
    RebuildClusters();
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

  function HandlePreResolveContacts(Contacts, SubDt = 0) {
    const Items = window.Explorer?.GetItems?.() ?? [];
    const Broken = window.GlueJoint?.ProcessContacts?.(Contacts, Items, BrokenJoints, SubDt) ?? [];
    if (Broken.length === 0) {
      return Contacts;
    }

    if (window.Explorer?.RemoveJoints) {
      UpdatingScene = true;
      try {
        window.Explorer.RemoveJoints(Broken, true);
        PendingExplorerRender = true;
      } finally {
        UpdatingScene = false;
      }
    }
    RebuildClusters();

    return Contacts.filter((Manifold) => {
      const { BodyA, BodyB } = Manifold;
      if (BodyA.Cluster && BodyA.Cluster === BodyB.Cluster) {
        return false;
      }
      const AnchoredA = BodyA.Cluster ? BodyA.Cluster.Anchored : BodyA.Anchored;
      const AnchoredB = BodyB.Cluster ? BodyB.Cluster.Anchored : BodyB.Anchored;
      return !(AnchoredA && AnchoredB);
    });
  }

  function UpdateSleepTimer(Dyn, DeltaSeconds) {
    if (Dyn.Anchored || Dyn.Sleeping) {
      return;
    }
    const Speed = Math.hypot(Dyn.Velocity[0], Dyn.Velocity[1], Dyn.Velocity[2]);
    const AngSpeed = Math.hypot(Dyn.AngularVelocity[0], Dyn.AngularVelocity[1], Dyn.AngularVelocity[2]);
    if (Speed < SleepSpeedThreshold && AngSpeed < SleepAngThreshold) {
      Dyn.SleepTimer = (Dyn.SleepTimer || 0) + DeltaSeconds;
    } else {
      Dyn.SleepTimer = 0;
    }
  }

  function ApplyIslandSleep(Dynamics, Contacts) {
    const Adj = new Map();
    for (const Dyn of Dynamics) {
      Adj.set(Dyn, []);
    }
    if (Array.isArray(Contacts)) {
      for (const Manifold of Contacts) {
        const DynA = Manifold.BodyA.Cluster || Manifold.BodyA;
        const DynB = Manifold.BodyB.Cluster || Manifold.BodyB;
        if (DynA === DynB || DynA.Anchored || DynB.Anchored) {
          continue;
        }
        Adj.get(DynA)?.push(DynB);
        Adj.get(DynB)?.push(DynA);
      }
    }

    const Visited = new Set();
    for (const Start of Dynamics) {
      if (Start.Anchored || Start.Sleeping || Visited.has(Start)) {
        continue;
      }
      const Island = [];
      const Queue = [Start];
      Visited.add(Start);
      let CanSleep = true;

      for (let Head = 0; Head < Queue.length; Head += 1) {
        const Node = Queue[Head];
        Island.push(Node);
        if ((Node.SleepTimer || 0) < SleepDelay) {
          CanSleep = false;
        }
        for (const Neighbor of Adj.get(Node) || []) {
          if (!Visited.has(Neighbor)) {
            Visited.add(Neighbor);
            Queue.push(Neighbor);
          }
        }
      }

      if (CanSleep) {
        for (const Node of Island) {
          Node.Sleeping = true;
          Node.Velocity[0] = 0;
          Node.Velocity[1] = 0;
          Node.Velocity[2] = 0;
          Node.AngularVelocity[0] = 0;
          Node.AngularVelocity[1] = 0;
          Node.AngularVelocity[2] = 0;
        }
      }
    }
  }

  function ComputeDeltaMatrix(EndMat, StartMat) {
    return [
      EndMat[0] * StartMat[0] + EndMat[1] * StartMat[1] + EndMat[2] * StartMat[2],
      EndMat[0] * StartMat[3] + EndMat[1] * StartMat[4] + EndMat[2] * StartMat[5],
      EndMat[0] * StartMat[6] + EndMat[1] * StartMat[7] + EndMat[2] * StartMat[8],
      EndMat[3] * StartMat[0] + EndMat[4] * StartMat[1] + EndMat[5] * StartMat[2],
      EndMat[3] * StartMat[3] + EndMat[4] * StartMat[4] + EndMat[5] * StartMat[5],
      EndMat[3] * StartMat[6] + EndMat[4] * StartMat[7] + EndMat[5] * StartMat[8],
      EndMat[6] * StartMat[0] + EndMat[7] * StartMat[1] + EndMat[8] * StartMat[2],
      EndMat[6] * StartMat[3] + EndMat[7] * StartMat[4] + EndMat[8] * StartMat[5],
      EndMat[6] * StartMat[6] + EndMat[7] * StartMat[7] + EndMat[8] * StartMat[8]
    ];
  }

  function CollectBodyVelocities(Bodies) {
    const LinearByDyn = new Map();
    const AngularByDyn = new Map();
    const KinematicLinear = new Map();
    const KinematicAngular = new Map();
    const Items = window.Explorer?.GetItems?.() ?? [];
    if (Items.length === 0) {
      return { LinearByDyn, AngularByDyn, KinematicLinear, KinematicAngular, HasAny: false };
    }
    const BodyById = new Map();
    for (const Body of Bodies) {
      if (Body.Item?.Id) {
        BodyById.set(Body.Item.Id, Body);
      }
    }
    let HasAny = false;
    for (const Item of Items) {
      if (!Item || Item.Enabled === false || !Item.ParentId) {
        continue;
      }
      if (Item.ClassName !== 'LinearBodyVelocity' && Item.ClassName !== 'AngularBodyVelocity') {
        continue;
      }
      const Force = Array.isArray(Item.Force) && Item.Force.length === 3 &&
        Item.Force.every(Number.isFinite)
        ? Item.Force
        : null;
      if (!Force || (Force[0] === 0 && Force[1] === 0 && Force[2] === 0)) {
        continue;
      }
      const Body = BodyById.get(Item.ParentId);
      if (!Body) {
        continue;
      }
      HasAny = true;
      const Dyn = Body.Cluster || Body;
      if (Dyn.Anchored) {
        const TargetMap = Item.ClassName === 'LinearBodyVelocity' ? KinematicLinear : KinematicAngular;
        const Prev = TargetMap.get(Body) || [0, 0, 0];
        TargetMap.set(Body, [Prev[0] + Force[0], Prev[1] + Force[1], Prev[2] + Force[2]]);
      } else {
        Dyn.Sleeping = false;
        Dyn.SleepTimer = 0;
        const TargetMap = Item.ClassName === 'LinearBodyVelocity' ? LinearByDyn : AngularByDyn;
        const Prev = TargetMap.get(Dyn) || [0, 0, 0];
        TargetMap.set(Dyn, [Prev[0] + Force[0], Prev[1] + Force[1], Prev[2] + Force[2]]);
      }
    }
    return { LinearByDyn, AngularByDyn, KinematicLinear, KinematicAngular, HasAny };
  }

  function ApplyDeltaToMatrix(DeltaMat, Mat) {
    return Orthonormalize(MulMat3(DeltaMat, Mat));
  }

  function StepPhysics(DeltaSeconds) {
    const Bodies = [...BodiesByItem.values()];
    if (window.PlayerCharacterController?.IsActive?.()) {
      UpdatingScene = true;
      try {
        window.PlayerCharacterController.Step(DeltaSeconds, Bodies);
      } finally {
        UpdatingScene = false;
      }
    }
    if (Bodies.length === 0) {
      return;
    }

    const BodyVelocities = CollectBodyVelocities(Bodies);
    const HasActiveMotor = Boolean(window.HingeJoint?.WakeActiveMotors?.());
    const HasAwake = HasActiveMotor || BodyVelocities.HasAny || Bodies.some((Body) => {
      const Dyn = Body.Cluster || Body;
      return !Dyn.Anchored && !Dyn.Sleeping;
    });
    if (!HasAwake) {
      return;
    }

    const StartSnapshots = new Map();
    for (const Body of Bodies) {
      StartSnapshots.set(Body, {
        Position: [Body.Position[0], Body.Position[1], Body.Position[2]],
        Matrix: [...Body.Matrix]
      });
    }

    let MaxSpeed = 0;
    let MinHalf = Infinity;
    for (const Body of Bodies) {
      const Dyn = Body.Cluster || Body;
      if (!Dyn.Anchored && !Dyn.Sleeping) {
        if (Body.CanCollide) {
          MinHalf = Math.min(MinHalf, Body.Half[0], Body.Half[1], Body.Half[2]);
        }
        const Speed = Math.hypot(Dyn.Velocity[0], Dyn.Velocity[1], Dyn.Velocity[2]);
        if (Speed > MaxSpeed) {
          MaxSpeed = Speed;
        }
      }
    }
    for (const Force of BodyVelocities.LinearByDyn.values()) {
      MaxSpeed = Math.max(MaxSpeed, Math.hypot(Force[0], Force[1], Force[2]));
    }
    for (const Force of BodyVelocities.KinematicLinear.values()) {
      MaxSpeed = Math.max(MaxSpeed, Math.hypot(Force[0], Force[1], Force[2]));
    }
    const SafeHalf = Math.max(0.2, Number.isFinite(MinHalf) ? MinHalf : 0.5);
    const MaxSubsteps = MaxSpeed > 80 ? 24 : 16;
    const FrameSubsteps = Math.max(
      Substeps,
      Math.min(MaxSubsteps, Math.ceil((MaxSpeed + Acceleration * DeltaSeconds) * DeltaSeconds / (SafeHalf * 0.4)))
    );
    const SubDt = DeltaSeconds / FrameSubsteps;
    const LinDamp = Math.max(0, 1 - 0.12 * SubDt);
    const AngDamp = Math.max(0, 1 - 0.35 * SubDt);
    let LastContacts = null;
    PendingExplorerRender = false;

    for (let StepIndex = 0; StepIndex < FrameSubsteps; StepIndex += 1) {
      for (const [Body, Force] of BodyVelocities.KinematicLinear) {
        Body.Position[0] += Force[0] * SubDt;
        Body.Position[1] += Force[1] * SubDt;
        Body.Position[2] += Force[2] * SubDt;
        Body.Velocity[0] = Force[0];
        Body.Velocity[1] = Force[1];
        Body.Velocity[2] = Force[2];
      }
      for (const [Body, Force] of BodyVelocities.KinematicAngular) {
        Body.Matrix = IntegrateRotation(Body.Matrix, Force, SubDt);
        Body.AngularVelocity[0] = Force[0];
        Body.AngularVelocity[1] = Force[1];
        Body.AngularVelocity[2] = Force[2];
      }

      for (const Body of Bodies) {
        if (Body.Cluster || Body.Anchored || Body.Sleeping) {
          continue;
        }
        Body.PreGravityVelocity[0] = Body.Velocity[0];
        Body.PreGravityVelocity[1] = Body.Velocity[1];
        Body.PreGravityVelocity[2] = Body.Velocity[2];

        const LinForce = BodyVelocities.LinearByDyn.get(Body);
        const AngForce = BodyVelocities.AngularByDyn.get(Body);
        if (!LinForce || LinForce[1] === 0) {
          Body.Velocity[1] -= Acceleration * SubDt;
        }
        Body.Velocity[0] *= LinDamp;
        Body.Velocity[1] *= LinDamp;
        Body.Velocity[2] *= LinDamp;
        Body.AngularVelocity[0] *= AngDamp;
        Body.AngularVelocity[1] *= AngDamp;
        Body.AngularVelocity[2] *= AngDamp;
        if (LinForce) {
          if (LinForce[0] !== 0) Body.Velocity[0] = LinForce[0];
          if (LinForce[1] !== 0) Body.Velocity[1] = LinForce[1];
          if (LinForce[2] !== 0) Body.Velocity[2] = LinForce[2];
        }
        if (AngForce) {
          Body.AngularVelocity[0] = AngForce[0];
          Body.AngularVelocity[1] = AngForce[1];
          Body.AngularVelocity[2] = AngForce[2];
        }
      }

      for (const Cluster of Clusters) {
        if (Cluster.Anchored || Cluster.Sleeping) {
          continue;
        }
        Cluster.PreGravityVelocity[0] = Cluster.Velocity[0];
        Cluster.PreGravityVelocity[1] = Cluster.Velocity[1];
        Cluster.PreGravityVelocity[2] = Cluster.Velocity[2];

        const LinForce = BodyVelocities.LinearByDyn.get(Cluster);
        const AngForce = BodyVelocities.AngularByDyn.get(Cluster);
        if (!LinForce || LinForce[1] === 0) {
          Cluster.Velocity[1] -= Acceleration * SubDt;
        }
        Cluster.Velocity[0] *= LinDamp;
        Cluster.Velocity[1] *= LinDamp;
        Cluster.Velocity[2] *= LinDamp;
        Cluster.AngularVelocity[0] *= AngDamp;
        Cluster.AngularVelocity[1] *= AngDamp;
        Cluster.AngularVelocity[2] *= AngDamp;
        if (LinForce) {
          if (LinForce[0] !== 0) Cluster.Velocity[0] = LinForce[0];
          if (LinForce[1] !== 0) Cluster.Velocity[1] = LinForce[1];
          if (LinForce[2] !== 0) Cluster.Velocity[2] = LinForce[2];
        }
        if (AngForce) {
          Cluster.AngularVelocity[0] = AngForce[0];
          Cluster.AngularVelocity[1] = AngForce[1];
          Cluster.AngularVelocity[2] = AngForce[2];
        }
      }

      window.HingeJoint?.ApplyMotorTorques?.(SubDt);

      LastContacts = window.Collision?.Step(Bodies, {
        SubDt,
        OnContacts: HandlePreResolveContacts,
        ShouldIgnorePair: window.HingeJoint?.ShouldIgnorePair,
        OnVelocityStep: () => window.HingeJoint?.SolveVelocityConstraints?.(4),
        OnPositionStep: () => window.HingeJoint?.SolvePositionConstraints?.(2, SyncClusterMembers)
      }) || null;

      window.HingeJoint?.SolveVelocityConstraints?.(12);

      for (const Body of Bodies) {
        if (!Body.Cluster && !Body.Anchored && !Body.Sleeping) {
          Body.Position[0] += Body.Velocity[0] * SubDt;
          Body.Position[1] += Body.Velocity[1] * SubDt;
          Body.Position[2] += Body.Velocity[2] * SubDt;
          Body.Matrix = IntegrateRotation(Body.Matrix, Body.AngularVelocity, SubDt);
          Body.InvInertiaWorld = ComputeInvInertiaWorld(Body.Matrix, Body.InvInertiaLocal);
        }
      }
      for (const Cluster of Clusters) {
        if (!Cluster.Anchored && !Cluster.Sleeping) {
          Cluster.Position[0] += Cluster.Velocity[0] * SubDt;
          Cluster.Position[1] += Cluster.Velocity[1] * SubDt;
          Cluster.Position[2] += Cluster.Velocity[2] * SubDt;
          Cluster.Matrix = IntegrateRotation(Cluster.Matrix, Cluster.AngularVelocity, SubDt);
          Cluster.InvInertiaWorld = ComputeInvInertiaWorldMat3(Cluster.Matrix, Cluster.InvInertiaLocalMat);
          SyncClusterMembers(Cluster);
        }
      }

      window.HingeJoint?.SolvePositionConstraints?.(4, SyncClusterMembers);
      for (const Cluster of Clusters) {
        if (!Cluster.Anchored && !Cluster.Sleeping) {
          SyncClusterMembers(Cluster);
        }
      }
    }

    // Build rigid-body motion deltas for riders (both unanchored props and the player).
    const CarrierDeltas = new Map();
    for (const Body of Bodies) {
      const Start = StartSnapshots.get(Body);
      if (!Start) {
        continue;
      }
      const Dx = Body.Position[0] - Start.Position[0];
      const Dy = Body.Position[1] - Start.Position[1];
      const Dz = Body.Position[2] - Start.Position[2];
      const RotChanged = MatrixDiffers(Body.Matrix, Start.Matrix);
      const PosChanged = Math.abs(Dx) > 1e-5 || Math.abs(Dy) > 1e-5 || Math.abs(Dz) > 1e-5;
      if (!PosChanged && !RotChanged) {
        continue;
      }
      const DeltaMatrix = RotChanged ? ComputeDeltaMatrix(Body.Matrix, Start.Matrix) : IdentityMatrix;
      CarrierDeltas.set(Body, {
        StartPosition: Start.Position,
        EndPosition: [Body.Position[0], Body.Position[1], Body.Position[2]],
        DeltaPos: [Dx, Dy, Dz],
        DeltaMatrix,
        RotChanged,
        IsKinematic: Boolean(BodyVelocities.KinematicLinear.has(Body) || BodyVelocities.KinematicAngular.has(Body))
      });
    }

    if (PendingExplorerRender) {
      PendingExplorerRender = false;
      UpdatingScene = true;
      try {
        window.Explorer?.RenderRows?.();
      } finally {
        UpdatingScene = false;
      }
    }

    // Carry unanchored parts resting on kinematic moving carriers and wake riders on any moving carrier.
    if (Array.isArray(LastContacts) && CarrierDeltas.size > 0) {
      const CarriedDynamics = new Set();
      for (const Manifold of LastContacts) {
        const A = Manifold.BodyA;
        const B = Manifold.BodyB;
        const Ny = Manifold.Normal[1];
        if (Math.abs(Ny) < 0.5) {
          continue;
        }
        const Carrier = Ny > 0 ? A : B;
        const Rider = Ny > 0 ? B : A;
        const CarrierDelta = CarrierDeltas.get(Carrier);
        if (!CarrierDelta) {
          continue;
        }
        const RiderDyn = Rider.Cluster || Rider;
        if (RiderDyn.Anchored) {
          continue;
        }
        RiderDyn.Sleeping = false;
        RiderDyn.SleepTimer = 0;
        if (CarrierDelta.IsKinematic && !CarriedDynamics.has(RiderDyn)) {
          CarriedDynamics.add(RiderDyn);
          const Rel = [
            RiderDyn.Position[0] - CarrierDelta.StartPosition[0],
            RiderDyn.Position[1] - CarrierDelta.StartPosition[1],
            RiderDyn.Position[2] - CarrierDelta.StartPosition[2]
          ];
          const RotRel = CarrierDelta.RotChanged ? MulMat3Vec(CarrierDelta.DeltaMatrix, Rel) : Rel;
          RiderDyn.Position[0] = CarrierDelta.EndPosition[0] + RotRel[0];
          RiderDyn.Position[1] = CarrierDelta.EndPosition[1] + RotRel[1];
          RiderDyn.Position[2] = CarrierDelta.EndPosition[2] + RotRel[2];
          if (CarrierDelta.RotChanged) {
            RiderDyn.Matrix = ApplyDeltaToMatrix(CarrierDelta.DeltaMatrix, RiderDyn.Matrix);
            if (!RiderDyn.Members) {
              RiderDyn.InvInertiaWorld = ComputeInvInertiaWorld(RiderDyn.Matrix, RiderDyn.InvInertiaLocal);
            }
          }
          if (RiderDyn.Members) {
            SyncClusterMembers(RiderDyn);
          }
        }
      }
    }

    const Dynamics = [];
    for (const Body of Bodies) {
      if (!Body.Cluster && !Body.Anchored) {
        UpdateSleepTimer(Body, DeltaSeconds);
        Dynamics.push(Body);
      }
    }
    for (const Cluster of Clusters) {
      if (!Cluster.Anchored) {
        UpdateSleepTimer(Cluster, DeltaSeconds);
        Dynamics.push(Cluster);
      }
    }
    if (Array.isArray(LastContacts)) {
      for (const Manifold of LastContacts) {
        if (Manifold.Depth > 0.01) {
          (Manifold.BodyA.Cluster || Manifold.BodyA).SleepTimer = 0;
          (Manifold.BodyB.Cluster || Manifold.BodyB).SleepTimer = 0;
        }
      }
    }
    ApplyIslandSleep(Dynamics, LastContacts);
    for (const Dyn of BodyVelocities.LinearByDyn.keys()) {
      Dyn.Sleeping = false;
      Dyn.SleepTimer = 0;
    }
    for (const Dyn of BodyVelocities.AngularByDyn.keys()) {
      Dyn.Sleeping = false;
      Dyn.SleepTimer = 0;
    }
    window.HingeJoint?.WakeActiveMotors?.();
    for (const Cluster of Clusters) {
      if (!Cluster.Anchored) {
        SyncClusterMembers(Cluster);
      }
    }

    const Updates = [];
    for (const Body of Bodies) {
      const Dyn = Body.Cluster || Body;
      const IsKinematic = BodyVelocities.KinematicLinear.has(Body) || BodyVelocities.KinematicAngular.has(Body);
      if (Dyn.Anchored && !IsKinematic) {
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

    if (CarrierDeltas.size > 0 && window.PlayerCharacterController?.ApplyCarrierDeltas) {
      UpdatingScene = true;
      try {
        window.PlayerCharacterController.ApplyCarrierDeltas(CarrierDeltas);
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
    BrokenJoints.clear();
    BodiesByItem.clear();
    Clusters = [];
    window.Collision?.ClearCache?.();
    window.HingeJoint?.Clear?.();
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
    window.Collision?.ClearCache?.();
    window.HingeJoint?.Clear?.();
    BrokenJoints.clear();
    BodiesByItem.clear();
    Clusters = [];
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

  function SetAcceleration(Value) {
    if (Number.isFinite(Value) && Value >= 0) {
      Acceleration = Value;
    }
  }

  window.Gravity = {
    get Acceleration() {
      return Acceleration;
    },
    GetAcceleration: () => Acceleration,
    SetAcceleration,
    IsAnchored,
    IsRunning: () => Running,
    SyncAllBodies,
    RebuildClusters,
    GetBodyForItem: (Item) => BodiesByItem.get(Item) || null,
    Step: StepPhysics,
    Start,
    Stop
  };
})();
