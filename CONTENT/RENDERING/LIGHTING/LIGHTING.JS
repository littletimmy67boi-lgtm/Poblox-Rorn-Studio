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

  const DimensionShaderChunk = `
    uniform float uDim;
    uniform vec3 uDimTarget;
    uniform vec3 uDimRight;
    uniform vec3 uDimUp;
    uniform vec3 uDimForward;
    uniform vec3 uDimAngles;
    uniform float uDimWOffset;
    uniform float uDimWDist;

    vec3 ProjectDimension(vec3 WorldPos) {
      if (abs(uDim - 3.0) < 0.01) {
        return WorldPos;
      }
      vec3 R = WorldPos - uDimTarget;

      if (uDim < 2.99) {
        float U = dot(R, uDimRight);
        float V = dot(R, uDimUp);
        float D = dot(R, uDimForward);

        if (uDim <= 2.01) {
          float T12 = clamp(uDim - 1.0, 0.0, 1.0);
          float VScale = mix(0.035, 1.0, T12);
          float DScale = mix(0.04, 0.12, T12);
          return uDimTarget + uDimRight * U + uDimUp * (V * VScale) + uDimForward * (D * DScale);
        }

        float ObliqueWeight = (uDim <= 2.51)
          ? (uDim - 2.0) * 2.0
          : (3.0 - uDim) * 2.0;
        float Angle = uDimAngles.x + 0.78539816;
        float ObliqueU = U + D * 0.44 * cos(Angle) * ObliqueWeight;
        float ObliqueV = V + D * 0.44 * sin(Angle) * ObliqueWeight;
        float DScale = mix(0.12, 1.0, clamp(uDim - 2.0, 0.0, 1.0));
        return uDimTarget + uDimRight * ObliqueU + uDimUp * ObliqueV + uDimForward * (D * DScale);
      }

      float H = clamp(uDim - 3.0, 0.0, 1.0);
      float WDist = max(uDimWDist, 24.0);
      float RawW = (uDimWOffset + (0.24 * R.x - 0.18 * R.z + 0.14 * R.y)) * H;
      float W = WDist * 0.58 * (RawW / (abs(RawW) + WDist * 0.85));

      vec3 P = R;
      float Cxw = cos(uDimAngles.x * H);
      float Sxw = sin(uDimAngles.x * H);
      float Nx = P.x * Cxw - W * Sxw;
      float Nw = P.x * Sxw + W * Cxw;
      P.x = Nx;
      W = Nw;

      float Cyw = cos(uDimAngles.y * H);
      float Syw = sin(uDimAngles.y * H);
      float Ny = P.y * Cyw - W * Syw;
      Nw = P.y * Syw + W * Cyw;
      P.y = Ny;
      W = Nw;

      float Czw = cos(uDimAngles.z * H);
      float Szw = sin(uDimAngles.z * H);
      float Nz = P.z * Czw - W * Szw;
      Nw = P.z * Szw + W * Czw;
      P.z = Nz;
      W = Nw;

      float Denom = max(WDist - W, WDist * 0.30);
      float Factor4D = WDist / Denom;
      return uDimTarget + P * Factor4D;
    }
  `;

  const VertexShader = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute vec2 aUv;
    attribute float aSurfaceType;
    uniform mat4 uViewProjection;
    uniform mat4 uReflectionMatrix;
    ${DimensionShaderChunk}
    varying vec3 vWorldPosition;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUv;
    varying float vSurfaceType;
    void main() {
      vec3 WorldPos = (uReflectionMatrix * vec4(aPosition, 1.0)).xyz;
      gl_Position = uViewProjection * vec4(ProjectDimension(WorldPos), 1.0);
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
        vec3 HalfVec = normalize(uLightDirection + ViewDir);
        float Specular = pow(max(dot(Normal, HalfVec), 0.0), 24.0) * 0.04 * SunScale * step(0.001, NdotL);
        vec3 Color = SurfaceAlbedo * (AmbientLight + DirectLight) + vec3(Specular);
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
        vec3 BaseColor = SurfaceAlbedo * (AmbientLight + DirectLight * 0.28);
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
      MirrorCubeTex: Gl.getUniformLocation(Program, 'uMirrorCubeTex'),
      ...GetDimensionUniforms(Gl, Program)
    };
  }

  function GetDimensionUniforms(Gl, Program) {
    return {
      Dim: Gl.getUniformLocation(Program, 'uDim'),
      DimTarget: Gl.getUniformLocation(Program, 'uDimTarget'),
      DimRight: Gl.getUniformLocation(Program, 'uDimRight'),
      DimUp: Gl.getUniformLocation(Program, 'uDimUp'),
      DimForward: Gl.getUniformLocation(Program, 'uDimForward'),
      DimAngles: Gl.getUniformLocation(Program, 'uDimAngles'),
      DimWOffset: Gl.getUniformLocation(Program, 'uDimWOffset'),
      DimWDist: Gl.getUniformLocation(Program, 'uDimWDist')
    };
  }

  function ApplyDimensionUniforms(Gl, DimUniforms, State) {
    if (!DimUniforms || DimUniforms.Dim === null || DimUniforms.Dim === undefined) {
      return;
    }
    const Dim = State && Number.isFinite(State.Dim) ? State.Dim : 3.0;
    Gl.uniform1f(DimUniforms.Dim, Dim);
    if (DimUniforms.DimTarget) {
      Gl.uniform3fv(DimUniforms.DimTarget, State?.Target || [0, 0, 0]);
    }
    if (DimUniforms.DimRight) {
      Gl.uniform3fv(DimUniforms.DimRight, State?.Right || [1, 0, 0]);
    }
    if (DimUniforms.DimUp) {
      Gl.uniform3fv(DimUniforms.DimUp, State?.Up || [0, 1, 0]);
    }
    if (DimUniforms.DimForward) {
      Gl.uniform3fv(DimUniforms.DimForward, State?.Forward || [0, 0, -1]);
    }
    if (DimUniforms.DimAngles) {
      Gl.uniform3fv(DimUniforms.DimAngles, State?.Angles || [0, 0, 0]);
    }
    if (DimUniforms.DimWOffset) {
      Gl.uniform1f(DimUniforms.DimWOffset, State?.WOffset || 0);
    }
    if (DimUniforms.DimWDist) {
      Gl.uniform1f(DimUniforms.DimWDist, State?.WDist || 40);
    }
  }

  function ProjectDimensionPoint(WorldPos, State) {
    const Dim = State && Number.isFinite(State.Dim) ? State.Dim : 3.0;
    if (Math.abs(Dim - 3.0) < 0.01) {
      return [WorldPos[0], WorldPos[1], WorldPos[2]];
    }
    const T = State.Target || [0, 0, 0];
    const Right = State.Right || [1, 0, 0];
    const Up = State.Up || [0, 1, 0];
    const Forward = State.Forward || [0, 0, -1];
    const Angles = State.Angles || [0, 0, 0];
    const Rx = WorldPos[0] - T[0];
    const Ry = WorldPos[1] - T[1];
    const Rz = WorldPos[2] - T[2];

    if (Dim < 2.99) {
      const U = Rx * Right[0] + Ry * Right[1] + Rz * Right[2];
      const V = Rx * Up[0] + Ry * Up[1] + Rz * Up[2];
      const D = Rx * Forward[0] + Ry * Forward[1] + Rz * Forward[2];
      if (Dim <= 2.01) {
        const T12 = Math.max(0, Math.min(1, Dim - 1.0));
        const VScale = 0.035 + (1.0 - 0.035) * T12;
        const DScale = 0.04 + (0.12 - 0.04) * T12;
        return [
          T[0] + Right[0] * U + Up[0] * (V * VScale) + Forward[0] * (D * DScale),
          T[1] + Right[1] * U + Up[1] * (V * VScale) + Forward[1] * (D * DScale),
          T[2] + Right[2] * U + Up[2] * (V * VScale) + Forward[2] * (D * DScale)
        ];
      }
      const ObliqueWeight = Dim <= 2.51 ? (Dim - 2.0) * 2.0 : (3.0 - Dim) * 2.0;
      const Angle = Angles[0] + 0.78539816;
      const OU = U + D * 0.44 * Math.cos(Angle) * ObliqueWeight;
      const OV = V + D * 0.44 * Math.sin(Angle) * ObliqueWeight;
      const DScale = 0.12 + (1.0 - 0.12) * Math.max(0, Math.min(1, Dim - 2.0));
      return [
        T[0] + Right[0] * OU + Up[0] * OV + Forward[0] * (D * DScale),
        T[1] + Right[1] * OU + Up[1] * OV + Forward[1] * (D * DScale),
        T[2] + Right[2] * OU + Up[2] * OV + Forward[2] * (D * DScale)
      ];
    }

    const H = Math.max(0, Math.min(1, Dim - 3.0));
    const WDist = Math.max(State.WDist || 40, 24.0);
    const RawW = ((State.WOffset || 0) + (0.24 * Rx - 0.18 * Rz + 0.14 * Ry)) * H;
    let W = WDist * 0.58 * (RawW / (Math.abs(RawW) + WDist * 0.85));
    let Px = Rx;
    let Py = Ry;
    let Pz = Rz;

    const Cxw = Math.cos(Angles[0] * H);
    const Sxw = Math.sin(Angles[0] * H);
    let Next = Px * Cxw - W * Sxw;
    W = Px * Sxw + W * Cxw;
    Px = Next;

    const Cyw = Math.cos(Angles[1] * H);
    const Syw = Math.sin(Angles[1] * H);
    Next = Py * Cyw - W * Syw;
    W = Py * Syw + W * Cyw;
    Py = Next;

    const Czw = Math.cos(Angles[2] * H);
    const Szw = Math.sin(Angles[2] * H);
    Next = Pz * Czw - W * Szw;
    W = Pz * Szw + W * Czw;
    Pz = Next;

    const Denom = Math.max(WDist - W, WDist * 0.30);
    const Factor4D = WDist / Denom;
    return [T[0] + Px * Factor4D, T[1] + Py * Factor4D, T[2] + Pz * Factor4D];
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
    VertexShader,
    FragmentShader,
    DimensionShaderChunk,
    IdentityMatrix4,
    CreateReflectionMatrix,
    MultiplyMatrices,
    GetLightViewProjection,
    GetUniforms,
    GetDimensionUniforms,
    ApplyDimensionUniforms,
    ProjectDimensionPoint,
    Apply,
    SetMaterial
  };
})();
