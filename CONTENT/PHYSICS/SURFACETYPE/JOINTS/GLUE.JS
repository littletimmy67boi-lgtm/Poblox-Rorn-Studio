(() => {
  function IsGlue(Item) {
    return Boolean(Item && Item.ClassName === 'Glue');
  }

  function GetThreshold(Joint) {
    const Raw = Joint?.MaxTouchVelocity ?? Joint?.MaxForceVelocity ?? 0;
    return Number.isFinite(Raw) && Raw >= 0 ? Raw : 0;
  }

  function GetActiveLinks(Items, BodiesByItem, BrokenJoints = null) {
    if (!Array.isArray(Items) || !BodiesByItem) {
      return [];
    }
    const ItemsById = new Map();
    for (const Item of Items) {
      if (Item && Item.Id) {
        ItemsById.set(Item.Id, Item);
      }
    }
    const Links = [];
    for (const Item of Items) {
      if (!IsGlue(Item) || BrokenJoints?.has?.(Item)) {
        continue;
      }
      const PartA = ItemsById.get(Item.C0PartId);
      const PartB = ItemsById.get(Item.C1PartId);
      if (!PartA || !PartB || PartA === PartB) {
        continue;
      }
      const BodyA = BodiesByItem.get(PartA);
      const BodyB = BodiesByItem.get(PartB);
      if (BodyA && BodyB) {
        Links.push({
          Joint: Item,
          BodyA,
          BodyB,
          Type: 'Glue'
        });
      }
    }
    return Links;
  }

  function ComputeContactImpactSpeed(Manifold, UsePreGravity = false) {
    const { BodyA, BodyB, Normal, Points } = Manifold;
    const DynA = BodyA.Cluster || BodyA;
    const DynB = BodyB.Cluster || BodyB;
    const VaBase = UsePreGravity && DynA.PreGravityVelocity ? DynA.PreGravityVelocity : DynA.Velocity;
    const VbBase = UsePreGravity && DynB.PreGravityVelocity ? DynB.PreGravityVelocity : DynB.Velocity;
    const Wa = DynA.AngularVelocity;
    const Wb = DynB.AngularVelocity;
    const SamplePoints = Array.isArray(Points) && Points.length > 0 ? Points : null;
    const Count = SamplePoints ? SamplePoints.length : 1;

    let MaxSpeed = 0;
    for (let I = 0; I < Count; I += 1) {
      const Pos = SamplePoints ? SamplePoints[I].Position : BodyA.Position;
      const Pax = Pos[0] - DynA.Position[0];
      const Pay = Pos[1] - DynA.Position[1];
      const Paz = Pos[2] - DynA.Position[2];
      const Vax = VaBase[0] + Wa[1] * Paz - Wa[2] * Pay;
      const Vay = VaBase[1] + Wa[2] * Pax - Wa[0] * Paz;
      const Vaz = VaBase[2] + Wa[0] * Pay - Wa[1] * Pax;

      const Pbx = Pos[0] - DynB.Position[0];
      const Pby = Pos[1] - DynB.Position[1];
      const Pbz = Pos[2] - DynB.Position[2];
      const Vbx = VbBase[0] + Wb[1] * Pbz - Wb[2] * Pby;
      const Vby = VbBase[1] + Wb[2] * Pbx - Wb[0] * Pbz;
      const Vbz = VbBase[2] + Wb[0] * Pby - Wb[1] * Pbx;

      const Rx = Vbx - Vax;
      const Ry = Vby - Vay;
      const Rz = Vbz - Vaz;
      const Closing = -(Rx * Normal[0] + Ry * Normal[1] + Rz * Normal[2]);
      if (Closing > MaxSpeed) {
        MaxSpeed = Closing;
      }
    }
    return MaxSpeed;
  }

  function ProcessContacts(Contacts, Items, BrokenJoints = null, SubDt = 0) {
    if (!Array.isArray(Contacts) || Contacts.length === 0 || !Array.isArray(Items)) {
      return [];
    }

    const GlueByPartId = new Map();
    for (const Item of Items) {
      if (!IsGlue(Item) || BrokenJoints?.has?.(Item)) {
        continue;
      }
      for (const PartId of [Item.C0PartId, Item.C1PartId]) {
        if (!PartId) {
          continue;
        }
        let List = GlueByPartId.get(PartId);
        if (!List) {
          List = [];
          GlueByPartId.set(PartId, List);
        }
        List.push(Item);
      }
    }

    if (GlueByPartId.size === 0) {
      return [];
    }

    const GravAccel = window.Gravity?.GetAcceleration?.() ?? window.Gravity?.Acceleration ?? 196.2;
    const GravStepFloor = SubDt > 0 ? GravAccel * SubDt * 1.15 : 0;
    const Broken = [];
    const BrokenSet = new Set();

    for (const Manifold of Contacts) {
      const { BodyA, BodyB } = Manifold;
      const IdA = BodyA.Item?.Id;
      const IdB = BodyB.Item?.Id;
      const JointsA = IdA ? GlueByPartId.get(IdA) : null;
      const JointsB = IdB ? GlueByPartId.get(IdB) : null;
      if (!JointsA && !JointsB) {
        continue;
      }

      const ImpactSpeed = ComputeContactImpactSpeed(Manifold, false);
      let PreGravSpeed = -1;

      for (let Side = 0; Side < 2; Side += 1) {
        const Joints = Side === 0 ? JointsA : JointsB;
        const OtherId = Side === 0 ? IdB : IdA;
        if (!Joints) {
          continue;
        }
        for (const Joint of Joints) {
          if (BrokenSet.has(Joint)) {
            continue;
          }
          if (OtherId && (Joint.C0PartId === OtherId || Joint.C1PartId === OtherId)) {
            continue;
          }
          const Threshold = GetThreshold(Joint);
          let Breaks;
          if (Threshold < GravStepFloor) {
            if (PreGravSpeed < 0) {
              PreGravSpeed = ComputeContactImpactSpeed(Manifold, true);
            }
            Breaks = PreGravSpeed > Threshold || ImpactSpeed > GravStepFloor;
          } else {
            Breaks = ImpactSpeed > Threshold;
          }
          if (Breaks) {
            BrokenSet.add(Joint);
            BrokenJoints?.add?.(Joint);
            Broken.push(Joint);
          }
        }
      }
    }

    return Broken;
  }

  window.GlueJoint = {
    IsGlue,
    GetThreshold,
    GetActiveLinks,
    ProcessContacts
  };
})();
