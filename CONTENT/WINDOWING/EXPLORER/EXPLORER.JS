(() => {
  let Scene;
  let Rows;
  let WinRef = null;
  let EventsBound = false;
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
  let CurrentPlaceRelPath = 'YOURDEFAULTPLACE/MyDefaultPlace.pbxl';
  let CurrentPlaceName = 'MyDefaultPlace.pbxl';
  const CurrentPlaceFormatVersion = 2;
  let PendingOpenRequestId = 0;
  const ExpandedNodes = new Set(['Game', 'Workspace']);
  const GameRoot = {
    Id: 'Game',
    Name: 'Game',
    ClassName: 'Game'
  };

  function CloneScene(Value = Scene) {
    return JSON.parse(JSON.stringify(Value));
  }

  function GetGame() {
    return GameRoot;
  }

  function GetDefaultLighting() {
    const Defaults = window.Lighting?.DefaultSettings;
    return {
      Id: 'Lighting',
      Name: 'Lighting',
      ClassName: 'Lighting',
      Brightness: Defaults?.Brightness ?? 1,
      Ambient: [...(Defaults?.Ambient ?? [148, 148, 148])],
      Shadows: Defaults?.Shadows ?? true,
      Outlines: Defaults?.Outlines ?? false,
      TimeOfDay: Defaults?.TimeOfDay ?? '14:00:00',
      GeographicLatitude: Defaults?.GeographicLatitude ?? 41.7
    };
  }

  function ValidateLighting(LightingObj) {
    if (!LightingObj || typeof LightingObj !== 'object' || Array.isArray(LightingObj)) {
      throw new TypeError('Scene Lighting data must be an object');
    }
    if (LightingObj.Brightness !== undefined &&
      (!Number.isFinite(LightingObj.Brightness) || LightingObj.Brightness < 0)) {
      throw new TypeError('Lighting Brightness must be a non-negative finite number');
    }
    if (LightingObj.Ambient !== undefined &&
      (!Array.isArray(LightingObj.Ambient) || LightingObj.Ambient.length !== 3 ||
        LightingObj.Ambient.some((Val) => !Number.isFinite(Val) || Val < 0 || Val > 255))) {
      throw new TypeError('Lighting Ambient must contain three RGB values between 0 and 255');
    }
    if (LightingObj.Shadows !== undefined && typeof LightingObj.Shadows !== 'boolean') {
      throw new TypeError('Lighting Shadows must be a boolean');
    }
    if (LightingObj.Outlines !== undefined && typeof LightingObj.Outlines !== 'boolean') {
      throw new TypeError('Lighting Outlines must be a boolean');
    }
    if (LightingObj.TimeOfDay !== undefined &&
      !window.Lighting?.ParseTimeOfDay?.(LightingObj.TimeOfDay)) {
      throw new TypeError('Lighting TimeOfDay must use HH:MM:SS format');
    }
    if (LightingObj.GeographicLatitude !== undefined &&
      (!Number.isFinite(LightingObj.GeographicLatitude) ||
        LightingObj.GeographicLatitude < -90 || LightingObj.GeographicLatitude > 90)) {
      throw new TypeError('Lighting GeographicLatitude must be between -90 and 90');
    }
  }

  function GetLighting() {
    const Defaults = GetDefaultLighting();
    if (Scene.Lighting === undefined) {
      Scene.Lighting = Defaults;
    }
    const Lighting = Scene.Lighting;
    ValidateLighting(Lighting);
    Lighting.Id = 'Lighting';
    Lighting.Name = 'Lighting';
    Lighting.ClassName = 'Lighting';
    if (Lighting.Brightness === undefined) {
      Lighting.Brightness = Defaults.Brightness;
    }
    if (Lighting.Ambient === undefined) {
      Lighting.Ambient = [...Defaults.Ambient];
    }
    if (Lighting.Shadows === undefined) {
      Lighting.Shadows = Defaults.Shadows;
    }
    if (Lighting.Outlines === undefined) {
      Lighting.Outlines = Defaults.Outlines;
    }
    if (Lighting.TimeOfDay === undefined) {
      Lighting.TimeOfDay = Defaults.TimeOfDay;
    } else if (window.Lighting?.ParseTimeOfDay) {
      Lighting.TimeOfDay = window.Lighting.ParseTimeOfDay(Lighting.TimeOfDay).Normalized;
    }
    if (Lighting.GeographicLatitude === undefined) {
      Lighting.GeographicLatitude = Defaults.GeographicLatitude;
    }
    return Lighting;
  }

  const ValidWalkAnimations = new Set(['Animation1', 'Animation2', 'Animation3']);
  const ValidFlagControllers = new Set(['Controller1', 'Controller2', 'Controller3', 'Controller4']);
  const ValidImage2DModes = new Set(['Decal', 'Texture']);
  const ValidImage2DFaces = new Set(['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']);
  const ValidDCameraDimensions = new Set(['1.0', '1.5', '2.0', '2.5', '3.0', '3.5', '4.0']);

  function GetDefaultPlayers() {
    return {
      Id: 'Players',
      Name: 'Players',
      ClassName: 'GameFolder',
      WalkSpeed: 16,
      JumpPower: 50,
      AnimationsEnabled: true,
      WalkAnimation: 'Animation1',
      Gravity: 196.2
    };
  }

  function ValidatePlayers(PlayersObj) {
    if (!PlayersObj || typeof PlayersObj !== 'object' || Array.isArray(PlayersObj)) {
      throw new TypeError('Scene Players data must be an object');
    }
    if (PlayersObj.WalkSpeed !== undefined &&
      (!Number.isFinite(PlayersObj.WalkSpeed) || PlayersObj.WalkSpeed < 0)) {
      throw new TypeError('Players WalkSpeed must be a non-negative finite number');
    }
    if (PlayersObj.JumpPower !== undefined &&
      (!Number.isFinite(PlayersObj.JumpPower) || PlayersObj.JumpPower < 0)) {
      throw new TypeError('Players JumpPower must be a non-negative finite number');
    }
    if (PlayersObj.AnimationsEnabled !== undefined && typeof PlayersObj.AnimationsEnabled !== 'boolean') {
      throw new TypeError('Players AnimationsEnabled must be a boolean');
    }
    if (PlayersObj.WalkAnimation !== undefined && !ValidWalkAnimations.has(PlayersObj.WalkAnimation)) {
      throw new TypeError('Players WalkAnimation must be Animation1, Animation2, or Animation3');
    }
    if (PlayersObj.Gravity !== undefined &&
      (!Number.isFinite(PlayersObj.Gravity) || PlayersObj.Gravity < 0)) {
      throw new TypeError('Players Gravity must be a non-negative finite number');
    }
  }

  function GetWorkspace() {
    if (Scene.Workspace === undefined) {
      Scene.Workspace = {
        Id: 'Workspace',
        Name: 'Workspace',
        ClassName: 'Workspace',
        Culling: true
      };
    }

    const Workspace = Scene.Workspace;
    if (!Workspace || typeof Workspace !== 'object' || Array.isArray(Workspace)) {
      throw new TypeError('Scene Workspace data must be an object');
    }
    Workspace.Id = 'Workspace';
    Workspace.Name = 'Workspace';
    Workspace.ClassName = 'Workspace';
    if (typeof Workspace.Culling !== 'boolean') {
      Workspace.Culling = true;
    }
    delete Workspace.RealisticDestruction;
    return Workspace;
  }

  function GetPlayers() {
    const Defaults = GetDefaultPlayers();
    if (Scene.Players === undefined) {
      Scene.Players = Defaults;
    }

    const Players = Scene.Players;
    ValidatePlayers(Players);
    Players.Id = 'Players';
    Players.Name = 'Players';
    Players.ClassName = 'GameFolder';
    if (Players.WalkSpeed === undefined) {
      Players.WalkSpeed = Defaults.WalkSpeed;
    }
    if (Players.JumpPower === undefined) {
      Players.JumpPower = Defaults.JumpPower;
    }
    if (Players.AnimationsEnabled === undefined) {
      Players.AnimationsEnabled = Defaults.AnimationsEnabled;
    }
    if (Players.WalkAnimation === undefined) {
      Players.WalkAnimation = Defaults.WalkAnimation;
    }
    if (Players.Gravity === undefined) {
      Players.Gravity = Defaults.Gravity;
    }
    return Players;
  }

  function GenerateId(Base = 'Item', UsedIds = null) {
    const Taken = UsedIds || new Set([
      'Game',
      'Workspace',
      'Lighting',
      'Players',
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
    const UsedIds = new Set(['Game', 'Workspace', 'Lighting', 'Players']);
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
        (Item.ParentId !== 'Workspace' && Item.ParentId !== 'Players' && Item.ParentId !== 'Lighting' && !ById.has(Item.ParentId)) ||
        Item.ParentId === Item.Id) {
        Item.ParentId = 'Workspace';
      }
    }

    for (const Item of Items) {
      const Seen = new Set([Item.Id]);
      let CursorId = Item.ParentId;
      while (CursorId && CursorId !== 'Workspace' && CursorId !== 'Players' && CursorId !== 'Lighting') {
        if (Seen.has(CursorId)) {
          Item.ParentId = 'Workspace';
          break;
        }
        Seen.add(CursorId);
        CursorId = ById.get(CursorId)?.ParentId || 'Workspace';
      }
    }
  }

  function IsBasePart(Item) {
    return Boolean(Item && (Item.ClassName === 'BasePart' || Item.ClassName === 'SpawnLocation' || Item.ClassName === 'Seat'));
  }

  function IsJointItem(Item) {
    return Boolean(
      Item && (
        Item.ClassName === 'Glue' ||
        Item.ClassName === 'Snap' ||
        Item.ClassName === 'RotateV' ||
        Item.ClassName === 'RotateM'
      )
    );
  }

  function DetectOutdatedPlace(RawScene) {
    if (!RawScene || typeof RawScene !== 'object' || Array.isArray(RawScene)) {
      throw new TypeError('The place Scene.json must be an object');
    }
    if (RawScene.Items !== undefined && !Array.isArray(RawScene.Items)) {
      throw new TypeError('The place Scene.json must contain an Items array');
    }

    const Items = Array.isArray(RawScene.Items) ? RawScene.Items : [];
    const PartCount = Items.filter((Item) => IsBasePart(Item)).length;
    const OldVersion = Number.isFinite(RawScene.FormatVersion) ? RawScene.FormatVersion : null;

    const WorkspaceValidObj = RawScene.Workspace &&
      typeof RawScene.Workspace === 'object' &&
      !Array.isArray(RawScene.Workspace);
    const WorkspaceKeys = WorkspaceValidObj ? Object.keys(RawScene.Workspace) : [];
    const HasOnlyDefaultWorkspaceKeys = WorkspaceKeys.every((Key) =>
      Key === 'Id' || Key === 'Name' || Key === 'ClassName' || Key === 'Culling'
    );
    const IsEmptyPlaceholder = OldVersion === null &&
      Items.length === 0 &&
      RawScene.Lighting === undefined &&
      RawScene.Players === undefined &&
      HasOnlyDefaultWorkspaceKeys;

    if (IsEmptyPlaceholder) {
      return {
        NeedsUpdate: false,
        Reasons: [],
        PartCount: 0,
        ItemCount: 0,
        OldVersion: null
      };
    }

    const Reasons = new Set();
    if (OldVersion === null) {
      Reasons.add(`Uses legacy place format (updating to v${CurrentPlaceFormatVersion})`);
    } else if (OldVersion < CurrentPlaceFormatVersion) {
      Reasons.add(`Place format v${OldVersion} is older than current v${CurrentPlaceFormatVersion}`);
    }

    if (!WorkspaceValidObj || typeof RawScene.Workspace.Culling !== 'boolean') {
      Reasons.add('Missing or incomplete Workspace settings');
    } else if ('RealisticDestruction' in RawScene.Workspace) {
      Reasons.add('Remove deprecated Workspace.RealisticDestruction setting');
    }

    const Lighting = RawScene.Lighting;
    if (!Lighting || typeof Lighting !== 'object' || Array.isArray(Lighting)) {
      Reasons.add('Add missing Lighting settings');
    } else if (
      !Number.isFinite(Lighting.Brightness) || Lighting.Brightness < 0 ||
      !Array.isArray(Lighting.Ambient) || Lighting.Ambient.length !== 3 ||
      Lighting.Ambient.some((Val) => !Number.isFinite(Val) || Val < 0 || Val > 255) ||
      typeof Lighting.Shadows !== 'boolean' ||
      typeof Lighting.Outlines !== 'boolean' ||
      !window.Lighting?.ParseTimeOfDay?.(Lighting.TimeOfDay) ||
      !Number.isFinite(Lighting.GeographicLatitude) ||
      Lighting.GeographicLatitude < -90 || Lighting.GeographicLatitude > 90
    ) {
      Reasons.add('Update missing or invalid Lighting settings');
    }

    const Players = RawScene.Players;
    if (!Players || typeof Players !== 'object' || Array.isArray(Players)) {
      Reasons.add('Add missing Players settings');
    } else if (
      !Number.isFinite(Players.WalkSpeed) || Players.WalkSpeed < 0 ||
      !Number.isFinite(Players.JumpPower) || Players.JumpPower < 0 ||
      typeof Players.AnimationsEnabled !== 'boolean' ||
      !ValidWalkAnimations.has(Players.WalkAnimation) ||
      !Number.isFinite(Players.Gravity) || Players.Gravity < 0
    ) {
      Reasons.add('Update missing or invalid Players settings');
    }

    const ValidSides = new Set(window.PartGeometry?.SurfaceSides ?? ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']);
    const ValidTypes = new Set(window.PartGeometry?.SurfaceTypes ?? ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge', 'Motor']);
    const IsValidVec3 = (Val) => Array.isArray(Val) && Val.length === 3 && Val.every((N) => Number.isFinite(N));

    for (const Item of Items) {
      if (!Item || typeof Item !== 'object') {
        Reasons.add('Repair invalid item entries');
        continue;
      }
      if (typeof Item.Name !== 'string' || typeof Item.Id !== 'string' || !Item.Id) {
        Reasons.add('Fill missing item identifiers or names');
      }
      if (Item.ClassName === 'RotateM' && !Number.isFinite(Item.Speed)) {
        Reasons.add('Add default Speed to RotateM joints');
      }
      if (Item.ClassName === 'Glue' && Item.MaxTouchVelocity === undefined &&
        Number.isFinite(Item.MaxForceVelocity) && Item.MaxForceVelocity >= 0) {
        Reasons.add('Rename Glue MaxForceVelocity to MaxTouchVelocity');
      }
      if (Item.ClassName === 'Flag' &&
        (!ValidFlagControllers.has(Item.Controller) ||
          Item.BrickColor === undefined || !window.BrickColor?.Has?.(Item.BrickColor))) {
        Reasons.add('Update Flag defaults');
      }
      if (Item.ClassName === 'Image2D' && (
        !ValidImage2DFaces.has(Item.Face) ||
        !ValidImage2DModes.has(Item.Mode) ||
        typeof Item.Texture !== 'string' ||
        !Number.isFinite(Item.UnitPerTileH) || Item.UnitPerTileH <= 0 ||
        !Number.isFinite(Item.UnitPerTileV) || Item.UnitPerTileV <= 0 ||
        (Item.Tint !== undefined && Item.Tint !== null && !window.BrickColor?.Has?.(Item.Tint))
      )) {
        Reasons.add('Update Image2D properties');
      }
      if ((Item.ClassName === 'LinearBodyVelocity' || Item.ClassName === 'AngularBodyVelocity') &&
        (!IsValidVec3(Item.Force) || typeof Item.Enabled !== 'boolean')) {
        Reasons.add('Update BodyVelocity defaults');
      }
      if (Item.ClassName === 'DCamera' &&
        (typeof Item.Enabled !== 'boolean' || !ValidDCameraDimensions.has(String(Item.Dimension)))) {
        Reasons.add('Update DCamera defaults');
      }
      if (Item.BrickColor !== undefined && !window.BrickColor?.Has?.(Item.BrickColor)) {
        Reasons.add('Repair legacy BrickColor names');
      }
      if (Item.SurfaceType !== undefined) {
        if (!Item.SurfaceType || typeof Item.SurfaceType !== 'object' || Array.isArray(Item.SurfaceType)) {
          Reasons.add('Repair SurfaceType definitions');
        } else {
          for (const [Side, Type] of Object.entries(Item.SurfaceType)) {
            if (!ValidSides.has(Side) || !ValidTypes.has(Type)) {
              Reasons.add('Repair legacy SurfaceType values');
              break;
            }
          }
        }
      }
      if (
        (Item.CanSizePlate !== undefined && typeof Item.CanSizePlate !== 'boolean') ||
        (Item.Lock !== undefined && typeof Item.Lock !== 'boolean') ||
        (Item.Anchored !== undefined && typeof Item.Anchored !== 'boolean') ||
        (Item.CanCollide !== undefined && typeof Item.CanCollide !== 'boolean') ||
        (Item.Transparency !== undefined && !Number.isFinite(Item.Transparency)) ||
        (Item.Reflectance !== undefined && !Number.isFinite(Item.Reflectance)) ||
        (Item.Mirror !== undefined && !Number.isFinite(Item.Mirror)) ||
        (Item.MaxTouchVelocity !== undefined && (!Number.isFinite(Item.MaxTouchVelocity) || Item.MaxTouchVelocity < 0)) ||
        (Item.Speed !== undefined && !Number.isFinite(Item.Speed)) ||
        (Item.Rotation !== undefined && !IsValidVec3(Item.Rotation)) ||
        (Item.C0 !== undefined && !IsValidVec3(Item.C0)) ||
        (Item.C1 !== undefined && !IsValidVec3(Item.C1))
      ) {
        Reasons.add('Repair invalid item property types');
      }
    }

    return {
      NeedsUpdate: Reasons.size > 0,
      Reasons: [...Reasons],
      PartCount,
      ItemCount: Items.length,
      OldVersion
    };
  }

  function MigrateScene(LoadedScene) {
    if (!LoadedScene || typeof LoadedScene !== 'object' || Array.isArray(LoadedScene)) {
      throw new TypeError('The place Scene.json must be an object');
    }
    if (LoadedScene.Items === undefined) {
      LoadedScene.Items = [];
    }
    if (!Array.isArray(LoadedScene.Items)) {
      throw new TypeError('The place Scene.json must contain an Items array');
    }

    LoadedScene.FormatVersion = CurrentPlaceFormatVersion;

    const WorkspaceDefaults = {
      Id: 'Workspace',
      Name: 'Workspace',
      ClassName: 'Workspace',
      Culling: true
    };
    if (!LoadedScene.Workspace || typeof LoadedScene.Workspace !== 'object' || Array.isArray(LoadedScene.Workspace)) {
      LoadedScene.Workspace = WorkspaceDefaults;
    } else {
      LoadedScene.Workspace.Id = 'Workspace';
      LoadedScene.Workspace.Name = 'Workspace';
      LoadedScene.Workspace.ClassName = 'Workspace';
      if (typeof LoadedScene.Workspace.Culling !== 'boolean') {
        LoadedScene.Workspace.Culling = true;
      }
      delete LoadedScene.Workspace.RealisticDestruction;
    }

    const LightingDefaults = GetDefaultLighting();
    if (!LoadedScene.Lighting || typeof LoadedScene.Lighting !== 'object' || Array.isArray(LoadedScene.Lighting)) {
      LoadedScene.Lighting = LightingDefaults;
    } else {
      if (!Number.isFinite(LoadedScene.Lighting.Brightness) || LoadedScene.Lighting.Brightness < 0) {
        LoadedScene.Lighting.Brightness = LightingDefaults.Brightness;
      }
      if (!Array.isArray(LoadedScene.Lighting.Ambient) || LoadedScene.Lighting.Ambient.length !== 3 ||
        LoadedScene.Lighting.Ambient.some((Val) => !Number.isFinite(Val) || Val < 0 || Val > 255)) {
        LoadedScene.Lighting.Ambient = [...LightingDefaults.Ambient];
      }
      if (typeof LoadedScene.Lighting.Shadows !== 'boolean') {
        LoadedScene.Lighting.Shadows = LightingDefaults.Shadows;
      }
      if (typeof LoadedScene.Lighting.Outlines !== 'boolean') {
        LoadedScene.Lighting.Outlines = LightingDefaults.Outlines;
      }
      if (!window.Lighting?.ParseTimeOfDay?.(LoadedScene.Lighting.TimeOfDay)) {
        LoadedScene.Lighting.TimeOfDay = LightingDefaults.TimeOfDay;
      }
      if (!Number.isFinite(LoadedScene.Lighting.GeographicLatitude) ||
        LoadedScene.Lighting.GeographicLatitude < -90 || LoadedScene.Lighting.GeographicLatitude > 90) {
        LoadedScene.Lighting.GeographicLatitude = LightingDefaults.GeographicLatitude;
      }
    }

    const PlayersDefaults = GetDefaultPlayers();
    if (!LoadedScene.Players || typeof LoadedScene.Players !== 'object' || Array.isArray(LoadedScene.Players)) {
      LoadedScene.Players = PlayersDefaults;
    } else {
      LoadedScene.Players.Id = 'Players';
      LoadedScene.Players.Name = 'Players';
      LoadedScene.Players.ClassName = 'GameFolder';
      if (!Number.isFinite(LoadedScene.Players.WalkSpeed) || LoadedScene.Players.WalkSpeed < 0) {
        LoadedScene.Players.WalkSpeed = PlayersDefaults.WalkSpeed;
      }
      if (!Number.isFinite(LoadedScene.Players.JumpPower) || LoadedScene.Players.JumpPower < 0) {
        LoadedScene.Players.JumpPower = PlayersDefaults.JumpPower;
      }
      if (typeof LoadedScene.Players.AnimationsEnabled !== 'boolean') {
        LoadedScene.Players.AnimationsEnabled = PlayersDefaults.AnimationsEnabled;
      }
      if (!ValidWalkAnimations.has(LoadedScene.Players.WalkAnimation)) {
        LoadedScene.Players.WalkAnimation = PlayersDefaults.WalkAnimation;
      }
      if (!Number.isFinite(LoadedScene.Players.Gravity) || LoadedScene.Players.Gravity < 0) {
        LoadedScene.Players.Gravity = PlayersDefaults.Gravity;
      }
    }

    const ValidSides = new Set(window.PartGeometry?.SurfaceSides ?? ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']);
    const ValidTypes = new Set(window.PartGeometry?.SurfaceTypes ?? ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge', 'Motor']);
    const IsValidVec3 = (Val) => Array.isArray(Val) && Val.length === 3 && Val.every((N) => Number.isFinite(N));

    for (const Item of LoadedScene.Items) {
      if (!Item || typeof Item !== 'object') {
        continue;
      }
      if (typeof Item.Name !== 'string' || !Item.Name) {
        Item.Name = typeof Item.ClassName === 'string' && Item.ClassName ? Item.ClassName : 'Part';
      }
      if (Item.ClassName === 'RotateM' && !Number.isFinite(Item.Speed)) {
        Item.Speed = 5;
      }
      if (Item.ClassName === 'Glue' && Item.MaxTouchVelocity === undefined &&
        Number.isFinite(Item.MaxForceVelocity) && Item.MaxForceVelocity >= 0) {
        Item.MaxTouchVelocity = Item.MaxForceVelocity;
      }
      if (Item.ClassName === 'Flag') {
        if (!ValidFlagControllers.has(Item.Controller)) {
          Item.Controller = 'Controller1';
        }
        if (Item.BrickColor === undefined || !window.BrickColor?.Has?.(Item.BrickColor)) {
          Item.BrickColor = window.BrickColor?.Has?.('Cherry')
            ? 'Cherry'
            : (window.BrickColor?.Default ?? 'Industrial Gray');
        }
      }
      if (Item.ClassName === 'Image2D') {
        if (!ValidImage2DFaces.has(Item.Face)) {
          Item.Face = 'Top';
        }
        if (!ValidImage2DModes.has(Item.Mode)) {
          Item.Mode = 'Decal';
        }
        if (typeof Item.Texture !== 'string') {
          Item.Texture = '';
        }
        if (!Number.isFinite(Item.UnitPerTileH) || Item.UnitPerTileH <= 0) {
          Item.UnitPerTileH = 2;
        }
        if (!Number.isFinite(Item.UnitPerTileV) || Item.UnitPerTileV <= 0) {
          Item.UnitPerTileV = 2;
        }
        if (Item.Tint !== undefined && Item.Tint !== null && !window.BrickColor?.Has?.(Item.Tint)) {
          delete Item.Tint;
        }
      }
      if (Item.ClassName === 'LinearBodyVelocity' || Item.ClassName === 'AngularBodyVelocity') {
        if (!IsValidVec3(Item.Force)) {
          Item.Force = [0, 0, 0];
        }
        if (typeof Item.Enabled !== 'boolean') {
          Item.Enabled = true;
        }
      }
      if (Item.ClassName === 'DCamera') {
        if (typeof Item.Enabled !== 'boolean') {
          Item.Enabled = true;
        }
        if (!ValidDCameraDimensions.has(String(Item.Dimension))) {
          Item.Dimension = '3.0';
        } else {
          Item.Dimension = String(Item.Dimension);
        }
      }
      if (Item.BrickColor !== undefined && !window.BrickColor?.Has?.(Item.BrickColor)) {
        Item.BrickColor = window.BrickColor?.Default ?? 'Industrial Gray';
      }
      if (Item.CanSizePlate !== undefined && typeof Item.CanSizePlate !== 'boolean') {
        Item.CanSizePlate = true;
      }
      if (Item.Lock !== undefined && typeof Item.Lock !== 'boolean') {
        Item.Lock = false;
      }
      if (Item.Anchored !== undefined && typeof Item.Anchored !== 'boolean') {
        Item.Anchored = false;
      }
      if (Item.CanCollide !== undefined && typeof Item.CanCollide !== 'boolean') {
        Item.CanCollide = true;
      }
      for (const NumericProp of ['Transparency', 'Reflectance', 'Mirror']) {
        if (Item[NumericProp] !== undefined && !Number.isFinite(Item[NumericProp])) {
          Item[NumericProp] = 0;
        }
      }
      if (Item.MaxTouchVelocity !== undefined &&
        (!Number.isFinite(Item.MaxTouchVelocity) || Item.MaxTouchVelocity < 0)) {
        Item.MaxTouchVelocity = 0;
      }
      if (Item.Speed !== undefined && !Number.isFinite(Item.Speed)) {
        Item.Speed = 5;
      }
      if (Item.SurfaceType !== undefined) {
        if (!Item.SurfaceType || typeof Item.SurfaceType !== 'object' || Array.isArray(Item.SurfaceType)) {
          Item.SurfaceType = {
            Top: 'Smooth',
            Bottom: 'Smooth',
            Left: 'Smooth',
            Right: 'Smooth',
            Front: 'Smooth',
            Back: 'Smooth'
          };
        } else {
          for (const [Side, Type] of Object.entries(Item.SurfaceType)) {
            if (!ValidSides.has(Side)) {
              delete Item.SurfaceType[Side];
            } else if (!ValidTypes.has(Type)) {
              Item.SurfaceType[Side] = 'Smooth';
            }
          }
        }
      }
      if (Item.Rotation !== undefined && !IsValidVec3(Item.Rotation)) {
        Item.Rotation = [0, 0, 0];
      }
      for (const VecProp of ['C0', 'C1']) {
        if (Item[VecProp] !== undefined && !IsValidVec3(Item[VecProp])) {
          Item[VecProp] = [0, 0, 0];
        }
      }
    }

    return LoadedScene;
  }

  function ValidateSceneItems(Items) {
    const ValidSides = new Set(window.PartGeometry?.SurfaceSides ?? ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']);
    const ValidTypes = new Set(window.PartGeometry?.SurfaceTypes ?? ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge', 'Motor']);
    for (const Item of Items) {
      if (!Item || typeof Item.Name !== 'string') {
        throw new TypeError('Each scene item must have a string Name');
      }
      if (Item.ClassName === 'Flag') {
        if (Item.Controller !== undefined && !ValidFlagControllers.has(Item.Controller)) {
          Item.Controller = 'Controller1';
        }
        if (Item.BrickColor === undefined) {
          Item.BrickColor = window.BrickColor?.Has?.('Cherry')
            ? 'Cherry'
            : (window.BrickColor?.Default ?? 'Industrial Gray');
        }
      }
      if (Item.ClassName === 'Image2D') {
        if (Item.Face !== undefined && !ValidImage2DFaces.has(Item.Face)) {
          Item.Face = 'Top';
        }
        if (Item.Mode !== undefined && !ValidImage2DModes.has(Item.Mode)) {
          Item.Mode = 'Decal';
        }
        if (Item.Texture !== undefined && typeof Item.Texture !== 'string') {
          throw new TypeError(`Image2D "${Item.Name}" has an invalid Texture value`);
        }
        if (Item.UnitPerTileH !== undefined && (!Number.isFinite(Item.UnitPerTileH) || Item.UnitPerTileH <= 0)) {
          throw new TypeError(`Image2D "${Item.Name}" has an invalid UnitPerTileH value`);
        }
        if (Item.UnitPerTileV !== undefined && (!Number.isFinite(Item.UnitPerTileV) || Item.UnitPerTileV <= 0)) {
          throw new TypeError(`Image2D "${Item.Name}" has an invalid UnitPerTileV value`);
        }
        if (Item.Tint !== undefined && Item.Tint !== null && !window.BrickColor.Has(Item.Tint)) {
          delete Item.Tint;
        }
      }
      if (Item.ClassName === 'LinearBodyVelocity' || Item.ClassName === 'AngularBodyVelocity') {
        if (Item.Force !== undefined &&
          (!Array.isArray(Item.Force) || Item.Force.length !== 3 || !Item.Force.every((V) => Number.isFinite(V)))) {
          throw new TypeError(`${Item.ClassName} "${Item.Name}" has an invalid Force value`);
        }
        if (Item.Enabled !== undefined && typeof Item.Enabled !== 'boolean') {
          throw new TypeError(`${Item.ClassName} "${Item.Name}" has an invalid Enabled value`);
        }
      }
      if (Item.ClassName === 'DCamera') {
        if (Item.Enabled !== undefined && typeof Item.Enabled !== 'boolean') {
          Item.Enabled = true;
        }
        if (Item.Dimension !== undefined && !ValidDCameraDimensions.has(String(Item.Dimension))) {
          Item.Dimension = '3.0';
        }
      }
      if (Item.BrickColor !== undefined && !window.BrickColor.Has(Item.BrickColor)) {
        Item.BrickColor = window.BrickColor.Default;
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
      if (Item.Speed !== undefined && !Number.isFinite(Item.Speed)) {
        throw new TypeError(`Motor joint "${Item.Name}" has an invalid Speed value`);
      }
      if (Item.SurfaceType !== undefined) {
        if (!Item.SurfaceType || typeof Item.SurfaceType !== 'object' || Array.isArray(Item.SurfaceType)) {
          throw new TypeError(`Part "${Item.Name}" has an invalid SurfaceType value`);
        }
        for (const [Side, Type] of Object.entries(Item.SurfaceType)) {
          if (!ValidSides.has(Side)) {
            delete Item.SurfaceType[Side];
          } else if (!ValidTypes.has(Type)) {
            Item.SurfaceType[Side] = 'Smooth';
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
    if (Id === 'Game') {
      return GetGame();
    }
    if (Id === 'Workspace') {
      return GetWorkspace();
    }
    if (Id === 'Lighting') {
      return GetLighting();
    }
    if (Id === 'Players') {
      return GetPlayers();
    }
    return Scene.Items.find((Item) => Item.Id === Id) || null;
  }

  function GetParentItem(Item) {
    if (!Scene || !Item || Item === GetGame()) {
      return null;
    }
    if (Item === GetWorkspace() || Item === GetLighting() || Item === GetPlayers()) {
      return GetGame();
    }
    return GetItemById(Item.ParentId || 'Workspace') || GetWorkspace();
  }

  function IsDescendant(Item, PossibleAncestor) {
    if (!Item || !PossibleAncestor) {
      return false;
    }
    if (PossibleAncestor === GetGame()) {
      return Item !== GetGame();
    }
    if (Item === GetGame() || Item === GetWorkspace() || Item === GetLighting() || Item === GetPlayers()) {
      return false;
    }
    const AncestorId = PossibleAncestor === GetWorkspace()
      ? 'Workspace'
      : PossibleAncestor === GetPlayers()
        ? 'Players'
        : PossibleAncestor === GetLighting()
          ? 'Lighting'
          : PossibleAncestor.Id;
    let Current = Item;
    const Seen = new Set();
    while (Current && Current !== GetWorkspace() && Current !== GetPlayers() && Current !== GetLighting()) {
      if (Seen.has(Current)) {
        break;
      }
      Seen.add(Current);
      const ParentId = Current.ParentId || 'Workspace';
      if (ParentId === AncestorId) {
        return true;
      }
      Current = GetItemById(ParentId);
    }
    return false;
  }

  function CanReparent(Item, TargetParent) {
    if (!Scene || !Item || !TargetParent) {
      return false;
    }
    const Game = GetGame();
    const Workspace = GetWorkspace();
    const Lighting = GetLighting();
    const Players = GetPlayers();
    if (Item === Game || Item === Workspace || Item === Lighting || Item === Players || Item === TargetParent) {
      return false;
    }
    if (TargetParent === Game) {
      return false;
    }
    if (TargetParent === Lighting && Item.ClassName !== 'DCamera') {
      return false;
    }
    return !IsDescendant(TargetParent, Item);
  }

  function DecodePlace(ArchiveData) {
    if (ArchiveData && ArchiveData.byteLength === 0) {
      return {
        Workspace: {
          Id: 'Workspace',
          Name: 'Workspace',
          ClassName: 'Workspace',
          Culling: true
        },
        Items: []
      };
    }
    if (!window.fflate) {
      throw new Error('PBXL archive support is unavailable');
    }

    const Archive = window.fflate.unzipSync(new Uint8Array(ArchiveData));
    const SceneKey = Object.keys(Archive).find((Key) => Key.toLowerCase() === 'scene.json');
    const SceneFileData = SceneKey ? Archive[SceneKey] : null;
    if (!SceneFileData) {
      throw new Error('The PBXL place archive does not contain a root Scene.json file');
    }
    return JSON.parse(window.fflate.strFromU8(SceneFileData));
  }

  function GetBackupStorageKey(RelativePath) {
    return `poblox.pbxl.archive:${RelativePath || CurrentPlaceRelPath}`;
  }

  function Uint8ArrayToBase64(Bytes) {
    let Binary = '';
    const ChunkSize = 0x8000;
    for (let Offset = 0; Offset < Bytes.length; Offset += ChunkSize) {
      Binary += String.fromCharCode(...Bytes.subarray(Offset, Offset + ChunkSize));
    }
    return btoa(Binary);
  }

  function Base64ToUint8Array(Base64) {
    const Binary = atob(Base64);
    const Bytes = new Uint8Array(Binary.length);
    for (let Index = 0; Index < Binary.length; Index += 1) {
      Bytes[Index] = Binary.charCodeAt(Index);
    }
    return Bytes;
  }

  function ReadLocalPlaceBackup(RelativePath) {
    try {
      const Encoded = window.localStorage?.getItem(GetBackupStorageKey(RelativePath));
      if (!Encoded) {
        return null;
      }
      return Base64ToUint8Array(Encoded);
    } catch {
      return null;
    }
  }

  function ClearLocalPlaceBackup(RelativePath) {
    try {
      window.localStorage?.removeItem(GetBackupStorageKey(RelativePath));
    } catch {
      // Ignore storage access errors.
    }
  }

  function WriteLocalPlaceBackup(SceneJson, RelativePath) {
    if (!window.fflate) {
      throw new Error('PBXL archive support is unavailable');
    }
    let ArchiveEntries = {};
    const Existing = ReadLocalPlaceBackup(RelativePath);
    if (Existing && Existing.byteLength > 0) {
      try {
        ArchiveEntries = window.fflate.unzipSync(Existing);
      } catch {
        ArchiveEntries = {};
      }
    }
    for (const Key of Object.keys(ArchiveEntries)) {
      if (Key.toLowerCase() === 'scene.json' && Key !== 'Scene.json') {
        delete ArchiveEntries[Key];
      }
    }
    ArchiveEntries['Scene.json'] = window.fflate.strToU8(SceneJson);
    const Archive = window.fflate.zipSync(ArchiveEntries);
    window.localStorage.setItem(GetBackupStorageKey(RelativePath), Uint8ArrayToBase64(Archive));
    window.dispatchEvent(new CustomEvent('PlaceSizeUpdated', {
      detail: { SizeBytes: Archive.length }
    }));
    return Archive.length;
  }

  async function LoadPlace(RelativePath = CurrentPlaceRelPath) {
    const BackupBytes = ReadLocalPlaceBackup(RelativePath);
    if (typeof window.PlaceBridge?.LoadPlace === 'function') {
      try {
        const RemoteScene = await window.PlaceBridge.LoadPlace(RelativePath);
        const IsEmptyPlaceholder = RemoteScene &&
          Array.isArray(RemoteScene.Items) &&
          RemoteScene.Items.length === 0 &&
          RemoteScene.Lighting === undefined &&
          RemoteScene.Players === undefined;
        if (IsEmptyPlaceholder && BackupBytes) {
          return DecodePlace(BackupBytes);
        }
        return RemoteScene;
      } catch (Err) {
        if (BackupBytes) {
          return DecodePlace(BackupBytes);
        }
        throw Err;
      }
    }
    if (navigator.userAgent.includes('Electron') && window.location.protocol === 'file:') {
      throw new Error('Electron place access is unavailable. Close and restart the app.');
    }

    try {
      const Response = await fetch(new URL(`CONTENT/PLACES/${RelativePath}`, document.baseURI));
      if (!Response.ok) {
        throw new Error(`Place request failed with status ${Response.status}`);
      }
      const RemoteScene = DecodePlace(await Response.arrayBuffer());
      if (BackupBytes && Array.isArray(RemoteScene?.Items) && RemoteScene.Items.length === 0) {
        return DecodePlace(BackupBytes);
      }
      return RemoteScene;
    } catch (Err) {
      if (BackupBytes) {
        return DecodePlace(BackupBytes);
      }
      throw Err;
    }
  }

  async function WriteScene(SceneJson, Snapshot, TargetPlacePath = CurrentPlaceRelPath) {
    if (typeof window.PlaceBridge?.SavePlace === 'function') {
      try {
        const Result = await window.PlaceBridge.SavePlace(Snapshot, TargetPlacePath);
        ClearLocalPlaceBackup(TargetPlacePath);
        return Result;
      } catch (BridgeErr) {
        try {
          WriteLocalPlaceBackup(SceneJson, TargetPlacePath);
          return undefined;
        } catch {
          throw BridgeErr;
        }
      }
    }
    if (navigator.userAgent.includes('Electron') && window.location.protocol === 'file:') {
      throw new Error('Electron place saving is unavailable. Close and restart the app.');
    }

    if (typeof window.showSaveFilePicker === 'function') {
      try {
        if (!window.fflate) {
          throw new Error('PBXL archive support is unavailable');
        }
        if (!SceneFile) {
          SceneFile = await window.showSaveFilePicker({
            suggestedName: CurrentPlaceName || 'MyDefaultPlace.pbxl',
            types: [{
              description: 'Poblox place archive',
              accept: { 'application/zip': ['.pbxl', '.PBXL'] }
            }]
          });
        }

        let ArchiveEntries = {};
        try {
          const Existing = await (await SceneFile.getFile()).arrayBuffer();
          if (Existing.byteLength > 0) {
            ArchiveEntries = window.fflate.unzipSync(new Uint8Array(Existing));
          }
        } catch {
          ArchiveEntries = {};
        }
        for (const Key of Object.keys(ArchiveEntries)) {
          if (Key.toLowerCase() === 'scene.json' && Key !== 'Scene.json') {
            delete ArchiveEntries[Key];
          }
        }
        ArchiveEntries['Scene.json'] = window.fflate.strToU8(SceneJson);

        const Writable = await SceneFile.createWritable();
        const Archive = window.fflate.zipSync(ArchiveEntries);
        await Writable.write(Archive);
        await Writable.close();
        ClearLocalPlaceBackup(TargetPlacePath);
        return undefined;
      } catch (PickerErr) {
        if (PickerErr?.name === 'AbortError') {
          throw PickerErr;
        }
      }
    }

    WriteLocalPlaceBackup(SceneJson, TargetPlacePath);
    return undefined;
  }

  function SaveScene() {
    if (!Scene) {
      return Promise.reject(new Error('Scene data has not loaded'));
    }

    const TargetPlacePath = CurrentPlaceRelPath;
    const Snapshot = CloneScene(Scene);
    MigrateScene(Snapshot);
    const SceneJson = `${JSON.stringify(Snapshot, null, 2)}\n`;
    const Pending = SaveQueue.catch(() => {}).then(() => WriteScene(SceneJson, Snapshot, TargetPlacePath));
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

  function IsElementInExplorerView(El, ScrollBox) {
    if (!El || !ScrollBox || typeof ScrollBox.getBoundingClientRect !== 'function') {
      return false;
    }
    const BoxRect = ScrollBox.getBoundingClientRect();
    const ElRect = El.getBoundingClientRect();
    if (BoxRect.height <= 0 || ElRect.height <= 0) {
      return false;
    }
    return ElRect.top >= BoxRect.top && ElRect.bottom <= BoxRect.bottom;
  }

  function RevealSelectionInExplorer(Items) {
    if (!PlaceOpen || !Scene || !Rows || !Array.isArray(Items) || Items.length === 0) {
      return;
    }
    const SceneSet = new Set(Scene.Items);
    const ValidItems = Items.filter((Item) =>
      Item && (SceneSet.has(Item) || Item === GetWorkspace() || Item === GetPlayers() ||
        Item === GetLighting() || Item === GetGame())
    );
    if (ValidItems.length === 0) {
      return;
    }
    ExpandAncestors(ValidItems, true);
    const SelectedSet = new Set(ValidItems);
    const TargetByItem = new Map();
    for (const Row of Rows.querySelectorAll('[role="treeitem"]')) {
      if (Row.SceneItem && SelectedSet.has(Row.SceneItem)) {
        const Target = Row.classList.contains('ExplorerFolder')
          ? (Row.querySelector(':scope > .ExplorerFolderHeader') || Row)
          : Row;
        TargetByItem.set(Row.SceneItem, Target);
      }
    }
    const Targets = ValidItems.map((Item) => TargetByItem.get(Item)).filter(Boolean);
    if (Targets.length === 0) {
      return;
    }
    const ScrollBox = Rows.parentElement;
    const AnyVisible = Targets.some((Target) => IsElementInExplorerView(Target, ScrollBox));
    const LastTarget = Targets[Targets.length - 1];
    if (!AnyVisible) {
      Targets[0].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    } else if (!IsElementInExplorerView(LastTarget, ScrollBox)) {
      LastTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  function NotifySceneChanged(UpdateShadows = true) {
    if (Scene) {
      const Workspace = GetWorkspace();
      window.Culling.SetEnabled(Workspace.Culling);
      window.Lighting?.SetSettings?.(GetLighting());
      const Players = GetPlayers();
      window.Gravity?.SetAcceleration?.(Players.Gravity);
      window.PlayerCharacterController?.SyncFromPlayers?.(Players);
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

  function CreateRowContent(Item) {
    const LabelSpan = document.createElement('span');
    LabelSpan.className = 'ExplorerLabel';
    LabelSpan.textContent = Item.Name;
    if (window.ClassIcons) {
      return [window.ClassIcons.Create(Item), LabelSpan];
    }
    return [LabelSpan];
  }

  function CreateTreeNode(Item, ChildrenMap) {
    const Game = GetGame();
    const Workspace = GetWorkspace();
    const Lighting = GetLighting();
    const Players = GetPlayers();
    const IsGame = Item === Game;
    const IsWorkspace = Item === Workspace;
    const IsLighting = Item === Lighting;
    const IsPlayers = Item === Players;
    const IsService = IsGame || IsWorkspace || IsLighting || IsPlayers;
    const NodeId = Item.Id;
    const Children = IsGame
      ? [Workspace, Players, Lighting]
      : (ChildrenMap.get(NodeId) ?? []);
    const HasChildren = Children.length > 0;

    if (!HasChildren && !IsGame && !IsWorkspace) {
      const Row = document.createElement('li');
      Row.className = IsService ? 'ExplorerItem ExplorerServiceItem' : 'ExplorerItem ExplorerDraggable';
      Row.setAttribute('role', 'treeitem');
      Row.setAttribute('aria-selected', 'false');
      Row.dataset.explorerId = NodeId;
      Row.tabIndex = 0;
      Row.append(...CreateRowContent(Item));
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
    Label.className = IsService
      ? 'ExplorerFolderName ExplorerFolderSelect'
      : 'ExplorerFolderName ExplorerFolderSelect ExplorerDraggable';
    Label.type = 'button';
    Label.append(...CreateRowContent(Item));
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
    const ChildrenMap = BuildChildrenMap();
    Rows.replaceChildren(CreateTreeNode(GetGame(), ChildrenMap));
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
    const NextParentId = TargetParent === GetWorkspace()
      ? 'Workspace'
      : TargetParent === GetPlayers()
        ? 'Players'
        : TargetParent.Id;
    const Movable = Items.filter((Item) =>
      CanReparent(Item, TargetParent) && Item.ParentId !== NextParentId
    );
    if (Movable.length === 0) {
      return false;
    }

    const BeforeScene = CloneScene();
    const PreviousItems = [...Scene.Items];
    const PreviousParents = Movable.map((Item) => Item.ParentId);
    for (const Item of Movable) {
      Item.ParentId = NextParentId;
    }
    const ReplacedImages = OverwriteImage2DFace(Movable.filter((Item) => Item.ClassName === 'Image2D'), false);
    ExpandAncestors(Movable, false);
    RenderRows();
    RevealSelectionInExplorer(window.Select?.GetSelected?.() ?? []);

    if (!window.Toolbar?.IsPlaying?.()) {
      try {
        await SaveScene();
      } catch (Err) {
        Scene.Items = PreviousItems;
        Movable.forEach((Item, Index) => {
          Item.ParentId = PreviousParents[Index];
        });
        RenderRows();
        throw Err;
      }

      window.Undo?.Record(BeforeScene);
    }
    if (ReplacedImages.length > 0 || Movable.some((Item) => Item.ClassName === 'Flag' || Item.ClassName === 'Image2D')) {
      NotifySceneChanged(false);
    }
    document.dispatchEvent(new CustomEvent('SceneHierarchyChanged', { detail: { Items: Movable } }));
    return true;
  }

  function OverwriteImage2DFace(SourceImages, ShouldRender = true) {
    if (!Scene || !Array.isArray(SourceImages) || SourceImages.length === 0) {
      return [];
    }
    const KeepSet = new Set();
    const Slots = new Set();
    for (let Index = SourceImages.length - 1; Index >= 0; Index -= 1) {
      const Img = SourceImages[Index];
      if (!Img || Img.ClassName !== 'Image2D' || !Img.ParentId) {
        continue;
      }
      const Face = ValidImage2DFaces.has(Img.Face) ? Img.Face : 'Top';
      const SlotKey = `${Img.ParentId}::${Face}`;
      if (!Slots.has(SlotKey)) {
        Slots.add(SlotKey);
        KeepSet.add(Img);
      }
    }
    if (Slots.size === 0) {
      return [];
    }
    const Removed = Scene.Items.filter((Item) => {
      if (!Item || Item.ClassName !== 'Image2D' || KeepSet.has(Item) || !Item.ParentId) {
        return false;
      }
      const Face = ValidImage2DFaces.has(Item.Face) ? Item.Face : 'Top';
      return Slots.has(`${Item.ParentId}::${Face}`);
    });
    if (Removed.length === 0) {
      return [];
    }
    const RemoveSet = new Set(Removed);
    Scene.Items = Scene.Items.filter((Item) => !RemoveSet.has(Item));
    const Selected = window.Select?.GetSelected?.() ?? [];
    if (Selected.some((Item) => RemoveSet.has(Item))) {
      window.Select.Set(Selected.filter((Item) => !RemoveSet.has(Item)));
    }
    if (ShouldRender) {
      RenderRows();
    }
    return Removed;
  }

  function SetItemParent(Item, TargetParent) {
    return SetItemsParent([Item], TargetParent);
  }

  function HandleItemClick(Event) {
    if (window.DragSelection?.ConsumeRecentDrag?.('explorer')) {
      IgnoreNextClick = false;
      return;
    }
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
      '.SceneCanvas, .ToolbarTools, .StatsBar, .ExplorerFolder, .PropertiesPanel, .BrickColorMenu, .PropertyDropdownMenu, .ContextMenu'
    )) {
      return;
    }

    window.Select.Clear();
  }

  function HandleContextMenu(Event) {
    if (!PlaceOpen || !Scene || !Rows) {
      return;
    }
    const Target = Event.target;
    if (Target instanceof Element && Target.closest('.ExplorerRenameInput')) {
      return;
    }
    Event.preventDefault();
    if (window.Select?.IsPickingTarget?.()) {
      return;
    }

    const RowEl = Target instanceof Element
      ? Target.closest('.ExplorerItem, .ExplorerFolderSelect')
      : null;
    const ClickedItem = RowEl && Rows.contains(RowEl) ? RowEl.SceneItem : null;
    if (ClickedItem) {
      if (!window.Select.GetSelected().includes(ClickedItem)) {
        window.Select.Set([ClickedItem]);
      }
    } else {
      window.Select.Clear();
    }

    window.ContextMenu?.OpenExplorer?.(Event.clientX, Event.clientY, ClickedItem);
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
    if (Type === 'RotateM') {
      return Pairs.some(({ SurfaceA, SurfaceB }) =>
        SurfaceA === 'Motor' || SurfaceB === 'Motor'
      );
    }
    if (Type === 'RotateV') {
      return Pairs.some(({ SurfaceA, SurfaceB }) =>
        (SurfaceA === 'Hinge' || SurfaceB === 'Hinge') &&
        SurfaceA !== 'Motor' && SurfaceB !== 'Motor'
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
    const SourceSet = new Set(SourceParts.filter((Item) => IsBasePart(Item)));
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
      if (Item.Manual) {
        if ((Item.C0PartId && (!C0Part || !IsBasePart(C0Part))) ||
          (Item.C1PartId && (!C1Part || !IsBasePart(C1Part))) ||
          (C0Part && C1Part && C0Part === C1Part)) {
          RemovedJoints.add(Item);
        }
        continue;
      }
      if (!C0Part || !C1Part || C0Part === C1Part ||
        !IsBasePart(C0Part) || !IsBasePart(C1Part)) {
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

    const BaseParts = Scene.Items.filter((Item) => IsBasePart(Item));
    const Created = [];

    for (const PartA of SourceSet) {
      for (const PartB of BaseParts) {
        if (PartA === PartB || (SourceSet.has(PartB) && PartA.Id > PartB.Id)) {
          continue;
        }
        const Pairs = window.PartGeometry.FindTouchingSurfacePairs(PartA, PartB);
        for (const { SurfaceA, SurfaceB } of Pairs) {
          if (SurfaceA === 'Motor' || SurfaceB === 'Motor') {
            const C0Part = SurfaceA === 'Motor' ? PartA : PartB;
            const C1Part = C0Part === PartA ? PartB : PartA;
            if (!HasJointBetween('RotateM', C0Part, C1Part)) {
              const Joint = {
                Id: GenerateId(),
                Name: 'RotateM',
                ClassName: 'RotateM',
                ParentId: C0Part.Id,
                C0PartId: C0Part.Id,
                C1PartId: C1Part.Id,
                C0: [...C0Part.Position],
                C1: [...C1Part.Position],
                Speed: 5
              };
              Scene.Items.push(Joint);
              Created.push(Joint);
            }
          } else if (SurfaceA === 'Hinge' || SurfaceB === 'Hinge') {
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

  async function OpenPlace(RelativePath = CurrentPlaceRelPath, Name = null) {
    const RequestId = ++PendingOpenRequestId;
    const NextPath = typeof RelativePath === 'string' && RelativePath.trim()
      ? RelativePath.trim()
      : CurrentPlaceRelPath;
    const NextName = Name || NextPath.split('/').pop() || NextPath;
    const HadOpenPlace = PlaceOpen && Boolean(Scene);

    try {
      const RawScene = await LoadPlace(NextPath);
      await window.BrickColor.Ready;
      if (RequestId !== PendingOpenRequestId) {
        return { Opened: false, Stale: true };
      }

      const UpdateReport = DetectOutdatedPlace(RawScene);
      let Updated = false;
      if (UpdateReport.NeedsUpdate && typeof window.Toolbar?.ConfirmPlaceUpdate === 'function') {
        const ShouldUpdate = await window.Toolbar.ConfirmPlaceUpdate({
          Name: NextName,
          RelativePath: NextPath,
          Report: UpdateReport
        });
        if (RequestId !== PendingOpenRequestId) {
          return { Opened: false, Stale: true };
        }
        if (!ShouldUpdate) {
          PlaceOpen = false;
          Scene = null;
          document.dispatchEvent(new CustomEvent('PlaceClosed', {
            detail: { Name: NextName, RelativePath: NextPath, Ignored: true }
          }));
          return { Opened: false, Ignored: true };
        }
        Updated = true;
      }

      const LoadedScene = MigrateScene(CloneScene(RawScene));
      LoadedScene.Items = LoadedScene.Items.filter((Item) => Item && typeof Item === 'object');
      ValidateSceneItems(LoadedScene.Items);
      ValidateLighting(LoadedScene.Lighting);
      ValidatePlayers(LoadedScene.Players);

      if (Updated) {
        const SceneJson = `${JSON.stringify(LoadedScene, null, 2)}\n`;
        const PendingSave = SaveQueue.catch(() => {}).then(() => WriteScene(SceneJson, LoadedScene, NextPath));
        SaveQueue = PendingSave;
        await PendingSave;
        if (RequestId !== PendingOpenRequestId) {
          return { Opened: false, Stale: true };
        }
      }

      PlaceOpen = true;
      Scene = LoadedScene;
      CurrentPlaceRelPath = NextPath;
      CurrentPlaceName = NextName;
      SceneFile = null;
      Clipboard = [];
      ExpandedNodes.clear();
      ExpandedNodes.add('Game');
      ExpandedNodes.add('Workspace');
      window.Undo?.Clear?.();
      GetWorkspace();
      GetLighting();
      GetPlayers();
      NormalizeHierarchy(Scene.Items);

      if (!Rows) {
        Rows = document.createElement('ul');
        Rows.className = 'ExplorerList ExplorerTree';
        Rows.setAttribute('role', 'tree');
        Rows.setAttribute('aria-multiselectable', 'true');
        Rows.setAttribute('aria-label', 'Workspace hierarchy');
        Rows.addEventListener('contextmenu', HandleContextMenu);
      }

      if (WinRef && (!Rows.parentElement || !Rows.isConnected)) {
        WinRef.SetContent(Rows);
      }

      if (!EventsBound) {
        EventsBound = true;
        document.addEventListener('SceneSelectionChange', (Event) => {
          const NextItems = Event.detail?.Items ?? [];
          SyncSelection(NextItems);
          RevealSelectionInExplorer(NextItems);
        });
        document.addEventListener('pointerdown', HandlePointerDown, true);
        document.addEventListener('pointermove', HandlePointerMove, true);
        document.addEventListener('pointerup', HandlePointerUp, true);
        document.addEventListener('click', HandleItemClick);
        window.DragSelection.AttachExplorer(Rows);
      }

      RenderRows();
      NotifySceneChanged();
      window.Select.Clear();
      document.dispatchEvent(new CustomEvent('PlaceLoaded', {
        detail: { Name: CurrentPlaceName, RelativePath: CurrentPlaceRelPath, Updated }
      }));
      return { Opened: true, Updated };
    } catch (Err) {
      if (!HadOpenPlace) {
        PlaceOpen = false;
      }
      throw Err;
    }
  }

  async function Load(Win) {
    WinRef = Win;
    try {
      await OpenPlace(CurrentPlaceRelPath, CurrentPlaceName);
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
        const LabelSpan = El.querySelector('.ExplorerLabel');
        if (LabelSpan) {
          LabelSpan.textContent = Item.Name;
        } else {
          El.textContent = Item.Name;
        }
      }
    }
  }

  function ResolveInsertParentId(PreferredParentId, FallbackParentId = 'Workspace') {
    if (typeof PreferredParentId === 'string' && PreferredParentId) {
      if (PreferredParentId === 'Workspace' || PreferredParentId === 'Players' || GetItemById(PreferredParentId)) {
        return PreferredParentId;
      }
    }
    return FallbackParentId;
  }

  async function AddItem(Shape, Options = {}) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }

    const SelectedParts = (window.Select?.GetSelected?.() ?? []).filter((Selected) =>
      Scene.Items.includes(Selected) && IsBasePart(Selected)
    );

    if (Shape === 'Flag') {
      const TargetPart = SelectedParts[0] || null;
      const ParentId = ResolveInsertParentId(Options?.ParentId, TargetPart ? TargetPart.Id : 'Workspace');
      const DefaultColor = window.BrickColor?.Has?.('Cherry')
        ? 'Cherry'
        : (window.BrickColor?.Default ?? 'Industrial Gray');
      const Item = {
        Id: GenerateId('Flag'),
        ParentId,
        Name: 'Flag',
        ClassName: 'Flag',
        BrickColor: DefaultColor,
        Controller: 'Controller1'
      };
      const BeforeScene = CloneScene();
      const PreviousLength = Scene.Items.length;
      Scene.Items.push(Item);
      if (ParentId !== 'Workspace') {
        ExpandedNodes.add(ParentId);
      }
      RenderRows();

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
        } catch (Err) {
          Scene.Items.length = PreviousLength;
          RenderRows();
          throw Err;
        }
        window.Undo?.Record(BeforeScene);
      }

      NotifySceneChanged(false);
      window.Select.Set([Item]);
      return Item;
    }

    if (Shape === 'Image2D') {
      const TargetPart = SelectedParts[0] || null;
      const ParentId = ResolveInsertParentId(Options?.ParentId, TargetPart ? TargetPart.Id : 'Workspace');
      const Face = ValidImage2DFaces.has(Options?.Face) ? Options.Face : 'Top';
      const Mode = ValidImage2DModes.has(Options?.Mode) ? Options.Mode : 'Decal';
      const Item = {
        Id: GenerateId('Image2D'),
        ParentId,
        Name: 'Image2D',
        ClassName: 'Image2D',
        Face,
        Mode,
        Texture: typeof Options?.Texture === 'string' ? Options.Texture : '',
        UnitPerTileH: Number.isFinite(Options?.UnitPerTileH) && Options.UnitPerTileH > 0 ? Options.UnitPerTileH : 2,
        UnitPerTileV: Number.isFinite(Options?.UnitPerTileV) && Options.UnitPerTileV > 0 ? Options.UnitPerTileV : 2
      };
      if (Options?.Tint && window.BrickColor?.Has?.(Options.Tint)) {
        Item.Tint = Options.Tint;
      }
      const BeforeScene = CloneScene();
      const PreviousItems = [...Scene.Items];
      Scene.Items.push(Item);
      OverwriteImage2DFace([Item], false);
      if (ParentId !== 'Workspace') {
        ExpandedNodes.add(ParentId);
      }
      RenderRows();

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
        } catch (Err) {
          Scene.Items = PreviousItems;
          RenderRows();
          throw Err;
        }
        window.Undo?.Record(BeforeScene);
      }

      NotifySceneChanged(false);
      window.Select.Set([Item]);
      return Item;
    }

    if (Shape === 'LinearBodyVelocity' || Shape === 'AngularBodyVelocity') {
      const ParentId = ResolveInsertParentId(Options?.ParentId, SelectedParts[0] ? SelectedParts[0].Id : 'Workspace');
      const Item = {
        Id: GenerateId(Shape),
        ParentId,
        Name: Shape,
        ClassName: Shape,
        Force: [0, 0, 0],
        Enabled: true
      };
      const BeforeScene = CloneScene();
      const PreviousLength = Scene.Items.length;
      Scene.Items.push(Item);
      if (ParentId !== 'Workspace') {
        ExpandedNodes.add(ParentId);
      }
      RenderRows();

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
        } catch (Err) {
          Scene.Items.length = PreviousLength;
          RenderRows();
          throw Err;
        }
        window.Undo?.Record(BeforeScene);
      }

      NotifySceneChanged(false);
      window.Select.Set([Item]);
      return Item;
    }

    if (Shape === 'DCamera') {
      const ParentId = ResolveInsertParentId(Options?.ParentId, 'Lighting');
      const Dimension = ValidDCameraDimensions.has(String(Options?.Dimension))
        ? String(Options.Dimension)
        : '3.0';
      const Item = {
        Id: GenerateId('DCamera'),
        ParentId,
        Name: 'DCamera',
        ClassName: 'DCamera',
        Enabled: true,
        Dimension
      };
      const BeforeScene = CloneScene();
      const PreviousLength = Scene.Items.length;
      Scene.Items.push(Item);
      if (ParentId !== 'Workspace') {
        ExpandedNodes.add(ParentId);
      }
      RenderRows();

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
        } catch (Err) {
          Scene.Items.length = PreviousLength;
          RenderRows();
          throw Err;
        }
        window.Undo?.Record(BeforeScene);
      }

      NotifySceneChanged(false);
      window.Select.Set([Item]);
      return Item;
    }

    if (Shape === 'RotateV' || Shape === 'RotateM' || Shape === 'Glue' || Shape === 'Snap') {
      const C0Part = SelectedParts[0] || null;
      const C1Part = SelectedParts[1] || null;
      const ParentId = ResolveInsertParentId(Options?.ParentId, C0Part ? C0Part.Id : 'Workspace');
      const Item = {
        Id: GenerateId(Shape),
        Name: Shape,
        ClassName: Shape,
        ParentId,
        C0PartId: C0Part ? C0Part.Id : null,
        C1PartId: C1Part ? C1Part.Id : null,
        C0: C0Part && Array.isArray(C0Part.Position) ? [...C0Part.Position] : [0, 0, 0],
        C1: C1Part && Array.isArray(C1Part.Position) ? [...C1Part.Position] : [0, 0, 0],
        Manual: true
      };
      if (Shape === 'RotateM') {
        Item.Speed = 5;
      } else if (Shape === 'Glue') {
        Item.MaxTouchVelocity = 0;
      }
      const BeforeScene = CloneScene();
      const PreviousLength = Scene.Items.length;
      Scene.Items.push(Item);
      if (ParentId !== 'Workspace') {
        ExpandedNodes.add(ParentId);
      }
      RenderRows();

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
        } catch (Err) {
          Scene.Items.length = PreviousLength;
          RenderRows();
          throw Err;
        }
        window.Undo?.Record(BeforeScene);
      }

      NotifySceneChanged(false);
      window.Select.Set([Item]);
      return Item;
    }

    const Sizes = {
      Block: [4, 1.2, 2],
      Ball: [2, 2, 2],
      Cylinder: [2, 2, 2],
      Wedge: [4, 1.2, 2],
      SpawnLocation: [6, 1.2, 6],
      Seat: [4, 1.2, 2]
    };
    const Size = Sizes[Shape];
    if (!Size) {
      throw new Error(`Unknown part shape: ${Shape}`);
    }

    const IsSpawn = Shape === 'SpawnLocation';
    const IsSeat = Shape === 'Seat';
    const PartShape = IsSpawn || IsSeat ? 'Block' : Shape;
    const ClassName = IsSpawn ? 'SpawnLocation' : (IsSeat ? 'Seat' : 'BasePart');
    const Name = Shape;
    const ParentId = ResolveInsertParentId(Options?.ParentId, 'Workspace');

    let Position;
    if (window.Render?.GetSpawnPosition) {
      Position = window.Render.GetSpawnPosition(Size, Scene.Items, Options?.Pointer || null);
    } else {
      const HalfX = Size[0] / 2;
      const HalfZ = Size[2] / 2;
      const LocalTop = Scene.Items.reduce((MaxTop, Existing) => {
        if (!IsBasePart(Existing) || !Array.isArray(Existing.Position) || !Array.isArray(Existing.Size)) {
          return MaxTop;
        }
        const Half = window.PartGeometry
          ? window.PartGeometry.GetWorldHalfExtents(Existing)
          : [Existing.Size[0] / 2, Existing.Size[1] / 2, Existing.Size[2] / 2];
        const OverlapX = Math.min(HalfX, Existing.Position[0] + Half[0]) -
          Math.max(-HalfX, Existing.Position[0] - Half[0]);
        const OverlapZ = Math.min(HalfZ, Existing.Position[2] + Half[2]) -
          Math.max(-HalfZ, Existing.Position[2] - Half[2]);
        if (OverlapX <= 0.005 || OverlapZ <= 0.005) {
          return MaxTop;
        }
        const Top = Existing.Position[1] + Half[1];
        return Number.isFinite(Top) ? Math.max(MaxTop, Top) : MaxTop;
      }, 0);
      Position = [0, Number((LocalTop + Size[1] / 2).toFixed(4)), 0];
    }

    const SurfaceType = window.PartGeometry
      ? window.PartGeometry.GetDefaultSurfaceTypes(PartShape)
      : {
        Top: PartShape === 'Block' ? 'Studs' : 'Smooth',
        Bottom: PartShape === 'Block' || PartShape === 'Wedge' ? 'Inlets' : 'Smooth',
        Left: 'Smooth',
        Right: 'Smooth',
        Front: 'Smooth',
        Back: 'Smooth'
      };
    if (IsSpawn || IsSeat) {
      SurfaceType.Top = 'Smooth';
    }

    const Item = {
      Id: GenerateId(IsSpawn ? 'SpawnLocation' : (IsSeat ? 'Seat' : 'Item')),
      ParentId,
      Name,
      ClassName,
      Shape: PartShape,
      Position,
      Size,
      BrickColor: window.BrickColor.Default,
      CanSizePlate: false,
      Lock: false,
      Anchored: IsSpawn,
      CanCollide: true,
      Transparency: 0,
      Reflectance: 0,
      Mirror: 0,
      SurfaceType
    };
    if (PartShape !== 'Ball' && PartShape !== 'Cylinder') {
      Item.FormFactor = 'Brick';
    }
    const BeforeScene = CloneScene();
    const PreviousLength = Scene.Items.length;
    Scene.Items.push(Item);
    if (IsSpawn) {
      const UsedIds = new Set(['Game', 'Workspace', 'Lighting', 'Players', ...Scene.Items.map((Entry) => Entry.Id)]);
      Scene.Items.push({
        Id: GenerateId('Image2D', UsedIds),
        ParentId: Item.Id,
        Name: 'Image2D',
        ClassName: 'Image2D',
        Face: 'Top',
        Mode: 'Decal',
        Texture: 'CONTENT/TEXTURES/SPAWN.svg',
        UnitPerTileH: 2,
        UnitPerTileV: 2
      });
    }
    if (ParentId !== 'Workspace') {
      ExpandedNodes.add(ParentId);
    }
    ApplyJointsForParts([Item]);
    RenderRows();

    if (!window.Toolbar?.IsPlaying?.()) {
      try {
        await SaveScene();
      } catch (Err) {
        Scene.Items.length = PreviousLength;
        RenderRows();
        throw Err;
      }
      window.Undo?.Record(BeforeScene);
    }

    NotifySceneChanged();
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

    if (!window.Toolbar?.IsPlaying?.()) {
      try {
        await SaveScene();
      } catch (Err) {
        Scene.Items = PreviousItems;
        RenderRows();
        throw Err;
      } finally {
        DeletePending = false;
      }
      window.Undo?.Record(BeforeScene);
    } else {
      DeletePending = false;
    }

    NotifySceneChanged();
    window.Select.Clear();
    window.Sound.Play('PaperCrumble');
    return true;
  }

  function GetDescendantBaseParts(Input) {
    if (!Scene || !Array.isArray(Scene.Items)) {
      return [];
    }
    const Roots = Array.isArray(Input) ? Input : [Input];
    const ChildrenByParent = new Map();
    for (const Item of Scene.Items) {
      if (!Item) {
        continue;
      }
      const ParentId = Item.ParentId || 'Workspace';
      let List = ChildrenByParent.get(ParentId);
      if (!List) {
        List = [];
        ChildrenByParent.set(ParentId, List);
      }
      List.push(Item);
    }

    const Result = [];
    const SeenParts = new Set();
    const VisitedContainers = new Set();
    const Stack = [];
    for (let Index = Roots.length - 1; Index >= 0; Index -= 1) {
      if (Roots[Index]) {
        Stack.push(Roots[Index]);
      }
    }

    while (Stack.length > 0) {
      const Current = Stack.pop();
      if (!Current) {
        continue;
      }
      if (IsBasePart(Current)) {
        if (!SeenParts.has(Current)) {
          SeenParts.add(Current);
          Result.push(Current);
        }
        continue;
      }
      if (Current.ClassName !== 'Model' && Current.ClassName !== 'PlayerModel' && Current.ClassName !== 'GameFolder') {
        continue;
      }
      if (VisitedContainers.has(Current.Id)) {
        continue;
      }
      VisitedContainers.add(Current.Id);
      const Children = ChildrenByParent.get(Current.Id) ?? [];
      for (let Index = Children.length - 1; Index >= 0; Index -= 1) {
        Stack.push(Children[Index]);
      }
    }
    return Result;
  }

  function GetTopmostModel(Item) {
    if (!Item || !Scene) {
      return null;
    }
    let TopModel = (Item.ClassName === 'Model' || Item.ClassName === 'PlayerModel') ? Item : null;
    const Visited = new Set([Item.Id]);
    let Cursor = GetParentItem(Item);
    while (Cursor && Cursor !== GetWorkspace() && Cursor !== GetGame() && Cursor !== GetLighting() && Cursor !== GetPlayers()) {
      if (Visited.has(Cursor.Id)) {
        break;
      }
      Visited.add(Cursor.Id);
      if (Cursor.ClassName === 'Model' || Cursor.ClassName === 'PlayerModel') {
        TopModel = Cursor;
      }
      Cursor = GetParentItem(Cursor);
    }
    return TopModel;
  }

  function ExpandAncestors(Input, ShouldRender = true) {
    if (!Scene || !Rows) {
      return false;
    }
    const List = Array.isArray(Input) ? Input : [Input];
    let Changed = false;
    for (const Item of List) {
      if (!Item) {
        continue;
      }
      const Visited = new Set([Item.Id]);
      let Cursor = GetParentItem(Item);
      while (Cursor) {
        if (Cursor.Id && !ExpandedNodes.has(Cursor.Id)) {
          ExpandedNodes.add(Cursor.Id);
          Changed = true;
        }
        if (Cursor === GetGame() || Visited.has(Cursor.Id)) {
          break;
        }
        Visited.add(Cursor.Id);
        Cursor = GetParentItem(Cursor);
      }
    }
    if (Changed && ShouldRender) {
      RenderRows();
    }
    return Changed;
  }

  function CollectSubtreeItems(Roots) {
    if (!Scene || !Array.isArray(Roots) || Roots.length === 0) {
      return [];
    }
    const SelectedSet = new Set(Roots.filter((Item) => Scene.Items.includes(Item)));
    const IncludedIds = new Set([...SelectedSet].map((Item) => Item.Id));
    let Added = true;
    while (Added) {
      Added = false;
      for (const Item of Scene.Items) {
        if (!Item || IncludedIds.has(Item.Id)) {
          continue;
        }
        if (IncludedIds.has(Item.ParentId)) {
          IncludedIds.add(Item.Id);
          Added = true;
        }
      }
    }
    return Scene.Items.filter((Item) =>
      IncludedIds.has(Item.Id) &&
      (!IsJointItem(Item) || (IncludedIds.has(Item.C0PartId) && IncludedIds.has(Item.C1PartId)))
    );
  }

  function GetSelectedParts() {
    if (!PlaceOpen || !Scene || !Rows) {
      return [];
    }
    return window.Select.GetSelected().filter((Item) =>
      Scene.Items.includes(Item) && IsBasePart(Item)
    );
  }

  function GetSelectedCopyable() {
    if (!PlaceOpen || !Scene || !Rows) {
      return [];
    }
    const Selected = window.Select.GetSelected().filter((Item) =>
      Scene.Items.includes(Item) && !IsJointItem(Item)
    );
    return CollectSubtreeItems(Selected);
  }

  async function GroupSelected() {
    if (!PlaceOpen || !Scene || !Rows) {
      return null;
    }
    const Selected = window.Select.GetSelected().filter((Item) =>
      Scene.Items.includes(Item) && !IsJointItem(Item)
    );
    const SelectedSet = new Set(Selected);
    const TopSelected = Selected.filter((Item) => {
      let Cursor = GetParentItem(Item);
      while (Cursor && Cursor !== GetWorkspace() && Cursor !== GetGame()) {
        if (SelectedSet.has(Cursor)) {
          return false;
        }
        Cursor = GetParentItem(Cursor);
      }
      return true;
    });
    if (TopSelected.length < 2) {
      return null;
    }

    const FirstParent = TopSelected[0].ParentId || 'Workspace';
    const CommonParentId = TopSelected.every((Item) => (Item.ParentId || 'Workspace') === FirstParent)
      ? FirstParent
      : 'Workspace';

    const BeforeScene = CloneScene();
    const PreviousParents = TopSelected.map((Item) => Item.ParentId);
    const Model = {
      Id: GenerateId(),
      ParentId: CommonParentId,
      Name: 'Model',
      ClassName: 'Model'
    };

    const FirstIndex = Scene.Items.findIndex((Item) => TopSelected.includes(Item));
    if (FirstIndex >= 0) {
      Scene.Items.splice(FirstIndex, 0, Model);
    } else {
      Scene.Items.push(Model);
    }
    for (const Item of TopSelected) {
      Item.ParentId = Model.Id;
    }
    ExpandedNodes.delete(Model.Id);
    if (CommonParentId && CommonParentId !== 'Workspace') {
      ExpandedNodes.add(CommonParentId);
    }
    RenderRows();

    if (!window.Toolbar?.IsPlaying?.()) {
      try {
        await SaveScene();
      } catch (Err) {
        const ModelIndex = Scene.Items.indexOf(Model);
        if (ModelIndex >= 0) {
          Scene.Items.splice(ModelIndex, 1);
        }
        TopSelected.forEach((Item, Index) => {
          Item.ParentId = PreviousParents[Index];
        });
        RenderRows();
        throw Err;
      }
      window.Undo?.Record(BeforeScene);
    }

    window.Select.Set([Model]);
    document.dispatchEvent(new CustomEvent('SceneHierarchyChanged', { detail: { Items: TopSelected } }));
    return Model;
  }

  async function InsertClonedParts(SourceItems, TargetParentId = null) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('Scene data has not loaded');
    }
    if (ClonePending || !Array.isArray(SourceItems) || SourceItems.length === 0) {
      return [];
    }

    const ValidTargetParent = typeof TargetParentId === 'string' && TargetParentId &&
      (TargetParentId === 'Workspace' || TargetParentId === 'Players' || Boolean(GetItemById(TargetParentId)))
      ? TargetParentId
      : null;

    const BeforeScene = CloneScene();
    const PreviousLength = Scene.Items.length;
    const ClonedItems = CloneScene(SourceItems);
    const IdMap = new Map();
    const UsedIds = new Set(['Workspace', 'Players', ...Scene.Items.map((Item) => Item.Id)]);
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
      } else if (ValidTargetParent) {
        Clone.ParentId = ValidTargetParent;
      } else if (Clone.ParentId !== 'Workspace' && !UsedIds.has(Clone.ParentId)) {
        Clone.ParentId = 'Workspace';
      }
      if (Clone.ClassName === 'Model') {
        ExpandedNodes.delete(Clone.Id);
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
    if (ValidTargetParent && ValidTargetParent !== 'Workspace') {
      ExpandedNodes.add(ValidTargetParent);
    }
    ApplyJointsForParts(ClonedItems);
    RenderRows();

    if (!window.Toolbar?.IsPlaying?.()) {
      try {
        await SaveScene();
      } catch (Err) {
        Scene.Items.length = PreviousLength;
        RenderRows();
        throw Err;
      } finally {
        ClonePending = false;
      }
      window.Undo?.Record(BeforeScene);
    } else {
      ClonePending = false;
    }

    NotifySceneChanged();
    const ClonedParentIds = new Set(ClonedItems.map((Clone) => Clone.Id));
    const TopClones = ClonedItems.filter((Clone) =>
      !IsJointItem(Clone) && !ClonedParentIds.has(Clone.ParentId)
    );
    window.Select.Set(TopClones.length > 0 ? TopClones : ClonedItems);
    window.Sound?.Play('SprayPart');
    return ClonedItems;
  }

  function CanCopySelected() {
    return GetSelectedCopyable().length > 0;
  }

  function CanDeleteSelected() {
    if (!PlaceOpen || !Scene || !Rows || DeletePending) {
      return false;
    }
    return window.Select.GetSelected().some((Item) => Scene.Items.includes(Item));
  }

  function HasClipboard() {
    return Clipboard.length > 0;
  }

  function CopySelected() {
    const Selected = GetSelectedCopyable();
    if (Selected.length === 0) {
      return false;
    }
    Clipboard = CloneScene(Selected);
    return true;
  }

  async function CutSelected() {
    if (!PlaceOpen || !Scene || !Rows || DeletePending) {
      return false;
    }
    if (!CopySelected()) {
      return false;
    }
    return DeleteSelected();
  }

  async function PasteClipboard(TargetParentId = null) {
    if (Clipboard.length === 0) {
      return [];
    }
    return InsertClonedParts(Clipboard, TargetParentId);
  }

  async function DuplicateSelected() {
    const Selected = GetSelectedCopyable();
    if (Selected.length === 0) {
      return [];
    }
    return InsertClonedParts(Selected);
  }

  function CanRenameItem(Item) {
    if (!PlaceOpen || !Scene || !Rows || !Item) {
      return false;
    }
    if (Item === GetGame() || Item === GetWorkspace() || Item === GetLighting() || Item === GetPlayers()) {
      return false;
    }
    return Scene.Items.includes(Item);
  }

  function StartRename(Item) {
    if (!CanRenameItem(Item)) {
      return false;
    }
    RevealSelectionInExplorer([Item]);
    let RowEl = null;
    for (const El of Rows.querySelectorAll('[data-explorer-id]')) {
      if (El.SceneItem === Item &&
        (El.classList.contains('ExplorerItem') || El.classList.contains('ExplorerFolderName'))) {
        RowEl = El;
        break;
      }
    }
    if (!RowEl) {
      return false;
    }
    const LabelSpan = RowEl.querySelector('.ExplorerLabel');
    if (!LabelSpan) {
      return false;
    }

    const Input = document.createElement('input');
    Input.className = 'ExplorerRenameInput';
    Input.type = 'text';
    Input.value = Item.Name;
    Input.autocomplete = 'off';
    Input.spellcheck = false;
    Input.setAttribute('aria-label', `Rename ${Item.Name}`);
    LabelSpan.replaceWith(Input);

    let Finished = false;
    const StopPointer = (Event) => Event.stopPropagation();
    Input.addEventListener('pointerdown', StopPointer);
    Input.addEventListener('click', StopPointer);

    const Commit = async () => {
      if (Finished) {
        return;
      }
      Finished = true;
      const NextName = Input.value;
      if (!NextName.trim() || NextName === Item.Name) {
        RenderRows();
        return;
      }
      const PreviousName = Item.Name;
      const BeforeScene = CloneScene();
      Item.Name = NextName;
      RenderRows();
      document.dispatchEvent(new CustomEvent('SceneSelectionChange', {
        detail: { Items: window.Select.GetSelected() }
      }));

      if (!window.Toolbar?.IsPlaying?.()) {
        try {
          await SaveScene();
          window.Undo?.Record(BeforeScene);
        } catch (Err) {
          Item.Name = PreviousName;
          RenderRows();
          document.dispatchEvent(new CustomEvent('SceneSelectionChange', {
            detail: { Items: window.Select.GetSelected() }
          }));
          console.error('Unable to rename scene item.', Err);
        }
      }
    };

    const Cancel = () => {
      if (Finished) {
        return;
      }
      Finished = true;
      RenderRows();
    };

    Input.addEventListener('keydown', (Event) => {
      Event.stopPropagation();
      if (Event.key === 'Enter') {
        Event.preventDefault();
        Commit();
      } else if (Event.key === 'Escape') {
        Event.preventDefault();
        Cancel();
      }
    });
    Input.addEventListener('blur', () => {
      Commit();
    });

    Input.focus();
    Input.select();
    return true;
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

    if (!window.Toolbar?.IsPlaying?.()) {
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
      window.Undo?.Record(BeforeScene);
    }

    NotifySceneChanged(false);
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

    if (!window.Toolbar?.IsPlaying?.()) {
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
      window.Undo?.Record(BeforeScene);
    }

    NotifySceneChanged(true);
  }

  async function RestoreScene(Snapshot) {
    if (!PlaceOpen || !Scene || !Rows) {
      throw new Error('There is no open place to restore');
    }

    const RestoredScene = MigrateScene(CloneScene(Snapshot));
    ValidateSceneItems(RestoredScene.Items);
    ValidateLighting(RestoredScene.Lighting);
    ValidatePlayers(RestoredScene.Players);
    const PreviousScene = CloneScene();
    Scene = RestoredScene;
    GetWorkspace();
    GetLighting();
    GetPlayers();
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
    window.ContextMenu?.Close?.();
    NotifySceneChanged();
    if (Rows) {
      Rows.replaceChildren();
    }
    window.Select.Clear();
    window.Undo?.Clear();
  }

  function RemoveJoints(Joints, DeferRender = false) {
    if (!PlaceOpen || !Scene || !Rows || !Array.isArray(Joints) || Joints.length === 0) {
      return false;
    }
    const RemoveSet = new Set(Joints);
    const NextItems = Scene.Items.filter((Item) => !RemoveSet.has(Item));
    if (NextItems.length === Scene.Items.length) {
      return false;
    }
    Scene.Items = NextItems;
    const Selected = window.Select?.GetSelected?.() ?? [];
    if (Selected.some((Item) => RemoveSet.has(Item))) {
      window.Select.Set(Selected.filter((Item) => !RemoveSet.has(Item)));
    }
    if (!DeferRender) {
      RenderRows();
    }
    return true;
  }

  function InsertRuntimeItems(NewItems, ExpandIds = []) {
    if (!PlaceOpen || !Scene || !Rows || !Array.isArray(NewItems) || NewItems.length === 0) {
      return [];
    }
    ValidateSceneItems(NewItems);
    const UsedIds = new Set(['Game', 'Workspace', 'Lighting', 'Players', ...Scene.Items.map((Item) => Item.Id)]);
    for (const Item of NewItems) {
      if (!Item.Id || UsedIds.has(Item.Id)) {
        Item.Id = GenerateId(Item.Name, UsedIds);
      } else {
        UsedIds.add(Item.Id);
      }
    }
    Scene.Items.push(...NewItems);
    for (const Id of ExpandIds) {
      if (Id) {
        ExpandedNodes.add(Id);
      }
    }
    RenderRows();
    NotifySceneChanged(true);
    return NewItems;
  }

  function RemoveRuntimeItems(ItemsToRemove) {
    if (!Scene || !Array.isArray(ItemsToRemove) || ItemsToRemove.length === 0) {
      return false;
    }
    const RemoveSet = new Set(ItemsToRemove);
    const NextItems = Scene.Items.filter((Item) => !RemoveSet.has(Item));
    if (NextItems.length === Scene.Items.length) {
      return false;
    }
    Scene.Items = NextItems;
    const Selected = window.Select?.GetSelected?.() ?? [];
    if (Selected.some((Item) => RemoveSet.has(Item))) {
      window.Select.Set(Selected.filter((Item) => !RemoveSet.has(Item)));
    }
    RenderRows();
    NotifySceneChanged(true);
    return true;
  }

  document.addEventListener('PlaceClosed', ClosePlace);

  window.Explorer = {
    Load,
    OpenPlace,
    IsPlaceOpen: () => PlaceOpen,
    GetCurrentPlace: () => CurrentPlaceRelPath,
    SaveScene,
    SnapshotScene: CloneScene,
    RestoreScene,
    RefreshItem,
    RenderRows,
    NotifySceneChanged,
    GetItems: () => Scene?.Items ?? [],
    GetGame: () => (Scene ? GetGame() : null),
    GetWorkspace: () => (Scene ? GetWorkspace() : null),
    GetLighting: () => (Scene ? GetLighting() : null),
    GetPlayers: () => (Scene ? GetPlayers() : null),
    GenerateId,
    InsertRuntimeItems,
    RemoveRuntimeItems,
    GetItemById,
    GetParentItem,
    GetTopmostModel,
    ExpandAncestors,
    GetDescendantBaseParts,
    CanReparent,
    SetItemParent,
    SetItemsParent,
    OverwriteImage2DFace,
    ApplyJointsForParts,
    SyncJointOffsets,
    RemoveJoints,
    AddItem,
    GroupSelected,
    DeleteSelected,
    CutSelected,
    CopySelected,
    PasteClipboard,
    DuplicateSelected,
    StartRename,
    CanCopySelected,
    CanDeleteSelected,
    CanRenameItem,
    HasClipboard,
    IsBasePart,
    UpdateItemPositions,
    CommitItemPositions,
    UpdateItemTransforms,
    CommitItemTransforms
  };
})();
