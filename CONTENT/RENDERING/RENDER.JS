(() => {
  const SelectionVertexShader = `
    attribute vec3 aStart;
    attribute vec3 aEnd;
    attribute float aEndpoint;
    attribute float aSide;
    uniform mat4 uViewProjection;
    uniform vec2 uViewportSize;
    uniform float uHalfThickness;
    uniform float uDepthBias;
    void main() {
      vec4 Start = uViewProjection * vec4(aStart, 1.0);
      vec4 End = uViewProjection * vec4(aEnd, 1.0);
      float MinW = 0.05;
      if (Start.w < MinW && End.w < MinW) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      if (Start.w < MinW) {
        float T = (MinW - Start.w) / max(End.w - Start.w, 1e-5);
        Start = mix(Start, End, T);
      } else if (End.w < MinW) {
        float T = (MinW - End.w) / max(Start.w - End.w, 1e-5);
        End = mix(End, Start, T);
      }
      vec4 Position = mix(Start, End, aEndpoint);
      vec2 Direction = (End.xy / End.w - Start.xy / Start.w) * uViewportSize;
      float DirectionLength = length(Direction);
      vec2 Normal = vec2(0.0);
      if (DirectionLength > 0.0) {
        Normal = vec2(-Direction.y, Direction.x) / DirectionLength;
      }
      Position.xy += Normal * (uHalfThickness * 2.0 / uViewportSize) *
        aSide * Position.w;
      Position.z = max(Position.z - uDepthBias, -Position.w + 0.0001);
      gl_Position = Position;
    }
  `;
  const SelectionFragmentShader = `
    precision mediump float;
    uniform vec3 uSelectionColor;
    void main() {
      gl_FragColor = vec4(uSelectionColor, 1.0);
    }
  `;
  const SkyVertexShader = `
    attribute vec3 aPosition;
    attribute vec2 aUv;
    uniform mat4 uViewProjection;
    varying vec2 vUv;
    void main() {
      vec4 Position = uViewProjection * vec4(aPosition, 1.0);
      gl_Position = Position.xyww;
      vUv = aUv;
    }
  `;
  const SkyFragmentShader = `
    precision mediump float;
    uniform sampler2D uSkyTexture;
    uniform float uSkyBrightness;
    varying vec2 vUv;
    void main() {
      vec3 SkyColor = texture2D(uSkyTexture, vUv).rgb * uSkyBrightness;
      gl_FragColor = vec4(SkyColor, 1.0);
    }
  `;
  const Camera = {
    Target: [0, 0, 0],
    Yaw: 0,
    Elevation: 0,
    Distance: 10
  };
  const SkySize = 500;
  const MirrorCubeSize = 128;
  const BoxCornerSigns = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
  ];
  const BoxEdges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];
  const EdgeVertices = [
    [0, 1], [0, -1], [1, 1],
    [1, 1], [0, -1], [1, -1]
  ];

  let Canvas;
  let Gl;
  let PartProgram;
  let PartUniforms;
  let SelectionProgram;
  let SkyProgram;
  let StencilShadows;
  let SurfaceTextures;
  let ContactShadows;
  let PartBuffer;
  let HingeBuffer;
  let FlagBuffer;
  let SelectionBuffer;
  let SelectionVertexCount = 0;
  let OutlineBuffer;
  let StaticOutlineParts = [];
  let SkyBuffer;
  let SkyTexture;
  let MirrorFramebuffer;
  let MirrorTexture;
  let MirrorDepthBuffer;
  let MirrorWidth = 0;
  let MirrorHeight = 0;
  let MirrorCubeFramebuffer;
  let MirrorCubeTexture;
  let MirrorCubeDepthBuffer;
  let DummyMirrorTexture;
  let DummyCubeTexture;
  let PreviewFramebuffer = null;
  let PreviewTexture = null;
  let PreviewDepthBuffer = null;
  let PreviewWidth = 0;
  let PreviewHeight = 0;
  let PreviewHasStencil = true;
  let PreviewReadCanvas = null;
  let PreviewReadContext = null;
  let ActiveTargetFramebuffer = null;
  let ActiveTargetWidth = 1;
  let ActiveTargetHeight = 1;
  let ActiveTargetCssWidth = 1;
  const LocalMeshCache = new Map();
  let Items = [];
  let Parts = [];
  let HingeParts = [];
  let FlagParts = [];
  let SelectedItems = [];
  let HoveredItem = null;
  let HoveredFace = null;
  let AnimationFrame;
  let ResizeObserverInstance;
  const DefaultCharacterZoom = 14;
  const FirstPersonThreshold = 0.6;
  let SavedEditorCamera = null;

  function Normalize(Vector) {
    const Length = Math.hypot(...Vector);
    return Length > 0 ? Vector.map((Value) => Value / Length) : Vector;
  }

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

  function IntersectTriangle(Origin, Direction, First, Second, Third) {
    const Edge1 = Second.map((Value, Axis) => Value - First[Axis]);
    const Edge2 = Third.map((Value, Axis) => Value - First[Axis]);
    const Cross = [
      Direction[1] * Edge2[2] - Direction[2] * Edge2[1],
      Direction[2] * Edge2[0] - Direction[0] * Edge2[2],
      Direction[0] * Edge2[1] - Direction[1] * Edge2[0]
    ];
    const Determinant = Dot(Edge1, Cross);
    if (Math.abs(Determinant) < 1e-8) {
      return null;
    }

    const InverseDeterminant = 1 / Determinant;
    const Offset = Origin.map((Value, Axis) => Value - First[Axis]);
    const U = Dot(Offset, Cross) * InverseDeterminant;
    if (U < 0 || U > 1) {
      return null;
    }

    const OffsetCross = [
      Offset[1] * Edge1[2] - Offset[2] * Edge1[1],
      Offset[2] * Edge1[0] - Offset[0] * Edge1[2],
      Offset[0] * Edge1[1] - Offset[1] * Edge1[0]
    ];
    const V = Dot(Direction, OffsetCross) * InverseDeterminant;
    if (V < 0 || U + V > 1) {
      return null;
    }

    const Distance = Dot(Edge2, OffsetCross) * InverseDeterminant;
    return Distance > 0 ? Distance : null;
  }

  function IntersectRaySphere(Origin, Direction, Center, Radius) {
    const Ox = Origin[0] - Center[0];
    const Oy = Origin[1] - Center[1];
    const Oz = Origin[2] - Center[2];
    const B = Ox * Direction[0] + Oy * Direction[1] + Oz * Direction[2];
    const C = Ox * Ox + Oy * Oy + Oz * Oz - Radius * Radius;
    if (C > 0 && B > 0) {
      return false;
    }
    return B * B - C >= -1e-4;
  }

  function MultiplyMatrices(First, Second) {
    const Result = new Float32Array(16);
    for (let Column = 0; Column < 4; Column += 1) {
      for (let Row = 0; Row < 4; Row += 1) {
        Result[Column * 4 + Row] =
          First[Row] * Second[Column * 4] +
          First[4 + Row] * Second[Column * 4 + 1] +
          First[8 + Row] * Second[Column * 4 + 2] +
          First[12 + Row] * Second[Column * 4 + 3];
      }
    }
    return Result;
  }

  function CreatePerspective(FieldOfView, Aspect, Near, Far) {
    const FocalLength = 1 / Math.tan(FieldOfView / 2);
    const RangeInverse = 1 / (Near - Far);
    return new Float32Array([
      FocalLength / Aspect, 0, 0, 0,
      0, FocalLength, 0, 0,
      0, 0, (Near + Far) * RangeInverse, -1,
      0, 0, Near * Far * 2 * RangeInverse, 0
    ]);
  }

  function CreateView(Eye, Target, Up) {
    const Back = Normalize(Eye.map((Value, Axis) => Value - Target[Axis]));
    const Right = Normalize(Cross(Up, Back));
    const TrueUp = Cross(Back, Right);
    return new Float32Array([
      Right[0], TrueUp[0], Back[0], 0,
      Right[1], TrueUp[1], Back[1], 0,
      Right[2], TrueUp[2], Back[2], 0,
      -Dot(Right, Eye), -Dot(TrueUp, Eye), -Dot(Back, Eye), 1
    ]);
  }

  function GetCameraLookDirection() {
    const Horizontal = Math.sin(Camera.Elevation);
    return [
      -Horizontal * Math.sin(Camera.Yaw),
      -Math.cos(Camera.Elevation),
      -Horizontal * Math.cos(Camera.Yaw)
    ];
  }

  function GetCameraEye() {
    const LookDir = GetCameraLookDirection();
    return [
      Camera.Target[0] - LookDir[0] * Camera.Distance,
      Camera.Target[1] - LookDir[1] * Camera.Distance,
      Camera.Target[2] - LookDir[2] * Camera.Distance
    ];
  }

  function GetNearFarPlanes() {
    const Eye = GetCameraEye();
    let MinDist = Infinity;
    let MaxDist = 1200;
    for (const Part of Parts) {
      const Dist = Math.hypot(
        Part.Center[0] - Eye[0],
        Part.Center[1] - Eye[1],
        Part.Center[2] - Eye[2]
      );
      MinDist = Math.min(MinDist, Math.max(0.1, Dist - Part.Radius));
      MaxDist = Math.max(MaxDist, Dist + Part.Radius);
    }
    const NearCap = Number.isFinite(MinDist) && MinDist > 40
      ? Math.min(250, MinDist * 0.02)
      : 8.0;
    const Near = Number.isFinite(MinDist) ? Math.max(0.05, Math.min(NearCap, MinDist * 0.2)) : 0.05;
    const Far = Math.max(1200, MaxDist + 500);
    return [Near, Far];
  }

  function GetViewProjection(Aspect, Skybox = false) {
    const Eye = Skybox ? [0, 0, 0] : GetCameraEye();
    const Direction = GetCameraLookDirection();
    const ViewTarget = Skybox
      ? Direction
      : [Eye[0] + Direction[0], Eye[1] + Direction[1], Eye[2] + Direction[2]];
    const Up = Math.abs(Direction[1]) > 0.999
      ? [0, 0, -1]
      : [0, 1, 0];
    const View = CreateView(Eye, ViewTarget, Up);
    const [Near, Far] = Skybox ? [0.05, 1200] : GetNearFarPlanes();
    return MultiplyMatrices(
      CreatePerspective(Math.PI / 3, Aspect, Near, Far),
      View
    );
  }

  function CompileShader(Type, Source) {
    const Shader = Gl.createShader(Type);
    if (!Shader) {
      throw new Error('Unable to allocate a WebGL shader');
    }
    Gl.shaderSource(Shader, Source);
    Gl.compileShader(Shader);
    if (!Gl.getShaderParameter(Shader, Gl.COMPILE_STATUS)) {
      const Message = Gl.getShaderInfoLog(Shader) || 'Unknown shader compilation error';
      Gl.deleteShader(Shader);
      throw new Error(Message);
    }
    return Shader;
  }

  function CreateProgram(VertexSource, FragmentSource) {
    const Program = Gl.createProgram();
    if (!Program) {
      throw new Error('Unable to allocate a WebGL program');
    }
    const Vertex = CompileShader(Gl.VERTEX_SHADER, VertexSource);
    const Fragment = CompileShader(Gl.FRAGMENT_SHADER, FragmentSource);
    Gl.attachShader(Program, Vertex);
    Gl.attachShader(Program, Fragment);
    Gl.linkProgram(Program);
    Gl.deleteShader(Vertex);
    Gl.deleteShader(Fragment);
    if (!Gl.getProgramParameter(Program, Gl.LINK_STATUS)) {
      const Message = Gl.getProgramInfoLog(Program) || 'Unknown program link error';
      Gl.deleteProgram(Program);
      throw new Error(Message);
    }
    return Program;
  }

  function BuildSkybox() {
    const Positions = [];
    const Uvs = [];
    const Faces = [
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
      [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
      [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]],
      [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]
    ];
    const FaceUvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
    for (const Face of Faces) {
      for (const Index of [0, 1, 2, 0, 2, 3]) {
        Positions.push(...Face[Index].map((Value) => Value * SkySize));
        Uvs.push(...FaceUvs[Index]);
      }
    }
    const Data = new Float32Array(Positions.length / 3 * 5);
    for (let Index = 0; Index < Positions.length / 3; Index += 1) {
      Data.set(Positions.slice(Index * 3, Index * 3 + 3), Index * 5);
      Data.set(Uvs.slice(Index * 2, Index * 2 + 2), Index * 5 + 3);
    }
    return Data;
  }

  function GetLocalPartMesh(Item, Geometry) {
    const Shape = Item.Shape || 'Block';
    const [Sx, Sy, Sz] = Item.Size;
    const Surfaces = window.PartGeometry.GetSurfaceTypes(Item);
    const FaceKey = Item.Face ? `:${Item.Face}` : '';
    const Key = `${Shape}:${Sx}:${Sy}:${Sz}:${Surfaces.Top}:${Surfaces.Bottom}:${Surfaces.Front}:${Surfaces.Back}:${Surfaces.Left}:${Surfaces.Right}${FaceKey}`;
    const Cached = LocalMeshCache.get(Key);
    if (Cached) {
      return Cached;
    }

    const LocalFloats = [];
    const BevelVertices = window.PartGeometry.BuildTriangles?.({
      Shape,
      Size: [Sx, Sy, Sz],
      Position: [0, 0, 0],
      SurfaceType: Surfaces,
      Face: Item.Face || null
    }) ?? null;

    if (BevelVertices) {
      for (const Entry of BevelVertices) {
        LocalFloats.push(
          Entry.Position[0], Entry.Position[1], Entry.Position[2],
          Entry.Normal[0], Entry.Normal[1], Entry.Normal[2],
          Entry.Uv[0], Entry.Uv[1],
          Entry.SurfaceType
        );
      }
    } else {
      for (const Face of Geometry.Faces) {
        const First = Geometry.Vertices[Face[0]];
        for (let Index = 1; Index < Face.length - 1; Index += 1) {
          const Triangle = [First, Geometry.Vertices[Face[Index]], Geometry.Vertices[Face[Index + 1]]];
          const LocalScaled = Triangle.map((Vertex) => [
            Vertex[0] * Sx,
            Vertex[1] * Sy,
            Vertex[2] * Sz
          ]);
          const LocalNormal = Normalize(Cross(
            [
              LocalScaled[1][0] - LocalScaled[0][0],
              LocalScaled[1][1] - LocalScaled[0][1],
              LocalScaled[1][2] - LocalScaled[0][2]
            ],
            [
              LocalScaled[2][0] - LocalScaled[0][0],
              LocalScaled[2][1] - LocalScaled[0][1],
              LocalScaled[2][2] - LocalScaled[0][2]
            ]
          ));
          const Side = window.PartGeometry.GetSideFromNormal(LocalNormal);
          const SurfaceIndex = window.PartGeometry.GetSurfaceTypeIndex(Surfaces[Side]);
          const IsCylinderSide = Geometry.SmoothNormals === 'cylinder' &&
            Math.abs(LocalNormal[1]) < 0.01;
          for (let VertexIndex = 0; VertexIndex < Triangle.length; VertexIndex += 1) {
            const Vertex = Triangle[VertexIndex];
            let Normal = LocalNormal;
            if (Geometry.SmoothNormals === 'sphere' || Geometry.SmoothNormals === true) {
              Normal = Normalize([Vertex[0] / Sx, Vertex[1] / Sy, Vertex[2] / Sz]);
            } else if (IsCylinderSide) {
              Normal = Normalize([Vertex[0] / Sx, 0, Vertex[2] / Sz]);
            }
            const Uv = window.PartGeometry.GetFaceUv(LocalScaled[VertexIndex], Item.Size, Side);
            LocalFloats.push(
              LocalScaled[VertexIndex][0], LocalScaled[VertexIndex][1], LocalScaled[VertexIndex][2],
              Normal[0], Normal[1], Normal[2],
              Uv[0], Uv[1],
              SurfaceIndex
            );
          }
        }
      }
    }

    if (LocalMeshCache.size > 512) {
      LocalMeshCache.clear();
    }
    const Mesh = new Float32Array(LocalFloats);
    LocalMeshCache.set(Key, Mesh);
    return Mesh;
  }

  function BuildPartBuffer() {
    Parts = [];
    const MeshEntries = [];
    let TotalFloats = 0;

    for (const Item of Items) {
      if (!Item || Item.ClassName !== 'BasePart' ||
          !Array.isArray(Item.Position) || !Array.isArray(Item.Size) ||
          Item.Position.length !== 3 || Item.Size.length !== 3 ||
          !Number.isFinite(Item.Position[0]) || !Number.isFinite(Item.Position[1]) || !Number.isFinite(Item.Position[2]) ||
          !Number.isFinite(Item.Size[0]) || !Number.isFinite(Item.Size[1]) || !Number.isFinite(Item.Size[2]) ||
          Item.Size[0] <= 0 || Item.Size[1] <= 0 || Item.Size[2] <= 0) {
        continue;
      }

      const Geometry = window.PartGeometry.GetShape(Item.Shape || 'Block');
      if (!Geometry) {
        console.warn(`Skipping unsupported part shape "${Item.Shape}".`);
        continue;
      }
      const LocalMesh = GetLocalPartMesh(Item, Geometry);
      const VertexCount = LocalMesh.length / 9;
      const FirstVertex = TotalFloats / 12;
      TotalFloats += VertexCount * 12;

      const Part = {
        Item,
        Geometry,
        FirstVertex,
        VertexCount,
        Center: [Item.Position[0], Item.Position[1], Item.Position[2]],
        Radius: Math.hypot(Item.Size[0] * 0.5, Item.Size[1] * 0.5, Item.Size[2] * 0.5)
      };
      Parts.push(Part);
      MeshEntries.push({ Item, LocalMesh, VertexCount });
    }

    const VertexArray = new Float32Array(TotalFloats);
    let OutIdx = 0;
    for (const Entry of MeshEntries) {
      const { Item, LocalMesh, VertexCount } = Entry;
      const Color = window.BrickColor.GetRGB(Item.BrickColor);
      const Cr = Color[0];
      const Cg = Color[1];
      const Cb = Color[2];
      const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
      const M0 = Matrix[0];
      const M1 = Matrix[1];
      const M2 = Matrix[2];
      const M3 = Matrix[3];
      const M4 = Matrix[4];
      const M5 = Matrix[5];
      const M6 = Matrix[6];
      const M7 = Matrix[7];
      const M8 = Matrix[8];
      const Px = Item.Position[0];
      const Py = Item.Position[1];
      const Pz = Item.Position[2];

      for (let I = 0; I < VertexCount; I += 1) {
        const Src = I * 9;
        const Vx = LocalMesh[Src];
        const Vy = LocalMesh[Src + 1];
        const Vz = LocalMesh[Src + 2];
        const Nx = LocalMesh[Src + 3];
        const Ny = LocalMesh[Src + 4];
        const Nz = LocalMesh[Src + 5];

        VertexArray[OutIdx] = M0 * Vx + M1 * Vy + M2 * Vz + Px;
        VertexArray[OutIdx + 1] = M3 * Vx + M4 * Vy + M5 * Vz + Py;
        VertexArray[OutIdx + 2] = M6 * Vx + M7 * Vy + M8 * Vz + Pz;
        VertexArray[OutIdx + 3] = M0 * Nx + M1 * Ny + M2 * Nz;
        VertexArray[OutIdx + 4] = M3 * Nx + M4 * Ny + M5 * Nz;
        VertexArray[OutIdx + 5] = M6 * Nx + M7 * Ny + M8 * Nz;
        VertexArray[OutIdx + 6] = Cr;
        VertexArray[OutIdx + 7] = Cg;
        VertexArray[OutIdx + 8] = Cb;
        VertexArray[OutIdx + 9] = LocalMesh[Src + 6];
        VertexArray[OutIdx + 10] = LocalMesh[Src + 7];
        VertexArray[OutIdx + 11] = LocalMesh[Src + 8];
        OutIdx += 12;
      }
    }

    Gl.bindBuffer(Gl.ARRAY_BUFFER, PartBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, VertexArray, Gl.STATIC_DRAW);

    const HingeVertices = [];
    HingeParts = [];
    const HingeColor = [0.98, 0.82, 0.12];
    if (window.PartGeometry?.BuildHingeTriangles) {
      for (const Part of Parts) {
        const Triangles = window.PartGeometry.BuildHingeTriangles(Part.Item);
        if (!Triangles || Triangles.length === 0) {
          continue;
        }
        const FirstHingeVertex = HingeVertices.length / 12;
        for (const Entry of Triangles) {
          HingeVertices.push(
            ...Entry.Position,
            ...Entry.Normal,
            ...(Entry.Color || HingeColor),
            ...Entry.Uv,
            Entry.SurfaceType
          );
        }
        HingeParts.push({
          Part,
          FirstVertex: FirstHingeVertex,
          VertexCount: HingeVertices.length / 12 - FirstHingeVertex
        });
      }
    }
    if (HingeBuffer) {
      Gl.bindBuffer(Gl.ARRAY_BUFFER, HingeBuffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(HingeVertices), Gl.STATIC_DRAW);
    }

    const FlagVertices = [];
    FlagParts = [];
    if (window.PartGeometry?.BuildFlagTriangles) {
      const PartById = new Map();
      for (const Part of Parts) {
        if (Part.Item?.Id) {
          PartById.set(Part.Item.Id, Part);
        }
      }
      for (const Item of Items) {
        if (!Item || Item.ClassName !== 'Flag' || !Item.ParentId) {
          continue;
        }
        const ParentPart = PartById.get(Item.ParentId);
        if (!ParentPart) {
          continue;
        }
        const Triangles = window.PartGeometry.BuildFlagTriangles(Item, ParentPart.Item);
        if (!Triangles || Triangles.length === 0) {
          continue;
        }
        const FirstFlagVertex = FlagVertices.length / 12;
        for (const Entry of Triangles) {
          FlagVertices.push(
            ...Entry.Position,
            ...Entry.Normal,
            ...Entry.Color,
            ...Entry.Uv,
            Entry.SurfaceType
          );
        }
        FlagParts.push({
          Part: ParentPart,
          FirstVertex: FirstFlagVertex,
          VertexCount: FlagVertices.length / 12 - FirstFlagVertex
        });
      }
    }
    if (FlagBuffer) {
      Gl.bindBuffer(Gl.ARRAY_BUFFER, FlagBuffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(FlagVertices), Gl.STATIC_DRAW);
    }

    ContactShadows?.Update(Parts);
  }

  function PushSelectionSegment(Vertices, Start, End) {
    for (const [Endpoint, Side] of EdgeVertices) {
      Vertices.push(...Start, ...End, Endpoint, Side);
    }
  }

  function PushSelectionLoop(Vertices, Points, Closed = true) {
    const Limit = Closed ? Points.length : Points.length - 1;
    for (let Index = 0; Index < Limit; Index += 1) {
      PushSelectionSegment(Vertices, Points[Index], Points[(Index + 1) % Points.length]);
    }
  }

  function LocalToWorld(Item, Matrix, LocalPoint) {
    const Rotated = window.PartGeometry.TransformVector(Matrix, LocalPoint);
    return [
      Item.Position[0] + Rotated[0],
      Item.Position[1] + Rotated[1],
      Item.Position[2] + Rotated[2]
    ];
  }

  function BuildHoveredFaceEdges(Vertices, Item, Side) {
    const Shape = Item.Shape || 'Block';
    const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
    const [Sx, Sy, Sz] = Item.Size;
    const [Hx, Hy, Hz] = [Sx / 2, Sy / 2, Sz / 2];
    const Offset = 0.015;
    const ToWorld = (LocalPoint) => LocalToWorld(Item, Matrix, LocalPoint);
    const IsItemSelected = SelectedItems.includes(Item);

    if (Shape === 'Wedge') {
      if (Side === 'Back') {
        const Z = -Hz - Offset;
        PushSelectionLoop(Vertices, [
          ToWorld([-Hx, -Hy, Z]),
          ToWorld([-Hx, Hy, Z]),
          ToWorld([Hx, Hy, Z]),
          ToWorld([Hx, -Hy, Z])
        ]);
        return;
      }
      if (Side === 'Bottom') {
        const Y = -Hy - Offset;
        PushSelectionLoop(Vertices, [
          ToWorld([-Hx, Y, -Hz]),
          ToWorld([Hx, Y, -Hz]),
          ToWorld([Hx, Y, Hz]),
          ToWorld([-Hx, Y, Hz])
        ]);
        return;
      }
      if (Side === 'Left' || Side === 'Right') {
        const Sign = Side === 'Right' ? 1 : -1;
        const X = Sign * (Hx + Offset);
        PushSelectionLoop(Vertices, [
          ToWorld([X, -Hy, -Hz]),
          ToWorld([X, Hy, -Hz]),
          ToWorld([X, -Hy, Hz])
        ]);
        return;
      }
      const SlopeLen = Math.hypot(Sy, Sz) || 1;
      const Ny = Sz / SlopeLen * Offset;
      const Nz = Sy / SlopeLen * Offset;
      PushSelectionLoop(Vertices, [
        ToWorld([-Hx, Hy + Ny, -Hz + Nz]),
        ToWorld([-Hx, -Hy + Ny, Hz + Nz]),
        ToWorld([Hx, -Hy + Ny, Hz + Nz]),
        ToWorld([Hx, Hy + Ny, -Hz + Nz])
      ]);
      return;
    }

    if (Shape === 'Cylinder') {
      const Segments = 20;
      if (Side === 'Top' || Side === 'Bottom') {
        const Y = (Side === 'Top' ? 1 : -1) * (Hy + Offset);
        const Ring = [];
        for (let Seg = 0; Seg < Segments; Seg += 1) {
          const Angle = Seg / Segments * Math.PI * 2;
          Ring.push(ToWorld([(Hx + Offset) * Math.cos(Angle), Y, (Hz + Offset) * Math.sin(Angle)]));
        }
        PushSelectionLoop(Vertices, Ring);
        return;
      }
      const Split = Math.atan2(Hz, Hx);
      const AngleSpans = {
        Right: [-Split, Split],
        Front: [Split, Math.PI - Split],
        Left: [Math.PI - Split, Math.PI + Split],
        Back: [-Math.PI + Split, -Split]
      };
      const [StartAngle, EndAngle] = AngleSpans[Side] ?? AngleSpans.Right;
      const ArcSteps = 6;
      const TopArc = [];
      const BottomArc = [];
      for (let Step = 0; Step <= ArcSteps; Step += 1) {
        const Angle = StartAngle + (Step / ArcSteps) * (EndAngle - StartAngle);
        const X = (Hx + Offset) * Math.cos(Angle);
        const Z = (Hz + Offset) * Math.sin(Angle);
        TopArc.push(ToWorld([X, Hy + Offset * 0.5, Z]));
        BottomArc.push(ToWorld([X, -Hy - Offset * 0.5, Z]));
      }
      PushSelectionLoop(Vertices, TopArc, false);
      PushSelectionLoop(Vertices, BottomArc, false);
      PushSelectionSegment(Vertices, TopArc[0], BottomArc[0]);
      PushSelectionSegment(Vertices, TopArc[ArcSteps], BottomArc[ArcSteps]);
      return;
    }

    if (Shape === 'Ball') {
      const SideBases = {
        Right: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        Left: [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
        Top: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
        Bottom: [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
        Front: [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
        Back: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]
      };
      const [Normal, AxisU, AxisV] = SideBases[Side] || SideBases.Top;
      const PatchCos = Math.cos(0.62);
      const PatchSin = Math.sin(0.62);
      const Segments = 20;
      const Ring = [];
      for (let Seg = 0; Seg < Segments; Seg += 1) {
        const Angle = Seg / Segments * Math.PI * 2;
        const Cos = Math.cos(Angle);
        const Sin = Math.sin(Angle);
        const Dir = [
          Normal[0] * PatchCos + (AxisU[0] * Cos + AxisV[0] * Sin) * PatchSin,
          Normal[1] * PatchCos + (AxisU[1] * Cos + AxisV[1] * Sin) * PatchSin,
          Normal[2] * PatchCos + (AxisU[2] * Cos + AxisV[2] * Sin) * PatchSin
        ];
        Ring.push(ToWorld([
          Dir[0] * (Hx + Offset),
          Dir[1] * (Hy + Offset),
          Dir[2] * (Hz + Offset)
        ]));
      }
      PushSelectionLoop(Vertices, Ring);
      return;
    }

    const Face = window.PartGeometry.GetPartFacesWorld(Item).find((Entry) => Entry.Side === Side);
    if (!Face) {
      return;
    }
    const Scales = IsItemSelected ? [1, 0.9] : [1];
    for (const Scale of Scales) {
      const BaseCenter = [
        Face.Center[0] + Face.Normal[0] * Offset,
        Face.Center[1] + Face.Normal[1] * Offset,
        Face.Center[2] + Face.Normal[2] * Offset
      ];
      const Hu = Face.HalfU * Scale;
      const Hv = Face.HalfV * Scale;
      PushSelectionLoop(Vertices, [
        [
          BaseCenter[0] - Face.AxisU[0] * Hu - Face.AxisV[0] * Hv,
          BaseCenter[1] - Face.AxisU[1] * Hu - Face.AxisV[1] * Hv,
          BaseCenter[2] - Face.AxisU[2] * Hu - Face.AxisV[2] * Hv
        ],
        [
          BaseCenter[0] + Face.AxisU[0] * Hu - Face.AxisV[0] * Hv,
          BaseCenter[1] + Face.AxisU[1] * Hu - Face.AxisV[1] * Hv,
          BaseCenter[2] + Face.AxisU[2] * Hu - Face.AxisV[2] * Hv
        ],
        [
          BaseCenter[0] + Face.AxisU[0] * Hu + Face.AxisV[0] * Hv,
          BaseCenter[1] + Face.AxisU[1] * Hu + Face.AxisV[1] * Hv,
          BaseCenter[2] + Face.AxisU[2] * Hu + Face.AxisV[2] * Hv
        ],
        [
          BaseCenter[0] - Face.AxisU[0] * Hu + Face.AxisV[0] * Hv,
          BaseCenter[1] - Face.AxisU[1] * Hu + Face.AxisV[1] * Hv,
          BaseCenter[2] - Face.AxisU[2] * Hu + Face.AxisV[2] * Hv
        ]
      ]);
    }
  }

  function BuildSelectionBuffer() {
    const Vertices = [];
    const PartItemSet = new Set(Parts.map((Part) => Part.Item));
    const DirectSelectedParts = new Set();
    const ModelDescendantParts = new Set();

    for (const Item of SelectedItems) {
      if (!Item) {
        continue;
      }
      if (Item.ClassName === 'Model' || Item.ClassName === 'PlayerModel') {
        const Descendants = window.Explorer?.GetDescendantBaseParts?.([Item]) ?? [];
        let MinX = Infinity, MinY = Infinity, MinZ = Infinity;
        let MaxX = -Infinity, MaxY = -Infinity, MaxZ = -Infinity;
        let HasPart = false;

        for (const PartItem of Descendants) {
          if (!PartItemSet.has(PartItem) || !Array.isArray(PartItem.Position) || !Array.isArray(PartItem.Size)) {
            continue;
          }
          ModelDescendantParts.add(PartItem);
          const [Ex, Ey, Ez] = window.PartGeometry.GetWorldHalfExtents(PartItem);
          const [Px, Py, Pz] = PartItem.Position;
          MinX = Math.min(MinX, Px - Ex);
          MinY = Math.min(MinY, Py - Ey);
          MinZ = Math.min(MinZ, Pz - Ez);
          MaxX = Math.max(MaxX, Px + Ex);
          MaxY = Math.max(MaxY, Py + Ey);
          MaxZ = Math.max(MaxZ, Pz + Ez);
          HasPart = true;
        }

        if (HasPart) {
          const Center = [(MinX + MaxX) * 0.5, (MinY + MaxY) * 0.5, (MinZ + MaxZ) * 0.5];
          const HalfExtents = [
            (MaxX - MinX) * 0.5 + 0.01,
            (MaxY - MinY) * 0.5 + 0.01,
            (MaxZ - MinZ) * 0.5 + 0.01
          ];
          const Corners = BoxCornerSigns.map((Signs) =>
            Signs.map((Sign, Axis) => Center[Axis] + Sign * HalfExtents[Axis])
          );
          for (const [StartIndex, EndIndex] of BoxEdges) {
            PushSelectionSegment(Vertices, Corners[StartIndex], Corners[EndIndex]);
          }
        }
      } else if (PartItemSet.has(Item)) {
        DirectSelectedParts.add(Item);
      }
    }

    for (const Part of Parts) {
      const IsHovered = Part.Item === HoveredItem && !ModelDescendantParts.has(Part.Item);
      if (!DirectSelectedParts.has(Part.Item) && !IsHovered) {
        continue;
      }

      const Matrix = window.PartGeometry.GetRotationMatrix(Part.Item.Rotation);
      const HalfSize = Part.Item.Size.map((Value) => Value / 2 + 0.01);
      const Corners = BoxCornerSigns.map((Signs) => {
        const Local = Signs.map((Sign, Axis) => Sign * HalfSize[Axis]);
        const Rotated = window.PartGeometry.TransformVector(Matrix, Local);
        return Rotated.map((Value, Axis) => Part.Item.Position[Axis] + Value);
      });
      for (const [StartIndex, EndIndex] of BoxEdges) {
        PushSelectionSegment(Vertices, Corners[StartIndex], Corners[EndIndex]);
      }
    }

    if (HoveredFace?.Item && HoveredFace?.Side) {
      const HoveredPart = Parts.find((Part) => Part.Item === HoveredFace.Item);
      if (HoveredPart) {
        BuildHoveredFaceEdges(Vertices, HoveredPart.Item, HoveredFace.Side);
      }
    }

    SelectionVertexCount = Vertices.length / 8;
    Gl.bindBuffer(Gl.ARRAY_BUFFER, SelectionBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.DYNAMIC_DRAW);
  }

  function BuildPartOutlineEdges(Part, Vertices) {
    const Item = Part.Item;
    const Shape = Item.Shape || 'Block';
    if (Shape === 'Cylinder' || Shape === 'Ball') {
      return;
    }
    const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
    const Hx = Item.Size[0] / 2;
    const Hy = Item.Size[1] / 2;
    const Hz = Item.Size[2] / 2;
    const Offset = 0.003;
    const ToWorld = (Local) => LocalToWorld(Item, Matrix, Local);

    if (Shape === 'Wedge') {
      const Corners = [
        ToWorld([-Hx - Offset, -Hy - Offset, -Hz - Offset]),
        ToWorld([Hx + Offset, -Hy - Offset, -Hz - Offset]),
        ToWorld([Hx + Offset, Hy + Offset, -Hz - Offset]),
        ToWorld([-Hx - Offset, Hy + Offset, -Hz - Offset]),
        ToWorld([-Hx - Offset, -Hy - Offset, Hz + Offset]),
        ToWorld([Hx + Offset, -Hy - Offset, Hz + Offset])
      ];
      const WedgeEdges = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [0, 4], [1, 5], [4, 5],
        [3, 4], [2, 5]
      ];
      for (const [StartIndex, EndIndex] of WedgeEdges) {
        PushSelectionSegment(Vertices, Corners[StartIndex], Corners[EndIndex]);
      }
      return;
    }

    const Corners = BoxCornerSigns.map((Signs) =>
      ToWorld([
        Signs[0] * (Hx + Offset),
        Signs[1] * (Hy + Offset),
        Signs[2] * (Hz + Offset)
      ])
    );
    for (const [StartIndex, EndIndex] of BoxEdges) {
      PushSelectionSegment(Vertices, Corners[StartIndex], Corners[EndIndex]);
    }
  }

  function BuildDynamicOutlineEdges(Part, CameraEye, Vertices) {
    const Item = Part.Item;
    const Shape = Item.Shape || 'Block';
    const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
    const Hx = Item.Size[0] / 2;
    const Hy = Item.Size[1] / 2;
    const Hz = Item.Size[2] / 2;
    const Offset = 0.003;
    const RelX = CameraEye[0] - Item.Position[0];
    const RelY = CameraEye[1] - Item.Position[1];
    const RelZ = CameraEye[2] - Item.Position[2];
    const EyeLocal = [
      Matrix[0] * RelX + Matrix[3] * RelY + Matrix[6] * RelZ,
      Matrix[1] * RelX + Matrix[4] * RelY + Matrix[7] * RelZ,
      Matrix[2] * RelX + Matrix[5] * RelY + Matrix[8] * RelZ
    ];
    const ToWorld = (Local) => LocalToWorld(Item, Matrix, Local);

    if (Shape === 'Cylinder') {
      const Segments = 20;
      const TopRing = [];
      const BottomRing = [];
      for (let Seg = 0; Seg < Segments; Seg += 1) {
        const Angle = Seg / Segments * Math.PI * 2;
        const Cos = Math.cos(Angle);
        const Sin = Math.sin(Angle);
        TopRing.push(ToWorld([(Hx + Offset) * Cos, Hy + Offset, (Hz + Offset) * Sin]));
        BottomRing.push(ToWorld([(Hx + Offset) * Cos, -Hy - Offset, (Hz + Offset) * Sin]));
      }
      PushSelectionLoop(Vertices, TopRing);
      PushSelectionLoop(Vertices, BottomRing);

      const Ex = EyeLocal[0] / Math.max(Hx, 1e-4);
      const Ez = EyeLocal[2] / Math.max(Hz, 1e-4);
      const Dist = Math.hypot(Ex, Ez);
      if (Dist > 1.001) {
        const InvD = 1 / Dist;
        const Ux = Ex * InvD;
        const Uz = Ez * InvD;
        const PerpX = -Uz;
        const PerpZ = Ux;
        const SinT = Math.sqrt(Math.max(0, 1 - InvD * InvD));
        for (const Sign of [-1, 1]) {
          const Tx = (Ux * InvD + PerpX * SinT * Sign) * (Hx + Offset);
          const Tz = (Uz * InvD + PerpZ * SinT * Sign) * (Hz + Offset);
          PushSelectionSegment(
            Vertices,
            ToWorld([Tx, -Hy - Offset, Tz]),
            ToWorld([Tx, Hy + Offset, Tz])
          );
        }
      }
      return;
    }

    if (Shape === 'Ball') {
      const Ex = EyeLocal[0] / Math.max(Hx, 1e-4);
      const Ey = EyeLocal[1] / Math.max(Hy, 1e-4);
      const Ez = EyeLocal[2] / Math.max(Hz, 1e-4);
      const Dist = Math.hypot(Ex, Ey, Ez);
      if (Dist <= 1.001) {
        return;
      }
      const InvD = 1 / Dist;
      const N = [Ex * InvD, Ey * InvD, Ez * InvD];
      const Ref = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const U = Normalize(Cross(Ref, N));
      const V = Cross(N, U);
      const Radius = Math.sqrt(Math.max(0, 1 - InvD * InvD));
      const Segments = 24;
      const Ring = [];
      for (let Seg = 0; Seg < Segments; Seg += 1) {
        const Angle = Seg / Segments * Math.PI * 2;
        const Cos = Math.cos(Angle) * Radius;
        const Sin = Math.sin(Angle) * Radius;
        const Ux = N[0] * InvD + U[0] * Cos + V[0] * Sin;
        const Uy = N[1] * InvD + U[1] * Cos + V[1] * Sin;
        const Uz = N[2] * InvD + U[2] * Cos + V[2] * Sin;
        Ring.push(ToWorld([
          Ux * (Hx + Offset),
          Uy * (Hy + Offset),
          Uz * (Hz + Offset)
        ]));
      }
      PushSelectionLoop(Vertices, Ring);
    }
  }

  function RebuildOutlineCache() {
    StaticOutlineParts = [];
    for (const Part of Parts) {
      const Shape = Part.Item.Shape || 'Block';
      if (Shape !== 'Cylinder' && Shape !== 'Ball') {
        const Verts = [];
        BuildPartOutlineEdges(Part, Verts);
        StaticOutlineParts.push({ Part, Verts });
      }
    }
  }

  function DrawPartOutlines(ViewProjection, VisibleParts, CameraEye) {
    const LightingSettings = window.Lighting?.GetSettings?.();
    if (!LightingSettings?.Outlines || !OutlineBuffer) {
      return;
    }
    const Vertices = [];
    const VisibleSet = new Set(VisibleParts);
    for (const Entry of StaticOutlineParts) {
      if (!VisibleSet.has(Entry.Part)) {
        continue;
      }
      if ((Entry.Part.Item.Transparency ?? 0) >= 1) {
        continue;
      }
      for (let Index = 0; Index < Entry.Verts.length; Index += 1) {
        Vertices.push(Entry.Verts[Index]);
      }
    }
    for (const Part of VisibleParts) {
      const Shape = Part.Item.Shape || 'Block';
      if ((Shape === 'Cylinder' || Shape === 'Ball') && (Part.Item.Transparency ?? 0) < 1) {
        BuildDynamicOutlineEdges(Part, CameraEye, Vertices);
      }
    }
    const VertexCount = Vertices.length / 8;
    if (VertexCount === 0) {
      return;
    }

    if (ActiveTargetCssWidth <= 0) {
      return;
    }
    Gl.bindBuffer(Gl.ARRAY_BUFFER, OutlineBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.DYNAMIC_DRAW);
    Gl.useProgram(SelectionProgram);
    BindAttribute(SelectionProgram, 'aStart', 3, 32, 0);
    BindAttribute(SelectionProgram, 'aEnd', 3, 32, 12);
    BindAttribute(SelectionProgram, 'aEndpoint', 1, 32, 24);
    BindAttribute(SelectionProgram, 'aSide', 1, 32, 28);
    Gl.uniformMatrix4fv(
      Gl.getUniformLocation(SelectionProgram, 'uViewProjection'),
      false,
      ViewProjection
    );
    Gl.uniform2f(
      Gl.getUniformLocation(SelectionProgram, 'uViewportSize'),
      ActiveTargetWidth,
      ActiveTargetHeight
    );
    Gl.uniform1f(
      Gl.getUniformLocation(SelectionProgram, 'uHalfThickness'),
      ActiveTargetWidth / ActiveTargetCssWidth
    );
    Gl.uniform1f(
      Gl.getUniformLocation(SelectionProgram, 'uDepthBias'),
      0.003
    );
    Gl.uniform3fv(
      Gl.getUniformLocation(SelectionProgram, 'uSelectionColor'),
      [0.36, 0.36, 0.36]
    );
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.drawArrays(Gl.TRIANGLES, 0, VertexCount);
    Gl.depthMask(true);
  }

  function UpdateShadows() {
    const LightingSettings = window.Lighting?.GetSettings?.();
    if (LightingSettings?.Shadows === false) {
      window.Lighting?.ClearBounceLights?.();
      return;
    }
    StencilShadows?.Update(Parts);
    ContactShadows?.Update(Parts);
    window.Lighting?.UpdateBounceLights?.(Parts);
  }

  function LoadSkyTexture() {
    const Image = new window.Image();
    Image.onload = () => {
      Gl.bindTexture(Gl.TEXTURE_2D, SkyTexture);
      Gl.pixelStorei(Gl.UNPACK_FLIP_Y_WEBGL, true);
      Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, Gl.RGBA, Gl.UNSIGNED_BYTE, Image);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);
      RenderFrame();
    };
    Image.onerror = () => {
      console.error('Unable to load CONTENT/TEXTURES/SKY.PNG for the skybox.');
    };
    Image.src = new URL('CONTENT/TEXTURES/SKY.PNG', document.baseURI).href;
  }

  function ResizeMirrorTarget(Width, Height) {
    if (!MirrorFramebuffer || !MirrorTexture || !MirrorDepthBuffer ||
      (MirrorWidth === Width && MirrorHeight === Height)) {
      return;
    }
    MirrorWidth = Width;
    MirrorHeight = Height;
    Gl.bindTexture(Gl.TEXTURE_2D, MirrorTexture);
    Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, Width, Height, 0, Gl.RGBA, Gl.UNSIGNED_BYTE, null);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);
    Gl.bindRenderbuffer(Gl.RENDERBUFFER, MirrorDepthBuffer);
    Gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_COMPONENT16, Width, Height);
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, MirrorFramebuffer);
    Gl.framebufferTexture2D(Gl.FRAMEBUFFER, Gl.COLOR_ATTACHMENT0, Gl.TEXTURE_2D, MirrorTexture, 0);
    Gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.RENDERBUFFER, MirrorDepthBuffer);
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
  }

  function ResizeCanvas() {
    const Bounds = Canvas.getBoundingClientRect();
    const PixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const Width = Math.max(1, Math.round(Bounds.width * PixelRatio));
    const Height = Math.max(1, Math.round(Bounds.height * PixelRatio));
    if (Canvas.width !== Width || Canvas.height !== Height) {
      Canvas.width = Width;
      Canvas.height = Height;
      Gl.viewport(0, 0, Width, Height);
    }
    ResizeMirrorTarget(Canvas.width, Canvas.height);
  }

  function BindAttribute(Program, Name, Size, Stride, Offset) {
    const Location = Gl.getAttribLocation(Program, Name);
    Gl.enableVertexAttribArray(Location);
    Gl.vertexAttribPointer(Location, Size, Gl.FLOAT, false, Stride, Offset);
  }

  function DrawSkybox(ViewProjection) {
    const LightingSettings = window.Lighting?.GetSettings?.();
    const SunVis = LightingSettings?.SunVisibility ?? 1;
    const SkyBrightness = 0.16 + 0.84 * SunVis;
    Gl.useProgram(SkyProgram);
    Gl.bindBuffer(Gl.ARRAY_BUFFER, SkyBuffer);
    BindAttribute(SkyProgram, 'aPosition', 3, 20, 0);
    BindAttribute(SkyProgram, 'aUv', 2, 20, 12);
    Gl.activeTexture(Gl.TEXTURE0);
    Gl.bindTexture(Gl.TEXTURE_2D, SkyTexture);
    Gl.uniform1i(Gl.getUniformLocation(SkyProgram, 'uSkyTexture'), 0);
    Gl.uniform1f(Gl.getUniformLocation(SkyProgram, 'uSkyBrightness'), SkyBrightness);
    Gl.uniformMatrix4fv(
      Gl.getUniformLocation(SkyProgram, 'uViewProjection'),
      false,
      ViewProjection
    );
    Gl.drawArrays(Gl.TRIANGLES, 0, 36);
  }

  function DrawSelectionBoxes(ViewProjection) {
    if (SelectionVertexCount === 0 || !window.Select) {
      return;
    }

    const Bounds = Canvas.getBoundingClientRect();
    Gl.useProgram(SelectionProgram);
    Gl.bindBuffer(Gl.ARRAY_BUFFER, SelectionBuffer);
    BindAttribute(SelectionProgram, 'aStart', 3, 32, 0);
    BindAttribute(SelectionProgram, 'aEnd', 3, 32, 12);
    BindAttribute(SelectionProgram, 'aEndpoint', 1, 32, 24);
    BindAttribute(SelectionProgram, 'aSide', 1, 32, 28);
    Gl.uniformMatrix4fv(
      Gl.getUniformLocation(SelectionProgram, 'uViewProjection'),
      false,
      ViewProjection
    );
    Gl.uniform2f(
      Gl.getUniformLocation(SelectionProgram, 'uViewportSize'),
      Canvas.width,
      Canvas.height
    );
    Gl.uniform1f(
      Gl.getUniformLocation(SelectionProgram, 'uHalfThickness'),
      window.Select.OutlineThickness * Canvas.width / (Bounds.width || Canvas.width) / 2
    );
    Gl.uniform1f(
      Gl.getUniformLocation(SelectionProgram, 'uDepthBias'),
      0.004
    );
    Gl.uniform3fv(
      Gl.getUniformLocation(SelectionProgram, 'uSelectionColor'),
      window.Select.OutlineColor
    );

    Gl.depthMask(false);
    Gl.drawArrays(Gl.TRIANGLES, 0, SelectionVertexCount);
    Gl.depthMask(true);
  }

  function BindPartProgram(Buffer = PartBuffer) {
    Gl.useProgram(PartProgram);
    Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
    BindAttribute(PartProgram, 'aPosition', 3, 48, 0);
    BindAttribute(PartProgram, 'aNormal', 3, 48, 12);
    BindAttribute(PartProgram, 'aColor', 3, 48, 24);
    BindAttribute(PartProgram, 'aUv', 2, 48, 36);
    BindAttribute(PartProgram, 'aSurfaceType', 1, 48, 44);
  }

  function DrawHinges(VisibleSet, ExcludePart = null) {
    if (!HingeBuffer || HingeParts.length === 0) {
      return;
    }
    BindPartProgram(HingeBuffer);
    for (const Hinge of HingeParts) {
      if (Hinge.Part === ExcludePart) {
        continue;
      }
      if (VisibleSet && !VisibleSet.has(Hinge.Part)) {
        continue;
      }
      const Transparency = Number.isFinite(Hinge.Part.Item.Transparency)
        ? Hinge.Part.Item.Transparency
        : 0;
      if (Transparency >= 1) {
        continue;
      }
      window.Lighting.SetMaterial(Gl, PartUniforms, {
        Transparency: 0,
        Reflectance: 0,
        Mirror: 0
      }, 0, 0);
      Gl.drawArrays(Gl.TRIANGLES, Hinge.FirstVertex, Hinge.VertexCount);
    }
  }

  function DrawFlags(VisibleSet, ExcludePart = null) {
    if (!FlagBuffer || FlagParts.length === 0) {
      return;
    }
    BindPartProgram(FlagBuffer);
    for (const Flag of FlagParts) {
      if (Flag.Part === ExcludePart) {
        continue;
      }
      if (VisibleSet && !VisibleSet.has(Flag.Part)) {
        continue;
      }
      const Transparency = Number.isFinite(Flag.Part.Item.Transparency)
        ? Flag.Part.Item.Transparency
        : 0;
      if (Transparency >= 1) {
        continue;
      }
      window.Lighting.SetMaterial(Gl, PartUniforms, {
        Transparency: 0,
        Reflectance: 0,
        Mirror: 0
      }, 0, 0);
      Gl.drawArrays(Gl.TRIANGLES, Flag.FirstVertex, Flag.VertexCount);
    }
  }

  function InitMirrorCubemap() {
    if (!MirrorCubeFramebuffer || !MirrorCubeTexture || !MirrorCubeDepthBuffer) {
      return;
    }
    Gl.bindTexture(Gl.TEXTURE_CUBE_MAP, MirrorCubeTexture);
    for (let Face = 0; Face < 6; Face += 1) {
      Gl.texImage2D(
        Gl.TEXTURE_CUBE_MAP_POSITIVE_X + Face,
        0,
        Gl.RGBA,
        MirrorCubeSize,
        MirrorCubeSize,
        0,
        Gl.RGBA,
        Gl.UNSIGNED_BYTE,
        null
      );
    }
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);
    Gl.bindRenderbuffer(Gl.RENDERBUFFER, MirrorCubeDepthBuffer);
    Gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_COMPONENT16, MirrorCubeSize, MirrorCubeSize);
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, MirrorCubeFramebuffer);
    Gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.RENDERBUFFER, MirrorCubeDepthBuffer);
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
  }

  function InitDummyMirrorTextures() {
    const BlackPixel = new Uint8Array([0, 0, 0, 255]);
    Gl.bindTexture(Gl.TEXTURE_2D, DummyMirrorTexture);
    Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, 1, 1, 0, Gl.RGBA, Gl.UNSIGNED_BYTE, BlackPixel);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.NEAREST);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.NEAREST);

    Gl.bindTexture(Gl.TEXTURE_CUBE_MAP, DummyCubeTexture);
    for (let Face = 0; Face < 6; Face += 1) {
      Gl.texImage2D(
        Gl.TEXTURE_CUBE_MAP_POSITIVE_X + Face,
        0,
        Gl.RGBA,
        1,
        1,
        0,
        Gl.RGBA,
        Gl.UNSIGNED_BYTE,
        BlackPixel
      );
    }
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_MIN_FILTER, Gl.NEAREST);
    Gl.texParameteri(Gl.TEXTURE_CUBE_MAP, Gl.TEXTURE_MAG_FILTER, Gl.NEAREST);
  }

  function GetWedgeMirrorFacesWorld(Item) {
    const [Sx, Sy, Sz] = Item.Size;
    const Hx = Sx * 0.5;
    const Hy = Sy * 0.5;
    const Hz = Sz * 0.5;
    const SlopeLen = Math.hypot(Sy, Sz) || 1;
    const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
    const Defs = [
      { First: 0, Count: 6, LocalCenter: [0, 0, -Hz], LocalNormal: [0, 0, -1] },
      { First: 6, Count: 6, LocalCenter: [0, -Hy, 0], LocalNormal: [0, -1, 0] },
      { First: 12, Count: 6, LocalCenter: [0, 0, 0], LocalNormal: [0, Sz / SlopeLen, Sy / SlopeLen] },
      { First: 18, Count: 3, LocalCenter: [-Hx, 0, 0], LocalNormal: [-1, 0, 0] },
      { First: 21, Count: 3, LocalCenter: [Hx, 0, 0], LocalNormal: [1, 0, 0] }
    ];
    return Defs.map((Def) => ({
      First: Def.First,
      Count: Def.Count,
      Center: LocalToWorld(Item, Matrix, Def.LocalCenter),
      Normal: Normalize(window.PartGeometry.TransformVector(Matrix, Def.LocalNormal))
    }));
  }

  function RenderMirrorScene(ViewProjection, SkyVp, CameraEye, ExcludePart, ReflectMatrix, PlanePoint, PlaneNormal, Width, Height) {
    const LightingSettings = window.Lighting?.GetSettings?.() ?? { SunVisibility: 1 };
    const SkyBrightness = 0.16 + 0.84 * (LightingSettings.SunVisibility ?? 1);
    Gl.disable(Gl.STENCIL_TEST);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.clearColor(0.53 * SkyBrightness, 0.81 * SkyBrightness, 0.92 * SkyBrightness, 1);
    Gl.clear(Gl.COLOR_BUFFER_BIT | Gl.DEPTH_BUFFER_BIT);
    Gl.depthMask(false);
    DrawSkybox(SkyVp);
    Gl.depthMask(true);

    BindPartProgram();
    Gl.uniformMatrix4fv(PartUniforms.ViewProjection, false, ViewProjection);
    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      2,
      SkyTexture,
      DummyMirrorTexture,
      Width,
      Height,
      DummyCubeTexture
    );
    if (ReflectMatrix && PlanePoint && PlaneNormal) {
      Gl.uniformMatrix4fv(PartUniforms.ReflectionMatrix, false, ReflectMatrix);
      Gl.uniform1f(PartUniforms.ClipEnabled, 1);
      Gl.uniform3fv(PartUniforms.ClipPoint, PlanePoint);
      Gl.uniform3fv(PartUniforms.ClipNormal, PlaneNormal);
    }

    const Opaque = [];
    const Transparent = [];
    for (const Part of Parts) {
      if (Part === ExcludePart) {
        continue;
      }
      const Transparency = Number.isFinite(Part.Item.Transparency) ? Part.Item.Transparency : 0;
      if (Transparency >= 1) {
        continue;
      }
      if (Transparency <= 0) {
        Opaque.push(Part);
      } else {
        Transparent.push(Part);
      }
    }

    for (const Part of Opaque) {
      window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 0);
      Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
    }
    DrawHinges(null, ExcludePart);
    DrawFlags(null, ExcludePart);

    if (Transparent.length > 0) {
      BindPartProgram();
      Transparent.sort((First, Second) =>
        Math.hypot(
          Second.Center[0] - CameraEye[0],
          Second.Center[1] - CameraEye[1],
          Second.Center[2] - CameraEye[2]
        ) -
        Math.hypot(
          First.Center[0] - CameraEye[0],
          First.Center[1] - CameraEye[1],
          First.Center[2] - CameraEye[2]
        )
      );
      Gl.enable(Gl.BLEND);
      Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
      Gl.depthMask(false);
      for (const Part of Transparent) {
        window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 0);
        Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
      }
      Gl.disable(Gl.BLEND);
      Gl.depthMask(true);
    }
  }

  function RenderMirrorPlane(PlanePoint, PlaneNormal, ExcludePart, ViewProjection, Aspect, CameraEye) {
    if (!MirrorFramebuffer || !window.Lighting?.CreateReflectionMatrix) {
      return;
    }
    ResizeMirrorTarget(ActiveTargetWidth, ActiveTargetHeight);
    const ReflectMatrix = window.Lighting.CreateReflectionMatrix(PlanePoint, PlaneNormal);
    const SkyReflectMatrix = window.Lighting.CreateReflectionMatrix([0, 0, 0], PlaneNormal);
    const SkyVp = window.Lighting.MultiplyMatrices(
      GetViewProjection(Aspect, true),
      SkyReflectMatrix
    );

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, MirrorFramebuffer);
    Gl.viewport(0, 0, ActiveTargetWidth, ActiveTargetHeight);
    RenderMirrorScene(
      ViewProjection,
      SkyVp,
      CameraEye,
      ExcludePart,
      ReflectMatrix,
      PlanePoint,
      PlaneNormal,
      ActiveTargetWidth,
      ActiveTargetHeight
    );
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, ActiveTargetFramebuffer);
    Gl.viewport(0, 0, ActiveTargetWidth, ActiveTargetHeight);
  }

  const CubeFaces = [
    { Target: [1, 0, 0], Up: [0, -1, 0] },
    { Target: [-1, 0, 0], Up: [0, -1, 0] },
    { Target: [0, 1, 0], Up: [0, 0, 1] },
    { Target: [0, -1, 0], Up: [0, 0, -1] },
    { Target: [0, 0, 1], Up: [0, -1, 0] },
    { Target: [0, 0, -1], Up: [0, -1, 0] }
  ];

  function RenderMirrorCubemap(Center, ExcludePart) {
    if (!MirrorCubeFramebuffer || !MirrorCubeTexture) {
      return;
    }
    const Proj = CreatePerspective(Math.PI / 2, 1, 0.05, 1200);
    Gl.bindFramebuffer(Gl.FRAMEBUFFER, MirrorCubeFramebuffer);
    Gl.viewport(0, 0, MirrorCubeSize, MirrorCubeSize);

    for (let Face = 0; Face < 6; Face += 1) {
      const Spec = CubeFaces[Face];
      const Target = [
        Center[0] + Spec.Target[0],
        Center[1] + Spec.Target[1],
        Center[2] + Spec.Target[2]
      ];
      const SkyVp = MultiplyMatrices(Proj, CreateView([0, 0, 0], Spec.Target, Spec.Up));
      const ViewVp = MultiplyMatrices(Proj, CreateView(Center, Target, Spec.Up));
      Gl.framebufferTexture2D(
        Gl.FRAMEBUFFER,
        Gl.COLOR_ATTACHMENT0,
        Gl.TEXTURE_CUBE_MAP_POSITIVE_X + Face,
        MirrorCubeTexture,
        0
      );
      RenderMirrorScene(
        ViewVp,
        SkyVp,
        Center,
        ExcludePart,
        null,
        null,
        null,
        MirrorCubeSize,
        MirrorCubeSize
      );
    }

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, ActiveTargetFramebuffer);
    Gl.viewport(0, 0, ActiveTargetWidth, ActiveTargetHeight);
  }

  function DrawMirrorOverlay(Part, FirstVertex, VertexCount, PlanePoint, PlaneNormal, ViewProjection, Aspect, CameraEye) {
    RenderMirrorPlane(PlanePoint, PlaneNormal, Part, ViewProjection, Aspect, CameraEye);
    BindPartProgram();
    Gl.uniformMatrix4fv(PartUniforms.ViewProjection, false, ViewProjection);
    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      0,
      SkyTexture,
      MirrorTexture,
      ActiveTargetWidth,
      ActiveTargetHeight,
      MirrorCubeTexture
    );
    window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 1, 1, 0);
    Gl.enable(Gl.BLEND);
    Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
  }

  function DrawMirrorCubeOverlay(Part, FirstVertex, VertexCount, ViewProjection, CameraEye) {
    BindPartProgram();
    Gl.uniformMatrix4fv(PartUniforms.ViewProjection, false, ViewProjection);
    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      0,
      SkyTexture,
      DummyMirrorTexture,
      ActiveTargetWidth,
      ActiveTargetHeight,
      MirrorCubeTexture
    );
    window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 1, 1);
    Gl.enable(Gl.BLEND);
    Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
  }

  function DrawTransparentSlice(
    Part,
    FirstVertex,
    VertexCount,
    UseMirrorTex,
    ViewProjection,
    CameraEye,
    ShadowsActive = true,
    UseMirrorCube = false
  ) {
    BindPartProgram();
    Gl.uniformMatrix4fv(PartUniforms.ViewProjection, false, ViewProjection);
    Gl.enable(Gl.BLEND);
    Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);

    if (!ShadowsActive) {
      window.Lighting.Apply(
        Gl,
        PartUniforms,
        SurfaceTextures,
        CameraEye,
        2,
        SkyTexture,
        UseMirrorTex ? MirrorTexture : DummyMirrorTexture,
        ActiveTargetWidth,
        ActiveTargetHeight,
        UseMirrorCube ? MirrorCubeTexture : DummyCubeTexture
      );
      window.Lighting.SetMaterial(
        Gl,
        PartUniforms,
        Part.Item,
        UseMirrorTex ? 1 : 0,
        0,
        UseMirrorCube ? 1 : 0
      );
      Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);
      Gl.disable(Gl.BLEND);
      Gl.depthMask(true);
      return;
    }

    Gl.enable(Gl.STENCIL_TEST);
    Gl.stencilMask(0x00);
    Gl.stencilOp(Gl.KEEP, Gl.KEEP, Gl.KEEP);

    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      0,
      SkyTexture,
      UseMirrorTex ? MirrorTexture : DummyMirrorTexture,
      ActiveTargetWidth,
      ActiveTargetHeight,
      UseMirrorCube ? MirrorCubeTexture : DummyCubeTexture
    );
    window.Lighting.SetMaterial(
      Gl,
      PartUniforms,
      Part.Item,
      UseMirrorTex ? 1 : 0,
      0,
      UseMirrorCube ? 1 : 0
    );
    Gl.stencilFunc(Gl.NOTEQUAL, 0, 0xFF);
    Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);

    Gl.uniform1f(PartUniforms.LightPass, 2);
    Gl.stencilFunc(Gl.EQUAL, 0, 0xFF);
    Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);

    Gl.disable(Gl.STENCIL_TEST);
    Gl.stencilMask(0xFF);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
  }

  function RenderSceneToTarget(TargetFramebuffer, Width, Height, CssWidth, IncludeOverlays = true, AllowStencilShadows = true) {
    ActiveTargetFramebuffer = TargetFramebuffer;
    ActiveTargetWidth = Width;
    ActiveTargetHeight = Height;
    ActiveTargetCssWidth = CssWidth;

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, TargetFramebuffer);
    Gl.viewport(0, 0, Width, Height);

    if (IncludeOverlays && window.PlayerCharacterController?.IsActive?.()) {
      const Head = window.PlayerCharacterController.GetHead?.();
      if (Array.isArray(Head?.Position) && Head.Position.length === 3) {
        Camera.Target = [Head.Position[0], Head.Position[1], Head.Position[2]];
      }
    }

    const Aspect = Width / Height;
    const ViewProjection = GetViewProjection(Aspect);
    const Frustum = window.Culling.ExtractFrustumPlanes(ViewProjection);

    const HideFirstPerson = IncludeOverlays && IsFirstPerson();
    const VisibleParts = Parts.filter((Part) =>
      (!HideFirstPerson || !window.PlayerCharacterController?.ShouldHidePart?.(Part.Item)) &&
      (!window.Culling.IsEnabled() ||
      window.Culling.IsSphereVisible(Frustum, Part.Center, Part.Radius))
    );
    const CameraEye = GetCameraEye();
    const OpaqueParts = [];
    const TransparentParts = [];
    for (const Part of VisibleParts) {
      const Transparency = Number.isFinite(Part.Item.Transparency) ? Part.Item.Transparency : 0;
      if (Transparency >= 1) {
        continue;
      }
      if (Transparency <= 0) {
        OpaqueParts.push(Part);
      } else {
        TransparentParts.push(Part);
      }
    }

    const LightingSettings = window.Lighting?.GetSettings?.() ?? { Shadows: true, Outlines: false, SunVisibility: 1 };
    const ShadowsActive = AllowStencilShadows && LightingSettings.Shadows !== false && (LightingSettings.SunVisibility ?? 1) > 0.01;
    const SkyBrightness = 0.16 + 0.84 * (LightingSettings.SunVisibility ?? 1);

    Gl.enable(Gl.DEPTH_TEST);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.disable(Gl.STENCIL_TEST);
    Gl.disable(Gl.BLEND);
    Gl.stencilMask(0xFF);
    Gl.clearColor(0.53 * SkyBrightness, 0.81 * SkyBrightness, 0.92 * SkyBrightness, 1);
    Gl.clearStencil(0);
    Gl.clear(Gl.COLOR_BUFFER_BIT | Gl.DEPTH_BUFFER_BIT | Gl.STENCIL_BUFFER_BIT);
    Gl.depthMask(false);
    DrawSkybox(GetViewProjection(Aspect, true));
    Gl.depthMask(true);

    BindPartProgram();
    Gl.uniformMatrix4fv(
      PartUniforms.ViewProjection,
      false,
      ViewProjection
    );
    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      ShadowsActive ? 0 : 2,
      SkyTexture,
      DummyMirrorTexture,
      Width,
      Height,
      DummyCubeTexture
    );
    const VisiblePartSet = new Set(VisibleParts);
    for (const Part of OpaqueParts) {
      window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 0);
      Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
    }
    DrawHinges(VisiblePartSet);
    DrawFlags(VisiblePartSet);

    if (ShadowsActive) {
      StencilShadows?.RenderStencil(ViewProjection);

      BindPartProgram();
      Gl.uniformMatrix4fv(
        PartUniforms.ViewProjection,
        false,
        ViewProjection
      );
      window.Lighting.Apply(
        Gl,
        PartUniforms,
        SurfaceTextures,
        CameraEye,
        1,
        SkyTexture,
        DummyMirrorTexture,
        Width,
        Height,
        DummyCubeTexture
      );
      Gl.enable(Gl.STENCIL_TEST);
      Gl.stencilMask(0x00);
      Gl.stencilFunc(Gl.EQUAL, 0, 0xFF);
      Gl.stencilOp(Gl.KEEP, Gl.KEEP, Gl.KEEP);
      Gl.enable(Gl.BLEND);
      Gl.blendFunc(Gl.ONE, Gl.ONE);
      Gl.depthMask(false);
      Gl.depthFunc(Gl.LEQUAL);
      for (const Part of OpaqueParts) {
        window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 0);
        Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
      }
      DrawHinges(VisiblePartSet);
      DrawFlags(VisiblePartSet);
      Gl.disable(Gl.STENCIL_TEST);
      Gl.stencilMask(0xFF);
      Gl.disable(Gl.BLEND);
      Gl.depthMask(true);
    }

    for (const Part of OpaqueParts) {
      const Mirror = Number.isFinite(Part.Item.Mirror) ? Part.Item.Mirror : 0;
      if (Mirror <= 0) {
        continue;
      }
      const Shape = Part.Item.Shape || 'Block';
      if (Shape === 'Block' && window.PartGeometry?.GetPartFacesWorld) {
        const Faces = window.PartGeometry.GetPartFacesWorld(Part.Item);
        for (let FaceIdx = 0; FaceIdx < 6; FaceIdx += 1) {
          const Face = Faces[FaceIdx];
          const ToCam = [
            CameraEye[0] - Face.Center[0],
            CameraEye[1] - Face.Center[1],
            CameraEye[2] - Face.Center[2]
          ];
          if (Dot(Face.Normal, ToCam) > 0) {
            DrawMirrorOverlay(
              Part,
              Part.FirstVertex + FaceIdx * 6,
              6,
              Face.Center,
              Face.Normal,
              ViewProjection,
              Aspect,
              CameraEye
            );
          }
        }
      } else if (Shape === 'Wedge') {
        const WedgeFaces = GetWedgeMirrorFacesWorld(Part.Item);
        for (const Face of WedgeFaces) {
          const ToCam = [
            CameraEye[0] - Face.Center[0],
            CameraEye[1] - Face.Center[1],
            CameraEye[2] - Face.Center[2]
          ];
          if (Dot(Face.Normal, ToCam) > 0) {
            DrawMirrorOverlay(
              Part,
              Part.FirstVertex + Face.First,
              Face.Count,
              Face.Center,
              Face.Normal,
              ViewProjection,
              Aspect,
              CameraEye
            );
          }
        }
      } else {
        RenderMirrorCubemap(Part.Center, Part);
        DrawMirrorCubeOverlay(Part, Part.FirstVertex, Part.VertexCount, ViewProjection, CameraEye);
      }
    }

    if (TransparentParts.length > 0) {
      TransparentParts.sort((First, Second) =>
        Math.hypot(
          Second.Center[0] - CameraEye[0],
          Second.Center[1] - CameraEye[1],
          Second.Center[2] - CameraEye[2]
        ) -
        Math.hypot(
          First.Center[0] - CameraEye[0],
          First.Center[1] - CameraEye[1],
          First.Center[2] - CameraEye[2]
        )
      );
      for (const Part of TransparentParts) {
        const Mirror = Number.isFinite(Part.Item.Mirror) ? Part.Item.Mirror : 0;
        const Shape = Part.Item.Shape || 'Block';
        if (Mirror > 0 && Shape === 'Block' && window.PartGeometry?.GetPartFacesWorld) {
          if (Part.VertexCount > 36) {
            DrawTransparentSlice(Part, Part.FirstVertex + 36, Part.VertexCount - 36, false, ViewProjection, CameraEye, ShadowsActive);
          }
          const Faces = window.PartGeometry.GetPartFacesWorld(Part.Item);
          for (let FaceIdx = 0; FaceIdx < 6; FaceIdx += 1) {
            const Face = Faces[FaceIdx];
            const ToCam = [
              CameraEye[0] - Face.Center[0],
              CameraEye[1] - Face.Center[1],
              CameraEye[2] - Face.Center[2]
            ];
            if (Dot(Face.Normal, ToCam) > 0) {
              RenderMirrorPlane(Face.Center, Face.Normal, Part, ViewProjection, Aspect, CameraEye);
              DrawTransparentSlice(Part, Part.FirstVertex + FaceIdx * 6, 6, true, ViewProjection, CameraEye, ShadowsActive);
            } else {
              DrawTransparentSlice(Part, Part.FirstVertex + FaceIdx * 6, 6, false, ViewProjection, CameraEye, ShadowsActive);
            }
          }
        } else if (Mirror > 0 && Shape === 'Wedge') {
          if (Part.VertexCount > 24) {
            DrawTransparentSlice(Part, Part.FirstVertex + 24, Part.VertexCount - 24, false, ViewProjection, CameraEye, ShadowsActive);
          }
          const WedgeFaces = GetWedgeMirrorFacesWorld(Part.Item);
          for (const Face of WedgeFaces) {
            const ToCam = [
              CameraEye[0] - Face.Center[0],
              CameraEye[1] - Face.Center[1],
              CameraEye[2] - Face.Center[2]
            ];
            if (Dot(Face.Normal, ToCam) > 0) {
              RenderMirrorPlane(Face.Center, Face.Normal, Part, ViewProjection, Aspect, CameraEye);
              DrawTransparentSlice(Part, Part.FirstVertex + Face.First, Face.Count, true, ViewProjection, CameraEye, ShadowsActive);
            } else {
              DrawTransparentSlice(Part, Part.FirstVertex + Face.First, Face.Count, false, ViewProjection, CameraEye, ShadowsActive);
            }
          }
        } else if (Mirror > 0) {
          RenderMirrorCubemap(Part.Center, Part);
          DrawTransparentSlice(Part, Part.FirstVertex, Part.VertexCount, false, ViewProjection, CameraEye, ShadowsActive, true);
        } else {
          DrawTransparentSlice(Part, Part.FirstVertex, Part.VertexCount, false, ViewProjection, CameraEye, ShadowsActive);
        }
      }
    }

    if (ShadowsActive) {
      ContactShadows?.Draw(ViewProjection);
    }
    DrawPartOutlines(ViewProjection, VisibleParts, CameraEye);
    if (IncludeOverlays) {
      DrawSelectionBoxes(ViewProjection);
      window.HandleGiz?.Draw(ViewProjection, CameraEye);
    }
  }

  function RenderFrame() {
    AnimationFrame = undefined;
    if (!Gl || !Canvas.isConnected || Canvas.hidden) {
      return;
    }
    ResizeCanvas();
    const Bounds = Canvas.getBoundingClientRect();
    RenderSceneToTarget(null, Canvas.width, Canvas.height, Bounds.width || Canvas.width, true, true);
  }

  function RequestRender() {
    if (AnimationFrame === undefined) {
      AnimationFrame = window.requestAnimationFrame(RenderFrame);
    }
  }

  function Orbit(DeltaX, DeltaY) {
    if (DeltaX !== 0 || DeltaY !== 0) {
      window.Input?.ClearSpawnAnchor?.();
    }
    Camera.Yaw -= DeltaX * 0.008;
    Camera.Elevation = Math.max(
      0.02,
      Math.min(Math.PI - 0.02, Camera.Elevation + DeltaY * 0.008)
    );
    RequestRender();
  }

  function IsFirstPerson() {
    return Boolean(window.PlayerCharacterController?.IsActive?.() && Camera.Distance <= FirstPersonThreshold);
  }

  function SyncCharacterCamera() {
    if (!window.PlayerCharacterController?.IsActive?.()) {
      return;
    }
    const Head = window.PlayerCharacterController.GetHead?.();
    if (Array.isArray(Head?.Position) && Head.Position.length === 3) {
      Camera.Target = [Head.Position[0], Head.Position[1], Head.Position[2]];
      RequestRender();
    }
  }

  function EnterCharacterCamera(HeadItem) {
    if (!SavedEditorCamera) {
      SavedEditorCamera = {
        Target: [...Camera.Target],
        Yaw: Camera.Yaw,
        Elevation: Camera.Elevation,
        Distance: Camera.Distance
      };
    }
    if (Array.isArray(HeadItem?.Position) && HeadItem.Position.length === 3) {
      Camera.Target = [...HeadItem.Position];
    }
    Camera.Elevation = 1.15;
    Camera.Distance = DefaultCharacterZoom;
    RequestRender();
  }

  function ExitCharacterCamera() {
    if (!SavedEditorCamera) {
      return;
    }
    Camera.Target = [...SavedEditorCamera.Target];
    Camera.Yaw = SavedEditorCamera.Yaw;
    Camera.Elevation = SavedEditorCamera.Elevation;
    Camera.Distance = SavedEditorCamera.Distance;
    SavedEditorCamera = null;
    RequestRender();
  }

  function ResetCharacterCameraZoom() {
    if (!window.PlayerCharacterController?.IsActive?.()) {
      return false;
    }
    Camera.Distance = DefaultCharacterZoom;
    RequestRender();
    return true;
  }

  function MoveLocal(Forward, Strafe, DeltaSeconds) {
    if (DeltaSeconds <= 0) {
      return;
    }
    if (Forward !== 0 || Strafe !== 0) {
      window.Input?.ClearSpawnAnchor?.();
    }
    const Direction = GetCameraLookDirection();
    const Right = [Math.cos(Camera.Yaw), 0, -Math.sin(Camera.Yaw)];
    const Speed = 20 * DeltaSeconds;
    for (let Axis = 0; Axis < 3; Axis += 1) {
      Camera.Target[Axis] += (Direction[Axis] * Forward + Right[Axis] * Strafe) * Speed;
    }
    RequestRender();
  }

  function Zoom(DeltaY, ClientX, ClientY) {
    if (!Number.isFinite(DeltaY) || DeltaY === 0) {
      return;
    }
    const ClampedDelta = Math.max(-240, Math.min(240, DeltaY));
    if (window.PlayerCharacterController?.IsActive?.()) {
      const Factor = Math.exp(ClampedDelta * 0.0018);
      if (ClampedDelta < 0) {
        if (Camera.Distance <= 0.85) {
          Camera.Distance = 0;
        } else {
          const Next = Camera.Distance * Factor;
          Camera.Distance = Next < 0.75 ? 0 : Next;
        }
      } else if (Camera.Distance <= 0.05) {
        Camera.Distance = 1.25;
      } else {
        Camera.Distance = Camera.Distance * Factor;
      }
      RequestRender();
      return;
    }

    const Factor = Math.exp(ClampedDelta * 0.0015);
    const Ray = Canvas && Number.isFinite(ClientX) && Number.isFinite(ClientY)
      ? GetPointerRay(ClientX, ClientY, true)
      : null;

    if (!Ray) {
      Camera.Distance = Math.max(2, Math.min(300, Camera.Distance * Factor));
      RequestRender();
      return;
    }

    const Hit = PickSurface(ClientX, ClientY);
    const ZoomingIn = ClampedDelta < 0;
    const ReferenceDistance = Hit
      ? Math.min(Math.max(Hit.Distance, ZoomingIn ? 1 : 6), 120)
      : Math.max(Camera.Distance, 16);
    let Step = ReferenceDistance * (1 - Factor);
    if (Hit && ZoomingIn) {
      Step = Math.min(Step, Math.max(0, Hit.Distance - 0.25));
    }

    for (let Axis = 0; Axis < 3; Axis += 1) {
      Camera.Target[Axis] += Ray.Direction[Axis] * Step;
    }
    RequestRender();
  }

  function GetPointerRay(ClientX, ClientY, AllowOutside = false) {
    const Bounds = Canvas.getBoundingClientRect();
    if (Bounds.width <= 0 || Bounds.height <= 0 ||
      (!AllowOutside && (
        ClientX < Bounds.left || ClientX > Bounds.right ||
        ClientY < Bounds.top || ClientY > Bounds.bottom
      ))) {
      return null;
    }

    const Eye = GetCameraEye();
    const Forward = GetCameraLookDirection();
    const Back = Forward.map((Value) => -Value);
    const ReferenceUp = Math.abs(Forward[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0];
    const Right = Normalize(Cross(ReferenceUp, Back));
    const Up = Cross(Back, Right);
    const ScreenX = (ClientX - Bounds.left) / Bounds.width * 2 - 1;
    const ScreenY = 1 - (ClientY - Bounds.top) / Bounds.height * 2;
    const FieldScale = Math.tan(Math.PI / 6);
    const Direction = Normalize(Forward.map((Value, Axis) =>
      Value +
      Right[Axis] * ScreenX * FieldScale * Bounds.width / Bounds.height +
      Up[Axis] * ScreenY * FieldScale
    ));
    return { Origin: Eye, Direction };
  }

  function IntersectHorizontalPlane(ClientX, ClientY, PlaneY) {
    const Ray = GetPointerRay(ClientX, ClientY);
    if (!Ray || !Number.isFinite(PlaneY) || Math.abs(Ray.Direction[1]) < 1e-8) {
      return null;
    }

    const Distance = (PlaneY - Ray.Origin[1]) / Ray.Direction[1];
    if (Distance <= 0) {
      return null;
    }
    return Ray.Origin.map((Value, Axis) => Value + Ray.Direction[Axis] * Distance);
  }

  function ProjectToViewport(Position) {
    if (!Canvas || !Array.isArray(Position) || Position.length !== 3) {
      return null;
    }

    const Bounds = Canvas.getBoundingClientRect();
    const Matrix = GetViewProjection(Canvas.width / Canvas.height);
    const ClipX = Matrix[0] * Position[0] + Matrix[4] * Position[1] +
      Matrix[8] * Position[2] + Matrix[12];
    const ClipY = Matrix[1] * Position[0] + Matrix[5] * Position[1] +
      Matrix[9] * Position[2] + Matrix[13];
    const ClipZ = Matrix[2] * Position[0] + Matrix[6] * Position[1] +
      Matrix[10] * Position[2] + Matrix[14];
    const ClipW = Matrix[3] * Position[0] + Matrix[7] * Position[1] +
      Matrix[11] * Position[2] + Matrix[15];
    if (ClipW <= 0 || ClipZ < -ClipW || ClipZ > ClipW) {
      return null;
    }

    const X = ClipX / ClipW;
    const Y = ClipY / ClipW;
    if (X < -1 || X > 1 || Y < -1 || Y > 1) {
      return null;
    }

    return {
      X: Bounds.left + (X + 1) * Bounds.width / 2,
      Y: Bounds.top + (1 - Y) * Bounds.height / 2
    };
  }

  function TransformPartVertex(Item, Matrix, Vertex) {
    const Scaled = [
      Vertex[0] * Item.Size[0],
      Vertex[1] * Item.Size[1],
      Vertex[2] * Item.Size[2]
    ];
    const Rotated = window.PartGeometry.TransformVector(Matrix, Scaled);
    return [
      Rotated[0] + Item.Position[0],
      Rotated[1] + Item.Position[1],
      Rotated[2] + Item.Position[2]
    ];
  }

  function PickSurface(ClientX, ClientY, ExcludedItems = []) {
    const Ray = GetPointerRay(ClientX, ClientY);
    if (!Ray) {
      return null;
    }

    const Excluded = new Set(ExcludedItems);
    let NearestHit = null;
    let NearestDistance = Infinity;

    for (const Part of Parts) {
      if (Excluded.has(Part.Item) ||
        window.PlayerCharacterController?.ShouldHidePart?.(Part.Item) ||
        !IntersectRaySphere(Ray.Origin, Ray.Direction, Part.Center, Part.Radius + 0.05)) {
        continue;
      }
      const Matrix = window.PartGeometry.GetRotationMatrix(Part.Item.Rotation);
      for (const Face of Part.Geometry.Faces) {
        const First = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[0]]);
        for (let Index = 1; Index < Face.length - 1; Index += 1) {
          const Second = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[Index]]);
          const Third = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[Index + 1]]);
          const FaceNormal = Normalize(Cross(
            Second.map((Value, Axis) => Value - First[Axis]),
            Third.map((Value, Axis) => Value - First[Axis])
          ));
          if (Dot(FaceNormal, Ray.Direction) >= 0) {
            continue;
          }

          const Distance = IntersectTriangle(
            Ray.Origin,
            Ray.Direction,
            First,
            Second,
            Third
          );
          if (Distance !== null && Distance < NearestDistance) {
            NearestDistance = Distance;
            NearestHit = {
              Item: Part.Item,
              Distance,
              Point: Ray.Origin.map((Value, Axis) => Value + Ray.Direction[Axis] * Distance),
              Normal: FaceNormal
            };
          }
        }
      }
    }
    return NearestHit;
  }

  function GetPickedFace(ClientX, ClientY) {
    const Hit = PickSurface(ClientX, ClientY);
    if (!Hit || !window.PartGeometry) {
      return null;
    }
    const Matrix = window.PartGeometry.GetRotationMatrix(Hit.Item.Rotation);
    const LocalNormal = [
      Matrix[0] * Hit.Normal[0] + Matrix[3] * Hit.Normal[1] + Matrix[6] * Hit.Normal[2],
      Matrix[1] * Hit.Normal[0] + Matrix[4] * Hit.Normal[1] + Matrix[7] * Hit.Normal[2],
      Matrix[2] * Hit.Normal[0] + Matrix[5] * Hit.Normal[1] + Matrix[8] * Hit.Normal[2]
    ];
    return {
      Item: Hit.Item,
      Side: window.PartGeometry.GetSideFromNormal(LocalNormal),
      Point: Hit.Point,
      Normal: Hit.Normal
    };
  }

  function Pick(ClientX, ClientY, IncludeLocked = false) {
    const Ray = GetPointerRay(ClientX, ClientY);
    if (!Ray) {
      return null;
    }

    let NearestItem = null;
    let NearestDistance = Infinity;

    for (const Part of Parts) {
      if ((!IncludeLocked && Part.Item.Lock) ||
        window.PlayerCharacterController?.ShouldHidePart?.(Part.Item) ||
        !IntersectRaySphere(Ray.Origin, Ray.Direction, Part.Center, Part.Radius + 0.05)) {
        continue;
      }
      const Matrix = window.PartGeometry.GetRotationMatrix(Part.Item.Rotation);
      for (const Face of Part.Geometry.Faces) {
        const First = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[0]]);
        for (let Index = 1; Index < Face.length - 1; Index += 1) {
          const Second = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[Index]]);
          const Third = TransformPartVertex(Part.Item, Matrix, Part.Geometry.Vertices[Face[Index + 1]]);
          const Distance = IntersectTriangle(
            Ray.Origin,
            Ray.Direction,
            First,
            Second,
            Third
          );
          if (Distance !== null && Distance < NearestDistance) {
            NearestItem = Part.Item;
            NearestDistance = Distance;
          }
        }
      }
    }
    return NearestItem;
  }

  function ShowError(Error) {
    console.error('Unable to initialize the 3D renderer.', Error);
    const Message = document.createElement('p');
    Message.className = 'RenderError';
    Message.textContent = `Unable to render the 3D scene: ${
      Error instanceof Error ? Error.message : String(Error)
    }`;
    Canvas.replaceChildren(Message);
  }

  function Initialize() {
    const Viewport = document.querySelector('.SceneCanvas');
    if (!Viewport) {
      throw new Error('The scene viewport is required to initialize rendering');
    }
    Canvas = document.createElement('canvas');
    Canvas.className = 'RenderCanvas';
    Viewport.append(Canvas);
    try {
      Gl = Canvas.getContext('webgl', { alpha: false, antialias: true, stencil: true });
      if (!Gl) {
        throw new Error('This device does not support WebGL');
      }
      PartProgram = CreateProgram(
        window.Lighting.VertexShader,
        window.Lighting.FragmentShader
      );
      PartUniforms = window.Lighting.GetUniforms(Gl, PartProgram);
      SelectionProgram = CreateProgram(SelectionVertexShader, SelectionFragmentShader);
      SkyProgram = CreateProgram(SkyVertexShader, SkyFragmentShader);
      StencilShadows = window.StencilShadow?.Create(Gl);
      SurfaceTextures = window.ImageLoader?.LoadSurfaceTextures(Gl, RequestRender);
      ContactShadows = window.ContactShadow?.Create(Gl);
      PartBuffer = Gl.createBuffer();
      HingeBuffer = Gl.createBuffer();
      FlagBuffer = Gl.createBuffer();
      SelectionBuffer = Gl.createBuffer();
      OutlineBuffer = Gl.createBuffer();
      SkyBuffer = Gl.createBuffer();
      SkyTexture = Gl.createTexture();
      MirrorFramebuffer = Gl.createFramebuffer();
      MirrorTexture = Gl.createTexture();
      MirrorDepthBuffer = Gl.createRenderbuffer();
      MirrorCubeFramebuffer = Gl.createFramebuffer();
      MirrorCubeTexture = Gl.createTexture();
      MirrorCubeDepthBuffer = Gl.createRenderbuffer();
      DummyMirrorTexture = Gl.createTexture();
      DummyCubeTexture = Gl.createTexture();
      if (!PartBuffer || !HingeBuffer || !FlagBuffer ||
        !SelectionBuffer || !OutlineBuffer || !SkyBuffer || !SkyTexture ||
        !MirrorFramebuffer || !MirrorTexture || !MirrorDepthBuffer ||
        !MirrorCubeFramebuffer || !MirrorCubeTexture || !MirrorCubeDepthBuffer ||
        !DummyMirrorTexture || !DummyCubeTexture) {
        throw new Error('Unable to allocate WebGL rendering resources');
      }
      InitMirrorCubemap();
      InitDummyMirrorTextures();
      Gl.bindBuffer(Gl.ARRAY_BUFFER, SkyBuffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, BuildSkybox(), Gl.STATIC_DRAW);
      Gl.enable(Gl.DEPTH_TEST);
      Gl.depthFunc(Gl.LEQUAL);
      window.Input.Attach(Canvas);
      window.HandleGiz?.Attach(Gl, Canvas);
      window.Select.Attach(Canvas);
      window.Drag.Attach(Canvas);
      window.DragSelection.AttachViewport(Canvas);
      ResizeObserverInstance = new ResizeObserver(RequestRender);
      ResizeObserverInstance.observe(Viewport);
      window.addEventListener('resize', RequestRender);
      document.addEventListener('SceneDataChanged', (Event) => {
        Items = Event.detail.Items;
        BuildPartBuffer();
        RebuildOutlineCache();
        BuildSelectionBuffer();
        if (Event.detail.UpdateShadows !== false) {
          UpdateShadows();
        }
        RequestRender();
      });
      document.addEventListener('SceneSelectionChange', (Event) => {
        SelectedItems = Event.detail.Items;
        BuildSelectionBuffer();
        RequestRender();
      });
      document.addEventListener('PlaceClosed', () => {
        Items = [];
        SelectedItems = [];
        HoveredItem = null;
        HoveredFace = null;
        BuildPartBuffer();
        RebuildOutlineCache();
        BuildSelectionBuffer();
        UpdateShadows();
        RequestRender();
      });
      LoadSkyTexture();
      BuildPartBuffer();
      RebuildOutlineCache();
      BuildSelectionBuffer();
      UpdateShadows();
      RequestRender();
    } catch (Error) {
      ShowError(Error);
    }
  }

  function SetHoveredItem(Item) {
    const Next = Item || null;
    if (Next === HoveredItem) {
      return;
    }
    HoveredItem = Next;
    if (Gl) {
      BuildSelectionBuffer();
      RequestRender();
    }
  }

  function SetHoveredFace(Face) {
    const Next = Face?.Item && Face?.Side ? { Item: Face.Item, Side: Face.Side } : null;
    if (Next?.Item === HoveredFace?.Item && Next?.Side === HoveredFace?.Side) {
      return;
    }
    HoveredFace = Next;
    if (Gl) {
      BuildSelectionBuffer();
      RequestRender();
    }
  }

  function RoundCoord(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function FindLocalizedSurfaceTop(SpawnX, SpawnZ, HalfX, HalfZ, SceneItems, Hit = null) {
    if (!Array.isArray(SceneItems)) {
      return 0;
    }
    const SpawnMinX = SpawnX - HalfX;
    const SpawnMaxX = SpawnX + HalfX;
    const SpawnMinZ = SpawnZ - HalfZ;
    const SpawnMaxZ = SpawnZ + HalfZ;
    const HitItem = Hit?.Item || null;
    const MaxSurfaceY = Hit ? Hit.Point[1] : Infinity;
    let MaxTop = 0;

    for (const Part of SceneItems) {
      if (!Part || Part.ClassName !== 'BasePart' ||
        !Array.isArray(Part.Position) || !Array.isArray(Part.Size)) {
        continue;
      }
      const PartHalf = window.PartGeometry
        ? window.PartGeometry.GetWorldHalfExtents(Part)
        : [Part.Size[0] / 2, Part.Size[1] / 2, Part.Size[2] / 2];
      const OverlapX = Math.min(SpawnMaxX, Part.Position[0] + PartHalf[0]) -
        Math.max(SpawnMinX, Part.Position[0] - PartHalf[0]);
      const OverlapZ = Math.min(SpawnMaxZ, Part.Position[2] + PartHalf[2]) -
        Math.max(SpawnMinZ, Part.Position[2] - PartHalf[2]);
      if (OverlapX <= 0.005 || OverlapZ <= 0.005) {
        continue;
      }
      const PartMinY = Part.Position[1] - PartHalf[1];
      const PartTopY = Part.Position[1] + PartHalf[1];
      const Allowed = Part === HitItem || (PartMinY <= MaxSurfaceY + 0.05 && PartTopY <= MaxSurfaceY + 0.05);
      if (Allowed && PartTopY > MaxTop) {
        MaxTop = PartTopY;
      }
    }

    return RoundCoord(MaxTop);
  }

  function GetSpawnPosition(Size, SceneItems = Items) {
    const SafeSize = Array.isArray(Size) && Size.length === 3 ? Size : [4, 1.2, 2];
    const HalfX = SafeSize[0] / 2;
    const HalfY = SafeSize[1] / 2;
    const HalfZ = SafeSize[2] / 2;
    const GridSize = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    const Snap = window.SnapToGrid ? window.SnapToGrid.Snap : (Value) => Math.round(Value);

    if (!Canvas) {
      const Top = FindLocalizedSurfaceTop(0, 0, HalfX, HalfZ, SceneItems);
      return [0, RoundCoord(Top + HalfY), 0];
    }

    const Bounds = Canvas.getBoundingClientRect();
    if (Bounds.width <= 0 || Bounds.height <= 0) {
      const Top = FindLocalizedSurfaceTop(0, 0, HalfX, HalfZ, SceneItems);
      return [0, RoundCoord(Top + HalfY), 0];
    }

    const Pointer = window.Input?.GetSpawnPointer?.();
    const ClientX = Pointer ? Pointer.X : Bounds.left + Bounds.width / 2;
    const ClientY = Pointer ? Pointer.Y : Bounds.top + Bounds.height / 2;
    const Hit = PickSurface(ClientX, ClientY);

    let RawX = 0;
    let RawZ = 0;
    if (Hit) {
      RawX = Hit.Point[0] + Hit.Normal[0] * HalfX;
      RawZ = Hit.Point[2] + Hit.Normal[2] * HalfZ;
    } else {
      const Baseplate = Array.isArray(SceneItems)
        ? SceneItems.find((Item) => Item?.ClassName === 'BasePart' && Item.Name === 'Baseplate' &&
          Array.isArray(Item.Position) && Array.isArray(Item.Size))
        : null;
      const GroundY = Baseplate ? Baseplate.Position[1] + Baseplate.Size[1] / 2 : 0;
      const Ray = GetPointerRay(ClientX, ClientY, true);
      const PlaneHit = IntersectHorizontalPlane(ClientX, ClientY, GroundY);
      if (PlaneHit && Ray) {
        const Dx = PlaneHit[0] - Ray.Origin[0];
        const Dz = PlaneHit[2] - Ray.Origin[2];
        const Dist = Math.hypot(Dx, Dz);
        const MaxDist = 80;
        const Scale = Dist > MaxDist ? MaxDist / Dist : 1;
        RawX = Ray.Origin[0] + Dx * Scale;
        RawZ = Ray.Origin[2] + Dz * Scale;
      } else if (Ray) {
        RawX = Ray.Origin[0] + Ray.Direction[0] * 16;
        RawZ = Ray.Origin[2] + Ray.Direction[2] * 16;
      } else {
        RawX = Camera.Target[0];
        RawZ = Camera.Target[2];
      }
    }

    const SpawnX = RoundCoord(Snap(RawX - HalfX, GridSize) + HalfX);
    const SpawnZ = RoundCoord(Snap(RawZ - HalfZ, GridSize) + HalfZ);
    const SupportTop = FindLocalizedSurfaceTop(SpawnX, SpawnZ, HalfX, HalfZ, SceneItems, Hit);
    let SpawnY = RoundCoord(SupportTop + HalfY);
    if (Hit && Hit.Normal[1] < -0.5) {
      SpawnY = RoundCoord(Math.max(SupportTop + HalfY, Hit.Point[1] - HalfY));
    }

    return [SpawnX, SpawnY, SpawnZ];
  }

  function CollectBaseParts(SelectedList) {
    if (!Array.isArray(SelectedList) || SelectedList.length === 0) {
      return [];
    }
    if (window.Explorer?.GetDescendantBaseParts) {
      return window.Explorer.GetDescendantBaseParts(SelectedList);
    }
    const PartsOut = [];
    for (const Item of SelectedList) {
      if (Item?.ClassName === 'BasePart' && Array.isArray(Item.Position) && Array.isArray(Item.Size)) {
        PartsOut.push(Item);
      }
    }
    return PartsOut;
  }

  function ComputeItemsBounds(PartList) {
    let MinX = Infinity;
    let MinY = Infinity;
    let MinZ = Infinity;
    let MaxX = -Infinity;
    let MaxY = -Infinity;
    let MaxZ = -Infinity;
    for (const Part of PartList) {
      if (!Part || Part.ClassName !== 'BasePart' ||
        !Array.isArray(Part.Position) || !Array.isArray(Part.Size)) {
        continue;
      }
      const Half = window.PartGeometry?.GetWorldHalfExtents
        ? window.PartGeometry.GetWorldHalfExtents(Part)
        : [Part.Size[0] * 0.5, Part.Size[1] * 0.5, Part.Size[2] * 0.5];
      MinX = Math.min(MinX, Part.Position[0] - Half[0]);
      MinY = Math.min(MinY, Part.Position[1] - Half[1]);
      MinZ = Math.min(MinZ, Part.Position[2] - Half[2]);
      MaxX = Math.max(MaxX, Part.Position[0] + Half[0]);
      MaxY = Math.max(MaxY, Part.Position[1] + Half[1]);
      MaxZ = Math.max(MaxZ, Part.Position[2] + Half[2]);
    }
    if (!Number.isFinite(MinX)) {
      return null;
    }
    return { Min: [MinX, MinY, MinZ], Max: [MaxX, MaxY, MaxZ] };
  }

  function FocusOnItems(SelectedList) {
    const TargetParts = CollectBaseParts(SelectedList);
    const Bounds = ComputeItemsBounds(TargetParts);
    if (!Bounds) {
      return false;
    }
    const Center = [
      (Bounds.Min[0] + Bounds.Max[0]) * 0.5,
      (Bounds.Min[1] + Bounds.Max[1]) * 0.5,
      (Bounds.Min[2] + Bounds.Max[2]) * 0.5
    ];
    const HalfDiag = Math.hypot(
      (Bounds.Max[0] - Bounds.Min[0]) * 0.5,
      (Bounds.Max[1] - Bounds.Min[1]) * 0.5,
      (Bounds.Max[2] - Bounds.Min[2]) * 0.5
    );
    const SafeRadius = Math.max(0.5, HalfDiag);
    const RequiredDistance = Math.min(280, Math.max(6, SafeRadius * 2.4 + 4));

    Camera.Target = Center;
    if (!Number.isFinite(Camera.Elevation) || Camera.Elevation < 0.05) {
      Camera.Elevation = 1.05;
    }
    Camera.Distance = RequiredDistance;
    window.Input?.ClearSpawnAnchor?.();
    RequestRender();
    return true;
  }

  function EnsurePreviewTarget(Width, Height) {
    if (!PreviewFramebuffer) {
      PreviewFramebuffer = Gl.createFramebuffer();
      PreviewTexture = Gl.createTexture();
      PreviewDepthBuffer = Gl.createRenderbuffer();
    }
    if (!PreviewFramebuffer || !PreviewTexture || !PreviewDepthBuffer) {
      return false;
    }
    if (PreviewWidth !== Width || PreviewHeight !== Height) {
      PreviewWidth = Width;
      PreviewHeight = Height;
      Gl.bindTexture(Gl.TEXTURE_2D, PreviewTexture);
      Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, Width, Height, 0, Gl.RGBA, Gl.UNSIGNED_BYTE, null);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);

      Gl.bindFramebuffer(Gl.FRAMEBUFFER, PreviewFramebuffer);
      Gl.framebufferTexture2D(Gl.FRAMEBUFFER, Gl.COLOR_ATTACHMENT0, Gl.TEXTURE_2D, PreviewTexture, 0);

      PreviewHasStencil = true;
      Gl.bindRenderbuffer(Gl.RENDERBUFFER, PreviewDepthBuffer);
      Gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_STENCIL, Width, Height);
      Gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_STENCIL_ATTACHMENT, Gl.RENDERBUFFER, PreviewDepthBuffer);
      if (Gl.checkFramebufferStatus(Gl.FRAMEBUFFER) !== Gl.FRAMEBUFFER_COMPLETE) {
        PreviewHasStencil = false;
        Gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_STENCIL_ATTACHMENT, Gl.RENDERBUFFER, null);
        Gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_COMPONENT16, Width, Height);
        Gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.RENDERBUFFER, PreviewDepthBuffer);
      }
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
    }
    return Gl.checkFramebufferStatus(Gl.FRAMEBUFFER) === Gl.FRAMEBUFFER_COMPLETE || (() => {
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, PreviewFramebuffer);
      const Ok = Gl.checkFramebufferStatus(Gl.FRAMEBUFFER) === Gl.FRAMEBUFFER_COMPLETE;
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
      return Ok;
    })();
  }

  function RenderScenePreview(SceneData, Width = 320, Height = 180) {
    if (!Gl || !SceneData || !Array.isArray(SceneData.Items)) {
      return null;
    }
    if (!EnsurePreviewTarget(Width, Height)) {
      return null;
    }

    const SavedItems = Items;
    const SavedCamera = {
      Target: [...Camera.Target],
      Yaw: Camera.Yaw,
      Elevation: Camera.Elevation,
      Distance: Camera.Distance
    };
    const SavedLighting = window.Lighting?.GetSettings?.() ?? null;
    const SavedCulling = window.Culling?.IsEnabled?.() ?? true;

    try {
      Items = SceneData.Items;
      const AllParts = Items.filter((Item) =>
        Item?.ClassName === 'BasePart' && Array.isArray(Item.Position) && Array.isArray(Item.Size)
      );
      const FocusCandidates = AllParts.filter((Item) => Item.Name !== 'Baseplate');
      const Bounds = ComputeItemsBounds(FocusCandidates.length > 0 ? FocusCandidates : AllParts);
      if (Bounds) {
        Camera.Target = [
          (Bounds.Min[0] + Bounds.Max[0]) * 0.5,
          (Bounds.Min[1] + Bounds.Max[1]) * 0.5,
          (Bounds.Min[2] + Bounds.Max[2]) * 0.5
        ];
        const HalfDiag = Math.hypot(
          (Bounds.Max[0] - Bounds.Min[0]) * 0.5,
          (Bounds.Max[1] - Bounds.Min[1]) * 0.5,
          (Bounds.Max[2] - Bounds.Min[2]) * 0.5
        );
        Camera.Yaw = 0.62;
        Camera.Elevation = 1.05;
        Camera.Distance = Math.min(220, Math.max(12, HalfDiag * 2.4 + 4));
      } else {
        Camera.Target = [0, 2, 0];
        Camera.Yaw = 0.62;
        Camera.Elevation = 1.05;
        Camera.Distance = 16;
      }

      if (window.Lighting) {
        window.Lighting.SetSettings(SceneData.Lighting || window.Lighting.DefaultSettings || {});
      }
      if (window.Culling && SceneData.Workspace && typeof SceneData.Workspace.Culling === 'boolean') {
        window.Culling.SetEnabled(SceneData.Workspace.Culling);
      }

      BuildPartBuffer();
      RebuildOutlineCache();
      UpdateShadows();
      RenderSceneToTarget(PreviewFramebuffer, Width, Height, Width, false, PreviewHasStencil);

      const Pixels = new Uint8Array(Width * Height * 4);
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, PreviewFramebuffer);
      Gl.readPixels(0, 0, Width, Height, Gl.RGBA, Gl.UNSIGNED_BYTE, Pixels);

      if (!PreviewReadCanvas) {
        PreviewReadCanvas = document.createElement('canvas');
        PreviewReadContext = PreviewReadCanvas.getContext('2d');
      }
      if (!PreviewReadContext) {
        return null;
      }
      PreviewReadCanvas.width = Width;
      PreviewReadCanvas.height = Height;
      const ImgData = PreviewReadContext.createImageData(Width, Height);
      const RowBytes = Width * 4;
      for (let Y = 0; Y < Height; Y += 1) {
        const SrcStart = (Height - 1 - Y) * RowBytes;
        ImgData.data.set(Pixels.subarray(SrcStart, SrcStart + RowBytes), Y * RowBytes);
      }
      PreviewReadContext.putImageData(ImgData, 0, 0);
      return PreviewReadCanvas.toDataURL('image/png');
    } catch (Err) {
      console.warn('Unable to render place preview.', Err);
      return null;
    } finally {
      Items = SavedItems;
      Camera.Target = SavedCamera.Target;
      Camera.Yaw = SavedCamera.Yaw;
      Camera.Elevation = SavedCamera.Elevation;
      Camera.Distance = SavedCamera.Distance;
      if (SavedLighting && window.Lighting) {
        window.Lighting.SetSettings(SavedLighting);
      }
      if (window.Culling) {
        window.Culling.SetEnabled(SavedCulling);
      }
      BuildPartBuffer();
      RebuildOutlineCache();
      UpdateShadows();
      ActiveTargetFramebuffer = null;
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
      if (Canvas) {
        ActiveTargetWidth = Canvas.width;
        ActiveTargetHeight = Canvas.height;
        Gl.viewport(0, 0, Canvas.width, Canvas.height);
      }
    }
  }

  document.addEventListener('DOMContentLoaded', Initialize, { once: true });
  window.Render = {
    Initialize,
    RequestRender,
    Orbit,
    MoveLocal,
    Zoom,
    FocusOnItems,
    RenderScenePreview,
    Pick,
    PickSurface,
    GetPickedFace,
    GetSpawnPosition,
    FindLocalizedSurfaceTop,
    SetHoveredItem,
    SetHoveredFace,
    GetPointerRay,
    GetCameraEye,
    GetCameraYaw: () => Camera.Yaw,
    IsFirstPerson,
    EnterCharacterCamera,
    ExitCharacterCamera,
    SyncCharacterCamera,
    ResetCharacterCameraZoom,
    GetCameraRight: () => [Math.cos(Camera.Yaw), 0, -Math.sin(Camera.Yaw)],
    IntersectHorizontalPlane,
    ProjectToViewport
  };
})();