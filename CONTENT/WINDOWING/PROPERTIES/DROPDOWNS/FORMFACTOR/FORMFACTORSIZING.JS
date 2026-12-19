(() => {
  const IncrementsY = {
    Brick: 1.2,
    Symmetric: 1.0,
    Plate: 0.4
  };

  function RoundValue(Value) {
    return Number(Value.toFixed(4));
  }

  function GetFormFactor(Item) {
    if (!Item || Item.Shape === 'Ball' || Item.Shape === 'Cylinder') {
      return 'Symmetric';
    }
    return Object.hasOwn(IncrementsY, Item.FormFactor) ? Item.FormFactor : 'Brick';
  }

  function CanResizeAxis(Item, Axis) {
    if (!Item || (Item.ClassName !== 'BasePart' && Item.ClassName !== 'SpawnLocation' && Item.ClassName !== 'Seat')) {
      return false;
    }
    if (Axis === 1 && GetFormFactor(Item) === 'Plate' && !Item.CanSizePlate) {
      return false;
    }
    return true;
  }

  function GetAxisIncrement(Item, Axis) {
    const DefaultGrid = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    if (Axis !== 1) {
      return DefaultGrid;
    }
    return IncrementsY[GetFormFactor(Item)] ?? DefaultGrid;
  }

  function GetMinSize(Item, Axis) {
    return GetAxisIncrement(Item, Axis);
  }

  function SnapAxisSize(Item, Axis, Value) {
    if (!Number.isFinite(Value)) {
      throw new RangeError('Size value must be finite');
    }
    if (!CanResizeAxis(Item, Axis)) {
      return Item.Size[Axis];
    }

    const Increment = GetAxisIncrement(Item, Axis);
    const MinSize = GetMinSize(Item, Axis);
    const Snapped = Math.round(Value / Increment) * Increment;
    return RoundValue(Math.max(MinSize, Snapped));
  }

  function GetCombinedIncrement(Items, Axis) {
    const DefaultGrid = window.SnapToGrid ? window.SnapToGrid.GridSize : 1;
    if (Axis !== 1 || !Array.isArray(Items) || Items.length === 0) {
      return DefaultGrid;
    }

    const First = GetAxisIncrement(Items[0], 1);
    const Uniform = Items.every((Item) => GetAxisIncrement(Item, 1) === First);
    return Uniform ? First : DefaultGrid;
  }

  function GetSizeForFormFactor(Item, NewFormFactor) {
    if (!Item || !Array.isArray(Item.Size) || Item.Size.length !== 3) {
      throw new TypeError('Part must have a valid Size vector');
    }
    if (Item.Shape === 'Ball' || Item.Shape === 'Cylinder') {
      return Item.Size[1];
    }

    const FormFactor = Object.hasOwn(IncrementsY, NewFormFactor)
      ? NewFormFactor
      : GetFormFactor(Item);
    if (FormFactor === 'Plate' && !Item.CanSizePlate) {
      return IncrementsY.Plate;
    }

    const Increment = IncrementsY[FormFactor];
    const Snapped = Math.round(Item.Size[1] / Increment) * Increment;
    return RoundValue(Math.max(Increment, Snapped));
  }

  window.FormFactorSize = {
    IncrementsY,
    GetFormFactor,
    CanResizeAxis,
    GetAxisIncrement,
    GetMinSize,
    SnapAxisSize,
    GetCombinedIncrement,
    GetSizeForFormFactor,
    RoundValue
  };
})();
