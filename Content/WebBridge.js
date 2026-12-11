(() => {
  if (window.PlaceBridge) {
    return;
  }

  window.PlaceBridge = {
    async LoadBrickColors() {
      const Response = await fetch('api/brick-colors');
      if (!Response.ok) {
        throw new Error(`BrickColor data request failed with status ${Response.status}`);
      }
      return Response.json();
    },
    async LoadPlace() {
      const Response = await fetch('api/place');
      if (!Response.ok) {
        throw new Error(`Place request failed with status ${Response.status}`);
      }
      return Response.json();
    },
    async Ping() {
      const Start = performance.now();
      const Response = await fetch('api/ping', { cache: 'no-store' });
      if (!Response.ok) {
        throw new Error(`Ping request failed with status ${Response.status}`);
      }
      return Math.max(0, Math.round(performance.now() - Start));
    },
    async GetPlaceSize() {
      const Response = await fetch('api/place-size', { cache: 'no-store' });
      if (!Response.ok) {
        throw new Error(`Place size request failed with status ${Response.status}`);
      }
      const Body = await Response.json();
      return Number.isFinite(Body.sizeBytes) ? Body.sizeBytes : 0;
    },
    async SavePlace(Scene) {
      const Response = await fetch('api/place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Scene)
      });
      if (!Response.ok) {
        const Body = await Response.json().catch(() => ({}));
        throw new Error(Body.error || `Place save failed with status ${Response.status}`);
      }
      const Body = await Response.json().catch(() => ({}));
      if (Number.isFinite(Body.sizeBytes)) {
        window.dispatchEvent(new CustomEvent('PlaceSizeUpdated', {
          detail: { SizeBytes: Body.sizeBytes }
        }));
      }
    }
  };
})();
