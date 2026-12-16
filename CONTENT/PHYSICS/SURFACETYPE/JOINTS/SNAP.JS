(() => {
  function IsSnap(Item) {
    return Boolean(Item && Item.ClassName === 'Snap');
  }

  function GetActiveLinks(Items, BodiesByItem) {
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
      if (!IsSnap(Item)) {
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
          Type: 'Snap'
        });
      }
    }
    return Links;
  }

  window.SnapJoint = {
    IsSnap,
    GetActiveLinks
  };
})();
