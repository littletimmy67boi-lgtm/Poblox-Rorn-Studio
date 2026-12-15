(() => {
  let Enabled = true;

  function NormalizePlane(Plane) {
    const Length = Math.hypot(Plane[0], Plane[1], Plane[2]);
    return Length > 0 ? Plane.map((Component) => Component / Length) : Plane;
  }

  function ExtractFrustumPlanes(Matrix) {
    const Rows = [
      [Matrix[0], Matrix[4], Matrix[8], Matrix[12]],
      [Matrix[1], Matrix[5], Matrix[9], Matrix[13]],
      [Matrix[2], Matrix[6], Matrix[10], Matrix[14]],
      [Matrix[3], Matrix[7], Matrix[11], Matrix[15]]
    ];

    return [
      Rows[3].map((Value, Index) => Value + Rows[0][Index]),
      Rows[3].map((Value, Index) => Value - Rows[0][Index]),
      Rows[3].map((Value, Index) => Value + Rows[1][Index]),
      Rows[3].map((Value, Index) => Value - Rows[1][Index]),
      Rows[3].map((Value, Index) => Value + Rows[2][Index]),
      Rows[3].map((Value, Index) => Value - Rows[2][Index])
    ].map(NormalizePlane);
  }

  function IsSphereVisible(Planes, Center, Radius) {
    return Planes.every(([X, Y, Z, Distance]) =>
      X * Center[0] + Y * Center[1] + Z * Center[2] + Distance >= -Radius
    );
  }

  function SetEnabled(Value) {
    if (typeof Value !== 'boolean') {
      throw new TypeError('Culling state must be a boolean');
    }
    Enabled = Value;
  }

  function IsEnabled() {
    return Enabled;
  }

  window.Culling = { ExtractFrustumPlanes, IsSphereVisible, SetEnabled, IsEnabled };
})();