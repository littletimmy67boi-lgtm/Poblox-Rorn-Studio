(() => {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const Clips = {
    Beep: new Audio(new URL('Content/Sounds/Beep.mp3', document.baseURI)),
    Hit: new Audio(new URL('Content/Sounds/Hit.mp3', document.baseURI)),
    PaperCrumble: new Audio(new URL('Content/Sounds/PaperCrumble.mp3', document.baseURI)),
    Snap: new Audio(new URL('Content/Sounds/Snap.mp3', document.baseURI)),
    SprayPart: new Audio(new URL('Content/Sounds/SprayPart.mp3', document.baseURI))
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
      Clip.currentTime = 0;
      Clip.play()?.catch((Err) => console.error(`Unable to play ${Name}.`, Err));
    } catch (Err) {
      console.error(`Unable to play ${Name}.`, Err);
    }
  }

  window.SoundPlayer = { Play };
  window.Sound = window.SoundPlayer;
})();
