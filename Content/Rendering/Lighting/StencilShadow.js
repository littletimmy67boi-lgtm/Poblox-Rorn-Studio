(() => {
  const ExtrudeDistance = 300;
  const SurfaceBias = 0.025;
  const InsetAmount = 0.012;

  const VertexShader = `
    attribute vec3 aPosition;
    uniform mat4 uViewProjection;
    void main() {
      gl_Position = uViewProjection * vec4(aPosition, 1.0);
    }
  `;

  const FragmentShader = `
    precision mediump float;
    void main() {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    }
  `;

  function CompileShader(Gl, Type, Source) {
    const Shader = Gl.createShader(Type);
    if (!Shader) {
      throw new Error('Unable to allocate a stencil shadow shader');
    }
    Gl.shaderSource(Shader, Source);
    Gl.compileShader(Shader);
    if (!Gl.getShaderParameter(Shader, Gl.COMPILE_STATUS)) {
      const Message = Gl.getShaderInfoLog(Shader) || 'Unknown stencil shadow shader error';
      Gl.deleteShader(Shader);
      throw new Error(Message);
    }
    return Shader;
  }

  function CreateProgram(Gl) {
    const Program = Gl.createProgram();
    if (!Program) {
      throw new Error('Unable to allocate a stencil shadow program');
    }
    const Vertex = CompileShader(Gl, Gl.VERTEX_SHADER, VertexShader);
    const Fragment = CompileShader(Gl, Gl.FRAGMENT_SHADER, FragmentShader);
    Gl.attachShader(Program, Vertex);
    Gl.attachShader(Program, Fragment);
    Gl.linkProgram(Program);
    Gl.deleteShader(Vertex);
    Gl.deleteShader(Fragment);
    if (!Gl.getProgramParameter(Program, Gl.LINK_STATUS)) {
      const Message = Gl.getProgramInfoLog(Program) || 'Unknown stencil shadow program link error';
      Gl.deleteProgram(Program);
      throw new Error(Message);
    }
    return Program;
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

  function GetFaceAdjacency(Geometry) {
    if (Geometry.ShadowEdgeMap) {
      return Geometry.ShadowEdgeMap;
    }

    const EdgeMap = new Map();
    for (let FaceIndex = 0; FaceIndex < Geometry.Faces.length; FaceIndex += 1) {
      const Face = Geometry.Faces[FaceIndex];
      for (let Index = 0; Index < Face.length; Index += 1) {
        const A = Face[Index];
        const B = Face[(Index + 1) % Face.length];
        const Key = A < B ? `${A}:${B}` : `${B}:${A}`;
        let Pair = EdgeMap.get(Key);
        if (!Pair) {
          Pair = [];
          EdgeMap.set(Key, Pair);
        }
        Pair.push({ FaceIndex, A, B });
      }
    }
    Geometry.ShadowEdgeMap = [...EdgeMap.values()];
    return Geometry.ShadowEdgeMap;
  }

  function Create(Gl) {
    const Program = CreateProgram(Gl);
    const Buffer = Gl.createBuffer();
    if (!Buffer) {
      throw new Error('Unable to allocate stencil shadow buffer');
    }

    const PositionLocation = Gl.getAttribLocation(Program, 'aPosition');
    const ViewProjectionLocation = Gl.getUniformLocation(Program, 'uViewProjection');
    let VertexCount = 0;

    function Update(Parts) {
      const LightDir = window.Lighting.Direction;
      const Bias = [
        -LightDir[0] * SurfaceBias,
        -LightDir[1] * SurfaceBias,
        -LightDir[2] * SurfaceBias
      ];
      const Extrude = [
        -LightDir[0] * ExtrudeDistance,
        -LightDir[1] * ExtrudeDistance,
        -LightDir[2] * ExtrudeDistance
      ];
      const Vertices = [];

      for (const Part of Parts) {
        const Item = Part.Item;
        if ((Item.Transparency ?? 0) > 0.6) {
          continue;
        }
        const Geometry = Part.Geometry;
        if (!Geometry || !Geometry.Vertices || !Geometry.Faces) {
          continue;
        }

        const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
        const Size = Item.Size.map((AxisSize) => Math.max(0.01, AxisSize - InsetAmount * 2));
        const WorldVerts = Geometry.Vertices.map((Vertex) => {
          const Scaled = [Vertex[0] * Size[0], Vertex[1] * Size[1], Vertex[2] * Size[2]];
          const Rotated = window.PartGeometry.TransformVector(Matrix, Scaled);
          return [
            Rotated[0] + Item.Position[0],
            Rotated[1] + Item.Position[1],
            Rotated[2] + Item.Position[2]
          ];
        });

        const IsLit = new Array(Geometry.Faces.length);
        for (let FaceIndex = 0; FaceIndex < Geometry.Faces.length; FaceIndex += 1) {
          const Face = Geometry.Faces[FaceIndex];
          const P0 = WorldVerts[Face[0]];
          const P1 = WorldVerts[Face[1]];
          const P2 = WorldVerts[Face[2]];
          const Normal = Cross(
            [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]],
            [P2[0] - P0[0], P2[1] - P0[1], P2[2] - P0[2]]
          );
          const Lit = Dot(Normal, LightDir) > 0;
          IsLit[FaceIndex] = Lit;

          const Offset = Lit ? Bias : Extrude;
          const V0 = WorldVerts[Face[0]];
          for (let Index = 1; Index < Face.length - 1; Index += 1) {
            const V1 = WorldVerts[Face[Index]];
            const V2 = WorldVerts[Face[Index + 1]];
            Vertices.push(
              V0[0] + Offset[0], V0[1] + Offset[1], V0[2] + Offset[2],
              V1[0] + Offset[0], V1[1] + Offset[1], V1[2] + Offset[2],
              V2[0] + Offset[0], V2[1] + Offset[1], V2[2] + Offset[2]
            );
          }
        }

        const Edges = GetFaceAdjacency(Geometry);
        for (const Pair of Edges) {
          if (Pair.length !== 2) {
            continue;
          }
          const [FirstEdge, SecondEdge] = Pair;
          if (IsLit[FirstEdge.FaceIndex] === IsLit[SecondEdge.FaceIndex]) {
            continue;
          }
          const Silhouette = IsLit[FirstEdge.FaceIndex] ? FirstEdge : SecondEdge;
          const A = WorldVerts[Silhouette.A];
          const B = WorldVerts[Silhouette.B];
          const AFront = [A[0] + Bias[0], A[1] + Bias[1], A[2] + Bias[2]];
          const BFront = [B[0] + Bias[0], B[1] + Bias[1], B[2] + Bias[2]];
          const ABack = [A[0] + Extrude[0], A[1] + Extrude[1], A[2] + Extrude[2]];
          const BBack = [B[0] + Extrude[0], B[1] + Extrude[1], B[2] + Extrude[2]];

          Vertices.push(
            BFront[0], BFront[1], BFront[2],
            AFront[0], AFront[1], AFront[2],
            ABack[0], ABack[1], ABack[2],
            BFront[0], BFront[1], BFront[2],
            ABack[0], ABack[1], ABack[2],
            BBack[0], BBack[1], BBack[2]
          );
        }
      }

      VertexCount = Vertices.length / 3;
      Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(Vertices), Gl.DYNAMIC_DRAW);
    }

    function RenderStencil(ViewProjection) {
      Gl.clearStencil(0);
      Gl.clear(Gl.STENCIL_BUFFER_BIT);
      if (VertexCount === 0) {
        return;
      }

      const PreviousCullFace = Gl.isEnabled(Gl.CULL_FACE);
      const PreviousDepthFunc = Gl.getParameter(Gl.DEPTH_FUNC);
      const PreviousDepthMask = Gl.getParameter(Gl.DEPTH_WRITEMASK);
      const PreviousColorMask = Gl.getParameter(Gl.COLOR_WRITEMASK);
      const PreviousStencilTest = Gl.isEnabled(Gl.STENCIL_TEST);

      Gl.enable(Gl.DEPTH_TEST);
      Gl.depthFunc(Gl.LESS);
      Gl.depthMask(false);
      Gl.colorMask(false, false, false, false);
      Gl.disable(Gl.CULL_FACE);
      Gl.enable(Gl.STENCIL_TEST);
      Gl.stencilMask(0xFF);
      Gl.stencilFunc(Gl.ALWAYS, 0, 0xFF);
      Gl.stencilOpSeparate(Gl.BACK, Gl.KEEP, Gl.INCR_WRAP, Gl.KEEP);
      Gl.stencilOpSeparate(Gl.FRONT, Gl.KEEP, Gl.DECR_WRAP, Gl.KEEP);

      Gl.useProgram(Program);
      Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
      Gl.enableVertexAttribArray(PositionLocation);
      Gl.vertexAttribPointer(PositionLocation, 3, Gl.FLOAT, false, 12, 0);
      Gl.uniformMatrix4fv(ViewProjectionLocation, false, ViewProjection);
      Gl.drawArrays(Gl.TRIANGLES, 0, VertexCount);

      Gl.colorMask(
        PreviousColorMask[0],
        PreviousColorMask[1],
        PreviousColorMask[2],
        PreviousColorMask[3]
      );
      Gl.depthMask(PreviousDepthMask);
      Gl.depthFunc(PreviousDepthFunc);
      if (PreviousCullFace) {
        Gl.enable(Gl.CULL_FACE);
      }
      if (!PreviousStencilTest) {
        Gl.disable(Gl.STENCIL_TEST);
      }
    }

    return { Enabled: true, Update, RenderStencil };
  }

  window.StencilShadow = { Create };
})();
