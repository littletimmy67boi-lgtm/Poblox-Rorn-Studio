(() => {
  const PreviewCache = new Map();

  let Container = null;
  let GridEl = null;
  let DetailEl = null;
  let CategoriesEl = null;
  let CountEl = null;
  let SearchInput = null;
  let SortSelect = null;

  let AllPlaces = [];
  let ActiveCategory = 'All';
  let SearchQuery = '';
  let SortBy = 'category';
  let SelectedPath = null;
  let Loading = false;
  let LoadError = '';
  let OpenError = '';
  let Opening = false;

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

  function GetPlacePreviewUrl(Place) {
    if (!Place || !Place.RelativePath) {
      return null;
    }
    if (PreviewCache.has(Place.RelativePath)) {
      return PreviewCache.get(Place.RelativePath);
    }
    if (!Place.Scene || typeof window.Render?.RenderScenePreview !== 'function') {
      return null;
    }
    const DataUrl = window.Render.RenderScenePreview(Place.Scene, 384, 216);
    if (DataUrl) {
      PreviewCache.set(Place.RelativePath, DataUrl);
    }
    return DataUrl;
  }

  function CreatePlacePreview(Place, ClassName) {
    const DataUrl = GetPlacePreviewUrl(Place);
    if (DataUrl) {
      const Img = CreateEl('img', ClassName);
      Img.src = DataUrl;
      Img.alt = `${Place.Title || Place.Name || 'Place'} preview`;
      Img.decoding = 'async';
      return Img;
    }
    return CreateEl('div', `${ClassName} PlaceLibraryThumbFallback`, 'Preview unavailable');
  }

  function GetCategories() {
    const Counts = new Map();
    for (const Place of AllPlaces) {
      const Cat = Place.Category || 'General';
      Counts.set(Cat, (Counts.get(Cat) || 0) + 1);
    }
    return [
      { Name: 'All', Count: AllPlaces.length },
      ...[...Counts.entries()].map(([Name, Count]) => ({ Name, Count }))
    ];
  }

  function GetFilteredPlaces() {
    const Query = SearchQuery.trim().toLowerCase();
    const Filtered = AllPlaces.filter((Place) => {
      if (ActiveCategory !== 'All' && Place.Category !== ActiveCategory) {
        return false;
      }
      if (!Query) {
        return true;
      }
      const Haystack = [
        Place.Title,
        Place.Name,
        Place.Category,
        Place.Description,
        Place.Tip
      ].filter(Boolean).join(' ').toLowerCase();
      return Haystack.includes(Query);
    });

    Filtered.sort((A, B) => {
      if (SortBy === 'name-asc') {
        return A.Title.localeCompare(B.Title);
      }
      if (SortBy === 'name-desc') {
        return B.Title.localeCompare(A.Title);
      }
      if (SortBy === 'parts-desc') {
        return (B.PartCount || 0) - (A.PartCount || 0) || A.Title.localeCompare(B.Title);
      }
      if (SortBy === 'parts-asc') {
        return (A.PartCount || 0) - (B.PartCount || 0) || A.Title.localeCompare(B.Title);
      }
      if (SortBy === 'joints-desc') {
        return (B.JointCount || 0) - (A.JointCount || 0) || A.Title.localeCompare(B.Title);
      }
      return (A.Category || '').localeCompare(B.Category || '') || A.Title.localeCompare(B.Title);
    });

    return Filtered;
  }

  function FormatJointSummary(Place) {
    const Parts = [];
    if (Place.GlueCount > 0) Parts.push(`${Place.GlueCount} Glue`);
    if (Place.SnapCount > 0) Parts.push(`${Place.SnapCount} Snap`);
    if (Place.HingeCount > 0) Parts.push(`${Place.HingeCount} RotateV`);
    if (Place.MotorCount > 0) Parts.push(`${Place.MotorCount} RotateM`);
    return Parts.length > 0 ? Parts.join(', ') : 'None';
  }

  async function OpenPlace(Place) {
    if (!Place || Opening) {
      return;
    }
    Opening = true;
    OpenError = '';
    RenderDetail();
    try {
      await window.Explorer.OpenPlace(Place.RelativePath, Place.Name);
    } catch (Err) {
      OpenError = `Unable to open ${Place.Name}: ${
        Err instanceof Error ? Err.message : String(Err)
      }`;
    } finally {
      Opening = false;
      RenderDetail();
    }
  }

  function RenderCategories() {
    if (!CategoriesEl) {
      return;
    }
    CategoriesEl.replaceChildren();
    for (const Cat of GetCategories()) {
      const Btn = CreateEl(
        'button',
        'PlaceLibraryCategoryBtn',
        `${Cat.Name} (${Cat.Count})`
      );
      Btn.type = 'button';
      Btn.setAttribute('aria-pressed', String(ActiveCategory === Cat.Name));
      Btn.addEventListener('click', () => {
        ActiveCategory = Cat.Name;
        RenderAll();
      });
      CategoriesEl.append(Btn);
    }
  }

  function RenderDetail() {
    if (!DetailEl) {
      return;
    }
    DetailEl.replaceChildren();
    const Filtered = GetFilteredPlaces();
    let Selected = AllPlaces.find((P) => P.RelativePath === SelectedPath) || null;
    if (!Selected || !Filtered.includes(Selected)) {
      Selected = Filtered[0] || null;
      SelectedPath = Selected ? Selected.RelativePath : null;
    }

    if (!Selected) {
      DetailEl.append(CreateEl('p', 'PlaceLibraryDetailDesc', 'Select a place to inspect its parts, joints, and lighting setup.'));
      return;
    }

    const TitleBlock = CreateEl('div');
    TitleBlock.append(
      CreateEl('h3', 'PlaceLibraryDetailTitle', Selected.Title),
      CreateEl('p', 'PlaceLibraryDetailFile', Selected.RelativePath)
    );

    const Specs = CreateEl('dl', 'PlaceLibrarySpecs');
    const AddSpec = (Label, Value) => {
      Specs.append(CreateEl('dt', null, Label), CreateEl('dd', null, String(Value)));
    };
    AddSpec('Category', Selected.Category);
    AddSpec('Parts', Selected.PartCount ?? 0);
    AddSpec('Models', Selected.ModelCount ?? 0);
    AddSpec('Joints', FormatJointSummary(Selected));
    AddSpec('Time of Day', Selected.TimeOfDay || '14:00:00');

    const StatusLine = CreateEl('p', 'PlaceLibraryStatus', OpenError);
    if (OpenError) {
      StatusLine.dataset.state = 'error';
    }

    const OpenBtn = CreateEl(
      'button',
      'PlaceLibraryOpenBtn',
      Opening ? 'Opening...' : 'Open Place'
    );
    OpenBtn.type = 'button';
    OpenBtn.disabled = Opening;
    OpenBtn.addEventListener('click', () => {
      OpenPlace(Selected);
    });

    DetailEl.append(
      CreatePlacePreview(Selected, 'PlaceLibraryDetailThumb'),
      TitleBlock,
      CreateEl('p', 'PlaceLibraryDetailDesc', Selected.Description),
      CreateEl('p', 'PlaceLibraryDetailTip', Selected.Tip || 'Press Play to test physics or edit parts in the 3D viewport.'),
      Specs,
      OpenBtn,
      StatusLine
    );
  }

  function RenderGrid() {
    if (!GridEl) {
      return;
    }
    GridEl.replaceChildren();

    if (Loading) {
      GridEl.append(CreateEl('div', 'PlaceLibraryState', 'Loading place library...'));
      CountEl.textContent = '';
      return;
    }

    if (LoadError) {
      const ErrBox = CreateEl('div', 'PlaceLibraryState');
      ErrBox.dataset.state = 'error';
      ErrBox.append(CreateEl('span', null, LoadError));
      const RetryBtn = CreateEl('button', 'PlaceLibraryResetBtn', 'Retry');
      RetryBtn.type = 'button';
      RetryBtn.addEventListener('click', () => LoadPlaces(true));
      ErrBox.append(RetryBtn);
      GridEl.append(ErrBox);
      CountEl.textContent = '';
      return;
    }

    const Filtered = GetFilteredPlaces();
    CountEl.textContent = Filtered.length === AllPlaces.length
      ? `${AllPlaces.length} places`
      : `${Filtered.length} of ${AllPlaces.length} places`;

    if (!Filtered.some((P) => P.RelativePath === SelectedPath)) {
      SelectedPath = Filtered[0]?.RelativePath ?? null;
    }

    if (Filtered.length === 0) {
      const EmptyBox = CreateEl('div', 'PlaceLibraryState');
      if (AllPlaces.length === 0) {
        EmptyBox.append(CreateEl(
          'span',
          null,
          'No places in DEFAULTPLACES/ yet. Add .pbxl files to CONTENT/PLACES/DEFAULTPLACES/ to browse them here.'
        ));
      } else {
        EmptyBox.append(CreateEl('span', null, 'No places match your current search or category filter.'));
        const ResetBtn = CreateEl('button', 'PlaceLibraryResetBtn', 'Reset Filters');
        ResetBtn.type = 'button';
        ResetBtn.addEventListener('click', () => {
          ActiveCategory = 'All';
          SearchQuery = '';
          if (SearchInput) {
            SearchInput.value = '';
          }
          RenderAll();
        });
        EmptyBox.append(ResetBtn);
      }
      GridEl.append(EmptyBox);
      return;
    }

    const CardsWrap = CreateEl('div', 'PlaceLibraryGrid');
    for (const Place of Filtered) {
      const Card = CreateEl('button', 'PlaceLibraryCard');
      Card.type = 'button';
      Card.setAttribute('aria-pressed', String(Place.RelativePath === SelectedPath));

      const Body = CreateEl('div', 'PlaceLibraryCardBody');
      const Meta = CreateEl(
        'div',
        'PlaceLibraryCardMeta',
        `${Place.Category} · ${Place.PartCount ?? 0} parts`
      );
      Body.append(
        Meta,
        CreateEl('h3', 'PlaceLibraryCardTitle', Place.Title),
        CreateEl('p', 'PlaceLibraryCardDesc', Place.Description)
      );

      Card.append(
        CreatePlacePreview(Place, 'PlaceLibraryThumb'),
        Body
      );
      Card.addEventListener('click', () => {
        SelectedPath = Place.RelativePath;
        OpenError = '';
        for (const Sibling of CardsWrap.children) {
          Sibling.setAttribute('aria-pressed', 'false');
        }
        Card.setAttribute('aria-pressed', 'true');
        RenderDetail();
      });
      Card.addEventListener('dblclick', () => {
        SelectedPath = Place.RelativePath;
        OpenPlace(Place);
      });
      CardsWrap.append(Card);
    }
    GridEl.append(CardsWrap);
  }

  function RenderAll() {
    RenderCategories();
    RenderGrid();
    RenderDetail();
  }

  async function LoadPlaces(Force = false) {
    if (Loading || (!Force && AllPlaces.length > 0)) {
      RenderAll();
      return;
    }
    if (Force) {
      PreviewCache.clear();
    }
    Loading = true;
    LoadError = '';
    RenderAll();
    try {
      const Places = typeof window.PlaceBridge?.ListLibraryPlaces === 'function'
        ? await window.PlaceBridge.ListLibraryPlaces()
        : [];
      AllPlaces = Array.isArray(Places) ? Places : [];
      if (!SelectedPath && AllPlaces.length > 0) {
        SelectedPath = AllPlaces[0].RelativePath;
      }
    } catch (Err) {
      LoadError = `Unable to load Place Library: ${
        Err instanceof Error ? Err.message : String(Err)
      }`;
    } finally {
      Loading = false;
      RenderAll();
    }
  }

  function EnsureMounted(Canvas) {
    if (Container && Container.isConnected) {
      return Container;
    }
    Container = CreateEl('section', 'PlaceLibraryView');
    Container.setAttribute('aria-label', 'Place Library');
    Container.hidden = true;

    const Header = CreateEl('header', 'PlaceLibraryHeader');
    const HeadingGroup = CreateEl('div', 'PlaceLibraryHeadingGroup');
    CountEl = CreateEl('span', 'PlaceLibraryCount');
    HeadingGroup.append(
      CreateEl('h2', 'PlaceLibraryTitle', 'Place Library'),
      CountEl
    );

    const Controls = CreateEl('div', 'PlaceLibraryControls');
    SearchInput = CreateEl('input', 'PlaceLibrarySearch');
    SearchInput.type = 'search';
    SearchInput.placeholder = 'Search places, mechanics, or themes...';
    SearchInput.setAttribute('aria-label', 'Search places');
    SearchInput.addEventListener('input', () => {
      SearchQuery = SearchInput.value;
      RenderGrid();
      RenderDetail();
    });

    const SortLabel = CreateEl('label', 'PlaceLibrarySortLabel', 'Sort');
    SortLabel.htmlFor = 'PlaceLibrarySortSelect';
    SortSelect = CreateEl('select', 'PlaceLibrarySort');
    SortSelect.id = 'PlaceLibrarySortSelect';
    for (const [Val, Label] of [
      ['category', 'Category'],
      ['name-asc', 'Name (A-Z)'],
      ['name-desc', 'Name (Z-A)'],
      ['parts-desc', 'Most Parts'],
      ['parts-asc', 'Fewest Parts'],
      ['joints-desc', 'Most Joints']
    ]) {
      const Opt = CreateEl('option', null, Label);
      Opt.value = Val;
      SortSelect.append(Opt);
    }
    SortSelect.addEventListener('change', () => {
      SortBy = SortSelect.value;
      RenderGrid();
      RenderDetail();
    });

    Controls.append(SearchInput, SortLabel, SortSelect);
    Header.append(HeadingGroup, Controls);

    CategoriesEl = CreateEl('div', 'PlaceLibraryCategories');
    CategoriesEl.setAttribute('role', 'group');
    CategoriesEl.setAttribute('aria-label', 'Filter by category');

    const Body = CreateEl('div', 'PlaceLibraryBody');
    GridEl = CreateEl('div', 'PlaceLibraryGridWrap');
    DetailEl = CreateEl('aside', 'PlaceLibraryDetail');
    DetailEl.setAttribute('aria-label', 'Place details');
    Body.append(GridEl, DetailEl);

    Container.append(Header, CategoriesEl, Body);
    Canvas.append(Container);
    return Container;
  }

  function Show(Canvas) {
    const View = EnsureMounted(Canvas);
    View.hidden = false;
    LoadPlaces(false);
  }

  function Hide() {
    if (Container) {
      Container.hidden = true;
    }
  }

  window.PlaceLibrary = {
    Show,
    Hide,
    Reload: () => LoadPlaces(true)
  };
})();
