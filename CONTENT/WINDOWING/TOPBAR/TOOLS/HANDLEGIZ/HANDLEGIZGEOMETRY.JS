(() => {
  const VertexShaderSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uViewProjection;
    uniform mat3 uRotation;
    uniform vec3 uOrigin;
    uniform float uScale;
    varying vec3 vNormal;
    void main() {
      vec3 WorldPos = uOrigin + uRotation * (aPosition * uScale);
      gl_Position = uViewProjection * vec4(WorldPos, 1.0);
      vNormal = normalize(uRotation * aNormal);
    }
  `;

  const FragmentShaderSource = `
    precision mediump float;
    uniform vec3 uColor;
    uniform float uAlpha;
    varying vec3 vNormal;
    void main() {
      vec3 LightDir = normalize(vec3(0.4, 0.85, 0.5));
      float Shade = 0.62 + 0.38 * max(dot(normalize(vNormal), LightDir), 0.0);
      gl_FragColor = vec4(uColor * Shade, uAlpha);
    }
  `;

  const AxisRotations = {
    '+X': new Float32Array([0, 1, 0, 1, 0, 0, 0, 0, -1]),
    '-X': new Float32Array([0, 1, 0, -1, 0, 0, 0, 0, 1]),
    '+Y': new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    '-Y': new Float32Array([1, 0, 0, 0, -1, 0, 0, 0, -1]),
    '+Z': new Float32Array([1, 0, 0, 0, 0, 1, 0, -1, 0]),
    '-Z': new Float32Array([1, 0, 0, 0, 0, -1, 0, 1, 0])
  };

  function Normalize(Vector) {
    const Length = Math.hypot(Vector[0], Vector[1], Vector[2]);
    return Length > 0 ? Vector.map((Value) => Value / Length) : Vector;
  }

  function PushTriangle(Output, A, B, C, Normal) {
    const N = Normal || Normalize([
      (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]),
      (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]),
      (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
    ]);
    Output.push(...A, ...N, ...B, ...N, ...C, ...N);
  }

  function AppendCylinder(Output, Radius, StartY, EndY, Segments = 14) {
    for (let Index = 0; Index < Segments; Index += 1) {
      const A0 = Index / Segments * Math.PI * 2;
      const A1 = (Index + 1) / Segments * Math.PI * 2;
      const C0 = Math.cos(A0);
      const S0 = Math.sin(A0);
      const C1 = Math.cos(A1);
      const S1 = Math.sin(A1);

      const B0 = [C0 * Radius, StartY, S0 * Radius];
      const B1 = [C1 * Radius, StartY, S1 * Radius];
      const T0 = [C0 * Radius, EndY, S0 * Radius];
      const T1 = [C1 * Radius, EndY, S1 * Radius];

      const N0 = [C0, 0, S0];
      const N1 = [C1, 0, S1];
      Output.push(...B0, ...N0, ...T0, ...N0, ...T1, ...N1);
      Output.push(...B0, ...N0, ...T1, ...N1, ...B1, ...N1);
      PushTriangle(Output, [0, StartY, 0], B0, B1, [0, -1, 0]);
      PushTriangle(Output, [0, EndY, 0], T1, T0, [0, 1, 0]);
    }
  }

  function AppendCone(Output, Radius, BaseY, TipY, Segments = 16) {
    const Tip = [0, TipY, 0];
    const Height = TipY - BaseY;
    for (let Index = 0; Index < Segments; Index += 1) {
      const A0 = Index / Segments * Math.PI * 2;
      const A1 = (Index + 1) / Segments * Math.PI * 2;
      const C0 = Math.cos(A0);
      const S0 = Math.sin(A0);
      const C1 = Math.cos(A1);
      const S1 = Math.sin(A1);

      const P0 = [C0 * Radius, BaseY, S0 * Radius];
      const P1 = [C1 * Radius, BaseY, S1 * Radius];
      const N0 = Normalize([C0 * Height, Radius, S0 * Height]);
      const N1 = Normalize([C1 * Height, Radius, S1 * Height]);
      const NMid = Normalize([
        Math.cos((A0 + A1) / 2) * Height,
        Radius,
        Math.sin((A0 + A1) / 2) * Height
      ]);

      Output.push(...P0, ...N0, ...Tip, ...NMid, ...P1, ...N1);
      PushTriangle(Output, [0, BaseY, 0], P0, P1, [0, -1, 0]);
    }
  }

  function AppendSphere(Output, CenterY, Radius, Segments = 16, Stacks = 10) {
    for (let Stack = 0; Stack < Stacks; Stack += 1) {
      const Phi0 = Stack / Stacks * Math.PI;
      const Phi1 = (Stack + 1) / Stacks * Math.PI;
      for (let Segment = 0; Segment < Segments; Segment += 1) {
        const Theta0 = Segment / Segments * Math.PI * 2;
        const Theta1 = (Segment + 1) / Segments * Math.PI * 2;

        const Point = (Phi, Theta) => {
          const Nx = Math.sin(Phi) * Math.cos(Theta);
          const Ny = Math.cos(Phi);
          const Nz = Math.sin(Phi) * Math.sin(Theta);
          return {
            Pos: [Nx * Radius, CenterY + Ny * Radius, Nz * Radius],
            Norm: [Nx, Ny, Nz]
          };
        };

        const P00 = Point(Phi0, Theta0);
        const P10 = Point(Phi1, Theta0);
        const P11 = Point(Phi1, Theta1);
        const P01 = Point(Phi0, Theta1);

        if (Stack > 0) {
          Output.push(
            ...P00.Pos, ...P00.Norm,
            ...P10.Pos, ...P10.Norm,
            ...P01.Pos, ...P01.Norm
          );
        }
        if (Stack < Stacks - 1) {
          Output.push(
            ...P01.Pos, ...P01.Norm,
            ...P10.Pos, ...P10.Norm,
            ...P11.Pos, ...P11.Norm
          );
        }
      }
    }
  }

  function BuildArrowData() {
    const Data = [];
    AppendCylinder(Data, 0.045, 0, 0.70, 14);
    AppendCone(Data, 0.145, 0.68, 1.0, 16);
    return new Float32Array(Data);
  }

  function BuildResizeData() {
    const Data = [];
    AppendSphere(Data, 0.35, 0.165, 16, 10);
    return new Float32Array(Data);
  }

  function CompileShader(Gl, Type, Source) {
    const Shader = Gl.createShader(Type);
    if (!Shader) {
      throw new Error('Unable to allocate HandleGiz shader');
    }
    Gl.shaderSource(Shader, Source);
    Gl.compileShader(Shader);
    if (!Gl.getShaderParameter(Shader, Gl.COMPILE_STATUS)) {
      const Message = Gl.getShaderInfoLog(Shader) || 'HandleGiz shader compilation failed';
      Gl.deleteShader(Shader);
      throw new Error(Message);
    }
    return Shader;
  }

  function CreateProgram(Gl) {
    const Program = Gl.createProgram();
    if (!Program) {
      throw new Error('Unable to allocate HandleGiz program');
    }
    const Vertex = CompileShader(Gl, Gl.VERTEX_SHADER, VertexShaderSource);
    const Fragment = CompileShader(Gl, Gl.FRAGMENT_SHADER, FragmentShaderSource);
    Gl.attachShader(Program, Vertex);
    Gl.attachShader(Program, Fragment);
    Gl.linkProgram(Program);
    Gl.deleteShader(Vertex);
    Gl.deleteShader(Fragment);
    if (!Gl.getProgramParameter(Program, Gl.LINK_STATUS)) {
      const Message = Gl.getProgramInfoLog(Program) || 'HandleGiz program link failed';
      Gl.deleteProgram(Program);
      throw new Error(Message);
    }
    return Program;
  }

  function CreateRenderer(Gl) {
    const Program = CreateProgram(Gl);
    const ArrowData = BuildArrowData();
    const ResizeData = BuildResizeData();

    const ArrowBuffer = Gl.createBuffer();
    Gl.bindBuffer(Gl.ARRAY_BUFFER, ArrowBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, ArrowData, Gl.STATIC_DRAW);

    const ResizeBuffer = Gl.createBuffer();
    Gl.bindBuffer(Gl.ARRAY_BUFFER, ResizeBuffer);
    Gl.bufferData(Gl.ARRAY_BUFFER, ResizeData, Gl.STATIC_DRAW);

    const Locations = {
      Position: Gl.getAttribLocation(Program, 'aPosition'),
      Normal: Gl.getAttribLocation(Program, 'aNormal'),
      ViewProjection: Gl.getUniformLocation(Program, 'uViewProjection'),
      Rotation: Gl.getUniformLocation(Program, 'uRotation'),
      Origin: Gl.getUniformLocation(Program, 'uOrigin'),
      Scale: Gl.getUniformLocation(Program, 'uScale'),
      Color: Gl.getUniformLocation(Program, 'uColor'),
      Alpha: Gl.getUniformLocation(Program, 'uAlpha')
    };

    return {
      Draw(Mode, ViewProjection, Handles) {
        if (!Handles || Handles.length === 0) {
          return;
        }

        const Buffer = Mode === 'Move' ? ArrowBuffer : ResizeBuffer;
        const VertexCount = (Mode === 'Move' ? ArrowData.length : ResizeData.length) / 6;

        const PreviousDepthTest = Gl.isEnabled(Gl.DEPTH_TEST);
        const PreviousDepthMask = Gl.getParameter(Gl.DEPTH_WRITEMASK);
        const PreviousDepthFunc = Gl.getParameter(Gl.DEPTH_FUNC);
        const PreviousBlend = Gl.isEnabled(Gl.BLEND);
        const PreviousColorMask = Gl.getParameter(Gl.COLOR_WRITEMASK);

        Gl.enable(Gl.DEPTH_TEST);
        Gl.depthFunc(Gl.LEQUAL);
        Gl.depthMask(true);
        Gl.clear(Gl.DEPTH_BUFFER_BIT);

        Gl.useProgram(Program);
        Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
        Gl.enableVertexAttribArray(Locations.Position);
        Gl.vertexAttribPointer(Locations.Position, 3, Gl.FLOAT, false, 24, 0);
        Gl.enableVertexAttribArray(Locations.Normal);
        Gl.vertexAttribPointer(Locations.Normal, 3, Gl.FLOAT, false, 24, 12);
        Gl.uniformMatrix4fv(Locations.ViewProjection, false, ViewProjection);
        Gl.uniform1f(Locations.Alpha, 0.6);

        const MultiplyRotation = (RowMat, ColMat) => new Float32Array([
          RowMat[0] * ColMat[0] + RowMat[1] * ColMat[1] + RowMat[2] * ColMat[2],
          RowMat[3] * ColMat[0] + RowMat[4] * ColMat[1] + RowMat[5] * ColMat[2],
          RowMat[6] * ColMat[0] + RowMat[7] * ColMat[1] + RowMat[8] * ColMat[2],
          RowMat[0] * ColMat[3] + RowMat[1] * ColMat[4] + RowMat[2] * ColMat[5],
          RowMat[3] * ColMat[3] + RowMat[4] * ColMat[4] + RowMat[5] * ColMat[5],
          RowMat[6] * ColMat[3] + RowMat[7] * ColMat[4] + RowMat[8] * ColMat[5],
          RowMat[0] * ColMat[6] + RowMat[1] * ColMat[7] + RowMat[2] * ColMat[8],
          RowMat[3] * ColMat[6] + RowMat[4] * ColMat[7] + RowMat[5] * ColMat[8],
          RowMat[6] * ColMat[6] + RowMat[7] * ColMat[7] + RowMat[8] * ColMat[8]
        ]);

        const DrawPass = () => {
          for (const Handle of Handles) {
            const BaseRot = AxisRotations[Handle.Id];
            const FinalRot = Handle.Rotation ? MultiplyRotation(Handle.Rotation, BaseRot) : BaseRot;
            Gl.uniformMatrix3fv(Locations.Rotation, false, FinalRot);
            Gl.uniform3fv(Locations.Origin, Handle.Start);
            Gl.uniform1f(Locations.Scale, Handle.Scale);
            Gl.uniform3fv(Locations.Color, Handle.Color);
            Gl.drawArrays(Gl.TRIANGLES, 0, VertexCount);
          }
        };

        Gl.disable(Gl.BLEND);
        Gl.colorMask(false, false, false, false);
        DrawPass();

        Gl.colorMask(
          PreviousColorMask[0],
          PreviousColorMask[1],
          PreviousColorMask[2],
          PreviousColorMask[3]
        );
        Gl.depthMask(false);
        Gl.enable(Gl.BLEND);
        Gl.blendFunc(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA);
        DrawPass();

        if (!PreviousBlend) {
          Gl.disable(Gl.BLEND);
        }
        Gl.depthMask(PreviousDepthMask);
        Gl.depthFunc(PreviousDepthFunc);
        if (!PreviousDepthTest) {
          Gl.disable(Gl.DEPTH_TEST);
        }
      }
    };
  }

  window.HandleGizGeometry = { CreateRenderer };
})();
