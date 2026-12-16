(() => {
  const Resolution = 1024;
  const VertexShader = `
    attribute vec3 aPosition;
    uniform mat4 uLightViewProjection;
    void main() {
      gl_Position = uLightViewProjection * vec4(aPosition, 1.0);
    }
  `;
  const FragmentShader = `
    precision mediump float;
    void main() {
      gl_FragColor = vec4(1.0);
    }
  `;

  function CompileShader(Gl, Type, Source) {
    const Shader = Gl.createShader(Type);
    if (!Shader) {
      throw new Error('Unable to allocate a shadow-map shader');
    }
    Gl.shaderSource(Shader, Source);
    Gl.compileShader(Shader);
    if (!Gl.getShaderParameter(Shader, Gl.COMPILE_STATUS)) {
      const Message = Gl.getShaderInfoLog(Shader) || 'Unknown shadow shader compilation error';
      Gl.deleteShader(Shader);
      throw new Error(Message);
    }
    return Shader;
  }

  function CreateProgram(Gl) {
    const Program = Gl.createProgram();
    if (!Program) {
      throw new Error('Unable to allocate a shadow-map program');
    }
    const Vertex = CompileShader(Gl, Gl.VERTEX_SHADER, VertexShader);
    const Fragment = CompileShader(Gl, Gl.FRAGMENT_SHADER, FragmentShader);
    Gl.attachShader(Program, Vertex);
    Gl.attachShader(Program, Fragment);
    Gl.linkProgram(Program);
    Gl.deleteShader(Vertex);
    Gl.deleteShader(Fragment);
    if (!Gl.getProgramParameter(Program, Gl.LINK_STATUS)) {
      const Message = Gl.getProgramInfoLog(Program) || 'Unknown shadow program link error';
      Gl.deleteProgram(Program);
      throw new Error(Message);
    }
    return Program;
  }

  function Create(Gl) {
    if (!Gl.getExtension('WEBGL_depth_texture')) {
      return { Enabled: false, Reason: 'WEBGL_depth_texture is not supported' };
    }

    let Framebuffer;
    let DepthTexture;
    let ColorBuffer;
    let Program;
    try {
      Framebuffer = Gl.createFramebuffer();
      DepthTexture = Gl.createTexture();
      ColorBuffer = Gl.createRenderbuffer();
      if (!Framebuffer || !DepthTexture || !ColorBuffer) {
        throw new Error('Unable to allocate shadow-map framebuffer resources');
      }

      Gl.bindTexture(Gl.TEXTURE_2D, DepthTexture);
      Gl.texImage2D(
        Gl.TEXTURE_2D,
        0,
        Gl.DEPTH_COMPONENT,
        Resolution,
        Resolution,
        0,
        Gl.DEPTH_COMPONENT,
        Gl.UNSIGNED_INT,
        null
      );
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.NEAREST);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.NEAREST);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);

      Gl.bindRenderbuffer(Gl.RENDERBUFFER, ColorBuffer);
      Gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.RGBA4, Resolution, Resolution);
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, Framebuffer);
      Gl.framebufferTexture2D(
        Gl.FRAMEBUFFER,
        Gl.DEPTH_ATTACHMENT,
        Gl.TEXTURE_2D,
        DepthTexture,
        0
      );
      Gl.framebufferRenderbuffer(
        Gl.FRAMEBUFFER,
        Gl.COLOR_ATTACHMENT0,
        Gl.RENDERBUFFER,
        ColorBuffer
      );
      const Status = Gl.checkFramebufferStatus(Gl.FRAMEBUFFER);
      if (Status !== Gl.FRAMEBUFFER_COMPLETE) {
        throw new Error(`Shadow-map framebuffer is incomplete (status ${Status})`);
      }
      Program = CreateProgram(Gl);
    } catch (Error) {
      if (Program) Gl.deleteProgram(Program);
      if (ColorBuffer) Gl.deleteRenderbuffer(ColorBuffer);
      if (DepthTexture) Gl.deleteTexture(DepthTexture);
      if (Framebuffer) Gl.deleteFramebuffer(Framebuffer);
      Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
      Gl.bindRenderbuffer(Gl.RENDERBUFFER, null);
      Gl.bindTexture(Gl.TEXTURE_2D, null);
      return {
        Enabled: false,
        Reason: Error instanceof Error ? Error.message : String(Error)
      };
    }

    Gl.bindFramebuffer(Gl.FRAMEBUFFER, null);
    Gl.bindRenderbuffer(Gl.RENDERBUFFER, null);
    Gl.bindTexture(Gl.TEXTURE_2D, null);
    const LightMatrixLocation = Gl.getUniformLocation(Program, 'uLightViewProjection');
    const PositionLocation = Gl.getAttribLocation(Program, 'aPosition');

    return {
      Enabled: true,
      Update(Buffer, Parts, LightViewProjection) {
        const PreviousFramebuffer = Gl.getParameter(Gl.FRAMEBUFFER_BINDING);
        const PreviousViewport = Gl.getParameter(Gl.VIEWPORT);
        const PreviousDepthFunction = Gl.getParameter(Gl.DEPTH_FUNC);
        const PreviousDepthTest = Gl.isEnabled(Gl.DEPTH_TEST);
        const PreviousPolygonOffset = Gl.isEnabled(Gl.POLYGON_OFFSET_FILL);
        const PreviousClearColor = Gl.getParameter(Gl.COLOR_CLEAR_VALUE);
        const PreviousClearDepth = Gl.getParameter(Gl.DEPTH_CLEAR_VALUE);
        try {
          Gl.bindFramebuffer(Gl.FRAMEBUFFER, Framebuffer);
          Gl.viewport(0, 0, Resolution, Resolution);
          Gl.clearColor(1, 1, 1, 1);
          Gl.clearDepth(1);
          Gl.clear(Gl.COLOR_BUFFER_BIT | Gl.DEPTH_BUFFER_BIT);
          Gl.enable(Gl.DEPTH_TEST);
          Gl.depthFunc(Gl.LESS);
          Gl.enable(Gl.POLYGON_OFFSET_FILL);
          Gl.polygonOffset(1.1, 1.1);
          Gl.useProgram(Program);
          Gl.uniformMatrix4fv(LightMatrixLocation, false, LightViewProjection);
          Gl.bindBuffer(Gl.ARRAY_BUFFER, Buffer);
          Gl.enableVertexAttribArray(PositionLocation);
          Gl.vertexAttribPointer(PositionLocation, 3, Gl.FLOAT, false, 36, 0);
          for (const Part of Parts) {
            const Transparency = Number.isFinite(Part.Item?.Transparency) ? Part.Item.Transparency : 0;
            if (Transparency >= 0.6) {
              continue;
            }
            Gl.drawArrays(Gl.TRIANGLES, Part.FirstVertex, Part.VertexCount);
          }
        } finally {
          Gl.disable(Gl.POLYGON_OFFSET_FILL);
          if (PreviousPolygonOffset) Gl.enable(Gl.POLYGON_OFFSET_FILL);
          if (PreviousDepthTest) Gl.enable(Gl.DEPTH_TEST);
          else Gl.disable(Gl.DEPTH_TEST);
          Gl.depthFunc(PreviousDepthFunction);
          Gl.clearColor(...PreviousClearColor);
          Gl.clearDepth(PreviousClearDepth);
          Gl.bindFramebuffer(Gl.FRAMEBUFFER, PreviousFramebuffer);
          Gl.viewport(
            PreviousViewport[0],
            PreviousViewport[1],
            PreviousViewport[2],
            PreviousViewport[3]
          );
        }
      },
      Bind(UniformLocation) {
        Gl.activeTexture(Gl.TEXTURE1);
        Gl.bindTexture(Gl.TEXTURE_2D, DepthTexture);
        Gl.uniform1i(UniformLocation, 1);
      }
    };
  }

  window.ShadowMap = { Create };
})();
