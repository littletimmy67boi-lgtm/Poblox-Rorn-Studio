(() => {
  const GridSize = 1;

  function Snap(Value, Size = GridSize) {
    if (!Number.isFinite(Value) || !Number.isFinite(Size) || Size <= 0) {
      throw new RangeError('Grid snapping requires finite values and a positive grid size');
    }
    return Math.round(Value / Size) * Size;
  }

  function RoundValue(Value) {
    const Rounded = Number(Value.toFixed(4));
    return Rounded === 0 ? 0 : Rounded;
  }

  function FindSurfaceSnap(RawCenterAxis, Axis, SelectionBounds, OtherParts, Threshold) {
    if (!Array.isArray(OtherParts) || OtherParts.length === 0 || !SelectionBounds) {
      return null;
    }

    const AxisA = (Axis + 1) % 3;
    const AxisB = (Axis + 2) % 3;
    const SelMinA = SelectionBounds.Min[AxisA];
    const SelMaxA = SelectionBounds.Max[AxisA];
    const SelMinB = SelectionBounds.Min[AxisB];
    const SelMaxB = SelectionBounds.Max[AxisB];
    const SelHalf = SelectionBounds.HalfExtents[Axis];

    let BestSnap = null;
    let BestDistance = Threshold;

    for (const Part of OtherParts) {
      if (!Part || (Part.ClassName !== 'BasePart' && Part.ClassName !== 'SpawnLocation' && Part.ClassName !== 'Seat') ||
        !Array.isArray(Part.Position) || !Array.isArray(Part.Size)) {
        continue;
      }

      const Half = window.PartGeometry
        ? window.PartGeometry.GetWorldHalfExtents(Part)
        : [Part.Size[0] / 2, Part.Size[1] / 2, Part.Size[2] / 2];

      const OtherMinA = Part.Position[AxisA] - Half[AxisA];
      const OtherMaxA = Part.Position[AxisA] + Half[AxisA];
      const OtherMinB = Part.Position[AxisB] - Half[AxisB];
      const OtherMaxB = Part.Position[AxisB] + Half[AxisB];

      const OverlapA = SelMinA < OtherMaxA - 0.005 && SelMaxA > OtherMinA + 0.005;
      const OverlapB = SelMinB < OtherMaxB - 0.005 && SelMaxB > OtherMinB + 0.005;
      const GapA = Math.max(0, SelMinA - OtherMaxA, OtherMinA - SelMaxA);
      const GapB = Math.max(0, SelMinB - OtherMaxB, OtherMinB - SelMaxB);
      if (GapA > 0.5 || GapB > 0.5) {
        continue;
      }

      const OtherMin = Part.Position[Axis] - Half[Axis];
      const OtherMax = Part.Position[Axis] + Half[Axis];
      const Candidates = [];

      if (OverlapA && OverlapB) {
        Candidates.push(OtherMax + SelHalf, OtherMin - SelHalf);
      }

      const AllowFlushEdge = Axis === 1
        ? (GapA <= 0.05 && OverlapB) || (GapB <= 0.05 && OverlapA)
        : !(OverlapA && OverlapB);
      if (AllowFlushEdge) {
        Candidates.push(OtherMin + SelHalf, OtherMax - SelHalf);
      }

      for (const Candidate of Candidates) {
        const Distance = Math.abs(RawCenterAxis - Candidate);
        if (Distance <= BestDistance) {
          BestDistance = Distance;
          BestSnap = Candidate;
        }
      }
    }

    return BestSnap === null ? null : RoundValue(BestSnap);
  }

  window.SnapToGrid = { GridSize, Snap, FindSurfaceSnap };
})();