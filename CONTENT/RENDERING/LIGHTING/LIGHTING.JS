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
      gl_Position = uViewProjection * (uReflectionMatrix * vec4(aPosition, 1.0));
      vWorldPosition = aPosition;
      vNormal = aNormal;
      vColor = aColor;
      vUv = aUv;
      vSurfaceType = aSurfaceType;
    }
  `;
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
    uniform float uBounceCount;
    uniform vec4 uBouncePos[6];
    uniform vec3 uBounceColor[6];
    uniform vec3 uBounceBoxMin[6];
    uniform vec3 uBounceBoxMax[6];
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

    vec3 ComputeBounceLight(vec3 WorldPos, vec3 Normal) {
      vec3 Total = vec3(0.0);
      for (int I = 0; I < 6; I++) {
        if (float(I) >= uBounceCount) {
          break;
        }
        vec3 BoxMin = uBounceBoxMin[I];
        vec3 BoxMax = uBounceBoxMax[I];
        vec3 MinDist = smoothstep(-0.45, -0.02, WorldPos - BoxMin);
        vec3 MaxDist = smoothstep(-0.45, -0.02, BoxMax - WorldPos);
        float BoxMask = MinDist.x * MinDist.y * MinDist.z * MaxDist.x * MaxDist.y * MaxDist.z;
        if (BoxMask > 0.001) {
          vec3 ToLight = uBouncePos[I].xyz - WorldPos;
          float Dist = length(ToLight);
          float Range = max(uBouncePos[I].w, 1.0);
          if (Dist < Range) {
            vec3 Dir = Dist > 0.001 ? ToLight / Dist : vec3(0.0, 1.0, 0.0);
            float Falloff = 1.0 - smoothstep(Range * 0.15, Range, Dist);
            float NormDist = Dist / max(Range * 0.48, 1.0);
            float Atten = Falloff * Falloff / (1.0 + NormDist * NormDist);
            float Wrap = clamp(dot(Normal, Dir) * 0.40 + 0.60, 0.22, 1.0);
            Total += uBounceColor[I] * (Atten * Wrap * BoxMask);
          }
        }
      }
      return Total;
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

      float NdotL = max(dot(Normal, uLightDirection), 0.0);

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

      if (uLightPass > 1.5) {
        vec3 BounceLight = ComputeBounceLight(vWorldPosition, Normal);
        vec3 HalfVec = normalize(uLightDirection + ViewDir);
        float Specular = pow(max(dot(Normal, HalfVec), 0.0), 24.0) * 0.04 * SunScale * step(0.001, NdotL);
        vec3 Color = SurfaceAlbedo * (AmbientLight + DirectLight + BounceLight) + vec3(Specular);
        if (ReflAmount > 0.0) {
          Color = mix(Color, SampleSky(reflect(-ViewDir, Normal)), ReflAmount);
        }
        if (MirrorAmount > 0.0) {
          Color = mix(Color, SampleMirror(ViewDir, Normal), MirrorAmount);
        }
        gl_FragColor = vec4(clamp(Color, 0.0, 1.0), Alpha);
      } else if (uLightPass > 0.5) {
        vec3 HalfVec = normalize(uLightDirection + ViewDir);
        float Specular = pow(max(dot(Normal, HalfVec), 0.0), 24.0) * 0.04 * SunScale * step(0.001, NdotL);
        vec3 LitExtra = (SurfaceAlbedo * (DirectLight * 0.72) + vec3(Specular)) *
          (1.0 - ReflAmount) * (1.0 - MirrorAmount);
        gl_FragColor = vec4(clamp(LitExtra, 0.0, 1.0), 1.0);
      } else {
        vec3 BounceLight = ComputeBounceLight(vWorldPosition, Normal);
        vec3 BaseColor = SurfaceAlbedo * (AmbientLight + DirectLight * 0.28 + BounceLight);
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

  function GetLightViewProjection(Parts) {
    if (Parts.length === 0) {
      return new Float32Array([
        1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1
      ]);
    }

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

    const Center = Minimum.map((Value, Axis) => (Value + Maximum[Axis]) / 2);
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

    const Margin = Math.max(
      0.5,
      (LightMaximum[0] - LightMinimum[0] + LightMaximum[1] - LightMinimum[1]) * 0.02
    );
    const Near = Math.max(0.1, -LightMaximum[2] - Margin);
    const Far = Math.max(Near + 1, -LightMinimum[2] + Margin);
    return MultiplyMatrices(
      CreateOrthographic(
        LightMinimum[0] - Margin,
        LightMaximum[0] + Margin,
        LightMinimum[1] - Margin,
        LightMaximum[1] + Margin,
        Near,
        Far
      ),
      View
    );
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

  const MaxBounceLights = 6;
  const BouncePosData = new Float32Array(MaxBounceLights * 4);
  const BounceColorData = new Float32Array(MaxBounceLights * 3);
  const BounceBoxMinData = new Float32Array(MaxBounceLights * 3);
  const BounceBoxMaxData = new Float32Array(MaxBounceLights * 3);
  let BounceLightCount = 0;
  let ActiveBounceLights = [];

  const SkyProbeDirs = (() => {
    const Dirs = [];
    const Dy = 0.28;
    const Horiz = Math.sqrt(1 - Dy * Dy);
    for (let I = 0; I < 8; I += 1) {
      const Angle = (I / 8) * Math.PI * 2;
      Dirs.push([Math.cos(Angle) * Horiz, Dy, Math.sin(Angle) * Horiz]);
    }
    return Dirs;
  })();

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
    let TMin = 0.01;
    let TMax = MaxDist;

    if (!Occ.Mat && Occ.Shape === 'Block') {
      const Checks = [
        [Ox, Dx, Occ.MinX - Pad, Occ.MaxX + Pad],
        [Oy, Dy, Occ.MinY - Pad, Occ.MaxY + Pad],
        [Oz, Dz, Occ.MinZ - Pad, Occ.MaxZ + Pad]
      ];
      for (let A = 0; A < 3; A += 1) {
        const Origin = Checks[A][0];
        const Dir = Checks[A][1];
        const Lo = Checks[A][2];
        const Hi = Checks[A][3];
        if (Math.abs(Dir) < 1e-8) {
          if (Origin < Lo || Origin > Hi) {
            return -1;
          }
        } else {
          const InvD = 1 / Dir;
          let T0 = (Lo - Origin) * InvD;
          let T1 = (Hi - Origin) * InvD;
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

    // Broadphase AABB check first for rotated / non-block shapes.
    let BMin = 0.01;
    let BMax = MaxDist;
    const Broad = [
      [Ox, Dx, Occ.MinX - Pad, Occ.MaxX + Pad],
      [Oy, Dy, Occ.MinY - Pad, Occ.MaxY + Pad],
      [Oz, Dz, Occ.MinZ - Pad, Occ.MaxZ + Pad]
    ];
    for (let A = 0; A < 3; A += 1) {
      const Dir = Broad[A][1];
      if (Math.abs(Dir) < 1e-8) {
        if (Broad[A][0] < Broad[A][2] || Broad[A][0] > Broad[A][3]) {
          return -1;
        }
      } else {
        const InvD = 1 / Dir;
        let T0 = (Broad[A][2] - Broad[A][0]) * InvD;
        let T1 = (Broad[A][3] - Broad[A][0]) * InvD;
        if (T0 > T1) {
          const Tmp = T0;
          T0 = T1;
          T1 = Tmp;
        }
        if (T0 > BMin) BMin = T0;
        if (T1 < BMax) BMax = T1;
        if (BMin > BMax) {
          return -1;
        }
      }
    }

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
      return T >= 0.01 && T <= MaxDist ? T : -1;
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
      if (HitT >= 0.01 && HitT < BestDist) {
        if (AnyHit) {
          return { Dist: HitT, Occ: Occluders[I] };
        }
        BestDist = HitT;
        BestOcc = Occluders[I];
      }
    }
    return BestOcc ? { Dist: BestDist, Occ: BestOcc } : null;
  }

  function HasRoofAt(Occluders, X, Y, Z) {
    return Boolean(RaycastOccluders(Occluders, X, Y, Z, 0, 1, 0, 28, true));
  }

  function MeasureWallBound(Occluders, Windows, Cx, Cy, Cz, Dx, Dy, Dz, MaxDist) {
    const IsHoriz = Math.abs(Dy) < 0.5;
    const Offsets = Math.abs(Dx) > 0.5
      ? [[0, 0, 0], [0, 1.4, 0], [0, -1.2, 0], [0, 0, 1.5], [0, 0, -1.5], [0, 0, 4.2], [0, 0, -4.2], [0, 2.8, 0], [0, -2.8, 0]]
      : Math.abs(Dz) > 0.5
        ? [[0, 0, 0], [0, 1.4, 0], [0, -1.2, 0], [1.5, 0, 0], [-1.5, 0, 0], [4.2, 0, 0], [-4.2, 0, 0], [0, 2.8, 0], [0, -2.8, 0]]
        : [[0, 0, 0], [1.5, 0, 0], [-1.5, 0, 0], [0, 0, 1.5], [0, 0, -1.5]];
    const Hits = [];
    let ExteriorLimit = MaxDist;

    for (let I = 0; I < Offsets.length; I += 1) {
      const Off = Offsets[I];
      const Ox = Cx + Off[0];
      const Oy = Cy + Off[1];
      const Oz = Cz + Off[2];
      const Hit = RaycastOccluders(Occluders, Ox, Oy, Oz, Dx, Dy, Dz, MaxDist, false);
      if (Hit) {
        if (I < 5) {
          Hits.push(Hit.Dist);
        }
        if (IsHoriz && Hit.Dist < ExteriorLimit) {
          const BeyondX = Ox + Dx * (Hit.Dist + 1.6);
          const BeyondZ = Oz + Dz * (Hit.Dist + 1.6);
          if (!HasRoofAt(Occluders, BeyondX, Cy, BeyondZ)) {
            ExteriorLimit = Hit.Dist;
          }
        }
      }
    }

    if (IsHoriz && Windows && Windows.length > 0) {
      const WinHit = RaycastOccluders(Windows, Cx, Cy, Cz, Dx, Dy, Dz, ExteriorLimit, false);
      if (WinHit && WinHit.Dist < ExteriorLimit) {
        const BeyondX = Cx + Dx * (WinHit.Dist + 1.6);
        const BeyondZ = Cz + Dz * (WinHit.Dist + 1.6);
        if (!HasRoofAt(Occluders, BeyondX, Cy, BeyondZ)) {
          ExteriorLimit = WinHit.Dist;
        }
      }
    }

    let Bound = ExteriorLimit;
    if (Hits.length >= 2) {
      Hits.sort((A, B) => A - B);
      Bound = Math.min(Bound, Hits[Math.floor(Hits.length * 0.35)]);
    } else if (Hits.length === 1) {
      Bound = Math.min(Bound, Hits[0]);
    }

    if (IsHoriz && Bound >= MaxDist - 0.5) {
      const RoofHit = RaycastOccluders(Occluders, Cx, Cy, Cz, 0, 1, 0, 28, false);
      if (RoofHit) {
        const Occ = RoofHit.Occ;
        const EdgeDist = Dx > 0.5
          ? Occ.MaxX - Cx
          : Dx < -0.5
            ? Cx - Occ.MinX
            : Dz > 0.5
              ? Occ.MaxZ - Cz
              : Cz - Occ.MinZ;
        if (EdgeDist > 0.2 && EdgeDist < Bound) {
          const BeyondX = Cx + Dx * (EdgeDist + 1.2);
          const BeyondZ = Cz + Dz * (EdgeDist + 1.2);
          if (!HasRoofAt(Occluders, BeyondX, Cy, BeyondZ)) {
            Bound = EdgeDist;
          }
        }
      }
    }

    return Bound;
  }

  function ClearBounceLights() {
    BounceLightCount = 0;
    ActiveBounceLights = [];
    BouncePosData.fill(0);
    BounceColorData.fill(0);
    BounceBoxMinData.fill(0);
    BounceBoxMaxData.fill(0);
  }

  function UpdateBounceLights(Parts) {
    ClearBounceLights();
    if (Settings.Shadows === false || SunVisibility <= 0.01 || !Array.isArray(Parts) || Parts.length === 0) {
      return [];
    }

    const { Occluders, Windows } = BuildOccluderList(Parts);
    if (Occluders.length === 0) {
      return [];
    }

    const Lx = Direction[0];
    const Ly = Direction[1];
    const Lz = Direction[2];
    const SunScale = Math.max(Settings.Brightness, 0) * SunVisibility;
    const Probes = [];

    // Pass A: Direct light & sky openings through Transparency >= 0.6 window panes into covered rooms.
    for (const Win of Windows) {
      const AxisIdx = Win.Hx <= Win.Hy && Win.Hx <= Win.Hz
        ? 0
        : Win.Hy <= Win.Hz
          ? 1
          : 2;
      let Nx = AxisIdx === 0 ? 1 : 0;
      let Ny = AxisIdx === 1 ? 1 : 0;
      let Nz = AxisIdx === 2 ? 1 : 0;
      if (Win.Mat) {
        const M = Win.Mat;
        Nx = M[AxisIdx];
        Ny = M[3 + AxisIdx];
        Nz = M[6 + AxisIdx];
      }
      const HalfThick = AxisIdx === 0 ? Win.Hx : AxisIdx === 1 ? Win.Hy : Win.Hz;
      const StepOut = HalfThick + 1.4;

      for (const Sign of [1, -1]) {
        const Ix = Win.Px + Nx * StepOut * Sign;
        const Iy = Win.Py + Ny * StepOut * Sign;
        const Iz = Win.Pz + Nz * StepOut * Sign;
        const RoofHit = RaycastOccluders(Occluders, Ix, Iy, Iz, 0, 1, 0, 32, false);
        const FloorHit = RaycastOccluders(Occluders, Ix, Iy, Iz, 0, -1, 0, 32, false);
        if (!RoofHit || !FloorHit) {
          continue;
        }
        const RoomHeight = RoofHit.Dist + FloorHit.Dist;
        if (RoomHeight < 1.8 || RoomHeight > 40) {
          continue;
        }

        const FloorY = Iy - FloorHit.Dist;
        const MidY = FloorY + Math.min(RoomHeight * 0.48, 4.5);
        const BeamHit = RaycastOccluders(Occluders, Win.Px, Win.Py, Win.Pz, -Lx, -Ly, -Lz, 42, false, 0.02);
        const OutsideSun = !RaycastOccluders(Occluders, Win.Px, Win.Py, Win.Pz, Lx, Ly, Lz, 350, true, 0.02);
        const OutsideSky = !RaycastOccluders(
          Occluders,
          Win.Px - Nx * StepOut * Sign,
          Win.Py - Ny * StepOut * Sign,
          Win.Pz - Nz * StepOut * Sign,
          0,
          1,
          0,
          80,
          true,
          0.02
        );

        let SunEnergy = 0;
        let PatchX = Ix;
        let PatchY = MidY;
        let PatchZ = Iz;
        let Tint = [1.0, 0.985, 0.95];

        if (OutsideSun) {
          SunEnergy = 1.0;
          if (BeamHit) {
            PatchX = Win.Px - Lx * BeamHit.Dist;
            PatchY = Math.max(FloorY + 0.8, Win.Py - Ly * BeamHit.Dist);
            PatchZ = Win.Pz - Lz * BeamHit.Dist;
            const C = BeamHit.Occ.Color;
            Tint = [
              0.76 + C[0] * 0.24,
              0.75 + C[1] * 0.24,
              0.73 + C[2] * 0.23
            ];
          }
        } else if (OutsideSky) {
          SunEnergy = 0.42;
          Tint = [0.80, 0.89, 1.0];
        }

        if (SunEnergy > 0) {
          Probes.push({
            X: (Ix + PatchX) * 0.5,
            Y: (MidY + PatchY) * 0.5,
            Z: (Iz + PatchZ) * 0.5,
            RoomX: Ix,
            RoomY: MidY,
            RoomZ: Iz,
            Energy: SunEnergy,
            Tint
          });
        }
      }
    }

    // Pass B: Covered roofs (finds open window holes, doors, or missing walls).
    const CandidateRoofs = Occluders
      .filter((Occ) => !Occ.IsBaseplate && (Occ.MaxX - Occ.MinX) >= 1.8 && (Occ.MaxZ - Occ.MinZ) >= 1.8)
      .sort((A, B) => (B.MaxX - B.MinX) * (B.MaxZ - B.MinZ) - (A.MaxX - A.MinX) * (A.MaxZ - A.MinZ))
      .slice(0, 20);

    let Budget = 64;
    for (const Roof of CandidateRoofs) {
      if (Budget <= 0) {
        break;
      }
      const SpanX = Roof.MaxX - Roof.MinX;
      const SpanZ = Roof.MaxZ - Roof.MinZ;
      const StepsX = SpanX > 10 ? 3 : 2;
      const StepsZ = SpanZ > 10 ? 3 : 2;
      const MarginX = Math.min(SpanX * 0.3, Math.max(1.4, SpanX * 0.15));
      const MarginZ = Math.min(SpanZ * 0.3, Math.max(1.4, SpanZ * 0.15));

      for (let Ix = 0; Ix < StepsX; Ix += 1) {
        for (let Iz = 0; Iz < StepsZ; Iz += 1) {
          if (Budget <= 0) {
            break;
          }
          Budget -= 1;
          const Px = Roof.MinX + MarginX + (SpanX - MarginX * 2) * (StepsX > 1 ? Ix / (StepsX - 1) : 0.5);
          const Pz = Roof.MinZ + MarginZ + (SpanZ - MarginZ * 2) * (StepsZ > 1 ? Iz / (StepsZ - 1) : 0.5);
          const FloorHit = RaycastOccluders(Occluders, Px, Roof.MinY - 0.15, Pz, 0, -1, 0, 36, false);
          if (!FloorHit) {
            continue;
          }
          const FloorY = Roof.MinY - 0.15 - FloorHit.Dist;
          const RoomHeight = Roof.MinY - FloorY;
          if (RoomHeight < 1.8 || RoomHeight > 36) {
            continue;
          }
          const MidY = FloorY + Math.min(RoomHeight * 0.48, 4.5);

          let WallHits = 0;
          if (RaycastOccluders(Occluders, Px, MidY, Pz, 1, 0, 0, 44, true)) WallHits += 1;
          if (RaycastOccluders(Occluders, Px, MidY, Pz, -1, 0, 0, 44, true)) WallHits += 1;
          if (RaycastOccluders(Occluders, Px, MidY, Pz, 0, 0, 1, 44, true)) WallHits += 1;
          if (RaycastOccluders(Occluders, Px, MidY, Pz, 0, 0, -1, 44, true)) WallHits += 1;
          if (WallHits < 1) {
            continue;
          }

          let SunHits = 0;
          const SunSampleOffsets = [[0, 0], [2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]];
          let SunAccumX = 0;
          let SunAccumZ = 0;
          for (const Off of SunSampleOffsets) {
            const Ox = Off[0];
            const Oz = Off[1];
            const Sx = Px + Ox;
            const Sz = Pz + Oz;
            if (Ox !== 0 || Oz !== 0) {
              const OffLen = Math.hypot(Ox, Oz);
              if (RaycastOccluders(Occluders, Px, MidY, Pz, Ox / OffLen, 0, Oz / OffLen, OffLen + 0.1, true)) {
                continue;
              }
              if (!RaycastOccluders(Occluders, Sx, FloorY + 0.35, Sz, 0, 1, 0, RoomHeight + 0.5, true)) {
                continue;
              }
            }
            if (!RaycastOccluders(Occluders, Sx, FloorY + 0.35, Sz, Lx, Ly, Lz, 350, true, 0.08)) {
              SunHits += 1;
              SunAccumX += Sx;
              SunAccumZ += Sz;
            }
          }

          let SkyEscapes = 0;
          if (WallHits >= 2) {
            for (const SkyDir of SkyProbeDirs) {
              if (!RaycastOccluders(Occluders, Px, MidY, Pz, SkyDir[0], SkyDir[1], SkyDir[2], 46, true, 0.08)) {
                SkyEscapes += 1;
              }
            }
          }

          if (SunHits === 0 && SkyEscapes === 0) {
            continue;
          }

          const EnclosureScale = WallHits >= 2 ? 1.0 : 0.48;
          const DirectFrac = SunHits / SunSampleOffsets.length;
          const SkyFrac = Math.min(1, SkyEscapes / 3);
          const Energy = (DirectFrac * 0.95 + SkyFrac * 0.36) * EnclosureScale;
          if (Energy < 0.08) {
            continue;
          }

          const C = FloorHit.Occ.Color;
          const WarmMix = Math.min(1, DirectFrac * 1.4);
          const Tint = [
            (0.78 + C[0] * 0.22) * (0.86 + 0.14 * WarmMix),
            (0.84 + C[1] * 0.16) * (0.90 + 0.09 * WarmMix),
            0.96 - 0.04 * WarmMix + C[2] * 0.08
          ];

          const AnchorX = SunHits > 0 ? SunAccumX / SunHits : Px;
          const AnchorZ = SunHits > 0 ? SunAccumZ / SunHits : Pz;
          Probes.push({
            X: (Px + AnchorX) * 0.5,
            Y: MidY,
            Z: (Pz + AnchorZ) * 0.5,
            RoomX: Px,
            RoomY: MidY,
            RoomZ: Pz,
            Energy,
            Tint
          });
        }
      }
    }

    if (Probes.length === 0) {
      return [];
    }

    // Merge nearby probes inside the same unoccluded room.
    const Clusters = [];
    for (const Probe of Probes) {
      let Target = null;
      for (const Cluster of Clusters) {
        const Dx = Probe.RoomX - Cluster.RoomX;
        const Dy = Probe.RoomY - Cluster.RoomY;
        const Dz = Probe.RoomZ - Cluster.RoomZ;
        const Dist = Math.hypot(Dx, Dy, Dz);
        if (Dist < 18 && !RaycastOccluders(Occluders, Cluster.RoomX, Cluster.RoomY, Cluster.RoomZ, Dx / (Dist || 1), Dy / (Dist || 1), Dz / (Dist || 1), Dist, true)) {
          Target = Cluster;
          break;
        }
      }
      if (!Target) {
        Clusters.push({
          ...Probe,
          WeightSum: Probe.Energy,
          MaxEnergy: Probe.Energy,
          Count: 1
        });
      } else {
        const W = Probe.Energy;
        const TotalW = Target.WeightSum + W;
        Target.X = (Target.X * Target.WeightSum + Probe.X * W) / TotalW;
        Target.Y = (Target.Y * Target.WeightSum + Probe.Y * W) / TotalW;
        Target.Z = (Target.Z * Target.WeightSum + Probe.Z * W) / TotalW;
        Target.RoomX = (Target.RoomX * Target.WeightSum + Probe.RoomX * W) / TotalW;
        Target.RoomY = (Target.RoomY * Target.WeightSum + Probe.RoomY * W) / TotalW;
        Target.RoomZ = (Target.RoomZ * Target.WeightSum + Probe.RoomZ * W) / TotalW;
        Target.Tint = [
          (Target.Tint[0] * Target.WeightSum + Probe.Tint[0] * W) / TotalW,
          (Target.Tint[1] * Target.WeightSum + Probe.Tint[1] * W) / TotalW,
          (Target.Tint[2] * Target.WeightSum + Probe.Tint[2] * W) / TotalW
        ];
        Target.WeightSum = TotalW;
        Target.MaxEnergy = Math.max(Target.MaxEnergy, W);
        Target.Count += 1;
      }
    }

    Clusters.sort((A, B) => B.WeightSum - A.WeightSum);
    const Chosen = Clusters.slice(0, MaxBounceLights);

    for (let I = 0; I < Chosen.length; I += 1) {
      const C = Chosen[I];
      const MaxBound = 36;
      const PosX = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, 1, 0, 0, MaxBound);
      const NegX = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, -1, 0, 0, MaxBound);
      const PosY = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, 0, 1, 0, 26);
      const NegY = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, 0, -1, 0, 26);
      const PosZ = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, 0, 0, 1, MaxBound);
      const NegZ = MeasureWallBound(Occluders, Windows, C.RoomX, C.RoomY, C.RoomZ, 0, 0, -1, MaxBound);

      const BoxMinX = C.RoomX - NegX;
      const BoxMaxX = C.RoomX + PosX;
      const BoxMinY = C.RoomY - NegY;
      const BoxMaxY = C.RoomY + PosY;
      const BoxMinZ = C.RoomZ - NegZ;
      const BoxMaxZ = C.RoomZ + PosZ;

      const RoomCenterX = (BoxMinX + BoxMaxX) * 0.5;
      const RoomCenterY = (BoxMinY + BoxMaxY) * 0.5;
      const RoomCenterZ = (BoxMinZ + BoxMaxZ) * 0.5;
      const LightX = C.X * 0.45 + RoomCenterX * 0.55;
      const LightY = Math.min(BoxMaxY - 0.5, Math.max(BoxMinY + 0.5, C.Y * 0.5 + RoomCenterY * 0.5));
      const LightZ = C.Z * 0.45 + RoomCenterZ * 0.55;

      const Span = Math.hypot(BoxMaxX - BoxMinX, BoxMaxY - BoxMinY, BoxMaxZ - BoxMinZ);
      const Range = Math.min(54, Math.max(18, Span * 0.95));
      const Strength = Math.min(0.56, (0.24 + 0.28 * Math.min(1, C.MaxEnergy + C.WeightSum * 0.15)) * SunScale);

      BouncePosData[I * 4] = LightX;
      BouncePosData[I * 4 + 1] = LightY;
      BouncePosData[I * 4 + 2] = LightZ;
      BouncePosData[I * 4 + 3] = Range;

      BounceColorData[I * 3] = C.Tint[0] * Strength;
      BounceColorData[I * 3 + 1] = C.Tint[1] * Strength;
      BounceColorData[I * 3 + 2] = C.Tint[2] * Strength;

      BounceBoxMinData[I * 3] = BoxMinX;
      BounceBoxMinData[I * 3 + 1] = BoxMinY;
      BounceBoxMinData[I * 3 + 2] = BoxMinZ;

      BounceBoxMaxData[I * 3] = BoxMaxX;
      BounceBoxMaxData[I * 3 + 1] = BoxMaxY;
      BounceBoxMaxData[I * 3 + 2] = BoxMaxZ;

      ActiveBounceLights.push({
        Position: [LightX, LightY, LightZ],
        Range,
        Strength,
        BoxMin: [BoxMinX, BoxMinY, BoxMinZ],
        BoxMax: [BoxMaxX, BoxMaxY, BoxMaxZ]
      });
    }

    BounceLightCount = Chosen.length;
    return ActiveBounceLights;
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
      BounceCount: Gl.getUniformLocation(Program, 'uBounceCount'),
      BouncePos: Gl.getUniformLocation(Program, 'uBouncePos[0]'),
      BounceColor: Gl.getUniformLocation(Program, 'uBounceColor[0]'),
      BounceBoxMin: Gl.getUniformLocation(Program, 'uBounceBoxMin[0]'),
      BounceBoxMax: Gl.getUniformLocation(Program, 'uBounceBoxMax[0]'),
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
    if (Uniforms.BounceCount !== null) {
      Gl.uniform1f(Uniforms.BounceCount, BounceLightCount);
    }
    if (Uniforms.BouncePos !== null) {
      Gl.uniform4fv(Uniforms.BouncePos, BouncePosData);
    }
    if (Uniforms.BounceColor !== null) {
      Gl.uniform3fv(Uniforms.BounceColor, BounceColorData);
    }
    if (Uniforms.BounceBoxMin !== null) {
      Gl.uniform3fv(Uniforms.BounceBoxMin, BounceBoxMinData);
    }
    if (Uniforms.BounceBoxMax !== null) {
      Gl.uniform3fv(Uniforms.BounceBoxMax, BounceBoxMaxData);
    }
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
    UpdateBounceLights,
    ClearBounceLights,
    GetBounceLights: () => ActiveBounceLights.map((Entry) => ({
      Position: [...Entry.Position],
      Range: Entry.Range,
      Strength: Entry.Strength,
      BoxMin: [...Entry.BoxMin],
      BoxMax: [...Entry.BoxMax]
    })),
    VertexShader,
    FragmentShader,
    IdentityMatrix4,
    CreateReflectionMatrix,
    MultiplyMatrices,
    GetLightViewProjection,
    GetUniforms,
    Apply,
    SetMaterial
  };
})();
