(() => {
  let Scene;
  let Rows;
  let SaveQueue = Promise.resolve();
  let SceneFile;
  let PlaceOpen = true;
  let PointerStart;
  let DragReparent = null;
  let IgnoreNextClick = false;
  let DeletePending = false;
  let ClonePending = false;
  let Clipboard = [];
  let IdCounter = 0;
  const PlacePath = 'Content/Places/YourDefaultPlace/MyDefaultPlace.pbxl';
  const ExpandedNodes = new Set(['Workspace']);

  function CloneScene(Value = Scene) {
    return JSON.parse(JSON.stringify(Value));
  }

  function GetWorkspace() {
    if (Scene.Workspace === undefined) {
      Scene.Workspace = {
        Id: 'Workspace',
        Name: 'Workspace',
        ClassName: 'GameFolder',
        Culling: true
      };
    }

    const Workspace = Scene.Workspace;
    if (!Workspace || typeof Workspace !== 'object' || Array.isArray(Workspace) ||
      Workspace.Name !== 'Workspace' || Workspace.ClassName !== 'GameFolder' ||
      typeof Workspace.Culling !== 'boolean') {
      throw new TypeError('Scene Workspace data must define its name, class, and culling state');
    }
    Workspace.Id = 'Workspace';
    return Workspace;
  }

  function GenerateId(Base = 'Item', UsedIds = null) {
    const Taken = UsedIds || new Set([
      'Workspace',
      ...(Scene?.Items?.map((Item) => Item.Id).filter(Boolean) ?? [])
    ]);
    if (Base && !Taken.has(Base)) {
      Taken.add(Base);
      return Base;
    }
    do {
      IdCounter += 1;
    } while (Taken.has(`Item_${IdCounter}`));
    const Next = `Item_${IdCounter}`;
    Taken.add(Next);
    return Next;
  }

  function NormalizeHierarchy(Items) {
    const UsedIds = new Set(['Workspace']);
    for (const Item of Items) {
      if (typeof Item.Id === 'string' && Item.Id && !UsedIds.has(Item.Id)) {
        UsedIds.add(Item.Id);
      } else {
        const Preferred = Item.Name === 'Baseplate' ? 'Baseplate' : null;
        Item.Id = GenerateId(Preferred, UsedIds);
      }
    }

    const ById = new Map(Items.map((Item) => [Item.Id, Item]));
    for (const Item of Items) {
      if (typeof Item.ParentId !== 'string' || !Item.ParentId ||
        (Item.ParentId !== 'Workspace' && !ById.has(Item.ParentId)) ||
        Item.ParentId === Item.Id) {
        Item.ParentId = 'Workspace';
      }
    }

    for (const Item of Items) {
      const Seen = new Set([Item.Id]);
      let CursorId = Item.ParentId;
      while (CursorId && CursorId !== 'Workspace') {
        if (Seen.has(CursorId)) {
          Item.ParentId = 'Workspace';
          break;
        }
        Seen.add(CursorId);
        CursorId = ById.get(CursorId)?.ParentId || 'Workspace';
      }
    }
  }

  function IsJointItem(Item) {
    return Boolean(
      Item && (Item.ClassName === 'Glue' || Item.ClassName === 'Snap' || Item.ClassName === 'RotateV')
    );
  }

  function ValidateSceneItems(Items) {
    const ValidClasses = new Set(['BasePart', 'GameFolder', 'Glue', 'Snap', 'RotateV']);
    for (const Item of Items) {
      if (!Item || typeof Item.Name !== 'string') {
        throw new TypeError('Each scene item must have a string Name');
      }
      if (Item.ClassName !== undefined && !ValidClasses.has(Item.ClassName)) {
        throw new TypeError(`Item "${Item.Name}" has an unsupported ClassName "${Item.ClassName}"`);
      }
      if (Item.BrickColor !== undefined && !window.BrickColor.Has(Item.BrickColor)) {
        throw new TypeError(`Part "${Item.Name}" has an unsupported BrickColor`);
      }
      if (Item.CanSizePlate !== undefined && typeof Item.CanSizePlate !== 'boolean') {
        throw new TypeError(`Part "${Item.Name}" has an invalid CanSizePlate value`);
      }
      if (Item.Lock !== undefined && typeof Item.Lock !== 'boolean') {
        throw new TypeError(`Part "${Item.Name}" has an invalid Lock value`);
      }
      if (Item.Anchored !== undefined && typeof Item.Anchored !== 'boolean') {
        throw new TypeError(`Part "${Item.Name}" has an invalid Anchored value`);
      }
      if (Item.CanCollide !== undefined && typeof Item.CanCollide !== 'boolean') {
        throw new TypeError(`Part "${Item.Name}" has an invalid CanCollide value`);
      }
      for (const NumericProp of ['Transparency', 'Reflectance', 'Mirror']) {
        if (Item[NumericProp] !== undefined && !Number.isFinite(Item[NumericProp])) {
          throw new TypeError(`Part "${Item.Name}" has an invalid ${NumericProp} value`);
        }
      }
      if (Item.MaxTouchVelocity !== undefined &&
        (!Number.isFinite(Item.MaxTouchVelocity) || Item.MaxTouchVelocity < 0)) {
        throw new TypeError(`Joint "${Item.Name}" has an invalid MaxTouchVelocity value`);
      }
      if (Item.SurfaceType !== undefined) {
        if (!Item.SurfaceType || typeof Item.SurfaceType !== 'object' || Array.isArray(Item.SurfaceType)) {
          throw new TypeError(`Part "${Item.Name}" has an invalid SurfaceType value`);
        }
        const ValidSides = new Set(window.PartGeometry?.SurfaceSides ?? ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']);
        const ValidTypes = new Set(window.PartGeometry?.SurfaceTypes ?? ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge']);
        for (const [Side, Type] of Object.entries(Item.SurfaceType)) {
          if (!ValidSides.has(Side) || !ValidTypes.has(Type)) {
            throw new TypeError(`Part "${Item.Name}" has an unsupported SurfaceType "${Side}: ${Type}"`);
          }
        }
      }
      if (Item.Rotation !== undefined && (!Array.isArray(Item.Rotation) || Item.Rotation.length !== 3 ||
        Item.Rotation.some((Value) => !Number.isFinite(Value)))) {
        throw new TypeError(`Part "${Item.Name}" has an invalid Rotation value`);
      }
      for (const VecProp of ['C0', 'C1']) {
        if (Item[VecProp] !== undefined && (!Array.isArray(Item[VecProp]) || Item[VecProp].length !== 3 ||
          Item[VecProp].some((Value) => !Number.isFinite(Value)))) {
          throw new TypeError(`Joint "${Item.Name}" has an invalid ${VecProp} vector`);
        }
      }
    }
  }

  function GetItemById(Id) {
    if (!Scene) {
      return null;
    }
    if (Id === 'Workspace') {
      return GetWorkspace();
    }
    return Scene.Items.find((Item) => Item.Id === Id) || null;
  }

  function GetParentItem(Item) {
    if (!Scene || !Item || Item === GetWorkspace()) {
      return null;
    }
    return GetItemById(Item.ParentId || 'Workspace') || GetWorkspace();
  }

  function IsDescendant(Item, PossibleAncestor) {
    if (!Item || !PossibleAncestor) {
      return false;
    }
    const AncestorId = PossibleAncestor === GetWorkspace() ? 'Workspace' : PossibleAncestor.Id;
    if (AncestorId === 'Workspace') {
      return Item !== GetWorkspace();
    }
    let Current = Item;
    const Seen = new Set();
    while (Current && Current !== GetWorkspace()) {
      if (Seen.has(Current)) {
        break;
      }
      Seen.add(Current);
      if (Current.ParentId === AncestorId) {
        return true;
      }
      Current = GetItemById(Current.ParentId);
    }
    return false;
  }

  function CanReparent(Item, TargetParent) {
    if (!Scene || !Item || !TargetParent) {
      return false;
    }
    const Workspace = GetWorkspace();
    if (Item === Workspace || Item === TargetParent) {
      return false;
    }
    return !IsDescendant(TargetParent, Item);
  }

  function DecodePlace(ArchiveData) {
    if (!window.fflate) {
      throw new Error('PBXL archive support is unavailable');
    }

    const Archive = window.fflate.unzipSync(new Uint8Array(ArchiveData));
    const SceneFileData = Archive['Scene.json'];
    if (!SceneFileData) {
      throw new Error('The PBXL place archive does not contain a root Scene.json file');
    }
    return JSON.parse(window.fflate.strFromU8(SceneFileData));
  }

  function LoadPlace() {
    if (typeof window.PlaceBridge?.LoadPlace === 'function') {
      return window.PlaceBridge.LoadPlace();
    }
    if (navigator.userAgent.includes('Electron') && window.location.protocol === 'file:') {
      throw new Error('Electron place access is unavailable. Close and restart the app.');
    }

    return fetch(new URL(PlacePath, document.baseURI)).then((Response) => {
      if (!Response.ok) {
        throw new Error(`Place request failed with status ${Response.status}`);
      }
      return Response.arrayBuffer().then(DecodePlace);
    });
  }

  async function WriteScene(SceneJson, Snapshot) {
    if (typeof window.PlaceBridge?.SavePlace === 'function') {
      return window.PlaceBridge.SavePlace(Snapshot);
    }
    if (navigator.userAgent.includes('Electron') && window.location.protocol === 'file:') {
      throw new Error('Electron place saving is unavailable. Close and restart the app.');
    }

    if (typeof window.showSaveFilePicker !== 'function') {
      throw new Error('Saving a PBXL place requires Electron or browser file access support.');
    }
    if (!window.fflate) {
      throw new Error('PBXL archive support is unavailable');
    }

    if (!SceneFile) {
      SceneFile = await window.showSaveFilePicker({
        suggestedName: 'MyDefaultPlace.pbxl',
        types: [{
          description: 'Poblox place archive',
          accept: { 'application/zip': ['.pbxl'] }
        }]
      });
    }

    const Writable = await SceneFile.createWritable();
    await Writable.write(window.fflate.zipSync({
      'Scene.json': window.fflate.strToU8(SceneJson)
    }));
    await Writable.close();
  }

  function SaveScene() {
    if (!Scene) {
      return Promise.reject(new Error('Scene data has not loaded'));
    }

    const SceneJson = `${JSON.stringify(Scene, null, 2)}\n`;
    const Snapshot = JSON.parse(SceneJson);
    const Pending = SaveQueue.catch(() => {}).then(() => WriteScene(SceneJson, Snapshot));
    SaveQueue = Pending;
    return Pending;
  }

  function SyncSelection(Items) {
    if (!Rows) {
      return;
    }
    const SelectedItems = new Set(Items);
    for (const Row of Rows.querySelectorAll('[role="treeitem"]')) {
      if (Row.SceneItem) {
        SetSelected(Row, SelectedItems.has(Row.SceneItem));
      }
    }
  }

  function NotifySceneChanged(UpdateShadows = true) {
    if (Scene) {
      window.Culling.SetEnabled(GetWorkspace().Culling);
    }
    document.dispatchEvent(new CustomEvent('SceneDataChanged', {
      detail: { Items: Scene?.Items ?? [], UpdateShadows }
    }));
  }

  function SetSelected(Row, Selected) {
    Row.setAttribute('aria-selected', String(Selected));
    if (Selected) {
      Row.dataset.state = 'Selected';
    } else {
      delete Row.dataset.state;
    }
  }

  function BuildChildrenMap() {
    const MapByParent = new Map();
    for (const Item of Scene.Items) {
      const ParentId = Item.ParentId || 'Workspace';
      if (!MapByParent.has(ParentId)) {
        MapByParent.set(ParentId, []);
      }
      MapByParent.get(ParentId).push(Item);
    }
    return MapByParent;
  }

  function CreateTreeNode(Item, ChildrenMap) {
    const Workspace = GetWorkspace();
    const IsWorkspace = Item === Workspace;
    const NodeId = IsWorkspace ? 'Workspace' : Item.Id;
    const Children = ChildrenMap.get(NodeId) ?? [];
    const HasChildren = Children.length > 0;

    if (!HasChildren && !IsWorkspace) {
      const Row = document.createElement('li');
      Row.className = 'ExplorerItem ExplorerDraggable';
      Row.setAttribute('role', 'treeitem');
      Row.setAttribute('aria-selected', 'false');
      Row.dataset.explorerId = NodeId;
      Row.tabIndex = 0;
      Row.textContent = Item.Name;
      Row.SceneItem = Item;
      return Row;
    }

    const Row = document.createElement('li');
    Row.className = 'ExplorerFolder';
    Row.setAttribute('role', 'treeitem');
    Row.setAttribute('aria-selected', 'false');
    Row.dataset.explorerId = NodeId;
    Row.SceneItem = Item;

    const Header = document.createElement('div');
    Header.className = 'ExplorerFolderHeader';

    let Toggle = null;
    if (HasChildren) {
      Toggle = document.createElement('button');
      Toggle.className = 'ExplorerExpand';
      Toggle.type = 'button';
      Header.append(Toggle);
    }

    const Label = document.createElement('button');
    Label.className = IsWorkspace
      ? 'ExplorerFolderName ExplorerFolderSelect'
      : 'ExplorerFolderName ExplorerFolderSelect ExplorerDraggable';
    Label.type = 'button';
    Label.textContent = Item.Name;
    Label.dataset.explorerId = NodeId;
    Label.SceneItem = Item;
    Header.append(Label);

    const ChildrenList = document.createElement('ul');
    ChildrenList.className = 'ExplorerList ExplorerTreeGroup';
    ChildrenList.setAttribute('role', 'group');
    for (const Child of Children) {
      ChildrenList.append(CreateTreeNode(Child, ChildrenMap));
    }

    function UpdateExpanded() {
      if (!HasChildren || !Toggle) {
        Row.setAttribute('aria-expanded', 'false');
        ChildrenList.hidden = true;
        return;
      }
      const IsExpanded = ExpandedNodes.has(NodeId);
      Row.setAttribute('aria-expanded', String(IsExpanded));
      Toggle.textContent = IsExpanded ? '-' : '+';
      Toggle.setAttribute('aria-label', `${IsExpanded ? 'Collapse' : 'Expand'} ${Item.Name}`);
      ChildrenList.hidden = !IsExpanded;
    }

    if (Toggle) {
      Toggle.addEventListener('click', (Event) => {
        Event.stopPropagation();
        if (ExpandedNodes.has(NodeId)) {
          ExpandedNodes.delete(NodeId);
        } else {
          ExpandedNodes.add(NodeId);
        }
        UpdateExpanded();
      });
    }

    Row.append(Header, ChildrenList);
    UpdateExpanded();
    return Row;
  }

  function RenderRows() {
    if (!Scene || !Rows) {
      return;
    }
    const Workspace = GetWorkspace();
    const ChildrenMap = BuildChildrenMap();
    Rows.replaceChildren(CreateTreeNode(Workspace, ChildrenMap));
    SyncSelection(window.Select.GetSelected());
  }

  function ClearDropTargets() {
    if (!Rows) {
      return;
    }
    for (const El of Rows.querySelectorAll('[data-drop-target="true"]')) {
      delete El.dataset.dropTarget;
    }
  }

  async function SetItemsParent(Items, TargetParent) {
    if (!PlaceOpen || !Scene || !Array.isArray(Items) || Items.length === 0 || !TargetParent) {
      return false;
    }
    const NextParentId = TargetParent === GetWorkspace() ? 'Workspace' : TargetParent.Id;
    const Movable = Items.filter((Item) =>
      CanReparent(Item, TargetParent) && Item.ParentId !== NextParentId
    );
    if (Movable.length === 0) {
      return false;
    }

    const BeforeScene = CloneScene();
    const PreviousParents = Movable.map((Item) => Item.ParentId);
    for (const Item of Movable) {
      Item.ParentId = NextParentId;
    }
    RenderRows();

    try {
      await SaveScene();
    } catch (Err) {
      Movable.forEach((Item, Index) => {
        Item.ParentId = PreviousParents[Index];
      });
      RenderRows();
      throw Err;
    }

    window.Undo?.Record(BeforeScene);
    document.dispatchEvent(new CustomEvent('SceneHierarchyChanged', { detail: { Items: Movable } }));
    return true;
  }

  function SetItemParent(Item, TargetParent) {
    return SetItemsParent([Item], TargetParent);
  }

  function HandleItemClick(Event) {
    if (IgnoreNextClick) {
      IgnoreNextClick = false;
      return;
    }

    const Target = Event.target;
    if (window.Select?.IsPickingTarget?.()) {
      const PickedRow = Target instanceof Element
        ? Target.closest('[data-explorer-id]')
        : null;
      if (PickedRow && Rows?.contains(PickedRow) && PickedRow.SceneItem) {
        window.Select.PickTarget(PickedRow.SceneItem);
      }
      return;
    }

    const Additive = Event.shiftKey || Event.metaKey || Event.ctrlKey;
    const ClickedRow = Target instanceof Element
      ? Target.closest('.ExplorerItem')
      : null;
    if (ClickedRow) {
      if (!Rows.contains(ClickedRow)) {
        return;
      }
      window.Select.Click(ClickedRow.SceneItem, Additive);
      return;
    }

    const FolderSelect = Target instanceof Element
      ? Target.closest('.ExplorerFolderSelect')
      : null;
    if (FolderSelect) {
      window.Select.Click(FolderSelect.SceneItem, Additive);
      return;
    }
    if (Target instanceof Element && Target.closest(
      '.SceneCanvas, .ToolbarTools, .StatsBar, .ExplorerFolder, .PropertiesPanel, .BrickColorMenu, .PropertyDropdownMenu'
    )) {
      return;
    }

    window.Select.Clear();
  }

  function HandlePointerDown(Event) {
    IgnoreNextClick = false;
    if (Event.button !== 0) {
      return;
    }

    const Target = Event.target;
    if (Rows && Target instanceof Element && Rows.contains(Target) &&
      !Target.closest('.ExplorerExpand') && !window.Select?.IsPickingTarget?.()) {
      const Draggable = Target.closest('.ExplorerDraggable');
      if (Draggable && Draggable.SceneItem) {
        DragReparent = {
          PointerId: Event.pointerId,
          Item: Draggable.SceneItem,
          StartX: Event.clientX,
          StartY: Event.clientY,
          Active: false,
          TargetItem: null
        };
        return;
      }
    }

    PointerStart = {
      Id: Event.pointerId,
      X: Event.clientX,
      Y: Event.clientY,
      Moved: false
    };
  }

  function HandlePointerMove(Event) {
    if (DragReparent && Event.pointerId === DragReparent.PointerId) {
      if (!DragReparent.Active &&
        Math.hypot(Event.clientX - DragReparent.StartX, Event.clientY - DragReparent.StartY) > 4) {
        DragReparent.Active = true;
        document.body.classList.add('ExplorerReparenting');
      }
      if (DragReparent.Active) {
        ClearDropTargets();
        const Under = document.elementFromPoint(Event.clientX, Event.clientY);
        const TargetEl = Under instanceof Element ? Under.closest('[data-explorer-id]') : null;
        const Candidate = TargetEl && Rows?.contains(TargetEl)
          ? GetItemById(TargetEl.dataset.explorerId)
          : null;
        if (Candidate && CanReparent(DragReparent.Item, Candidate)) {
          DragReparent.TargetItem = Candidate;
          const HeaderTarget = TargetEl.classList.contains('ExplorerFolder')
            ? TargetEl.querySelector(':scope > .ExplorerFolderHeader > .ExplorerFolderName')
            : TargetEl;
          if (HeaderTarget) {
            HeaderTarget.dataset.dropTarget = 'true';
          }
        } else {
          DragReparent.TargetItem = null;
        }
      }
      return;
    }

    if (Event.pointerId === PointerStart?.Id &&
      Math.hypot(Event.clientX - PointerStart.X, Event.clientY - PointerStart.Y) > 4) {
      PointerStart.Moved = true;
    }
  }

  function HandlePointerUp(Event) {
    if (DragReparent && Event.pointerId === DragReparent.PointerId) {
      const State = DragReparent;
      DragReparent = null;
      ClearDropTargets();
      document.body.classList.remove('ExplorerReparenting');
      if (State.Active) {
        IgnoreNextClick = true;
        if (State.TargetItem) {
          SetItemParent(State.Item, State.TargetItem).catch((Err) => {
            console.error('Unable to reparent scene item.', Err);
          });
        }
      }
      return;
    }

    if (Event.pointerId === PointerStart?.Id) {
      IgnoreNextClick = PointerStart.Moved;
      PointerStart = undefined;
    }
  }

  function ShowLoadError(Win, Err) {
    console.error('Unable to load place data into Explorer.', Err);
    const Message = document.createElement('p');
    Message.className = 'ExplorerError';
    Message.textContent = `Unable to load place data: ${
      Err instanceof Error ? Err.message : String(Err)
    }`;
    Win.SetContent(Message);
  }

  function HasJointBetween(Type, PartA, PartB) {
    return Scene.Items.some((Item) =>
      Item.ClassName === Type &&
      ((Item.C0PartId === PartA.Id && Item.C1PartId === PartB.Id) ||
        (Item.C0PartId === PartB.Id && Item.C1PartId === PartA.Id))
    );
  }

  function JointMatchesPairs(Type, Pairs) {
    if (Type === 'RotateV') {
      return Pairs.some(({ SurfaceA, SurfaceB }) =>
        SurfaceA === 'Hinge' || SurfaceB === 'Hinge'
      );
    }
    if (Type === 'Glue') {
      return Pairs.some(({ SurfaceA, SurfaceB }) =>
        SurfaceA === 'SuperGlue' || SurfaceB === 'SuperGlue'
      );
    }
    if (Type === 'Snap') {
      return Pairs.some(({ SurfaceA, SurfaceB }) =>
        (SurfaceA === 'Inlets' && SurfaceB === 'Studs') ||
        (SurfaceA === 'Studs' && SurfaceB === 'Inlets')
      );
    }
    return false;
  }

  function ApplyJointsForParts(SourceParts) {
    if (!Scene || !window.PartGeometry?.FindTouchingSurfacePairs || !Array.isArray(SourceParts)) {
      return [];
    }
    const SourceSet = new Set(SourceParts.filter((Item) => Item?.ClassName === 'BasePart'));
    if (SourceSet.size === 0) {
      return [];
    }
    const SourceIds = new Set([...SourceSet].map((Item) => Item.Id));
    const RemovedJoints = new Set();

    for (const Item of Scene.Items) {
      if (!IsJointItem(Item)) {
        continue;
      }
      if (!SourceIds.has(Item.C0PartId) && !SourceIds.has(Item.C1PartId)) {
        continue;
      }
      const C0Part = GetItemById(Item.C0PartId);
      const C1Part = GetItemById(Item.C1PartId);
      if (!C0Part || !C1Part || C0Part === C1Part ||
        C0Part.ClassName !== 'BasePart' || C1Part.ClassName !== 'BasePart') {
        RemovedJoints.add(Item);
        continue;
      }
      const Pairs = window.PartGeometry.FindTouchingSurfacePairs(C0Part, C1Part);
      if (!JointMatchesPairs(Item.ClassName, Pairs)) {
        RemovedJoints.add(Item);
      }
    }

    if (RemovedJoints.size > 0) {
      Scene.Items = Scene.Items.filter((Item) => !RemovedJoints.has(Item));
      const Selected = window.Select?.GetSelected?.() ?? [];
      if (Selected.some((Item) => RemovedJoints.has(Item))) {
        window.Select.Set(Selected.filter((Item) => !RemovedJoints.has(Item)));
      }
    }

    const BaseParts = Scene.Items.filter((Item) => Item.ClassName === 'BasePart');
    const Created = [];

    for (const PartA of SourceSet) {
      for (const PartB of BaseParts) {
        if (PartA === PartB || (SourceSet.has(PartB) && PartA.Id > PartB.Id)) {
          continue;
        }
        const Pairs = window.PartGeometry.FindTouchingSurfacePairs(PartA, PartB);
        for (const { SurfaceA, SurfaceB } of Pairs) {
          if (SurfaceA === 'Hinge' || SurfaceB === 'Hinge') {
            const C0Part = SurfaceA === 'Hinge' ? PartA : PartB;
            const C1Part = C0Part === PartA ? PartB : PartA;
            if (!HasJointBetween('RotateV', C0Part, C1Part)) {
              const Joint = {
                Id: GenerateId(),
                Name: 'RotateV',
                ClassName: 'RotateV',
                ParentId: C0Part.Id,
                C0PartId: C0Part.Id,
                C1PartId: C1Part.Id,
                C0: [...C0Part.Position],
                C1: [...C1Part.Position]
              };
              Scene.Items.push(Joint);
              Created.push(Joint);
            }
          } else if (SurfaceA === 'SuperGlue' || SurfaceB === 'SuperGlue') {
            const C0Part = SurfaceA === 'SuperGlue' ? PartA : PartB;
            const C1Part = C0Part === PartA ? PartB : PartA;
            if (!HasJointBetween('Glue', C0Part, C1Part)) {
              const Joint = {
                Id: GenerateId(),
                Name: 'Glue',
                ClassName: 'Glue',
                ParentId: C0Part.Id,
                C0PartId: C0Part.Id,
                C1PartId: C1Part.Id,
                C0: [...C0Part.Position],
                C1: [...C1Part.Position],
                MaxTouchVelocity: 0
              };
              Scene.Items.push(Joint);
              Created.push(Joint);
            }
          } else if ((SurfaceA === 'Inlets' && SurfaceB === 'Studs') ||
            (SurfaceA === 'Studs' && SurfaceB === 'Inlets')) {
            const C0Part = (!PartA.Lock && PartA.Name !== 'Baseplate') ? PartA : PartB;
            const C1Part = C0Part === PartA ? PartB : PartA;
            if (!HasJointBetween('Snap', C0Part, C1Part)) {
              const Joint = {
                Id: GenerateId(),
                Name: 'Snap',
                ClassName: 'Snap',
                ParentId: C0Part.Id,
                C0PartId: C0Part.Id,
                C1PartId: C1Part.Id,
                C0: [...C0Part.Position],
                C1: [...C1Part.Position]
              };
              Scene.Items.push(Joint);
              Created.push(Joint);
            }
          }
        }
      }
    }

    if (Created.length > 0 || RemovedJoints.size > 0) {
      RenderRows();
    }
    return Created;
  }

  function SyncJointOffsets(ChangedItems) {
    if (!Scene) {
      return;
    }
    const ChangedIds = new Set(ChangedItems.map((Item) => Item.Id));
    const UpdatedJoints = [];
    for (const Item of Scene.Items) {
      if (!IsJointItem(Item)) {
        continue;
      }
      if (!ChangedIds.has(Item.C0PartId) && !ChangedIds.has(Item.C1PartId)) {
        continue;
      }
      const C0Part = GetItemById(Item.C0PartId);
      const C1Part = GetItemById(Item.C1PartId);
      if (C0Part && Array.isArray(C0Part.Position)) {
        Item.C0 = [...C0Part.Position];
      }
      if (C1Part && Array.isArray(C1Part.Position)) {
        Item.C1 = [...C1Part.Position];
      }
      UpdatedJoints.push(Item);
    }
    if (UpdatedJoints.length > 0) {
      document.dispatchEvent(new CustomEvent('SceneJointChanged', {
        detail: { Items: UpdatedJoints }
      }));
    }
  }

  async function Load(Win) {
    try {
      const LoadedScene = await LoadPlace();
      await window.BrickColor.Ready;
      if (!PlaceOpen) {
        return;
      }
      Scene = LoadedScene;
      if (!Scene || !Array.isArray(Scene.Items)) {
        throw new TypeError('The place Scene.json must contain an Items array');
      }

      Rows = document.createElement('ul');
      Rows.className = 'ExplorerList ExplorerTree';
      Rows.setAttribute('role', 'tree');
      Rows.setAttribute('aria-multiselectable', 'true');
      Rows.setAttribute('aria-label', 'Workspace hierarchy');

      ValidateSceneItems(Scene.Items);
      GetWorkspace();
      NormalizeHierarchy(Scene.Items);
      RenderRows();
      document.addEventListener('SceneSelectionChange', (Event) => {
        SyncSelection(Event.detail.Items);
      });
      document.addEventListener('pointerdown', HandlePointerDown, true);
      document.addEventListener('pointermove', HandlePointerMove, true);
      document.addEventListener('pointerup', HandlePointerUp, true);
      document.addEventListener('click', HandleItemClick);
      Win.SetContent(Rows);
      window.DragSelection.AttachExplorer(Rows);
      NotifySceneChanged();
      window.Select.Clear();
      document.dispatchEvent(new Event('PlaceLoaded'));
    } catch (Err) {
      ShowLoadError(Win, Err);
      throw Err;
    }
  }

  function RefreshItem(Item) {
    if (!Rows) {
      return;
    }
    for (const El of Rows.querySelectorAll('[data-explorer-id]')) {
      if (El.SceneItem === Item &&
        (El.classList.contains('ExplorerItem') || El.classList.contains('ExplorerFolderName'))) {
        El.textContent = Item.Name;
      }
    }
  }

  async function AddItem(Shape) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }

    const Sizes = {
      Block: [4, 1.2, 2],
      Ball: [2, 2, 2],
      Cylinder: [2, 2, 2],
      Wedge: [4, 1.2, 2]
    };
    const Size = Sizes[Shape];
    if (!Size) {
      throw new Error(`Unknown part shape: ${Shape}`);
    }

    const Name = Shape;

    const PartTop = Scene.Items.reduce((MaxTop, Item) => {
      if (Item.ClassName !== 'BasePart' || !Array.isArray(Item.Position) || !Array.isArray(Item.Size)) {
        return MaxTop;
      }
      const Top = Item.Position[1] + Item.Size[1] / 2;
      return Number.isFinite(Top) ? Math.max(MaxTop, Top) : MaxTop;
    }, 0);
    const Item = {
      Id: GenerateId(),
      ParentId: 'Workspace',
      Name,
      ClassName: 'BasePart',
      Shape,
      Position: [0, PartTop + Size[1] / 2, 0],
      Size,
      BrickColor: window.BrickColor.Default,
      CanSizePlate: false,
      Lock: false,
      Anchored: false,
      CanCollide: true,
      Transparency: 0,
      Reflectance: 0,
      Mirror: 0,
      SurfaceType: window.PartGeometry
        ? window.PartGeometry.GetDefaultSurfaceTypes(Shape)
        : {
          Top: Shape === 'Block' ? 'Studs' : 'Smooth',
          Bottom: Shape === 'Block' || Shape === 'Wedge' ? 'Inlets' : 'Smooth',
          Left: 'Smooth',
          Right: 'Smooth',
          Front: 'Smooth',
          Back: 'Smooth'
        }
    };
    if (Shape !== 'Ball' && Shape !== 'Cylinder') {
      Item.FormFactor = 'Brick';
    }
    const BeforeScene = CloneScene();
    const PreviousLength = Scene.Items.length;
    Scene.Items.push(Item);
    ApplyJointsForParts([Item]);
    RenderRows();

    try {
      await SaveScene();
    } catch (Err) {
      Scene.Items.length = PreviousLength;
      RenderRows();
      throw Err;
    }

    NotifySceneChanged();
    window.Undo?.Record(BeforeScene);
    window.Select.Set([Item]);
    return Item;
  }

  async function DeleteSelected() {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }
    if (DeletePending) {
      return false;
    }

    const SelectedItems = window.Select.GetSelected()
      .filter((Item) => Scene.Items.includes(Item));
    if (SelectedItems.length === 0) {
      return false;
    }

    const ToDeleteIds = new Set(SelectedItems.map((Item) => Item.Id));
    let Added = true;
    while (Added) {
      Added = false;
      for (const Item of Scene.Items) {
        if (ToDeleteIds.has(Item.Id)) {
          continue;
        }
        if (ToDeleteIds.has(Item.ParentId) ||
          (IsJointItem(Item) &&
            (ToDeleteIds.has(Item.C0PartId) || ToDeleteIds.has(Item.C1PartId)))) {
          ToDeleteIds.add(Item.Id);
          Added = true;
        }
      }
    }

    const BeforeScene = CloneScene();
    const PreviousItems = Scene.Items;
    DeletePending = true;
    Scene.Items = PreviousItems.filter((Item) => !ToDeleteIds.has(Item.Id));
    RenderRows();

    try {
      await SaveScene();
    } catch (Err) {
      Scene.Items = PreviousItems;
      RenderRows();
      throw Err;
    } finally {
      DeletePending = false;
    }

    NotifySceneChanged();
    window.Undo?.Record(BeforeScene);
    window.Select.Clear();
    window.Sound.Play('PaperCrumble');
    return true;
  }

  function GetSelectedParts() {
    if (!PlaceOpen || !Scene || !Rows) {
      return [];
    }
    return window.Select.GetSelected().filter((Item) =>
      Scene.Items.includes(Item) && Item.ClassName === 'BasePart'
    );
  }

  async function InsertClonedParts(SourceItems) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }
    if (ClonePending || !Array.isArray(SourceItems) || SourceItems.length === 0) {
      return [];
    }

    const BeforeScene = CloneScene();
    const PreviousLength = Scene.Items.length;
    const ClonedItems = CloneScene(SourceItems);
    const IdMap = new Map();
    const UsedIds = new Set(['Workspace', ...Scene.Items.map((Item) => Item.Id)]);
    for (const Clone of ClonedItems) {
      const OldId = Clone.Id;
      const NewId = GenerateId(null, UsedIds);
      Clone.Id = NewId;
      if (OldId) {
        IdMap.set(OldId, NewId);
      }
    }
    for (const Clone of ClonedItems) {
      if (IdMap.has(Clone.ParentId)) {
        Clone.ParentId = IdMap.get(Clone.ParentId);
      } else if (Clone.ParentId !== 'Workspace' && !UsedIds.has(Clone.ParentId)) {
        Clone.ParentId = 'Workspace';
      }
      if (Clone.C0PartId && IdMap.has(Clone.C0PartId)) {
        Clone.C0PartId = IdMap.get(Clone.C0PartId);
      }
      if (Clone.C1PartId && IdMap.has(Clone.C1PartId)) {
        Clone.C1PartId = IdMap.get(Clone.C1PartId);
      }
    }

    ValidateSceneItems(ClonedItems);

    ClonePending = true;
    Scene.Items.push(...ClonedItems);
    ApplyJointsForParts(ClonedItems);
    RenderRows();

    try {
      await SaveScene();
    } catch (Err) {
      Scene.Items.length = PreviousLength;
      RenderRows();
      throw Err;
    } finally {
      ClonePending = false;
    }

    NotifySceneChanged();
    window.Undo?.Record(BeforeScene);
    window.Select.Set(ClonedItems);
    window.Sound?.Play('SprayPart');
    return ClonedItems;
  }

  function CopySelected() {
    const Selected = GetSelectedParts();
    if (Selected.length === 0) {
      return false;
    }
    Clipboard = CloneScene(Selected);
    return true;
  }

  async function PasteClipboard() {
    if (Clipboard.length === 0) {
      return [];
    }
    return InsertClonedParts(Clipboard);
  }

  async function DuplicateSelected() {
    const Selected = GetSelectedParts();
    if (Selected.length === 0) {
      return [];
    }
    return InsertClonedParts(Selected);
  }

  function UpdateItemPositions(Updates, UpdateShadows = false) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }
    if (!Array.isArray(Updates)) {
      throw new TypeError('Position updates must be an array');
    }

    for (const { Item, Position } of Updates) {
      if (!Scene.Items.includes(Item)) {
        throw new Error('Cannot move an item outside the open scene');
      }
      if (!Array.isArray(Position) || Position.length !== 3 ||
        Position.some((Value) => !Number.isFinite(Value))) {
        throw new TypeError('Item positions must contain three finite numbers');
      }
    }

    const UpdatedItems = Updates.map(({ Item }) => Item);
    for (const { Item, Position } of Updates) {
      Item.Position = [...Position];
    }
    SyncJointOffsets(UpdatedItems);

    NotifySceneChanged(UpdateShadows);
    document.dispatchEvent(new CustomEvent('SceneItemPositionChanged', {
      detail: { Items: UpdatedItems }
    }));
  }

  async function CommitItemPositions(Updates, PreviousPositions, BeforeScene) {
    if (!Array.isArray(Updates) || !Array.isArray(PreviousPositions) ||
      Updates.length !== PreviousPositions.length) {
      throw new TypeError('Position history does not match the scene updates');
    }

    const MovedItems = Updates.map(({ Item }) => Item);
    const PreviousItems = [...Scene.Items];
    ApplyJointsForParts(MovedItems);

    try {
      await SaveScene();
    } catch (Err) {
      Scene.Items = PreviousItems;
      RenderRows();
      UpdateItemPositions(Updates.map(({ Item }, Index) => ({
        Item,
        Position: PreviousPositions[Index]
      })), true);
      throw Err;
    }

    NotifySceneChanged(false);
    window.Undo?.Record(BeforeScene);
  }

  function UpdateItemTransforms(Updates, UpdateShadows = true) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }
    if (!Array.isArray(Updates)) {
      throw new TypeError('Transform updates must be an array');
    }

    for (const { Item, Position, Size, Rotation } of Updates) {
      if (!Scene.Items.includes(Item)) {
        throw new Error('Cannot transform an item outside the open scene');
      }
      if (!Array.isArray(Position) || Position.length !== 3 ||
        Position.some((Value) => !Number.isFinite(Value))) {
        throw new TypeError('Item positions must contain three finite numbers');
      }
      if (!Array.isArray(Size) || Size.length !== 3 ||
        Size.some((Value) => !Number.isFinite(Value) || Value <= 0)) {
        throw new TypeError('Item sizes must contain three positive finite numbers');
      }
      if (Rotation !== undefined && Rotation !== null && (!Array.isArray(Rotation) || Rotation.length !== 3 ||
        Rotation.some((Value) => !Number.isFinite(Value)))) {
        throw new TypeError('Item rotations must contain three finite numbers');
      }
    }

    const UpdatedItems = Updates.map(({ Item }) => Item);
    for (const { Item, Position, Size, Rotation } of Updates) {
      Item.Position = [...Position];
      Item.Size = [...Size];
      if (Rotation === null) {
        delete Item.Rotation;
      } else if (Rotation !== undefined) {
        Item.Rotation = [...Rotation];
      }
    }
    SyncJointOffsets(UpdatedItems);

    NotifySceneChanged(UpdateShadows);
    document.dispatchEvent(new CustomEvent('SceneItemPositionChanged', {
      detail: { Items: UpdatedItems }
    }));
    document.dispatchEvent(new CustomEvent('SceneItemSizeChanged', {
      detail: { Items: UpdatedItems }
    }));
  }

  async function CommitItemTransforms(Updates, PreviousTransforms, BeforeScene) {
    if (!Array.isArray(Updates) || !Array.isArray(PreviousTransforms) ||
      Updates.length !== PreviousTransforms.length) {
      throw new TypeError('Transform history does not match the scene updates');
    }

    const MovedItems = Updates.map(({ Item }) => Item);
    const PreviousItems = [...Scene.Items];
    ApplyJointsForParts(MovedItems);

    try {
      await SaveScene();
    } catch (Err) {
      Scene.Items = PreviousItems;
      RenderRows();
      UpdateItemTransforms(Updates.map(({ Item }, Index) => ({
        Item,
        Position: PreviousTransforms[Index].Position,
        Size: PreviousTransforms[Index].Size,
        Rotation: PreviousTransforms[Index].Rotation === undefined
          ? undefined
          : PreviousTransforms[Index].Rotation
      })), true);
      throw Err;
    }

    NotifySceneChanged(true);
    window.Undo?.Record(BeforeScene);
  }

  async function RestoreScene(Snapshot) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('There is no open place to restore');
    }

    const RestoredScene = CloneScene(Snapshot);
    if (!Array.isArray(RestoredScene.Items)) {
      throw new TypeError('The restored scene must contain an Items array');
    }
    ValidateSceneItems(RestoredScene.Items);
    const PreviousScene = CloneScene();
    Scene = RestoredScene;
    GetWorkspace();
    NormalizeHierarchy(Scene.Items);
    RenderRows();
    NotifySceneChanged();
    window.Select.Clear();

    try {
      await SaveScene();
    } catch (Err) {
      Scene = PreviousScene;
      RenderRows();
      NotifySceneChanged();
      window.Select.Clear();
      throw Err;
    }
  }

  function ClosePlace() {
    PlaceOpen = false;
    Scene = null;
    Clipboard = [];
    NotifySceneChanged();
    if (Rows) {
      Rows.replaceChildren();
    }
    window.Select.Clear();
    window.Undo?.Clear();
  }

  document.addEventListener('PlaceClosed', ClosePlace);

  window.Explorer = {
    Load,
    SaveScene,
    SnapshotScene: CloneScene,
    RestoreScene,
    RefreshItem,
    RenderRows,
    NotifySceneChanged,
    GetItems: () => Scene?.Items ?? [],
    GetWorkspace: () => (Scene ? GetWorkspace() : null),
    GetItemById,
    GetParentItem,
    CanReparent,
    SetItemParent,
    SetItemsParent,
    ApplyJointsForParts,
    SyncJointOffsets,
    AddItem,
    DeleteSelected,
    CopySelected,
    PasteClipboard,
    DuplicateSelected,
    UpdateItemPositions,
    CommitItemPositions,
    UpdateItemTransforms,
    CommitItemTransforms
  };
})();
