(() => {
  const MaxCursorSize = 32;
  let GlueCursorDataUrl = null;
  let StyleElement = null;
  let ActiveMode = null;

  function GetOpaqueBounds(Context, Width, Height) {
    const Data = Context.getImageData(0, 0, Width, Height).data;
    let MinX = Width;
    let MinY = Height;
    let MaxX = -1;
    let MaxY = -1;
    for (let Y = 0; Y < Height; Y += 1) {
      for (let X = 0; X < Width; X += 1) {
        if (Data[(Y * Width + X) * 4 + 3] > 8) {
          MinX = Math.min(MinX, X);
          MinY = Math.min(MinY, Y);
          MaxX = Math.max(MaxX, X);
          MaxY = Math.max(MaxY, Y);
        }
      }
    }
    if (MaxX < MinX || MaxY < MinY) {
      return { X: 0, Y: 0, Width, Height };
    }
    return { X: MinX, Y: MinY, Width: MaxX - MinX + 1, Height: MaxY - MinY + 1 };
  }

  function LoadGlueCursor() {
    if (GlueCursorDataUrl) {
      return Promise.resolve(GlueCursorDataUrl);
    }
    return new Promise((Resolve) => {
      const Image = new window.Image();
      Image.onload = () => {
        const SourceCanvas = document.createElement('canvas');
        SourceCanvas.width = Image.naturalWidth || Image.width;
        SourceCanvas.height = Image.naturalHeight || Image.height;
        const SourceContext = SourceCanvas.getContext('2d');
        if (!SourceContext) {
          Resolve(null);
          return;
        }
        SourceContext.clearRect(0, 0, SourceCanvas.width, SourceCanvas.height);
        SourceContext.drawImage(Image, 0, 0);
        const Bounds = GetOpaqueBounds(SourceContext, SourceCanvas.width, SourceCanvas.height);
        const Scale = Math.min(1, MaxCursorSize / Math.max(Bounds.Width, Bounds.Height));
        const TargetWidth = Math.max(1, Math.round(Bounds.Width * Scale));
        const TargetHeight = Math.max(1, Math.round(Bounds.Height * Scale));

        const Canvas = document.createElement('canvas');
        Canvas.width = TargetWidth;
        Canvas.height = TargetHeight;
        const Context = Canvas.getContext('2d');
        if (Context) {
          Context.clearRect(0, 0, TargetWidth, TargetHeight);
          Context.drawImage(
            SourceCanvas,
            Bounds.X,
            Bounds.Y,
            Bounds.Width,
            Bounds.Height,
            0,
            0,
            TargetWidth,
            TargetHeight
          );
          GlueCursorDataUrl = Canvas.toDataURL('image/png');
        }
        Resolve(GlueCursorDataUrl);
      };
      Image.onerror = () => {
        console.error('Unable to load Content/Cursor/GlueCursor.png.');
        Resolve(null);
      };
      Image.src = new URL('Content/Cursor/GlueCursor.png', document.baseURI).href;
    });
  }

  function EnsureStyle(DataUrl) {
    if (!StyleElement) {
      StyleElement = document.createElement('style');
      document.head.append(StyleElement);
    }
    StyleElement.textContent = DataUrl
      ? `body.GlueCursorActive, body.GlueCursorActive * { cursor: url("${DataUrl}") 0 0, crosshair !important; }`
      : 'body.GlueCursorActive, body.GlueCursorActive * { cursor: crosshair !important; }';
  }

  async function SetMode(Mode) {
    ActiveMode = Mode || null;
    if (ActiveMode === 'Glue') {
      const Url = await LoadGlueCursor();
      if (ActiveMode !== 'Glue') {
        return;
      }
      EnsureStyle(Url);
      document.body.classList.add('GlueCursorActive');
    } else {
      document.body.classList.remove('GlueCursorActive');
    }
  }

  window.CustomCursor = {
    SetMode,
    GetMode: () => ActiveMode
  };
})();
