(() => {
  if (window.PlaceBridge || window.location.protocol === 'file:') {
    return;
  }

  function WithPath(Url, RelativePath) {
    if (typeof RelativePath === 'string' && RelativePath.trim()) {
      return `${Url}?path=${encodeURIComponent(RelativePath)}`;
    }
    return Url;
  }

  window.PlaceBridge = {
    async LoadBrickColors() {
      const Response = await fetch(new URL('CONTENT/WINDOWING/PROPERTIES/BRICKCOLOR/BRICKCOLOR.JSON', document.baseURI));
      if (!Response.ok) {
        throw new Error(`BrickColor data request failed with status ${Response.status}`);
      }
      return Response.json();
    },
    async ListPlaces() {
      const Response = await fetch('api/places', { cache: 'no-store' });
      if (!Response.ok) {
        throw new Error(`Places request failed with status ${Response.status}`);
      }
      const Body = await Response.json();
      return Array.isArray(Body.places) ? Body.places : [];
    },
    async ListLibraryPlaces() {
      const Response = await fetch('api/library-places', { cache: 'no-store' });
      if (!Response.ok) {
        throw new Error(`Place library request failed with status ${Response.status}`);
      }
      const Body = await Response.json();
      return Array.isArray(Body.places) ? Body.places : [];
    },
    async LoadPlace(RelativePath = null) {
      const Response = await fetch(WithPath('api/place', RelativePath), { cache: 'no-store' });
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
    async GetPlaceSize(RelativePath = null) {
      const Response = await fetch(WithPath('api/place-size', RelativePath), { cache: 'no-store' });
      if (!Response.ok) {
        throw new Error(`Place size request failed with status ${Response.status}`);
      }
      const Body = await Response.json();
      return Number.isFinite(Body.sizeBytes) ? Body.sizeBytes : 0;
    },
    async SavePlace(Scene, RelativePath = null) {
      const Payload = JSON.stringify(Scene);
      const Response = await fetch(WithPath('api/place', RelativePath), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: Payload,
        keepalive: Payload.length < 60000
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
