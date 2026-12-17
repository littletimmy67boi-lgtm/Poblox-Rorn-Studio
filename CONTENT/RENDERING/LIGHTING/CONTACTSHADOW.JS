(() => {
  const MaxShadowHeight = 3.5;
  const BaseOpacity = 0.16;
  const FloatsPerVertex = 19;

  const VertexShaderSource = `
    attribute vec3 aPosition;
    attribute vec4 aCasterFrame;
    attribute vec4 aCasterSize;
    attribute vec4 aReceiverFrame;
    attribute vec4 aReceiverSize;
    uniform mat4 uViewProjection;
    varying vec2 vWorldXZ;
    varying vec4 vCasterFrame;
    varying vec4 vCasterSize;
    varying vec4 vReceiverFrame;
    varying vec4 vReceiverSize;
    void main() {
      gl_Position = uViewProjection * vec4(aPosition, 1.0);
      vWorldXZ = aPosition.xz;
      vCasterFrame = aCasterFrame;
      vCasterSize = aCasterSize;
      vReceiverFrame = aReceiverFrame;
      vReceiverSize = aReceiverSize;
    }
  `;

  const FragmentShaderSource = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vWorldXZ;
    varying vec4 vCasterFrame;
    varying vec4 vCasterSize;
    varying vec4 vReceiverFrame;
    varying vec4 vReceiverSize;
    void main() {
      vec2 Delta = vWorldXZ - vCasterFrame.xy;
      vec2 CasterU = vCasterFrame.zw;
      vec2 CasterV = vec2(-CasterU.y, CasterU.x);
      vec2 Offset = vec2(dot(Delta, CasterU), dot(Delta, CasterV));
      vec2 HalfSize = max(vCasterSize.xy, vec2(0.001));
      float Softness = max(vCasterSize.z, 0.01);
      float Opacity = vCasterSize.w;
      float IsRound = vReceiverSize.z;
      float ReceiverIsRound = vReceiverSize.w;

      float Distance;
      if (IsRound > 0.5) {
        vec2 Scaled = Offset / HalfSize;
        Distance = (length(Scaled) - 1.0) * min(HalfSize.x, HalfSize.y);
      } else {
        vec2 Q = abs(Offset) - HalfSize;
        Distance = length(max(Q, 0.0)) + min(max(Q.x, Q.y), 0.0);
      }

      float Falloff = 1.0 - smoothstep(-Softness * 0.35, Softness, Distance);
      vec2 RecvDelta = vWorldXZ - vReceiverFrame.xy;
      vec2 RecvU = vReceiverFrame.zw;
      vec2 RecvV = vec2(-RecvU.y, RecvU.x);
      vec2 RecvLocal = vec2(dot(RecvDelta, RecvU), dot(RecvDelta, RecvV));
      vec2 RecvHalf = max(vReceiverSize.xy, vec2(0.001));
      if (ReceiverIsRound > 0.5) {
        vec2 ReceiverOffset = RecvLocal / RecvHalf;
        Falloff *= 1.0 - smoothstep(0.95, 1.0, length(ReceiverOffset));
      } else {
        vec2 EdgeMargin = RecvHalf - abs(RecvLocal);
        Falloff *= smoothstep(0.0, 0.04, min(EdgeMargin.x, EdgeMargin.y));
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

  function GetOrientedXZFootprint(Item, Matrix) {
    const Hx = Item.Size[0] * 0.5;
    const Hy = Item.Size[1] * 0.5;
    const Hz = Item.Size[2] * 0.5;
    if (!Matrix) {
      return { Ux: 1, Uz: 0, HalfU: Hx, HalfV: Hz, AabbX: Hx, AabbZ: Hz };
    }
    const Ax0 = Matrix[0] * Hx;
    const Az0 = Matrix[6] * Hx;
    const Ax1 = Matrix[1] * Hy;
    const Az1 = Matrix[7] * Hy;
    const Ax2 = Matrix[2] * Hz;
    const Az2 = Matrix[8] * Hz;
    let BestX = Ax0;
    let BestZ = Az0;
    let BestLen = Math.hypot(Ax0, Az0);
    const Len1 = Math.hypot(Ax1, Az1);
    if (Len1 > BestLen) {
      BestLen = Len1;
      BestX = Ax1;
      BestZ = Az1;
    }
    const Len2 = Math.hypot(Ax2, Az2);
    if (Len2 > BestLen) {
      BestLen = Len2;
      BestX = Ax2;
      BestZ = Az2;
    }
    const Ux = BestLen > 1e-6 ? BestX / BestLen : 1;
    const Uz = BestLen > 1e-6 ? BestZ / BestLen : 0;
    const Vx = -Uz;
    const Vz = Ux;

    const HalfU = Math.abs(Ax0 * Ux + Az0 * Uz) + Math.abs(Ax1 * Ux + Az1 * Uz) + Math.abs(Ax2 * Ux + Az2 * Uz);
    const HalfV = Math.abs(Ax0 * Vx + Az0 * Vz) + Math.abs(Ax1 * Vx + Az1 * Vz) + Math.abs(Ax2 * Vx + Az2 * Vz);
    const AabbX = Math.abs(Ax0) + Math.abs(Ax1) + Math.abs(Ax2);
    const AabbZ = Math.abs(Az0) + Math.abs(Az1) + Math.abs(Az2);
    return { Ux, Uz, HalfU, HalfV, AabbX, AabbZ };
  }

  function Create(Gl) {
    const Program = CreateProgram(Gl);
    const Buffer = Gl.createBuffer();
    if (!Buffer) {
      throw new Error('Unable to allocate ContactShadow buffer');
    }

    const Locations = {
      Position: Gl.getAttribLocation(Program, 'aPosition'),
      CasterFrame: Gl.getAttribLocation(Program, 'aCasterFrame'),
      CasterSize: Gl.getAttribLocation(Program, 'aCasterSize'),
      ReceiverFrame: Gl.getAttribLocation(Program, 'aReceiverFrame'),
      ReceiverSize: Gl.getAttribLocation(Program, 'aReceiverSize'),
      ViewProjection: Gl.getUniformLocation(Program, 'uViewProjection')
    };

    let VertexCount = 0;
    const Vertices = [];

    function PushShadowVertex(X, Y, Z, C, CFoot, Softness, Opacity, R, RFoot, CasterIsRound, ReceiverIsRound) {
      Vertices.push(
        X, Y, Z,
        C.Position[0], C.Position[2], CFoot.Ux, CFoot.Uz,
        CFoot.HalfU, CFoot.HalfV, Softness, Opacity,
        R.Position[0], R.Position[2], RFoot.Ux, RFoot.Uz,
        RFoot.HalfU, RFoot.HalfV, CasterIsRound, ReceiverIsRound
      );
    }

    function Update(Parts) {
      Vertices.length = 0;
      const Count = Parts.length;
      if (Count < 2) {
        VertexCount = 0;
        return;
      }

      const Entries = new Array(Count);
      for (let I = 0; I < Count; I += 1) {
        const Item = Parts[I].Item;
        const Transparency = Number.isFinite(Item?.Transparency) ? Item.Transparency : 0;
        const Mat = window.PartGeometry?.GetRotationMatrix?.(Item.Rotation);
        const Half = window.PartGeometry
          ? window.PartGeometry.GetWorldHalfExtents(Item)
          : [Item.Size[0] / 2, Item.Size[1] / 2, Item.Size[2] / 2];
        const Foot = GetOrientedXZFootprint(Item, Mat);
        const CanCast = Transparency < 0.6;
        // Avoid casting/receiving contact shadow quads on huge baseplate/floor parts (> 40 studs)
        // where sliding a large part across a wide surface flickers contact shadow quads.
        const MaxFootSpan = Math.max(Foot.AabbX * 2, Foot.AabbZ * 2);
        const IsHugeFloor = MaxFootSpan > 40 && Half[1] < 4;
        const CanReceive = !IsHugeFloor && Item.Shape !== 'Wedge' && Item.Shape !== 'Ball' &&
          Transparency < 1 && (!Mat || Math.abs(Mat[4]) >= 0.99);
        const IsRoundCaster = Item.Shape === 'Ball' ||
          (Item.Shape === 'Cylinder' && (!Mat || Math.abs(Mat[4]) > 0.99))
          ? 1
          : 0;
        Entries[I] = {
          Item,
          Bottom: Item.Position[1] - Half[1],
          Top: Item.Position[1] + Half[1],
          Foot,
          CanCast,
          CanReceive,
          IsRoundCaster,
          IsRoundReceiver: Item.Shape === 'Cylinder' ? 1 : 0
        };
      }

      for (let CasterIndex = 0; CasterIndex < Count; CasterIndex += 1) {
        const C = Entries[CasterIndex];
        if (!C.CanCast) {
          continue;
        }
        const Caster = C.Item;
        const CasterFoot = C.Foot;

        for (let ReceiverIndex = 0; ReceiverIndex < Count; ReceiverIndex += 1) {
          if (CasterIndex === ReceiverIndex) {
            continue;
          }
          const R = Entries[ReceiverIndex];
          if (!R.CanReceive) {
            continue;
          }
          const Gap = C.Bottom - R.Top;
          if (Gap < -0.05 || Gap > MaxShadowHeight) {
            continue;
          }

          const Receiver = R.Item;
          const RecvFoot = R.Foot;
          const EffectiveGap = Gap > 0 ? Gap : 0;
          const Softness = 0.35 + EffectiveGap * 0.22;

          const MinX = Math.max(
            Receiver.Position[0] - RecvFoot.AabbX,
            Caster.Position[0] - CasterFoot.AabbX - Softness
          );
          const MaxX = Math.min(
            Receiver.Position[0] + RecvFoot.AabbX,
            Caster.Position[0] + CasterFoot.AabbX + Softness
          );
          if (MinX >= MaxX) {
            continue;
          }
          const MinZ = Math.max(
            Receiver.Position[2] - RecvFoot.AabbZ,
            Caster.Position[2] - CasterFoot.AabbZ - Softness
          );
          const MaxZ = Math.min(
            Receiver.Position[2] + RecvFoot.AabbZ,
            Caster.Position[2] + CasterFoot.AabbZ + Softness
          );
          if (MinZ >= MaxZ) {
            continue;
          }

          const HeightFactor = 1 - EffectiveGap / MaxShadowHeight;
          const Opacity = BaseOpacity * HeightFactor * HeightFactor;
          const Y = R.Top + 0.002;
          PushShadowVertex(MinX, Y, MinZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
          PushShadowVertex(MaxX, Y, MinZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
          PushShadowVertex(MaxX, Y, MaxZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
          PushShadowVertex(MinX, Y, MinZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
          PushShadowVertex(MaxX, Y, MaxZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
          PushShadowVertex(MinX, Y, MaxZ, Caster, CasterFoot, Softness, Opacity, Receiver, RecvFoot, C.IsRoundCaster, R.IsRoundReceiver);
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
      Gl.enableVertexAttribArray(Locations.CasterFrame);
      Gl.vertexAttribPointer(Locations.CasterFrame, 4, Gl.FLOAT, false, Stride, 12);
      Gl.enableVertexAttribArray(Locations.CasterSize);
      Gl.vertexAttribPointer(Locations.CasterSize, 4, Gl.FLOAT, false, Stride, 28);
      Gl.enableVertexAttribArray(Locations.ReceiverFrame);
      Gl.vertexAttribPointer(Locations.ReceiverFrame, 4, Gl.FLOAT, false, Stride, 44);
      Gl.enableVertexAttribArray(Locations.ReceiverSize);
      Gl.vertexAttribPointer(Locations.ReceiverSize, 4, Gl.FLOAT, false, Stride, 60);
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
