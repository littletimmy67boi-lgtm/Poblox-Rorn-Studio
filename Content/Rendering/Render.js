(() => {
  const SelectionVertexShader = `
    attribute vec3 aStart;
    attribute vec3 aEnd;
    attribute float aEndpoint;
    attribute float aSide;
    uniform mat4 uViewProjection;
    uniform vec2 uViewportSize;
    uniform float uHalfThickness;
    void main() {
      vec4 Start = uViewProjection * vec4(aStart, 1.0);
      vec4 End = uViewProjection * vec4(aEnd, 1.0);
      vec4 Position = mix(Start, End, aEndpoint);
      vec2 Direction = End.xy / End.w - Start.xy / Start.w;
      float DirectionLength = length(Direction);
      vec2 Normal = vec2(0.0);
      if (DirectionLength > 0.0) {
        Normal = vec2(-Direction.y, Direction.x) / DirectionLength;
      }
      Position.xy += Normal * (uHalfThickness * 2.0 / uViewportSize) *
        aSide * Position.w;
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
    varying vec2 vUv;
    void main() {
      gl_FragColor = texture2D(uSkyTexture, vUv);
    }
  `;
  const Camera = {
    Target: [0, 0, 0],
    Yaw: 0,
    Elevation: 0,
    Distance: 10
  };
  const SkySize = 500;
  const NearPlane = 0.05;
  const FarPlane = 1200;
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
  let SelectionBuffer;
  let SelectionVertexCount = 0;
  let SkyBuffer;
  let SkyTexture;
  let MirrorFramebuffer;
  let MirrorTexture;
  let MirrorDepthBuffer;
  let MirrorWidth = 0;
  let MirrorHeight = 0;
  let Items = [];
  let Parts = [];
  let HingeParts = [];
  let SelectedItems = [];
  let HoveredItem = null;
  let AnimationFrame;
  let ResizeObserverInstance;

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

  function GetCameraEye() {
    const Horizontal = Math.sin(Camera.Elevation);
    return [
      Camera.Target[0] + Camera.Distance * Horizontal * Math.sin(Camera.Yaw),
      Camera.Target[1] + Camera.Distance * Math.cos(Camera.Elevation),
      Camera.Target[2] + Camera.Distance * Horizontal * Math.cos(Camera.Yaw)
    ];
  }

  function GetViewProjection(Aspect, Skybox = false) {
    const Eye = Skybox ? [0, 0, 0] : GetCameraEye();
    const Direction = Skybox
      ? Eye.map((_Value, Axis) => Camera.Target[Axis] - GetCameraEye()[Axis])
      : Camera.Target.map((Value, Axis) => Value - Eye[Axis]);
    const Up = Math.abs(Normalize(Direction)[1]) > 0.999
      ? [0, 0, -1]
      : [0, 1, 0];
    const View = CreateView(Eye, Skybox ? Direction : Camera.Target, Up);
    return MultiplyMatrices(
      CreatePerspective(Math.PI / 3, Aspect, NearPlane, FarPlane),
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

  function BuildPartBuffer() {
    const Vertices = [];
    Parts = [];

    for (const Item of Items) {
      if (!Item || Item.ClassName !== 'BasePart' ||
          !Array.isArray(Item.Position) || !Array.isArray(Item.Size) ||
          Item.Position.length !== 3 || Item.Size.length !== 3 ||
          [...Item.Position, ...Item.Size].some((Value) => !Number.isFinite(Value)) ||
          Item.Size.some((Value) => Value <= 0)) {
        continue;
      }

      const Geometry = window.PartGeometry.GetShape(Item.Shape || 'Block');
      if (!Geometry) {
        console.warn(`Skipping unsupported part shape "${Item.Shape}".`);
        continue;
      }
      const Color = window.BrickColor.GetRGB(Item.BrickColor);
      const FirstVertex = Vertices.length / 12;
      const BevelVertices = window.PartGeometry.BuildTriangles?.(Item) ?? null;
      if (BevelVertices) {
        for (const Entry of BevelVertices) {
          Vertices.push(...Entry.Position, ...Entry.Normal, ...Color, ...Entry.Uv, Entry.SurfaceType);
        }
      } else {
        const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
        const Surfaces = window.PartGeometry.GetSurfaceTypes(Item);
        for (const Face of Geometry.Faces) {
          const First = Geometry.Vertices[Face[0]];
          for (let Index = 1; Index < Face.length - 1; Index += 1) {
            const Triangle = [First, Geometry.Vertices[Face[Index]], Geometry.Vertices[Face[Index + 1]]];
            const LocalScaled = Triangle.map((Vertex) =>
              Vertex.map((Value, Axis) => Value * Item.Size[Axis])
            );
            const LocalNormal = Normalize(Cross(
              LocalScaled[1].map((Value, Axis) => Value - LocalScaled[0][Axis]),
              LocalScaled[2].map((Value, Axis) => Value - LocalScaled[0][Axis])
            ));
            const Side = window.PartGeometry.GetSideFromNormal(LocalNormal);
            const SurfaceIndex = window.PartGeometry.GetSurfaceTypeIndex(Surfaces[Side]);
            const WorldVertices = LocalScaled.map((Scaled) => {
              const Rotated = window.PartGeometry.TransformVector(Matrix, Scaled);
              return Rotated.map((Value, Axis) => Value + Item.Position[Axis]);
            });
            const FaceNormal = Normalize(Cross(
              WorldVertices[1].map((Value, Axis) => Value - WorldVertices[0][Axis]),
              WorldVertices[2].map((Value, Axis) => Value - WorldVertices[0][Axis])
            ));
            const IsCylinderSide = Geometry.SmoothNormals === 'cylinder' &&
              Math.abs(FaceNormal[1]) < 0.01;
            for (let VertexIndex = 0; VertexIndex < Triangle.length; VertexIndex += 1) {
              const Vertex = Triangle[VertexIndex];
              let Normal = FaceNormal;
              if (Geometry.SmoothNormals === 'sphere' || Geometry.SmoothNormals === true) {
                const SmoothLocal = Normalize(Vertex.map((Value, Axis) => Value / Item.Size[Axis]));
                Normal = window.PartGeometry.TransformVector(Matrix, SmoothLocal);
              } else if (IsCylinderSide) {
                const SmoothLocal = Normalize([Vertex[0] / Item.Size[0], 0, Vertex[2] / Item.Size[2]]);
                Normal = window.PartGeometry.TransformVector(Matrix, SmoothLocal);
              }
              const Uv = window.PartGeometry.GetFaceUv(LocalScaled[VertexIndex], Item.Size, Side);
              Vertices.push(...WorldVertices[VertexIndex], ...Normal, ...Color, ...Uv, SurfaceIndex);
            }
          }
        }
      }
      Parts.push({
        Item,
        Geometry,
        FirstVertex,
        VertexCount: Vertices.length / 12 - FirstVertex,
        Center: [...Item.Position],
        Radius: Math.hypot(...Item.Size.map((Value) => Value / 2))
      });
    }

    Gl.bindBuffer(Gl.ARRAY_BUFFER, PartBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.STATIC_DRAW);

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
            ...HingeColor,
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

    ContactShadows?.Update(Parts);
  }

  function BuildSelectionBuffer() {
    const Vertices = [];
    for (const Part of Parts) {
      if (!SelectedItems.includes(Part.Item) && Part.Item !== HoveredItem) {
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
        const Start = Corners[StartIndex];
        const End = Corners[EndIndex];
        for (const [Endpoint, Side] of EdgeVertices) {
          Vertices.push(...Start, ...End, Endpoint, Side);
        }
      }
    }

    SelectionVertexCount = Vertices.length / 8;
    Gl.bindBuffer(Gl.ARRAY_BUFFER, SelectionBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.DYNAMIC_DRAW);
  }

  function UpdateShadows() {
    StencilShadows?.Update(Parts);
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
      console.error('Unable to load Content/Textures/Sky.png for the skybox.');
    };
    Image.src = new URL('Content/Textures/Sky.png', document.baseURI).href;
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
    Gl.useProgram(SkyProgram);
    Gl.bindBuffer(Gl.ARRAY_BUFFER, SkyBuffer);
    BindAttribute(SkyProgram, 'aPosition', 3, 20, 0);
    BindAttribute(SkyProgram, 'aUv', 2, 20, 12);
    Gl.activeTexture(Gl.TEXTURE0);
    Gl.bindTexture(Gl.TEXTURE_2D, SkyTexture);
    Gl.uniform1i(Gl.getUniformLocation(SkyProgram, 'uSkyTexture'), 0);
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
      window.Select.OutlineThickness * Canvas.width / Bounds.width / 2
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

  function RenderMirrorPlane(PlanePoint, PlaneNormal, ExcludePart, ViewProjection, Aspect, CameraEye) {
    if (!MirrorFramebuffer || !window.Lighting?.CreateReflectionMatrix) {
      return;
    }
    const ReflectMatrix = window.Lighting.CreateReflectionMatrix(PlanePoint, PlaneNormal);
    const SkyReflectMatrix = window.Lighting.CreateReflectionMatrix([0, 0, 0], PlaneNormal);
    const SkyVp = window.Lighting.MultiplyMatrices(
      GetViewProjection(Aspect, true),
      SkyReflectMatrix
    );

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, MirrorFramebuffer);
    Gl.viewport(0, 0, Canvas.width, Canvas.height);
    Gl.disable(Gl.STENCIL_TEST);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.clearColor(0.53, 0.81, 0.92, 1);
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
      null,
      Canvas.width,
      Canvas.height
    );
    Gl.uniformMatrix4fv(PartUniforms.ReflectionMatrix, false, ReflectMatrix);
    Gl.uniform1f(PartUniforms.ClipEnabled, 1);
    Gl.uniform3fv(PartUniforms.ClipPoint, PlanePoint);
    Gl.uniform3fv(PartUniforms.ClipNormal, PlaneNormal);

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

    if (Transparent.length > 0) {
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

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
    Gl.viewport(0, 0, Canvas.width, Canvas.height);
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
      Canvas.width,
      Canvas.height
    );
    window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 1);
    Gl.enable(Gl.BLEND);
    Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.drawArrays(Gl.TRIANGLES, FirstVertex, VertexCount);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);
  }

  function DrawTransparentSlice(Part, FirstVertex, VertexCount, UseMirrorTex, ViewProjection, CameraEye) {
    BindPartProgram();
    Gl.uniformMatrix4fv(PartUniforms.ViewProjection, false, ViewProjection);
    Gl.enable(Gl.STENCIL_TEST);
    Gl.stencilMask(0x00);
    Gl.stencilOp(Gl.KEEP, Gl.KEEP, Gl.KEEP);
    Gl.enable(Gl.BLEND);
    Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
    Gl.depthMask(false);
    Gl.depthFunc(Gl.LEQUAL);

    window.Lighting.Apply(
      Gl,
      PartUniforms,
      SurfaceTextures,
      CameraEye,
      0,
      SkyTexture,
      UseMirrorTex ? MirrorTexture : null,
      Canvas.width,
      Canvas.height
    );
    window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, UseMirrorTex ? 1 : 0, 0);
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

  function RenderFrame() {
    AnimationFrame = undefined;
    if (!Gl || !Canvas.isConnected) {
      return;
    }
    ResizeCanvas();
    const Aspect = Canvas.width / Canvas.height;
    const ViewProjection = GetViewProjection(Aspect);
    const Frustum = window.Culling.ExtractFrustumPlanes(ViewProjection);

    const VisibleParts = Parts.filter((Part) =>
      !window.Culling.IsEnabled() ||
      window.Culling.IsSphereVisible(Frustum, Part.Center, Part.Radius)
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

    Gl.enable(Gl.DEPTH_TEST);
    Gl.depthFunc(Gl.LEQUAL);
    Gl.disable(Gl.STENCIL_TEST);
    Gl.disable(Gl.BLEND);
    Gl.stencilMask(0xFF);
    Gl.clearColor(0.53, 0.81, 0.92, 1);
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
      0,
      SkyTexture,
      null,
      Canvas.width,
      Canvas.height
    );
    const VisiblePartSet = new Set(VisibleParts);
    for (const Part of OpaqueParts) {
      window.Lighting.SetMaterial(Gl, PartUniforms, Part.Item, 0, 0);
      Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
    }
    DrawHinges(VisiblePartSet);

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
      null,
      Canvas.width,
      Canvas.height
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
    Gl.disable(Gl.STENCIL_TEST);
    Gl.stencilMask(0xFF);
    Gl.disable(Gl.BLEND);
    Gl.depthMask(true);

    for (const Part of OpaqueParts) {
      const Mirror = Number.isFinite(Part.Item.Mirror) ? Part.Item.Mirror : 0;
      if (Mirror <= 0) {
        continue;
      }
      if ((Part.Item.Shape || 'Block') === 'Block' && window.PartGeometry?.GetPartFacesWorld) {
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
      } else {
        const PlaneNormal = Normalize(CameraEye.map((Value, Axis) => Value - Part.Center[Axis]));
        DrawMirrorOverlay(
          Part,
          Part.FirstVertex,
          Part.VertexCount,
          Part.Center,
          PlaneNormal,
          ViewProjection,
          Aspect,
          CameraEye
        );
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
        if (Mirror > 0 && (Part.Item.Shape || 'Block') === 'Block' && window.PartGeometry?.GetPartFacesWorld) {
          if (Part.VertexCount > 36) {
            DrawTransparentSlice(Part, Part.FirstVertex + 36, Part.VertexCount - 36, false, ViewProjection, CameraEye);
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
              DrawTransparentSlice(Part, Part.FirstVertex + FaceIdx * 6, 6, true, ViewProjection, CameraEye);
            } else {
              DrawTransparentSlice(Part, Part.FirstVertex + FaceIdx * 6, 6, false, ViewProjection, CameraEye);
            }
          }
        } else if (Mirror > 0) {
          const PlaneNormal = Normalize(CameraEye.map((Value, Axis) => Value - Part.Center[Axis]));
          RenderMirrorPlane(Part.Center, PlaneNormal, Part, ViewProjection, Aspect, CameraEye);
          DrawTransparentSlice(Part, Part.FirstVertex, Part.VertexCount, true, ViewProjection, CameraEye);
        } else {
          DrawTransparentSlice(Part, Part.FirstVertex, Part.VertexCount, false, ViewProjection, CameraEye);
        }
      }
    }

    ContactShadows?.Draw(ViewProjection);
    DrawSelectionBoxes(ViewProjection);
    window.HandleGiz?.Draw(ViewProjection, CameraEye);
  }

  function RequestRender() {
    if (AnimationFrame === undefined) {
      AnimationFrame = window.requestAnimationFrame(RenderFrame);
    }
  }

  function Orbit(DeltaX, DeltaY) {
    Camera.Yaw -= DeltaX * 0.008;
    Camera.Elevation = Math.max(
      0.02,
      Math.min(Math.PI - 0.02, Camera.Elevation + DeltaY * 0.008)
    );
    RequestRender();
  }

  function MoveLocal(Forward, Strafe, DeltaSeconds) {
    if (DeltaSeconds <= 0) {
      return;
    }
    const Eye = GetCameraEye();
    const Direction = Normalize(Camera.Target.map(
      (Value, Axis) => Value - Eye[Axis]
    ));
    const Right = [Math.cos(Camera.Yaw), 0, -Math.sin(Camera.Yaw)];
    const Speed = 20 * DeltaSeconds;
    for (let Axis = 0; Axis < 3; Axis += 1) {
      Camera.Target[Axis] += (Direction[Axis] * Forward + Right[Axis] * Strafe) * Speed;
    }
    RequestRender();
  }

  function Zoom(DeltaY) {
    Camera.Distance = Math.max(
      2,
      Math.min(300, Camera.Distance * Math.exp(DeltaY * 0.001))
    );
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
    const Forward = Normalize(Camera.Target.map(
      (Value, Axis) => Value - Eye[Axis]
    ));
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
      if (Excluded.has(Part.Item)) {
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

  function Pick(ClientX, ClientY, IncludeLocked = false) {
    const Ray = GetPointerRay(ClientX, ClientY);
    if (!Ray) {
      return null;
    }

    let NearestItem = null;
    let NearestDistance = Infinity;

    for (const Part of Parts) {
      if (!IncludeLocked && Part.Item.Lock) {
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
      SelectionBuffer = Gl.createBuffer();
      SkyBuffer = Gl.createBuffer();
      SkyTexture = Gl.createTexture();
      MirrorFramebuffer = Gl.createFramebuffer();
      MirrorTexture = Gl.createTexture();
      MirrorDepthBuffer = Gl.createRenderbuffer();
      if (!PartBuffer || !HingeBuffer || !SelectionBuffer || !SkyBuffer || !SkyTexture ||
        !MirrorFramebuffer || !MirrorTexture || !MirrorDepthBuffer) {
        throw new Error('Unable to allocate WebGL rendering resources');
      }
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
        BuildPartBuffer();
        BuildSelectionBuffer();
        UpdateShadows();
        RequestRender();
      });
      LoadSkyTexture();
      BuildPartBuffer();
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

  document.addEventListener('DOMContentLoaded', Initialize, { once: true });
  window.Render = {
    Initialize,
    RequestRender,
    Orbit,
    MoveLocal,
    Zoom,
    Pick,
    PickSurface,
    SetHoveredItem,
    GetPointerRay,
    GetCameraEye,
    GetCameraRight: () => [Math.cos(Camera.Yaw), 0, -Math.sin(Camera.Yaw)],
    IntersectHorizontalPlane,
    ProjectToViewport
  };
})();