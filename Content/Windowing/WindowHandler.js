(() => {
  const FormatClasses = {
    Explorer: 'WindowExplorer',
    Properties: 'WindowProperties',
    List: 'WindowList'
  };
  const Docks = new Map();

  function GetDock(Side) {
    let Dock = Docks.get(Side);
    if (!Dock || !Dock.isConnected) {
      Dock = document.createElement('div');
      Dock.className = `WindowDock WindowDock${Side === 'left' ? 'Left' : 'Right'}`;
      const Shell = document.querySelector('.StudioShell');
      if (!Shell) {
        throw new Error('The studio shell is required to load windows');
      }
      Shell.append(Dock);
      Docks.set(Side, Dock);
    }
    return Dock;
  }

  function ToCssSize(Size) {
    return typeof Size === 'number' ? `${Size}px` : String(Size);
  }

  function LoadWindow({
    Format = 'Explorer',
    Title = Format,
    Content = '',
    Width,
    Height,
    Side = Format === 'List' ? 'left' : 'right'
  } = {}) {
    const FormatClass = FormatClasses[Format];
    if (!FormatClass) {
      throw new Error(`Unknown window format: ${Format}`);
    }

    const Element = document.createElement('section');
    Element.classList.add('Window', FormatClass);

    const Header = document.createElement('header');
    Header.className = 'WindowHeader';

    const TitleElement = document.createElement('h2');
    TitleElement.className = 'WindowTitle';

    const CloseButton = document.createElement('button');
    CloseButton.className = 'WindowClose';
    CloseButton.type = 'button';
    CloseButton.setAttribute('aria-label', 'Close window');
    CloseButton.textContent = 'X';

    const ContentElement = document.createElement('div');
    ContentElement.className = 'WindowContent';

    Header.append(TitleElement, CloseButton);
    Element.append(Header, ContentElement);
    GetDock(Side).append(Element);

    function SetTitle(Value) {
      const Text = String(Value);
      TitleElement.textContent = Text;
      ContentElement.setAttribute('aria-label', `${Text} content`);
    }

    function SetContent(Value) {
      ContentElement.replaceChildren();
      if (Value instanceof document.defaultView.Node) {
        ContentElement.append(Value);
      } else if (Value !== null && Value !== undefined) {
        ContentElement.textContent = String(Value);
      }
    }

    function SetSize({ Width: NewWidth, Height: NewHeight } = {}) {
      if (NewWidth !== undefined) {
        Element.style.width = NewWidth === null ? '' : ToCssSize(NewWidth);
      }
      if (NewHeight !== undefined) {
        if (NewHeight === null) {
          Element.style.height = '';
          Element.style.flex = '';
        } else {
          Element.style.height = ToCssSize(NewHeight);
          Element.style.flex = '0 0 auto';
        }
      }
    }

    SetTitle(Title);
    SetContent(Content);
    SetSize({ Width, Height });

    return { Element, SetTitle, SetContent, SetSize };
  }

  function LoadWindows(Configs) {
    if (!Array.isArray(Configs)) {
      throw new TypeError('Window configurations must be an array');
    }
    return Configs.map((Config) => LoadWindow(Config));
  }

  window.WindowHandler = { LoadWindow, LoadWindows };

  document.addEventListener('DOMContentLoaded', () => {
    window.Toolbar.Load();
    window.Stats?.Load();

    const [ExplorerWin, PropertiesWin] = LoadWindows([
      { Format: 'Explorer', Title: 'Explorer' },
      { Format: 'Properties', Title: 'Properties' }
    ]);
    const [AddPartsWin] = LoadWindows([
      { Format: 'List', Title: 'Add Parts', Side: 'left' }
    ]);

    window.Properties.Load(PropertiesWin).catch((Err) => {
      console.error('Unable to initialize Properties.', Err);
      const Message = document.createElement('p');
      Message.className = 'ExplorerError';
      Message.textContent = `Unable to load properties: ${
        Err instanceof Error ? Err.message : String(Err)
      }`;
      PropertiesWin.SetContent(Message);
    });
    window.AddParts.Load(AddPartsWin);
    window.Explorer.Load(ExplorerWin).catch((Err) => {
      console.error('Unable to initialize Explorer.', Err);
    });
    window.NerdMode?.Init();
  }, { once: true });
})();
