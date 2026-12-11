(() => {
  const MaxShadowHeight = 3.5;
  const BaseOpacity = 0.16;
  const FloatsPerVertex = 15;

  const VertexShaderSource = `
    attribute vec3 aPosition;
    attribute vec4 aCasterRect;
    attribute vec4 aParams;
    attribute vec4 aReceiverEllipse;
    uniform mat4 uViewProjection;
    varying vec2 vWorldXZ;
    varying vec4 vCasterRect;
    varying vec4 vParams;
    varying vec4 vReceiverEllipse;
    void main() {
      gl_Position = uViewProjection * vec4(aPosition, 1.0);
      vWorldXZ = aPosition.xz;
      vCasterRect = aCasterRect;
      vParams = aParams;
      vReceiverEllipse = aReceiverEllipse;
    }
  `;

  const FragmentShaderSource = `
    precision mediump float;
    varying vec2 vWorldXZ;
    varying vec4 vCasterRect;
    varying vec4 vParams;
    varying vec4 vReceiverEllipse;
    void main() {
      vec2 Offset = vWorldXZ - vCasterRect.xy;
      vec2 HalfSize = max(vCasterRect.zw, vec2(0.001));
      float Softness = max(vParams.x, 0.01);
      float Opacity = vParams.y;
      float IsRound = vParams.z;
      float ReceiverIsRound = vParams.w;

      float Distance;
      if (IsRound > 0.5) {
        vec2 Scaled = Offset / HalfSize;
        Distance = (length(Scaled) - 1.0) * min(HalfSize.x, HalfSize.y);
      } else {
        vec2 Q = abs(Offset) - HalfSize;
        Distance = length(max(Q, 0.0)) + min(max(Q.x, Q.y), 0.0);
      }

      float Falloff = 1.0 - smoothstep(-Softness * 0.35, Softness, Distance);
      if (ReceiverIsRound > 0.5) {
        vec2 ReceiverOffset = (vWorldXZ - vReceiverEllipse.xy) / max(vReceiverEllipse.zw, vec2(0.001));
        Falloff *= 1.0 - smoothstep(0.95, 1.0, length(ReceiverOffset));
      }

      float Alpha = Opacity * Falloff;
      if (Alpha <= 0.002) {
        discard;
      }
      gl_FragColor = vec4(0.0, 0.0, 0.0, Alpha);
    }
  `;

  function CompileShader(Gl, Type, Source) {
    const Shader = Gl.createShader(Type);
    if (!Shader) {
      throw new Error('Unable to allocate ContactShadow shader');
    }
    Gl.shaderSource(Shader, Source);
    Gl.compileShader(Shader);
    if (!Gl.getShaderParameter(Shader, Gl.COMPILE_STATUS)) {
      const Message = Gl.getShaderInfoLog(Shader) || 'ContactShadow shader compilation failed';
      Gl.deleteShader(Shader);
      throw new Error(Message);
    }
    return Shader;
  }

  function CreateProgram(Gl) {
    const Program = Gl.createProgram();
    if (!Program) {
      throw new Error('Unable to allocate ContactShadow program');
    }
    const Vertex = CompileShader(Gl, Gl.VERTEX_SHADER, VertexShaderSource);
    const Fragment = CompileShader(Gl, Gl.FRAGMENT_SHADER, FragmentShaderSource);
    Gl.attachShader(Program, Vertex);
    Gl.attachShader(Program, Fragment);
    Gl.linkProgram(Program);
    Gl.deleteShader(Vertex);
    Gl.deleteShader(Fragment);
    if (!Gl.getProgramParameter(Program, Gl.LINK_STATUS)) {
      const Message = Gl.getProgramInfoLog(Program) || 'ContactShadow program link failed';
      Gl.deleteProgram(Program);
      throw new Error(Message);
    }
    return Program;
  }

  function Create(Gl) {
    const Program = CreateProgram(Gl);
    const Buffer = Gl.createBuffer();
    if (!Buffer) {
      throw new Error('Unable to allocate ContactShadow buffer');
    }

    const Locations = {
      Position: Gl.getAttribLocation(Program, 'aPosition'),
      CasterRect: Gl.getAttribLocation(Program, 'aCasterRect'),
      Params: Gl.getAttribLocation(Program, 'aParams'),
      ReceiverEllipse: Gl.getAttribLocation(Program, 'aReceiverEllipse'),
      ViewProjection: Gl.getUniformLocation(Program, 'uViewProjection')
    };

    let VertexCount = 0;

    function Update(Parts) {
      const Vertices = [];
      for (let CasterIndex = 0; CasterIndex < Parts.length; CasterIndex += 1) {
        const Caster = Parts[CasterIndex].Item;
        if ((Caster.Transparency ?? 0) > 0.6) {
          continue;
        }
        const CasterHalf = window.PartGeometry
          ? window.PartGeometry.GetWorldHalfExtents(Caster)
          : [Caster.Size[0] / 2, Caster.Size[1] / 2, Caster.Size[2] / 2];
        const CasterBottom = Caster.Position[1] - CasterHalf[1];
        const CasterHalfX = CasterHalf[0];
        const CasterHalfZ = CasterHalf[2];
        const CasterMat = window.PartGeometry?.GetRotationMatrix?.(Caster.Rotation);
        const CasterIsRound = Caster.Shape === 'Ball' ||
          (Caster.Shape === 'Cylinder' && (!CasterMat || Math.abs(CasterMat[4]) > 0.99))
          ? 1
          : 0;

        for (let ReceiverIndex = 0; ReceiverIndex < Parts.length; ReceiverIndex += 1) {
          if (CasterIndex === ReceiverIndex) {
            continue;
          }
          const Receiver = Parts[ReceiverIndex].Item;
          if (Receiver.Shape === 'Wedge' || Receiver.Shape === 'Ball' || (Receiver.Transparency ?? 0) >= 1) {
            continue;
          }
          const ReceiverMat = window.PartGeometry?.GetRotationMatrix?.(Receiver.Rotation);
          if (ReceiverMat && Math.abs(ReceiverMat[4]) < 0.99) {
            continue;
          }

          const ReceiverHalf = window.PartGeometry
            ? window.PartGeometry.GetWorldHalfExtents(Receiver)
            : [Receiver.Size[0] / 2, Receiver.Size[1] / 2, Receiver.Size[2] / 2];
          const ReceiverTop = Receiver.Position[1] + ReceiverHalf[1];
          const Gap = CasterBottom - ReceiverTop;
          if (Gap < -0.05 || Gap > MaxShadowHeight) {
            continue;
          }

          const EffectiveGap = Math.max(0, Gap);
          const HeightFactor = 1 - EffectiveGap / MaxShadowHeight;
          const Opacity = BaseOpacity * HeightFactor * HeightFactor;
          const Softness = 0.35 + EffectiveGap * 0.22;

          const ReceiverHalfX = ReceiverHalf[0];
          const ReceiverHalfZ = ReceiverHalf[2];
          const MinX = Math.max(
            Receiver.Position[0] - ReceiverHalfX,
            Caster.Position[0] - CasterHalfX - Softness
          );
          const MaxX = Math.min(
            Receiver.Position[0] + ReceiverHalfX,
            Caster.Position[0] + CasterHalfX + Softness
          );
          const MinZ = Math.max(
            Receiver.Position[2] - ReceiverHalfZ,
            Caster.Position[2] - CasterHalfZ - Softness
          );
          const MaxZ = Math.min(
            Receiver.Position[2] + ReceiverHalfZ,
            Caster.Position[2] + CasterHalfZ + Softness
          );
          if (MinX >= MaxX || MinZ >= MaxZ) {
            continue;
          }

          const Y = ReceiverTop + 0.002;
          const ReceiverIsRound = Receiver.Shape === 'Cylinder' ? 1 : 0;
          const Quad = [
            [MinX, Y, MinZ],
            [MaxX, Y, MinZ],
            [MaxX, Y, MaxZ],
            [MinX, Y, MinZ],
            [MaxX, Y, MaxZ],
            [MinX, Y, MaxZ]
          ];
          for (const Point of Quad) {
            Vertices.push(
              Point[0], Point[1], Point[2],
              Caster.Position[0], Caster.Position[2], CasterHalfX, CasterHalfZ,
              Softness, Opacity, CasterIsRound, ReceiverIsRound,
              Receiver.Position[0], Receiver.Position[2], ReceiverHalfX, ReceiverHalfZ
            );
          }
        }
      }

      VertexCount = Vertices.length / FloatsPerVertex;
      Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.DYNAMIC_DRAW);
    }

    function Draw(ViewProjection) {
      if (VertexCount === 0) {
        return;
      }

      const PreviousDepthTest = Gl.isEnabled(Gl.DEPTH_TEST);
      const PreviousDepthMask = Gl.getParameter(Gl.DEPTH_WRITEMASK);
      const PreviousDepthFunc = Gl.getParameter(Gl.DEPTH_FUNC);
      const PreviousBlend = Gl.isEnabled(Gl.BLEND);
      const PreviousPolygonOffset = Gl.isEnabled(Gl.POLYGON_OFFSET_FILL);

      Gl.enable(Gl.DEPTH_TEST);
      Gl.depthFunc(Gl.LEQUAL);
      Gl.depthMask(false);
      Gl.enable(Gl.BLEND);
      Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
      Gl.enable(Gl.POLYGON_OFFSET_FILL);
      Gl.polygonOffset(-1, -1);

      Gl.useProgram(Program);
      Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
      const Stride = FloatsPerVertex * 4;
      Gl.enableVertexAttribArray(Locations.Position);
      Gl.vertexAttribPointer(Locations.Position, 3, Gl.FLOAT, false, Stride, 0);
      Gl.enableVertexAttribArray(Locations.CasterRect);
      Gl.vertexAttribPointer(Locations.CasterRect, 4, Gl.FLOAT, false, Stride, 12);
      Gl.enableVertexAttribArray(Locations.Params);
      Gl.vertexAttribPointer(Locations.Params, 4, Gl.FLOAT, false, Stride, 28);
      Gl.enableVertexAttribArray(Locations.ReceiverEllipse);
      Gl.vertexAttribPointer(Locations.ReceiverEllipse, 4, Gl.FLOAT, false, Stride, 44);
      Gl.uniformMatrix4fv(Locations.ViewProjection, false, ViewProjection);
      Gl.drawArrays(Gl.TRIANGLES, 0, VertexCount);

      if (!PreviousPolygonOffset) {
        Gl.disable(Gl.POLYGON_OFFSET_FILL);
      }
      if (!PreviousBlend) {
        Gl.disable(Gl.BLEND);
      }
      Gl.depthMask(PreviousDepthMask);
      Gl.depthFunc(PreviousDepthFunc);
      if (!PreviousDepthTest) {
        Gl.disable(Gl.DEPTH_TEST);
      }
    }

    return { Update, Draw };
  }

  window.ContactShadow = { Create };
})();
