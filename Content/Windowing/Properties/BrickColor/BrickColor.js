(() => {
  const Default = 'Industrial Gray';
  let Colors;

  async function LoadColors() {
    let Data;
    if (typeof window.PlaceBridge?.LoadBrickColors === 'function') {
      Data = await window.PlaceBridge.LoadBrickColors();
    } else {
      const Response = await fetch(new URL('Content/Windowing/Properties/BrickColor/BrickColor.json', document.baseURI));
      if (!Response.ok) {
        throw new Error(`BrickColor data request failed with status ${Response.status}`);
      }
      Data = await Response.json();
    }

    if (!Data || typeof Data !== 'object' || Array.isArray(Data)) {
      throw new TypeError('BrickColor.json must contain a color object');
    }
    for (const [Name, RGB] of Object.entries(Data)) {
      if (!Name || !Array.isArray(RGB) || RGB.length !== 3 ||
        RGB.some((Value) => !Number.isInteger(Value) || Value < 0 || Value > 255)) {
        throw new TypeError(`BrickColor "${Name}" must contain three RGB integers`);
      }
    }
    if (!Object.hasOwn(Data, Default)) {
      throw new TypeError(`BrickColor.json must define "${Default}"`);
    }

    Colors = Data;
    return Colors;
  }

  const Ready = LoadColors();

  function Has(Name) {
    return typeof Name === 'string' && Object.hasOwn(Colors ?? {}, Name);
  }

  function GetRGB(Name = Default) {
    if (!Colors) {
      throw new Error('BrickColor data has not loaded');
    }
    const RGB = Colors[Name];
    if (!RGB) {
      throw new RangeError(`Unknown BrickColor: ${Name}`);
    }
    return RGB.map((Value) => Value / 255);
  }

  function Create({ Value = Default, OnChange = () => {} } = {}) {
    if (!Colors) {
      throw new Error('BrickColor data has not loaded');
    }

    const Root = document.createElement('div');
    Root.className = 'BrickColorPicker';

    const Toggle = document.createElement('button');
    Toggle.className = 'BrickColorValue';
    Toggle.type = 'button';
    Toggle.setAttribute('aria-label', 'Choose BrickColor');
    Toggle.setAttribute('aria-haspopup', 'listbox');
    Toggle.setAttribute('aria-expanded', 'false');

    const Swatch = document.createElement('button');
    Swatch.className = 'BrickColorSwatch';
    Swatch.type = 'button';

    const Menu = document.createElement('div');
    Menu.className = 'BrickColorMenu';
    Menu.hidden = true;
    Menu.setAttribute('role', 'listbox');
    Menu.setAttribute('aria-label', 'BrickColor colors');

    let SelectedValue;
    const Options = new Map();

    function Close() {
      Root.classList.remove('IsOpen');
      Toggle.setAttribute('aria-expanded', 'false');
      Menu.hidden = true;
    }

    function PositionMenu() {
      if (Menu.hidden) {
        return;
      }
      if (!Root.isConnected) {
        Close();
        return;
      }

      const Margin = 6;
      const Gap = 2;
      const FixedPopupHeight = 206;
      const ViewportWidth = document.documentElement?.clientWidth || window.innerWidth || 0;
      const ViewportHeight = document.documentElement?.clientHeight || window.innerHeight || 0;
      const Rect = Root.getBoundingClientRect();

      const MaxWidth = Math.max(120, ViewportWidth - Margin * 2);
      const DesiredWidth = ViewportWidth > 0
        ? Math.min(Math.max(Rect.width || 220, 220), 260, MaxWidth)
        : 260;
      Menu.style.width = `${Math.round(DesiredWidth)}px`;

      const SpaceBelow = Math.max(0, ViewportHeight - Rect.bottom - Gap - Margin);
      const SpaceAbove = Math.max(0, Rect.top - Gap - Margin);
      const OpenAbove = SpaceBelow < FixedPopupHeight && SpaceAbove > SpaceBelow;
      const AvailableHeight = Math.max(48, Math.min(FixedPopupHeight, OpenAbove ? SpaceAbove : SpaceBelow));
      Menu.style.maxHeight = `${Math.floor(AvailableHeight)}px`;

      const LeftLimit = Math.max(Margin, ViewportWidth - Margin - DesiredWidth);
      const Left = Math.min(Math.max(Margin, Rect.left), LeftLimit);
      Menu.style.left = `${Math.round(Left)}px`;

      if (OpenAbove) {
        const Bottom = Math.max(Margin, ViewportHeight - Rect.top + Gap);
        Menu.style.top = 'auto';
        Menu.style.bottom = `${Math.round(Bottom)}px`;
      } else {
        const Top = Math.min(
          Math.max(Margin, Rect.bottom + Gap),
          Math.max(Margin, ViewportHeight - Margin - 48)
        );
        Menu.style.bottom = 'auto';
        Menu.style.top = `${Math.round(Top)}px`;
      }
    }

    function Open() {
      Root.classList.add('IsOpen');
      Toggle.setAttribute('aria-expanded', 'true');
      Menu.hidden = false;
      PositionMenu();
    }

    function SetValue(NewValue) {
      if (NewValue === null) {
        SelectedValue = null;
        Toggle.textContent = '';
        Swatch.style.backgroundColor = 'transparent';
        Swatch.setAttribute('aria-label', 'Mixed colors');
        for (const Button of Options.values()) {
          Button.classList.remove('IsSelected');
          Button.setAttribute('aria-selected', 'false');
        }
        return;
      }
      if (!Has(NewValue)) {
        throw new RangeError(`Unknown BrickColor: ${NewValue}`);
      }
      SelectedValue = NewValue;
      Toggle.textContent = NewValue;
      Swatch.style.backgroundColor = `rgb(${Colors[NewValue].join(', ')})`;
      Swatch.setAttribute('aria-label', `${NewValue} color`);
      for (const [Name, Button] of Options) {
        const Selected = Name === SelectedValue;
        Button.classList.toggle('IsSelected', Selected);
        Button.setAttribute('aria-selected', String(Selected));
      }
    }

    Toggle.addEventListener('click', () => {
      if (Menu.hidden) {
        Open();
      } else {
        Close();
      }
    });
    Swatch.addEventListener('click', () => Toggle.click());

    for (const [Name, RGB] of Object.entries(Colors)) {
      const Button = document.createElement('button');
      Button.className = 'BrickColorOption';
      Button.type = 'button';
      Button.setAttribute('role', 'option');
      Button.setAttribute('aria-label', Name);
      Button.title = Name;
      Button.style.backgroundColor = `rgb(${RGB.join(', ')})`;
      Button.addEventListener('click', () => {
        SetValue(Name);
        Close();
        OnChange(Name);
      });
      Options.set(Name, Button);
      Menu.append(Button);
    }

    document.addEventListener('click', (Event) => {
      if (!Root.contains(Event.target) && !Menu.contains(Event.target)) {
        Close();
      }
    });
    window.addEventListener('resize', PositionMenu);
    document.addEventListener('scroll', (Event) => {
      if (Event.target === Menu || (Event.target instanceof Node && Menu.contains(Event.target))) {
        return;
      }
      PositionMenu();
    }, true);

    Root.append(Toggle, Swatch);
    (document.body ?? Root).append(Menu);
    SetValue(Value);

    return {
      Element: Root,
      SetValue,
      GetValue: () => SelectedValue,
      SetDisabled(Disabled) {
        Toggle.disabled = Disabled;
        Swatch.disabled = Disabled;
        for (const Button of Options.values()) {
          Button.disabled = Disabled;
        }
        if (Disabled) {
          Close();
        }
      }
    };
  }

  window.BrickColor = { Default, Ready, Has, GetRGB, Create };
})();