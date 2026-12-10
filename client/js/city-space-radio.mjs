// Keep the captions in sync with the final recorded takes. Add a same-origin
// asset URL only after a take is licensed for commercial redistribution.
const CUES = {
  liftoff: { text: 'BURN Tower: Cleared for departure. The skyline gets better from up there.', ms: 5800, src: null },
  docked: { text: 'Burn Station: Docking clamps secure. If anything is still smoking, let the hangar crew know.', ms: 6800, src: null },
};

export function createFlightRadio({ caption, soundOn, makeAudio = src => new Audio(src), cues = CUES }) {
  let timer, player;
  function mute() {
    if (!player) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
    player = null;
  }
  function clear() {
    clearTimeout(timer);
    mute();
    caption.hidden = true;
    caption.removeAttribute('data-cue');
    caption.textContent = '';
  }
  function speak(id) {
    if (!Object.hasOwn(cues, id)) return;
    const cue = cues[id];
    clear();
    caption.textContent = cue.text;
    caption.hidden = false;
    caption.dataset.cue = id;
    timer = setTimeout(clear, cue.ms);
    if (cue.src && soundOn()) {
      try {
        player = makeAudio(cue.src);
        player.volume = .72;
        player.play().catch(() => {}); // blocked autoplay never hides the caption
      } catch { /* captions also cover unsupported playback */ }
    }
  }
  return { speak, clear, mute };
}
