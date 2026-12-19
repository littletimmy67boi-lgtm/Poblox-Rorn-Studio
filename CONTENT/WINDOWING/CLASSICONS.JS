(() => {
  const SvgNs = 'http://www.w3.org/2000/svg';

  function El(Tag, Attrs = {}) {
    const Node = document.createElementNS(SvgNs, Tag);
    for (const [Key, Value] of Object.entries(Attrs)) {
      Node.setAttribute(Key, String(Value));
    }
    return Node;
  }

  function Rect(X, Y, W, H, Fill) {
    return El('rect', { x: X, y: Y, width: W, height: H, fill: Fill });
  }

  function MakeSvg() {
    return El('svg', {
      viewBox: '0 0 16 16',
      width: '16',
      height: '16',
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true',
      focusable: 'false'
    });
  }

  const MaskIconKeys = new Set([
    'Game',
    'Workspace',
    'Lighting',
    'Block',
    'Ball',
    'Cylinder',
    'Wedge',
    'Snap',
    'Glue',
    'RotateV',
    'RotateM',
    'Players',
    'PlayerModel',
    'Flag',
    'Image2D',
    'Seat',
    'LinearBodyVelocity',
    'AngularBodyVelocity',
    'DCamera'
  ]);

  const Builders = {
    GameFolder() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(2, 2, 5, 2, '#8a6513'),
        Rect(1, 4, 14, 10, '#8a6513'),
        Rect(2, 3, 4, 2, '#f3c64f'),
        Rect(2, 5, 12, 8, '#f3c64f'),
        Rect(2, 5, 12, 1, '#a87d1a'),
        Rect(2, 6, 12, 1, '#ffe28a')
      );
      return Svg;
    },

    Model() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(1, 3, 7, 7, '#1f4d8a'),
        Rect(2, 4, 5, 5, '#4b8fe2'),
        Rect(2, 4, 5, 2, '#80b6f5'),
        Rect(8, 2, 7, 7, '#236132'),
        Rect(9, 3, 5, 5, '#52b86a'),
        Rect(9, 3, 5, 2, '#86de99'),
        Rect(4, 8, 8, 7, '#7d211f'),
        Rect(5, 9, 6, 5, '#d9534f'),
        Rect(5, 9, 6, 2, '#ef8784')
      );
      return Svg;
    },

    PlayerCharacterController() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(2, 3, 12, 10, '#374151'),
        Rect(3, 4, 10, 8, '#6b7280'),
        Rect(4, 6, 4, 4, '#1f2937'),
        Rect(5, 6, 2, 4, '#e5e7eb'),
        Rect(4, 7, 4, 2, '#e5e7eb'),
        Rect(10, 6, 2, 2, '#f59e0b'),
        Rect(10, 9, 2, 2, '#22c55e')
      );
      return Svg;
    }
  };

  function HasIcon(Key) {
    return MaskIconKeys.has(Key) || Object.hasOwn(Builders, Key);
  }

  function GetIconKey(ItemOrType) {
    if (typeof ItemOrType === 'string') {
      return HasIcon(ItemOrType) ? ItemOrType : 'Block';
    }
    if (!ItemOrType || typeof ItemOrType !== 'object') {
      return 'Block';
    }
    if (ItemOrType.Id === 'Game' || ItemOrType.ClassName === 'Game') {
      return 'Game';
    }
    if (ItemOrType.Id === 'Workspace' || ItemOrType.ClassName === 'Workspace') {
      return 'Workspace';
    }
    if (ItemOrType.Id === 'Lighting' || ItemOrType.ClassName === 'Lighting') {
      return 'Lighting';
    }
    if (ItemOrType.Id === 'Players') {
      return 'Players';
    }
    if (ItemOrType.ClassName === 'PlayerModel') {
      return 'PlayerModel';
    }
    if (ItemOrType.ClassName === 'PlayerCharacterController') {
      return 'PlayerCharacterController';
    }
    if (ItemOrType.ClassName === 'Model') {
      return 'Model';
    }
    if (ItemOrType.ClassName === 'GameFolder') {
      return 'GameFolder';
    }
    if (ItemOrType.ClassName === 'BasePart') {
      return HasIcon(ItemOrType.Shape) ? ItemOrType.Shape : 'Block';
    }
    if (ItemOrType.ClassName === 'SpawnLocation') {
      return 'Block';
    }
    if (HasIcon(ItemOrType.ClassName)) {
      return ItemOrType.ClassName;
    }
    return 'Block';
  }

  function Create(ItemOrType) {
    const Key = GetIconKey(ItemOrType);
    const Wrapper = document.createElement('span');
    Wrapper.className = 'StudioIcon';
    Wrapper.dataset.icon = Key;
    Wrapper.setAttribute('aria-hidden', 'true');
    if (MaskIconKeys.has(Key)) {
      Wrapper.classList.add('StudioMaskIcon');
    } else {
      Wrapper.append((Builders[Key] || Builders.GameFolder)());
    }
    return Wrapper;
  }

  window.ClassIcons = { Create, GetIconKey };
})();
