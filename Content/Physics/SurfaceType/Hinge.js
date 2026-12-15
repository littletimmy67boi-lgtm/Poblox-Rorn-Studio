(() => {
  let Constraints = [];
  let IgnoredPairs = new Map();
  const JointCache = new Map();

  function Dot(A, B) {
    return A[0] * B[0] + A[1] * B[1] + A[2] * B[2];
  }

  function Cross(A, B) {
    return [
      A[1] * B[2] - A[2] * B[1],
      A[2] * B[0] - A[0] * B[2],
      A[0] * B[1] - A[1] * B[0]
    ];
  }

  function Sub(A, B) {
    return [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
  }

  function Add(A, B) {
    return [A[0] + B[0], A[1] + B[1], A[2] + B[2]];
  }

  function Scale(V, S) {
    return [V[0] * S, V[1] * S, V[2] * S];
  }

  function Normalize(V, Fallback = [0, 0, 1]) {
    const Len = Math.hypot(V[0], V[1], V[2]);
    return Len > 1e-8 ? [V[0] / Len, V[1] / Len, V[2] / Len] : [...Fallback];
  }

  function MulMat3Vec(M, V) {
    return [
      M[0] * V[0] + M[1] * V[1] + M[2] * V[2],
      M[3] * V[0] + M[4] * V[1] + M[5] * V[2],
      M[6] * V[0] + M[7] * V[1] + M[8] * V[2]
    ];
  }

  function MulMat3TransposeVec(M, V) {
    return [
      M[0] * V[0] + M[3] * V[1] + M[6] * V[2],
      M[1] * V[0] + M[4] * V[1] + M[7] * V[2],
      M[2] * V[0] + M[5] * V[1] + M[8] * V[2]
    ];
  }

  function Orthonormalize(M) {
    const X = [M[0], M[3], M[6]];
    const Y = [M[1], M[4], M[7]];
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
    const Z = Cross(X, Y);
    return [
      X[0], Y[0], Z[0],
      X[1], Y[1], Z[1],
      X[2], Y[2], Z[2]
    ];
  }

  function ApplyDeltaRotation(Matrix, DeltaTheta) {
    const Angle = Math.hypot(DeltaTheta[0], DeltaTheta[1], DeltaTheta[2]);
    if (Angle < 1e-8) {
      return Matrix;
    }
    const Clamped = Math.min(Angle, 0.25);
    const Ax = DeltaTheta[0] / Angle;
    const Ay = DeltaTheta[1] / Angle;
    const Az = DeltaTheta[2] / Angle;
    const Cos = Math.cos(Clamped);
    const Sin = Math.sin(Clamped);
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

  function IsRotateV(Item) {
    return Boolean(Item && Item.ClassName === 'RotateV');
  }

  function AddIgnoredPair(BodyA, BodyB) {
    let SetA = IgnoredPairs.get(BodyA);
    if (!SetA) {
      SetA = new Set();
      IgnoredPairs.set(BodyA, SetA);
    }
    SetA.add(BodyB);

    let SetB = IgnoredPairs.get(BodyB);
    if (!SetB) {
      SetB = new Set();
      IgnoredPairs.set(BodyB, SetB);
    }
    SetB.add(BodyA);
  }

  function ShouldIgnorePair(BodyA, BodyB) {
    return Boolean(IgnoredPairs.get(BodyA)?.has(BodyB));
  }

  function ProjectPointOntoFace(Point, Face) {
    const Rel = Sub(Point, Face.Center);
    const U = Math.max(-Face.HalfU, Math.min(Face.HalfU, Dot(Rel, Face.AxisU)));
    const V = Math.max(-Face.HalfV, Math.min(Face.HalfV, Dot(Rel, Face.AxisV)));
    return Add(
      Face.Center,
      Add(Scale(Face.AxisU, U), Scale(Face.AxisV, V))
    );
  }

  function ResolvePivotAndAxis(PartA, PartB) {
    const Touch = window.ObjectGeometry?.FindHingeContact?.(PartA, PartB);
    if (Touch) {
      return {
        Pivot: Touch.Pivot,
        Axis: Normalize(Touch.Axis)
      };
    }

    if (window.ObjectGeometry?.GetPartFacesWorld) {
      const Candidates = [];
      for (const Face of window.ObjectGeometry.GetPartFacesWorld(PartA)) {
        if (Face.Surface === 'Hinge') {
          Candidates.push({ Face, OtherPos: PartB.Position });
        }
      }
      for (const Face of window.ObjectGeometry.GetPartFacesWorld(PartB)) {
        if (Face.Surface === 'Hinge') {
          Candidates.push({ Face, OtherPos: PartA.Position });
        }
      }
      if (Candidates.length > 0) {
        let Best = Candidates[0];
        let BestDistSq = Infinity;
        for (const Entry of Candidates) {
          const TouchPoint = ProjectPointOntoFace(Entry.OtherPos, Entry.Face);
          const Diff = Sub(TouchPoint, Entry.OtherPos);
          const DistSq = Dot(Diff, Diff);
          if (DistSq < BestDistSq) {
            BestDistSq = DistSq;
            Best = { ...Entry, TouchPoint };
          }
        }
        return {
          Pivot: Best.TouchPoint || [...Best.Face.Center],
          Axis: Normalize(Best.Face.Normal)
        };
      }
    }

    const Pivot = Scale(Add(PartA.Position, PartB.Position), 0.5);
    const Delta = Sub(PartB.Position, PartA.Position);
    const Axis = Normalize(Delta, [0, 0, 1]);
    return { Pivot, Axis };
  }

  function RefreshDynamicFrames() {
    for (const Constraint of Constraints) {
      const { BodyA, BodyB } = Constraint;
      const DynA = BodyA.Cluster || BodyA;
      const DynB = BodyB.Cluster || BodyB;
      Constraint.DynA = DynA;
      Constraint.DynB = DynB;
      Constraint.Active = DynA !== DynB && (DynA.InvMass > 0 || DynB.InvMass > 0);
      if (!Constraint.Active) {
        continue;
      }

      const HasClusterFrameA = Boolean(BodyA.Cluster && BodyA.ClusterOffset && BodyA.ClusterLocalMatrix);
      const HasClusterFrameB = Boolean(BodyB.Cluster && BodyB.ClusterOffset && BodyB.ClusterLocalMatrix);

      Constraint.AnchorInDynA = HasClusterFrameA
        ? Add(BodyA.ClusterOffset, MulMat3Vec(BodyA.ClusterLocalMatrix, Constraint.LocalAnchorA))
        : Constraint.LocalAnchorA;
      Constraint.AnchorInDynB = HasClusterFrameB
        ? Add(BodyB.ClusterOffset, MulMat3Vec(BodyB.ClusterLocalMatrix, Constraint.LocalAnchorB))
        : Constraint.LocalAnchorB;
      Constraint.AxisInDynA = Normalize(
        HasClusterFrameA
          ? MulMat3Vec(BodyA.ClusterLocalMatrix, Constraint.LocalAxisA)
          : Constraint.LocalAxisA
      );
      Constraint.AxisInDynB = Normalize(
        HasClusterFrameB
          ? MulMat3Vec(BodyB.ClusterLocalMatrix, Constraint.LocalAxisB)
          : Constraint.LocalAxisB
      );
    }
  }

  function Clear() {
    Constraints = [];
    IgnoredPairs = new Map();
    JointCache.clear();
  }

  function BuildConstraints(Items, BodiesByItem) {
    Constraints = [];
    IgnoredPairs = new Map();
    if (!Array.isArray(Items) || !BodiesByItem) {
      return Constraints;
    }

    const ItemsById = new Map();
    for (const Item of Items) {
      if (Item && Item.Id) {
        ItemsById.set(Item.Id, Item);
      }
    }

    for (const Item of Items) {
      if (!IsRotateV(Item)) {
        continue;
      }
      const PartA = ItemsById.get(Item.C0PartId);
      const PartB = ItemsById.get(Item.C1PartId);
      if (!PartA || !PartB || PartA === PartB) {
        continue;
      }
      const BodyA = BodiesByItem.get(PartA);
      const BodyB = BodiesByItem.get(PartB);
      if (!BodyA || !BodyB) {
        continue;
      }

      let Cached = JointCache.get(Item);
      if (!Cached || Cached.BodyA !== BodyA || Cached.BodyB !== BodyB) {
        const { Pivot, Axis } = ResolvePivotAndAxis(PartA, PartB);
        Cached = {
          Joint: Item,
          BodyA,
          BodyB,
          LocalAnchorA: MulMat3TransposeVec(BodyA.Matrix, Sub(Pivot, BodyA.Position)),
          LocalAnchorB: MulMat3TransposeVec(BodyB.Matrix, Sub(Pivot, BodyB.Position)),
          LocalAxisA: Normalize(MulMat3TransposeVec(BodyA.Matrix, Axis)),
          LocalAxisB: Normalize(MulMat3TransposeVec(BodyB.Matrix, Axis))
        };
        JointCache.set(Item, Cached);
      }

      AddIgnoredPair(BodyA, BodyB);
      Constraints.push({ ...Cached });
    }

    RefreshDynamicFrames();
    return Constraints;
  }

  function ApplyLinearImpulse(DynBody, Impulse, Offset, Sign) {
    if (DynBody.InvMass <= 0) {
      return;
    }
    DynBody.Velocity[0] += Sign * Impulse[0] * DynBody.InvMass;
    DynBody.Velocity[1] += Sign * Impulse[1] * DynBody.InvMass;
    DynBody.Velocity[2] += Sign * Impulse[2] * DynBody.InvMass;
    const AngDelta = MulMat3Vec(DynBody.InvInertiaWorld, Cross(Offset, Scale(Impulse, Sign)));
    DynBody.AngularVelocity[0] += AngDelta[0];
    DynBody.AngularVelocity[1] += AngDelta[1];
    DynBody.AngularVelocity[2] += AngDelta[2];
  }

  function ApplyAngularImpulse(DynBody, Torque) {
    if (DynBody.InvMass <= 0) {
      return;
    }
    const AngDelta = MulMat3Vec(DynBody.InvInertiaWorld, Torque);
    DynBody.AngularVelocity[0] += AngDelta[0];
    DynBody.AngularVelocity[1] += AngDelta[1];
    DynBody.AngularVelocity[2] += AngDelta[2];
  }

  function BuildInvK(DynA, DynB, Ra, Rb) {
    const InvMassSum = DynA.InvMass + DynB.InvMass;
    const K = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let Col = 0; Col < 3; Col += 1) {
      const Basis = [Col === 0 ? 1 : 0, Col === 1 ? 1 : 0, Col === 2 ? 1 : 0];
      const AngA = Cross(MulMat3Vec(DynA.InvInertiaWorld, Cross(Ra, Basis)), Ra);
      const AngB = Cross(MulMat3Vec(DynB.InvInertiaWorld, Cross(Rb, Basis)), Rb);
      K[Col] = (Col === 0 ? InvMassSum : 0) + AngA[0] + AngB[0];
      K[3 + Col] = (Col === 1 ? InvMassSum : 0) + AngA[1] + AngB[1];
      K[6 + Col] = (Col === 2 ? InvMassSum : 0) + AngA[2] + AngB[2];
    }
    return InvertMat3(K);
  }

  function BuildInvAng2x2(DynA, DynB, T1, T2) {
    const Sum1 = Add(
      DynA.InvMass > 0 ? MulMat3Vec(DynA.InvInertiaWorld, T1) : [0, 0, 0],
      DynB.InvMass > 0 ? MulMat3Vec(DynB.InvInertiaWorld, T1) : [0, 0, 0]
    );
    const Sum2 = Add(
      DynA.InvMass > 0 ? MulMat3Vec(DynA.InvInertiaWorld, T2) : [0, 0, 0],
      DynB.InvMass > 0 ? MulMat3Vec(DynB.InvInertiaWorld, T2) : [0, 0, 0]
    );
    const K11 = Dot(T1, Sum1);
    const K12 = Dot(T1, Sum2);
    const K22 = Dot(T2, Sum2);
    const Det = K11 * K22 - K12 * K12;
    if (Det <= 1e-10) {
      return null;
    }
    const InvDet = 1 / Det;
    return [K22 * InvDet, -K12 * InvDet, K11 * InvDet];
  }

  // Solve purely velocity-level constraints without Baumgarte velocity bias so hinges never bounce.
  function SolveVelocityConstraints(Iterations = 12) {
    if (Constraints.length === 0) {
      return;
    }

    const Prepared = [];
    for (const Constraint of Constraints) {
      if (!Constraint.Active) {
        continue;
      }
      const { DynA, DynB } = Constraint;
      if (DynA.InvMass + DynB.InvMass <= 0) {
        continue;
      }
      const InactiveA = DynA.Anchored || DynA.Sleeping;
      const InactiveB = DynB.Anchored || DynB.Sleeping;
      if (InactiveA && InactiveB) {
        continue;
      }
      if (!DynA.Anchored) DynA.Sleeping = false;
      if (!DynB.Anchored) DynB.Sleeping = false;

      const Ra = MulMat3Vec(DynA.Matrix, Constraint.AnchorInDynA);
      const Rb = MulMat3Vec(DynB.Matrix, Constraint.AnchorInDynB);
      const InvK = BuildInvK(DynA, DynB, Ra, Rb);

      const AxisA = Normalize(MulMat3Vec(DynA.Matrix, Constraint.AxisInDynA));
      const Ref = Math.abs(AxisA[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      const T1 = Normalize(Cross(AxisA, Ref));
      const T2 = Normalize(Cross(AxisA, T1));
      const InvKAng = BuildInvAng2x2(DynA, DynB, T1, T2);

      Prepared.push({ DynA, DynB, Ra, Rb, InvK, T1, T2, InvKAng });
    }

    if (Prepared.length === 0) {
      return;
    }

    for (let Iter = 0; Iter < Iterations; Iter += 1) {
      const Reverse = Iter % 2 === 1;
      for (let Idx = 0; Idx < Prepared.length; Idx += 1) {
        const Entry = Prepared[Reverse ? Prepared.length - 1 - Idx : Idx];
        const { DynA, DynB, Ra, Rb, InvK, T1, T2, InvKAng } = Entry;

        const Va = Add(DynA.Velocity, Cross(DynA.AngularVelocity, Ra));
        const Vb = Add(DynB.Velocity, Cross(DynB.AngularVelocity, Rb));
        const VRel = Sub(Vb, Va);
        const Impulse = MulMat3Vec(InvK, Scale(VRel, -1));
        ApplyLinearImpulse(DynA, Impulse, Ra, -1);
        ApplyLinearImpulse(DynB, Impulse, Rb, 1);

        // Solve coupled 2x2 angular alignment after linear anchor impulses so axle torque cannot leak yaw velocity.
        if (InvKAng) {
          const WRel = Sub(DynB.AngularVelocity, DynA.AngularVelocity);
          const B1 = -Dot(WRel, T1);
          const B2 = -Dot(WRel, T2);
          const Lambda1 = InvKAng[0] * B1 + InvKAng[1] * B2;
          const Lambda2 = InvKAng[1] * B1 + InvKAng[2] * B2;
          const Torque = Add(Scale(T1, Lambda1), Scale(T2, Lambda2));
          ApplyAngularImpulse(DynA, Scale(Torque, -1));
          ApplyAngularImpulse(DynB, Torque);
        }
      }
    }
  }

  // Project any remaining anchor or axis drift directly onto pose without modifying velocities.
  function SolvePositionConstraints(Iterations = 4, SyncClusterFn = null) {
    if (Constraints.length === 0) {
      return false;
    }

    let AnyCorrected = false;
    const CorrectedClusters = new Set();
    for (let Iter = 0; Iter < Iterations; Iter += 1) {
      let IterCorrected = false;
      for (const Constraint of Constraints) {
        if (!Constraint.Active) {
          continue;
        }
        const { DynA, DynB } = Constraint;
        if (DynA.InvMass + DynB.InvMass <= 0) {
          continue;
        }
        if ((DynA.Anchored || DynA.Sleeping) && (DynB.Anchored || DynB.Sleeping)) {
          continue;
        }

        const Ra = MulMat3Vec(DynA.Matrix, Constraint.AnchorInDynA);
        const Rb = MulMat3Vec(DynB.Matrix, Constraint.AnchorInDynB);
        const Pa = Add(DynA.Position, Ra);
        const Pb = Add(DynB.Position, Rb);
        const Error = Sub(Pb, Pa);
        const ErrLen = Math.hypot(Error[0], Error[1], Error[2]);
        if (ErrLen > 1e-4) {
          const InvK = BuildInvK(DynA, DynB, Ra, Rb);
          const PosImpulse = MulMat3Vec(InvK, Scale(Error, -0.8));
          if (DynA.InvMass > 0) {
            DynA.Position[0] -= PosImpulse[0] * DynA.InvMass;
            DynA.Position[1] -= PosImpulse[1] * DynA.InvMass;
            DynA.Position[2] -= PosImpulse[2] * DynA.InvMass;
            DynA.Matrix = ApplyDeltaRotation(
              DynA.Matrix,
              MulMat3Vec(DynA.InvInertiaWorld, Cross(Ra, Scale(PosImpulse, -1)))
            );
            if (DynA.Members) CorrectedClusters.add(DynA);
          }
          if (DynB.InvMass > 0) {
            DynB.Position[0] += PosImpulse[0] * DynB.InvMass;
            DynB.Position[1] += PosImpulse[1] * DynB.InvMass;
            DynB.Position[2] += PosImpulse[2] * DynB.InvMass;
            DynB.Matrix = ApplyDeltaRotation(
              DynB.Matrix,
              MulMat3Vec(DynB.InvInertiaWorld, Cross(Rb, PosImpulse))
            );
            if (DynB.Members) CorrectedClusters.add(DynB);
          }
          IterCorrected = true;
          AnyCorrected = true;
        }

        const AxisA = Normalize(MulMat3Vec(DynA.Matrix, Constraint.AxisInDynA));
        const AxisB = Normalize(MulMat3Vec(DynB.Matrix, Constraint.AxisInDynB));
        const AngErr = Cross(AxisA, AxisB);
        const AngErrLen = Math.hypot(AngErr[0], AngErr[1], AngErr[2]);
        const DotAB = Math.max(-1, Math.min(1, Dot(AxisA, AxisB)));
        const Angle = Math.atan2(AngErrLen, DotAB);
        if (Angle > 1e-5) {
          const AngVec = AngErrLen > 1e-7
            ? Scale(AngErr, Angle / AngErrLen)
            : Scale(Normalize(Cross(AxisA, Math.abs(AxisA[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), Angle);
          const Ref = Math.abs(AxisA[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
          const T1 = Normalize(Cross(AxisA, Ref));
          const T2 = Normalize(Cross(AxisA, T1));
          const InvKAng = BuildInvAng2x2(DynA, DynB, T1, T2);
          if (InvKAng) {
            const B1 = -Dot(AngVec, T1) * 0.85;
            const B2 = -Dot(AngVec, T2) * 0.85;
            const Lambda1 = InvKAng[0] * B1 + InvKAng[1] * B2;
            const Lambda2 = InvKAng[1] * B1 + InvKAng[2] * B2;
            const Torque = Add(Scale(T1, Lambda1), Scale(T2, Lambda2));
            if (DynA.InvMass > 0) {
              DynA.Matrix = ApplyDeltaRotation(DynA.Matrix, MulMat3Vec(DynA.InvInertiaWorld, Scale(Torque, -1)));
              if (DynA.Members) CorrectedClusters.add(DynA);
            }
            if (DynB.InvMass > 0) {
              DynB.Matrix = ApplyDeltaRotation(DynB.Matrix, MulMat3Vec(DynB.InvInertiaWorld, Torque));
              if (DynB.Members) CorrectedClusters.add(DynB);
            }
            IterCorrected = true;
            AnyCorrected = true;
          }
        }
      }
      if (!IterCorrected) {
        break;
      }
    }

    if (SyncClusterFn) {
      for (const Cluster of CorrectedClusters) {
        SyncClusterFn(Cluster);
      }
    }
    return AnyCorrected;
  }

  function SolveConstraints(_SubDt, Iterations = 12, SyncClusterFn = null) {
    SolveVelocityConstraints(Iterations);
    SolvePositionConstraints(Math.max(2, Math.round(Iterations / 3)), SyncClusterFn);
  }

  window.HingeJoint = {
    IsRotateV,
    Clear,
    BuildConstraints,
    RefreshDynamicFrames,
    ShouldIgnorePair,
    SolveVelocityConstraints,
    SolvePositionConstraints,
    SolveConstraints,
    GetConstraints: () => Constraints
  };
})();
