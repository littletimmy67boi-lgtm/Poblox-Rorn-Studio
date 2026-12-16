(() => {
  const TileSize = 128;
  const OuterBorderCutoff = 5;
  const SurfaceConfigs = {
    Studs: { Path: 'CONTENT/TEXTURES/SURFACETYPE/STUDS.PNG', NeutralRgb: 128, Opacity: 0.72 },
    Inlets: { Path: 'CONTENT/TEXTURES/SURFACETYPE/INLETS.PNG', NeutralRgb: 77, Opacity: 0.8 },
    SuperGlue: { Path: 'CONTENT/TEXTURES/SURFACETYPE/SUPERGLUE.PNG', NeutralRgb: 77, Opacity: 0.82 }
  };

  function CreateFallbackTexture(Gl) {
    const Texture = Gl.createTexture();
    Gl.bindTexture(Gl.TEXTURE_2D, Texture);
    Gl.texImage2D(
      Gl.TEXTURE_2D,
      0,
      Gl.RGBA,
      1,
      1,
      0,
      Gl.RGBA,
      Gl.UNSIGNED_BYTE,
      new Uint8Array([128, 128, 128, 0])
    );
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.REPEAT);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.REPEAT);
    return Texture;
  }

  function ProcessSurfaceCanvas(Image, { NeutralRgb, Opacity }) {
    const Canvas = document.createElement('canvas');
    Canvas.width = TileSize;
    Canvas.height = TileSize;
    const Context = Canvas.getContext('2d');
    if (!Context) {
      return Image;
    }

    Context.clearRect(0, 0, TileSize, TileSize);
    Context.drawImage(Image, 0, 0, TileSize, TileSize);
    const ImageData = Context.getImageData(0, 0, TileSize, TileSize);
    const Data = ImageData.data;

    for (let Y = 0; Y < TileSize; Y += 1) {
      const IsOuterY = Y < OuterBorderCutoff || Y >= TileSize - OuterBorderCutoff;
      for (let X = 0; X < TileSize; X += 1) {
        const Index = (Y * TileSize + X) * 4;
        const IsOuterBorder = IsOuterY || X < OuterBorderCutoff || X >= TileSize - OuterBorderCutoff;
        const Alpha = IsOuterBorder ? 0 : Math.round(Data[Index + 3] * Opacity);
        if (Alpha === 0) {
          Data[Index] = NeutralRgb;
          Data[Index + 1] = NeutralRgb;
          Data[Index + 2] = NeutralRgb;
        }
        Data[Index + 3] = Alpha;
      }
    }

    Context.putImageData(ImageData, 0, 0);
    return Canvas;
  }

  function LoadPowerOfTwoTexture(Gl, Config, AnisotropyExt, OnLoaded) {
    const Texture = CreateFallbackTexture(Gl);
    const Image = new window.Image();
    Image.onload = () => {
      const Source = ProcessSurfaceCanvas(Image, Config);
      Gl.bindTexture(Gl.TEXTURE_2D, Texture);
      Gl.pixelStorei(Gl.UNPACK_FLIP_Y_WEBGL, true);
      Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, Gl.RGBA, Gl.UNSIGNED_BYTE, Source);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR_MIPMAP_LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.REPEAT);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.REPEAT);
      if (AnisotropyExt) {
        const MaxAnisotropy = Math.min(
          8,
          Gl.getParameter(AnisotropyExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1
        );
        Gl.texParameterf(Gl.TEXTURE_2D, AnisotropyExt.TEXTURE_MAX_ANISOTROPY_EXT, MaxAnisotropy);
      }
      Gl.generateMipmap(Gl.TEXTURE_2D);
      Gl.bindTexture(Gl.TEXTURE_2D, null);
      OnLoaded?.();
    };
    Image.onerror = () => {
      console.error(`Unable to load surface texture ${Config.Path}.`);
    };
    Image.src = new URL(Config.Path, document.baseURI).href;
    return Texture;
  }

  function LoadFaceTexture(Gl, OnLoaded) {
    const Texture = CreateFallbackTexture(Gl);
    Gl.bindTexture(Gl.TEXTURE_2D, Texture);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
    Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);
    Gl.bindTexture(Gl.TEXTURE_2D, null);

    const Image = new window.Image();
    Image.onload = () => {
      let Source = Image;
      const Canvas = document.createElement('canvas');
      Canvas.width = TileSize;
      Canvas.height = TileSize;
      const Context = Canvas.getContext('2d');
      if (Context) {
        Context.clearRect(0, 0, TileSize, TileSize);
        Context.imageSmoothingEnabled = true;
        Context.imageSmoothingQuality = 'high';
        const MaxDraw = TileSize * 0.68;
        const Aspect = Image.height > 0 ? Image.width / Image.height : 1;
        const DrawHeight = Aspect >= 1 ? MaxDraw / Aspect : MaxDraw;
        const DrawWidth = DrawHeight * Aspect;
        const DrawX = (TileSize - DrawWidth) * 0.5;
        const DrawY = (TileSize - DrawHeight) * 0.5;
        Context.drawImage(Image, DrawX, DrawY, DrawWidth, DrawHeight);
        Source = Canvas;
      }

      Gl.bindTexture(Gl.TEXTURE_2D, Texture);
      Gl.pixelStorei(Gl.UNPACK_FLIP_Y_WEBGL, true);
      Gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA, Gl.RGBA, Gl.UNSIGNED_BYTE, Source);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR_MIPMAP_LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP_TO_EDGE);
      Gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP_TO_EDGE);
      Gl.generateMipmap(Gl.TEXTURE_2D);
      Gl.bindTexture(Gl.TEXTURE_2D, null);
      OnLoaded?.();
    };
    Image.onerror = () => {
      console.error('Unable to load face texture CONTENT/TEXTURES/FACE.PNG.');
    };
    Image.src = new URL('CONTENT/TEXTURES/FACE.PNG', document.baseURI).href;
    return Texture;
  }

  function LoadSurfaceTextures(Gl, OnLoaded) {
    const AnisotropyExt =
      Gl.getExtension('EXT_texture_filter_anisotropic') ||
      Gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      Gl.getExtension('MOZ_EXT_texture_filter_anisotropic');

    return {
      Studs: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.Studs, AnisotropyExt, OnLoaded),
      Inlets: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.Inlets, AnisotropyExt, OnLoaded),
      SuperGlue: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.SuperGlue, AnisotropyExt, OnLoaded),
      Smile: LoadFaceTexture(Gl, OnLoaded)
    };
  }

  window.ImageLoader = { LoadSurfaceTextures };
})();
