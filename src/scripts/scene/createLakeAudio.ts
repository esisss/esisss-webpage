import { createLakeMusic } from "./createLakeMusic";
import { createRalofVoice } from "./createRalofVoice";

// The scene and the React audio control mount independently.
let strokeListener: ((pan: number, strength: number) => void) | undefined;

export function soundMistStroke(pan: number, strength: number) {
  strokeListener?.(pan, strength);
}

// The lake ambience is generated locally. Only the soft noise bed loops; each lap and
// timber creak has its own timing and pitch. The water stays centered around the hull.
export function createLakeAudio(context: AudioContext) {
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  // Keep the greeting audible while the lake fades in.
  const speech = context.createGain();
  speech.gain.value = 0.14;
  speech.connect(context.destination);
  const music = createLakeMusic(context);
  const voice = createRalofVoice(context, speech, music.softenForVoice);
  const noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  function band(frequency: number, width: number, pan: number) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = width;
    const volume = context.createGain();
    volume.gain.value = 0;
    const stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    source.connect(filter).connect(volume).connect(stereo).connect(master);
    source.start(0, Math.random() * noise.duration);
    return { filter, gain: volume.gain, stereo };
  }

  // Steady, broad midrange noise. Only the cursor moves the wind's pitch.
  for (const side of [-1, 1]) {
    band(470, 0.95, side * 0.35).gain.value = 0.115;
    band(180, 0.78, side * 0.28).gain.value = 0.085;
    band(1050, 0.8, side * 0.38).gain.value = 0.037;
  }

  const breath = band(235, 0.85, 0);
  function brush(pan: number, strength: number) {
    const now = context.currentTime;
    breath.stereo.pan.setTargetAtTime(pan * 0.22, now, 0.12);
    breath.filter.frequency.setTargetAtTime(240 + 110 * strength, now, 0.14);
    // Release even if the render loop stops receiving pointer updates.
    breath.gain.cancelScheduledValues(now);
    breath.gain.setTargetAtTime(0.105 * strength, now, 0.11);
    breath.gain.setTargetAtTime(0, now + 0.08, 0.28);
  }

  // A continuous wash swells and recedes without a hard attack or side changes.
  const body = band(350, 1.25, 0);
  const foam = band(1150, 0.95, 0);
  body.gain.value = 0.10;
  foam.gain.value = 0.022;
  // Overlapping resonances give the trickle a soft, irregular burble.
  // Keep it at the hull, with no discrete droplet attacks or stereo sweeps.
  const trickle = [440, 690, 980].map((pitch) => ({
    ...band(pitch, 10, 0),
    pitch,
  }));
  let nextRipple = 0;
  const wood = band(200, 22, -0.06);
  let nextLap = 0;
  let nextCreak = 7;

  function tick() {
    const now = context.currentTime;
    if (now >= nextRipple) {
      for (const { pitch, filter, gain } of trickle) {
        const frequency = pitch * (0.86 + Math.random() * 0.32);
        filter.frequency.setTargetAtTime(frequency, now, 0.085);
        gain.setTargetAtTime((0.038 + Math.random() * 0.09) * (550 / pitch), now, 0.075);
      }
      nextRipple = now + 0.20;
    }
    if (now >= nextLap) {
      const level = 0.17 + Math.random() * 0.065;
      const duration = 2.8 + Math.random() * 1.8;
      body.filter.frequency.setTargetAtTime(295 + Math.random() * 95, now, 0.65);
      body.gain.setValueCurveAtTime(
        [0.10, 0.13, level * 0.92, level, level * 0.8, 0.13, 0.11, 0.10],
        now, duration,
      );
      foam.gain.setValueCurveAtTime(
        [0.022, 0.025, 0.038, 0.057, 0.05, 0.037, 0.026, 0.022],
        now, duration,
      );
      nextLap = now + duration + Math.random() * 0.8;
    }
    if (now >= nextCreak) {
      const pitch = 155 + Math.random() * 80;
      wood.filter.frequency.setValueAtTime(pitch, now);
      wood.filter.frequency.linearRampToValueAtTime(pitch * 1.17, now + 0.68);
      wood.gain.setValueCurveAtTime([0, 0.08, 0.14, 0.19, 0.13, 0.05, 0], now, 1.1);
      nextCreak = now + 9 + Math.random() * 16;
    }
  }

  let timer: number | undefined;
  let pause: number | undefined;
  function setActive(active: boolean) {
    window.clearInterval(timer);
    window.clearTimeout(pause);
    master.gain.setTargetAtTime(active ? 0.30 : 0, context.currentTime, active ? 0.55 : 0.05);
    music.setActive(active);
    voice.setActive(active);
    strokeListener = active ? brush : undefined;
    if (active) {
      if (context.state !== "running") void context.resume();
      tick();
      timer = window.setInterval(tick, 250);
    } else {
      pause = window.setTimeout(() => {
        music.pause();
        void context.suspend();
      }, 350);
    }
  }

  return {
    setActive,
    dispose() {
      if (strokeListener === brush) strokeListener = undefined;
      window.clearInterval(timer);
      window.clearTimeout(pause);
      voice.dispose();
      music.dispose();
      void context.close();
    },
  };
}
