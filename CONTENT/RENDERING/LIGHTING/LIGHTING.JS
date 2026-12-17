(() => {
  const DefaultSettings = {
    Brightness: 1,
    Ambient: [148, 148, 148],
    Shadows: true,
    Outlines: false,
    TimeOfDay: '14:00:00',
    GeographicLatitude: 41.7
  };
  const Settings = {
    ...DefaultSettings,
    Ambient: [...DefaultSettings.Ambient]
  };
  const Direction = [0, 1, 0];
  let SunVisibility = 1;

  function Clamp(Value, Min, Max) {
    return Math.max(Min, Math.min(Max, Value));
  }

  function ParseTimeOfDay(Value) {
    if (typeof Value !== 'string') {
      return null;
    }
    const Match = Value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!Match) {
      return null;
    }
    const Hours = Number(Match[1]);
    const Minutes = Number(Match[2]);
    const Seconds = Match[3] !== undefined ? Number(Match[3]) : 0;
    if (Minutes > 59 || Seconds > 59 || Hours > 24 || (Hours === 24 && (Minutes > 0 || Seconds > 0))) {
      return null;
    }
    const Pad = (Num) => String(Num).padStart(2, '0');
    return {
      Normalized: `${Pad(Hours)}:${Pad(Minutes)}:${Pad(Seconds)}`,
      HoursFloat: Hours + Minutes / 60 + Seconds / 3600
    };
  }

  function ComputeSunDirection(TimeOfDay = Settings.TimeOfDay, GeographicLatitude = Settings.GeographicLatitude) {
    const Parsed = ParseTimeOfDay(TimeOfDay);
    const HoursFloat = Parsed ? Parsed.HoursFloat : 14;
    const LatDeg = Number.isFinite(GeographicLatitude) ? Clamp(GeographicLatitude, -90, 90) : 41.7;
    const LatRad = LatDeg * Math.PI / 180;
    const DecRad = 15 * Math.PI / 180;
    const HourRad = (HoursFloat - 12) * 15 * Math.PI / 180;

    const SinAlt = Math.sin(LatRad) * Math.sin(DecRad) +
      Math.cos(LatRad) * Math.cos(DecRad) * Math.cos(HourRad);
    const X = -Math.cos(DecRad) * Math.sin(HourRad);
    const Z = Math.sin(LatRad) * Math.cos(DecRad) * Math.cos(HourRad) -
      Math.cos(LatRad) * Math.sin(DecRad);
    const Visibility = Clamp((SinAlt + 0.08) / 0.22, 0, 1);
    const Vector = Normalize([X, Math.max(0.06, SinAlt), Z]);
    return { Direction: Vector, SunVisibility: Visibility };
  }

  function SyncSolarState() {
    const Solar = ComputeSunDirection(Settings.TimeOfDay, Settings.GeographicLatitude);
    Direction[0] = Solar.Direction[0];
    Direction[1] = Solar.Direction[1];
    Direction[2] = Solar.Direction[2];
    SunVisibility = Solar.SunVisibility;
  }

  function SetSettings(Next = {}) {
    if (!Next || typeof Next !== 'object') {
      return;
    }
    if (Number.isFinite(Next.Brightness) && Next.Brightness >= 0) {
      Settings.Brightness = Next.Brightness;
    }
    if (Array.isArray(Next.Ambient) && Next.Ambient.length === 3 &&
      Next.Ambient.every((Val) => Number.isFinite(Val))) {
      Settings.Ambient = Next.Ambient.map((Val) => Clamp(Val, 0, 255));
    }
    if (typeof Next.Shadows === 'boolean') {
      Settings.Shadows = Next.Shadows;
    }
    if (typeof Next.Outlines === 'boolean') {
      Settings.Outlines = Next.Outlines;
    }
    if (typeof Next.TimeOfDay === 'string') {
      const Parsed = ParseTimeOfDay(Next.TimeOfDay);
      if (Parsed) {
        Settings.TimeOfDay = Parsed.Normalized;
      }
    }
    if (Number.isFinite(Next.GeographicLatitude)) {
      Settings.GeographicLatitude = Clamp(Next.GeographicLatitude, -90, 90);
    }
    SyncSolarState();
  }

  function GetSettings() {
    return {
      Brightness: Settings.Brightness,
      Ambient: [...Settings.Ambient],
      Shadows: Settings.Shadows,
      Outlines: Settings.Outlines,
      TimeOfDay: Settings.TimeOfDay,
      GeographicLatitude: Settings.GeographicLatitude,
      SunVisibility
    };
  }

  SyncSolarState();

  const VertexShader = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute vec2 aUv;
    attribute float aSurfaceType;
    uniform mat4 uViewProjection;
    uniform mat4 uReflectionMatrix;
    varying vec3 vWorldPosition;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUv;
    varying float vSurfaceType;
    void main() {
      vec4 WorldPos = uReflectionMatrix * vec4(aPosition, 1.0);
      gl_Position = uViewProjection * WorldPos;
      vWorldPosition = WorldPos.xyz;
      vNormal = normalize((uReflectionMatrix * vec4(aNormal, 0.0)).xyz);
      vColor = aColor;
      vUv = aUv;
      vSurfaceType = aSurfaceType;
    }
  `;

  // Unified, pass-consistent lighting so large dragged parts never jump between
  // pass-0 base brightness and pass-1/pass-2 brightness across frames or passes.
  const FragmentShader = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec3 uLightDirection;
    uniform vec3 uCameraEye;
    uniform vec3 uAmbientColor;
    uniform float uBrightness;
    uniform float uSunVisibility;
    uniform float uLightPass;
    uniform float uTransparency;
    uniform float uReflectance;
    uniform float uMirror;
    uniform float uMirrorPass;
    uniform float uUseMirrorTex;
    uniform float uUseMirrorCube;
    uniform float uClipEnabled;
    uniform vec3 uClipPoint;
    uniform vec3 uClipNormal;
    uniform vec2 uViewportSize;
    uniform sampler2D uStudsTex;
    uniform sampler2D uInletsTex;
    uniform sampler2D uGlueTex;
    uniform sampler2D uSmileTex;
    uniform sampler2D uSkyTex;
    uniform sampler2D uMirrorTex;
    uniform samplerCube uMirrorCubeTex;
    varying vec3 vWorldPosition;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUv;
    varying float vSurfaceType;

    vec3 SampleSky(vec3 Dir) {
      vec3 AbsDir = abs(Dir);
      vec2 SkyUv;
      if (AbsDir.z >= AbsDir.x && AbsDir.z >= AbsDir.y) {
        float InvZ = 1.0 / max(AbsDir.z, 0.0001);
        float SignZ = Dir.z >= 0.0 ? 1.0 : -1.0;
        SkyUv = vec2(SignZ * Dir.x * InvZ, -Dir.y * InvZ) * 0.5 + 0.5;
      } else if (AbsDir.x >= AbsDir.y && AbsDir.x >= AbsDir.z) {
        float InvX = 1.0 / max(AbsDir.x, 0.0001);
        float SignX = Dir.x >= 0.0 ? -1.0 : 1.0;
        SkyUv = vec2(SignX * Dir.z * InvX, -Dir.y * InvX) * 0.5 + 0.5;
      } else {
        float InvY = 1.0 / max(AbsDir.y, 0.0001);
        float SignY = Dir.y >= 0.0 ? 1.0 : -1.0;
        SkyUv = vec2(Dir.x * InvY, SignY * Dir.z * InvY) * 0.5 + 0.5;
      }
      return texture2D(uSkyTex, clamp(SkyUv, 0.0, 1.0)).rgb;
    }

    vec3 SampleMirror(vec3 ViewDir, vec3 Normal) {
      if (uUseMirrorCube > 0.5) {
        return textureCube(uMirrorCubeTex, reflect(-ViewDir, Normal)).rgb;
      }
      vec2 ScreenUv = gl_FragCoord.xy / max(uViewportSize, vec2(1.0));
      return texture2D(uMirrorTex, clamp(ScreenUv, 0.0, 1.0)).rgb;
    }

    void main() {
      if (uClipEnabled > 0.5 && dot(vWorldPosition - uClipPoint, uClipNormal) < -0.005) {
        discard;
      }

      float Alpha = clamp(1.0 - uTransparency, 0.0, 1.0);
      vec3 Normal = normalize(vNormal);
      vec3 ViewDir = normalize(uCameraEye - vWorldPosition);
      if (uMirrorPass > 0.5) {
        gl_FragColor = vec4(SampleMirror(ViewDir, Normal), clamp(uMirror, 0.0, 1.0));
        return;
      }

      float RawNdotL = dot(Normal, uLightDirection);
      float NdotL = max(RawNdotL, 0.0);

      vec3 SurfaceAlbedo = vColor;
      if (vSurfaceType > 0.5 && vSurfaceType < 3.5) {
        float CamDist = length(uCameraEye - vWorldPosition);
        float DetailFade = 1.0 - smoothstep(60.0, 180.0, CamDist);
        if (DetailFade > 0.001) {
          vec4 Decal = vec4(0.0);
          float BaseLuma = dot(vColor, vec3(0.299, 0.587, 0.114));
          vec3 TintedDecal = vColor;
          if (vSurfaceType < 1.5) {
            Decal = texture2D(uStudsTex, vUv);
            TintedDecal = mix(vColor + vec3(0.18), vColor * 0.64 + vec3(0.02), smoothstep(0.12, 0.34, BaseLuma));
          } else if (vSurfaceType < 2.5) {
            Decal = texture2D(uInletsTex, vUv);
            TintedDecal = mix(vColor + vec3(0.16), vColor * 0.48, smoothstep(0.10, 0.30, BaseLuma));
          } else {
            Decal = texture2D(uGlueTex, vUv);
            TintedDecal = mix(vColor + vec3(0.20), vColor * 0.44, smoothstep(0.10, 0.30, BaseLuma));
          }
          SurfaceAlbedo = mix(vColor, TintedDecal, Decal.a * DetailFade);
        }
      } else if (vSurfaceType > 5.5) {
        vec4 FaceDecal = texture2D(uSmileTex, clamp(vUv, 0.0, 1.0));
        SurfaceAlbedo = mix(vColor, FaceDecal.rgb, FaceDecal.a);
      }

      float Hemi = Normal.y * 0.5 + 0.5;
      vec3 HemiFill = mix(vec3(0.90, 0.92, 0.96), vec3(1.04, 1.05, 1.08), Hemi);
      vec3 AmbientLight = uAmbientColor * HemiFill;

      vec3 SunTint = vec3(1.0, 0.985, 0.96);
      float SunScale = max(uBrightness, 0.0) * uSunVisibility;
      vec3 DirectLight = SunTint * NdotL * 0.44 * SunScale;
      float ReflAmount = clamp(uReflectance, 0.0, 1.0);
      float MirrorAmount = (uUseMirrorTex > 0.5 || uUseMirrorCube > 0.5) ? clamp(uMirror, 0.0, 1.0) : 0.0;

      vec3 HalfVec = normalize(uLightDirection + ViewDir);
      float Specular = pow(max(dot(Normal, HalfVec), 0.0), 24.0) * 0.04 * SunScale * smoothstep(0.0, 0.03, NdotL);

      // Keep single-pass (uLightPass > 1.5) and pass-0 equivalent so even if a pass is
      // skipped or reordered on large dragged parts, brightness never drops to dark.
      if (uLightPass > 1.5) {
        vec3 Color = SurfaceAlbedo * (AmbientLight + DirectLight) + vec3(Specular);
        if (ReflAmount > 0.0) {
          Color = mix(Color, SampleSky(reflect(-ViewDir, Normal)), ReflAmount);
        }
        if (MirrorAmount > 0.0) {
          Color = mix(Color, SampleMirror(ViewDir, Normal), MirrorAmount);
        }
        gl_FragColor = vec4(clamp(Color, 0.0, 1.0), Alpha);
      } else if (uLightPass > 0.5) {
        float PassScale = mix(1.0, 0.25, clamp(max(ReflAmount, MirrorAmount), 0.0, 1.0));
        vec3 LitExtra = SurfaceAlbedo * (DirectLight * 0.72 * PassScale) + vec3(Specular) * PassScale;
        gl_FragColor = vec4(clamp(LitExtra, 0.0, 1.0), 1.0);
      } else {
        vec3 BaseColor = SurfaceAlbedo * (AmbientLight + DirectLight) + vec3(Specular);
        if (ReflAmount > 0.0) {
          BaseColor = mix(BaseColor, SampleSky(reflect(-ViewDir, Normal)), ReflAmount);
        }
        if (MirrorAmount > 0.0) {
          BaseColor = mix(BaseColor, SampleMirror(ViewDir, Normal), MirrorAmount);
        }
        gl_FragColor = vec4(clamp(BaseColor, 0.0, 1.0), Alpha);
      }
    }
  `;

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

  function CreateOrthographic(Left, Right, Bottom, Top, Near, Far) {
    return new Float32Array([
      2 / (Right - Left), 0, 0, 0,
      0, 2 / (Top - Bottom), 0, 0,
      0, 0, -2 / (Far - Near), 0,
      -(Right + Left) / (Right - Left),
      -(Top + Bottom) / (Top - Bottom),
      -(Far + Near) / (Far - Near),
      1
    ]);
  }

  function TransformPosition(Matrix, Position) {
    return [
      Matrix[0] * Position[0] + Matrix[4] * Position[1] +
        Matrix[8] * Position[2] + Matrix[12],
      Matrix[1] * Position[0] + Matrix[5] * Position[1] +
        Matrix[9] * Position[2] + Matrix[13],
      Matrix[2] * Position[0] + Matrix[6] * Position[1] +
        Matrix[10] * Position[2] + Matrix[14]
    ];
  }

  function QuantizeValue(Value, Step) {
    if (!Number.isFinite(Step) || Step <= 0) {
      return Value;
    }
    return Math.round(Value / Step) * Step;
  }

  let CachedFrustumState = null;

  function GetLightViewProjection(Parts, Options = {}) {
    if (!Array.isArray(Parts) || Parts.length === 0) {
      return new Float32Array([
        1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1
      ]);
    }

    const SnapStep = Number.isFinite(Options?.SnapStep) && Options.SnapStep > 0
      ? Options.SnapStep
      : 16;

    // During active dragging of large parts, avoid shrinking/shifting the frustum every
    // frame by growing bounds monotonically until drag ends or a large shift occurs.
    const IsDragging = Boolean(Options?.IsDragging);
    const Minimum = [Infinity, Infinity, Infinity];
    const Maximum = [-Infinity, -Infinity, -Infinity];
    for (const Part of Parts) {
      const Matrix = window.PartGeometry?.GetRotationMatrix?.(Part.Item.Rotation);
      for (const Vertex of Part.Geometry.Vertices) {
        const Scaled = Vertex.map((Value, Axis) => Value * Part.Item.Size[Axis]);
        const Rotated = Matrix ? window.PartGeometry.TransformVector(Matrix, Scaled) : Scaled;
        for (let Axis = 0; Axis < 3; Axis += 1) {
          const Position = Rotated[Axis] + Part.Item.Position[Axis];
          Minimum[Axis] = Math.min(Minimum[Axis], Position);
          Maximum[Axis] = Math.max(Maximum[Axis], Position);
        }
      }
    }

    let RawCenterX = (Minimum[0] + Maximum[0]) / 2;
    let RawCenterY = (Minimum[1] + Maximum[1]) / 2;
    let RawCenterZ = (Minimum[2] + Maximum[2]) / 2;

    if (IsDragging && CachedFrustumState) {
      RawCenterX = CachedFrustumState.Center[0];
      RawCenterY = CachedFrustumState.Center[1];
      RawCenterZ = CachedFrustumState.Center[2];
    }

    const Center = [
      QuantizeValue(RawCenterX, SnapStep),
      QuantizeValue(RawCenterY, SnapStep),
      QuantizeValue(RawCenterZ, SnapStep)
    ];

    let Radius = 1;
    for (const Part of Parts) {
      const Matrix = window.PartGeometry?.GetRotationMatrix?.(Part.Item.Rotation);
      for (const Vertex of Part.Geometry.Vertices) {
        const Scaled = Vertex.map((Value, Axis) => Value * Part.Item.Size[Axis]);
        const Rotated = Matrix ? window.PartGeometry.TransformVector(Matrix, Scaled) : Scaled;
        const Position = Rotated.map((Value, Axis) => Value + Part.Item.Position[Axis]);
        Radius = Math.max(
          Radius,
          Math.hypot(...Position.map((Value, Axis) => Value - Center[Axis]))
        );
      }
    }
    Radius = Math.max(1, QuantizeValue(Radius, SnapStep));
    if (IsDragging && CachedFrustumState) {
      Radius = Math.max(Radius, CachedFrustumState.Radius);
    }

    const Eye = Center.map((Value, Axis) => Value + Direction[Axis] * (Radius + 10));
    const Up = Math.abs(Direction[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
    const View = CreateView(Eye, Center, Up);
    const LightMinimum = [Infinity, Infinity, Infinity];
    const LightMaximum = [-Infinity, -Infinity, -Infinity];
    for (const Part of Parts) {
      const Matrix = window.PartGeometry?.GetRotationMatrix?.(Part.Item.Rotation);
      for (const Vertex of Part.Geometry.Vertices) {
        const Scaled = Vertex.map((Value, Axis) => Value * Part.Item.Size[Axis]);
        const Rotated = Matrix ? window.PartGeometry.TransformVector(Matrix, Scaled) : Scaled;
        const Position = Rotated.map((Value, Axis) => Value + Part.Item.Position[Axis]);
        const ViewPosition = TransformPosition(View, Position);
        for (let Axis = 0; Axis < 3; Axis += 1) {
          LightMinimum[Axis] = Math.min(LightMinimum[Axis], ViewPosition[Axis]);
          LightMaximum[Axis] = Math.max(LightMaximum[Axis], ViewPosition[Axis]);
        }
      }
    }

    let SnappedMinX = Math.floor(LightMinimum[0] / SnapStep) * SnapStep;
    let SnappedMaxX = Math.ceil(LightMaximum[0] / SnapStep) * SnapStep;
    let SnappedMinY = Math.floor(LightMinimum[1] / SnapStep) * SnapStep;
    let SnappedMaxY = Math.ceil(LightMaximum[1] / SnapStep) * SnapStep;
    let SnappedMinZ = Math.floor(LightMinimum[2] / SnapStep) * SnapStep;
    let SnappedMaxZ = Math.ceil(LightMaximum[2] / SnapStep) * SnapStep;

    if (IsDragging && CachedFrustumState) {
      SnappedMinX = Math.min(SnappedMinX, CachedFrustumState.Bounds[0]);
      SnappedMaxX = Math.max(SnappedMaxX, CachedFrustumState.Bounds[1]);
      SnappedMinY = Math.min(SnappedMinY, CachedFrustumState.Bounds[2]);
      SnappedMaxY = Math.max(SnappedMaxY, CachedFrustumState.Bounds[3]);
      SnappedMinZ = Math.min(SnappedMinZ, CachedFrustumState.Bounds[4]);
      SnappedMaxZ = Math.max(SnappedMaxZ, CachedFrustumState.Bounds[5]);
    }

    CachedFrustumState = {
      Center,
      Radius,
      Bounds: [SnappedMinX, SnappedMaxX, SnappedMinY, SnappedMaxY, SnappedMinZ, SnappedMaxZ]
    };
    if (!IsDragging) {
      CachedFrustumState = null;
    }

    const Margin = Math.max(
      0.5,
      (SnappedMaxX - SnappedMinX + SnappedMaxY - SnappedMinY) * 0.02
    );
    const Near = Math.max(0.1, -SnappedMaxZ - Margin);
    const Far = Math.max(Near + 1, -SnappedMinZ + Margin);
    return MultiplyMatrices(
      CreateOrthographic(
        SnappedMinX - Margin,
        SnappedMaxX + Margin,
        SnappedMinY - Margin,
        SnappedMaxY + Margin,
        Near,
        Far
      ),
      View
    );
  }

  function ResetFrustumCache() {
    CachedFrustumState = null;
  }

  const IdentityMatrix4 = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);

  function CreateReflectionMatrix(PlanePoint, PlaneNormal) {
    const [Nx, Ny, Nz] = PlaneNormal;
    const D = Dot(PlanePoint, PlaneNormal);
    return new Float32Array([
      1 - 2 * Nx * Nx, -2 * Nx * Ny, -2 * Nx * Nz, 0,
      -2 * Ny * Nx, 1 - 2 * Ny * Ny, -2 * Ny * Nz, 0,
      -2 * Nz * Nx, -2 * Nz * Ny, 1 - 2 * Nz * Nz, 0,
      2 * D * Nx, 2 * D * Ny, 2 * D * Nz, 1
    ]);
  }

  function BuildOccluderList(Parts) {
    const Occluders = [];
    const Windows = [];
    if (!Array.isArray(Parts)) {
      return { Occluders, Windows };
    }

    for (const Part of Parts) {
      const Item = Part?.Item;
      if (!Item || !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
        continue;
      }
      if (window.PlayerCharacterController?.IsControlledPart?.(Item)) {
        continue;
      }
      const Transparency = Number.isFinite(Item.Transparency) ? Item.Transparency : 0;
      if (Transparency >= 1) {
        continue;
      }
      const Mat = window.PartGeometry?.GetRotationMatrix?.(Item.Rotation) || null;
      const HasRot = Boolean(
        Mat && (
          Math.abs(Mat[0] - 1) > 1e-4 || Math.abs(Mat[4] - 1) > 1e-4 || Math.abs(Mat[8] - 1) > 1e-4 ||
          Math.abs(Mat[1]) > 1e-4 || Math.abs(Mat[2]) > 1e-4 || Math.abs(Mat[3]) > 1e-4 ||
          Math.abs(Mat[5]) > 1e-4 || Math.abs(Mat[6]) > 1e-4 || Math.abs(Mat[7]) > 1e-4
        )
      );
      const Hx = Item.Size[0] * 0.5;
      const Hy = Item.Size[1] * 0.5;
      const Hz = Item.Size[2] * 0.5;
      const Half = HasRot && window.PartGeometry?.GetWorldHalfExtents
        ? window.PartGeometry.GetWorldHalfExtents(Item)
        : [Hx, Hy, Hz];
      const Px = Item.Position[0];
      const Py = Item.Position[1];
      const Pz = Item.Position[2];
      const Entry = {
        Item,
        Shape: Item.Shape || 'Block',
        Px, Py, Pz,
        Hx, Hy, Hz,
        MinX: Px - Half[0], MaxX: Px + Half[0],
        MinY: Py - Half[1], MaxY: Py + Half[1],
        MinZ: Pz - Half[2], MaxZ: Pz + Half[2],
        Mat: HasRot ? Mat : null,
        Color: window.BrickColor?.GetRGB?.(Item.BrickColor) || [0.7, 0.7, 0.7],
        IsBaseplate: Item.Name === 'Baseplate'
      };
      if (Transparency < 0.6) {
        Occluders.push(Entry);
      } else {
        Windows.push(Entry);
      }
    }
    return { Occluders, Windows };
  }

  function IntersectRayOccluder(Ox, Oy, Oz, Dx, Dy, Dz, MaxDist, Occ, Pad = 0) {
    let TMin = 0.0001;
    let TMax = MaxDist;

    let Lox = Ox - Occ.Px;
    let Loy = Oy - Occ.Py;
    let Loz = Oz - Occ.Pz;
    let Ldx = Dx;
    let Ldy = Dy;
    let Ldz = Dz;
    if (Occ.Mat) {
      const M = Occ.Mat;
      const Rx = M[0] * Lox + M[3] * Loy + M[6] * Loz;
      const Ry = M[1] * Lox + M[4] * Loy + M[7] * Loz;
      const Rz = M[2] * Lox + M[5] * Loy + M[8] * Loz;
      Lox = Rx; Loy = Ry; Loz = Rz;
      const Rdx = M[0] * Dx + M[3] * Dy + M[6] * Dz;
      const Rdy = M[1] * Dx + M[4] * Dy + M[7] * Dz;
      const Rdz = M[2] * Dx + M[5] * Dy + M[8] * Dz;
      Ldx = Rdx; Ldy = Rdy; Ldz = Rdz;
    }

    if (Occ.Shape === 'Ball') {
      const HxP = Math.max(Occ.Hx + Pad, 1e-4);
      const HyP = Math.max(Occ.Hy + Pad, 1e-4);
      const HzP = Math.max(Occ.Hz + Pad, 1e-4);
      const Sx = Lox / HxP;
      const Sy = Loy / HyP;
      const Sz = Loz / HzP;
      const Vdx = Ldx / HxP;
      const Vdy = Ldy / HyP;
      const Vdz = Ldz / HzP;
      const A = Vdx * Vdx + Vdy * Vdy + Vdz * Vdz;
      const B = 2 * (Sx * Vdx + Sy * Vdy + Sz * Vdz);
      const C = Sx * Sx + Sy * Sy + Sz * Sz - 1;
      const Disc = B * B - 4 * A * C;
      if (Disc < 0 || A < 1e-8) {
        return -1;
      }
      const T = (-B - Math.sqrt(Disc)) / (2 * A);
      return T >= 0.0001 && T <= MaxDist ? T : -1;
    }

    const LocalChecks = [
      [Lox, Ldx, -Occ.Hx - Pad, Occ.Hx + Pad],
      [Loy, Ldy, -Occ.Hy - Pad, Occ.Hy + Pad],
      [Loz, Ldz, -Occ.Hz - Pad, Occ.Hz + Pad]
    ];
    for (let A = 0; A < 3; A += 1) {
      const Origin = LocalChecks[A][0];
      const Dir = LocalChecks[A][1];
      if (Math.abs(Dir) < 1e-8) {
        if (Origin < LocalChecks[A][2] || Origin > LocalChecks[A][3]) {
          return -1;
        }
      } else {
        const InvD = 1 / Dir;
        let T0 = (LocalChecks[A][2] - Origin) * InvD;
        let T1 = (LocalChecks[A][3] - Origin) * InvD;
        if (T0 > T1) {
          const Tmp = T0;
          T0 = T1;
          T1 = Tmp;
        }
        if (T0 > TMin) TMin = T0;
        if (T1 < TMax) TMax = T1;
        if (TMin > TMax) {
          return -1;
        }
      }
    }
    return TMin <= TMax ? TMin : -1;
  }

  function RaycastOccluders(Occluders, Ox, Oy, Oz, Dx, Dy, Dz, MaxDist, AnyHit = false, Pad = 0) {
    let BestDist = MaxDist;
    let BestOcc = null;
    for (let I = 0; I < Occluders.length; I += 1) {
      const HitT = IntersectRayOccluder(Ox, Oy, Oz, Dx, Dy, Dz, BestDist, Occluders[I], Pad);
      if (HitT >= 0.0001 && HitT < BestDist) {
        if (AnyHit) {
          return { Dist: HitT, Occ: Occluders[I] };
        }
        BestDist = HitT;
        BestOcc = Occluders[I];
      }
    }
    return BestOcc ? { Dist: BestDist, Occ: BestOcc } : null;
  }

  function ClearBounceLights() {
    return [];
  }

  function UpdateBounceLights() {
    return [];
  }

  function GetUniforms(Gl, Program) {
    return {
      ViewProjection: Gl.getUniformLocation(Program, 'uViewProjection'),
      ReflectionMatrix: Gl.getUniformLocation(Program, 'uReflectionMatrix'),
      LightDirection: Gl.getUniformLocation(Program, 'uLightDirection'),
      CameraEye: Gl.getUniformLocation(Program, 'uCameraEye'),
      AmbientColor: Gl.getUniformLocation(Program, 'uAmbientColor'),
      Brightness: Gl.getUniformLocation(Program, 'uBrightness'),
      SunVisibility: Gl.getUniformLocation(Program, 'uSunVisibility'),
      LightPass: Gl.getUniformLocation(Program, 'uLightPass'),
      Transparency: Gl.getUniformLocation(Program, 'uTransparency'),
      Reflectance: Gl.getUniformLocation(Program, 'uReflectance'),
      Mirror: Gl.getUniformLocation(Program, 'uMirror'),
      MirrorPass: Gl.getUniformLocation(Program, 'uMirrorPass'),
      UseMirrorTex: Gl.getUniformLocation(Program, 'uUseMirrorTex'),
      UseMirrorCube: Gl.getUniformLocation(Program, 'uUseMirrorCube'),
      ClipEnabled: Gl.getUniformLocation(Program, 'uClipEnabled'),
      ClipPoint: Gl.getUniformLocation(Program, 'uClipPoint'),
      ClipNormal: Gl.getUniformLocation(Program, 'uClipNormal'),
      ViewportSize: Gl.getUniformLocation(Program, 'uViewportSize'),
      StudsTex: Gl.getUniformLocation(Program, 'uStudsTex'),
      InletsTex: Gl.getUniformLocation(Program, 'uInletsTex'),
      GlueTex: Gl.getUniformLocation(Program, 'uGlueTex'),
      SmileTex: Gl.getUniformLocation(Program, 'uSmileTex'),
      SkyTex: Gl.getUniformLocation(Program, 'uSkyTex'),
      MirrorTex: Gl.getUniformLocation(Program, 'uMirrorTex'),
      MirrorCubeTex: Gl.getUniformLocation(Program, 'uMirrorCubeTex')
    };
  }

  function Apply(
    Gl,
    Uniforms,
    SurfaceTextures,
    CameraEye = [0, 10, 10],
    LightPass = 0,
    SkyTexture = null,
    MirrorTexture = null,
    ViewportWidth = 1,
    ViewportHeight = 1,
    MirrorCubeTexture = null
  ) {
    Gl.uniform3fv(Uniforms.LightDirection, Direction);
    if (Uniforms.CameraEye !== null) {
      Gl.uniform3fv(Uniforms.CameraEye, CameraEye);
    }
    Gl.uniform3f(
      Uniforms.AmbientColor,
      Settings.Ambient[0] / 255,
      Settings.Ambient[1] / 255,
      Settings.Ambient[2] / 255
    );
    Gl.uniform1f(Uniforms.Brightness, Settings.Brightness);
    Gl.uniform1f(Uniforms.SunVisibility, SunVisibility);
    Gl.uniform1f(Uniforms.LightPass, LightPass);
    Gl.uniformMatrix4fv(Uniforms.ReflectionMatrix, false, IdentityMatrix4);
    Gl.uniform1f(Uniforms.ClipEnabled, 0);
    Gl.uniform3f(Uniforms.ClipPoint, 0, 0, 0);
    Gl.uniform3f(Uniforms.ClipNormal, 0, 1, 0);
    Gl.uniform1f(Uniforms.Transparency, 0);
    Gl.uniform1f(Uniforms.Reflectance, 0);
    Gl.uniform1f(Uniforms.Mirror, 0);
    Gl.uniform1f(Uniforms.MirrorPass, 0);
    Gl.uniform1f(Uniforms.UseMirrorTex, 0);
    Gl.uniform1f(Uniforms.UseMirrorCube, 0);
    Gl.uniform2f(Uniforms.ViewportSize, ViewportWidth, ViewportHeight);
    if (SurfaceTextures) {
      Gl.activeTexture(Gl.TEXTURE1);
      Gl.bindTexture(Gl.TEXTURE_2D, SurfaceTextures.Studs);
      Gl.uniform1i(Uniforms.StudsTex, 1);
      Gl.activeTexture(Gl.TEXTURE2);
      Gl.bindTexture(Gl.TEXTURE_2D, SurfaceTextures.Inlets);
      Gl.uniform1i(Uniforms.InletsTex, 2);
      Gl.activeTexture(Gl.TEXTURE3);
      Gl.bindTexture(Gl.TEXTURE_2D, SurfaceTextures.SuperGlue);
      Gl.uniform1i(Uniforms.GlueTex, 3);
      if (SurfaceTextures.Smile && Uniforms.SmileTex !== null) {
        Gl.activeTexture(Gl.TEXTURE7);
        Gl.bindTexture(Gl.TEXTURE_2D, SurfaceTextures.Smile);
        Gl.uniform1i(Uniforms.SmileTex, 7);
      }
    }
    if (SkyTexture) {
      Gl.activeTexture(Gl.TEXTURE4);
      Gl.bindTexture(Gl.TEXTURE_2D, SkyTexture);
      Gl.uniform1i(Uniforms.SkyTex, 4);
    }
    Gl.uniform1i(Uniforms.MirrorTex, 5);
    if (MirrorTexture) {
      Gl.activeTexture(Gl.TEXTURE5);
      Gl.bindTexture(Gl.TEXTURE_2D, MirrorTexture);
    }
    Gl.uniform1i(Uniforms.MirrorCubeTex, 6);
    if (MirrorCubeTexture) {
      Gl.activeTexture(Gl.TEXTURE6);
      Gl.bindTexture(Gl.TEXTURE_CUBE_MAP, MirrorCubeTexture);
    }
  }

  function SetMaterial(Gl, Uniforms, Item, UseMirrorTex = 0, MirrorPass = 0, UseMirrorCube = 0) {
    Gl.uniform1f(Uniforms.Transparency, Number.isFinite(Item?.Transparency) ? Item.Transparency : 0);
    Gl.uniform1f(Uniforms.Reflectance, Number.isFinite(Item?.Reflectance) ? Item.Reflectance : 0);
    Gl.uniform1f(Uniforms.Mirror, Number.isFinite(Item?.Mirror) ? Item.Mirror : 0);
    Gl.uniform1f(Uniforms.UseMirrorTex, UseMirrorTex);
    Gl.uniform1f(Uniforms.MirrorPass, MirrorPass);
    Gl.uniform1f(Uniforms.UseMirrorCube, UseMirrorCube);
  }

  window.Lighting = {
    DefaultSettings,
    Direction,
    ParseTimeOfDay,
    ComputeSunDirection,
    SetSettings,
    GetSettings,
    BuildOccluderList,
    IntersectRayOccluder,
    RaycastOccluders,
    UpdateBounceLights,
    ClearBounceLights,
    GetBounceLights: () => [],
    VertexShader,
    FragmentShader,
    IdentityMatrix4,
    CreateReflectionMatrix,
    MultiplyMatrices,
    GetLightViewProjection,
    ResetFrustumCache,
    GetUniforms,
    Apply,
    SetMaterial
  };
})();
