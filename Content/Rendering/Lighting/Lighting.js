(() => {
  const Direction = Normalize([-0.45, 0.82, 0.52]);
  const Ambient = 0.52;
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
    precision mediump float;
    uniform vec3 uLightDirection;
    uniform vec3 uCameraEye;
    uniform float uAmbient;
    uniform float uLightPass;
    uniform float uTransparency;
    uniform float uReflectance;
    uniform float uMirror;
    uniform float uMirrorPass;
    uniform float uUseMirrorTex;
    uniform float uClipEnabled;
    uniform vec3 uClipPoint;
    uniform vec3 uClipNormal;
    uniform vec2 uViewportSize;
    uniform sampler2D uStudsTex;
    uniform sampler2D uInletsTex;
    uniform sampler2D uGlueTex;
    uniform sampler2D uSkyTex;
    uniform sampler2D uMirrorTex;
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

    void main() {
      if (uClipEnabled > 0.5 && dot(vWorldPosition - uClipPoint, uClipNormal) < -0.005) {
        discard;
      }

      float Alpha = clamp(1.0 - uTransparency, 0.0, 1.0);
      if (uMirrorPass > 0.5) {
        vec2 ScreenUv = gl_FragCoord.xy / max(uViewportSize, vec2(1.0));
        vec3 MirrorColor = texture2D(uMirrorTex, clamp(ScreenUv, 0.0, 1.0)).rgb;
        gl_FragColor = vec4(MirrorColor, clamp(uMirror, 0.0, 1.0));
        return;
      }

      vec3 Normal = normalize(vNormal);
      float NdotL = max(dot(Normal, uLightDirection), 0.0);

      vec3 SurfaceAlbedo = vColor;
      if (vSurfaceType > 0.5 && vSurfaceType < 3.5) {
        float CamDist = length(uCameraEye - vWorldPosition);
        float DetailFade = 1.0 - smoothstep(24.0, 90.0, CamDist);
        if (DetailFade > 0.001) {
          vec4 Decal = vec4(0.0);
          float LumaScale = 1.0;
          if (vSurfaceType < 1.5) {
            Decal = texture2D(uStudsTex, vUv);
          } else if (vSurfaceType < 2.5) {
            Decal = texture2D(uInletsTex, vUv);
            LumaScale = 2.0;
          } else {
            Decal = texture2D(uGlueTex, vUv);
            LumaScale = 2.0;
          }
          float PatternShade = clamp(dot(Decal.rgb, vec3(0.299, 0.587, 0.114)) * LumaScale, 0.0, 1.0);
          vec3 BrightColor = clamp(vColor * 1.24 + vec3(0.16), 0.0, 1.0);
          vec3 TintedDecal = mix(vColor * 0.88, BrightColor, PatternShade);
          SurfaceAlbedo = mix(vColor, TintedDecal, Decal.a * DetailFade);
        }
      }

      float Hemi = Normal.y * 0.5 + 0.5;
      vec3 GroundAmbient = vec3(0.45, 0.47, 0.51);
      vec3 SkyAmbient = vec3(0.58, 0.62, 0.68);
      vec3 AmbientLight = mix(GroundAmbient, SkyAmbient, Hemi) * (uAmbient / 0.52);

      vec3 SunTint = vec3(1.0, 0.98, 0.94);
      vec3 DirectLight = SunTint * NdotL * (1.0 - AmbientLight);
      float ReflAmount = clamp(uReflectance, 0.0, 1.0);
      float MirrorAmount = uUseMirrorTex > 0.5 ? clamp(uMirror, 0.0, 1.0) : 0.0;
      vec3 ViewDir = normalize(uCameraEye - vWorldPosition);

      if (uLightPass > 1.5) {
        vec3 HalfVec = normalize(uLightDirection + ViewDir);
        float Specular = pow(max(dot(Normal, HalfVec), 0.0), 28.0) * 0.14 * step(0.001, NdotL);
        vec3 Color = SurfaceAlbedo * (AmbientLight + DirectLight) + vec3(Specular);
        if (ReflAmount > 0.0) {
          Color = mix(Color, SampleSky(reflect(-ViewDir, Normal)), ReflAmount);
        }
        if (MirrorAmount > 0.0) {
          vec2 ScreenUv = gl_FragCoord.xy / max(uViewportSize, vec2(1.0));
          Color = mix(Color, texture2D(uMirrorTex, clamp(ScreenUv, 0.0, 1.0)).rgb, MirrorAmount);
        }
        gl_FragColor = vec4(clamp(Color, 0.0, 1.0), Alpha);
      } else if (uLightPass > 0.5) {
        vec3 HalfVec = normalize(uLightDirection + ViewDir);
        float Specular = pow(max(dot(Normal, HalfVec), 0.0), 28.0) * 0.14 * step(0.001, NdotL);
        vec3 LitExtra = (SurfaceAlbedo * (DirectLight * 0.82) + vec3(Specular)) *
          (1.0 - ReflAmount) * (1.0 - MirrorAmount);
        gl_FragColor = vec4(clamp(LitExtra, 0.0, 1.0), 1.0);
      } else {
        vec3 BaseColor = SurfaceAlbedo * (AmbientLight + DirectLight * 0.18);
        if (ReflAmount > 0.0) {
          BaseColor = mix(BaseColor, SampleSky(reflect(-ViewDir, Normal)), ReflAmount);
        }
        if (MirrorAmount > 0.0) {
          vec2 ScreenUv = gl_FragCoord.xy / max(uViewportSize, vec2(1.0));
          BaseColor = mix(BaseColor, texture2D(uMirrorTex, clamp(ScreenUv, 0.0, 1.0)).rgb, MirrorAmount);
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
      Ambient: Gl.getUniformLocation(Program, 'uAmbient'),
      LightPass: Gl.getUniformLocation(Program, 'uLightPass'),
      Transparency: Gl.getUniformLocation(Program, 'uTransparency'),
      Reflectance: Gl.getUniformLocation(Program, 'uReflectance'),
      Mirror: Gl.getUniformLocation(Program, 'uMirror'),
      MirrorPass: Gl.getUniformLocation(Program, 'uMirrorPass'),
      UseMirrorTex: Gl.getUniformLocation(Program, 'uUseMirrorTex'),
      ClipEnabled: Gl.getUniformLocation(Program, 'uClipEnabled'),
      ClipPoint: Gl.getUniformLocation(Program, 'uClipPoint'),
      ClipNormal: Gl.getUniformLocation(Program, 'uClipNormal'),
      ViewportSize: Gl.getUniformLocation(Program, 'uViewportSize'),
      StudsTex: Gl.getUniformLocation(Program, 'uStudsTex'),
      InletsTex: Gl.getUniformLocation(Program, 'uInletsTex'),
      GlueTex: Gl.getUniformLocation(Program, 'uGlueTex'),
      SkyTex: Gl.getUniformLocation(Program, 'uSkyTex'),
      MirrorTex: Gl.getUniformLocation(Program, 'uMirrorTex')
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
    ViewportHeight = 1
  ) {
    Gl.uniform3fv(Uniforms.LightDirection, Direction);
    if (Uniforms.CameraEye !== null) {
      Gl.uniform3fv(Uniforms.CameraEye, CameraEye);
    }
    Gl.uniform1f(Uniforms.Ambient, Ambient);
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
    }
    if (SkyTexture) {
      Gl.activeTexture(Gl.TEXTURE4);
      Gl.bindTexture(Gl.TEXTURE_2D, SkyTexture);
      Gl.uniform1i(Uniforms.SkyTex, 4);
    }
    if (MirrorTexture) {
      Gl.activeTexture(Gl.TEXTURE5);
      Gl.bindTexture(Gl.TEXTURE_2D, MirrorTexture);
      Gl.uniform1i(Uniforms.MirrorTex, 5);
    }
  }

  function SetMaterial(Gl, Uniforms, Item, UseMirrorTex = 0, MirrorPass = 0) {
    Gl.uniform1f(Uniforms.Transparency, Number.isFinite(Item?.Transparency) ? Item.Transparency : 0);
    Gl.uniform1f(Uniforms.Reflectance, Number.isFinite(Item?.Reflectance) ? Item.Reflectance : 0);
    Gl.uniform1f(Uniforms.Mirror, Number.isFinite(Item?.Mirror) ? Item.Mirror : 0);
    Gl.uniform1f(Uniforms.UseMirrorTex, UseMirrorTex);
    Gl.uniform1f(Uniforms.MirrorPass, MirrorPass);
  }

  window.Lighting = {
    Direction,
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
