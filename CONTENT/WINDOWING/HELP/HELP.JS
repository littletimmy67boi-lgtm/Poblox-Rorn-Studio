(() => {
  let Container = null;
  let NavEl = null;
  let ContentEl = null;
  let ActiveTopicId = 'basics';

  const Topics = [
    {
      Id: 'basics',
      Title: 'The Basics & Camera',
      Summary: 'Navigating the 3D viewport, focusing on selections, and running physics simulations.',
      Sections: [
        {
          Heading: 'Viewport Camera',
          Body: 'Hold right mouse button and drag in the 3D viewport to orbit around the camera target. Use W, A, S, D (or arrow keys) to move the camera locally, and scroll the mouse wheel to zoom toward or away from the surface under your cursor.'
        },
        {
          Heading: 'Focus on Selection (F)',
          Body: 'Select any part, multiple parts, or a Model and press F to snap the camera directly onto the selection bounds with an automatic safe offset so your camera never ends up inside the geometry.'
        },
        {
          Heading: 'Play & Pause Simulation',
          Body: 'Click the green Play button in the toolbar to simulate physics, or click the yellow Play button next to it to spawn Player001 in Players and control a character (WASD to move at 16 units/s, Space to jump, right-drag to orbit Head, scroll to zoom down to first person or out freely, and Y to reset zoom). Clicking Stop/Pause restores the workspace back to its exact pre-play snapshot.'
        }
      ]
    },
    {
      Id: 'explorer',
      Title: 'Explorer',
      Summary: 'Managing Workspace hierarchy, Players, Models, grouping, and selection behavior.',
      Sections: [
        {
          Heading: 'Scene Hierarchy',
          Body: 'Game holds Workspace, Lighting, and the Players GameFolder (which stores spawned PlayerModels such as Player001 during character play). Drag items inside Explorer to reparent them into or out of Models, or click the arrow buttons to expand and collapse trees.'
        },
        {
          Heading: 'Models & Grouping (Host+G)',
          Body: 'Select two or more parts (or Models) and press Ctrl+G / Cmd+G to group them into a Model with its hierarchy collapsed. Clicking any part belonging to a Model selects the whole Model cleanly; hold Alt / Option while clicking a part to expand the Model and pick that individual part.'
        },
        {
          Heading: 'Clipboard & Duplication',
          Body: 'Use Ctrl+C / Cmd+C, Ctrl+V / Cmd+V, and Ctrl+D / Cmd+D to copy, paste, or duplicate parts and Models. Duplicating or pasting a Model preserves its collapsed hierarchy state.'
        }
      ]
    },
    {
      Id: 'properties',
      Title: 'Properties',
      Summary: 'Editing transforms, materials, lighting, surfaces, and Model-wide attributes.',
      Sections: [
        {
          Heading: 'Part & Model Properties',
          Body: 'Edit Name, Position, Size, Rotation, BrickColor, Shape, FormFactor, Transparency, Reflectance, Mirror, Anchored, CanCollide, and Lock. Changing a property on a Model applies that change recursively across every child part and nested Model.'
        },
        {
          Heading: 'Transparency & Mirror',
          Body: 'Setting Transparency to 0.6 or higher allows sunlight to pass through the part for shadows. Increasing Mirror reflects nearby scene geometry and sky in real time (planar reflections on flat faces, cubemap reflections on spheres and cylinders).'
        },
        {
          Heading: 'Workspace & Lighting',
          Body: 'Select Workspace to toggle Frustum Culling. Select Lighting to adjust TimeOfDay, toggle Shadows, or toggle Outlines.'
        }
      ]
    },
    {
      Id: 'gizmos',
      Title: 'Gizmos & Tools',
      Summary: 'Transforming parts on the grid with Select, Move, Resize, and Undo/Redo.',
      Sections: [
        {
          Heading: 'Transform Tools',
          Body: 'Switch between Select (Host+1), Move (Host+2), and Resize (Host+3) from the top toolbar. Move and Resize display color-coded axis handles aligned to the selected part or Model.'
        },
        {
          Heading: 'Resize Modes',
          Body: 'Use Single to resize one face, Both (or hold Ctrl/Cmd) to resize symmetrically from both sides, and Stretch to scale geometry directly.'
        },
        {
          Heading: 'Dragging & Undo',
          Body: 'Dragged parts snap to the 1-stud grid. While dragging, press R to rotate or T to tilt in 90-degree steps. Press Ctrl+Z / Cmd+Z to Undo or Ctrl+Y / Cmd+Shift+Z to Redo.'
        }
      ]
    },
    {
      Id: 'physics',
      Title: 'Surfaces & Physics',
      Summary: 'Connecting parts with Snap, Glue, Hinges (RotateV), and surface materials.',
      Sections: [
        {
          Heading: 'Surface Tool & Types',
          Body: 'Select a surface type from the toolbar to paint faces directly in the 3D viewport, or set individual faces (Top, Bottom, Left, Right, Front, Back) in Properties.'
        },
        {
          Heading: 'Snap vs Glue Joints',
          Body: 'Snap surfaces weld touching parts rigidly together. Glue holds touching parts together like Snap, except an impact faster than Max Touch Velocity breaks the glue joint.'
        },
        {
          Heading: 'RotateV, RotateM & Flag Controllers',
          Body: 'Use RotateV surfaces for free hinges and RotateM for powered motors. Parent a Flag to a part and pick Controller1 (UHJK), Controller2 (IJKL), Controller3 (OKL:), or Controller4 (YGHJ) to drive connected RotateM motors as vehicles.'
        }
      ]
    },
    {
      Id: 'library',
      Title: 'Place Library',
      Summary: 'Browsing, filtering, and opening places from CONTENT/PLACES/DEFAULTPLACES/.',
      Sections: [
        {
          Heading: 'Library Browser',
          Body: 'Open the Place Library tab to search places by name or description, filter by category subfolder, sort by name, part count, or joint count, and inspect live 3D previews.'
        },
        {
          Heading: 'Adding Custom Library Places',
          Body: 'Place any .pbxl file inside CONTENT/PLACES/DEFAULTPLACES/ (or a category subfolder under it) to make it appear automatically in the Place Library with part/joint stats and a rendered 3D preview.'
        }
      ]
    },
    {
      Id: 'shortcuts',
      Title: 'Shortcuts & Nerd Mode',
      Summary: 'Keyboard controls and real-time diagnostics.',
      Table: [
        ['F', 'Focus camera on selected part(s) or Model(s)'],
        ['Host + 1 / 2 / 3', 'Select / Move / Resize tool'],
        ['Host + G', 'Group selection into a Model'],
        ['Alt / Option + Click', 'Select individual part inside a Model'],
        ['Host + C / V / D', 'Copy / Paste / Duplicate selection'],
        ['Host + Z / Y', 'Undo / Redo'],
        ['Host + I', 'Toggle Nerd Mode diagnostics window'],
        ['R / T (while dragging)', 'Rotate / Tilt dragged part 90 degrees'],
        ['Delete / Backspace', 'Delete selected items']
      ],
      Sections: [
        {
          Heading: 'Nerd Mode (Host+I)',
          Body: 'Press Ctrl+I or Cmd+I to toggle Nerd Mode at the bottom left. It shows accurate .00 FPS, frame time, Ping, live collision contacts, scene part count, and the PRStudio version (v0.0.1).'
        }
      ]
    }
  ];

  function CreateEl(Tag, ClassName, Text) {
    const El = document.createElement(Tag);
    if (ClassName) {
      El.className = ClassName;
    }
    if (Text !== undefined) {
      El.textContent = Text;
    }
    return El;
  }

  function RenderNav() {
    if (!NavEl) {
      return;
    }
    NavEl.replaceChildren();
    for (const Topic of Topics) {
      const Btn = CreateEl('button', 'HelpTopicBtn', Topic.Title);
      Btn.type = 'button';
      Btn.setAttribute('aria-pressed', String(Topic.Id === ActiveTopicId));
      Btn.addEventListener('click', () => {
        ActiveTopicId = Topic.Id;
        RenderNav();
        RenderTopic();
      });
      NavEl.append(Btn);
    }
  }

  function RenderTopic() {
    if (!ContentEl) {
      return;
    }
    ContentEl.replaceChildren();
    const Topic = Topics.find((Item) => Item.Id === ActiveTopicId) || Topics[0];

    const Article = CreateEl('article', 'HelpArticle');
    Article.append(
      CreateEl('h3', 'HelpArticleTitle', Topic.Title),
      CreateEl('p', 'HelpArticleSummary', Topic.Summary)
    );

    if (Array.isArray(Topic.Sections)) {
      for (const Section of Topic.Sections) {
        const Block = CreateEl('section', 'HelpSection');
        Block.append(
          CreateEl('h4', 'HelpSectionHeading', Section.Heading),
          CreateEl('p', 'HelpSectionBody', Section.Body)
        );
        Article.append(Block);
      }
    }

    if (Array.isArray(Topic.Table)) {
      const Table = CreateEl('table', 'HelpShortcutTable');
      const Body = CreateEl('tbody');
      for (const [Keys, Desc] of Topic.Table) {
        const Row = CreateEl('tr');
        Row.append(
          CreateEl('th', 'HelpShortcutKey', Keys),
          CreateEl('td', 'HelpShortcutDesc', Desc)
        );
        Body.append(Row);
      }
      Table.append(Body);
      Article.append(Table);
    }

    ContentEl.append(Article);
    ContentEl.scrollTop = 0;
  }

  function EnsureMounted(Canvas) {
    if (Container && Container.isConnected) {
      return Container;
    }
    Container = CreateEl('section', 'HelpView');
    Container.setAttribute('aria-label', 'Help documentation');
    Container.hidden = true;

    const Header = CreateEl('header', 'HelpHeader');
    Header.append(
      CreateEl('h2', 'HelpTitle', 'PRStudio Help'),
      CreateEl('span', 'HelpVersion', 'v0.0.1')
    );

    const Body = CreateEl('div', 'HelpBody');
    NavEl = CreateEl('nav', 'HelpNav');
    NavEl.setAttribute('aria-label', 'Help topics');
    ContentEl = CreateEl('div', 'HelpContent');

    Body.append(NavEl, ContentEl);
    Container.append(Header, Body);
    Canvas.append(Container);

    RenderNav();
    RenderTopic();
    return Container;
  }

  function Show(Canvas) {
    if (!Canvas) {
      return;
    }
    const View = EnsureMounted(Canvas);
    View.hidden = false;
  }

  function Hide() {
    if (Container) {
      Container.hidden = true;
    }
  }

  window.Help = {
    Show,
    Hide
  };
})();
