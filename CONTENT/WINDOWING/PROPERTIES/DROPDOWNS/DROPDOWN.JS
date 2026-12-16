(() => {
  function Create({
    Options,
    Value,
    OnChange = () => {},
    ShowValue = false,
    Placeholder = null,
    AriaLabel = 'Choose FormFactor'
  }) {
    if (!Array.isArray(Options) || Options.length === 0) {
      throw new TypeError('Dropdown options must be a non-empty array');
    }

    const Root = document.createElement('div');
    Root.className = ShowValue ? 'PropertyDropdown HasValueLabel' : 'PropertyDropdown';

    const Toggle = document.createElement('button');
    Toggle.className = 'PropertyDropdownToggle';
    Toggle.type = 'button';
    Toggle.setAttribute('aria-label', AriaLabel);
    Toggle.setAttribute('aria-expanded', 'false');
    Toggle.textContent = ShowValue ? '' : 'V';

    const Menu = document.createElement('div');
    Menu.className = 'PropertyDropdownMenu';
    Menu.hidden = true;
    Menu.setAttribute('role', 'listbox');

    let SelectedValue = null;
    const OptionButtons = new Map();

    function SetValue(NewValue) {
      SelectedValue = Options.includes(NewValue) ? NewValue : null;
      if (ShowValue) {
        Toggle.textContent = SelectedValue ?? Placeholder ?? Options[0];
      }
      for (const [Option, Button] of OptionButtons) {
        const Selected = Option === SelectedValue;
        Button.classList.toggle('IsSelected', Selected);
        Button.setAttribute('aria-selected', String(Selected));
      }
    }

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
      const MaxPopupHeight = 220;
      const ViewportWidth = document.documentElement?.clientWidth || window.innerWidth || 0;
      const ViewportHeight = document.documentElement?.clientHeight || window.innerHeight || 0;
      const Rect = Toggle.getBoundingClientRect();

      const MaxWidth = Math.max(96, ViewportWidth - Margin * 2);
      const MenuWidth = Math.min(Math.max(Menu.offsetWidth || 122, 122), MaxWidth);
      const LeftLimit = Math.max(Margin, ViewportWidth - Margin - MenuWidth);
      const Left = Math.min(Math.max(Margin, Rect.right - MenuWidth), LeftLimit);
      Menu.style.left = `${Math.round(Left)}px`;

      const NeededHeight = Math.min(
        MaxPopupHeight,
        Menu.scrollHeight || Options.length * 28 + 8
      );
      const SpaceBelow = Math.max(0, ViewportHeight - Rect.bottom - Gap - Margin);
      const SpaceAbove = Math.max(0, Rect.top - Gap - Margin);
      const OpenAbove = SpaceAbove >= NeededHeight || SpaceAbove >= SpaceBelow;
      const AvailableHeight = Math.max(48, Math.min(MaxPopupHeight, OpenAbove ? SpaceAbove : SpaceBelow));
      Menu.style.maxHeight = `${Math.floor(AvailableHeight)}px`;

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

    Toggle.addEventListener('click', () => {
      if (Menu.hidden) {
        Open();
      } else {
        Close();
      }
    });

    for (const Option of Options) {
      const Button = document.createElement('button');
      Button.className = 'PropertyDropdownOption';
      Button.type = 'button';
      Button.setAttribute('role', 'option');
      Button.textContent = Option;
      Button.addEventListener('click', () => {
        SetValue(Option);
        Close();
        OnChange(Option);
      });
      OptionButtons.set(Option, Button);
      Menu.append(Button);
    }

    Root.append(Toggle);
    (document.body ?? Root).append(Menu);
    SetValue(Value);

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

    return {
      Element: Root,
      SetValue,
      GetValue: () => SelectedValue,
      SetDisabled(Disabled) {
        Toggle.disabled = Disabled;
        for (const Button of OptionButtons.values()) {
          Button.disabled = Disabled;
        }
        if (Disabled) {
          Close();
        }
      },
      Close
    };
  }

  window.Dropdown = { Create };
})();
