import themeUrl from "../../assets/audio/the-thief-in-a-lake.mp3?url";

export function createLakeMusic(context: AudioContext) {
  // Stream the crossfaded loop instead of retaining the full PCM track in RAM.
  const track = new Audio(themeUrl);
  track.loop = true;
  const source = context.createMediaElementSource(track);
  const volume = context.createGain();
  const duck = context.createGain();
  volume.gain.value = 0;
  source.connect(volume).connect(duck).connect(context.destination);
  let active = false;

  function setActive(enabled: boolean) {
    if (active === enabled) return;
    active = enabled;
    const now = context.currentTime;
    volume.gain.setTargetAtTime(enabled ? 0.13 : 0, now, enabled ? 1.3 : 0.05);
    if (enabled) {
      void track.play().catch((error) => {
        if (active) console.warn("Lake music unavailable", error);
      });
    } else {
      duck.gain.cancelScheduledValues(now);
      duck.gain.setTargetAtTime(1, now, 0.1);
    }
  }

  function softenForVoice() {
    const now = context.currentTime;
    duck.gain.cancelScheduledValues(now);
    duck.gain.setTargetAtTime(0.55, now, 0.045);
    duck.gain.setTargetAtTime(1, now + 0.62, 0.55);
  }

  return {
    setActive,
    softenForVoice,
    pause: () => track.pause(),
    dispose() {
      active = false;
      track.pause();
      track.removeAttribute("src");
      track.load();
      source.disconnect();
    },
  };
}
