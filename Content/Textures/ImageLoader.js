(() => {
  const TileSize = 128;
  const OuterBorderCutoff = 5;
  const SurfaceConfigs = {
    Studs: { Path: 'Content/Textures/SurfaceType/Studs.png', NeutralRgb: 128, Opacity: 0.34 },
    Inlets: { Path: 'Content/Textures/SurfaceType/Inlets.png', NeutralRgb: 77, Opacity: 0.34 },
    SuperGlue: { Path: 'Content/Textures/SurfaceType/SuperGlue.png', NeutralRgb: 77, Opacity: 0.36 }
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

  function LoadSurfaceTextures(Gl, OnLoaded) {
    const AnisotropyExt =
      Gl.getExtension('EXT_texture_filter_anisotropic') ||
      Gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      Gl.getExtension('MOZ_EXT_texture_filter_anisotropic');

    return {
      Studs: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.Studs, AnisotropyExt, OnLoaded),
      Inlets: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.Inlets, AnisotropyExt, OnLoaded),
      SuperGlue: LoadPowerOfTwoTexture(Gl, SurfaceConfigs.SuperGlue, AnisotropyExt, OnLoaded)
    };
  }

  window.ImageLoader = { LoadSurfaceTextures };
})();
