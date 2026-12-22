import voiceUrl from "../../assets/audio/ralof.wav?url";
import { ralofTalkTracker } from "../../utils/ralofTalkTracker";

// One second per take, including a little silence after each breath.
const takes = { ah: 0, oh: 1, uhm: 2, mhumm: 3, hmm: 4, hah: 5 };
const lines = new Map([
  ["intro", takes.ah],
  ["who_are_you", takes.oh],
  ["what_did_you_find", takes.uhm],
  ["what_did_tablet_say", takes.mhumm],
  ["where_to_find", takes.hmm],
  ["other_creations", takes.oh],
  ["see_creations", takes.ah],
  ["what_does_he_seek", takes.hmm],
  ["the_fort", takes.mhumm],
  ["sounds_crazy", takes.hah],
  ["see_work", takes.hah],
  ["tell_me_more", takes.uhm],
]);

export function createRalofVoice(
  context: AudioContext,
  output: AudioNode,
  onSpeak: () => void,
) {
  const clips = fetch(voiceUrl)
    .then((response) => {
      if (!response.ok) throw new Error(response.statusText);
      return response.arrayBuffer();
    })
    .then((data) => context.decodeAudioData(data))
    .catch((error) => {
      console.warn("Ralof voice unavailable", error);
      return null;
    });

  let active = false;
  let request = 0;
  let current: AudioBufferSourceNode | undefined;

  function stop() {
    request++;
    current?.stop();
    current = undefined;
  }

  const unsubscribe = ralofTalkTracker.subscribe(async ({ phase, nodeId }) => {
    stop();
    if (!active || phase !== "answering" || !nodeId) return;
    const id = request;
    const buffer = await clips;
    if (!buffer || id !== request) return;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.98 + Math.random() * 0.04;
    source.connect(output);
    onSpeak();
    source.start(context.currentTime, lines.get(nodeId) ?? takes.hmm, 0.96);
    current = source;
  });

  return {
    setActive(enabled: boolean) {
      active = enabled;
      if (!enabled) stop();
    },
    dispose() {
      unsubscribe();
      stop();
    },
  };
}
