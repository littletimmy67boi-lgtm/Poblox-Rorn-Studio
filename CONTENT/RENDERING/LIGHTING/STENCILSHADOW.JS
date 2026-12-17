(() => {
  const ExtrudeDistance = 300;
  const SurfaceBias = 0.005;
  const NormalInset = 0.001;
  const SeamExpand = 0.052;
  const CornerExpand = 0.045;
  const TouchTolerance = 0.085;
  const OverlapThreshold = 0.02;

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

  function ComputeWorldHalf(Size, Matrix) {
    const Hx = Size[0] * 0.5;
    const Hy = Size[1] * 0.5;
    const Hz = Size[2] * 0.5;
    return [
      Math.abs(Matrix[0]) * Hx + Math.abs(Matrix[1]) * Hy + Math.abs(Matrix[2]) * Hz,
      Math.abs(Matrix[3]) * Hx + Math.abs(Matrix[4]) * Hy + Math.abs(Matrix[5]) * Hz,
      Math.abs(Matrix[6]) * Hx + Math.abs(Matrix[7]) * Hy + Math.abs(Matrix[8]) * Hz
    ];
  }

  // Skip seam/corner expansion for oversized parts so a large dragged part never
  // over-expands shadow volume geometry into neighboring surfaces and causes stencil flips.
  function IsLargePart(Entry) {
    const [Hx, Hy, Hz] = Entry.Half;
    return Math.max(Hx * 2, Hy * 2, Hz * 2) > 32;
  }

  function ComputeSeamAdjustments(OpaqueEntries) {
    const Count = OpaqueEntries.length;
    for (let I = 0; I < Count; I += 1) {
      const A = OpaqueEntries[I];
      if ((A.Shape !== 'Block' && A.Shape !== 'Wedge') || IsLargePart(A)) {
        continue;
      }
      const Ma = A.Matrix;
      const CoveredBits = [0, 0, 0, 0, 0, 0];
      const MaxDepth = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];

      for (let J = 0; J < Count; J += 1) {
        if (I === J) {
          continue;
        }
        const B = OpaqueEntries[J];
        if (
          Math.abs(A.Pos[0] - B.Pos[0]) > A.WorldHalf[0] + B.WorldHalf[0] + TouchTolerance ||
          Math.abs(A.Pos[1] - B.Pos[1]) > A.WorldHalf[1] + B.WorldHalf[1] + TouchTolerance ||
          Math.abs(A.Pos[2] - B.Pos[2]) > A.WorldHalf[2] + B.WorldHalf[2] + TouchTolerance
        ) {
          continue;
        }

        const Dx = B.Pos[0] - A.Pos[0];
        const Dy = B.Pos[1] - A.Pos[1];
        const Dz = B.Pos[2] - A.Pos[2];
        const Rel = [
          Ma[0] * Dx + Ma[3] * Dy + Ma[6] * Dz,
          Ma[1] * Dx + Ma[4] * Dy + Ma[7] * Dz,
          Ma[2] * Dx + Ma[5] * Dy + Ma[8] * Dz
        ];
        const Mb = B.Matrix;
        const BMin = [0, 0, 0];
        const BMax = [0, 0, 0];
        for (let K = 0; K < 3; K += 1) {
          const R0 = Ma[K] * Mb[0] + Ma[3 + K] * Mb[3] + Ma[6 + K] * Mb[6];
          const R1 = Ma[K] * Mb[1] + Ma[3 + K] * Mb[4] + Ma[6 + K] * Mb[7];
          const R2 = Ma[K] * Mb[2] + Ma[3 + K] * Mb[5] + Ma[6 + K] * Mb[8];
          const HInA = Math.abs(R0) * B.Half[0] + Math.abs(R1) * B.Half[1] + Math.abs(R2) * B.Half[2];
          BMin[K] = Rel[K] - HInA;
          BMax[K] = Rel[K] + HInA;
        }

        let HadFaceTouch = false;
        const OverlapAxis = [0, 0, 0];
        for (let K = 0; K < 3; K += 1) {
          OverlapAxis[K] = Math.min(A.Half[K], BMax[K]) - Math.max(-A.Half[K], BMin[K]);
        }

        for (let Axis = 0; Axis < 3; Axis += 1) {
          const U = (Axis + 1) % 3;
          const V = (Axis + 2) % 3;
          if (OverlapAxis[U] <= OverlapThreshold || OverlapAxis[V] <= OverlapThreshold) {
            continue;
          }
          const Cu = Math.max(0, A.Half[U] - 0.055);
          const Cv = Math.max(0, A.Half[V] - 0.055);
          const Corners = [[-Cu, -Cv], [Cu, -Cv], [Cu, Cv], [-Cu, Cv]];

          for (let Side = 0; Side < 2; Side += 1) {
            const Sign = Side === 0 ? -1 : 1;
            const FaceCoord = Sign * A.Half[Axis];
            if (BMin[Axis] > FaceCoord + TouchTolerance || BMax[Axis] < FaceCoord - TouchTolerance) {
              continue;
            }
            HadFaceTouch = true;
            const Slot = Axis * 2 + Side;
            const NeighborThickness = BMax[Axis] - BMin[Axis];
            MaxDepth[Slot] = Math.min(MaxDepth[Slot], Math.max(0, NeighborThickness * 0.45));
            let Bit = 1;
            for (const [Pu, Pv] of Corners) {
              if (Pu >= BMin[U] - 0.01 && Pu <= BMax[U] + 0.01 &&
                Pv >= BMin[V] - 0.01 && Pv <= BMax[V] + 0.01) {
                CoveredBits[Slot] |= Bit;
              }
              Bit <<= 1;
            }
          }
        }

        if (!HadFaceTouch) {
          let OverlapCount = 0;
          let EdgeAxes = [];
          for (let K = 0; K < 3; K += 1) {
            if (OverlapAxis[K] > OverlapThreshold) {
              OverlapCount += 1;
            } else if (
              (BMin[K] <= -A.Half[K] + TouchTolerance && BMax[K] >= -A.Half[K] - TouchTolerance) ||
              (BMin[K] <= A.Half[K] + TouchTolerance && BMax[K] >= A.Half[K] - TouchTolerance)
            ) {
              EdgeAxes.push(K);
            }
          }
          if (OverlapCount === 1 && EdgeAxes.length === 2) {
            if (!A.CornerContacts) {
              A.CornerContacts = [];
            }
            A.CornerContacts.push({
              Min: [BMin[0] - TouchTolerance, BMin[1] - TouchTolerance, BMin[2] - TouchTolerance],
              Max: [BMax[0] + TouchTolerance, BMax[1] + TouchTolerance, BMax[2] + TouchTolerance],
              Center: Rel,
              Axes: EdgeAxes
            });
          }
        }
      }

      for (let Slot = 0; Slot < 6; Slot += 1) {
        if (CoveredBits[Slot] === 15) {
          A.FaceExpand[Slot] = Math.min(SeamExpand, MaxDepth[Slot]);
        }
      }
    }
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

      const OpaqueEntries = [];
      for (const Part of Parts) {
        const Item = Part.Item;
        const Transparency = Number.isFinite(Item?.Transparency) ? Item.Transparency : 0;
        if (Transparency >= 0.6) {
          continue;
        }
        const Geometry = Part.Geometry;
        if (!Geometry || !Geometry.Vertices || !Geometry.Faces) {
          continue;
        }
        const Matrix = window.PartGeometry.GetRotationMatrix(Item.Rotation);
        OpaqueEntries.push({
          Part,
          Item,
          Shape: Item.Shape || 'Block',
          Geometry,
          Matrix,
          Pos: Item.Position,
          Half: [Item.Size[0] * 0.5, Item.Size[1] * 0.5, Item.Size[2] * 0.5],
          WorldHalf: ComputeWorldHalf(Item.Size, Matrix),
          FaceExpand: [0, 0, 0, 0, 0, 0],
          CornerContacts: null
        });
      }

      ComputeSeamAdjustments(OpaqueEntries);

      for (const Entry of OpaqueEntries) {
        const { Item, Shape, Geometry, Matrix, Half, FaceExpand, CornerContacts } = Entry;
        const Hull = GetClosedShadowHull(Item, Geometry);
        const MinHalf = Math.min(Half[0], Half[1], Half[2]);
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
        const SupportsFaceExpand = (Shape === 'Block' || Shape === 'Wedge') && !IsLargePart(Entry);

        for (let Index = 0; Index < HullVertCount; Index += 1) {
          const V = Hull.Vertices[Index];
          const N = Hull.Normals[Index];
          let Ix = V[0] - N[0] * Inset;
          let Iy = V[1] - N[1] * Inset;
          let Iz = V[2] - N[2] * Inset;

          if (SupportsFaceExpand) {
            if (V[0] <= -Half[0] + 0.002 && FaceExpand[0] > 0) {
              Ix -= FaceExpand[0];
            } else if (V[0] >= Half[0] - 0.002 && FaceExpand[1] > 0) {
              Ix += FaceExpand[1];
            }
            if (V[1] <= -Half[1] + 0.002 && FaceExpand[2] > 0) {
              Iy -= FaceExpand[2];
            } else if (V[1] >= Half[1] - 0.002 && FaceExpand[3] > 0) {
              Iy += FaceExpand[3];
            }
            if (V[2] <= -Half[2] + 0.002 && FaceExpand[4] > 0) {
              Iz -= FaceExpand[4];
            } else if (V[2] >= Half[2] - 0.002 && FaceExpand[5] > 0) {
              Iz += FaceExpand[5];
            }

            if (CornerContacts) {
              for (const Contact of CornerContacts) {
                if (V[0] >= Contact.Min[0] && V[0] <= Contact.Max[0] &&
                  V[1] >= Contact.Min[1] && V[1] <= Contact.Max[1] &&
                  V[2] >= Contact.Min[2] && V[2] <= Contact.Max[2]) {
                  for (const EdgeAxis of Contact.Axes) {
                    const PushDir = Contact.Center[EdgeAxis] >= V[EdgeAxis] ? 1 : -1;
                    if (EdgeAxis === 0) Ix += PushDir * CornerExpand;
                    else if (EdgeAxis === 1) Iy += PushDir * CornerExpand;
                    else Iz += PushDir * CornerExpand;
                  }
                  break;
                }
              }
            }
          }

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
