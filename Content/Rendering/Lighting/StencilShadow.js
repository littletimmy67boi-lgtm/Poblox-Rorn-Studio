(() => {
  const ExtrudeDistance = 300;
  const SurfaceBias = 0.004;
  const NormalInset = 0.015;

  const VertexShader = `
    attribute vec3 aPosition;
    uniform mat4 uViewProjection;
    void main() {
      vec4 Pos = uViewProjection * vec4(aPosition, 1.0);
      if (Pos.w > 0.0 && Pos.z > Pos.w) {
        Pos.z = Pos.w * 0.99999;
      }
      gl_Position = Pos;
    }
  `;

  const FragmentShader = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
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

  function Normalize(Vector) {
    const Length = Math.hypot(Vector[0], Vector[1], Vector[2]);
    return Length > 1e-8
      ? [Vector[0] / Length, Vector[1] / Length, Vector[2] / Length]
      : [0, 1, 0];
  }

  function BuildEdgeAdjacency(Faces) {
    const EdgeMap = new Map();
    for (let FaceIndex = 0; FaceIndex < Faces.length; FaceIndex += 1) {
      const Face = Faces[FaceIndex];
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
    return [...EdgeMap.values()];
  }

  const HullCache = new Map();

  function GetClosedShadowHull(Item, Geometry) {
    const Shape = Item.Shape || 'Block';
    const [Sx, Sy, Sz] = Item.Size;
    const Key = `${Shape}:${Sx.toFixed(4)}:${Sy.toFixed(4)}:${Sz.toFixed(4)}`;
    if (HullCache.has(Key)) {
      return HullCache.get(Key);
    }

    const Tris = window.PartGeometry?.BuildTriangles?.({
      Shape,
      Size: [Sx, Sy, Sz],
      Position: [0, 0, 0]
    });

    let Vertices = [];
    let NormAccum = [];
    let Faces = [];

    if (Array.isArray(Tris) && Tris.length >= 9) {
      const VertMap = new Map();
      for (let I = 0; I < Tris.length; I += 3) {
        const P0 = Tris[I].Position;
        const P1 = Tris[I + 1].Position;
        const P2 = Tris[I + 2].Position;
        const FaceNormal = Normalize(Cross(
          [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]],
          [P2[0] - P0[0], P2[1] - P0[1], P2[2] - P0[2]]
        ));
        const Face = [];
        for (let K = 0; K < 3; K += 1) {
          const Pt = Tris[I + K].Position;
          const VKey = `${Math.round(Pt[0] * 10000)}:${Math.round(Pt[1] * 10000)}:${Math.round(Pt[2] * 10000)}`;
          let Index = VertMap.get(VKey);
          if (Index === undefined) {
            Index = Vertices.length;
            VertMap.set(VKey, Index);
            Vertices.push([Pt[0], Pt[1], Pt[2]]);
            NormAccum.push([0, 0, 0]);
          }
          NormAccum[Index][0] += FaceNormal[0];
          NormAccum[Index][1] += FaceNormal[1];
          NormAccum[Index][2] += FaceNormal[2];
          Face.push(Index);
        }
        if (Face[0] !== Face[1] && Face[1] !== Face[2] && Face[2] !== Face[0]) {
          Faces.push(Face);
        }
      }
    } else {
      Vertices = Geometry.Vertices.map((V) => [V[0] * Sx, V[1] * Sy, V[2] * Sz]);
      Faces = Geometry.Faces;
      NormAccum = Vertices.map((V) => Normalize([
        V[0] / (Sx * Sx),
        V[1] / (Sy * Sy),
        V[2] / (Sz * Sz)
      ]));
    }

    const Hull = {
      Vertices,
      Normals: NormAccum.map(Normalize),
      Faces,
      Edges: BuildEdgeAdjacency(Faces)
    };
    if (HullCache.size > 256) {
      HullCache.clear();
    }
    HullCache.set(Key, Hull);
    return Hull;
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
    let ScratchWorldVerts = new Float32Array(256 * 3);
    let ScratchLit = new Uint8Array(256);
    const ShadowVertices = [];

    function Update(Parts) {
      const LightDir = window.Lighting.Direction;
      const Lx = LightDir[0];
      const Ly = LightDir[1];
      const Lz = LightDir[2];
      const Bx = -Lx * SurfaceBias;
      const By = -Ly * SurfaceBias;
      const Bz = -Lz * SurfaceBias;
      const Ex = -Lx * ExtrudeDistance;
      const Ey = -Ly * ExtrudeDistance;
      const Ez = -Lz * ExtrudeDistance;
      ShadowVertices.length = 0;

      for (const Part of Parts) {
        const Item = Part.Item;
        if ((Item.Transparency ?? 0) >= 0.6) {
          continue;
        }
        const Geometry = Part.Geometry;
        if (!Geometry || !Geometry.Vertices || !Geometry.Faces) {
          continue;
        }

        const Hull = GetClosedShadowHull(Item, Geometry);
        const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
        const MinHalf = Math.min(Item.Size[0], Item.Size[1], Item.Size[2]) * 0.5;
        const Inset = Math.min(NormalInset, MinHalf * 0.25);

        const HullVertCount = Hull.Vertices.length;
        if (HullVertCount * 3 > ScratchWorldVerts.length) {
          ScratchWorldVerts = new Float32Array(HullVertCount * 3);
        }
        if (Hull.Faces.length > ScratchLit.length) {
          ScratchLit = new Uint8Array(Hull.Faces.length);
        }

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

        for (let Index = 0; Index < HullVertCount; Index += 1) {
          const V = Hull.Vertices[Index];
          const N = Hull.Normals[Index];
          const Ix = V[0] - N[0] * Inset;
          const Iy = V[1] - N[1] * Inset;
          const Iz = V[2] - N[2] * Inset;
          const Base = Index * 3;
          ScratchWorldVerts[Base] = M0 * Ix + M1 * Iy + M2 * Iz + Px;
          ScratchWorldVerts[Base + 1] = M3 * Ix + M4 * Iy + M5 * Iz + Py;
          ScratchWorldVerts[Base + 2] = M6 * Ix + M7 * Iy + M8 * Iz + Pz;
        }

        for (let FaceIndex = 0; FaceIndex < Hull.Faces.length; FaceIndex += 1) {
          const Face = Hull.Faces[FaceIndex];
          const I0 = Face[0] * 3;
          const I1 = Face[1] * 3;
          const I2 = Face[2] * 3;
          const P0x = ScratchWorldVerts[I0];
          const P0y = ScratchWorldVerts[I0 + 1];
          const P0z = ScratchWorldVerts[I0 + 2];
          const E1x = ScratchWorldVerts[I1] - P0x;
          const E1y = ScratchWorldVerts[I1 + 1] - P0y;
          const E1z = ScratchWorldVerts[I1 + 2] - P0z;
          const E2x = ScratchWorldVerts[I2] - P0x;
          const E2y = ScratchWorldVerts[I2 + 1] - P0y;
          const E2z = ScratchWorldVerts[I2 + 2] - P0z;
          const Nx = E1y * E2z - E1z * E2y;
          const Ny = E1z * E2x - E1x * E2z;
          const Nz = E1x * E2y - E1y * E2x;
          const Lit = (Nx * Lx + Ny * Ly + Nz * Lz) > 0;
          ScratchLit[FaceIndex] = Lit ? 1 : 0;

          const Ox = Lit ? Bx : Ex;
          const Oy = Lit ? By : Ey;
          const Oz = Lit ? Bz : Ez;
          for (let Index = 1; Index < Face.length - 1; Index += 1) {
            const Ia = Face[Index] * 3;
            const Ib = Face[Index + 1] * 3;
            ShadowVertices.push(
              P0x + Ox, P0y + Oy, P0z + Oz,
              ScratchWorldVerts[Ia] + Ox, ScratchWorldVerts[Ia + 1] + Oy, ScratchWorldVerts[Ia + 2] + Oz,
              ScratchWorldVerts[Ib] + Ox, ScratchWorldVerts[Ib + 1] + Oy, ScratchWorldVerts[Ib + 2] + Oz
            );
          }
        }

        for (const Pair of Hull.Edges) {
          if (Pair.length !== 2) {
            continue;
          }
          const FirstEdge = Pair[0];
          const SecondEdge = Pair[1];
          if (ScratchLit[FirstEdge.FaceIndex] === ScratchLit[SecondEdge.FaceIndex]) {
            continue;
          }
          const Silhouette = ScratchLit[FirstEdge.FaceIndex] ? FirstEdge : SecondEdge;
          const Ia = Silhouette.A * 3;
          const Ib = Silhouette.B * 3;
          const Ax = ScratchWorldVerts[Ia];
          const Ay = ScratchWorldVerts[Ia + 1];
          const Az = ScratchWorldVerts[Ia + 2];
          const BxPos = ScratchWorldVerts[Ib];
          const ByPos = ScratchWorldVerts[Ib + 1];
          const BzPos = ScratchWorldVerts[Ib + 2];

          const AFx = Ax + Bx;
          const AFy = Ay + By;
          const AFz = Az + Bz;
          const BFx = BxPos + Bx;
          const BFy = ByPos + By;
          const BFz = BzPos + Bz;
          const ABx = Ax + Ex;
          const ABy = Ay + Ey;
          const ABz = Az + Ez;
          const BBx = BxPos + Ex;
          const BBy = ByPos + Ey;
          const BBz = BzPos + Ez;

          ShadowVertices.push(
            BFx, BFy, BFz,
            AFx, AFy, AFz,
            ABx, ABy, ABz,
            BFx, BFy, BFz,
            ABx, ABy, ABz,
            BBx, BBy, BBz
          );
        }
      }

      VertexCount = ShadowVertices.length / 3;
      Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
      Gl.bufferData(Gl.ARRAY_BUFFER, new Float32Array(ShadowVertices), Gl.DYNAMIC_DRAW);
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
      const PreviousPolygonOffset = Gl.isEnabled(Gl.POLYGON_OFFSET_FILL);

      Gl.enable(Gl.DEPTH_TEST);
      Gl.depthFunc(Gl.LESS);
      Gl.depthMask(false);
      Gl.colorMask(false, false, false, false);
      Gl.disable(Gl.CULL_FACE);
      Gl.enable(Gl.POLYGON_OFFSET_FILL);
      Gl.polygonOffset(2.0, 4.0);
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

      if (!PreviousPolygonOffset) {
        Gl.disable(Gl.POLYGON_OFFSET_FILL);
      }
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
