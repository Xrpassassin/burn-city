// Keep the captions in sync with the final recorded takes. Add a same-origin
// asset URL only after a take is licensed for commercial redistribution.
const CUES = {
  liftoff: { text: 'BURN Tower: Cleared for departure. The skyline gets better from up there.', ms: 5800, src: null, signal: [740, 880] },
  docked: { text: 'Burn Station: Docking clamps secure. If anything is still smoking, let the hangar crew know.', ms: 6800, src: null, signal: [530, 660] },
};

export function createFlightRadio({ caption, soundOn, readAudio = () => null, makeAudio = src => new Audio(src), cues = CUES }) {
  let timer, player, signal;
  // A brief original two-tone radio acknowledgement, not synthetic speech.
  // Use the already unlocked global audio mix, never start another context.
  function discardSignal() {
    if (!signal) return;
    const { source, gain } = signal;
    signal = null;
    source.onended = null;
    try { source.disconnect(); gain.disconnect(); } catch { /* optional audio */ }
    try { source.stop(); } catch { /* may already have ended */ }
  }
  function playSignal(notes) {
    const bus = readAudio();
    if (!bus?.on || !bus.master || bus.AC?.state !== 'running') return;
    const { AC, master } = bus;
    const source = AC.createOscillator(), gain = AC.createGain(), now = AC.currentTime;
    signal = { source, gain };
    source.type = 'sine';
    source.frequency.setValueAtTime(notes[0], now);
    source.frequency.setValueAtTime(notes[1], now + .14);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(.05, now + .018);
    gain.gain.linearRampToValueAtTime(0, now + .10);
    gain.gain.setValueAtTime(0, now + .14);
    gain.gain.linearRampToValueAtTime(.045, now + .158);
    gain.gain.linearRampToValueAtTime(0, now + .26);
    source.connect(gain);
    gain.connect(master);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (signal?.source === source) signal = null;
    };
    source.start(now);
    source.stop(now + .27);
  }
  function mute() {
    discardSignal();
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
    if (!soundOn()) return;
    if (cue.src) {
      try {
        player = makeAudio(cue.src);
        player.volume = .72;
        player.play().catch(() => {}); // blocked autoplay never hides the caption
      } catch { /* captions also cover unsupported playback */ }
    } else if (cue.signal) {
      try { playSignal(cue.signal); } catch { discardSignal(); /* captions are always available */ }
    }
  }
  return { speak, clear, mute };
}
