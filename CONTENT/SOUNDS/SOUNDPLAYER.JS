(() => {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const Clips = {
    Beep: new Audio(new URL('CONTENT/SOUNDS/BEEP.MP3', document.baseURI)),
    Hit: new Audio(new URL('CONTENT/SOUNDS/HIT.MP3', document.baseURI)),
    Jump: new Audio(new URL('CONTENT/SOUNDS/JUMP.MP3', document.baseURI)),
    Land: new Audio(new URL('CONTENT/SOUNDS/LAND.MP3', document.baseURI)),
    PaperCrumble: new Audio(new URL('CONTENT/SOUNDS/PAPERCRUMBLE.MP3', document.baseURI)),
    Snap: new Audio(new URL('CONTENT/SOUNDS/SNAP.MP3', document.baseURI)),
    SprayPart: new Audio(new URL('CONTENT/SOUNDS/SPRAYPART.MP3', document.baseURI)),
    Walk: new Audio(new URL('CONTENT/SOUNDS/WALK.MP3', document.baseURI))
  };
  const ConnectedClips = new WeakSet();
  let Context;
  let LastSnapTime = 0;

  function Connect(Clip) {
    if (!AudioContext) {
      throw new Error('AudioContext is unavailable');
    }

    if (!Context) {
      Context = new AudioContext();
    }

    if (!ConnectedClips.has(Clip)) {
      const Source = Context.createMediaElementSource(Clip);
      const Gain = Context.createGain();
      Gain.gain.value = 2;
      Source.connect(Gain);
      Gain.connect(Context.destination);
      ConnectedClips.add(Clip);
    }
  }

  function Play(Name) {
    const Clip = Clips[Name];
    if (!Clip) {
      throw new Error(`Unknown sound: ${Name}`);
    }

    if (Name === 'Snap') {
      const Now = window.performance.now();
      if (Now - LastSnapTime < 25) {
        return;
      }
      LastSnapTime = Now;
    }

    try {
      Connect(Clip);
      if (Context.state === 'suspended') {
        Context.resume().catch((Err) => console.error('Unable to resume audio playback.', Err));
      }
      Clip.loop = false;
      Clip.currentTime = 0;
      Clip.play()?.catch((Err) => console.error(`Unable to play ${Name}.`, Err));
    } catch (Err) {
      console.error(`Unable to play ${Name}.`, Err);
    }
  }

  function PlayLoop(Name) {
    const Clip = Clips[Name];
    if (!Clip) {
      throw new Error(`Unknown sound: ${Name}`);
    }

    try {
      Connect(Clip);
      if (Context.state === 'suspended') {
        Context.resume().catch((Err) => console.error('Unable to resume audio playback.', Err));
      }
      Clip.loop = true;
      if (Clip.paused || Clip.ended) {
        Clip.currentTime = 0;
        Clip.play()?.catch((Err) => console.error(`Unable to play ${Name}.`, Err));
      }
    } catch (Err) {
      console.error(`Unable to play ${Name}.`, Err);
    }
  }

  function Stop(Name) {
    const Clip = Clips[Name];
    if (!Clip) {
      throw new Error(`Unknown sound: ${Name}`);
    }

    try {
      Clip.loop = false;
      if (!Clip.paused) {
        Clip.pause();
      }
      Clip.currentTime = 0;
    } catch (Err) {
      console.error(`Unable to stop ${Name}.`, Err);
    }
  }

  window.SoundPlayer = { Play, PlayLoop, Stop };
  window.Sound = window.SoundPlayer;
})();
