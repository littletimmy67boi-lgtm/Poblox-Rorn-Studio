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
    if (Math.abs(Math.abs(SinX) - 1) > 1e-7) {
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
  const SurfaceTypes = ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge', 'Motor'];
  const SurfaceTypeIndices = {
    Smooth: 0,
    Studs: 1,
    Inlets: 2,
    SuperGlue: 3,
    Hinge: 4,
    Motor: 5
  };

  function IsPinSurface(Surface) {
    return Surface === 'Hinge' || Surface === 'Motor';
  }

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

  function IsBasePart(Item) {
    return Boolean(Item && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat'));
  }

  function BuildBlockTriangles(Size, Offset, Matrix = IdentityMatrix, Surfaces = GetDefaultSurfaceTypes('Block'), Face = null) {
    const [Sx, Sy, Sz] = Size;
    const Hx = Sx / 2;
    const Hy = Sy / 2;
    const Hz = Sz / 2;
    const Bevel = Math.min(BevelSize, Sx * 0.2, Sy * 0.2, Sz * 0.2);
    const Ix = Hx - Bevel;
    const Iy = Hy - Bevel;
    const Iz = Hz - Bevel;
    const Output = [];
    const TopPoints = [[-Ix, Hy, -Iz], [-Ix, Hy, Iz], [Ix, Hy, Iz], [Ix, Hy, -Iz]];
    const BackPoints = [[Ix, -Iy, -Hz], [-Ix, -Iy, -Hz], [-Ix, Iy, -Hz], [Ix, Iy, -Hz]];
    const FaceInfo = (Side) => {
      if (Face === 'Smile' && Side === 'Back') {
        const InvX = Sx > 0 ? 1 / Sx : 1;
        const InvY = Sy > 0 ? 1 / Sy : 1;
        return {
          Size,
          Side,
          SurfaceTypeIndex: 6,
          Uvs: BackPoints.map((Point) => {
            const [U, V] = GetFaceUv(Point, Size, 'Back');
            return [U * InvX, V * InvY];
          })
        };
      }
      return {
        Size,
        Side,
        SurfaceTypeIndex: GetSurfaceTypeIndex(Surfaces[Side])
      };
    };

    PushPolygon(Output, [[Hx, -Iy, -Iz], [Hx, Iy, -Iz], [Hx, Iy, Iz], [Hx, -Iy, Iz]], [1, 0, 0], Offset, null, Matrix, FaceInfo('Right'));
    PushPolygon(Output, [[-Hx, -Iy, Iz], [-Hx, Iy, Iz], [-Hx, Iy, -Iz], [-Hx, -Iy, -Iz]], [-1, 0, 0], Offset, null, Matrix, FaceInfo('Left'));
    PushPolygon(Output, TopPoints, [0, 1, 0], Offset, null, Matrix, FaceInfo('Top'));
    PushPolygon(Output, [[-Ix, -Hy, Iz], [-Ix, -Hy, -Iz], [Ix, -Hy, -Iz], [Ix, -Hy, Iz]], [0, -1, 0], Offset, null, Matrix, FaceInfo('Bottom'));
    PushPolygon(Output, [[-Ix, -Iy, Hz], [Ix, -Iy, Hz], [Ix, Iy, Hz], [-Ix, Iy, Hz]], [0, 0, 1], Offset, null, Matrix, FaceInfo('Front'));
    PushPolygon(Output, BackPoints, [0, 0, -1], Offset, null, Matrix, FaceInfo('Back'));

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
    const Bevel = Math.min(BevelSize, Sx * 0.2, Sy * 0.2, Sz * 0.2);
    const SideBevel = Math.min(
      Bevel,
      Sy * 0.65 / (1 + BackFactor),
      Sz * 0.65 / (1 + BottomFactor)
    );
    const Ix = Hx - Bevel;
    const Iy = Hy - SideBevel;
    const Iz = Hz - SideBevel;
    const SideTopY = Hy - SideBevel * BackFactor;
    const SideFrontZ = Hz - SideBevel * BottomFactor;
    const TopSlopeInset = Math.min(Bevel, SlopeLength * 0.2);
    const BotSlopeInset = Math.min(Bevel, SlopeLength * 0.2);
    const SlopeTopY = Hy - TopSlopeInset * NsZ;
    const SlopeTopZ = -Hz + TopSlopeInset * NsY;
    const SlopeBotY = -Hy + BotSlopeInset * NsZ;
    const SlopeBotZ = Hz - BotSlopeInset * NsY;
    const BackTopY = Math.max(-Iy + 1e-4, Math.min(Hy - Bevel, SlopeTopY - Bevel * 0.25));
    const BottomFrontZ = Math.max(-Iz + 1e-4, Math.min(Hz - Bevel, SlopeBotZ - Bevel * 0.25));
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
        [-Ix + Hx, SlopeLength - TopSlopeInset],
        [-Ix + Hx, BotSlopeInset],
        [Ix + Hx, BotSlopeInset],
        [Ix + Hx, SlopeLength - TopSlopeInset]
      ]
    };

    PushPolygon(Output, [[-Ix, -Iy, -Hz], [-Ix, BackTopY, -Hz], [Ix, BackTopY, -Hz], [Ix, -Iy, -Hz]], BackNormal, Offset, null, Matrix, FaceInfo('Back'));
    PushPolygon(Output, [[-Ix, -Hy, -Iz], [Ix, -Hy, -Iz], [Ix, -Hy, BottomFrontZ], [-Ix, -Hy, BottomFrontZ]], BottomNormal, Offset, null, Matrix, FaceInfo('Bottom'));
    PushPolygon(Output, [[-Ix, SlopeTopY, SlopeTopZ], [-Ix, SlopeBotY, SlopeBotZ], [Ix, SlopeBotY, SlopeBotZ], [Ix, SlopeTopY, SlopeTopZ]], SlopeNormal, Offset, null, Matrix, SlopeInfo);

    for (const SxSign of [-1, 1]) {
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, SideTopY, -Iz], [SxSign * Hx, -Iy, SideFrontZ]],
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
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, SideTopY, -Iz], [SxSign * Ix, BackTopY, -Hz], [SxSign * Ix, -Iy, -Hz]],
        [SxSign, 0, -1],
        Offset,
        [SideNormal, SideNormal, BackNormal, BackNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, -Iz], [SxSign * Hx, -Iy, SideFrontZ], [SxSign * Ix, -Hy, BottomFrontZ], [SxSign * Ix, -Hy, -Iz]],
        [SxSign, -1, 0],
        Offset,
        [SideNormal, SideNormal, BottomNormal, BottomNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, SideTopY, -Iz], [SxSign * Hx, -Iy, SideFrontZ], [SxSign * Ix, SlopeBotY, SlopeBotZ], [SxSign * Ix, SlopeTopY, SlopeTopZ]],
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
        [[SxSign * Hx, SideTopY, -Iz], [SxSign * Ix, BackTopY, -Hz], [SxSign * Ix, SlopeTopY, SlopeTopZ]],
        [SxSign, NsY, NsZ - 1],
        Offset,
        [SideNormal, BackNormal, SlopeNormal],
        Matrix
      );
      PushPolygon(
        Output,
        [[SxSign * Hx, -Iy, SideFrontZ], [SxSign * Ix, -Hy, BottomFrontZ], [SxSign * Ix, SlopeBotY, SlopeBotZ]],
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
      const SideName = GetSideFromNormal(Normalize([MidCos / Rx, 0, MidSin / Rz]));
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

  function ClampValue(Value, Min, Max) {
    return Math.max(Min, Math.min(Max, Value));
  }

  function GetHingePinSpec(Face) {
    const Radius = Math.min(0.2, Math.max(0.05, Math.min(Face.HalfU, Face.HalfV) * 0.4));
    return {
      Radius,
      BaseOffset: -0.02,
      TipOffset: 0.55
    };
  }

  function ProjectPointOntoEllipse2D(X, Z, Rx, Rz) {
    if (Rx <= 0 || Rz <= 0) {
      return [0, 0];
    }
    const Nx = X / Rx;
    const Nz = Z / Rz;
    if (Nx * Nx + Nz * Nz <= 1) {
      return [X, Z];
    }
    if (Math.abs(Rx - Rz) < 1e-6) {
      const Len = Math.hypot(X, Z);
      return Len > 1e-8 ? [X * Rx / Len, Z * Rz / Len] : [Rx, 0];
    }
    const AbsX = Math.abs(X);
    const AbsZ = Math.abs(Z);
    let T = Math.max(Rx * AbsX - Rx * Rx, Rz * AbsZ - Rz * Rz);
    for (let Iter = 0; Iter < 8; Iter += 1) {
      const Dx = Math.max(1e-8, T + Rx * Rx);
      const Dz = Math.max(1e-8, T + Rz * Rz);
      const TermX = (Rx * AbsX) / Dx;
      const TermZ = (Rz * AbsZ) / Dz;
      const F = TermX * TermX + TermZ * TermZ - 1;
      if (Math.abs(F) < 1e-9) {
        break;
      }
      const Df = -2 * ((TermX * TermX) / Dx + (TermZ * TermZ) / Dz);
      if (Math.abs(Df) < 1e-12) {
        break;
      }
      T -= F / Df;
    }
    const Cx = (Rx * Rx * AbsX) / Math.max(1e-8, T + Rx * Rx);
    const Cz = (Rz * Rz * AbsZ) / Math.max(1e-8, T + Rz * Rz);
    return [X < 0 ? -Cx : Cx, Z < 0 ? -Cz : Cz];
  }

  function ProjectPointOntoEllipsoid(X, Y, Z, Rx, Ry, Rz) {
    if (Rx <= 0 || Ry <= 0 || Rz <= 0) {
      return [0, 0, 0];
    }
    const Nx = X / Rx;
    const Ny = Y / Ry;
    const Nz = Z / Rz;
    if (Nx * Nx + Ny * Ny + Nz * Nz <= 1) {
      return [X, Y, Z];
    }
    if (Math.abs(Rx - Ry) < 1e-6 && Math.abs(Ry - Rz) < 1e-6) {
      const Len = Math.hypot(X, Y, Z);
      return Len > 1e-8 ? [X * Rx / Len, Y * Ry / Len, Z * Rz / Len] : [Rx, 0, 0];
    }
    const Ax = Math.abs(X);
    const Ay = Math.abs(Y);
    const Az = Math.abs(Z);
    let T = Math.max(Rx * Ax - Rx * Rx, Ry * Ay - Ry * Ry, Rz * Az - Rz * Rz);
    for (let Iter = 0; Iter < 8; Iter += 1) {
      const Dx = Math.max(1e-8, T + Rx * Rx);
      const Dy = Math.max(1e-8, T + Ry * Ry);
      const Dz = Math.max(1e-8, T + Rz * Rz);
      const Tx = (Rx * Ax) / Dx;
      const Ty = (Ry * Ay) / Dy;
      const Tz = (Rz * Az) / Dz;
      const F = Tx * Tx + Ty * Ty + Tz * Tz - 1;
      if (Math.abs(F) < 1e-9) {
        break;
      }
      const Df = -2 * ((Tx * Tx) / Dx + (Ty * Ty) / Dy + (Tz * Tz) / Dz);
      if (Math.abs(Df) < 1e-12) {
        break;
      }
      T -= F / Df;
    }
    return [
      (X < 0 ? -1 : 1) * (Rx * Rx * Ax) / Math.max(1e-8, T + Rx * Rx),
      (Y < 0 ? -1 : 1) * (Ry * Ry * Ay) / Math.max(1e-8, T + Ry * Ry),
      (Z < 0 ? -1 : 1) * (Rz * Rz * Az) / Math.max(1e-8, T + Rz * Rz)
    ];
  }

  function ClosestPointOnSegment2D(Py, Pz, Ay, Az, By, Bz) {
    const Dy = By - Ay;
    const Dz = Bz - Az;
    const LenSq = Dy * Dy + Dz * Dz;
    if (LenSq < 1e-12) {
      return [Ay, Az];
    }
    const T = ClampValue(((Py - Ay) * Dy + (Pz - Az) * Dz) / LenSq, 0, 1);
    return [Ay + Dy * T, Az + Dz * T];
  }

  function ProjectPointOntoWedge(X, Y, Z, Sx, Sy, Sz) {
    const Hx = Sx / 2;
    const Hy = Sy / 2;
    const Hz = Sz / 2;
    const Cx = ClampValue(X, -Hx, Hx);
    if (Y >= -Hy && Z >= -Hz && (Y / Sy + Z / Sz) <= 0) {
      return [Cx, Y, Z];
    }
    const Edges = [
      ClosestPointOnSegment2D(Y, Z, -Hy, -Hz, -Hy, Hz),
      ClosestPointOnSegment2D(Y, Z, -Hy, -Hz, Hy, -Hz),
      ClosestPointOnSegment2D(Y, Z, Hy, -Hz, -Hy, Hz)
    ];
    let Best = Edges[0];
    let BestDistSq = Infinity;
    for (const Candidate of Edges) {
      const Dy = Candidate[0] - Y;
      const Dz = Candidate[1] - Z;
      const DistSq = Dy * Dy + Dz * Dz;
      if (DistSq < BestDistSq) {
        BestDistSq = DistSq;
        Best = Candidate;
      }
    }
    return [Cx, Best[0], Best[1]];
  }

  function WorldToLocalPoint(Part, Matrix, WorldPoint) {
    const Dx = WorldPoint[0] - Part.Position[0];
    const Dy = WorldPoint[1] - Part.Position[1];
    const Dz = WorldPoint[2] - Part.Position[2];
    return [
      Matrix[0] * Dx + Matrix[3] * Dy + Matrix[6] * Dz,
      Matrix[1] * Dx + Matrix[4] * Dy + Matrix[7] * Dz,
      Matrix[2] * Dx + Matrix[5] * Dy + Matrix[8] * Dz
    ];
  }

  function LocalToWorldPoint(Part, Matrix, LocalPoint) {
    const WorldPoint = TransformVector(Matrix, LocalPoint);
    return [
      Part.Position[0] + WorldPoint[0],
      Part.Position[1] + WorldPoint[1],
      Part.Position[2] + WorldPoint[2]
    ];
  }

  function ProjectLocalPointOntoShapeVolume(Shape, Size, Lx, Ly, Lz) {
    const Hx = Size[0] / 2;
    const Hy = Size[1] / 2;
    const Hz = Size[2] / 2;
    if (Shape === 'Ball') {
      return ProjectPointOntoEllipsoid(Lx, Ly, Lz, Hx, Hy, Hz);
    }
    if (Shape === 'Cylinder') {
      const [Cx, Cz] = ProjectPointOntoEllipse2D(Lx, Lz, Hx, Hz);
      return [Cx, ClampValue(Ly, -Hy, Hy), Cz];
    }
    if (Shape === 'Wedge') {
      return ProjectPointOntoWedge(Lx, Ly, Lz, Size[0], Size[1], Size[2]);
    }
    return [
      ClampValue(Lx, -Hx, Hx),
      ClampValue(Ly, -Hy, Hy),
      ClampValue(Lz, -Hz, Hz)
    ];
  }

  function ProjectWorldPointOntoPartVolume(Part, WorldPoint) {
    const Matrix = GetRotationMatrix(Part.Rotation);
    const [Lx, Ly, Lz] = WorldToLocalPoint(Part, Matrix, WorldPoint);
    const Clamped = ProjectLocalPointOntoShapeVolume(Part.Shape || 'Block', Part.Size, Lx, Ly, Lz);
    return LocalToWorldPoint(Part, Matrix, Clamped);
  }

  function ClosestHingePinPointOnPart(HingeFace, OtherPart) {
    if (!HingeFace || !OtherPart || !Array.isArray(OtherPart.Position) || !Array.isArray(OtherPart.Size)) {
      return null;
    }
    const { Radius, BaseOffset, TipOffset } = GetHingePinSpec(HingeFace);

    const ProjectHinge = (WorldPoint) => {
      const RelX = WorldPoint[0] - HingeFace.Center[0];
      const RelY = WorldPoint[1] - HingeFace.Center[1];
      const RelZ = WorldPoint[2] - HingeFace.Center[2];
      const T = ClampValue(
        RelX * HingeFace.Normal[0] + RelY * HingeFace.Normal[1] + RelZ * HingeFace.Normal[2],
        BaseOffset,
        TipOffset
      );
      let U = RelX * HingeFace.AxisU[0] + RelY * HingeFace.AxisU[1] + RelZ * HingeFace.AxisU[2];
      let V = RelX * HingeFace.AxisV[0] + RelY * HingeFace.AxisV[1] + RelZ * HingeFace.AxisV[2];
      const Radial = Math.hypot(U, V);
      if (Radial > Radius && Radial > 1e-8) {
        const Scale = Radius / Radial;
        U *= Scale;
        V *= Scale;
      }
      return [
        HingeFace.Center[0] + HingeFace.Normal[0] * T + HingeFace.AxisU[0] * U + HingeFace.AxisV[0] * V,
        HingeFace.Center[1] + HingeFace.Normal[1] * T + HingeFace.AxisU[1] * U + HingeFace.AxisV[1] * V,
        HingeFace.Center[2] + HingeFace.Normal[2] * T + HingeFace.AxisU[2] * U + HingeFace.AxisV[2] * V
      ];
    };

    let HingePoint = [
      HingeFace.Center[0] + HingeFace.Normal[0] * ((BaseOffset + TipOffset) * 0.5),
      HingeFace.Center[1] + HingeFace.Normal[1] * ((BaseOffset + TipOffset) * 0.5),
      HingeFace.Center[2] + HingeFace.Normal[2] * ((BaseOffset + TipOffset) * 0.5)
    ];
    let PartPoint = ProjectWorldPointOntoPartVolume(OtherPart, HingePoint);
    for (let Iter = 0; Iter < 16; Iter += 1) {
      HingePoint = ProjectHinge(PartPoint);
      PartPoint = ProjectWorldPointOntoPartVolume(OtherPart, HingePoint);
    }
    HingePoint = ProjectHinge(PartPoint);

    const Dist = Math.hypot(
      PartPoint[0] - HingePoint[0],
      PartPoint[1] - HingePoint[1],
      PartPoint[2] - HingePoint[2]
    );
    const RelPartX = PartPoint[0] - HingeFace.Center[0];
    const RelPartY = PartPoint[1] - HingeFace.Center[1];
    const RelPartZ = PartPoint[2] - HingeFace.Center[2];
    const NormalProj = RelPartX * HingeFace.Normal[0] +
      RelPartY * HingeFace.Normal[1] +
      RelPartZ * HingeFace.Normal[2];
    if (Dist > 0.04 || NormalProj < -0.06 || NormalProj > TipOffset + 0.04) {
      return null;
    }
    return { HingePoint, PartPoint, Dist, NormalProj };
  }

  function DoesPartTouchHingePin(HingeFace, OtherPart) {
    return ClosestHingePinPointOnPart(HingeFace, OtherPart) !== null;
  }

  function PickFacingSide(HingeFace, Faces) {
    let BestFace = Faces[0] || null;
    let BestDot = Infinity;
    for (const Face of Faces) {
      const Alignment = Dot(Face.Normal, HingeFace.Normal);
      if (Alignment < BestDot) {
        BestDot = Alignment;
        BestFace = Face;
      }
    }
    return BestFace;
  }

  function ProjectPointOntoEllipseArc2D(X, Z, Rx, Rz, MinAngle, MaxAngle) {
    const Span = MaxAngle - MinAngle;
    const MidAngle = (MinAngle + MaxAngle) * 0.5;
    let BestAngle = MidAngle;
    let BestDistSq = Infinity;
    const Samples = 8;
    for (let I = 0; I <= Samples; I += 1) {
      const Angle = MinAngle + (I / Samples) * Span;
      const Dx = Rx * Math.cos(Angle) - X;
      const Dz = Rz * Math.sin(Angle) - Z;
      const DistSq = Dx * Dx + Dz * Dz;
      if (DistSq < BestDistSq) {
        BestDistSq = DistSq;
        BestAngle = Angle;
      }
    }
    if (Math.abs(Rx - Rz) < 1e-6) {
      const Raw = (Math.abs(X) > 1e-8 || Math.abs(Z) > 1e-8)
        ? Math.atan2(Z, X)
        : MidAngle;
      const Diff = Math.atan2(Math.sin(Raw - MidAngle), Math.cos(Raw - MidAngle));
      BestAngle = ClampValue(MidAngle + Diff, MinAngle, MaxAngle);
    } else {
      let Angle = BestAngle;
      for (let Iter = 0; Iter < 6; Iter += 1) {
        const Cos = Math.cos(Angle);
        const Sin = Math.sin(Angle);
        const Grad = -Rx * Sin * (Rx * Cos - X) + Rz * Cos * (Rz * Sin - Z);
        const Hess = (Rx * Rx - Rz * Rz) * Math.cos(2 * Angle) + Rx * X * Cos + Rz * Z * Sin;
        if (Math.abs(Grad) < 1e-8) {
          break;
        }
        const Step = Hess > 1e-6 ? ClampValue(-Grad / Hess, -0.25, 0.25) : -Math.sign(Grad) * 0.08;
        const Candidate = ClampValue(Angle + Step, MinAngle, MaxAngle);
        const Dx = Rx * Math.cos(Candidate) - X;
        const Dz = Rz * Math.sin(Candidate) - Z;
        const CandDistSq = Dx * Dx + Dz * Dz;
        if (CandDistSq <= BestDistSq) {
          BestDistSq = CandDistSq;
          Angle = Candidate;
        } else {
          break;
        }
      }
      BestAngle = Angle;
    }
    return [Rx * Math.cos(BestAngle), Rz * Math.sin(BestAngle)];
  }

  function ClampUnitNormalToSector(Normal, Def) {
    const Axis = Def.Axis;
    const AxisU = Def.AxisU;
    const AxisV = Def.AxisV;
    const Sign = Def.Normal[Axis];
    const A = Sign * Normal[Axis];
    const U = Normal[AxisU];
    const V = Normal[AxisV];
    if (A >= Math.abs(U) && A >= Math.abs(V) && A > 0) {
      return Normal;
    }
    const Candidates = [[1, 0, 0]];
    for (const S of [-1, 1]) {
      const W1 = A + S * U;
      const T1 = W1 > 1e-6 ? ClampValue((2 * V) / W1, -1, 1) : (V >= 0 ? 1 : -1);
      Candidates.push([1, S, T1]);
      const W2 = A + S * V;
      const T2 = W2 > 1e-6 ? ClampValue((2 * U) / W2, -1, 1) : (U >= 0 ? 1 : -1);
      Candidates.push([1, T2, S]);
    }
    let Best = [1, 0, 0];
    let BestScore = -Infinity;
    for (const [Ca, Cu, Cv] of Candidates) {
      const Len = Math.hypot(Ca, Cu, Cv);
      const Score = (A * Ca + U * Cu + V * Cv) / Len;
      if (Score > BestScore) {
        BestScore = Score;
        Best = [Ca / Len, Cu / Len, Cv / Len];
      }
    }
    const Out = [0, 0, 0];
    Out[Axis] = Sign * Best[0];
    Out[AxisU] = Best[1];
    Out[AxisV] = Best[2];
    return Out;
  }

  function GetGluePatches(Part) {
    const Surfaces = GetSurfaceTypes(Part);
    const Shape = Part.Shape || 'Block';
    const [Sx, Sy, Sz] = Part.Size;
    const Patches = [];
    if (Shape === 'Wedge') {
      for (const Side of ['Bottom', 'Back', 'Left', 'Right']) {
        if (Surfaces[Side] === 'SuperGlue') {
          Patches.push({ Side, Kind: `Wedge${Side}` });
        }
      }
      const SlopeSurface = Surfaces.Top !== 'Smooth' ? Surfaces.Top : Surfaces.Front;
      if (SlopeSurface === 'SuperGlue') {
        Patches.push({ Side: Sz >= Sy ? 'Top' : 'Front', Kind: 'WedgeSlope' });
      }
      return Patches;
    }
    for (const Side of SurfaceSides) {
      if (Surfaces[Side] !== 'SuperGlue') {
        continue;
      }
      if (Shape === 'Cylinder') {
        Patches.push({
          Side,
          Kind: (Side === 'Top' || Side === 'Bottom') ? 'CylinderCap' : 'CylinderBarrel'
        });
      } else if (Shape === 'Ball') {
        Patches.push({ Side, Kind: 'BallSector' });
      } else {
        Patches.push({ Side, Kind: 'BlockFace' });
      }
    }
    return Patches;
  }

  function ProjectLocalPointOntoGluePatch(Size, Patch, LocalPoint) {
    const [Sx, Sy, Sz] = Size;
    const Hx = Sx / 2;
    const Hy = Sy / 2;
    const Hz = Sz / 2;
    const [Lx, Ly, Lz] = LocalPoint;
    const EdgeMargin = 0.015;

    if (Patch.Kind === 'BlockFace') {
      const Def = LocalFaceDefs.find((Entry) => Entry.Side === Patch.Side);
      const Hu = Size[Def.AxisU] / 2;
      const Hv = Size[Def.AxisV] / 2;
      const Cu = ClampValue(LocalPoint[Def.AxisU], -Hu, Hu);
      const Cv = ClampValue(LocalPoint[Def.AxisV], -Hv, Hv);
      const Point = [0, 0, 0];
      Point[Def.Axis] = Def.Normal[Def.Axis] * (Size[Def.Axis] / 2);
      Point[Def.AxisU] = Cu;
      Point[Def.AxisV] = Cv;
      const Center = [0, 0, 0];
      Center[Def.Axis] = Point[Def.Axis];
      return {
        Point,
        Normal: Def.Normal,
        Center,
        Flat: true,
        OnPerimeter: (Hu - Math.abs(Cu) <= EdgeMargin) || (Hv - Math.abs(Cv) <= EdgeMargin)
      };
    }

    if (Patch.Kind === 'WedgeSlope') {
      const SlopeLen = Math.hypot(Sy, Sz) || 1;
      const T = ClampValue(((Ly - Hy) * (-Sy) + (Lz + Hz) * Sz) / (SlopeLen * SlopeLen), 0, 1);
      const Cx = ClampValue(Lx, -Hx, Hx);
      return {
        Point: [Cx, Hy - T * Sy, -Hz + T * Sz],
        Normal: [0, Sz / SlopeLen, Sy / SlopeLen],
        Center: [0, 0, 0],
        Flat: true,
        OnPerimeter: (Hx - Math.abs(Cx) <= EdgeMargin) ||
          (T * SlopeLen <= EdgeMargin) ||
          ((1 - T) * SlopeLen <= EdgeMargin)
      };
    }

    if (Patch.Kind === 'WedgeBottom') {
      const Cx = ClampValue(Lx, -Hx, Hx);
      const Cz = ClampValue(Lz, -Hz, Hz);
      return {
        Point: [Cx, -Hy, Cz],
        Normal: [0, -1, 0],
        Center: [0, -Hy, 0],
        Flat: true,
        OnPerimeter: (Hx - Math.abs(Cx) <= EdgeMargin) || (Hz - Math.abs(Cz) <= EdgeMargin)
      };
    }

    if (Patch.Kind === 'WedgeBack') {
      const Cx = ClampValue(Lx, -Hx, Hx);
      const Cy = ClampValue(Ly, -Hy, Hy);
      return {
        Point: [Cx, Cy, -Hz],
        Normal: [0, 0, -1],
        Center: [0, 0, -Hz],
        Flat: true,
        OnPerimeter: (Hx - Math.abs(Cx) <= EdgeMargin) || (Hy - Math.abs(Cy) <= EdgeMargin)
      };
    }

    if (Patch.Kind === 'WedgeLeft' || Patch.Kind === 'WedgeRight') {
      const Sign = Patch.Kind === 'WedgeRight' ? 1 : -1;
      const SlopeLen = Math.hypot(Sy, Sz) || 1;
      let Cy = Ly;
      let Cz = Lz;
      if (Cy < -Hy || Cz < -Hz || (Cy / Sy + Cz / Sz) > 0) {
        const Edges = [
          ClosestPointOnSegment2D(Ly, Lz, -Hy, -Hz, -Hy, Hz),
          ClosestPointOnSegment2D(Ly, Lz, -Hy, -Hz, Hy, -Hz),
          ClosestPointOnSegment2D(Ly, Lz, Hy, -Hz, -Hy, Hz)
        ];
        let Best = Edges[0];
        let BestDistSq = Infinity;
        for (const Candidate of Edges) {
          const Dy = Candidate[0] - Ly;
          const Dz = Candidate[1] - Lz;
          const DistSq = Dy * Dy + Dz * Dz;
          if (DistSq < BestDistSq) {
            BestDistSq = DistSq;
            Best = Candidate;
          }
        }
        [Cy, Cz] = Best;
      }
      const DistSlope = -(Cy * Sz + Cz * Sy) / SlopeLen;
      return {
        Point: [Sign * Hx, Cy, Cz],
        Normal: [Sign, 0, 0],
        Center: [Sign * Hx, -Hy / 3, -Hz / 3],
        Flat: true,
        OnPerimeter: (Cy + Hy <= EdgeMargin) || (Cz + Hz <= EdgeMargin) || (DistSlope <= EdgeMargin)
      };
    }

    if (Patch.Kind === 'CylinderCap') {
      const Sign = Patch.Side === 'Top' ? 1 : -1;
      const [Cx, Cz] = ProjectPointOntoEllipse2D(Lx, Lz, Hx, Hz);
      const RimRatio = Math.hypot(Cx / Math.max(Hx, 1e-4), Cz / Math.max(Hz, 1e-4));
      return {
        Point: [Cx, Sign * Hy, Cz],
        Normal: [0, Sign, 0],
        Center: [0, Sign * Hy, 0],
        Flat: true,
        OnPerimeter: (1 - RimRatio) * Math.min(Hx, Hz) <= EdgeMargin
      };
    }

    if (Patch.Kind === 'CylinderBarrel') {
      const Cy = ClampValue(Ly, -Hy, Hy);
      const Split = Math.atan2(Hz, Hx);
      const AngleSpans = {
        Right: [-Split, Split],
        Front: [Split, Math.PI - Split],
        Left: [Math.PI - Split, Math.PI + Split],
        Back: [-Math.PI + Split, -Split]
      };
      const [MinAngle, MaxAngle] = AngleSpans[Patch.Side];
      const MidAngle = (MinAngle + MaxAngle) * 0.5;
      const [Cx, Cz] = ProjectPointOntoEllipseArc2D(Lx, Lz, Hx, Hz, MinAngle, MaxAngle);
      const Normal = Normalize([Cx / (Hx * Hx), 0, Cz / (Hz * Hz)]);
      return {
        Point: [Cx, Cy, Cz],
        Normal,
        Center: [Hx * Math.cos(MidAngle), 0, Hz * Math.sin(MidAngle)],
        Flat: false,
        OnPerimeter: false
      };
    }

    const Def = LocalFaceDefs.find((Entry) => Entry.Side === Patch.Side);
    let GuessNormal;
    if (Lx * Lx + Ly * Ly + Lz * Lz < 1e-10) {
      GuessNormal = Def.Normal;
    } else {
      const SurfPt = ProjectPointOntoEllipsoid(Lx, Ly, Lz, Hx, Hy, Hz);
      GuessNormal = Normalize([
        SurfPt[0] / (Hx * Hx),
        SurfPt[1] / (Hy * Hy),
        SurfPt[2] / (Hz * Hz)
      ]);
    }
    const Normal = ClampUnitNormalToSector(GuessNormal, Def);
    const Denom = Math.hypot(Hx * Normal[0], Hy * Normal[1], Hz * Normal[2]) || 1;
    return {
      Point: [
        (Hx * Hx * Normal[0]) / Denom,
        (Hy * Hy * Normal[1]) / Denom,
        (Hz * Hz * Normal[2]) / Denom
      ],
      Normal,
      Center: [
        Def.Normal[0] * Hx,
        Def.Normal[1] * Hy,
        Def.Normal[2] * Hz
      ],
      Flat: false,
      OnPerimeter: false
    };
  }

  function ComputeApproxDepthInShapeLocal(Shape, Size, Lx, Ly, Lz) {
    const Hx = Size[0] / 2;
    const Hy = Size[1] / 2;
    const Hz = Size[2] / 2;
    if (Shape === 'Ball') {
      return (1 - Math.hypot(Lx / Math.max(Hx, 1e-4), Ly / Math.max(Hy, 1e-4), Lz / Math.max(Hz, 1e-4))) *
        Math.min(Hx, Hy, Hz);
    }
    if (Shape === 'Cylinder') {
      return Math.min(
        Hy - Math.abs(Ly),
        (1 - Math.hypot(Lx / Math.max(Hx, 1e-4), Lz / Math.max(Hz, 1e-4))) * Math.min(Hx, Hz)
      );
    }
    if (Shape === 'Wedge') {
      const SlopeLen = Math.hypot(Size[1], Size[2]) || 1;
      return Math.min(
        Hx - Math.abs(Lx),
        Ly + Hy,
        Lz + Hz,
        -(Ly * Size[2] + Lz * Size[1]) / SlopeLen
      );
    }
    return Math.min(Hx - Math.abs(Lx), Hy - Math.abs(Ly), Hz - Math.abs(Lz));
  }

  function GetLocalOutwardNormalAtPoint(Shape, Size, Lx, Ly, Lz) {
    const Hx = Size[0] / 2;
    const Hy = Size[1] / 2;
    const Hz = Size[2] / 2;
    const Eps = 0.03;
    if (Shape === 'Ball') {
      const R = Math.hypot(Lx / Math.max(Hx, 1e-4), Ly / Math.max(Hy, 1e-4), Lz / Math.max(Hz, 1e-4));
      if (R < 1 - Eps / Math.max(Math.min(Hx, Hy, Hz), 1e-4) || R < 1e-6) {
        return null;
      }
      return Normalize([Lx / (Hx * Hx), Ly / (Hy * Hy), Lz / (Hz * Hz)]);
    }
    const Sum = [0, 0, 0];
    let Count = 0;
    const AddNormal = (Nx, Ny, Nz) => {
      Sum[0] += Nx;
      Sum[1] += Ny;
      Sum[2] += Nz;
      Count += 1;
    };
    if (Shape === 'Cylinder') {
      if (Ly >= Hy - Eps) AddNormal(0, 1, 0);
      if (Ly <= -Hy + Eps) AddNormal(0, -1, 0);
      const R = Math.hypot(Lx / Math.max(Hx, 1e-4), Lz / Math.max(Hz, 1e-4));
      if (R >= 1 - Eps / Math.max(Math.min(Hx, Hz), 1e-4) && (Lx * Lx + Lz * Lz) > 1e-10) {
        const Radial = Normalize([Lx / (Hx * Hx), 0, Lz / (Hz * Hz)]);
        AddNormal(Radial[0], Radial[1], Radial[2]);
      }
    } else if (Shape === 'Wedge') {
      const SlopeLen = Math.hypot(Size[1], Size[2]) || 1;
      const DistSlope = -(Ly * Size[2] + Lz * Size[1]) / SlopeLen;
      if (Lx >= Hx - Eps) AddNormal(1, 0, 0);
      if (Lx <= -Hx + Eps) AddNormal(-1, 0, 0);
      if (Ly <= -Hy + Eps) AddNormal(0, -1, 0);
      if (Lz <= -Hz + Eps) AddNormal(0, 0, -1);
      if (DistSlope <= Eps) AddNormal(0, Size[2] / SlopeLen, Size[1] / SlopeLen);
    } else {
      if (Lx >= Hx - Eps) AddNormal(1, 0, 0);
      if (Lx <= -Hx + Eps) AddNormal(-1, 0, 0);
      if (Ly >= Hy - Eps) AddNormal(0, 1, 0);
      if (Ly <= -Hy + Eps) AddNormal(0, -1, 0);
      if (Lz >= Hz - Eps) AddNormal(0, 0, 1);
      if (Lz <= -Hz + Eps) AddNormal(0, 0, -1);
    }
    if (Count === 0) {
      return null;
    }
    const Len = Math.hypot(Sum[0], Sum[1], Sum[2]);
    return Len > 1e-8 ? [Sum[0] / Len, Sum[1] / Len, Sum[2] / Len] : null;
  }

  function GetClosestSideOnPartAtPoint(Part, WorldPoint, OpposingNormal) {
    const Shape = Part.Shape || 'Block';
    const Matrix = GetRotationMatrix(Part.Rotation);
    const [Lx, Ly, Lz] = WorldToLocalPoint(Part, Matrix, WorldPoint);
    const [Sx, Sy, Sz] = Part.Size;
    const [Hx, Hy, Hz] = [Sx / 2, Sy / 2, Sz / 2];

    if (Shape === 'Wedge') {
      const SlopeLen = Math.hypot(Sy, Sz) || 1;
      const Candidates = [
        { Side: 'Bottom', Dist: Math.abs(Ly + Hy) },
        { Side: 'Back', Dist: Math.abs(Lz + Hz) },
        { Side: 'Left', Dist: Math.abs(Lx + Hx) },
        { Side: 'Right', Dist: Math.abs(Lx - Hx) },
        { Side: Sz >= Sy ? 'Top' : 'Front', Dist: Math.abs(-(Ly * Sz + Lz * Sy) / SlopeLen) }
      ];
      Candidates.sort((A, B) => A.Dist - B.Dist);
      return Candidates[0].Side;
    }
    if (Shape === 'Cylinder') {
      const CapDist = Hy - Math.abs(Ly);
      const RimDist = (1 - Math.hypot(Lx / Math.max(Hx, 1e-4), Lz / Math.max(Hz, 1e-4))) * Math.min(Hx, Hz);
      if (CapDist <= RimDist + 0.02) {
        return Ly >= 0 ? 'Top' : 'Bottom';
      }
      if (Lx * Lx + Lz * Lz > 1e-10) {
        return GetSideFromNormal(Normalize([Lx / (Hx * Hx), 0, Lz / (Hz * Hz)]));
      }
    }
    if (Shape === 'Ball') {
      if (Lx * Lx + Ly * Ly + Lz * Lz > 1e-10) {
        return GetSideFromNormal(Normalize([Lx / (Hx * Hx), Ly / (Hy * Hy), Lz / (Hz * Hz)]));
      }
    }
    const LocalOut = GetLocalOutwardNormalAtPoint(Shape, Part.Size, Lx, Ly, Lz);
    if (LocalOut) {
      return GetSideFromNormal(LocalOut);
    }
    const LocalOpp = [
      Matrix[0] * OpposingNormal[0] + Matrix[3] * OpposingNormal[1] + Matrix[6] * OpposingNormal[2],
      Matrix[1] * OpposingNormal[0] + Matrix[4] * OpposingNormal[1] + Matrix[7] * OpposingNormal[2],
      Matrix[2] * OpposingNormal[0] + Matrix[5] * OpposingNormal[1] + Matrix[8] * OpposingNormal[2]
    ];
    return GetSideFromNormal([-LocalOpp[0], -LocalOpp[1], -LocalOpp[2]]);
  }

  function DoesGlueSurfaceTouchPart(GluePart, Patch, OtherPart) {
    const GlueMatrix = GetRotationMatrix(GluePart.Rotation);
    const CenterPatch = ProjectLocalPointOntoGluePatch(GluePart.Size, Patch, [0, 0, 0]);
    const PatchCenterWorld = LocalToWorldPoint(GluePart, GlueMatrix, CenterPatch.Center);
    const MidSeed = [
      (GluePart.Position[0] + OtherPart.Position[0]) * 0.5,
      (GluePart.Position[1] + OtherPart.Position[1]) * 0.5,
      (GluePart.Position[2] + OtherPart.Position[2]) * 0.5
    ];
    const Seeds = [OtherPart.Position, PatchCenterWorld, MidSeed];

    let Best = null;
    for (const Seed of Seeds) {
      let LocalPt = WorldToLocalPoint(GluePart, GlueMatrix, Seed);
      let PatchProj = ProjectLocalPointOntoGluePatch(GluePart.Size, Patch, LocalPt);
      let WorldPtA = LocalToWorldPoint(GluePart, GlueMatrix, PatchProj.Point);
      let WorldPtB = ProjectWorldPointOntoPartVolume(OtherPart, WorldPtA);
      for (let Iter = 0; Iter < 12; Iter += 1) {
        LocalPt = WorldToLocalPoint(GluePart, GlueMatrix, WorldPtB);
        PatchProj = ProjectLocalPointOntoGluePatch(GluePart.Size, Patch, LocalPt);
        WorldPtA = LocalToWorldPoint(GluePart, GlueMatrix, PatchProj.Point);
        WorldPtB = ProjectWorldPointOntoPartVolume(OtherPart, WorldPtA);
      }
      const Dist = Math.hypot(
        WorldPtB[0] - WorldPtA[0],
        WorldPtB[1] - WorldPtA[1],
        WorldPtB[2] - WorldPtA[2]
      );
      if (!Best || Dist < Best.Dist) {
        Best = { PatchProj, WorldPtA, WorldPtB, Dist };
      }
    }

    if (!Best || Best.Dist > 0.06) {
      return null;
    }

    const WorldNormalA = TransformVector(GlueMatrix, Best.PatchProj.Normal);
    const OtherMatrix = GetRotationMatrix(OtherPart.Rotation);
    const OtherShape = OtherPart.Shape || 'Block';
    const [OLx, OLy, OLz] = WorldToLocalPoint(OtherPart, OtherMatrix, Best.WorldPtA);
    const DepthInOther = ComputeApproxDepthInShapeLocal(OtherShape, OtherPart.Size, OLx, OLy, OLz);

    if (DepthInOther <= 0.025) {
      const [BLx, BLy, BLz] = WorldToLocalPoint(OtherPart, OtherMatrix, Best.WorldPtB);
      const LocalNormalB = GetLocalOutwardNormalAtPoint(OtherShape, OtherPart.Size, BLx, BLy, BLz);
      if (LocalNormalB) {
        const WorldNormalB = TransformVector(OtherMatrix, LocalNormalB);
        if (Dot(WorldNormalA, WorldNormalB) > -0.15) {
          return null;
        }
      }
      if (Best.PatchProj.Flat && Best.PatchProj.OnPerimeter &&
        OtherShape !== 'Ball' && OtherShape !== 'Cylinder') {
        const Dx = PatchCenterWorld[0] - Best.WorldPtA[0];
        const Dy = PatchCenterWorld[1] - Best.WorldPtA[1];
        const Dz = PatchCenterWorld[2] - Best.WorldPtA[2];
        const Len = Math.hypot(Dx, Dy, Dz);
        if (Len > 1e-6) {
          const Step = Math.min(0.03, Len);
          const InwardPtA = [
            Best.WorldPtA[0] + (Dx / Len) * Step,
            Best.WorldPtA[1] + (Dy / Len) * Step,
            Best.WorldPtA[2] + (Dz / Len) * Step
          ];
          const InwardPtB = ProjectWorldPointOntoPartVolume(OtherPart, InwardPtA);
          const InwardDist = Math.hypot(
            InwardPtB[0] - InwardPtA[0],
            InwardPtB[1] - InwardPtA[1],
            InwardPtB[2] - InwardPtA[2]
          );
          if (InwardDist - Best.Dist >= Step * 0.9) {
            return null;
          }
        }
      }
    }

    return {
      SideA: Patch.Side,
      PointA: Best.WorldPtA,
      PointB: Best.WorldPtB,
      NormalA: WorldNormalA
    };
  }

  function FindTouchingSurfacePairs(PartA, PartB) {
    if (!PartA || !PartB || PartA === PartB ||
      !IsBasePart(PartA) || !IsBasePart(PartB)) {
      return [];
    }
    const RadiusA = Math.hypot(PartA.Size[0], PartA.Size[1], PartA.Size[2]) * 0.5;
    const RadiusB = Math.hypot(PartB.Size[0], PartB.Size[1], PartB.Size[2]) * 0.5;
    if (Math.hypot(
      PartB.Position[0] - PartA.Position[0],
      PartB.Position[1] - PartA.Position[1],
      PartB.Position[2] - PartA.Position[2]
    ) > RadiusA + RadiusB + 0.1) {
      return [];
    }

    const AllowedA = ShapeTouchSides[PartA.Shape || 'Block'] ?? ShapeTouchSides.Block;
    const AllowedB = ShapeTouchSides[PartB.Shape || 'Block'] ?? ShapeTouchSides.Block;
    const FacesA = GetPartFacesWorld(PartA).filter((Face) => AllowedA.has(Face.Side));
    const FacesB = GetPartFacesWorld(PartB).filter((Face) => AllowedB.has(Face.Side));
    const Pairs = [];
    const MatchedHingeSidesA = new Set();
    const MatchedHingeSidesB = new Set();

    for (const FaceA of FacesA) {
      for (const FaceB of FacesB) {
        if (FacesTouch(FaceA, FaceB)) {
          const TouchPinA = IsPinSurface(FaceA.Surface) && DoesPartTouchHingePin(FaceA, PartB);
          const TouchPinB = IsPinSurface(FaceB.Surface) && DoesPartTouchHingePin(FaceB, PartA);
          const SurfaceA = IsPinSurface(FaceA.Surface) && !TouchPinA
            ? 'Smooth'
            : FaceA.Surface === 'SuperGlue' ? 'Smooth' : FaceA.Surface;
          const SurfaceB = IsPinSurface(FaceB.Surface) && !TouchPinB
            ? 'Smooth'
            : FaceB.Surface === 'SuperGlue' ? 'Smooth' : FaceB.Surface;
          if (IsPinSurface(SurfaceA)) {
            MatchedHingeSidesA.add(FaceA.Side);
          }
          if (IsPinSurface(SurfaceB)) {
            MatchedHingeSidesB.add(FaceB.Side);
          }
          if (SurfaceA !== 'Smooth' || SurfaceB !== 'Smooth') {
            Pairs.push({
              SideA: FaceA.Side,
              SurfaceA,
              SideB: FaceB.Side,
              SurfaceB
            });
          }
        }
      }
    }

    for (const FaceA of FacesA) {
      if (IsPinSurface(FaceA.Surface) && !MatchedHingeSidesA.has(FaceA.Side) &&
        DoesPartTouchHingePin(FaceA, PartB)) {
        const OtherFace = PickFacingSide(FaceA, FacesB);
        if (OtherFace) {
          MatchedHingeSidesA.add(FaceA.Side);
          Pairs.push({
            SideA: FaceA.Side,
            SurfaceA: FaceA.Surface,
            SideB: OtherFace.Side,
            SurfaceB: IsPinSurface(OtherFace.Surface) && !DoesPartTouchHingePin(OtherFace, PartA)
              ? 'Smooth'
              : OtherFace.Surface
          });
        }
      }
    }

    for (const FaceB of FacesB) {
      if (IsPinSurface(FaceB.Surface) && !MatchedHingeSidesB.has(FaceB.Side) &&
        DoesPartTouchHingePin(FaceB, PartA)) {
        const OtherFace = PickFacingSide(FaceB, FacesA);
        if (OtherFace) {
          MatchedHingeSidesB.add(FaceB.Side);
          Pairs.push({
            SideA: OtherFace.Side,
            SurfaceA: IsPinSurface(OtherFace.Surface) && !DoesPartTouchHingePin(OtherFace, PartB)
              ? 'Smooth'
              : OtherFace.Surface,
            SideB: FaceB.Side,
            SurfaceB: FaceB.Surface
          });
        }
      }
    }

    const SurfacesA = GetSurfaceTypes(PartA);
    const SurfacesB = GetSurfaceTypes(PartB);
    for (const PatchA of GetGluePatches(PartA)) {
      const Contact = DoesGlueSurfaceTouchPart(PartA, PatchA, PartB);
      if (Contact) {
        const SideB = GetClosestSideOnPartAtPoint(PartB, Contact.PointB, Contact.NormalA);
        const RawSurfB = SurfacesB[SideB] ?? 'Smooth';
        const SurfaceB = IsPinSurface(RawSurfB) && !MatchedHingeSidesB.has(SideB)
          ? 'Smooth'
          : RawSurfB;
        Pairs.push({
          SideA: PatchA.Side,
          SurfaceA: 'SuperGlue',
          SideB,
          SurfaceB
        });
      }
    }
    for (const PatchB of GetGluePatches(PartB)) {
      const Contact = DoesGlueSurfaceTouchPart(PartB, PatchB, PartA);
      if (Contact) {
        const SideA = GetClosestSideOnPartAtPoint(PartA, Contact.PointB, Contact.NormalA);
        const RawSurfA = SurfacesA[SideA] ?? 'Smooth';
        const SurfaceA = IsPinSurface(RawSurfA) && !MatchedHingeSidesA.has(SideA)
          ? 'Smooth'
          : RawSurfA;
        Pairs.push({
          SideA,
          SurfaceA,
          SideB: PatchB.Side,
          SurfaceB: 'SuperGlue'
        });
      }
    }

    return Pairs;
  }

  function FindHingeContact(PartA, PartB) {
    if (!PartA || !PartB || PartA === PartB ||
      !IsBasePart(PartA) || !IsBasePart(PartB)) {
      return null;
    }
    const FacesA = GetPartFacesWorld(PartA);
    const FacesB = GetPartFacesWorld(PartB);
    const AllowedA = ShapeTouchSides[PartA.Shape || 'Block'] ?? ShapeTouchSides.Block;
    const AllowedB = ShapeTouchSides[PartB.Shape || 'Block'] ?? ShapeTouchSides.Block;

    const PickPair = (Strict) => {
      for (const FaceA of FacesA) {
        if (Strict && !AllowedA.has(FaceA.Side)) {
          continue;
        }
        for (const FaceB of FacesB) {
          if (Strict && !AllowedB.has(FaceB.Side)) {
            continue;
          }
          const TouchPinA = IsPinSurface(FaceA.Surface) && DoesPartTouchHingePin(FaceA, PartB);
          const TouchPinB = IsPinSurface(FaceB.Surface) && DoesPartTouchHingePin(FaceB, PartA);
          if ((TouchPinA || TouchPinB) && FacesTouch(FaceA, FaceB)) {
            return { FaceA, FaceB, TouchPinA, TouchPinB };
          }
        }
      }
      return null;
    };

    const Match = PickPair(true) || PickPair(false);
    if (Match) {
      const { FaceA, FaceB, TouchPinA } = Match;
      const CornersA = GetFaceCorners(FaceA);
      const CornersB = GetFaceCorners(FaceB);
      const ProjectRange = (Corners, Axis) => {
        let Min = Infinity;
        let Max = -Infinity;
        for (const Corner of Corners) {
          const Value = Dot(Corner, Axis);
          if (Value < Min) Min = Value;
          if (Value > Max) Max = Value;
        }
        return [Min, Max];
      };
      const [MinAU, MaxAU] = ProjectRange(CornersA, FaceA.AxisU);
      const [MinBU, MaxBU] = ProjectRange(CornersB, FaceA.AxisU);
      const [MinAV, MaxAV] = ProjectRange(CornersA, FaceA.AxisV);
      const [MinBV, MaxBV] = ProjectRange(CornersB, FaceA.AxisV);
      const ClampMid = (MinA, MaxA, MinB, MaxB) => {
        const Low = Math.max(MinA, MinB);
        const High = Math.min(MaxA, MaxB);
        if (Low <= High) {
          return 0.5 * (Low + High);
        }
        return Math.max(MinA, Math.min(MaxA, 0.5 * (MinB + MaxB)));
      };
      const UMid = ClampMid(MinAU, MaxAU, MinBU, MaxBU);
      const VMid = ClampMid(MinAV, MaxAV, MinBV, MaxBV);
      const NMid = 0.5 * (Dot(FaceA.Center, FaceA.Normal) + Dot(FaceB.Center, FaceA.Normal));
      const Pivot = [0, 1, 2].map((Coord) =>
        FaceA.Normal[Coord] * NMid + FaceA.AxisU[Coord] * UMid + FaceA.AxisV[Coord] * VMid
      );
      const Axis = TouchPinA ? [...FaceA.Normal] : [...FaceB.Normal];
      return { Pivot, Axis };
    }

    let BestPinContact = null;
    for (const FaceA of FacesA) {
      if (!AllowedA.has(FaceA.Side) || !IsPinSurface(FaceA.Surface)) {
        continue;
      }
      const Contact = ClosestHingePinPointOnPart(FaceA, PartB);
      if (Contact && (!BestPinContact || Contact.Dist < BestPinContact.Contact.Dist)) {
        BestPinContact = { Face: FaceA, Contact };
      }
    }
    for (const FaceB of FacesB) {
      if (!AllowedB.has(FaceB.Side) || !IsPinSurface(FaceB.Surface)) {
        continue;
      }
      const Contact = ClosestHingePinPointOnPart(FaceB, PartA);
      if (Contact && (!BestPinContact || Contact.Dist < BestPinContact.Contact.Dist)) {
        BestPinContact = { Face: FaceB, Contact };
      }
    }
    if (!BestPinContact) {
      return null;
    }

    const { Face, Contact } = BestPinContact;
    return {
      Pivot: [0, 1, 2].map((Coord) => 0.5 * (Contact.HingePoint[Coord] + Contact.PartPoint[Coord])),
      Axis: [...Face.Normal]
    };
  }

  function BuildHingeTriangles(Item) {
    if (!IsBasePart(Item) ||
      !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
      return [];
    }
    const Faces = GetPartFacesWorld(Item).filter((Face) => IsPinSurface(Face.Surface));
    if (Faces.length === 0) {
      return [];
    }

    const Segments = 14;
    const Output = [];
    for (const Face of Faces) {
      const PinColor = Face.Surface === 'Motor' ? [0.18, 0.52, 0.96] : [0.98, 0.82, 0.12];
      const { Radius, BaseOffset, TipOffset } = GetHingePinSpec(Face);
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
          Output.push({ Position, Normal, Uv: [0, 0], SurfaceType: 0, Color: PinColor });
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

  function BuildFlagTriangles(FlagItem, ParentPart) {
    if (!FlagItem || FlagItem.ClassName !== 'Flag' ||
      !IsBasePart(ParentPart) ||
      !Array.isArray(ParentPart.Position) || !Array.isArray(ParentPart.Size)) {
      return [];
    }

    const Matrix = GetRotationMatrix(ParentPart.Rotation);
    const BaseY = ParentPart.Size[1] * 0.5;
    const PoleHalf = 0.03;
    const PoleHeight = 4;
    const PoleColor = [0.22, 0.24, 0.28];
    const FlagColor = typeof window !== 'undefined' && window.BrickColor?.GetRGB
      ? window.BrickColor.GetRGB(FlagItem.BrickColor || 'Cherry')
      : [0.82, 0.14, 0.22];

    const Output = [];
    const PushWorldVertex = (LocalPos, LocalNormal, Color) => {
      const WorldOffset = TransformVector(Matrix, LocalPos);
      Output.push({
        Position: [
          ParentPart.Position[0] + WorldOffset[0],
          ParentPart.Position[1] + WorldOffset[1],
          ParentPart.Position[2] + WorldOffset[2]
        ],
        Normal: Normalize(TransformVector(Matrix, LocalNormal)),
        Uv: [0, 0],
        SurfaceType: 0,
        Color
      });
    };

    const PushQuad = (P0, P1, P2, P3, Normal, Color) => {
      PushWorldVertex(P0, Normal, Color);
      PushWorldVertex(P1, Normal, Color);
      PushWorldVertex(P2, Normal, Color);
      PushWorldVertex(P0, Normal, Color);
      PushWorldVertex(P2, Normal, Color);
      PushWorldVertex(P3, Normal, Color);
    };

    const PushBox = (MinX, MaxX, MinY, MaxY, MinZ, MaxZ, Color) => {
      PushQuad([MaxX, MinY, MaxZ], [MaxX, MinY, MinZ], [MaxX, MaxY, MinZ], [MaxX, MaxY, MaxZ], [1, 0, 0], Color);
      PushQuad([MinX, MinY, MinZ], [MinX, MinY, MaxZ], [MinX, MaxY, MaxZ], [MinX, MaxY, MinZ], [-1, 0, 0], Color);
      PushQuad([MinX, MaxY, MaxZ], [MaxX, MaxY, MaxZ], [MaxX, MaxY, MinZ], [MinX, MaxY, MinZ], [0, 1, 0], Color);
      PushQuad([MinX, MinY, MinZ], [MaxX, MinY, MinZ], [MaxX, MinY, MaxZ], [MinX, MinY, MaxZ], [0, -1, 0], Color);
      PushQuad([MinX, MinY, MaxZ], [MaxX, MinY, MaxZ], [MaxX, MaxY, MaxZ], [MinX, MaxY, MaxZ], [0, 0, 1], Color);
      PushQuad([MaxX, MinY, MinZ], [MinX, MinY, MinZ], [MinX, MaxY, MinZ], [MaxX, MaxY, MinZ], [0, 0, -1], Color);
    };

    PushBox(-PoleHalf, PoleHalf, BaseY, BaseY + PoleHeight, -PoleHalf, PoleHalf, PoleColor);
    PushBox(PoleHalf, PoleHalf + 1.35, BaseY + 3.05, BaseY + 3.95, -0.025, 0.025, FlagColor);
    return Output;
  }

  const Shapes = {
    Block: CreateBlock(),
    Wedge: CreateWedge(),
    Cylinder: CreateCylinder(),
    Ball: CreateBall()
  };

  window.ObjectGeometry = {
    Shapes,
    SurfaceSides,
    SurfaceTypes,
    IsBasePart,
    GetDefaultSurfaceTypes,
    GetSurfaceTypes,
    GetSurfaceTypeIndex,
    GetSideFromNormal,
    GetFaceUv,
    GetPartFacesWorld,
    FindTouchingSurfacePairs,
    FindHingeContact,
    BuildHingeTriangles,
    BuildFlagTriangles,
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
      const Face = Item.Face || null;
      if (Shape === 'Block') {
        return BuildBlockTriangles(Item.Size, Item.Position, Matrix, Surfaces, Face);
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
  window.PartGeometry = window.ObjectGeometry;
})();
