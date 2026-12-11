(() => {
  function Cross(First, Second) {
    return [
      First[1] * Second[2] - First[2] * Second[1],
      First[2] * Second[0] - First[0] * Second[2],
      First[0] * Second[1] - First[1] * Second[0]
    ];
  }

  function Dot(First, Second) {
    return First[0] * Second[0] + First[1] * Second[1] + First[2] * Second[2];
  }

  function PrepareGeometry(Vertices, Faces) {
    const Center = [0, 0, 0];
    for (const Vertex of Vertices) {
      for (let Axis = 0; Axis < 3; Axis += 1) {
        Center[Axis] += Vertex[Axis] / Vertices.length;
      }
    }

    const EdgesByKey = new Map();
    for (const Face of Faces) {
      const First = Vertices[Face[0]];
      const Second = Vertices[Face[1]];
      const Third = Vertices[Face[2]];
      const Normal = Cross(
        Second.map((Value, Axis) => Value - First[Axis]),
        Third.map((Value, Axis) => Value - First[Axis])
      );
      const FaceCenter = [0, 0, 0];
      for (const Index of Face) {
        for (let Axis = 0; Axis < 3; Axis += 1) {
          FaceCenter[Axis] += Vertices[Index][Axis] / Face.length;
        }
      }
      const Outward = FaceCenter.map((Value, Axis) => Value - Center[Axis]);
      if (Dot(Normal, Outward) < 0) {
        Face.reverse();
      }

      for (let Index = 0; Index < Face.length; Index += 1) {
        const Start = Face[Index];
        const End = Face[(Index + 1) % Face.length];
        const Key = Start < End ? `${Start}:${End}` : `${End}:${Start}`;
        if (!EdgesByKey.has(Key)) {
          EdgesByKey.set(Key, [Math.min(Start, End), Math.max(Start, End)]);
        }
      }
    }

    return {
      Vertices,
      Edges: [...EdgesByKey.values()],
      Faces
    };
  }

  function CreateBlock() {
    return PrepareGeometry([
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]
    ], [
      [0, 1, 2, 3], [4, 7, 6, 5],
      [0, 4, 5, 1], [3, 2, 6, 7],
      [0, 3, 7, 4], [1, 5, 6, 2]
    ]);
  }

  function CreateWedge() {
    return PrepareGeometry([
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5]
    ], [
      [0, 3, 2, 1], [0, 1, 5, 4],
      [3, 4, 5, 2], [0, 4, 3], [1, 2, 5]
    ]);
  }

  function CreateCylinder(Segments = 20) {
    const Vertices = [];
    for (const Y of [-0.5, 0.5]) {
      for (let Segment = 0; Segment < Segments; Segment += 1) {
        const Angle = Segment / Segments * Math.PI * 2;
        Vertices.push([Math.cos(Angle) * 0.5, Y, Math.sin(Angle) * 0.5]);
      }
    }

    const Faces = [];
    const TopStart = Segments;
    Faces.push(Array.from({ length: Segments }, (_Value, Index) => Index));
    Faces.push(Array.from(
      { length: Segments },
      (_Value, Index) => TopStart + Segments - Index - 1
    ));
    for (let Segment = 0; Segment < Segments; Segment += 1) {
      const Next = (Segment + 1) % Segments;
      Faces.push([
        Segment,
        TopStart + Segment,
        TopStart + Next,
        Next
      ]);
    }
    const Geometry = PrepareGeometry(Vertices, Faces);
    Geometry.SmoothNormals = 'cylinder';
    return Geometry;
  }

  function NormalizeRadius(Vertex, Radius = 0.5) {
    const Length = Math.hypot(Vertex[0], Vertex[1], Vertex[2]);
    const Scale = Length > 0 ? Radius / Length : 1;
    return [Vertex[0] * Scale, Vertex[1] * Scale, Vertex[2] * Scale];
  }

  function CreateBall(Subdivisions = 1) {
    const Golden = (1 + Math.sqrt(5)) / 2;
    const Vertices = [
      [-1, Golden, 0], [1, Golden, 0], [-1, -Golden, 0], [1, -Golden, 0],
      [0, -1, Golden], [0, 1, Golden], [0, -1, -Golden], [0, 1, -Golden],
      [Golden, 0, -1], [Golden, 0, 1], [-Golden, 0, -1], [-Golden, 0, 1]
    ].map((Vertex) => NormalizeRadius(Vertex));

    let Faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];

    for (let Step = 0; Step < Subdivisions; Step += 1) {
      const Midpoints = new Map();
      const GetMidpoint = (FirstIndex, SecondIndex) => {
        const Key = FirstIndex < SecondIndex
          ? `${FirstIndex}:${SecondIndex}`
          : `${SecondIndex}:${FirstIndex}`;
        if (Midpoints.has(Key)) {
          return Midpoints.get(Key);
        }
        const First = Vertices[FirstIndex];
        const Second = Vertices[SecondIndex];
        const Index = Vertices.length;
        Vertices.push(NormalizeRadius([
          (First[0] + Second[0]) / 2,
          (First[1] + Second[1]) / 2,
          (First[2] + Second[2]) / 2
        ]));
        Midpoints.set(Key, Index);
        return Index;
      };

      const NextFaces = [];
      for (const [A, B, C] of Faces) {
        const AB = GetMidpoint(A, B);
        const BC = GetMidpoint(B, C);
        const CA = GetMidpoint(C, A);
        NextFaces.push([A, AB, CA], [B, BC, AB], [C, CA, BC], [AB, BC, CA]);
      }
      Faces = NextFaces;
    }

    const Geometry = PrepareGeometry(Vertices, Faces);
    Geometry.SmoothNormals = 'sphere';
    return Geometry;
  }

  const BevelSize = 0.05;
  const IdentityMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  function Normalize(Vector) {
    const Length = Math.hypot(Vector[0], Vector[1], Vector[2]);
    return Length > 0 ? [Vector[0] / Length, Vector[1] / Length, Vector[2] / Length] : [0, 1, 0];
  }

  function CleanDegree(Value) {
    const Degrees = Value * 180 / Math.PI;
    const Snapped = Math.round(Degrees / 90) * 90;
    const Result = Math.abs(Degrees - Snapped) < 1e-4 ? Snapped : Number(Degrees.toFixed(4));
    return Result === 0 ? 0 : Result;
  }

  function GetRotationMatrix(Rotation) {
    if (!Array.isArray(Rotation) || Rotation.length !== 3 ||
      Rotation.every((Angle) => !Angle)) {
      return IdentityMatrix;
    }

    const ToRadians = Math.PI / 180;
    const Rx = Rotation[0] * ToRadians;
    const Ry = Rotation[1] * ToRadians;
    const Rz = Rotation[2] * ToRadians;
    const Cx = Math.cos(Rx);
    const Sx = Math.sin(Rx);
    const Cy = Math.cos(Ry);
    const Sy = Math.sin(Ry);
    const Cz = Math.cos(Rz);
    const Sz = Math.sin(Rz);

    return [
      Cy * Cz + Sy * Sx * Sz, -Cy * Sz + Sy * Sx * Cz, Sy * Cx,
      Cx * Sz, Cx * Cz, -Sx,
      -Sy * Cz + Cy * Sx * Sz, Sy * Sz + Cy * Sx * Cz, Cy * Cx
    ];
  }

  function MatrixToRotation(Matrix) {
    const SinX = Math.max(-1, Math.min(1, -Matrix[5]));
    const Rx = Math.asin(SinX);
    let Ry;
    let Rz;
    if (Math.abs(Math.abs(SinX) - 1) > 1e-5) {
      Ry = Math.atan2(Matrix[2], Matrix[8]);
      Rz = Math.atan2(Matrix[3], Matrix[4]);
    } else {
      Rz = 0;
      Ry = Math.atan2(-Matrix[6], Matrix[0]);
    }
    return [CleanDegree(Rx), CleanDegree(Ry), CleanDegree(Rz)];
  }

  function AxisAngleMatrix(Axis, Degrees) {
    const Radians = Degrees * Math.PI / 180;
    const Cos = Math.cos(Radians);
    const Sin = Math.sin(Radians);
    const OneMinusCos = 1 - Cos;
    const [X, Y, Z] = Axis;
    return [
      OneMinusCos * X * X + Cos, OneMinusCos * X * Y - Z * Sin, OneMinusCos * X * Z + Y * Sin,
      OneMinusCos * X * Y + Z * Sin, OneMinusCos * Y * Y + Cos, OneMinusCos * Y * Z - X * Sin,
      OneMinusCos * X * Z - Y * Sin, OneMinusCos * Y * Z + X * Sin, OneMinusCos * Z * Z + Cos
    ];
  }

  function MultiplyMat3(First, Second) {
    const Result = new Array(9);
    for (let Row = 0; Row < 3; Row += 1) {
      for (let Column = 0; Column < 3; Column += 1) {
        Result[Row * 3 + Column] =
          First[Row * 3] * Second[Column] +
          First[Row * 3 + 1] * Second[3 + Column] +
          First[Row * 3 + 2] * Second[6 + Column];
      }
    }
    return Result;
  }

  function TransformVector(Matrix, Vector) {
    if (Matrix === IdentityMatrix) {
      return Vector;
    }
    return [
      Matrix[0] * Vector[0] + Matrix[1] * Vector[1] + Matrix[2] * Vector[2],
      Matrix[3] * Vector[0] + Matrix[4] * Vector[1] + Matrix[5] * Vector[2],
      Matrix[6] * Vector[0] + Matrix[7] * Vector[1] + Matrix[8] * Vector[2]
    ];
  }

  function RotateRotation(Rotation, Axis, Degrees) {
    const Step = AxisAngleMatrix(Axis, Degrees);
    const Current = GetRotationMatrix(Rotation);
    return MatrixToRotation(MultiplyMat3(Step, Current));
  }

  function GetWorldHalfExtents(Item) {
    const Size = Item.Size;
    const Hx = Size[0] / 2;
    const Hy = Size[1] / 2;
    const Hz = Size[2] / 2;
    const Matrix = GetRotationMatrix(Item.Rotation);
    if (Matrix === IdentityMatrix) {
      return [Hx, Hy, Hz];
    }
    return [
      Math.abs(Matrix[0]) * Hx + Math.abs(Matrix[1]) * Hy + Math.abs(Matrix[2]) * Hz,
      Math.abs(Matrix[3]) * Hx + Math.abs(Matrix[4]) * Hy + Math.abs(Matrix[5]) * Hz,
      Math.abs(Matrix[6]) * Hx + Math.abs(Matrix[7]) * Hy + Math.abs(Matrix[8]) * Hz
    ];
  }

  function GetLocalAxisForWorldAxis(Item, WorldAxis) {
    const Matrix = GetRotationMatrix(Item.Rotation);
    if (Matrix === IdentityMatrix) {
      return WorldAxis;
    }
    let BestAxis = 0;
    let BestDot = -1;
    for (let LocalAxis = 0; LocalAxis < 3; LocalAxis += 1) {
      const Alignment = Math.abs(Matrix[WorldAxis * 3 + LocalAxis]);
      if (Alignment > BestDot) {
        BestDot = Alignment;
        BestAxis = LocalAxis;
      }
    }
    return BestAxis;
  }

  const SurfaceSides = ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back'];
  const SurfaceTypes = ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge'];
  const SurfaceTypeIndices = {
    Smooth: 0,
    Studs: 1,
    Inlets: 2,
    SuperGlue: 3,
    Hinge: 4
  };

  function GetDefaultSurfaceTypes(Shape = 'Block') {
    if (Shape === 'Ball' || Shape === 'Cylinder') {
      return {
        Top: 'Smooth',
        Bottom: 'Smooth',
        Left: 'Smooth',
        Right: 'Smooth',
        Front: 'Smooth',
        Back: 'Smooth'
      };
    }
    if (Shape === 'Wedge') {
      return {
        Top: 'Smooth',
        Bottom: 'Inlets',
        Left: 'Smooth',
        Right: 'Smooth',
        Front: 'Smooth',
        Back: 'Smooth'
      };
    }
    return {
      Top: 'Studs',
      Bottom: 'Inlets',
      Left: 'Smooth',
      Right: 'Smooth',
      Front: 'Smooth',
      Back: 'Smooth'
    };
  }

  function GetSurfaceTypes(Item) {
    const Defaults = GetDefaultSurfaceTypes(Item?.Shape || 'Block');
    if (!Item || !Item.SurfaceType || typeof Item.SurfaceType !== 'object') {
      return Defaults;
    }
    const Result = { ...Defaults };
    for (const Side of SurfaceSides) {
      if (Object.hasOwn(SurfaceTypeIndices, Item.SurfaceType[Side])) {
        Result[Side] = Item.SurfaceType[Side];
      }
    }
    return Result;
  }

  function GetSurfaceTypeIndex(Type) {
    return SurfaceTypeIndices[Type] ?? 0;
  }

  function GetSideFromNormal(Normal) {
    const AbsX = Math.abs(Normal[0]);
    const AbsY = Math.abs(Normal[1]);
    const AbsZ = Math.abs(Normal[2]);
    if (AbsY >= AbsX && AbsY >= AbsZ) {
      return Normal[1] >= 0 ? 'Top' : 'Bottom';
    }
    if (AbsX >= AbsY && AbsX >= AbsZ) {
      return Normal[0] >= 0 ? 'Right' : 'Left';
    }
    return Normal[2] >= 0 ? 'Front' : 'Back';
  }

  function GetFaceUv(LocalPoint, Size, Side) {
    const [Sx, Sy, Sz] = Size;
    const [X, Y, Z] = LocalPoint;
    if (Side === 'Top') {
      return [X + Sx / 2, -Z + Sz / 2];
    }
    if (Side === 'Bottom') {
      return [X + Sx / 2, Z + Sz / 2];
    }
    if (Side === 'Front') {
      return [X + Sx / 2, Y + Sy / 2];
    }
    if (Side === 'Back') {
      return [-X + Sx / 2, Y + Sy / 2];
    }
    if (Side === 'Right') {
      return [-Z + Sz / 2, Y + Sy / 2];
    }
    return [Z + Sz / 2, Y + Sy / 2];
  }

  function PushPolygon(
    Output,
    Points,
    OutwardHint,
    Offset,
    FixedNormals = null,
    Matrix = IdentityMatrix,
    SurfaceInfo = null
  ) {
    const First = Points[0];
    const Edge1 = [Points[1][0] - First[0], Points[1][1] - First[1], Points[1][2] - First[2]];
    const Edge2 = [Points[2][0] - First[0], Points[2][1] - First[1], Points[2][2] - First[2]];
    const ComputedNormal = Normalize(Cross(Edge1, Edge2));
    const Flip = Dot(ComputedNormal, OutwardHint) < 0;
    const Ordered = Flip ? [...Points].reverse() : Points;
    const OrderedNormals = FixedNormals
      ? (Flip ? [...FixedNormals].reverse() : FixedNormals)
      : null;
    const OrderedUvs = SurfaceInfo?.Uvs
      ? (Flip ? [...SurfaceInfo.Uvs].reverse() : SurfaceInfo.Uvs)
      : null;
    const FlatNormal = Flip
      ? [-ComputedNormal[0], -ComputedNormal[1], -ComputedNormal[2]]
      : ComputedNormal;
    const SurfaceIndex = SurfaceInfo ? SurfaceInfo.SurfaceTypeIndex : 0;

    for (let Index = 1; Index < Ordered.length - 1; Index += 1) {
      const Indices = [0, Index, Index + 1];
      for (const VertexIndex of Indices) {
        const LocalPoint = Ordered[VertexIndex];
        const Point = TransformVector(Matrix, LocalPoint);
        const Normal = TransformVector(
          Matrix,
          OrderedNormals ? OrderedNormals[VertexIndex] : FlatNormal
        );
        const Uv = OrderedUvs
          ? OrderedUvs[VertexIndex]
          : SurfaceInfo
            ? GetFaceUv(LocalPoint, SurfaceInfo.Size, SurfaceInfo.Side)
            : [0, 0];
        Output.push({
          Position: [Point[0] + Offset[0], Point[1] + Offset[1], Point[2] + Offset[2]],
          Normal,
          Uv,
          SurfaceType: SurfaceIndex
        });
      }
    }
  }

  function BuildBlockTriangles(Size, Offset, Matrix = IdentityMatrix, Surfaces = GetDefaultSurfaceTypes('Block')) {
    const [Sx, Sy, Sz] = Size;
    const Hx = Sx / 2;
    const Hy = Sy / 2;
    const Hz = Sz / 2;
    const Bevel = Math.min(BevelSize, Sx * 0.2, Sy * 0.2, Sz * 0.2);
    const Ix = Hx - Bevel;
    const Iy = Hy - Bevel;
    const Iz = Hz - Bevel;
    const Output = [];
    const FaceInfo = (Side) => ({
      Size,
      Side,
      SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces[Side])
    });

    PushPolygon(Output, [[Hx, -Iy, -Iz], [Hx, Iy, -Iz], [Hx, Iy, Iz], [Hx, -Iy, Iz]], [1, 0, 0], Offset, null, Matrix, FaceInfo('Right'));
    PushPolygon(Output, [[-Hx, -Iy, Iz], [-Hx, Iy, Iz], [-Hx, Iy, -Iz], [-Hx, -Iy, -Iz]], [-1, 0, 0], Offset, null, Matrix, FaceInfo('Left'));
    PushPolygon(Output, [[-Ix, Hy, -Iz], [-Ix, Hy, Iz], [Ix, Hy, Iz], [Ix, Hy, -Iz]], [0, 1, 0], Offset, null, Matrix, FaceInfo('Top'));
    PushPolygon(Output, [[-Ix, -Hy, Iz], [-Ix, -Hy, -Iz], [Ix, -Hy, -Iz], [Ix, -Hy, Iz]], [0, -1, 0], Offset, null, Matrix, FaceInfo('Bottom'));
    PushPolygon(Output, [[-Ix, -Iy, Hz], [Ix, -Iy, Hz], [Ix, Iy, Hz], [-Ix, Iy, Hz]], [0, 0, 1], Offset, null, Matrix, FaceInfo('Front'));
    PushPolygon(Output, [[Ix, -Iy, -Hz], [-Ix, -Iy, -Hz], [-Ix, Iy, -Hz], [Ix, Iy, -Hz]], [0, 0, -1], Offset, null, Matrix, FaceInfo('Back'));

    for (const SySign of [-1, 1]) {
      for (const SzSign of [-1, 1]) {
        const Ny = [0, SySign, 0];
        const Nz = [0, 0, SzSign];
        PushPolygon(
          Output,
          [[-Ix, SySign * Hy, SzSign * Iz], [Ix, SySign * Hy, SzSign * Iz],
           [Ix, SySign * Iy, SzSign * Hz], [-Ix, SySign * Iy, SzSign * Hz]],
          [0, SySign, SzSign],
          Offset,
          [Ny, Ny, Nz, Nz],
          Matrix
        );
      }
    }
    for (const SxSign of [-1, 1]) {
      for (const SzSign of [-1, 1]) {
        const Nx = [SxSign, 0, 0];
        const Nz = [0, 0, SzSign];
        PushPolygon(
          Output,
          [[SxSign * Hx, -Iy, SzSign * Iz], [SxSign * Hx, Iy, SzSign * Iz],
           [SxSign * Ix, Iy, SzSign * Hz], [SxSign * Ix, -Iy, SzSign * Hz]],
          [SxSign, 0, SzSign],
          Offset,
          [Nx, Nx, Nz, Nz],
          Matrix
        );
      }
    }
    for (const SxSign of [-1, 1]) {
      for (const SySign of [-1, 1]) {
        const Nx = [SxSign, 0, 0];
        const Ny = [0, SySign, 0];
        PushPolygon(
          Output,
          [[SxSign * Hx, SySign * Iy, -Iz], [SxSign * Hx, SySign * Iy, Iz],
           [SxSign * Ix, SySign * Hy, Iz], [SxSign * Ix, SySign * Hy, -Iz]],
          [SxSign, SySign, 0],
          Offset,
          [Nx, Nx, Ny, Ny],
          Matrix
        );
      }
    }

    for (const SxSign of [-1, 1]) {
      for (const SySign of [-1, 1]) {
        for (const SzSign of [-1, 1]) {
          PushPolygon(
            Output,
            [
              [SxSign * Hx, SySign * Iy, SzSign * Iz],
              [SxSign * Ix, SySign * Hy, SzSign * Iz],
              [SxSign * Ix, SySign * Iy, SzSign * Hz]
            ],
            [SxSign, SySign, SzSign],
            Offset,
            [[SxSign, 0, 0], [0, SySign, 0], [0, 0, SzSign]],
            Matrix
          );
        }
      }
    }

    return Output;
  }

  function BuildWedgeTriangles(Size, Offset, Matrix = IdentityMatrix, Surfaces = GetDefaultSurfaceTypes('Wedge')) {
    const [Sx, Sy, Sz] = Size;
    const Hx = Sx / 2;
    const Hy = Sy / 2;
    const Hz = Sz / 2;
    const SlopeLength = Math.hypot(Sy, Sz);
    const NsY = Sz / SlopeLength;
    const NsZ = Sy / SlopeLength;
    const SlopeNormal = [0, NsY, NsZ];
    const BackNormal = [0, 0, -1];
    const BottomNormal = [0, -1, 0];
    const BackFactor = (1 + NsZ) / NsY;
    const BottomFactor = (1 + NsY) / NsZ;
    const Bevel = Math.min(
      BevelSize,
      Sx * 0.2,
      Sy * 0.65 / (1 + BackFactor),
      Sz * 0.65 / (1 + BottomFactor)
    );
    const Ix = Hx - Bevel;
    const Iy = Hy - Bevel;
    const Iz = Hz - Bevel;
    const BackOffset = Bevel * BackFactor;
    const BottomOffset = Bevel * BottomFactor;
    const BackTopY = Hy - BackOffset;
    const BottomFrontZ = Hz - BottomOffset;
    const SlopeTopY = Hy - BackOffset * NsZ;
    const SlopeTopZ = -Hz + BackOffset * NsY;
    const SlopeBotY = -Hy + BottomOffset * NsZ;
    const SlopeBotZ = Hz - BottomOffset * NsY;
    const Output = [];
    const FaceInfo = (Side) => ({
      Size,
      Side,
      SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces[Side])
    });
    const SlopeSurface = Surfaces.Top !== 'Smooth' ? Surfaces.Top : Surfaces.Front;
    const SlopeInfo = {
      Size,
      Side: 'Front',
      SurfaceTypeIndex: GetSurfaceTypeIndex(SlopeSurface),
      Uvs: [
        [-Ix + Hx, SlopeLength],
        [-Ix + Hx, 0],
        [Ix + Hx, 0],
        [Ix + Hx, SlopeLength]
      ]
    };

    PushPolygon(Output, [[-Ix, -Iy, -Hz], [-Ix, BackTopY, -Hz], [Ix, BackTopY, -Hz], [Ix, -Iy, -Hz]], BackNormal, Offset, null, Matrix, FaceInfo('Back'));
    PushPolygon(Output, [[-Ix, -Hy, -Iz], [Ix, -Hy, -Iz], [Ix, -Hy, BottomFrontZ], [-Ix, -Hy, BottomFrontZ]], BottomNormal, Offset, null, Matrix, FaceInfo('Bottom'));
    PushPolygon(Output, [[-Ix, SlopeTopY, SlopeTopZ], [-Ix, SlopeBotY, SlopeBotZ], [Ix, SlopeBotY, SlopeBotZ], [Ix, SlopeTopY, SlopeTopZ]], SlopeNormal, Offset, null, Matrix, SlopeInfo);

    for (const SxSign of [-1, 1]) {
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, BackTopY, -Iz], [SxSign * Hx, -Iy, BottomFrontZ]],
        [SxSign, 0, 0],
        Offset,
        null,
        Matrix,
        FaceInfo(SxSign > 0 ? 'Right' : 'Left')
      );
    }

    PushPolygon(
      Output,
      [[-Ix, -Iy, -Hz], [Ix, -Iy, -Hz], [Ix, -Hy, -Iz], [-Ix, -Hy, -Iz]],
      [0, -1, -1],
      Offset,
      [BackNormal, BackNormal, BottomNormal, BottomNormal],
      Matrix
    );
    PushPolygon(
      Output,
      [[-Ix, BackTopY, -Hz], [Ix, BackTopY, -Hz], [Ix, SlopeTopY, SlopeTopZ], [-Ix, SlopeTopY, SlopeTopZ]],
      [0, NsY, NsZ - 1],
      Offset,
      [BackNormal, BackNormal, SlopeNormal, SlopeNormal],
      Matrix
    );
    PushPolygon(
      Output,
      [[-Ix, -Hy, BottomFrontZ], [Ix, -Hy, BottomFrontZ], [Ix, SlopeBotY, SlopeBotZ], [-Ix, SlopeBotY, SlopeBotZ]],
      [0, NsY - 1, NsZ],
      Offset,
      [BottomNormal, BottomNormal, SlopeNormal, SlopeNormal],
      Matrix
    );

    for (const SxSign of [-1, 1]) {
      const SideNormal = [SxSign, 0, 0];
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, BackTopY, -Iz], [SxSign * Ix, BackTopY, -Hz], [SxSign * Ix, -Iy, -Hz]],
        [SxSign, 0, -1],
        Offset,
        [SideNormal, SideNormal, BackNormal, BackNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, -Iy, BottomFrontZ], [SxSign * Ix, -Hy, BottomFrontZ], [SxSign * Ix, -Hy, -Iz]],
        [SxSign, -1, 0],
        Offset,
        [SideNormal, SideNormal, BottomNormal, BottomNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, BackTopY, -Iz], [SxSign * Hx, -Iy, BottomFrontZ], [SxSign * Ix, SlopeBotY, SlopeBotZ], [SxSign * Ix, SlopeTopY, SlopeTopZ]],
        [SxSign, NsY, NsZ],
        Offset,
        [SideNormal, SideNormal, SlopeNormal, SlopeNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Ix, -Iy, -Hz], [SxSign * Ix, -Hy, -Iz]],
        [SxSign, -1, -1],
        Offset,
        [SideNormal, BackNormal, BottomNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, BackTopY, -Iz], [SxSign * Ix, BackTopY, -Hz], [SxSign * Ix, SlopeTopY, SlopeTopZ]],
        [SxSign, NsY, NsZ - 1],
        Offset,
        [SideNormal, BackNormal, SlopeNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, BottomFrontZ], [SxSign * Ix, -Hy, BottomFrontZ], [SxSign * Ix, SlopeBotY, SlopeBotZ]],
        [SxSign, NsY - 1, NsZ],
        Offset,
        [SideNormal, BottomNormal, SlopeNormal],
        Matrix
      );
    }

    return Output;
  }

  function BuildCylinderTriangles(
    Size,
    Offset,
    Matrix = IdentityMatrix,
    Surfaces = GetDefaultSurfaceTypes('Cylinder'),
    Segments = 20
  ) {
    const [Sx, Sy, Sz] = Size;
    const Rx = Sx / 2;
    const Hy = Sy / 2;
    const Rz = Sz / 2;
    const Bevel = Math.min(BevelSize, Sx * 0.2, Sy * 0.2, Sz * 0.2);
    const Irx = Rx - Bevel;
    const Irz = Rz - Bevel;
    const Iy = Hy - Bevel;

    const TopCap = [];
    const TopSide = [];
    const BottomSide = [];
    const BottomCap = [];
    const SideNormals = [];
    const TopCapNormal = [0, 1, 0];
    const BottomCapNormal = [0, -1, 0];

    for (let Segment = 0; Segment < Segments; Segment += 1) {
      const Angle = Segment / Segments * Math.PI * 2;
      const Cos = Math.cos(Angle);
      const Sin = Math.sin(Angle);
      TopCap.push([Irx * Cos, Hy, Irz * Sin]);
      TopSide.push([Rx * Cos, Iy, Rz * Sin]);
      BottomSide.push([Rx * Cos, -Iy, Rz * Sin]);
      BottomCap.push([Irx * Cos, -Hy, Irz * Sin]);
      SideNormals.push(Normalize([Cos / Rx, 0, Sin / Rz]));
    }

    const Output = [];
    const TopInfo = {
      Size,
      Side: 'Top',
      SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces.Top)
    };
    const BottomInfo = {
      Size,
      Side: 'Bottom',
      SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces.Bottom)
    };
    for (let Segment = 1; Segment < Segments - 1; Segment += 1) {
      PushPolygon(Output, [TopCap[0], TopCap[Segment], TopCap[Segment + 1]], TopCapNormal, Offset, null, Matrix, TopInfo);
      PushPolygon(Output, [BottomCap[0], BottomCap[Segment], BottomCap[Segment + 1]], BottomCapNormal, Offset, null, Matrix, BottomInfo);
    }

    const Perimeter = Math.PI * (Rx + Rz);
    for (let Segment = 0; Segment < Segments; Segment += 1) {
      const Next = (Segment + 1) % Segments;
      const MidAngle = (Segment + 0.5) / Segments * Math.PI * 2;
      const MidCos = Math.cos(MidAngle);
      const MidSin = Math.sin(MidAngle);
      const SideName = GetSideFromNormal([MidCos, 0, MidSin]);
      const U0 = (Segment / Segments) * Perimeter;
      const U1 = ((Segment + 1) / Segments) * Perimeter;
      const SideInfo = {
        Size,
        Side: SideName,
        SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces[SideName]),
        Uvs: [
          [U0, Iy + Hy],
          [U0, -Iy + Hy],
          [U1, -Iy + Hy],
          [U1, Iy + Hy]
        ]
      };

      PushPolygon(
        Output,
        [TopCap[Segment], TopSide[Segment], TopSide[Next], TopCap[Next]],
        [MidCos, 1, MidSin],
        Offset,
        [TopCapNormal, SideNormals[Segment], SideNormals[Next], TopCapNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [TopSide[Segment], BottomSide[Segment], BottomSide[Next], TopSide[Next]],
        [MidCos, 0, MidSin],
        Offset,
        [SideNormals[Segment], SideNormals[Segment], SideNormals[Next], SideNormals[Next]],
        Matrix,
        SideInfo
      );
      PushPolygon(
        Output,
        [BottomSide[Segment], BottomCap[Segment], BottomCap[Next], BottomSide[Next]],
        [MidCos, -1, MidSin],
        Offset,
        [SideNormals[Segment], BottomCapNormal, BottomCapNormal, SideNormals[Next]],
        Matrix
      );
    }

    return Output;
  }

  const LocalFaceDefs = [
    { Side: 'Right', Normal: [1, 0, 0], U: [0, 1, 0], V: [0, 0, 1], Axis: 0, AxisU: 1, AxisV: 2 },
    { Side: 'Left', Normal: [-1, 0, 0], U: [0, 1, 0], V: [0, 0, 1], Axis: 0, AxisU: 1, AxisV: 2 },
    { Side: 'Top', Normal: [0, 1, 0], U: [1, 0, 0], V: [0, 0, 1], Axis: 1, AxisU: 0, AxisV: 2 },
    { Side: 'Bottom', Normal: [0, -1, 0], U: [1, 0, 0], V: [0, 0, 1], Axis: 1, AxisU: 0, AxisV: 2 },
    { Side: 'Front', Normal: [0, 0, 1], U: [1, 0, 0], V: [0, 1, 0], Axis: 2, AxisU: 0, AxisV: 1 },
    { Side: 'Back', Normal: [0, 0, -1], U: [1, 0, 0], V: [0, 1, 0], Axis: 2, AxisU: 0, AxisV: 1 }
  ];

  const ShapeTouchSides = {
    Block: new Set(['Right', 'Left', 'Top', 'Bottom', 'Front', 'Back']),
    Wedge: new Set(['Bottom', 'Back', 'Left', 'Right']),
    Cylinder: new Set(['Top', 'Bottom']),
    Ball: new Set(['Right', 'Left', 'Top', 'Bottom', 'Front', 'Back'])
  };

  function GetPartFacesWorld(Item) {
    if (!Item || !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
      return [];
    }
    const Matrix = GetRotationMatrix(Item.Rotation);
    const Surfaces = GetSurfaceTypes(Item);
    return LocalFaceDefs.map((Def) => {
      const Normal = Normalize(TransformVector(Matrix, Def.Normal));
      const AxisU = Normalize(TransformVector(Matrix, Def.U));
      const AxisV = Normalize(TransformVector(Matrix, Def.V));
      const HalfOffset = Item.Size[Def.Axis] / 2;
      const Center = [
        Item.Position[0] + Normal[0] * HalfOffset,
        Item.Position[1] + Normal[1] * HalfOffset,
        Item.Position[2] + Normal[2] * HalfOffset
      ];
      return {
        Side: Def.Side,
        Surface: Surfaces[Def.Side],
        Center,
        Normal,
        AxisU,
        AxisV,
        HalfU: Item.Size[Def.AxisU] / 2,
        HalfV: Item.Size[Def.AxisV] / 2
      };
    });
  }

  function GetFaceCorners(Face) {
    const Corners = [];
    for (const SignU of [-1, 1]) {
      for (const SignV of [-1, 1]) {
        Corners.push([
          Face.Center[0] + Face.AxisU[0] * Face.HalfU * SignU + Face.AxisV[0] * Face.HalfV * SignV,
          Face.Center[1] + Face.AxisU[1] * Face.HalfU * SignU + Face.AxisV[1] * Face.HalfV * SignV,
          Face.Center[2] + Face.AxisU[2] * Face.HalfU * SignU + Face.AxisV[2] * Face.HalfV * SignV
        ]);
      }
    }
    return Corners;
  }

  function FacesTouch(FaceA, FaceB) {
    if (Dot(FaceA.Normal, FaceB.Normal) > -0.95) {
      return false;
    }
    const Delta = [
      FaceB.Center[0] - FaceA.Center[0],
      FaceB.Center[1] - FaceA.Center[1],
      FaceB.Center[2] - FaceA.Center[2]
    ];
    if (Math.abs(Dot(Delta, FaceA.Normal)) > 0.06) {
      return false;
    }
    const CornersA = GetFaceCorners(FaceA);
    const CornersB = GetFaceCorners(FaceB);
    for (const Axis of [FaceA.AxisU, FaceA.AxisV, FaceB.AxisU, FaceB.AxisV]) {
      let MinA = Infinity;
      let MaxA = -Infinity;
      let MinB = Infinity;
      let MaxB = -Infinity;
      for (const Corner of CornersA) {
        const Proj = Dot(Corner, Axis);
        MinA = Math.min(MinA, Proj);
        MaxA = Math.max(MaxA, Proj);
      }
      for (const Corner of CornersB) {
        const Proj = Dot(Corner, Axis);
        MinB = Math.min(MinB, Proj);
        MaxB = Math.max(MaxB, Proj);
      }
      if (Math.min(MaxA, MaxB) - Math.max(MinA, MinB) <= 0.02) {
        return false;
      }
    }
    return true;
  }

  function FindTouchingSurfacePairs(PartA, PartB) {
    if (!PartA || !PartB || PartA === PartB ||
      PartA.ClassName !== 'BasePart' || PartB.ClassName !== 'BasePart') {
      return [];
    }
    const AllowedA = ShapeTouchSides[PartA.Shape || 'Block'] ?? ShapeTouchSides.Block;
    const AllowedB = ShapeTouchSides[PartB.Shape || 'Block'] ?? ShapeTouchSides.Block;
    const FacesA = GetPartFacesWorld(PartA).filter((Face) => AllowedA.has(Face.Side));
    const FacesB = GetPartFacesWorld(PartB).filter((Face) => AllowedB.has(Face.Side));
    const Pairs = [];
    for (const FaceA of FacesA) {
      for (const FaceB of FacesB) {
        if (FacesTouch(FaceA, FaceB)) {
          Pairs.push({
            SideA: FaceA.Side,
            SurfaceA: FaceA.Surface,
            SideB: FaceB.Side,
            SurfaceB: FaceB.Surface
          });
        }
      }
    }
    return Pairs;
  }

  function BuildHingeTriangles(Item) {
    if (!Item || Item.ClassName !== 'BasePart' ||
      !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
      return [];
    }
    const Faces = GetPartFacesWorld(Item).filter((Face) => Face.Surface === 'Hinge');
    if (Faces.length === 0) {
      return [];
    }

    const Segments = 14;
    const Output = [];
    for (const Face of Faces) {
      const Radius = Math.min(0.2, Math.max(0.05, Math.min(Face.HalfU, Face.HalfV) * 0.4));
      const BaseOffset = -0.02;
      const TipOffset = 0.55;
      const BaseCenter = [
        Face.Center[0] + Face.Normal[0] * BaseOffset,
        Face.Center[1] + Face.Normal[1] * BaseOffset,
        Face.Center[2] + Face.Normal[2] * BaseOffset
      ];
      const TipCenter = [
        Face.Center[0] + Face.Normal[0] * TipOffset,
        Face.Center[1] + Face.Normal[1] * TipOffset,
        Face.Center[2] + Face.Normal[2] * TipOffset
      ];
      const NegNormal = [-Face.Normal[0], -Face.Normal[1], -Face.Normal[2]];
      const RingBase = [];
      const RingTip = [];
      const RingNormals = [];

      for (let Segment = 0; Segment < Segments; Segment += 1) {
        const Angle = Segment / Segments * Math.PI * 2;
        const Cos = Math.cos(Angle);
        const Sin = Math.sin(Angle);
        const Radial = Normalize([
          Face.AxisU[0] * Cos + Face.AxisV[0] * Sin,
          Face.AxisU[1] * Cos + Face.AxisV[1] * Sin,
          Face.AxisU[2] * Cos + Face.AxisV[2] * Sin
        ]);
        RingNormals.push(Radial);
        RingBase.push([
          BaseCenter[0] + Radial[0] * Radius,
          BaseCenter[1] + Radial[1] * Radius,
          BaseCenter[2] + Radial[2] * Radius
        ]);
        RingTip.push([
          TipCenter[0] + Radial[0] * Radius,
          TipCenter[1] + Radial[1] * Radius,
          TipCenter[2] + Radial[2] * Radius
        ]);
      }

      const PushTri = (PosA, NormA, PosB, NormB, PosC, NormC) => {
        const E1 = [PosB[0] - PosA[0], PosB[1] - PosA[1], PosB[2] - PosA[2]];
        const E2 = [PosC[0] - PosA[0], PosC[1] - PosA[1], PosC[2] - PosA[2]];
        const Hint = [
          NormA[0] + NormB[0] + NormC[0],
          NormA[1] + NormB[1] + NormC[1],
          NormA[2] + NormB[2] + NormC[2]
        ];
        const Flip = Dot(Cross(E1, E2), Hint) < 0;
        const Order = Flip
          ? [[PosA, NormA], [PosC, NormC], [PosB, NormB]]
          : [[PosA, NormA], [PosB, NormB], [PosC, NormC]];
        for (const [Position, Normal] of Order) {
          Output.push({ Position, Normal, Uv: [0, 0], SurfaceType: 0 });
        }
      };

      for (let Segment = 0; Segment < Segments; Segment += 1) {
        const Next = (Segment + 1) % Segments;
        PushTri(
          RingBase[Segment], RingNormals[Segment],
          RingTip[Segment], RingNormals[Segment],
          RingTip[Next], RingNormals[Next]
        );
        PushTri(
          RingBase[Segment], RingNormals[Segment],
          RingTip[Next], RingNormals[Next],
          RingBase[Next], RingNormals[Next]
        );
        PushTri(TipCenter, Face.Normal, RingTip[Segment], Face.Normal, RingTip[Next], Face.Normal);
        PushTri(BaseCenter, NegNormal, RingBase[Next], NegNormal, RingBase[Segment], NegNormal);
      }
    }
    return Output;
  }

  const Shapes = {
    Block: CreateBlock(),
    Wedge: CreateWedge(),
    Cylinder: CreateCylinder(),
    Ball: CreateBall()
  };

  window.PartGeometry = {
    Shapes,
    SurfaceSides,
    SurfaceTypes,
    GetDefaultSurfaceTypes,
    GetSurfaceTypes,
    GetSurfaceTypeIndex,
    GetSideFromNormal,
    GetFaceUv,
    GetPartFacesWorld,
    FindTouchingSurfacePairs,
    BuildHingeTriangles,
    GetShape(Shape) {
      return Shapes[Shape];
    },
    GetRotationMatrix,
    MatrixToRotation,
    RotateRotation,
    TransformVector,
    AxisAngleMatrix,
    GetWorldHalfExtents,
    GetLocalAxisForWorldAxis,
    BuildTriangles(Item) {
      if (!Item || !Array.isArray(Item.Size) || !Array.isArray(Item.Position)) {
        return null;
      }
      const Shape = Item.Shape || 'Block';
      const Matrix = GetRotationMatrix(Item.Rotation);
      const Surfaces = GetSurfaceTypes(Item);
      if (Shape === 'Block') {
        return BuildBlockTriangles(Item.Size, Item.Position, Matrix, Surfaces);
      }
      if (Shape === 'Wedge') {
        return BuildWedgeTriangles(Item.Size, Item.Position, Matrix, Surfaces);
      }
      if (Shape === 'Cylinder') {
        return BuildCylinderTriangles(Item.Size, Item.Position, Matrix, Surfaces);
      }
      return null;
    }
  };
})();
