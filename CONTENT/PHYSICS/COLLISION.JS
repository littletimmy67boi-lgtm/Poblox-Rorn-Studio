(() => {
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const BodyIds = new WeakMap();
  const ContactCache = new Map();
  let NextBodyId = 1;
  let LastContactCount = 0;

  const WedgeTriangles = [
    [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5]],
    [[-0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]],
    [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]],
    [[-0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5]],
    [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, -0.5, 0.5]],
    [[-0.5, 0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]],
    [[-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, 0.5]],
    [[0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, -0.5]]
  ];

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

  function Normalize(V, Fallback = [0, 1, 0]) {
    const Len = Math.hypot(V[0], V[1], V[2]);
    return Len > 1e-8 ? [V[0] / Len, V[1] / Len, V[2] / Len] : Fallback;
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
    const Z = Cross(X, Y);
    return [
      X[0], Y[0], Z[0],
      X[1], Y[1], Z[1],
      X[2], Y[2], Z[2]
    ];
  }

  function GetBodyNumericId(Body) {
    let Id = BodyIds.get(Body);
    if (!Id) {
      Id = NextBodyId++;
      BodyIds.set(Body, Id);
    }
    return Id;
  }

  function GetPairKey(BodyA, BodyB) {
    const IdA = GetBodyNumericId(BodyA);
    const IdB = GetBodyNumericId(BodyB);
    return IdA < IdB ? `${IdA}:${IdB}` : `${IdB}:${IdA}`;
  }

  function ClearCache() {
    ContactCache.clear();
    LastContactCount = 0;
  }

  function CanCollide(Item) {
    return Boolean(Item && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat') && Item.CanCollide !== false);
  }

  function IsUniformSphere(Body) {
    return Body.Shape === 'Ball' &&
      Math.abs(Body.Half[0] - Body.Half[1]) < 1e-4 &&
      Math.abs(Body.Half[0] - Body.Half[2]) < 1e-4;
  }

  function ComputeAABB(Body) {
    const M = Body.Matrix || IdentityMatrix;
    const [Hx, Hy, Hz] = Body.Half;
    if (IsUniformSphere(Body)) {
      const R = Hx;
      return {
        Min: [Body.Position[0] - R, Body.Position[1] - R, Body.Position[2] - R],
        Max: [Body.Position[0] + R, Body.Position[1] + R, Body.Position[2] + R]
      };
    }
    const Ex = Math.abs(M[0]) * Hx + Math.abs(M[1]) * Hy + Math.abs(M[2]) * Hz;
    const Ey = Math.abs(M[3]) * Hx + Math.abs(M[4]) * Hy + Math.abs(M[5]) * Hz;
    const Ez = Math.abs(M[6]) * Hx + Math.abs(M[7]) * Hy + Math.abs(M[8]) * Hz;
    return {
      Min: [Body.Position[0] - Ex, Body.Position[1] - Ey, Body.Position[2] - Ez],
      Max: [Body.Position[0] + Ex, Body.Position[1] + Ey, Body.Position[2] + Ez]
    };
  }

  function OverlapAABB(A, B) {
    return A.Min[0] <= B.Max[0] + 5e-4 && A.Max[0] >= B.Min[0] - 5e-4 &&
      A.Min[1] <= B.Max[1] + 5e-4 && A.Max[1] >= B.Min[1] - 5e-4 &&
      A.Min[2] <= B.Max[2] + 5e-4 && A.Max[2] >= B.Min[2] - 5e-4;
  }

  function CreateHullTemplate(Shape) {
    if (Shape === 'Wedge') {
      const UnitVertices = [
        [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5],
        [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
        [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]
      ];
      const Faces = [
        { Indices: [0, 3, 2, 1], Normal: [0, 0, -1] },
        { Indices: [0, 1, 5, 4], Normal: [0, -1, 0] },
        { Indices: [3, 4, 5, 2], Normal: [0, 1, 1] },
        { Indices: [0, 4, 3], Normal: [-1, 0, 0] },
        { Indices: [1, 2, 5], Normal: [1, 0, 0] }
      ];
      const Edges = [
        [1, 0, 0], [0, 1, 0], [0, 0, 1], [0, -1, 1]
      ];
      return { UnitVertices, Faces, Edges };
    }

    if (Shape === 'Cylinder') {
      const Segments = 20;
      const UnitVertices = [];
      for (const Y of [-0.5, 0.5]) {
        for (let I = 0; I < Segments; I += 1) {
          const Angle = I / Segments * Math.PI * 2;
          UnitVertices.push([Math.cos(Angle) * 0.5, Y, Math.sin(Angle) * 0.5]);
        }
      }
      const Faces = [
        { Indices: Array.from({ length: Segments }, (_, I) => Segments - 1 - I), Normal: [0, -1, 0] },
        { Indices: Array.from({ length: Segments }, (_, I) => Segments + I), Normal: [0, 1, 0] }
      ];
      const Edges = [[0, 1, 0]];
      for (let I = 0; I < Segments; I += 1) {
        const Next = (I + 1) % Segments;
        const Mid = (I + 0.5) / Segments * Math.PI * 2;
        const Cos = Math.cos(Mid);
        const Sin = Math.sin(Mid);
        Faces.push({
          Indices: [I, Segments + I, Segments + Next, Next],
          Normal: [Cos, 0, Sin]
        });
        if (I < Segments / 2) {
          Edges.push([-Sin, 0, Cos]);
        }
      }
      return { UnitVertices, Faces, Edges };
    }

    if (Shape === 'Ball') {
      const Geom = window.PartGeometry?.GetShape?.('Ball');
      if (Geom && Array.isArray(Geom.Vertices) && Array.isArray(Geom.Faces)) {
        const Faces = Geom.Faces.map((Indices) => {
          const A = Geom.Vertices[Indices[0]];
          const B = Geom.Vertices[Indices[1]];
          const C = Geom.Vertices[Indices[2]];
          return {
            Indices,
            Normal: Normalize(Cross(Sub(B, A), Sub(C, A)))
          };
        });
        const Edges = [];
        const EdgeKeys = new Set();
        for (const [Start, End] of Geom.Edges) {
          const Dir = Normalize(Sub(Geom.Vertices[End], Geom.Vertices[Start]));
          const Key = `${Dir[0].toFixed(3)}:${Dir[1].toFixed(3)}:${Dir[2].toFixed(3)}`;
          const NegKey = `${(-Dir[0]).toFixed(3)}:${(-Dir[1]).toFixed(3)}:${(-Dir[2]).toFixed(3)}`;
          if (!EdgeKeys.has(Key) && !EdgeKeys.has(NegKey)) {
            EdgeKeys.add(Key);
            Edges.push(Dir);
          }
        }
        return { UnitVertices: Geom.Vertices, Faces, Edges };
      }
    }

    const UnitVertices = [
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]
    ];
    const Faces = [
      { Indices: [0, 3, 2, 1], Normal: [0, 0, -1] },
      { Indices: [4, 5, 6, 7], Normal: [0, 0, 1] },
      { Indices: [0, 1, 5, 4], Normal: [0, -1, 0] },
      { Indices: [3, 7, 6, 2], Normal: [0, 1, 0] },
      { Indices: [0, 4, 7, 3], Normal: [-1, 0, 0] },
      { Indices: [1, 2, 6, 5], Normal: [1, 0, 0] }
    ];
    const Edges = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    return { UnitVertices, Faces, Edges };
  }

  const HullTemplates = new Map();
  function GetHullTemplate(Shape) {
    if (!HullTemplates.has(Shape)) {
      HullTemplates.set(Shape, CreateHullTemplate(Shape));
    }
    return HullTemplates.get(Shape);
  }

  function BuildWorldHull(Body) {
    if (Body.WorldHull) {
      return Body.WorldHull;
    }
    const Template = GetHullTemplate(Body.Shape);
    const [Sx, Sy, Sz] = Body.Size;
    const M = Body.Matrix;
    const P = Body.Position;
    const Vertices = Template.UnitVertices.map((V) => {
      const Scaled = [V[0] * Sx, V[1] * Sy, V[2] * Sz];
      const Rot = MulMat3Vec(M, Scaled);
      return [Rot[0] + P[0], Rot[1] + P[1], Rot[2] + P[2]];
    });

    const InvSx = Sx > 1e-6 ? 1 / Sx : 1;
    const InvSy = Sy > 1e-6 ? 1 / Sy : 1;
    const InvSz = Sz > 1e-6 ? 1 / Sz : 1;
    const Faces = Template.Faces.map((Face) => {
      const ScaledNormal = [Face.Normal[0] * InvSx, Face.Normal[1] * InvSy, Face.Normal[2] * InvSz];
      const Normal = Normalize(MulMat3Vec(M, ScaledNormal));
      return {
        Indices: Face.Indices,
        Normal
      };
    });

    const Edges = Template.Edges.map((Dir) =>
      Normalize(MulMat3Vec(M, [Dir[0] * Sx, Dir[1] * Sy, Dir[2] * Sz]))
    );

    const UniqueAxes = [];
    for (const Face of Faces) {
      if (!UniqueAxes.some((Axis) => Math.abs(Dot(Axis, Face.Normal)) > 0.9995)) {
        UniqueAxes.push(Face.Normal);
      }
    }

    const EdgeSegments = [];
    const SeenEdges = new Set();
    for (const Face of Faces) {
      const Count = Face.Indices.length;
      for (let I = 0; I < Count; I += 1) {
        const IdxA = Face.Indices[I];
        const IdxB = Face.Indices[(I + 1) % Count];
        const Key = IdxA < IdxB ? `${IdxA}:${IdxB}` : `${IdxB}:${IdxA}`;
        if (SeenEdges.has(Key)) {
          continue;
        }
        SeenEdges.add(Key);
        const A = Vertices[IdxA];
        const B = Vertices[IdxB];
        const Dir = Normalize(Sub(B, A), null);
        if (Dir) {
          EdgeSegments.push({ IdxA, IdxB, A, B, Dir });
        }
      }
    }

    Body.WorldHull = { Vertices, Faces, Edges, UniqueAxes, EdgeSegments };
    return Body.WorldHull;
  }

  function ClosestPointOnTriangle(P, A, B, C) {
    const AB = Sub(B, A);
    const AC = Sub(C, A);
    const AP = Sub(P, A);
    const D1 = Dot(AB, AP);
    const D2 = Dot(AC, AP);
    if (D1 <= 0 && D2 <= 0) {
      return A;
    }
    const BP = Sub(P, B);
    const D3 = Dot(AB, BP);
    const D4 = Dot(AC, BP);
    if (D3 >= 0 && D4 <= D3) {
      return B;
    }
    const VC = D1 * D4 - D3 * D2;
    if (VC <= 0 && D1 >= 0 && D3 <= 0) {
      const V = D1 / (D1 - D3);
      return Add(A, Scale(AB, V));
    }
    const CP = Sub(P, C);
    const D5 = Dot(AB, CP);
    const D6 = Dot(AC, CP);
    if (D6 >= 0 && D5 <= D6) {
      return C;
    }
    const VB = D5 * D2 - D1 * D6;
    if (VB <= 0 && D2 >= 0 && D6 <= 0) {
      const W = D2 / (D2 - D6);
      return Add(A, Scale(AC, W));
    }
    const VA = D3 * D6 - D5 * D4;
    if (VA <= 0 && (D4 - D3) >= 0 && (D5 - D6) >= 0) {
      const W = (D4 - D3) / ((D4 - D3) + (D5 - D6));
      return Add(B, Scale(Sub(C, B), W));
    }
    const Denom = 1 / (VA + VB + VC);
    const V = VB * Denom;
    const W = VC * Denom;
    return Add(A, Add(Scale(AB, V), Scale(AC, W)));
  }

  function DetectSphereVsSphere(A, B) {
    const Ra = A.Half[0];
    const Rb = B.Half[0];
    const Delta = Sub(B.Position, A.Position);
    const Dist = Math.hypot(Delta[0], Delta[1], Delta[2]);
    const RadiusSum = Ra + Rb;
    if (Dist >= RadiusSum) {
      return null;
    }
    const Normal = Dist > 1e-6 ? Scale(Delta, 1 / Dist) : [0, 1, 0];
    const Depth = RadiusSum - Dist;
    const Contact = Add(A.Position, Scale(Normal, Ra - Depth * 0.5));
    return {
      BodyA: A,
      BodyB: B,
      Normal,
      Depth,
      Points: [{ Position: Contact, Depth, NormalImpulse: 0, TangentImpulse: [0, 0, 0], PosImpulse: 0 }]
    };
  }

  function DetectSphereVsShape(Sphere, Other, FlipNormal) {
    const Radius = Sphere.Half[0];
    const LocalPos = MulMat3TransposeVec(Other.Matrix, Sub(Sphere.Position, Other.Position));
    const [Hx, Hy, Hz] = Other.Half;
    let ClosestLocal = null;
    let NormalLocal = null;
    let Depth = 0;

    if (Other.Shape === 'Cylinder') {
      const ClampedY = Math.max(-Hy, Math.min(Hy, LocalPos[1]));
      const Rx = Math.max(1e-5, Hx);
      const Rz = Math.max(1e-5, Hz);
      const Nx = LocalPos[0] / Rx;
      const Nz = LocalPos[2] / Rz;
      const EllipSq = Nx * Nx + Nz * Nz;
      let Cx = LocalPos[0];
      let Cz = LocalPos[2];
      if (EllipSq > 1) {
        const Inv = 1 / Math.sqrt(EllipSq);
        Cx *= Inv;
        Cz *= Inv;
      }
      ClosestLocal = [Cx, ClampedY, Cz];
      const Diff = Sub(LocalPos, ClosestLocal);
      const Dist = Math.hypot(Diff[0], Diff[1], Diff[2]);
      if (Dist >= Radius) {
        return null;
      }
      if (Dist > 1e-6) {
        NormalLocal = Scale(Diff, 1 / Dist);
        Depth = Radius - Dist;
      } else {
        const CapPen = Hy - Math.abs(LocalPos[1]);
        const RadDist = Math.sqrt(EllipSq);
        const RadPen = (1 - RadDist) * Math.min(Rx, Rz);
        if (CapPen <= RadPen) {
          const Sy = LocalPos[1] >= 0 ? 1 : -1;
          NormalLocal = [0, Sy, 0];
          ClosestLocal = [LocalPos[0], Sy * Hy, LocalPos[2]];
          Depth = Radius + CapPen;
        } else {
          NormalLocal = RadDist > 1e-6 ? Normalize([LocalPos[0] / (Rx * Rx), 0, LocalPos[2] / (Rz * Rz)]) : [1, 0, 0];
          const Inv = RadDist > 1e-6 ? 1 / RadDist : 0;
          ClosestLocal = [LocalPos[0] * Inv, LocalPos[1], LocalPos[2] * Inv];
          Depth = Radius + RadPen;
        }
      }
    } else if (Other.Shape === 'Wedge') {
      const [Sx, Sy, Sz] = Other.Size;
      const SlopeLen = Math.hypot(Sz, Sy);
      const SlopeN = [0, Sz / SlopeLen, Sy / SlopeLen];
      const Planes = [
        { N: [-1, 0, 0], D: -LocalPos[0] - Hx, P: [-Hx, LocalPos[1], LocalPos[2]] },
        { N: [1, 0, 0], D: LocalPos[0] - Hx, P: [Hx, LocalPos[1], LocalPos[2]] },
        { N: [0, -1, 0], D: -LocalPos[1] - Hy, P: [LocalPos[0], -Hy, LocalPos[2]] },
        { N: [0, 0, -1], D: -LocalPos[2] - Hz, P: [LocalPos[0], LocalPos[1], -Hz] },
        { N: SlopeN, D: Dot(LocalPos, SlopeN), P: Sub(LocalPos, Scale(SlopeN, Dot(LocalPos, SlopeN))) }
      ];
      const Inside = Planes.every((Plane) => Plane.D <= 0);
      if (Inside) {
        let BestPlane = Planes[0];
        for (const Plane of Planes) {
          if (Plane.D > BestPlane.D) {
            BestPlane = Plane;
          }
        }
        NormalLocal = BestPlane.N;
        ClosestLocal = BestPlane.P;
        Depth = Radius - BestPlane.D;
      } else {
        let BestDistSq = Infinity;
        for (const Tri of WedgeTriangles) {
          const A = [Tri[0][0] * Sx, Tri[0][1] * Sy, Tri[0][2] * Sz];
          const B = [Tri[1][0] * Sx, Tri[1][1] * Sy, Tri[1][2] * Sz];
          const C = [Tri[2][0] * Sx, Tri[2][1] * Sy, Tri[2][2] * Sz];
          const Candidate = ClosestPointOnTriangle(LocalPos, A, B, C);
          const Diff = Sub(LocalPos, Candidate);
          const DistSq = Dot(Diff, Diff);
          if (DistSq < BestDistSq) {
            BestDistSq = DistSq;
            ClosestLocal = Candidate;
          }
        }
        const Dist = Math.sqrt(BestDistSq);
        if (Dist >= Radius) {
          return null;
        }
        NormalLocal = Dist > 1e-6 ? Scale(Sub(LocalPos, ClosestLocal), 1 / Dist) : [0, 1, 0];
        Depth = Radius - Dist;
      }
    } else {
      ClosestLocal = [
        Math.max(-Hx, Math.min(Hx, LocalPos[0])),
        Math.max(-Hy, Math.min(Hy, LocalPos[1])),
        Math.max(-Hz, Math.min(Hz, LocalPos[2]))
      ];
      const Diff = Sub(LocalPos, ClosestLocal);
      const Dist = Math.hypot(Diff[0], Diff[1], Diff[2]);
      if (Dist >= Radius) {
        return null;
      }
      if (Dist > 1e-6) {
        NormalLocal = Scale(Diff, 1 / Dist);
        Depth = Radius - Dist;
      } else {
        const PenX = Hx - Math.abs(LocalPos[0]);
        const PenY = Hy - Math.abs(LocalPos[1]);
        const PenZ = Hz - Math.abs(LocalPos[2]);
        if (PenY <= PenX && PenY <= PenZ) {
          const Sy = LocalPos[1] >= 0 ? 1 : -1;
          NormalLocal = [0, Sy, 0];
          ClosestLocal = [LocalPos[0], Sy * Hy, LocalPos[2]];
          Depth = Radius + PenY;
        } else if (PenX <= PenZ) {
          const Sx = LocalPos[0] >= 0 ? 1 : -1;
          NormalLocal = [Sx, 0, 0];
          ClosestLocal = [Sx * Hx, LocalPos[1], LocalPos[2]];
          Depth = Radius + PenX;
        } else {
          const Sz = LocalPos[2] >= 0 ? 1 : -1;
          NormalLocal = [0, 0, Sz];
          ClosestLocal = [LocalPos[0], LocalPos[1], Sz * Hz];
          Depth = Radius + PenZ;
        }
      }
    }

    const WorldNormal = Normalize(MulMat3Vec(Other.Matrix, NormalLocal));
    const WorldClosest = Add(Other.Position, MulMat3Vec(Other.Matrix, ClosestLocal));
    const Normal = FlipNormal ? WorldNormal : Scale(WorldNormal, -1);
    return {
      BodyA: FlipNormal ? Other : Sphere,
      BodyB: FlipNormal ? Sphere : Other,
      Normal,
      Depth,
      Points: [{ Position: WorldClosest, Depth, NormalImpulse: 0, TangentImpulse: [0, 0, 0], PosImpulse: 0 }]
    };
  }

  function ProjectVertices(Vertices, Axis) {
    let Min = Infinity;
    let Max = -Infinity;
    for (const V of Vertices) {
      const Proj = Dot(V, Axis);
      if (Proj < Min) {
        Min = Proj;
      }
      if (Proj > Max) {
        Max = Proj;
      }
    }
    return { Min, Max };
  }

  function ClipPolygonAgainstPlane(Poly, PlaneNormal, PlaneOffset) {
    if (Poly.length === 0) {
      return Poly;
    }
    const Output = [];
    for (let I = 0; I < Poly.length; I += 1) {
      const Curr = Poly[I];
      const Prev = Poly[(I + Poly.length - 1) % Poly.length];
      const CurrDist = Dot(Curr, PlaneNormal) - PlaneOffset;
      const PrevDist = Dot(Prev, PlaneNormal) - PlaneOffset;
      if (CurrDist <= 1e-5) {
        if (PrevDist > 1e-5) {
          const T = PrevDist / (PrevDist - CurrDist);
          Output.push(Add(Prev, Scale(Sub(Curr, Prev), T)));
        }
        Output.push(Curr);
      } else if (PrevDist <= 1e-5) {
        const T = PrevDist / (PrevDist - CurrDist);
        Output.push(Add(Prev, Scale(Sub(Curr, Prev), T)));
      }
    }
    return Output;
  }

  function DedupeCandidates(Candidates) {
    const Unique = [];
    for (const Cand of Candidates) {
      const Existing = Unique.find((Item) => {
        const D = Sub(Item.Pos, Cand.Pos);
        return Dot(D, D) < 1e-6;
      });
      if (Existing) {
        if (Cand.Pen > Existing.Pen) {
          Existing.Pen = Cand.Pen;
        }
      } else {
        Unique.push(Cand);
      }
    }
    return Unique;
  }

  function ReduceManifoldPoints(Points, RefNormal) {
    if (Points.length <= 4) {
      return Points;
    }
    let Deepest = Points[0];
    for (const Pt of Points) {
      if (Pt.Pen > Deepest.Pen) {
        Deepest = Pt;
      }
    }
    let P1 = Points[0];
    let MaxDist = -1;
    for (const Pt of Points) {
      const D = Sub(Pt.Pos, Deepest.Pos);
      const Dist = Dot(D, D);
      if (Dist > MaxDist) {
        MaxDist = Dist;
        P1 = Pt;
      }
    }
    let P2 = P1;
    let MaxArea = -1;
    const E0 = Sub(P1.Pos, Deepest.Pos);
    for (const Pt of Points) {
      const Area = Math.abs(Dot(Cross(E0, Sub(Pt.Pos, Deepest.Pos)), RefNormal));
      if (Area > MaxArea) {
        MaxArea = Area;
        P2 = Pt;
      }
    }
    let P3 = P2;
    let MaxNegArea = -1;
    for (const Pt of Points) {
      const Area = Dot(Cross(E0, Sub(Pt.Pos, Deepest.Pos)), RefNormal);
      const Neg = Math.max(-Area, Math.abs(Dot(Sub(Pt.Pos, P2.Pos), Sub(Pt.Pos, P2.Pos))) * 0.01);
      if (Pt !== Deepest && Pt !== P1 && Pt !== P2 && Neg > MaxNegArea) {
        MaxNegArea = Neg;
        P3 = Pt;
      }
    }
    const Selected = [];
    for (const Pt of [Deepest, P1, P2, P3]) {
      if (!Selected.includes(Pt)) {
        Selected.push(Pt);
      }
    }
    return Selected;
  }

  function ClosestPointOnSegment(P, A, B) {
    const AB = Sub(B, A);
    const LenSq = Dot(AB, AB);
    if (LenSq <= 1e-12) {
      return A;
    }
    const T = Math.max(0, Math.min(1, Dot(Sub(P, A), AB) / LenSq));
    return Add(A, Scale(AB, T));
  }

  function ClosestPointsSegments(P0, P1, Q0, Q1) {
    const D1 = Sub(P1, P0);
    const D2 = Sub(Q1, Q0);
    const R = Sub(P0, Q0);
    const A = Dot(D1, D1);
    const E = Dot(D2, D2);
    const F = Dot(D2, R);
    let S = 0;
    let T = 0;

    if (A <= 1e-10 && E <= 1e-10) {
      return { PointA: P0, PointB: Q0, Midpoint: Scale(Add(P0, Q0), 0.5), DistSq: Dot(R, R) };
    }
    if (A <= 1e-10) {
      T = Math.max(0, Math.min(1, F / E));
    } else {
      const C = Dot(D1, R);
      if (E <= 1e-10) {
        S = Math.max(0, Math.min(1, -C / A));
      } else {
        const B = Dot(D1, D2);
        const Denom = A * E - B * B;
        S = Denom > 1e-10 ? Math.max(0, Math.min(1, (B * F - C * E) / Denom)) : 0;
        T = (B * S + F) / E;
        if (T < 0) {
          T = 0;
          S = Math.max(0, Math.min(1, -C / A));
        } else if (T > 1) {
          T = 1;
          S = Math.max(0, Math.min(1, (B - C) / A));
        }
      }
    }

    const PointA = Add(P0, Scale(D1, S));
    const PointB = Add(Q0, Scale(D2, T));
    const Diff = Sub(PointA, PointB);
    return {
      PointA,
      PointB,
      Midpoint: Scale(Add(PointA, PointB), 0.5),
      DistSq: Dot(Diff, Diff)
    };
  }

  function ClipSegmentAgainstPlane(Seg, PlaneNormal, PlaneOffset) {
    if (Seg.length < 2) {
      return Seg;
    }
    const [A, B] = Seg;
    const Da = Dot(A, PlaneNormal) - PlaneOffset;
    const Db = Dot(B, PlaneNormal) - PlaneOffset;
    if (Da > 1e-5 && Db > 1e-5) {
      return [];
    }
    if (Da <= 1e-5 && Db <= 1e-5) {
      return [A, B];
    }
    const T = Da / (Da - Db);
    const Hit = Add(A, Scale(Sub(B, A), T));
    return Da <= 1e-5 ? [A, Hit] : [Hit, B];
  }

  function IsUniformCylinder(Body) {
    return Body.Shape === 'Cylinder' && Math.abs(Body.Half[0] - Body.Half[2]) < 1e-4;
  }

  function ClosestPointOnCapDisk(Point, CapCenter, Axis, Radius) {
    const Rel = Sub(Point, CapCenter);
    let Rad = Sub(Rel, Scale(Axis, Dot(Rel, Axis)));
    const RadSq = Dot(Rad, Rad);
    if (RadSq > Radius * Radius) {
      Rad = Scale(Rad, Radius / Math.sqrt(RadSq));
    }
    return Add(CapCenter, Rad);
  }

  function DetectRoundCylinderVsConvex(Cyl, Other, FlipNormal) {
    const M = Cyl.Matrix;
    const Axis = Normalize([M[1], M[4], M[7]]);
    const Hy = Cyl.Half[1];
    const R = (Cyl.Half[0] + Cyl.Half[2]) * 0.5;
    const CylPos = Cyl.Position;
    const OtherHull = BuildWorldHull(Other);
    const CenterDelta = Sub(Other.Position, CylPos);

    let BestOverlap = Infinity;
    let BestNormal = null;
    let BestType = null;

    const TestAxis = (RawAxis, Type, EdgeBiasLimit = Infinity) => {
      let U = Normalize(RawAxis, null);
      if (!U) {
        return true;
      }
      if (Dot(U, CenterDelta) < 0) {
        U = Scale(U, -1);
      }
      const DA = Dot(Axis, U);
      const CylHalf = Hy * Math.abs(DA) + R * Math.sqrt(Math.max(0, 1 - DA * DA));
      const CylCenterProj = Dot(CylPos, U);
      const OtherProj = ProjectVertices(OtherHull.Vertices, U);
      const Overlap = Math.min(CylCenterProj + CylHalf, OtherProj.Max) -
        Math.max(CylCenterProj - CylHalf, OtherProj.Min);
      if (Overlap < -5e-4) {
        return false;
      }
      if (Overlap < EdgeBiasLimit && Overlap < BestOverlap) {
        BestOverlap = Overlap;
        BestNormal = U;
        BestType = Type;
      }
      return true;
    };

    for (const AxisOther of OtherHull.UniqueAxes) {
      if (!TestAxis(AxisOther, 'FaceOther')) {
        return null;
      }
    }
    if (!TestAxis(Axis, 'CapCyl')) {
      return null;
    }

    const EdgeLimit = BestOverlap * 0.98;
    for (const V of OtherHull.Vertices) {
      const Rel = Sub(V, CylPos);
      const Radial = Sub(Rel, Scale(Axis, Dot(Rel, Axis)));
      if (!TestAxis(Radial, 'BarrelRadial', EdgeLimit)) {
        return null;
      }
    }

    for (const Edge of OtherHull.EdgeSegments) {
      if (!TestAxis(Cross(Axis, Edge.Dir), 'BarrelEdge', EdgeLimit)) {
        return null;
      }
    }

    const CapNeg = Add(CylPos, Scale(Axis, -Hy));
    const CapPos = Add(CylPos, Scale(Axis, Hy));
    for (const CapCenter of [CapNeg, CapPos]) {
      for (const Edge of OtherHull.EdgeSegments) {
        let Q = ClosestPointOnSegment(CapCenter, Edge.A, Edge.B);
        let DiskPt = CapCenter;
        for (let Pass = 0; Pass < 4; Pass += 1) {
          DiskPt = ClosestPointOnCapDisk(Q, CapCenter, Axis, R);
          Q = ClosestPointOnSegment(DiskPt, Edge.A, Edge.B);
        }
        const Diff = Sub(Q, DiskPt);
        if (Dot(Diff, Diff) > 1e-8 && !TestAxis(Diff, 'RimEdge', EdgeLimit)) {
          return null;
        }
      }
    }

    if (!BestNormal) {
      return null;
    }

    const NormalOut = BestNormal;
    const DA = Dot(NormalOut, Axis);
    const DAAbs = Math.abs(DA);
    const RadVec = Sub(NormalOut, Scale(Axis, DA));
    const RadLen = Math.hypot(RadVec[0], RadVec[1], RadVec[2]);
    const RadDir = RadLen > 1e-6
      ? Scale(RadVec, 1 / RadLen)
      : Normalize(Cross(Axis, Math.abs(Axis[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));

    let RawCandidates = [];
    if (DAAbs > 0.96) {
      const CapSign = DA >= 0 ? 1 : -1;
      const CapCenter = Add(CylPos, Scale(Axis, CapSign * Hy));
      const Ref = Math.abs(Axis[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      const U = Normalize(Cross(Axis, Ref));
      const V = Cross(Axis, U);
      let Poly = [];
      for (let I = 0; I < 8; I += 1) {
        const Angle = (I / 8) * Math.PI * 2;
        Poly.push(Add(CapCenter, Add(Scale(U, Math.cos(Angle) * R), Scale(V, Math.sin(Angle) * R))));
      }
      let IncFace = OtherHull.Faces[0];
      let BestDot = Infinity;
      for (const Face of OtherHull.Faces) {
        const D = Dot(Face.Normal, NormalOut);
        if (D < BestDot) {
          BestDot = D;
          IncFace = Face;
        }
      }
      const RefVerts = IncFace.Indices.map((Idx) => OtherHull.Vertices[Idx]);
      const RefOffset = Dot(RefVerts[0], IncFace.Normal);
      for (let I = 0; I < RefVerts.length; I += 1) {
        const A = RefVerts[I];
        const B = RefVerts[(I + 1) % RefVerts.length];
        const SideOut = Normalize(Cross(Sub(B, A), IncFace.Normal));
        if (Dot(Sub(Other.Position, A), SideOut) > 0) {
          for (let K = 0; K < 3; K += 1) {
            SideOut[K] = -SideOut[K];
          }
        }
        Poly = ClipPolygonAgainstPlane(Poly, SideOut, Dot(A, SideOut));
        if (Poly.length === 0) {
          break;
        }
      }
      for (const Pt of Poly) {
        const SignedDist = Dot(Pt, IncFace.Normal) - RefOffset;
        if (SignedDist <= 0.004) {
          const Pen = Math.max(0, -SignedDist);
          RawCandidates.push({ Pos: Add(Pt, Scale(IncFace.Normal, Pen * 0.5)), Pen });
        }
      }
    } else {
      const CylRim = Add(CylPos, Scale(RadDir, R));
      const SegNeg = Add(CylRim, Scale(Axis, -Hy));
      const SegPos = Add(CylRim, Scale(Axis, Hy));

      let OppFace = OtherHull.Faces[0];
      let MinOppDot = Infinity;
      for (const Face of OtherHull.Faces) {
        const D = Dot(Face.Normal, NormalOut);
        if (D < MinOppDot) {
          MinOppDot = D;
          OppFace = Face;
        }
      }

      if (MinOppDot < -0.94) {
        const RefVerts = OppFace.Indices.map((Idx) => OtherHull.Vertices[Idx]);
        const RefOffset = Dot(RefVerts[0], OppFace.Normal);
        let Seg = [SegNeg, SegPos];
        for (let I = 0; I < RefVerts.length; I += 1) {
          const A = RefVerts[I];
          const B = RefVerts[(I + 1) % RefVerts.length];
          const SideOut = Normalize(Cross(Sub(B, A), OppFace.Normal));
          if (Dot(Sub(Other.Position, A), SideOut) > 0) {
            for (let K = 0; K < 3; K += 1) {
              SideOut[K] = -SideOut[K];
            }
          }
          Seg = ClipSegmentAgainstPlane(Seg, SideOut, Dot(A, SideOut));
          if (Seg.length < 2) {
            break;
          }
        }
        for (const Pt of Seg) {
          const SignedDist = Dot(Pt, OppFace.Normal) - RefOffset;
          if (SignedDist <= 0.004) {
            const Pen = Math.max(0, -SignedDist);
            RawCandidates.push({ Pos: Add(Pt, Scale(OppFace.Normal, Pen * 0.5)), Pen });
          }
        }
      }

      if (RawCandidates.length === 0) {
        if (DAAbs > 0.25) {
          const RimPt = Add(CylRim, Scale(Axis, DA >= 0 ? Hy : -Hy));
          RawCandidates.push({ Pos: Add(RimPt, Scale(NormalOut, -BestOverlap * 0.5)), Pen: BestOverlap });
        } else {
          let MinOtherProj = Infinity;
          for (const V of OtherHull.Vertices) {
            const P = Dot(V, NormalOut);
            if (P < MinOtherProj) {
              MinOtherProj = P;
            }
          }
          const SupportEdges = OtherHull.EdgeSegments.filter((Edge) =>
            Dot(Edge.A, NormalOut) <= MinOtherProj + 0.015 &&
            Dot(Edge.B, NormalOut) <= MinOtherProj + 0.015
          );
          if (SupportEdges.length > 0) {
            let BestEdge = SupportEdges[0];
            let BestCp = ClosestPointsSegments(SegNeg, SegPos, BestEdge.A, BestEdge.B);
            for (let I = 1; I < SupportEdges.length; I += 1) {
              const Cp = ClosestPointsSegments(SegNeg, SegPos, SupportEdges[I].A, SupportEdges[I].B);
              if (Cp.DistSq < BestCp.DistSq) {
                BestCp = Cp;
                BestEdge = SupportEdges[I];
              }
            }
            if (Math.abs(Dot(BestEdge.Dir, Axis)) > 0.985) {
              const Ta = Dot(Sub(BestEdge.A, CylRim), Axis);
              const Tb = Dot(Sub(BestEdge.B, CylRim), Axis);
              const TMin = Math.max(-Hy, Math.min(Ta, Tb));
              const TMax = Math.min(Hy, Math.max(Ta, Tb));
              if (TMax - TMin > 1e-4) {
                const P0 = Add(CylRim, Scale(Axis, TMin));
                const P1 = Add(CylRim, Scale(Axis, TMax));
                RawCandidates.push({ Pos: Add(P0, Scale(NormalOut, -BestOverlap * 0.5)), Pen: BestOverlap });
                RawCandidates.push({ Pos: Add(P1, Scale(NormalOut, -BestOverlap * 0.5)), Pen: BestOverlap });
              }
            }
            if (RawCandidates.length === 0) {
              RawCandidates.push({ Pos: BestCp.Midpoint, Pen: BestOverlap });
            }
          }
        }
      }
    }

    if (RawCandidates.length === 0) {
      const RimPt = Add(CylPos, Add(Scale(Axis, DA >= 0 ? Hy : -Hy), Scale(RadDir, R)));
      RawCandidates.push({ Pos: Add(RimPt, Scale(NormalOut, -BestOverlap * 0.5)), Pen: BestOverlap });
    }

    const Normal = FlipNormal ? Scale(NormalOut, -1) : NormalOut;
    const Unique = DedupeCandidates(RawCandidates);
    const Reduced = ReduceManifoldPoints(Unique, Normal);
    return {
      BodyA: FlipNormal ? Other : Cyl,
      BodyB: FlipNormal ? Cyl : Other,
      Normal,
      Depth: Math.max(0, BestOverlap),
      Gap: Math.max(0, -BestOverlap),
      Points: Reduced.map(({ Pos, Pen }) => ({
        Position: Pos,
        Depth: Pen,
        NormalImpulse: 0,
        TangentImpulse: [0, 0, 0],
        PosImpulse: 0
      }))
    };
  }

  function ClosestEdgeMidpoint(HullA, HullB, Normal) {
    let MaxA = -Infinity;
    for (const V of HullA.Vertices) {
      const Proj = Dot(V, Normal);
      if (Proj > MaxA) {
        MaxA = Proj;
      }
    }
    let MinB = Infinity;
    for (const V of HullB.Vertices) {
      const Proj = Dot(V, Normal);
      if (Proj < MinB) {
        MinB = Proj;
      }
    }

    const SupportSetA = new Set();
    const SupportVertsA = [];
    for (let I = 0; I < HullA.Vertices.length; I += 1) {
      if (Dot(HullA.Vertices[I], Normal) >= MaxA - 1e-3) {
        SupportSetA.add(I);
        SupportVertsA.push(HullA.Vertices[I]);
      }
    }
    const SupportSetB = new Set();
    const SupportVertsB = [];
    for (let I = 0; I < HullB.Vertices.length; I += 1) {
      if (Dot(HullB.Vertices[I], Normal) <= MinB + 1e-3) {
        SupportSetB.add(I);
        SupportVertsB.push(HullB.Vertices[I]);
      }
    }

    const EdgesA = HullA.EdgeSegments.filter((E) => SupportSetA.has(E.IdxA) && SupportSetA.has(E.IdxB));
    const EdgesB = HullB.EdgeSegments.filter((E) => SupportSetB.has(E.IdxA) && SupportSetB.has(E.IdxB));

    if (EdgesA.length > 0 && EdgesB.length > 0) {
      let BestCp = ClosestPointsSegments(EdgesA[0].A, EdgesA[0].B, EdgesB[0].A, EdgesB[0].B);
      for (const EA of EdgesA) {
        for (const EB of EdgesB) {
          const Cp = ClosestPointsSegments(EA.A, EA.B, EB.A, EB.B);
          if (Cp.DistSq < BestCp.DistSq) {
            BestCp = Cp;
          }
        }
      }
      return BestCp.Midpoint;
    }

    const Avg = (List) => {
      const Sum = [0, 0, 0];
      for (const V of List) {
        Sum[0] += V[0];
        Sum[1] += V[1];
        Sum[2] += V[2];
      }
      return Scale(Sum, 1 / Math.max(1, List.length));
    };

    const AvgA = Avg(SupportVertsA);
    const AvgB = Avg(SupportVertsB);
    if (EdgesA.length > 0) {
      let BestPt = ClosestPointOnSegment(AvgB, EdgesA[0].A, EdgesA[0].B);
      let BestDistSq = Infinity;
      for (const EA of EdgesA) {
        const Pt = ClosestPointOnSegment(AvgB, EA.A, EA.B);
        const D = Sub(Pt, AvgB);
        const DistSq = Dot(D, D);
        if (DistSq < BestDistSq) {
          BestDistSq = DistSq;
          BestPt = Pt;
        }
      }
      return Scale(Add(BestPt, AvgB), 0.5);
    }
    if (EdgesB.length > 0) {
      let BestPt = ClosestPointOnSegment(AvgA, EdgesB[0].A, EdgesB[0].B);
      let BestDistSq = Infinity;
      for (const EB of EdgesB) {
        const Pt = ClosestPointOnSegment(AvgA, EB.A, EB.B);
        const D = Sub(Pt, AvgA);
        const DistSq = Dot(D, D);
        if (DistSq < BestDistSq) {
          BestDistSq = DistSq;
          BestPt = Pt;
        }
      }
      return Scale(Add(AvgA, BestPt), 0.5);
    }
    return Scale(Add(AvgA, AvgB), 0.5);
  }

  function BuildFaceManifold(RefBody, RefHull, IncHull, RefAxis, FlipIncNormal) {
    let RefFace = RefHull.Faces[0];
    let BestRefDot = -Infinity;
    for (const Face of RefHull.Faces) {
      const D = Dot(Face.Normal, RefAxis);
      if (D > BestRefDot) {
        BestRefDot = D;
        RefFace = Face;
      }
    }

    let IncFace = IncHull.Faces[0];
    let BestIncDot = Infinity;
    for (const Face of IncHull.Faces) {
      const D = Dot(Face.Normal, RefFace.Normal);
      if (D < BestIncDot) {
        BestIncDot = D;
        IncFace = Face;
      }
    }

    let Poly = IncFace.Indices.map((Idx) => IncHull.Vertices[Idx]);
    const RefVerts = RefFace.Indices.map((Idx) => RefHull.Vertices[Idx]);
    const RefPlaneOffset = Dot(RefVerts[0], RefFace.Normal);

    for (let I = 0; I < RefVerts.length; I += 1) {
      const A = RefVerts[I];
      const B = RefVerts[(I + 1) % RefVerts.length];
      const EdgeDir = Sub(B, A);
      const SideOutNormal = Normalize(Cross(EdgeDir, RefFace.Normal));
      if (Dot(Sub(RefBody.Position, A), SideOutNormal) > 0) {
        for (let K = 0; K < 3; K += 1) {
          SideOutNormal[K] = -SideOutNormal[K];
        }
      }
      Poly = ClipPolygonAgainstPlane(Poly, SideOutNormal, Dot(A, SideOutNormal));
      if (Poly.length === 0) {
        break;
      }
    }

    const RawCandidates = [];
    for (const Pt of Poly) {
      const SignedDist = Dot(Pt, RefFace.Normal) - RefPlaneOffset;
      if (SignedDist <= 0.002) {
        const Pen = Math.max(0, -SignedDist);
        const OnSurface = Add(Pt, Scale(RefFace.Normal, Pen * 0.5));
        RawCandidates.push({ Pos: OnSurface, Pen });
      }
    }

    const Candidates = DedupeCandidates(RawCandidates);
    if (Candidates.length === 0) {
      let DeepestPt = IncHull.Vertices[0];
      let MinD = Infinity;
      for (const V of IncHull.Vertices) {
        const D = Dot(V, RefFace.Normal);
        if (D < MinD) {
          MinD = D;
          DeepestPt = V;
        }
      }
      const Pen = Math.max(0, RefPlaneOffset - MinD);
      return [{ Position: DeepestPt, Depth: Pen, NormalImpulse: 0, TangentImpulse: [0, 0, 0], PosImpulse: 0 }];
    }

    const Reduced = ReduceManifoldPoints(Candidates, FlipIncNormal ? Scale(RefFace.Normal, -1) : RefFace.Normal);
    return Reduced.map(({ Pos, Pen }) => ({
      Position: Pos,
      Depth: Pen,
      NormalImpulse: 0,
      TangentImpulse: [0, 0, 0],
      PosImpulse: 0
    }));
  }

  function BuildBoxFaceCorners(Pos, Axes, Half, AxisIdx, Sign) {
    const UIdx = (AxisIdx + 1) % 3;
    const VIdx = (AxisIdx + 2) % 3;
    const N = Scale(Axes[AxisIdx], Sign * Half[AxisIdx]);
    const U = Scale(Axes[UIdx], Half[UIdx]);
    const V = Scale(Axes[VIdx], Half[VIdx]);
    const Center = Add(Pos, N);
    const Corners = [
      Add(Center, Add(Scale(U, -1), Scale(V, -1))),
      Add(Center, Add(U, Scale(V, -1))),
      Add(Center, Add(U, V)),
      Add(Center, Add(Scale(U, -1), V))
    ];
    return Sign < 0 ? [Corners[0], Corners[3], Corners[2], Corners[1]] : Corners;
  }

  function BuildBoxFaceManifold(RefPos, RefAxes, RefHalf, RefAxisIdx, RefSign, IncPos, IncAxes, IncHalf, FlipIncNormal) {
    const RefNormal = Scale(RefAxes[RefAxisIdx], RefSign);
    let IncIdx = 0;
    let IncSign = 1;
    let MinDot = Infinity;
    for (let I = 0; I < 3; I += 1) {
      const D = Dot(IncAxes[I], RefNormal);
      if (D < MinDot) {
        MinDot = D;
        IncIdx = I;
        IncSign = 1;
      }
      if (-D < MinDot) {
        MinDot = -D;
        IncIdx = I;
        IncSign = -1;
      }
    }

    let Poly = BuildBoxFaceCorners(IncPos, IncAxes, IncHalf, IncIdx, IncSign);
    const RefCenter = Add(RefPos, Scale(RefNormal, RefHalf[RefAxisIdx]));
    const RefPlaneOffset = Dot(RefCenter, RefNormal);
    const UIdx = (RefAxisIdx + 1) % 3;
    const VIdx = (RefAxisIdx + 2) % 3;

    for (const [AxisIdx, HalfExt] of [[UIdx, RefHalf[UIdx]], [VIdx, RefHalf[VIdx]]]) {
      const Axis = RefAxes[AxisIdx];
      const CenterProj = Dot(RefPos, Axis);
      Poly = ClipPolygonAgainstPlane(Poly, Axis, CenterProj + HalfExt);
      if (Poly.length === 0) break;
      Poly = ClipPolygonAgainstPlane(Poly, Scale(Axis, -1), -CenterProj + HalfExt);
      if (Poly.length === 0) break;
    }

    const RawCandidates = [];
    for (const Pt of Poly) {
      const SignedDist = Dot(Pt, RefNormal) - RefPlaneOffset;
      if (SignedDist <= 0.002) {
        const Pen = Math.max(0, -SignedDist);
        RawCandidates.push({ Pos: Add(Pt, Scale(RefNormal, Pen * 0.5)), Pen });
      }
    }

    const Candidates = DedupeCandidates(RawCandidates);
    if (Candidates.length === 0) {
      const Center = Add(IncPos, Scale(IncAxes[IncIdx], IncSign * IncHalf[IncIdx]));
      const Pen = Math.max(0, RefPlaneOffset - Dot(Center, RefNormal));
      return [{ Position: Center, Depth: Pen, NormalImpulse: 0, TangentImpulse: [0, 0, 0], PosImpulse: 0 }];
    }

    const Reduced = ReduceManifoldPoints(Candidates, FlipIncNormal ? Scale(RefNormal, -1) : RefNormal);
    return Reduced.map(({ Pos, Pen }) => ({
      Position: Pos,
      Depth: Pen,
      NormalImpulse: 0,
      TangentImpulse: [0, 0, 0],
      PosImpulse: 0
    }));
  }

  function DetectBoxVsBox(BodyA, BodyB) {
    const MA = BodyA.Matrix;
    const MB = BodyB.Matrix;
    const AxesA = [
      [MA[0], MA[3], MA[6]],
      [MA[1], MA[4], MA[7]],
      [MA[2], MA[5], MA[8]]
    ];
    const AxesB = [
      [MB[0], MB[3], MB[6]],
      [MB[1], MB[4], MB[7]],
      [MB[2], MB[5], MB[8]]
    ];
    const HA = BodyA.Half;
    const HB = BodyB.Half;
    const Delta = Sub(BodyB.Position, BodyA.Position);

    let BestOverlap = Infinity;
    let BestNormal = null;
    let BestType = null;
    let BestIdx = 0;

    const ProjectBox = (Axes, H, Axis) =>
      H[0] * Math.abs(Dot(Axes[0], Axis)) +
      H[1] * Math.abs(Dot(Axes[1], Axis)) +
      H[2] * Math.abs(Dot(Axes[2], Axis));

    for (let I = 0; I < 3; I += 1) {
      const Axis = AxesA[I];
      const Dist = Dot(Delta, Axis);
      const Overlap = HA[I] + ProjectBox(AxesB, HB, Axis) - Math.abs(Dist);
      if (Overlap < -5e-4) return null;
      if (Overlap < BestOverlap) {
        BestOverlap = Overlap;
        BestNormal = Dist < 0 ? Scale(Axis, -1) : Axis;
        BestType = 'FaceA';
        BestIdx = I;
      }
    }

    for (let I = 0; I < 3; I += 1) {
      const Axis = AxesB[I];
      const Dist = Dot(Delta, Axis);
      const Overlap = ProjectBox(AxesA, HA, Axis) + HB[I] - Math.abs(Dist);
      if (Overlap < -5e-4) return null;
      if (Overlap < BestOverlap) {
        BestOverlap = Overlap;
        BestNormal = Dist < 0 ? Scale(Axis, -1) : Axis;
        BestType = 'FaceB';
        BestIdx = I;
      }
    }

    const BestFaceOverlap = BestOverlap;
    let BestEdgeA = -1;
    let BestEdgeB = -1;
    for (let I = 0; I < 3; I += 1) {
      for (let J = 0; J < 3; J += 1) {
        const CrossAxis = Cross(AxesA[I], AxesB[J]);
        const LenSq = Dot(CrossAxis, CrossAxis);
        if (LenSq < 1e-5) continue;
        const InvLen = 1 / Math.sqrt(LenSq);
        let Axis = [CrossAxis[0] * InvLen, CrossAxis[1] * InvLen, CrossAxis[2] * InvLen];
        if (Dot(Delta, Axis) < 0) {
          Axis = Scale(Axis, -1);
        }
        const Overlap = ProjectBox(AxesA, HA, Axis) + ProjectBox(AxesB, HB, Axis) - Math.abs(Dot(Delta, Axis));
        if (Overlap < -5e-4) return null;
        if (Overlap < BestFaceOverlap * 0.96 && Overlap < BestOverlap) {
          BestOverlap = Overlap;
          BestNormal = Axis;
          BestType = 'Edge';
          BestEdgeA = I;
          BestEdgeB = J;
        }
      }
    }

    let Points;
    if (BestType === 'FaceA') {
      const Sign = Dot(BestNormal, AxesA[BestIdx]) >= 0 ? 1 : -1;
      Points = BuildBoxFaceManifold(BodyA.Position, AxesA, HA, BestIdx, Sign, BodyB.Position, AxesB, HB, false);
    } else if (BestType === 'FaceB') {
      const InvNormal = Scale(BestNormal, -1);
      const Sign = Dot(InvNormal, AxesB[BestIdx]) >= 0 ? 1 : -1;
      Points = BuildBoxFaceManifold(BodyB.Position, AxesB, HB, BestIdx, Sign, BodyA.Position, AxesA, HA, true);
    } else {
      const SupportPoint = (Pos, Axes, H, Dir) => {
        let P = [...Pos];
        for (let K = 0; K < 3; K += 1) {
          const S = Dot(Axes[K], Dir) >= 0 ? H[K] : -H[K];
          P = Add(P, Scale(Axes[K], S));
        }
        return P;
      };
      const PA = SupportPoint(BodyA.Position, AxesA, HA, BestNormal);
      const PB = SupportPoint(BodyB.Position, AxesB, HB, Scale(BestNormal, -1));
      const EdgeDirA = AxesA[BestEdgeA];
      const EdgeDirB = AxesB[BestEdgeB];
      const D1 = Dot(EdgeDirA, EdgeDirB);
      const R = Sub(PA, PB);
      const AProj = Dot(EdgeDirA, R);
      const BProj = Dot(EdgeDirB, R);
      const Denom = 1 - D1 * D1;
      let Mid;
      if (Denom > 1e-5) {
        const TA = Math.max(-HA[BestEdgeA], Math.min(HA[BestEdgeA], (D1 * BProj - AProj) / Denom));
        const TB = Math.max(-HB[BestEdgeB], Math.min(HB[BestEdgeB], (BProj - D1 * AProj) / Denom));
        Mid = Scale(Add(Add(PA, Scale(EdgeDirA, TA)), Add(PB, Scale(EdgeDirB, TB))), 0.5);
      } else {
        Mid = Scale(Add(PA, PB), 0.5);
      }
      Points = [{
        Position: Mid,
        Depth: BestOverlap,
        NormalImpulse: 0,
        TangentImpulse: [0, 0, 0],
        PosImpulse: 0
      }];
    }

    return {
      BodyA,
      BodyB,
      Normal: BestNormal,
      Depth: Math.max(0, BestOverlap),
      Gap: Math.max(0, -BestOverlap),
      Points
    };
  }

  function DetectConvexSAT(BodyA, BodyB) {
    if (BodyA.Shape === 'Block' && BodyB.Shape === 'Block') {
      return DetectBoxVsBox(BodyA, BodyB);
    }
    const HullA = BuildWorldHull(BodyA);
    const HullB = BuildWorldHull(BodyB);
    const CenterDelta = Sub(BodyB.Position, BodyA.Position);

    let BestOverlap = Infinity;
    let BestNormal = null;
    let BestType = null;

    const TestAxis = (RawAxis, Type, Bias = 1) => {
      let Axis = Normalize(RawAxis, null);
      if (!Axis) {
        return true;
      }
      if (Dot(Axis, CenterDelta) < 0) {
        Axis = Scale(Axis, -1);
      }
      const ProjA = ProjectVertices(HullA.Vertices, Axis);
      const ProjB = ProjectVertices(HullB.Vertices, Axis);
      const Overlap = Math.min(ProjA.Max, ProjB.Max) - Math.max(ProjA.Min, ProjB.Min);
      if (Overlap < -5e-4) {
        return false;
      }
      if (Overlap * Bias < BestOverlap) {
        BestOverlap = Overlap;
        BestNormal = Axis;
        BestType = Type;
      }
      return true;
    };

    for (const Axis of HullA.UniqueAxes) {
      if (!TestAxis(Axis, 'FaceA', 1)) {
        return null;
      }
    }
    for (const Axis of HullB.UniqueAxes) {
      if (!TestAxis(Axis, 'FaceB', 1)) {
        return null;
      }
    }

    const BestFaceOverlap = BestOverlap;
    for (const EdgeA of HullA.Edges) {
      for (const EdgeB of HullB.Edges) {
        const CrossAxis = Cross(EdgeA, EdgeB);
        if (Dot(CrossAxis, CrossAxis) < 1e-5) {
          continue;
        }
        let Axis = Normalize(CrossAxis);
        if (Dot(Axis, CenterDelta) < 0) {
          Axis = Scale(Axis, -1);
        }
        const ProjA = ProjectVertices(HullA.Vertices, Axis);
        const ProjB = ProjectVertices(HullB.Vertices, Axis);
        const Overlap = Math.min(ProjA.Max, ProjB.Max) - Math.max(ProjA.Min, ProjB.Min);
        if (Overlap < -5e-4) {
          return null;
        }
        if (Overlap < BestFaceOverlap * 0.96 && Overlap < BestOverlap) {
          BestOverlap = Overlap;
          BestNormal = Axis;
          BestType = 'Edge';
        }
      }
    }

    if (!BestNormal) {
      return null;
    }

    let Points;
    if (BestType === 'FaceA') {
      Points = BuildFaceManifold(BodyA, HullA, HullB, BestNormal, false);
    } else if (BestType === 'FaceB') {
      Points = BuildFaceManifold(BodyB, HullB, HullA, Scale(BestNormal, -1), true);
    } else {
      Points = [{
        Position: ClosestEdgeMidpoint(HullA, HullB, BestNormal),
        Depth: BestOverlap,
        NormalImpulse: 0,
        TangentImpulse: [0, 0, 0],
        PosImpulse: 0
      }];
    }

    return {
      BodyA,
      BodyB,
      Normal: BestNormal,
      Depth: Math.max(0, BestOverlap),
      Gap: Math.max(0, -BestOverlap),
      Points
    };
  }

  function IsBodyAnchored(Body) {
    return Boolean(Body.Cluster ? Body.Cluster.Anchored : Body.Anchored);
  }

  function IsBodySleeping(Body) {
    const Dyn = Body.Cluster || Body;
    return Boolean(Dyn.Anchored || Dyn.Sleeping);
  }

  function WakeBody(Body) {
    if (!Body) {
      return;
    }
    const Dyn = Body.Cluster || Body;
    if (!Dyn.Anchored && Dyn.Sleeping) {
      Dyn.Sleeping = false;
      Dyn.SleepTimer = 0;
    }
  }

  function GetDynamicBody(Body) {
    return Body.Cluster || Body;
  }

  function SyncClusterPositions(Cluster) {
    if (!Cluster || Cluster.Anchored || !Array.isArray(Cluster.Members)) {
      return;
    }
    const A = Cluster.Matrix;
    const Cp = Cluster.Position;
    const A0 = A[0], A1 = A[1], A2 = A[2];
    const A3 = A[3], A4 = A[4], A5 = A[5];
    const A6 = A[6], A7 = A[7], A8 = A[8];

    for (const Member of Cluster.Members) {
      const Co = Member.ClusterOffset;
      Member.Position[0] = Cp[0] + A0 * Co[0] + A1 * Co[1] + A2 * Co[2];
      Member.Position[1] = Cp[1] + A3 * Co[0] + A4 * Co[1] + A5 * Co[2];
      Member.Position[2] = Cp[2] + A6 * Co[0] + A7 * Co[1] + A8 * Co[2];
      const B = Member.ClusterLocalMatrix;
      if (B) {
        if (!Member.Matrix) {
          Member.Matrix = new Array(9);
        }
        const M = Member.Matrix;
        M[0] = A0 * B[0] + A1 * B[3] + A2 * B[6];
        M[1] = A0 * B[1] + A1 * B[4] + A2 * B[7];
        M[2] = A0 * B[2] + A1 * B[5] + A2 * B[8];
        M[3] = A3 * B[0] + A4 * B[3] + A5 * B[6];
        M[4] = A3 * B[1] + A4 * B[4] + A5 * B[7];
        M[5] = A3 * B[2] + A4 * B[5] + A5 * B[8];
        M[6] = A6 * B[0] + A7 * B[3] + A8 * B[6];
        M[7] = A6 * B[1] + A7 * B[4] + A8 * B[7];
        M[8] = A6 * B[2] + A7 * B[5] + A8 * B[8];
      }
    }
  }

  function DetectContact(BodyA, BodyB) {
    if (!BodyA.CanCollide || !BodyB.CanCollide) {
      return null;
    }
    if (BodyA.Cluster && BodyA.Cluster === BodyB.Cluster) {
      return null;
    }
    if (IsBodyAnchored(BodyA) && IsBodyAnchored(BodyB)) {
      return null;
    }
    if (!OverlapAABB(BodyA, BodyB)) {
      return null;
    }

    const SphereA = IsUniformSphere(BodyA);
    const SphereB = IsUniformSphere(BodyB);
    if (SphereA && SphereB) {
      return DetectSphereVsSphere(BodyA, BodyB);
    }
    if (SphereA) {
      return DetectSphereVsShape(BodyA, BodyB, false);
    }
    if (SphereB) {
      return DetectSphereVsShape(BodyB, BodyA, true);
    }
    const RoundCylA = IsUniformCylinder(BodyA);
    const RoundCylB = IsUniformCylinder(BodyB);
    if (RoundCylA && (BodyB.Shape === 'Block' || BodyB.Shape === 'Wedge')) {
      return DetectRoundCylinderVsConvex(BodyA, BodyB, false);
    }
    if (RoundCylB && (BodyA.Shape === 'Block' || BodyA.Shape === 'Wedge')) {
      return DetectRoundCylinderVsConvex(BodyB, BodyA, true);
    }
    return DetectConvexSAT(BodyA, BodyB);
  }

  function ApplyImpulseScalar(Body, Ix, Iy, Iz, Rx, Ry, Rz) {
    if (Body.InvMass <= 0) {
      return;
    }
    const InvM = Body.InvMass;
    Body.Velocity[0] += Ix * InvM;
    Body.Velocity[1] += Iy * InvM;
    Body.Velocity[2] += Iz * InvM;
    const Tx = Ry * Iz - Rz * Iy;
    const Ty = Rz * Ix - Rx * Iz;
    const Tz = Rx * Iy - Ry * Ix;
    const I = Body.InvInertiaWorld;
    Body.AngularVelocity[0] += I[0] * Tx + I[1] * Ty + I[2] * Tz;
    Body.AngularVelocity[1] += I[3] * Tx + I[4] * Ty + I[5] * Tz;
    Body.AngularVelocity[2] += I[6] * Tx + I[7] * Ty + I[8] * Tz;
  }

  function ApplyWarmStartAndWake(Contacts) {
    const SeenPairs = new Set();

    for (const Manifold of Contacts) {
      const PairKey = GetPairKey(Manifold.BodyA, Manifold.BodyB);
      SeenPairs.add(PairKey);
      Manifold.PairKey = PairKey;

      const DynA = GetDynamicBody(Manifold.BodyA);
      const DynB = GetDynamicBody(Manifold.BodyB);
      const { Normal, Points } = Manifold;
      const Nx = Normal[0], Ny = Normal[1], Nz = Normal[2];

      const Cached = ContactCache.get(PairKey);
      const CanWarm = Boolean(Cached &&
        (Cached.Normal[0] * Nx + Cached.Normal[1] * Ny + Cached.Normal[2] * Nz) > 0.92 &&
        Cached.DynA === DynA && Cached.DynB === DynB);

      const Wa = DynA.AngularVelocity;
      const Wb = DynB.AngularVelocity;
      let MaxImpact = 0;
      for (const Pt of Points) {
        const P = Pt.Position;
        const Rax = P[0] - DynA.Position[0];
        const Ray = P[1] - DynA.Position[1];
        const Raz = P[2] - DynA.Position[2];
        const Rbx = P[0] - DynB.Position[0];
        const Rby = P[1] - DynB.Position[1];
        const Rbz = P[2] - DynB.Position[2];

        const Rvx = (DynB.Velocity[0] + Wb[1] * Rbz - Wb[2] * Rby) - (DynA.Velocity[0] + Wa[1] * Raz - Wa[2] * Ray);
        const Rvy = (DynB.Velocity[1] + Wb[2] * Rbx - Wb[0] * Rbz) - (DynA.Velocity[1] + Wa[2] * Rax - Wa[0] * Raz);
        const Rvz = (DynB.Velocity[2] + Wb[0] * Rby - Wb[1] * Rbx) - (DynA.Velocity[2] + Wa[0] * Ray - Wa[1] * Rax);

        const Vn = Rvx * Nx + Rvy * Ny + Rvz * Nz;
        const Speed = Math.hypot(Rvx, Rvy, Rvz);
        if (Speed > MaxImpact) {
          MaxImpact = Speed;
        }
        Pt.Restitution = 0;

        if (CanWarm) {
          let BestMatch = null;
          let BestDistSq = 0.08 * 0.08;
          for (const PrevPt of Cached.Points) {
            const Dx = P[0] - PrevPt.Position[0];
            const Dy = P[1] - PrevPt.Position[1];
            const Dz = P[2] - PrevPt.Position[2];
            const DistSq = Dx * Dx + Dy * Dy + Dz * Dz;
            if (DistSq < BestDistSq) {
              BestDistSq = DistSq;
              BestMatch = PrevPt;
            }
          }
          if (BestMatch) {
            Pt.NormalImpulse = BestMatch.NormalImpulse * 0.99;
            Pt.TangentImpulse[0] = BestMatch.TangentImpulse[0] * 0.99;
            Pt.TangentImpulse[1] = BestMatch.TangentImpulse[1] * 0.99;
            Pt.TangentImpulse[2] = BestMatch.TangentImpulse[2] * 0.99;
          }
        }
      }

      if ((DynA.Sleeping !== DynB.Sleeping) && (MaxImpact > 0.05 || Manifold.Depth > 0.004)) {
        WakeBody(DynA);
        WakeBody(DynB);
      }
    }

    for (const [Key, Prev] of ContactCache.entries()) {
      if (SeenPairs.has(Key)) {
        continue;
      }
      const SleepA = Prev.DynA.Anchored || Prev.DynA.Sleeping;
      const SleepB = Prev.DynB.Anchored || Prev.DynB.Sleeping;
      if (SleepA && SleepB) {
        continue;
      }
      if (Math.abs(Prev.Normal[1]) > 0.4 || Prev.MaxNormalImpulse > 0.02) {
        WakeBody(Prev.DynA);
        WakeBody(Prev.DynB);
      }
      ContactCache.delete(Key);
    }

    for (const Manifold of Contacts) {
      const DynA = GetDynamicBody(Manifold.BodyA);
      const DynB = GetDynamicBody(Manifold.BodyB);
      const ActiveA = !DynA.Sleeping && !DynA.Anchored;
      const ActiveB = !DynB.Sleeping && !DynB.Anchored;
      if (!ActiveA && !ActiveB) {
        continue;
      }
      const { Normal, Points } = Manifold;
      const Nx = Normal[0], Ny = Normal[1], Nz = Normal[2];
      for (const Pt of Points) {
        const T = Pt.TangentImpulse;
        if (Pt.NormalImpulse <= 0 && (T[0] * T[0] + T[1] * T[1] + T[2] * T[2]) <= 0) {
          continue;
        }
        const P = Pt.Position;
        const Ix = Nx * Pt.NormalImpulse + T[0];
        const Iy = Ny * Pt.NormalImpulse + T[1];
        const Iz = Nz * Pt.NormalImpulse + T[2];
        if (ActiveA) {
          ApplyImpulseScalar(
            DynA, -Ix, -Iy, -Iz,
            P[0] - DynA.Position[0], P[1] - DynA.Position[1], P[2] - DynA.Position[2]
          );
        }
        if (ActiveB) {
          ApplyImpulseScalar(
            DynB, Ix, Iy, Iz,
            P[0] - DynB.Position[0], P[1] - DynB.Position[1], P[2] - DynB.Position[2]
          );
        }
      }
    }
  }

  function StoreContactCache(Contacts) {
    for (const Manifold of Contacts) {
      if (!Manifold.PairKey) {
        continue;
      }
      let MaxNormalImpulse = 0;
      const CachedPoints = Manifold.Points.map((Pt) => {
        if (Pt.NormalImpulse > MaxNormalImpulse) {
          MaxNormalImpulse = Pt.NormalImpulse;
        }
        return {
          Position: [...Pt.Position],
          NormalImpulse: Pt.NormalImpulse,
          TangentImpulse: [...Pt.TangentImpulse]
        };
      });
      ContactCache.set(Manifold.PairKey, {
        DynA: GetDynamicBody(Manifold.BodyA),
        DynB: GetDynamicBody(Manifold.BodyB),
        Normal: [...Manifold.Normal],
        MaxNormalImpulse,
        Points: CachedPoints
      });
    }
  }

  const ZeroMat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  function BuildSupportLevels(Contacts) {
    const SupportLevel = new Map();
    const Edges = [];

    for (const Manifold of Contacts) {
      const DynA = GetDynamicBody(Manifold.BodyA);
      const DynB = GetDynamicBody(Manifold.BodyB);
      if (DynA.Anchored || DynA.Sleeping) SupportLevel.set(DynA, 0);
      if (DynB.Anchored || DynB.Sleeping) SupportLevel.set(DynB, 0);

      if (Manifold.Normal[1] >= 0.55) {
        Edges.push([DynA, DynB]);
      } else if (Manifold.Normal[1] <= -0.55) {
        Edges.push([DynB, DynA]);
      }
    }

    for (let Pass = 0; Pass < 12; Pass += 1) {
      let Updated = false;
      for (const [Lower, Upper] of Edges) {
        if (!SupportLevel.has(Lower)) {
          continue;
        }
        const NextLevel = SupportLevel.get(Lower) + 1;
        const PrevLevel = SupportLevel.get(Upper);
        if (PrevLevel === undefined || NextLevel < PrevLevel) {
          SupportLevel.set(Upper, NextLevel);
          Updated = true;
        }
      }
      if (!Updated) {
        break;
      }
    }

    return SupportLevel;
  }

  function GetContactSupportDirection(Manifold, SupportLevel) {
    const DynA = GetDynamicBody(Manifold.BodyA);
    const DynB = GetDynamicBody(Manifold.BodyB);
    const LevelA = SupportLevel.get(DynA);
    const LevelB = SupportLevel.get(DynB);
    if (Manifold.Normal[1] >= 0.55 && LevelA !== undefined && (LevelB === undefined || LevelA < LevelB)) {
      return 1;
    }
    if (Manifold.Normal[1] <= -0.55 && LevelB !== undefined && (LevelA === undefined || LevelB < LevelA)) {
      return -1;
    }
    return 0;
  }

  function ResolveContacts(_Bodies, Contacts, Iterations = 24, Options = null) {
    if (!Array.isArray(Contacts) || Contacts.length === 0) {
      ApplyWarmStartAndWake([]);
      return;
    }

    const SupportLevel = BuildSupportLevels(Contacts);
    Contacts.sort((A, B) => {
      const DynAA = GetDynamicBody(A.BodyA);
      const DynAB = GetDynamicBody(A.BodyB);
      const DynBA = GetDynamicBody(B.BodyA);
      const DynBB = GetDynamicBody(B.BodyB);
      const LevelA = Math.min(SupportLevel.get(DynAA) ?? 999, SupportLevel.get(DynAB) ?? 999);
      const LevelB = Math.min(SupportLevel.get(DynBA) ?? 999, SupportLevel.get(DynBB) ?? 999);
      if (LevelA !== LevelB) {
        return LevelA - LevelB;
      }
      const MinYA = Math.min(DynAA.Position[1], DynAB.Position[1]);
      const MinYB = Math.min(DynBA.Position[1], DynBB.Position[1]);
      return MinYA - MinYB;
    });

    ApplyWarmStartAndWake(Contacts);

    const Friction = 0.85;
    const DynamicSet = new Set();
    const InitPositions = new Map();

    for (const Manifold of Contacts) {
      const DynA = GetDynamicBody(Manifold.BodyA);
      const DynB = GetDynamicBody(Manifold.BodyB);
      if (!InitPositions.has(DynA)) {
        InitPositions.set(DynA, [...DynA.Position]);
      }
      if (!InitPositions.has(DynB)) {
        InitPositions.set(DynB, [...DynB.Position]);
      }
      if (DynA.InvMass > 0 && !DynA.Sleeping) {
        DynamicSet.add(DynA);
      }
      if (DynB.InvMass > 0 && !DynB.Sleeping) {
        DynamicSet.add(DynB);
      }
    }

    const SolveManifoldVelocity = (Manifold, ReversePoints, ForceLowerFixed, UseRestitution) => {
      const DynA = GetDynamicBody(Manifold.BodyA);
      const DynB = GetDynamicBody(Manifold.BodyB);
      let ActiveA = !DynA.Anchored && !DynA.Sleeping && DynA.InvMass > 0;
      let ActiveB = !DynB.Anchored && !DynB.Sleeping && DynB.InvMass > 0;
      if (ForceLowerFixed) {
        const SupportDir = GetContactSupportDirection(Manifold, SupportLevel);
        if (SupportDir === 1 && ActiveB) {
          ActiveA = false;
        } else if (SupportDir === -1 && ActiveA) {
          ActiveB = false;
        } else {
          return;
        }
      }
      if (!ActiveA && !ActiveB) {
        return;
      }

      const InvMassA = ActiveA ? DynA.InvMass : 0;
      const InvMassB = ActiveB ? DynB.InvMass : 0;
      const Ia = ActiveA ? DynA.InvInertiaWorld : ZeroMat3;
      const Ib = ActiveB ? DynB.InvInertiaWorld : ZeroMat3;
      const InvMassSum = InvMassA + InvMassB;
      if (InvMassSum <= 0) {
        return;
      }

      const { Normal, Points } = Manifold;
      const Nx = Normal[0], Ny = Normal[1], Nz = Normal[2];
      const Va = DynA.Velocity;
      const Wa = DynA.AngularVelocity;
      const Vb = DynB.Velocity;
      const Wb = DynB.AngularVelocity;

      for (let PIdx = 0; PIdx < Points.length; PIdx += 1) {
        const Pt = Points[ReversePoints ? Points.length - 1 - PIdx : PIdx];
        const P = Pt.Position;
        const Rax = P[0] - DynA.Position[0];
        const Ray = P[1] - DynA.Position[1];
        const Raz = P[2] - DynA.Position[2];
        const Rbx = P[0] - DynB.Position[0];
        const Rby = P[1] - DynB.Position[1];
        const Rbz = P[2] - DynB.Position[2];

        const Rvx = (Vb[0] + Wb[1] * Rbz - Wb[2] * Rby) - (Va[0] + Wa[1] * Raz - Wa[2] * Ray);
        const Rvy = (Vb[1] + Wb[2] * Rbx - Wb[0] * Rbz) - (Va[1] + Wa[2] * Rax - Wa[0] * Raz);
        const Rvz = (Vb[2] + Wb[0] * Rby - Wb[1] * Rbx) - (Va[2] + Wa[0] * Ray - Wa[1] * Rax);
        const Vn = Rvx * Nx + Rvy * Ny + Rvz * Nz;

        let KAng = 0;
        if (ActiveA) {
          const Rnx = Ray * Nz - Raz * Ny;
          const Rny = Raz * Nx - Rax * Nz;
          const Rnz = Rax * Ny - Ray * Nx;
          const Ax = Ia[0] * Rnx + Ia[1] * Rny + Ia[2] * Rnz;
          const Ay = Ia[3] * Rnx + Ia[4] * Rny + Ia[5] * Rnz;
          const Az = Ia[6] * Rnx + Ia[7] * Rny + Ia[8] * Rnz;
          const Cx = Ay * Raz - Az * Ray;
          const Cy = Az * Rax - Ax * Raz;
          const Cz = Ax * Ray - Ay * Rax;
          KAng += Cx * Nx + Cy * Ny + Cz * Nz;
        }
        if (ActiveB) {
          const Rnx = Rby * Nz - Rbz * Ny;
          const Rny = Rbz * Nx - Rbx * Nz;
          const Rnz = Rbx * Ny - Rby * Nx;
          const Bx = Ib[0] * Rnx + Ib[1] * Rny + Ib[2] * Rnz;
          const By = Ib[3] * Rnx + Ib[4] * Rny + Ib[5] * Rnz;
          const Bz = Ib[6] * Rnx + Ib[7] * Rny + Ib[8] * Rnz;
          const Cx = By * Rbz - Bz * Rby;
          const Cy = Bz * Rbx - Bx * Rbz;
          const Cz = Bx * Rby - By * Rbx;
          KAng += Cx * Nx + Cy * Ny + Cz * Nz;
        }

        const KNormal = InvMassSum + KAng;
        if (KNormal > 1e-8) {
          const Restitution = UseRestitution ? Pt.Restitution : 0;
          const SubDt = Options?.SubDt || 0;
          const TargetVn = (Manifold.Gap > 0 && SubDt > 0) ? -(Manifold.Gap / SubDt) : 0;
          const RelVn = Vn - TargetVn;
          const RawJn = -(RelVn < 0 ? 1 + Restitution : 1) * RelVn / KNormal;
          if (ForceLowerFixed) {
            if (RawJn > 0) {
              const Ix = Nx * RawJn, Iy = Ny * RawJn, Iz = Nz * RawJn;
              if (ActiveA) ApplyImpulseScalar(DynA, -Ix, -Iy, -Iz, Rax, Ray, Raz);
              if (ActiveB) ApplyImpulseScalar(DynB, Ix, Iy, Iz, Rbx, Rby, Rbz);
            }
          } else {
            const PrevJn = Pt.NormalImpulse;
            Pt.NormalImpulse = Math.max(0, PrevJn + RawJn);
            const DeltaJn = Pt.NormalImpulse - PrevJn;
            if (DeltaJn !== 0) {
              const Ix = Nx * DeltaJn, Iy = Ny * DeltaJn, Iz = Nz * DeltaJn;
              if (ActiveA) ApplyImpulseScalar(DynA, -Ix, -Iy, -Iz, Rax, Ray, Raz);
              if (ActiveB) ApplyImpulseScalar(DynB, Ix, Iy, Iz, Rbx, Rby, Rbz);
            }
          }
        }

        if (!ForceLowerFixed && Pt.NormalImpulse > 0) {
          const Avx = (Vb[0] + Wb[1] * Rbz - Wb[2] * Rby) - (Va[0] + Wa[1] * Raz - Wa[2] * Ray);
          const Avy = (Vb[1] + Wb[2] * Rbx - Wb[0] * Rbz) - (Va[1] + Wa[2] * Rax - Wa[0] * Raz);
          const Avz = (Vb[2] + Wb[0] * Rby - Wb[1] * Rbx) - (Va[2] + Wa[0] * Ray - Wa[1] * Rax);
          const VnAfter = Avx * Nx + Avy * Ny + Avz * Nz;
          const RawTx = Avx - Nx * VnAfter;
          const RawTy = Avy - Ny * VnAfter;
          const RawTz = Avz - Nz * VnAfter;
          const TangentLen = Math.hypot(RawTx, RawTy, RawTz);
          if (TangentLen > 1e-6) {
            const InvLen = 1 / TangentLen;
            const Tx = RawTx * InvLen;
            const Ty = RawTy * InvLen;
            const Tz = RawTz * InvLen;

            let KTanAng = 0;
            if (ActiveA) {
              const Rtx = Ray * Tz - Raz * Ty;
              const Rty = Raz * Tx - Rax * Tz;
              const Rtz = Rax * Ty - Ray * Tx;
              const Ax = Ia[0] * Rtx + Ia[1] * Rty + Ia[2] * Rtz;
              const Ay = Ia[3] * Rtx + Ia[4] * Rty + Ia[5] * Rtz;
              const Az = Ia[6] * Rtx + Ia[7] * Rty + Ia[8] * Rtz;
              const Cx = Ay * Raz - Az * Ray;
              const Cy = Az * Rax - Ax * Raz;
              const Cz = Ax * Ray - Ay * Rax;
              KTanAng += Cx * Tx + Cy * Ty + Cz * Tz;
            }
            if (ActiveB) {
              const Rtx = Rby * Tz - Rbz * Ty;
              const Rty = Rbz * Tx - Rbx * Tz;
              const Rtz = Rbx * Ty - Rby * Tx;
              const Bx = Ib[0] * Rtx + Ib[1] * Rty + Ib[2] * Rtz;
              const By = Ib[3] * Rtx + Ib[4] * Rty + Ib[5] * Rtz;
              const Bz = Ib[6] * Rtx + Ib[7] * Rty + Ib[8] * Rtz;
              const Cx = By * Rbz - Bz * Rby;
              const Cy = Bz * Rbx - Bx * Rbz;
              const Cz = Bx * Rby - By * Rbx;
              KTanAng += Cx * Tx + Cy * Ty + Cz * Tz;
            }

            const KTangent = InvMassSum + KTanAng;
            if (KTangent > 1e-8) {
              const Jt = -(Avx * Tx + Avy * Ty + Avz * Tz) / KTangent;
              const MaxFriction = Friction * Pt.NormalImpulse;
              const PrevTan = Pt.TangentImpulse;
              let NextTx = PrevTan[0] + Tx * Jt;
              let NextTy = PrevTan[1] + Ty * Jt;
              let NextTz = PrevTan[2] + Tz * Jt;
              const NextLen = Math.hypot(NextTx, NextTy, NextTz);
              if (NextLen > MaxFriction && NextLen > 1e-8) {
                const ClampScale = MaxFriction / NextLen;
                NextTx *= ClampScale;
                NextTy *= ClampScale;
                NextTz *= ClampScale;
              }
              const Dtx = NextTx - PrevTan[0];
              const Dty = NextTy - PrevTan[1];
              const Dtz = NextTz - PrevTan[2];
              PrevTan[0] = NextTx;
              PrevTan[1] = NextTy;
              PrevTan[2] = NextTz;
              if (ActiveA) ApplyImpulseScalar(DynA, -Dtx, -Dty, -Dtz, Rax, Ray, Raz);
              if (ActiveB) ApplyImpulseScalar(DynB, Dtx, Dty, Dtz, Rbx, Rby, Rbz);
            }
          }
        }
      }
    };

    for (let Iter = 0; Iter < Iterations; Iter += 1) {
      const Reverse = Iter % 2 === 1;
      for (let Idx = 0; Idx < Contacts.length; Idx += 1) {
        const Manifold = Contacts[Reverse ? Contacts.length - 1 - Idx : Idx];
        SolveManifoldVelocity(Manifold, Reverse, false, true);
      }
      if (typeof Options?.OnVelocityStep === 'function') {
        Options.OnVelocityStep(Iter, Iterations);
      }
    }

    StoreContactCache(Contacts);

    const Slop = 0.001;
    for (let PosIter = 0; PosIter < 12; PosIter += 1) {
      let Corrected = false;
      for (const Manifold of Contacts) {
        const DynA = GetDynamicBody(Manifold.BodyA);
        const DynB = GetDynamicBody(Manifold.BodyB);
        const ActiveA = !DynA.Anchored && !DynA.Sleeping && DynA.InvMass > 0;
        const ActiveB = !DynB.Anchored && !DynB.Sleeping && DynB.InvMass > 0;
        if (!ActiveA && !ActiveB) {
          continue;
        }
        const InitA = InitPositions.get(DynA) || DynA.Position;
        const InitB = InitPositions.get(DynB) || DynB.Position;
        const Normal = Manifold.Normal;
        const MovedSep =
          ((DynB.Position[0] - InitB[0]) - (DynA.Position[0] - InitA[0])) * Normal[0] +
          ((DynB.Position[1] - InitB[1]) - (DynA.Position[1] - InitA[1])) * Normal[1] +
          ((DynB.Position[2] - InitB[2]) - (DynA.Position[2] - InitA[2])) * Normal[2];
        const Remaining = Manifold.Depth - Slop - MovedSep;
        if (Remaining <= 0) {
          continue;
        }

        let EffA = ActiveA ? DynA.InvMass : 0;
        let EffB = ActiveB ? DynB.InvMass : 0;
        const SupportDir = GetContactSupportDirection(Manifold, SupportLevel);
        if (SupportDir === 1 && ActiveB) {
          EffA = 0;
        } else if (SupportDir === -1 && ActiveA) {
          EffB = 0;
        }
        let EffSum = EffA + EffB;
        if (EffSum <= 0) {
          EffA = ActiveA ? DynA.InvMass : 0;
          EffB = ActiveB ? DynB.InvMass : 0;
          EffSum = EffA + EffB;
          if (EffSum <= 0) continue;
        }

        const Corr = Remaining * 0.35;
        if (EffA > 0) {
          const MoveA = Corr * (EffA / EffSum);
          DynA.Position[0] -= Normal[0] * MoveA;
          DynA.Position[1] -= Normal[1] * MoveA;
          DynA.Position[2] -= Normal[2] * MoveA;
        }
        if (EffB > 0) {
          const MoveB = Corr * (EffB / EffSum);
          DynB.Position[0] += Normal[0] * MoveB;
          DynB.Position[1] += Normal[1] * MoveB;
          DynB.Position[2] += Normal[2] * MoveB;
        }
        Corrected = true;
      }
      const HingeCorrected = typeof Options?.OnPositionStep === 'function'
        ? Boolean(Options.OnPositionStep(PosIter))
        : false;
      if (!Corrected && !HingeCorrected) {
        break;
      }
    }

    for (const Dyn of DynamicSet) {
      if (Dyn.Members) {
        SyncClusterPositions(Dyn);
      }
    }
  }

  function Step(Bodies, Options = null) {
    for (const Body of Bodies) {
      const M = Body.Matrix || IdentityMatrix;
      const Sm = Body._StaticMat;
      if (Body.Anchored && Body._StaticMin && Sm &&
        Body._StaticShape === Body.Shape &&
        Body._StaticPosX === Body.Position[0] &&
        Body._StaticPosY === Body.Position[1] &&
        Body._StaticPosZ === Body.Position[2] &&
        Body._StaticSize0 === Body.Size[0] &&
        Body._StaticSize1 === Body.Size[1] &&
        Body._StaticSize2 === Body.Size[2] &&
        Sm[0] === M[0] && Sm[1] === M[1] && Sm[2] === M[2] &&
        Sm[3] === M[3] && Sm[4] === M[4] && Sm[5] === M[5] &&
        Sm[6] === M[6] && Sm[7] === M[7] && Sm[8] === M[8]) {
        Body.Min = Body._StaticMin;
        Body.Max = Body._StaticMax;
        continue;
      }
      Body.WorldHull = null;
      const Bounds = ComputeAABB(Body);
      Body.Min = Bounds.Min;
      Body.Max = Bounds.Max;
      if (Body.Anchored) {
        Body._StaticMin = Bounds.Min;
        Body._StaticMax = Bounds.Max;
        Body._StaticShape = Body.Shape;
        Body._StaticPosX = Body.Position[0];
        Body._StaticPosY = Body.Position[1];
        Body._StaticPosZ = Body.Position[2];
        Body._StaticSize0 = Body.Size[0];
        Body._StaticSize1 = Body.Size[1];
        Body._StaticSize2 = Body.Size[2];
        Body._StaticMat = [M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8]];
      }
    }

    const Sorted = [...Bodies].sort((A, B) => A.Min[0] - B.Min[0]);
    const Contacts = [];
    for (let I = 0; I < Sorted.length; I += 1) {
      const BodyA = Sorted[I];
      if (!BodyA.CanCollide) {
        continue;
      }
      const MaxX = BodyA.Max[0];
      for (let J = I + 1; J < Sorted.length; J += 1) {
        const BodyB = Sorted[J];
        if (BodyB.Min[0] > MaxX + 5e-4) {
          break;
        }
        if (!BodyB.CanCollide ||
          (BodyA.Cluster && BodyA.Cluster === BodyB.Cluster) ||
          (IsBodyAnchored(BodyA) && IsBodyAnchored(BodyB)) ||
          (IsBodySleeping(BodyA) && IsBodySleeping(BodyB)) ||
          Options?.ShouldIgnorePair?.(BodyA, BodyB)) {
          continue;
        }
        const Contact = DetectContact(BodyA, BodyB);
        if (Contact) {
          Contacts.push(Contact);
        }
      }
    }

    let ActiveContacts = Contacts;
    if (typeof Options?.OnContacts === 'function' && ActiveContacts.length > 0) {
      const NextContacts = Options.OnContacts(ActiveContacts, Options?.SubDt ?? 0);
      if (Array.isArray(NextContacts)) {
        ActiveContacts = NextContacts;
      }
    }

    LastContactCount = ActiveContacts.length;
    ResolveContacts(Bodies, ActiveContacts, 28, Options);
    return ActiveContacts;
  }

  window.Collision = {
    CanCollide,
    IsBodyAnchored,
    IsBodySleeping,
    WakeBody,
    ClearCache,
    ComputeAABB,
    DetectContact,
    ResolveContacts,
    Step,
    GetLastContactCount: () => LastContactCount
  };
})();
