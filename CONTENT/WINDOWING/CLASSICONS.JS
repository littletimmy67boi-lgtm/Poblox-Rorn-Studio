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

  const Builders = {
    Game() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 1, 6, 14, '#1f4f8a'),
        Rect(3, 2, 10, 12, '#1f4f8a'),
        Rect(2, 3, 12, 10, '#1f4f8a'),
        Rect(1, 5, 14, 6, '#1f4f8a'),
        Rect(5, 2, 6, 12, '#4f96e8'),
        Rect(3, 3, 10, 10, '#4f96e8'),
        Rect(2, 5, 12, 6, '#4f96e8'),
        Rect(6, 3, 1, 10, '#dceeff'),
        Rect(9, 3, 1, 10, '#dceeff'),
        Rect(2, 7, 12, 1, '#dceeff'),
        Rect(4, 4, 8, 1, '#dceeff'),
        Rect(4, 11, 8, 1, '#dceeff')
      );
      return Svg;
    },

    Workspace() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 1, 6, 14, '#285e22'),
        Rect(3, 2, 10, 12, '#285e22'),
        Rect(2, 3, 12, 10, '#285e22'),
        Rect(1, 5, 14, 6, '#285e22'),
        Rect(5, 2, 6, 12, '#5bb450'),
        Rect(3, 3, 10, 10, '#5bb450'),
        Rect(2, 5, 12, 6, '#5bb450'),
        Rect(4, 4, 4, 3, '#9de07c'),
        Rect(8, 7, 4, 4, '#9de07c'),
        Rect(5, 9, 2, 3, '#9de07c'),
        Rect(2, 7, 12, 1, '#e8f7e4')
      );
      return Svg;
    },

    Lighting() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(7, 1, 2, 2, '#b87700'),
        Rect(7, 13, 2, 2, '#b87700'),
        Rect(1, 7, 2, 2, '#b87700'),
        Rect(13, 7, 2, 2, '#b87700'),
        Rect(3, 3, 2, 2, '#b87700'),
        Rect(11, 3, 2, 2, '#b87700'),
        Rect(3, 11, 2, 2, '#b87700'),
        Rect(11, 11, 2, 2, '#b87700'),
        Rect(5, 4, 6, 8, '#9c6500'),
        Rect(4, 5, 8, 6, '#9c6500'),
        Rect(5, 5, 6, 6, '#ffd43b'),
        Rect(6, 6, 2, 2, '#fff3b0')
      );
      return Svg;
    },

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

    Block() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(6, 1, 4, 1, '#4a515c'),
        Rect(4, 2, 8, 2, '#4a515c'),
        Rect(2, 3, 12, 10, '#4a515c'),
        Rect(4, 12, 8, 2, '#4a515c'),
        Rect(6, 14, 4, 1, '#4a515c'),
        Rect(6, 2, 4, 1, '#dce2eb'),
        Rect(4, 3, 8, 2, '#dce2eb'),
        Rect(3, 5, 10, 1, '#dce2eb'),
        Rect(6, 6, 4, 1, '#dce2eb'),
        Rect(3, 6, 3, 5, '#aeb6c2'),
        Rect(5, 7, 3, 6, '#aeb6c2'),
        Rect(6, 12, 2, 2, '#aeb6c2'),
        Rect(10, 6, 3, 5, '#848e9e'),
        Rect(8, 7, 3, 6, '#848e9e'),
        Rect(8, 12, 2, 2, '#848e9e')
      );
      return Svg;
    },

    Ball() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 1, 6, 14, '#3c5778'),
        Rect(3, 2, 10, 12, '#3c5778'),
        Rect(2, 3, 12, 10, '#3c5778'),
        Rect(1, 5, 14, 6, '#3c5778'),
        Rect(5, 2, 6, 12, '#8cb3e2'),
        Rect(3, 3, 10, 10, '#8cb3e2'),
        Rect(2, 5, 12, 6, '#8cb3e2'),
        Rect(5, 11, 6, 3, '#5e8bc2'),
        Rect(9, 8, 4, 4, '#5e8bc2'),
        Rect(4, 4, 2, 2, '#edf5ff'),
        Rect(6, 3, 2, 1, '#edf5ff')
      );
      return Svg;
    },

    Cylinder() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(4, 1, 8, 14, '#47505e'),
        Rect(2, 2, 12, 12, '#47505e'),
        Rect(5, 2, 6, 3, '#d1d8e0'),
        Rect(3, 3, 10, 2, '#d1d8e0'),
        Rect(3, 6, 10, 7, '#9aa4b3'),
        Rect(5, 13, 6, 1, '#9aa4b3'),
        Rect(10, 6, 3, 7, '#7c8696'),
        Rect(4, 6, 2, 7, '#b8c0cc')
      );
      return Svg;
    },

    Wedge() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(10, 2, 4, 12, '#47505e'),
        Rect(8, 4, 4, 10, '#47505e'),
        Rect(6, 6, 4, 8, '#47505e'),
        Rect(4, 8, 4, 6, '#47505e'),
        Rect(2, 10, 4, 4, '#47505e'),
        Rect(11, 3, 2, 10, '#9aa4b3'),
        Rect(9, 5, 2, 8, '#9aa4b3'),
        Rect(7, 7, 2, 6, '#9aa4b3'),
        Rect(5, 9, 2, 4, '#9aa4b3'),
        Rect(3, 11, 2, 2, '#9aa4b3'),
        Rect(9, 3, 2, 2, '#cfd6e0'),
        Rect(7, 5, 2, 2, '#cfd6e0'),
        Rect(5, 7, 2, 2, '#cfd6e0'),
        Rect(3, 9, 2, 2, '#cfd6e0')
      );
      return Svg;
    },

    Snap() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(1, 5, 6, 6, '#1f613b'),
        Rect(9, 5, 6, 6, '#1f613b'),
        Rect(2, 6, 4, 4, '#47b875'),
        Rect(10, 6, 4, 4, '#47b875'),
        Rect(5, 7, 6, 2, '#e8fff1')
      );
      return Svg;
    },

    Glue() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(2, 2, 12, 12, '#87570b'),
        Rect(3, 3, 10, 10, '#f0b849'),
        Rect(4, 10, 2, 2, '#6b4204'),
        Rect(6, 8, 2, 2, '#6b4204'),
        Rect(8, 6, 2, 2, '#6b4204'),
        Rect(10, 4, 2, 2, '#6b4204')
      );
      return Svg;
    },

    RotateV() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 2, 6, 12, '#8c6908'),
        Rect(3, 3, 10, 10, '#8c6908'),
        Rect(2, 5, 12, 6, '#8c6908'),
        Rect(5, 3, 6, 10, '#f5d142'),
        Rect(3, 5, 10, 6, '#f5d142'),
        Rect(6, 5, 4, 1, '#5c4302'),
        Rect(10, 6, 1, 4, '#5c4302'),
        Rect(6, 10, 4, 1, '#5c4302'),
        Rect(4, 5, 2, 2, '#5c4302')
      );
      return Svg;
    },

    RotateM() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 2, 6, 12, '#1b4d8c'),
        Rect(3, 3, 10, 10, '#1b4d8c'),
        Rect(2, 5, 12, 6, '#1b4d8c'),
        Rect(5, 3, 6, 10, '#3b8cf5'),
        Rect(3, 5, 10, 6, '#3b8cf5'),
        Rect(6, 5, 4, 1, '#103261'),
        Rect(10, 6, 1, 4, '#103261'),
        Rect(6, 10, 4, 1, '#103261'),
        Rect(4, 5, 2, 2, '#103261')
      );
      return Svg;
    },

    Players() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 1, 6, 5, '#1d4d85'),
        Rect(6, 2, 4, 3, '#ffd24c'),
        Rect(3, 6, 10, 5, '#1d4d85'),
        Rect(4, 7, 8, 3, '#3b82d6'),
        Rect(4, 11, 8, 4, '#1d4d85'),
        Rect(5, 11, 2, 3, '#6eb84f'),
        Rect(9, 11, 2, 3, '#6eb84f'),
        Rect(7, 11, 2, 1, '#1d4d85')
      );
      return Svg;
    },

    PlayerModel() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(5, 1, 6, 5, '#7a580c'),
        Rect(6, 2, 4, 3, '#ffcf3f'),
        Rect(2, 6, 12, 5, '#174978'),
        Rect(3, 7, 2, 3, '#ffcf3f'),
        Rect(11, 7, 2, 3, '#ffcf3f'),
        Rect(5, 7, 6, 3, '#267bc7'),
        Rect(4, 11, 8, 4, '#2d5723'),
        Rect(5, 11, 2, 3, '#6bb84f'),
        Rect(9, 11, 2, 3, '#6bb84f')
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
    },

    Flag() {
      const Svg = MakeSvg();
      Svg.append(
        Rect(3, 1, 2, 14, '#374151'),
        Rect(5, 2, 8, 6, '#991b1b'),
        Rect(5, 2, 7, 5, '#e63946'),
        Rect(6, 3, 4, 2, '#ff6b6b')
      );
      return Svg;
    }
  };

  function GetIconKey(ItemOrType) {
    if (typeof ItemOrType === 'string') {
      return Object.hasOwn(Builders, ItemOrType) ? ItemOrType : 'Block';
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
      return Object.hasOwn(Builders, ItemOrType.Shape) ? ItemOrType.Shape : 'Block';
    }
    if (Object.hasOwn(Builders, ItemOrType.ClassName)) {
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
    Wrapper.append((Builders[Key] || Builders.Block)());
    return Wrapper;
  }

  window.ClassIcons = { Create, GetIconKey };
})();
