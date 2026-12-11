(() => {
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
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

  function CanCollide(Item) {
    return Boolean(Item && Item.ClassName === 'BasePart' && Item.CanCollide !== false);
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
    return A.Min[0] <= B.Max[0] && A.Max[0] >= B.Min[0] &&
      A.Min[1] <= B.Max[1] && A.Max[1] >= B.Min[1] &&
      A.Min[2] <= B.Max[2] && A.Max[2] >= B.Min[2];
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
      const Segments = 16;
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

    Body.WorldHull = { Vertices, Faces, Edges, UniqueAxes };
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
      Points: [{ Position: Contact, NormalImpulse: 0, TangentImpulse: [0, 0, 0] }]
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
      Points: [{ Position: WorldClosest, NormalImpulse: 0, TangentImpulse: [0, 0, 0] }]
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

  function ClosestEdgeMidpoint(HullA, HullB, Normal) {
    let BestVertA = HullA.Vertices[0];
    let MaxA = -Infinity;
    for (const V of HullA.Vertices) {
      const Proj = Dot(V, Normal);
      if (Proj > MaxA) {
        MaxA = Proj;
        BestVertA = V;
      }
    }
    let BestVertB = HullB.Vertices[0];
    let MinB = Infinity;
    for (const V of HullB.Vertices) {
      const Proj = Dot(V, Normal);
      if (Proj < MinB) {
        MinB = Proj;
        BestVertB = V;
      }
    }
    return Scale(Add(BestVertA, BestVertB), 0.5);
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

    const Candidates = [];
    for (const Pt of Poly) {
      const SignedDist = Dot(Pt, RefFace.Normal) - RefPlaneOffset;
      if (SignedDist <= 0.02) {
        const Pen = Math.max(0, -SignedDist);
        const OnSurface = Add(Pt, Scale(RefFace.Normal, Pen * 0.5));
        Candidates.push({ Pos: OnSurface, Pen });
      }
    }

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
      return [{ Position: DeepestPt, NormalImpulse: 0, TangentImpulse: [0, 0, 0] }];
    }

    const Reduced = ReduceManifoldPoints(Candidates, FlipIncNormal ? Scale(RefFace.Normal, -1) : RefFace.Normal);
    return Reduced.map(({ Pos }) => ({
      Position: Pos,
      NormalImpulse: 0,
      TangentImpulse: [0, 0, 0]
    }));
  }

  function DetectConvexSAT(BodyA, BodyB) {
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
      if (Overlap <= 0) {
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
        if (Overlap <= 0) {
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
        NormalImpulse: 0,
        TangentImpulse: [0, 0, 0]
      }];
    }

    return {
      BodyA,
      BodyB,
      Normal: BestNormal,
      Depth: BestOverlap,
      Points
    };
  }

  function DetectContact(BodyA, BodyB) {
    if (!BodyA.CanCollide || !BodyB.CanCollide) {
      return null;
    }
    if (BodyA.Anchored && BodyB.Anchored) {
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
    return DetectConvexSAT(BodyA, BodyB);
  }

  function ApplyImpulse(Body, Impulse, Offset, Sign) {
    if (Body.InvMass <= 0) {
      return;
    }
    Body.Velocity[0] += Sign * Impulse[0] * Body.InvMass;
    Body.Velocity[1] += Sign * Impulse[1] * Body.InvMass;
    Body.Velocity[2] += Sign * Impulse[2] * Body.InvMass;
    const Torque = Cross(Offset, Scale(Impulse, Sign));
    const AngDelta = MulMat3Vec(Body.InvInertiaWorld, Torque);
    Body.AngularVelocity[0] += AngDelta[0];
    Body.AngularVelocity[1] += AngDelta[1];
    Body.AngularVelocity[2] += AngDelta[2];
  }

  function ResolveContacts(Bodies, Contacts, Iterations = 8) {
    if (!Array.isArray(Contacts) || Contacts.length === 0) {
      return;
    }

    for (const Manifold of Contacts) {
      const { BodyA, BodyB, Normal, Points } = Manifold;
      for (const Pt of Points) {
        const Ra = Sub(Pt.Position, BodyA.Position);
        const Rb = Sub(Pt.Position, BodyB.Position);
        const Va = Add(BodyA.Velocity, Cross(BodyA.AngularVelocity, Ra));
        const Vb = Add(BodyB.Velocity, Cross(BodyB.AngularVelocity, Rb));
        const Vn = Dot(Sub(Vb, Va), Normal);
        Pt.Restitution = Vn < -1.5 ? 0.15 : 0;
      }
    }

    const Friction = 0.5;
    for (let Iter = 0; Iter < Iterations; Iter += 1) {
      for (const Manifold of Contacts) {
        const { BodyA, BodyB, Normal, Points } = Manifold;
        const InvMassSum = BodyA.InvMass + BodyB.InvMass;
        if (InvMassSum <= 0) {
          continue;
        }
        const CountScale = 1;
        for (const Pt of Points) {
          const Ra = Sub(Pt.Position, BodyA.Position);
          const Rb = Sub(Pt.Position, BodyB.Position);
          const Va = Add(BodyA.Velocity, Cross(BodyA.AngularVelocity, Ra));
          const Vb = Add(BodyB.Velocity, Cross(BodyB.AngularVelocity, Rb));
          const VRel = Sub(Vb, Va);
          const Vn = Dot(VRel, Normal);

          const RnA = Cross(Ra, Normal);
          const RnB = Cross(Rb, Normal);
          const AngA = Cross(MulMat3Vec(BodyA.InvInertiaWorld, RnA), Ra);
          const AngB = Cross(MulMat3Vec(BodyB.InvInertiaWorld, RnB), Rb);
          const KNormal = InvMassSum + Dot(Add(AngA, AngB), Normal);
          if (KNormal > 1e-8) {
            const RawJn = (-(1 + Pt.Restitution) * Vn / KNormal) * CountScale;
            const PrevJn = Pt.NormalImpulse;
            Pt.NormalImpulse = Math.max(0, PrevJn + RawJn);
            const DeltaJn = Pt.NormalImpulse - PrevJn;
            if (DeltaJn !== 0) {
              const ImpulseN = Scale(Normal, DeltaJn);
              ApplyImpulse(BodyA, ImpulseN, Ra, -1);
              ApplyImpulse(BodyB, ImpulseN, Rb, 1);
            }
          }

          const VaAfter = Add(BodyA.Velocity, Cross(BodyA.AngularVelocity, Ra));
          const VbAfter = Add(BodyB.Velocity, Cross(BodyB.AngularVelocity, Rb));
          const VRelAfter = Sub(VbAfter, VaAfter);
          const VnAfter = Dot(VRelAfter, Normal);
          const TangentRaw = Sub(VRelAfter, Scale(Normal, VnAfter));
          const TangentLen = Math.hypot(TangentRaw[0], TangentRaw[1], TangentRaw[2]);
          if (TangentLen > 1e-6) {
            const Tangent = Scale(TangentRaw, 1 / TangentLen);
            const RtA = Cross(Ra, Tangent);
            const RtB = Cross(Rb, Tangent);
            const AngTA = Cross(MulMat3Vec(BodyA.InvInertiaWorld, RtA), Ra);
            const AngTB = Cross(MulMat3Vec(BodyB.InvInertiaWorld, RtB), Rb);
            const KTangent = InvMassSum + Dot(Add(AngTA, AngTB), Tangent);
            if (KTangent > 1e-8) {
              const Jt = -Dot(VRelAfter, Tangent) / KTangent;
              const MaxFriction = Friction * Pt.NormalImpulse;
              const NextTan = Add(Pt.TangentImpulse, Scale(Tangent, Jt));
              const NextLen = Math.hypot(NextTan[0], NextTan[1], NextTan[2]);
              const ClampedTan = NextLen > MaxFriction && NextLen > 1e-8
                ? Scale(NextTan, MaxFriction / NextLen)
                : NextTan;
              const DeltaImpulseT = Sub(ClampedTan, Pt.TangentImpulse);
              Pt.TangentImpulse = ClampedTan;
              ApplyImpulse(BodyA, DeltaImpulseT, Ra, -1);
              ApplyImpulse(BodyB, DeltaImpulseT, Rb, 1);
            }
          }
        }
      }
    }

    const Slop = 0.004;
    const Percent = 0.45;
    for (const Manifold of Contacts) {
      const { BodyA, BodyB, Normal, Depth } = Manifold;
      const InvMassSum = BodyA.InvMass + BodyB.InvMass;
      if (InvMassSum <= 0 || Depth <= Slop) {
        continue;
      }
      const Corr = (Depth - Slop) / InvMassSum * Percent;
      if (BodyA.InvMass > 0) {
        BodyA.Position[0] -= Normal[0] * Corr * BodyA.InvMass;
        BodyA.Position[1] -= Normal[1] * Corr * BodyA.InvMass;
        BodyA.Position[2] -= Normal[2] * Corr * BodyA.InvMass;
      }
      if (BodyB.InvMass > 0) {
        BodyB.Position[0] += Normal[0] * Corr * BodyB.InvMass;
        BodyB.Position[1] += Normal[1] * Corr * BodyB.InvMass;
        BodyB.Position[2] += Normal[2] * Corr * BodyB.InvMass;
      }
    }
  }

  function Step(Bodies) {
    for (const Body of Bodies) {
      Body.WorldHull = null;
      const Bounds = ComputeAABB(Body);
      Body.Min = Bounds.Min;
      Body.Max = Bounds.Max;
    }

    const Contacts = [];
    for (let I = 0; I < Bodies.length; I += 1) {
      const BodyA = Bodies[I];
      if (!BodyA.CanCollide) {
        continue;
      }
      for (let J = I + 1; J < Bodies.length; J += 1) {
        const BodyB = Bodies[J];
        if (!BodyB.CanCollide || (BodyA.Anchored && BodyB.Anchored)) {
          continue;
        }
        const Contact = DetectContact(BodyA, BodyB);
        if (Contact) {
          Contacts.push(Contact);
        }
      }
    }

    ResolveContacts(Bodies, Contacts, 8);
    return Contacts;
  }

  window.Collision = {
    CanCollide,
    ComputeAABB,
    DetectContact,
    ResolveContacts,
    Step
  };
})();
