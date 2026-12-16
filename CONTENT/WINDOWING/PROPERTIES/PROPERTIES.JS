(() => {
  const FieldDefs = [
    { Key: 'Name', Label: 'Name', Type: 'text', Editable: true },
    { Key: 'ClassName', Label: 'Classname', Type: 'text', Editable: false },
    { Key: 'Position', Label: 'Position', Type: 'vector', Editable: true },
    { Key: 'Size', Label: 'Size', Type: 'vector', Editable: true },
    { Key: 'Transparency', Label: 'Transparency', Type: 'number', Editable: true, Min: -Infinity },
    { Key: 'Reflectance', Label: 'Reflectance', Type: 'number', Editable: true, Min: -Infinity },
    { Key: 'Mirror', Label: 'Mirror', Type: 'number', Editable: true, Min: -Infinity },
    { Key: 'C0', Label: 'C0 Position', Type: 'vector', Editable: true },
    { Key: 'C1', Label: 'C1 Position', Type: 'vector', Editable: true },
    { Key: 'MaxTouchVelocity', Label: 'MaxTouchVelocity', Type: 'number', Editable: true, Min: 0 },
    { Key: 'Speed', Label: 'Speed', Type: 'number', Editable: true, Min: -Infinity },
    { Key: 'Brightness', Label: 'Brightness', Type: 'number', Editable: true, Min: 0 },
    { Key: 'Ambient', Label: 'Ambient', Type: 'color3', Editable: true },
    { Key: 'TimeOfDay', Label: 'TimeOfDay', Type: 'timeofday', Editable: true },
    { Key: 'GeographicLatitude', Label: 'GeographicLatitude', Type: 'number', Editable: true, Min: -90, Max: 90 },
    { Key: 'WalkSpeed', Label: 'WalkSpeed', Type: 'number', Editable: true, Min: 0 },
    { Key: 'JumpPower', Label: 'JumpPower', Type: 'number', Editable: true, Min: 0 },
    { Key: 'Gravity', Label: 'Gravity', Type: 'number', Editable: true, Min: 0 }
  ];

  function IsJointClass(ClassName) {
    return ClassName === 'Glue' || ClassName === 'Snap' || ClassName === 'RotateV' || ClassName === 'RotateM';
  }

  function FormatValue(Value, Type) {
    if (Value === null || Value === undefined) {
      return '-';
    }
    return (Type === 'vector' || Type === 'color3') && Array.isArray(Value)
      ? Value.join(', ')
      : String(Value);
  }

  function RgbToHex(Rgb) {
    if (!Array.isArray(Rgb) || Rgb.length !== 3) {
      return '#949494';
    }
    return `#${Rgb.map((Val) =>
      Math.max(0, Math.min(255, Math.round(Number(Val) || 0))).toString(16).padStart(2, '0')
    ).join('')}`;
  }

  function HexToRgb(Hex) {
    if (typeof Hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(Hex)) {
      return null;
    }
    return [
      parseInt(Hex.slice(1, 3), 16),
      parseInt(Hex.slice(3, 5), 16),
      parseInt(Hex.slice(5, 7), 16)
    ];
  }

  function ValuesEqual(First, Second) {
    if (Array.isArray(First) && Array.isArray(Second)) {
      return First.length === Second.length && First.every((Val, Index) => Val === Second[Index]);
    }
    return First === Second;
  }

  function GetSharedValue(Items, Getter) {
    if (!Array.isArray(Items) || Items.length === 0) {
      return { Mixed: false, Value: undefined };
    }
    const First = Getter(Items[0]);
    for (let Index = 1; Index < Items.length; Index += 1) {
      if (!ValuesEqual(First, Getter(Items[Index]))) {
        return { Mixed: true, Value: undefined };
      }
    }
    return { Mixed: false, Value: First };
  }

  function ParseVector(Value) {
    const Components = Value.split(',').map((Part) => Part.trim());
    if (Components.length !== 3 || Components.some((Part) => Part === '')) {
      return null;
    }

    const Numbers = Components.map(Number);
    return Numbers.every(Number.isFinite) ? Numbers : null;
  }

  function ParseColor3(Value) {
    const Numbers = ParseVector(Value);
    if (!Numbers || Numbers.some((Component) => Component < 0 || Component > 255)) {
      return null;
    }
    return Numbers.map((Component) => Math.round(Component));
  }

  function ParseNumber(Value, Min = -Infinity, Max = Infinity) {
    const Trimmed = Value.trim();
    if (!Trimmed) {
      return null;
    }
    const Parsed = Number(Trimmed);
    if (!Number.isFinite(Parsed) || Parsed < Min || Parsed > Max) {
      return null;
    }
    return Parsed === 0 ? 0 : Parsed;
  }

  async function Load(Win) {
    await window.BrickColor.Ready;
    const Panel = document.createElement('div');
    Panel.className = 'PropertiesPanel';
    Panel.hidden = true;

    const SelectionLabel = document.createElement('div');
    SelectionLabel.className = 'PropertiesSelection';
    Panel.append(SelectionLabel);

    const Inputs = new Map();
    const FieldRows = new Map();
    const Defs = new Map(FieldDefs.map((Field) => [Field.Key, Field]));
    let AmbientSwatch = null;
    for (const Field of FieldDefs) {
      const Row = document.createElement('label');
      Row.className = 'PropertiesRow';

      const Label = document.createElement('span');
      Label.className = 'PropertiesLabel';
      Label.textContent = Field.Label;

      const Input = document.createElement('input');
      Input.className = Field.Key === 'ClassName'
        ? 'PropertiesValue PropertiesNoSelect'
        : 'PropertiesValue';
      Input.type = 'text';
      Input.autocomplete = 'off';
      Input.spellcheck = false;
      Input.setAttribute('aria-label', Field.Label);
      Input.disabled = true;
      Input.value = '-';
      if (Field.Key === 'ClassName') {
        Input.readOnly = true;
        Input.tabIndex = -1;
        Input.addEventListener('selectstart', (Event) => Event.preventDefault());
      }
      Row.append(Label, Input);
      if (Field.Key === 'Ambient') {
        AmbientSwatch = document.createElement('input');
        AmbientSwatch.className = 'PropertiesColorSwatch';
        AmbientSwatch.type = 'color';
        AmbientSwatch.setAttribute('aria-label', 'Pick Ambient color');
        AmbientSwatch.disabled = true;
        Row.append(AmbientSwatch);
      }
      Panel.append(Row);
      Inputs.set(Field.Key, Input);
      FieldRows.set(Field.Key, Row);
    }

    let SelectedItems = [];
    function GetTargetParts(Items = SelectedItems) {
      if (!Array.isArray(Items) || Items.length === 0) {
        return [];
      }
      if (!Items.every((Item) =>
        Item.ClassName === 'BasePart' || Item.ClassName === 'Model' || Item.ClassName === 'PlayerModel'
      )) {
        return [];
      }
      return window.Explorer?.GetDescendantBaseParts
        ? window.Explorer.GetDescendantBaseParts(Items)
        : Items.filter((Item) => Item.ClassName === 'BasePart');
    }

    const BrickColorRow = document.createElement('div');
    BrickColorRow.className = 'PropertiesBrickColorRow';
    BrickColorRow.hidden = true;
    const BrickColorLabel = document.createElement('span');
    BrickColorLabel.className = 'PropertiesLabel';
    BrickColorLabel.textContent = 'BrickColor';
    const BrickColorPicker = window.BrickColor.Create({
      OnChange(Value) {
        const TargetParts = GetTargetParts();
        const TargetFlags = SelectedItems.length > 0 &&
          SelectedItems.every((Item) => Item.ClassName === 'Flag')
          ? SelectedItems
          : [];
        const ColorTargets = TargetFlags.length > 0 ? TargetFlags : TargetParts;
        if (ColorTargets.length === 0) {
          return;
        }
        const BeforeScene = window.Explorer.SnapshotScene();
        for (const Item of ColorTargets) {
          Item.BrickColor = Value;
        }
        window.Explorer.NotifySceneChanged(false);
        SaveChanges(BeforeScene, 'property:BrickColor');
      }
    });
    BrickColorRow.append(BrickColorLabel, BrickColorPicker.Element);
    Panel.insertBefore(BrickColorRow, FieldRows.get('ClassName'));

    function CreateTargetPickerRow(LabelText, ButtonText, AriaLabel, OnButtonClick) {
      const Row = document.createElement('div');
      Row.className = 'PropertiesRow PropertiesTargetRow';
      Row.hidden = true;

      const Label = document.createElement('span');
      Label.className = 'PropertiesLabel';
      Label.textContent = LabelText;

      const ValueBox = document.createElement('input');
      ValueBox.className = 'PropertiesValue';
      ValueBox.type = 'text';
      ValueBox.readOnly = true;
      ValueBox.value = '-';
      ValueBox.setAttribute('aria-label', `${LabelText} target`);

      const PickButton = document.createElement('button');
      PickButton.className = 'PropertiesTargetButton';
      PickButton.type = 'button';
      PickButton.textContent = ButtonText;
      PickButton.setAttribute('aria-label', AriaLabel);
      PickButton.addEventListener('click', () => OnButtonClick(PickButton));

      Row.append(Label, ValueBox, PickButton);
      return { Row, ValueBox, PickButton };
    }

    let ActivePickButton = null;
    function ClearPickButtonState() {
      if (ActivePickButton) {
        delete ActivePickButton.dataset.picking;
        ActivePickButton = null;
      }
    }

    function StartPropertyPick(Button, Options) {
      if (!window.Select?.StartTargetPick) {
        return;
      }
      if (ActivePickButton === Button && window.Select.IsPickingTarget()) {
        window.Select.CancelTargetPick();
        ClearPickButtonState();
        return;
      }
      ClearPickButtonState();
      ActivePickButton = Button;
      Button.dataset.picking = 'true';
      window.Select.StartTargetPick({
        ...Options,
        OnPick(PickedItem) {
          ClearPickButtonState();
          Options.OnPick(PickedItem);
        },
        OnCancel() {
          ClearPickButtonState();
          Options.OnCancel?.();
        }
      });
    }

    const ParentPicker = CreateTargetPickerRow(
      'Parent',
      'Pa',
      'Pick parent object',
      (Button) => {
        const Game = window.Explorer.GetGame?.();
        const Workspace = window.Explorer.GetWorkspace();
        const Lighting = window.Explorer.GetLighting?.();
        const Players = window.Explorer.GetPlayers?.();
        if (SelectedItems.length === 0 ||
          SelectedItems.some((Item) =>
            Item === Game || Item === Workspace || Item === Lighting || Item === Players
          )) {
          return;
        }
        const Targets = [...SelectedItems];
        StartPropertyPick(Button, {
          IncludeLocked: true,
          Filter: (Candidate) => Targets.every((Item) => window.Explorer.CanReparent(Item, Candidate)),
          OnPick(Candidate) {
            const Reparent = window.Explorer.SetItemsParent ||
              ((Items, Parent) => window.Explorer.SetItemParent(Items[0], Parent));
            Reparent(Targets, Candidate).then((Changed) => {
              if (Changed && SelectedItems.length === Targets.length &&
                Targets.every((Item, Index) => SelectedItems[Index] === Item)) {
                SyncParentValue(SelectedItems);
              }
            }).catch((Err) => {
              console.error('Unable to set Parent.', Err);
            });
          }
        });
      }
    );
    Panel.insertBefore(ParentPicker.Row, FieldRows.get('Position'));

    const C0PartPicker = CreateTargetPickerRow(
      'C0',
      'C0',
      'Pick C0 part',
      (Button) => {
        if (SelectedItems.length === 0 || SelectedItems.some((Item) => !IsJointClass(Item.ClassName))) {
          return;
        }
        const Joints = [...SelectedItems];
        StartPropertyPick(Button, {
          IncludeLocked: true,
          Filter: (Candidate) => Candidate?.ClassName === 'BasePart',
          OnPick(Part) {
            const BeforeScene = window.Explorer.SnapshotScene();
            for (const Joint of Joints) {
              Joint.C0PartId = Part.Id;
              Joint.C0 = [...Part.Position];
            }
            if (SelectedItems.length === Joints.length &&
              Joints.every((Item, Index) => SelectedItems[Index] === Item)) {
              C0PartPicker.ValueBox.value = Part.Name;
              Inputs.get('C0').value = FormatValue(Joints[0].C0, 'vector');
            }
            SaveChanges(BeforeScene, 'property:C0Part');
          }
        });
      }
    );
    Panel.insertBefore(C0PartPicker.Row, FieldRows.get('C0'));

    const C1PartPicker = CreateTargetPickerRow(
      'C1',
      'C1',
      'Pick C1 part',
      (Button) => {
        if (SelectedItems.length === 0 || SelectedItems.some((Item) => !IsJointClass(Item.ClassName))) {
          return;
        }
        const Joints = [...SelectedItems];
        StartPropertyPick(Button, {
          IncludeLocked: true,
          Filter: (Candidate) => Candidate?.ClassName === 'BasePart',
          OnPick(Part) {
            const BeforeScene = window.Explorer.SnapshotScene();
            for (const Joint of Joints) {
              Joint.C1PartId = Part.Id;
              Joint.C1 = [...Part.Position];
            }
            if (SelectedItems.length === Joints.length &&
              Joints.every((Item, Index) => SelectedItems[Index] === Item)) {
              C1PartPicker.ValueBox.value = Part.Name;
              Inputs.get('C1').value = FormatValue(Joints[0].C1, 'vector');
            }
            SaveChanges(BeforeScene, 'property:C1Part');
          }
        });
      }
    );
    Panel.insertBefore(C1PartPicker.Row, FieldRows.get('C1'));

    const FormRow = document.createElement('div');
    FormRow.className = 'PropertiesFormFactor';
    const FormLabel = document.createElement('span');
    FormLabel.className = 'PropertiesLabel';
    FormLabel.textContent = 'FormFactor';

    const CanSizePlateRow = document.createElement('label');
    CanSizePlateRow.className = 'PropertiesToggleRow';
    CanSizePlateRow.hidden = true;
    const CanSizePlateLabel = document.createElement('span');
    CanSizePlateLabel.className = 'PropertiesLabel';
    CanSizePlateLabel.textContent = 'CanSizePlate';
    const CanSizePlateInput = document.createElement('input');
    CanSizePlateInput.className = 'PropertiesToggle';
    CanSizePlateInput.type = 'checkbox';
    CanSizePlateInput.setAttribute('aria-label', 'CanSizePlate');
    CanSizePlateRow.append(CanSizePlateLabel, CanSizePlateInput);

    const LockRow = document.createElement('label');
    LockRow.className = 'PropertiesToggleRow';
    LockRow.hidden = true;
    const LockLabel = document.createElement('span');
    LockLabel.className = 'PropertiesLabel';
    LockLabel.textContent = 'Lock';
    const LockInput = document.createElement('input');
    LockInput.className = 'PropertiesToggle';
    LockInput.type = 'checkbox';
    LockInput.setAttribute('aria-label', 'Lock');
    LockRow.append(LockLabel, LockInput);

    const AnchoredRow = document.createElement('label');
    AnchoredRow.className = 'PropertiesToggleRow';
    AnchoredRow.hidden = true;
    const AnchoredLabel = document.createElement('span');
    AnchoredLabel.className = 'PropertiesLabel';
    AnchoredLabel.textContent = 'Anchored';
    const AnchoredInput = document.createElement('input');
    AnchoredInput.className = 'PropertiesToggle';
    AnchoredInput.type = 'checkbox';
    AnchoredInput.setAttribute('aria-label', 'Anchored');
    AnchoredRow.append(AnchoredLabel, AnchoredInput);

    const CanCollideRow = document.createElement('label');
    CanCollideRow.className = 'PropertiesToggleRow';
    CanCollideRow.hidden = true;
    const CanCollideLabel = document.createElement('span');
    CanCollideLabel.className = 'PropertiesLabel';
    CanCollideLabel.textContent = 'CanCollide';
    const CanCollideInput = document.createElement('input');
    CanCollideInput.className = 'PropertiesToggle';
    CanCollideInput.type = 'checkbox';
    CanCollideInput.setAttribute('aria-label', 'CanCollide');
    CanCollideRow.append(CanCollideLabel, CanCollideInput);

    const SurfaceSides = window.PartGeometry?.SurfaceSides ?? ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back'];
    const SurfaceOptions = window.PartGeometry?.SurfaceTypes ?? ['Smooth', 'Studs', 'Inlets', 'SuperGlue', 'Hinge', 'Motor'];
    const SurfaceDropdowns = new Map();

    const SurfaceList = document.createElement('div');
    SurfaceList.className = 'PropertiesSurfaceList';
    SurfaceList.hidden = true;

    const CullingRow = document.createElement('label');
    CullingRow.className = 'PropertiesToggleRow';
    CullingRow.hidden = true;
    const CullingLabel = document.createElement('span');
    CullingLabel.className = 'PropertiesLabel';
    CullingLabel.textContent = 'Culling';
    const CullingInput = document.createElement('input');
    CullingInput.className = 'PropertiesToggle';
    CullingInput.type = 'checkbox';
    CullingInput.setAttribute('aria-label', 'Culling');
    CullingRow.append(CullingLabel, CullingInput);

    const ShadowsRow = document.createElement('label');
    ShadowsRow.className = 'PropertiesToggleRow';
    ShadowsRow.hidden = true;
    const ShadowsLabel = document.createElement('span');
    ShadowsLabel.className = 'PropertiesLabel';
    ShadowsLabel.textContent = 'Shadows';
    const ShadowsInput = document.createElement('input');
    ShadowsInput.className = 'PropertiesToggle';
    ShadowsInput.type = 'checkbox';
    ShadowsInput.setAttribute('aria-label', 'Shadows');
    ShadowsRow.append(ShadowsLabel, ShadowsInput);

    const OutlinesRow = document.createElement('label');
    OutlinesRow.className = 'PropertiesToggleRow';
    OutlinesRow.hidden = true;
    const OutlinesLabel = document.createElement('span');
    OutlinesLabel.className = 'PropertiesLabel';
    OutlinesLabel.textContent = 'Outlines';
    const OutlinesInput = document.createElement('input');
    OutlinesInput.className = 'PropertiesToggle';
    OutlinesInput.type = 'checkbox';
    OutlinesInput.setAttribute('aria-label', 'Outlines');
    OutlinesRow.append(OutlinesLabel, OutlinesInput);

    const AnimationsRow = document.createElement('label');
    AnimationsRow.className = 'PropertiesToggleRow';
    AnimationsRow.hidden = true;
    const AnimationsLabel = document.createElement('span');
    AnimationsLabel.className = 'PropertiesLabel';
    AnimationsLabel.textContent = 'Animations';
    const AnimationsInput = document.createElement('input');
    AnimationsInput.className = 'PropertiesToggle';
    AnimationsInput.type = 'checkbox';
    AnimationsInput.setAttribute('aria-label', 'Animations');
    AnimationsRow.append(AnimationsLabel, AnimationsInput);

    const WalkAnimationRow = document.createElement('div');
    WalkAnimationRow.className = 'PropertiesRow PropertiesSurfaceRow';
    WalkAnimationRow.hidden = true;
    const WalkAnimationLabel = document.createElement('span');
    WalkAnimationLabel.className = 'PropertiesLabel';
    WalkAnimationLabel.textContent = 'WalkAnimation';
    const WalkAnimationValueBox = document.createElement('input');
    WalkAnimationValueBox.className = 'PropertiesValue';
    WalkAnimationValueBox.type = 'text';
    WalkAnimationValueBox.readOnly = true;
    WalkAnimationValueBox.value = 'Animation1';
    WalkAnimationValueBox.setAttribute('aria-label', 'WalkAnimation');

    const ControllerRow = document.createElement('div');
    ControllerRow.className = 'PropertiesRow PropertiesSurfaceRow';
    ControllerRow.hidden = true;
    ControllerRow.title = 'Controller1: UHJK | Controller2: IJKL | Controller3: OKL: | Controller4: YGHJ';
    const ControllerLabel = document.createElement('span');
    ControllerLabel.className = 'PropertiesLabel';
    ControllerLabel.textContent = 'Controller';
    const ControllerValueBox = document.createElement('input');
    ControllerValueBox.className = 'PropertiesValue';
    ControllerValueBox.type = 'text';
    ControllerValueBox.readOnly = true;
    ControllerValueBox.value = 'Controller1';
    ControllerValueBox.setAttribute('aria-label', 'Controller');

    let SaveRev = 0;
    const SaveStatus = document.createElement('div');
    SaveStatus.className = 'PropertiesSaveStatus';

    function ShowSaveError(Err) {
      SaveStatus.dataset.state = 'error';
      SaveStatus.textContent = `Unable to save place: ${
        Err instanceof Error ? Err.message : String(Err)
      }`;
    }

    function SaveChanges(BeforeScene = null, GroupKey = null) {
      if (window.Toolbar?.IsPlaying?.()) {
        SaveStatus.textContent = '';
        delete SaveStatus.dataset.state;
        return;
      }
      const Rev = ++SaveRev;
      SaveStatus.dataset.state = 'saving';
      SaveStatus.textContent = 'Saving...';
      window.Explorer.SaveScene().then(() => {
        if (BeforeScene) {
          window.Undo?.Record(BeforeScene, GroupKey);
        }
        if (Rev === SaveRev) {
          SaveStatus.dataset.state = 'saved';
          SaveStatus.textContent = 'Saved';
        }
      }).catch((Err) => {
        if (Rev === SaveRev) {
          ShowSaveError(Err);
        }
      });
    }

    const Dropdown = window.Dropdown.Create({
      Options: ['Brick', 'Symmetric', 'Plate'],
      Value: 'Brick',
      OnChange(Value) {
        const TargetParts = GetTargetParts();
        if (TargetParts.length === 0 || TargetParts.some((Item) =>
          Item.Shape === 'Ball' || Item.Shape === 'Cylinder' ||
          !Array.isArray(Item.Position) || !Array.isArray(Item.Size))) {
          return;
        }
        const BeforeScene = window.Explorer.SnapshotScene();
        const Round = window.FormFactorSize
          ? window.FormFactorSize.RoundValue
          : (NumberValue) => Number(NumberValue.toFixed(4));
        const Updates = TargetParts.map((Item) => {
          const NextSizeY = window.FormFactorSize
            ? window.FormFactorSize.GetSizeForFormFactor(Item, Value)
            : Item.Size[1];
          const NextSize = [...Item.Size];
          const NextPosition = [...Item.Position];
          NextPosition[1] = Round(Item.Position[1] + (NextSizeY - Item.Size[1]) / 2);
          NextSize[1] = NextSizeY;
          Item.FormFactor = Value;
          return { Item, Position: NextPosition, Size: NextSize };
        });
        window.Explorer.UpdateItemTransforms(Updates, true);
        window.Explorer.ApplyJointsForParts?.(TargetParts);
        SaveChanges(BeforeScene);
      }
    });
    FormRow.append(FormLabel, Dropdown.Element);

    const SurfaceValueBoxes = new Map();

    function SyncSurfaceDropdowns(Items) {
      const AllSurfaces = Items.map((Item) =>
        window.PartGeometry ? window.PartGeometry.GetSurfaceTypes(Item) : (Item.SurfaceType || {})
      );
      for (const Side of SurfaceSides) {
        const Shared = GetSharedValue(AllSurfaces, (Surfaces) => Surfaces[Side] ?? 'Smooth');
        SurfaceDropdowns.get(Side)?.SetValue(Shared.Mixed ? null : Shared.Value);
        const Box = SurfaceValueBoxes.get(Side);
        if (Box) {
          Box.value = Shared.Mixed ? '' : (Shared.Value ?? 'Smooth');
        }
      }
    }

    for (const Side of SurfaceSides) {
      const Row = document.createElement('div');
      Row.className = 'PropertiesRow PropertiesSurfaceRow';

      const LabelBox = document.createElement('input');
      LabelBox.className = 'PropertiesSurfaceSideBox';
      LabelBox.type = 'text';
      LabelBox.readOnly = true;
      LabelBox.value = Side;
      LabelBox.setAttribute('aria-label', `${Side} surface side`);

      const ValueBox = document.createElement('input');
      ValueBox.className = 'PropertiesValue';
      ValueBox.type = 'text';
      ValueBox.readOnly = true;
      ValueBox.value = 'Smooth';
      ValueBox.setAttribute('aria-label', `${Side} SurfaceType`);

      const SurfaceDropdown = window.Dropdown.Create({
        Options: SurfaceOptions,
        Value: 'Smooth',
        AriaLabel: `Choose ${Side} SurfaceType`,
        OnChange(Value) {
          const TargetParts = GetTargetParts();
          if (TargetParts.length === 0) {
            return;
          }
          const BeforeScene = window.Explorer.SnapshotScene();
          for (const Item of TargetParts) {
            const NextSurfaces = window.PartGeometry
              ? window.PartGeometry.GetSurfaceTypes(Item)
              : { ...(Item.SurfaceType || {}) };
            NextSurfaces[Side] = Value;
            if (Item.Shape === 'Wedge' && (Side === 'Top' || Side === 'Front')) {
              NextSurfaces[Side === 'Top' ? 'Front' : 'Top'] = 'Smooth';
            }
            Item.SurfaceType = NextSurfaces;
          }
          SyncSurfaceDropdowns(TargetParts);
          window.Explorer.ApplyJointsForParts?.(TargetParts);
          window.Explorer.NotifySceneChanged(false);
          SaveChanges(BeforeScene, 'property:SurfaceType');
        }
      });

      ValueBox.addEventListener('click', (Event) => {
        Event.stopPropagation();
        for (const [OtherSide, OtherDropdown] of SurfaceDropdowns) {
          if (OtherSide !== Side) {
            OtherDropdown.Close();
          }
        }
        Dropdown.Close();
        WalkAnimationDropdown.Close();
        ControllerDropdown.Close();
        SurfaceDropdown.Element.querySelector('.PropertyDropdownToggle')?.click();
      });

      SurfaceValueBoxes.set(Side, ValueBox);
      SurfaceDropdowns.set(Side, SurfaceDropdown);
      Row.append(LabelBox, ValueBox, SurfaceDropdown.Element);
      SurfaceList.append(Row);
    }

    const WalkAnimationDropdown = window.Dropdown.Create({
      Options: ['Animation1', 'Animation2', 'Animation3'],
      Value: 'Animation1',
      AriaLabel: 'Choose WalkAnimation',
      OnChange(Value) {
        const Players = window.Explorer.GetPlayers?.();
        const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
        if (!Players || Target !== Players) {
          return;
        }
        const BeforeScene = window.Explorer.SnapshotScene();
        Target.WalkAnimation = Value;
        WalkAnimationValueBox.value = Value;
        window.Explorer.NotifySceneChanged(false);
        SaveChanges(BeforeScene, 'property:WalkAnimation');
      }
    });
    WalkAnimationValueBox.addEventListener('click', (Event) => {
      Event.stopPropagation();
      for (const OtherDropdown of SurfaceDropdowns.values()) {
        OtherDropdown.Close();
      }
      Dropdown.Close();
      ControllerDropdown.Close();
      WalkAnimationDropdown.Element.querySelector('.PropertyDropdownToggle')?.click();
    });
    WalkAnimationRow.append(WalkAnimationLabel, WalkAnimationValueBox, WalkAnimationDropdown.Element);

    const ControllerDropdown = window.Dropdown.Create({
      Options: ['Controller1', 'Controller2', 'Controller3', 'Controller4'],
      Value: 'Controller1',
      AriaLabel: 'Choose Controller',
      OnChange(Value) {
        if (SelectedItems.length === 0 || !SelectedItems.every((Item) => Item.ClassName === 'Flag')) {
          return;
        }
        const BeforeScene = window.Explorer.SnapshotScene();
        for (const Item of SelectedItems) {
          Item.Controller = Value;
        }
        ControllerValueBox.value = Value;
        window.Explorer.NotifySceneChanged(false);
        SaveChanges(BeforeScene, 'property:Controller');
      }
    });
    ControllerValueBox.addEventListener('click', (Event) => {
      Event.stopPropagation();
      for (const OtherDropdown of SurfaceDropdowns.values()) {
        OtherDropdown.Close();
      }
      Dropdown.Close();
      WalkAnimationDropdown.Close();
      ControllerDropdown.Element.querySelector('.PropertyDropdownToggle')?.click();
    });
    ControllerRow.append(ControllerLabel, ControllerValueBox, ControllerDropdown.Element);

    Panel.append(
      FormRow,
      CanSizePlateRow,
      LockRow,
      AnchoredRow,
      CanCollideRow,
      SurfaceList,
      CullingRow,
      ShadowsRow,
      OutlinesRow,
      AnimationsRow,
      WalkAnimationRow,
      ControllerRow,
      SaveStatus
    );

    CanSizePlateInput.addEventListener('change', () => {
      const TargetParts = GetTargetParts();
      if (TargetParts.length === 0) {
        return;
      }

      CanSizePlateInput.indeterminate = false;
      const BeforeScene = window.Explorer.SnapshotScene();
      for (const Item of TargetParts) {
        Item.CanSizePlate = CanSizePlateInput.checked;
      }
      window.Render?.RequestRender();
      SaveChanges(BeforeScene, 'property:CanSizePlate');
    });

    LockInput.addEventListener('change', () => {
      const TargetParts = GetTargetParts();
      if (TargetParts.length === 0) {
        return;
      }

      LockInput.indeterminate = false;
      const BeforeScene = window.Explorer.SnapshotScene();
      for (const Item of TargetParts) {
        Item.Lock = LockInput.checked;
      }
      SaveChanges(BeforeScene, 'property:Lock');
    });

    AnchoredInput.addEventListener('change', () => {
      const TargetParts = GetTargetParts();
      if (TargetParts.length === 0) {
        return;
      }

      AnchoredInput.indeterminate = false;
      const BeforeScene = window.Explorer.SnapshotScene();
      for (const Item of TargetParts) {
        Item.Anchored = AnchoredInput.checked;
      }
      window.Explorer.NotifySceneChanged(false);
      SaveChanges(BeforeScene, 'property:Anchored');
    });

    CanCollideInput.addEventListener('change', () => {
      const TargetParts = GetTargetParts();
      if (TargetParts.length === 0) {
        return;
      }

      CanCollideInput.indeterminate = false;
      const BeforeScene = window.Explorer.SnapshotScene();
      for (const Item of TargetParts) {
        Item.CanCollide = CanCollideInput.checked;
      }
      window.Explorer.NotifySceneChanged(false);
      SaveChanges(BeforeScene, 'property:CanCollide');
    });

    CullingInput.addEventListener('change', () => {
      const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
      if (!Target || Target.ClassName !== 'Workspace') {
        return;
      }

      const BeforeScene = window.Explorer.SnapshotScene();
      Target.Culling = CullingInput.checked;
      window.Culling.SetEnabled(Target.Culling);
      window.Render.RequestRender();
      SaveChanges(BeforeScene, 'property:Culling');
    });

    ShadowsInput.addEventListener('change', () => {
      const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
      if (!Target || Target.ClassName !== 'Lighting') {
        return;
      }

      const BeforeScene = window.Explorer.SnapshotScene();
      Target.Shadows = ShadowsInput.checked;
      window.Explorer.NotifySceneChanged(true);
      SaveChanges(BeforeScene, 'property:Shadows');
    });

    OutlinesInput.addEventListener('change', () => {
      const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
      if (!Target || Target.ClassName !== 'Lighting') {
        return;
      }

      const BeforeScene = window.Explorer.SnapshotScene();
      Target.Outlines = OutlinesInput.checked;
      window.Explorer.NotifySceneChanged(false);
      SaveChanges(BeforeScene, 'property:Outlines');
    });

    AnimationsInput.addEventListener('change', () => {
      const Players = window.Explorer.GetPlayers?.();
      const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
      if (!Players || Target !== Players) {
        return;
      }

      const BeforeScene = window.Explorer.SnapshotScene();
      Target.AnimationsEnabled = AnimationsInput.checked;
      window.Explorer.NotifySceneChanged(false);
      SaveChanges(BeforeScene, 'property:AnimationsEnabled');
    });

    if (AmbientSwatch) {
      let AmbientSession = 0;
      AmbientSwatch.addEventListener('focus', () => {
        AmbientSession += 1;
      });
      AmbientSwatch.addEventListener('input', () => {
        const Target = SelectedItems.length === 1 ? SelectedItems[0] : null;
        const Rgb = HexToRgb(AmbientSwatch.value);
        if (!Target || Target.ClassName !== 'Lighting' || !Rgb) {
          return;
        }
        const BeforeScene = window.Explorer.SnapshotScene();
        Target.Ambient = Rgb;
        const AmbientInput = Inputs.get('Ambient');
        if (AmbientInput) {
          AmbientInput.value = FormatValue(Rgb, 'color3');
          AmbientInput.removeAttribute('aria-invalid');
        }
        window.Explorer.NotifySceneChanged(false);
        SaveChanges(BeforeScene, `property:AmbientColor:${AmbientSession}`);
      });
    }

    for (const [Key, Input] of Inputs) {
      let EditSession = 0;
      Input.addEventListener('focus', () => {
        EditSession += 1;
      });
      Input.addEventListener('input', () => {
        const Field = Defs.get(Key);
        if (SelectedItems.length === 0 || !Field.Editable) {
          return;
        }
        const Game = window.Explorer.GetGame?.();
        const Workspace = window.Explorer.GetWorkspace();
        const Lighting = window.Explorer.GetLighting?.();
        const Players = window.Explorer.GetPlayers?.();
        if (Key === 'Name' && SelectedItems.some((Item) =>
          Item === Game || Item === Workspace || Item === Lighting || Item === Players)) {
          return;
        }

        let Value;
        if (Field.Type === 'vector') {
          Value = ParseVector(Input.value);
        } else if (Field.Type === 'color3') {
          Value = ParseColor3(Input.value);
        } else if (Field.Type === 'timeofday') {
          Value = window.Lighting?.ParseTimeOfDay?.(Input.value)?.Normalized ?? null;
        } else if (Field.Type === 'number') {
          Value = ParseNumber(Input.value, Field.Min ?? -Infinity, Field.Max ?? Infinity);
        } else {
          Value = Input.value;
        }

        if (Value === null ||
          (Key === 'Size' && Value.some((Component) => Component <= 0))) {
          SaveRev += 1;
          Input.setAttribute('aria-invalid', 'true');
          SaveStatus.dataset.state = 'error';
          if (Key === 'Size') {
            SaveStatus.textContent = 'Size must contain three positive finite numbers.';
          } else if (Field.Type === 'color3') {
            SaveStatus.textContent = 'Ambient must be three RGB values from 0 to 255.';
          } else if (Field.Type === 'timeofday') {
            SaveStatus.textContent = 'TimeOfDay must use HH:MM:SS format (00:00:00 to 24:00:00).';
          } else if (Field.Type === 'number') {
            if (Number.isFinite(Field.Max)) {
              SaveStatus.textContent = `${Field.Label} must be between ${Field.Min} and ${Field.Max}.`;
            } else {
              SaveStatus.textContent = Field.Min === 0
                ? `${Field.Label} must be a non-negative finite number.`
                : `${Field.Label} must be a finite number.`;
            }
          } else {
            SaveStatus.textContent = `${Field.Label} must contain three finite numbers.`;
          }
          return;
        }

        const BeforeScene = window.Explorer.SnapshotScene();
        Input.removeAttribute('aria-invalid');
        const BasePartKeys = new Set(['Position', 'Size', 'Transparency', 'Reflectance', 'Mirror']);
        const WriteTargets = BasePartKeys.has(Key) ? GetTargetParts() : SelectedItems;
        if (BasePartKeys.has(Key) && WriteTargets.length === 0) {
          return;
        }
        for (const Item of WriteTargets) {
          if (Key === 'Size') {
            const NextSize = [...Value];
            if (window.FormFactorSize) {
              NextSize[1] = window.FormFactorSize.CanResizeAxis(Item, 1)
                ? window.FormFactorSize.SnapAxisSize(Item, 1, NextSize[1])
                : Item.Size[1];
            }
            Item.Size = NextSize;
          } else {
            Item[Key] = Array.isArray(Value) ? [...Value] : Value;
          }
        }
        if (Key === 'Ambient' && AmbientSwatch) {
          AmbientSwatch.value = RgbToHex(Value);
        }

        if ((Key === 'C0' || Key === 'C1') &&
          SelectedItems.every((Item) => IsJointClass(Item.ClassName))) {
          const Updates = [];
          for (const Joint of SelectedItems) {
            const Part = window.Explorer.GetItemById(
              Key === 'C0' ? Joint.C0PartId : Joint.C1PartId
            );
            if (Part && Part.ClassName === 'BasePart' && !Part.Lock && Part.Name !== 'Baseplate') {
              Updates.push({ Item: Part, Position: [...Value] });
            }
          }
          if (Updates.length > 0) {
            window.Explorer.UpdateItemPositions(Updates, true);
          }
        } else if (Key === 'Position') {
          window.Explorer.SyncJointOffsets?.(WriteTargets);
          window.Explorer.ApplyJointsForParts?.(WriteTargets);
          window.Explorer.NotifySceneChanged();
        } else if (Key === 'Size') {
          window.Explorer.ApplyJointsForParts?.(WriteTargets);
          window.Explorer.NotifySceneChanged();
        } else if (Key === 'TimeOfDay' || Key === 'GeographicLatitude' || Key === 'Transparency') {
          window.Explorer.NotifySceneChanged(true);
        } else {
          window.Explorer.NotifySceneChanged(false);
        }
        if (Key === 'Name') {
          SelectionLabel.textContent = SelectedItems.length === 1
            ? `Properties for: ${Value}`
            : `Properties for: ${SelectedItems.length} items`;
          for (const Item of SelectedItems) {
            window.Explorer.RefreshItem(Item);
          }
        }
        SaveChanges(BeforeScene, `property:${Key}:${EditSession}`);
      });
      if (Key === 'Size' || Key === 'TimeOfDay' || Key === 'Ambient') {
        Input.addEventListener('change', () => {
          if (SelectedItems.length > 0 && !Input.hasAttribute('aria-invalid')) {
            const Targets = Key === 'Size' ? GetTargetParts() : SelectedItems;
            if (Targets.length > 0) {
              const Shared = GetSharedValue(Targets, (Item) => Item[Key]);
              Input.value = Shared.Mixed ? '' : FormatValue(Shared.Value, FieldDefs.find((F) => F.Key === Key).Type);
            }
          }
        });
      }
    }

    function SyncFieldValue(Key, Items) {
      const Field = Defs.get(Key);
      const Input = Inputs.get(Key);
      if (!Array.isArray(Items) || Items.length === 0) {
        Input.value = '-';
        return;
      }
      const Shared = GetSharedValue(Items, (Item) => {
        let RawValue = Item[Key];
        if (RawValue === undefined) {
          if (Key === 'Transparency' || Key === 'Reflectance' ||
            Key === 'Mirror' || Key === 'MaxTouchVelocity') {
            RawValue = 0;
          } else if (Key === 'Speed') {
            RawValue = 5;
          } else if (Key === 'WalkSpeed') {
            RawValue = 16;
          } else if (Key === 'JumpPower') {
            RawValue = 50;
          } else if (Key === 'Gravity') {
            RawValue = 196.2;
          }
        }
        return RawValue;
      });
      Input.value = Shared.Mixed ? '' : FormatValue(Shared.Value, Field.Type);
    }

    function SyncParentValue(Items) {
      const Shared = GetSharedValue(
        Items,
        (Item) => window.Explorer.GetParentItem(Item)?.Name || 'Workspace'
      );
      ParentPicker.ValueBox.value = Shared.Mixed ? '' : Shared.Value;
    }

    function SetSelection(Items) {
      SaveRev += 1;
      if (window.Select?.IsPickingTarget?.()) {
        window.Select.CancelTargetPick();
      }
      ClearPickButtonState();

      if (Items.length === 0) {
        SelectedItems = [];
        Panel.hidden = true;
        BrickColorRow.hidden = true;
        BrickColorPicker.SetDisabled(true);
        ParentPicker.Row.hidden = true;
        C0PartPicker.Row.hidden = true;
        C1PartPicker.Row.hidden = true;
        FormRow.hidden = true;
        CanSizePlateRow.hidden = true;
        LockRow.hidden = true;
        AnchoredRow.hidden = true;
        CanCollideRow.hidden = true;
        SurfaceList.hidden = true;
        CullingRow.hidden = true;
        ShadowsRow.hidden = true;
        OutlinesRow.hidden = true;
        AnimationsRow.hidden = true;
        WalkAnimationRow.hidden = true;
        WalkAnimationDropdown.SetDisabled(true);
        WalkAnimationDropdown.SetValue('Animation1');
        WalkAnimationValueBox.value = 'Animation1';
        ControllerRow.hidden = true;
        ControllerDropdown.SetDisabled(true);
        ControllerDropdown.SetValue('Controller1');
        ControllerValueBox.value = 'Controller1';
        if (AmbientSwatch) {
          AmbientSwatch.disabled = true;
        }
        for (const SurfaceDropdown of SurfaceDropdowns.values()) {
          SurfaceDropdown.SetDisabled(true);
          SurfaceDropdown.SetValue(null);
        }
        Dropdown.SetDisabled(true);
        SaveStatus.textContent = '';
        delete SaveStatus.dataset.state;
        return;
      }

      SelectedItems = [...Items];
      Panel.hidden = false;
      SelectionLabel.textContent = SelectedItems.length === 1
        ? `Properties for: ${SelectedItems[0].Name}`
        : `Properties for: ${SelectedItems.length} items`;

      const Game = window.Explorer.GetGame?.();
      const Workspace = window.Explorer.GetWorkspace();
      const Lighting = window.Explorer.GetLighting?.();
      const Players = window.Explorer.GetPlayers?.();
      const IncludesProtectedService = SelectedItems.some((Item) =>
        Item === Game || Item === Workspace || Item === Lighting || Item === Players
      );
      const IsSingleWorkspace = SelectedItems.length === 1 && SelectedItems[0] === Workspace;
      const IsSingleLighting = SelectedItems.length === 1 && SelectedItems[0] === Lighting;
      const IsSinglePlayers = SelectedItems.length === 1 && SelectedItems[0] === Players;
      const AllBasePartsOrModels = SelectedItems.every((Item) =>
        Item.ClassName === 'BasePart' || Item.ClassName === 'Model' || Item.ClassName === 'PlayerModel'
      );
      const AllControllers = SelectedItems.every((Item) => Item.ClassName === 'PlayerCharacterController');
      const TargetParts = AllBasePartsOrModels ? GetTargetParts(SelectedItems) : [];
      const HasTargetParts = AllBasePartsOrModels && TargetParts.length > 0;
      const AllGlue = SelectedItems.every((Item) => Item.ClassName === 'Glue');
      const AllMotors = SelectedItems.every((Item) => Item.ClassName === 'RotateM');
      const AllJoints = SelectedItems.every((Item) => IsJointClass(Item.ClassName));
      const AllFlags = SelectedItems.every((Item) => Item.ClassName === 'Flag');
      const ShowBrickColor = AllBasePartsOrModels || AllFlags;
      const ColorTargets = AllFlags ? SelectedItems : TargetParts;

      BrickColorRow.hidden = !ShowBrickColor;
      BrickColorPicker.SetDisabled(ColorTargets.length === 0);
      if (ColorTargets.length > 0) {
        const SharedColor = GetSharedValue(
          ColorTargets,
          (Item) => Item.BrickColor ?? (AllFlags ? 'Cherry' : window.BrickColor.Default)
        );
        BrickColorPicker.SetValue(SharedColor.Mixed ? null : SharedColor.Value);
      } else {
        BrickColorPicker.SetValue(window.BrickColor.Default);
      }

      ParentPicker.Row.hidden = IncludesProtectedService;
      if (!IncludesProtectedService) {
        SyncParentValue(SelectedItems);
      }

      C0PartPicker.Row.hidden = !AllJoints;
      C1PartPicker.Row.hidden = !AllJoints;
      if (AllJoints) {
        const SharedC0Part = GetSharedValue(
          SelectedItems,
          (Item) => window.Explorer.GetItemById(Item.C0PartId)?.Name || '-'
        );
        const SharedC1Part = GetSharedValue(
          SelectedItems,
          (Item) => window.Explorer.GetItemById(Item.C1PartId)?.Name || '-'
        );
        C0PartPicker.ValueBox.value = SharedC0Part.Mixed ? '' : SharedC0Part.Value;
        C1PartPicker.ValueBox.value = SharedC1Part.Mixed ? '' : SharedC1Part.Value;
      }

      const BasePartKeys = new Set(['Position', 'Size', 'Transparency', 'Reflectance', 'Mirror']);
      const JointKeys = new Set(['C0', 'C1']);
      const LightingKeys = new Set(['Brightness', 'Ambient', 'TimeOfDay', 'GeographicLatitude']);
      const ControllerKeys = new Set(['WalkSpeed', 'JumpPower']);
      for (const [Key, Input] of Inputs) {
        let Visible = false;
        if (Key === 'Name' || Key === 'ClassName') {
          Visible = true;
        } else if (BasePartKeys.has(Key)) {
          Visible = AllBasePartsOrModels;
        } else if (JointKeys.has(Key)) {
          Visible = AllJoints;
        } else if (Key === 'MaxTouchVelocity') {
          Visible = AllGlue;
        } else if (Key === 'Speed') {
          Visible = AllMotors;
        } else if (LightingKeys.has(Key)) {
          Visible = IsSingleLighting;
        } else if (ControllerKeys.has(Key)) {
          Visible = AllControllers || IsSinglePlayers;
        } else if (Key === 'Gravity') {
          Visible = IsSinglePlayers;
        }

        FieldRows.get(Key).hidden = !Visible;
        Input.disabled = !Visible || !Defs.get(Key).Editable ||
          (Key === 'Name' && IncludesProtectedService) ||
          (BasePartKeys.has(Key) && !HasTargetParts);
        if (Visible) {
          SyncFieldValue(Key, BasePartKeys.has(Key) ? TargetParts : SelectedItems);
        } else {
          Input.value = '-';
        }
        Input.removeAttribute('aria-invalid');
      }
      if (AmbientSwatch) {
        AmbientSwatch.disabled = !IsSingleLighting;
        AmbientSwatch.value = IsSingleLighting ? RgbToHex(Lighting.Ambient) : '#949494';
      }

      const HasForm = HasTargetParts && TargetParts.every((Item) =>
        Item.Shape !== 'Ball' && Item.Shape !== 'Cylinder'
      );
      FormRow.hidden = !HasForm;
      Dropdown.SetDisabled(!HasForm);
      if (HasForm) {
        const SharedForm = GetSharedValue(TargetParts, (Item) => Item.FormFactor ?? 'Brick');
        Dropdown.SetValue(SharedForm.Mixed ? null : SharedForm.Value);
      } else {
        Dropdown.SetValue('Brick');
      }

      CanSizePlateRow.hidden = !AllBasePartsOrModels;
      CanSizePlateInput.disabled = !HasTargetParts;
      if (HasTargetParts) {
        const SharedCanSize = GetSharedValue(TargetParts, (Item) => Boolean(Item.CanSizePlate));
        CanSizePlateInput.indeterminate = SharedCanSize.Mixed;
        CanSizePlateInput.checked = !SharedCanSize.Mixed && Boolean(SharedCanSize.Value);
      } else {
        CanSizePlateInput.indeterminate = false;
        CanSizePlateInput.checked = false;
      }

      LockRow.hidden = !AllBasePartsOrModels;
      LockInput.disabled = !HasTargetParts;
      if (HasTargetParts) {
        const SharedLock = GetSharedValue(TargetParts, (Item) => Boolean(Item.Lock));
        LockInput.indeterminate = SharedLock.Mixed;
        LockInput.checked = !SharedLock.Mixed && Boolean(SharedLock.Value);
      } else {
        LockInput.indeterminate = false;
        LockInput.checked = false;
      }

      AnchoredRow.hidden = !AllBasePartsOrModels;
      AnchoredInput.disabled = !HasTargetParts;
      if (HasTargetParts) {
        const SharedAnchored = GetSharedValue(
          TargetParts,
          (Item) => (Item.Anchored === undefined ? Item.Name === 'Baseplate' : Boolean(Item.Anchored))
        );
        AnchoredInput.indeterminate = SharedAnchored.Mixed;
        AnchoredInput.checked = !SharedAnchored.Mixed && Boolean(SharedAnchored.Value);
      } else {
        AnchoredInput.indeterminate = false;
        AnchoredInput.checked = false;
      }

      CanCollideRow.hidden = !AllBasePartsOrModels;
      CanCollideInput.disabled = !HasTargetParts;
      if (HasTargetParts) {
        const SharedCollide = GetSharedValue(
          TargetParts,
          (Item) => Item.CanCollide !== false
        );
        CanCollideInput.indeterminate = SharedCollide.Mixed;
        CanCollideInput.checked = !SharedCollide.Mixed && Boolean(SharedCollide.Value);
      } else {
        CanCollideInput.indeterminate = false;
        CanCollideInput.checked = false;
      }

      SurfaceList.hidden = !AllBasePartsOrModels;
      for (const SurfaceDropdown of SurfaceDropdowns.values()) {
        SurfaceDropdown.SetDisabled(!HasTargetParts);
      }
      if (HasTargetParts) {
        SyncSurfaceDropdowns(TargetParts);
      } else if (AllBasePartsOrModels) {
        for (const SurfaceDropdown of SurfaceDropdowns.values()) {
          SurfaceDropdown.SetValue(null);
        }
        for (const Box of SurfaceValueBoxes.values()) {
          Box.value = '-';
        }
      }

      CullingRow.hidden = !IsSingleWorkspace;
      CullingInput.disabled = !IsSingleWorkspace;
      CullingInput.checked = IsSingleWorkspace && SelectedItems[0].Culling;

      ShadowsRow.hidden = !IsSingleLighting;
      ShadowsInput.disabled = !IsSingleLighting;
      ShadowsInput.checked = IsSingleLighting && SelectedItems[0].Shadows !== false;

      OutlinesRow.hidden = !IsSingleLighting;
      OutlinesInput.disabled = !IsSingleLighting;
      OutlinesInput.checked = IsSingleLighting && Boolean(SelectedItems[0].Outlines);

      AnimationsRow.hidden = !IsSinglePlayers;
      AnimationsInput.disabled = !IsSinglePlayers;
      AnimationsInput.checked = IsSinglePlayers && SelectedItems[0].AnimationsEnabled !== false;

      WalkAnimationRow.hidden = !IsSinglePlayers;
      WalkAnimationDropdown.SetDisabled(!IsSinglePlayers);
      const WalkAnimValue = IsSinglePlayers ? (SelectedItems[0].WalkAnimation || 'Animation1') : 'Animation1';
      WalkAnimationDropdown.SetValue(WalkAnimValue);
      WalkAnimationValueBox.value = WalkAnimValue;

      ControllerRow.hidden = !AllFlags;
      ControllerDropdown.SetDisabled(!AllFlags);
      if (AllFlags) {
        const SharedController = GetSharedValue(
          SelectedItems,
          (Item) => Item.Controller || 'Controller1'
        );
        ControllerDropdown.SetValue(SharedController.Mixed ? null : SharedController.Value);
        ControllerValueBox.value = SharedController.Mixed ? '' : SharedController.Value;
      } else {
        ControllerDropdown.SetValue('Controller1');
        ControllerValueBox.value = 'Controller1';
      }

      let RemovedOldForm = false;
      for (const Item of TargetParts) {
        const ItemHasForm = Item.ClassName === 'BasePart' &&
          Item.Shape !== 'Ball' && Item.Shape !== 'Cylinder';
        if (!ItemHasForm && Object.hasOwn(Item, 'FormFactor')) {
          delete Item.FormFactor;
          RemovedOldForm = true;
        }
      }
      SaveStatus.textContent = '';
      delete SaveStatus.dataset.state;
      if (RemovedOldForm) {
        SaveChanges();
      }
    }

    document.addEventListener('SceneSelectionChange', (Event) => {
      SetSelection(Event.detail.Items);
    });
    document.addEventListener('SceneItemPositionChanged', (Event) => {
      const Targets = GetTargetParts();
      if (Targets.length > 0 && Event.detail.Items.some((Item) => Targets.includes(Item))) {
        SyncFieldValue('Position', Targets);
      }
    });
    document.addEventListener('SceneItemSizeChanged', (Event) => {
      const Targets = GetTargetParts();
      if (Targets.length > 0 && Event.detail.Items.some((Item) => Targets.includes(Item))) {
        SyncFieldValue('Size', Targets);
      }
    });
    document.addEventListener('SceneHierarchyChanged', (Event) => {
      if (SelectedItems.length > 0 &&
        Event.detail.Items.some((Item) => SelectedItems.includes(Item))) {
        SyncParentValue(SelectedItems);
      }
      const HasModelSelected = SelectedItems.some((Item) =>
        Item.ClassName === 'Model' || Item.ClassName === 'PlayerModel'
      );
      if (HasModelSelected) {
        SetSelection(SelectedItems);
      }
    });
    document.addEventListener('SceneJointChanged', (Event) => {
      if (SelectedItems.length > 0 &&
        SelectedItems.every((Item) => IsJointClass(Item.ClassName)) &&
        Event.detail.Items.some((Item) => SelectedItems.includes(Item))) {
        SyncFieldValue('C0', SelectedItems);
        SyncFieldValue('C1', SelectedItems);
      }
    });
    document.addEventListener('SceneSurfaceChanged', (Event) => {
      const Targets = GetTargetParts();
      if (Targets.length > 0 && Event.detail.Items.some((Item) => Targets.includes(Item))) {
        SyncSurfaceDropdowns(Targets);
      }
    });

    Win.SetContent(Panel);
    SetSelection([]);
  }

  window.Properties = { Load };
})();
