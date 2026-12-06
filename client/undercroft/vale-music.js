// Dawnmere Vale music: Derrik Hicks' Wilds tracks (he owns the rights; credited in assets/CREDITS.md + the standalone credits).
// "Whispers of the Wilderness" while exploring the vale, crossfading to "Beneath the Hollow" in forest combat.
// Plays through the RPG's own Web Audio graph (sfx.js audio()): music bus when the standalone has one (its Music slider),
// else the master bus, so the 🔊 mute and every volume setting apply. Media elements stream the mp3s (no 60 MB decode).
// The procedural soundscape keeps its wind / birds / water / rain; only its synth pad steps aside while a track plays.
// Kill switch: ?valemusic=0 (the procedural score only). Test hook: window.__valeMusic.state().
export const VALEMUSIC = !/[?&]valemusic=0(&|$)/.test((globalThis.location && globalThis.location.search) || '');
export const MUSIC_SRC = { explore: '../music/wilds/whispers-of-the-wilderness.mp3', battle: '../music/wilds/beneath-the-hollow.mp3' };
export const MUSIC_VOL = { explore: .42, battle: .5 };
export const FOREST_BIOMES = new Set(['forest', 'grove']);

// what should play right now: 'explore' | 'battle' | null (silence: indoors, in the inn, off the vale)
// combat = enemies engaged near the hero; biome = where the hero stands; recentForest keeps the battle track through a
// fight that drifts out of the trees (so it does not flip back and forth at the forest edge)
export function musicWant({ inVale = true, indoors = false, inn = false, combat = false, biome = '', recentForest = false } = {}) {
  if (!inVale || indoors || inn) return null;
  if (combat && (FOREST_BIOMES.has(biome) || recentForest)) return 'battle';
  return 'explore';
}
// seconds for a crossfade: into battle fast, back to exploring slow, fades to silence medium
export const fadeFor = (from, to) => to === 'battle' ? 1.4 : from === 'battle' ? 4 : to ? 3.5 : 2.5;

export function createValeMusic({ audio, makeAudio = () => new Audio() } = {}) {
  let A = null, bus = null, tracks = {}, want = null, cur = null, forestT = 0, cityWas = false, unlock = null;
  const M = { enabled: VALEMUSIC };
  function ensure() {
    if (bus) return true; A = audio && audio(); if (!A) return false;
    bus = A.AC.createGain(); bus.gain.value = 1; bus.connect(A.music || A.master);
    unlock = () => { if (A.AC.state === 'suspended') A.AC.resume().catch(() => { }); for (const k in tracks) if (tracks[k].on && tracks[k].el.paused) tracks[k].el.play().catch(() => { }); };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, unlock, true);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', vis);
    // the City's music player (same page only, e.g. a future embed) hands over to the vale and gets it back on leave
    const cm = globalThis.__cityMusic; cityWas = !!(cm && cm.playing && cm.playing()); if (cityWas && cm.fadeOut) cm.fadeOut(1800);
    return true;
  }
  // tab hidden / phone locked: pause the streams (sfx.js suspends the context); back: replay the tracks that were on
  // (an element once played inside a gesture may play again without one, so iOS resumes here or on the next touch)
  function vis() { if (document.hidden) { for (const k in tracks) if (!tracks[k].el.paused) tracks[k].el.pause(); } else if (unlock) unlock(); }
  function track(k) {
    if (tracks[k]) return tracks[k];
    const el = makeAudio(); el.preload = 'auto'; el.loop = true; el.crossOrigin = 'anonymous'; try { el.setAttribute('playsinline', ''); } catch (e) { } el.src = MUSIC_SRC[k];
    let node = null; try { node = A.AC.createMediaElementSource(el); } catch (e) { }
    const g = A.AC.createGain(); g.gain.value = 0; if (node) node.connect(g); g.connect(bus);
    return (tracks[k] = { el, g, node, on: false });
  }
  function ramp(p, v, sec) { const t = A.AC.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + sec); }
  function go(k) {
    const sec = fadeFor(cur, k); cur = k;
    if (k) track(k);
    for (const n in tracks) { const tr = tracks[n];
      if (n === k) { tr.on = true; if (tr.el.paused) tr.el.play().catch(() => { }); ramp(tr.g.gain, MUSIC_VOL[n], sec); }
      else if (tr.on) { tr.on = false; ramp(tr.g.gain, 0, sec); const el = tr.el; setTimeout(() => { if (!tracks[n] || !tracks[n].on) el.pause(); }, sec * 1000 + 150); }
    }
  }
  // ctx: { dt, inVale, indoors, inn, combat, biome, muted }; returns true while a track is (or is fading) in, so the
  // soundscape can rest its synth pad
  M.update = ctx => {
    if (!M.enabled) return false;
    if (!ensure()) return false;
    forestT = FOREST_BIOMES.has(ctx.biome) ? 12 : Math.max(0, forestT - (ctx.dt || 0));
    want = musicWant({ ...ctx, recentForest: forestT > 0 && cur === 'battle' });
    if (want !== cur) go(want);
    if (!tracks.battle && cur === 'explore' && tracks.explore && tracks.explore.el.currentTime > 8) track('battle');   // prefetch once exploring has settled
    return !!cur;
  };
  M.stop = () => { if (bus) go(null); };
  M.dispose = () => {
    for (const k in tracks) { const tr = tracks[k]; try { tr.el.pause(); tr.el.removeAttribute('src'); tr.el.load(); } catch (e) { } try { tr.node && tr.node.disconnect(); tr.g.disconnect(); } catch (e) { } }
    tracks = {}; cur = want = null; if (bus) { try { bus.disconnect(); } catch (e) { } } bus = null;
    if (unlock) { for (const ev of ['pointerdown', 'touchend', 'keydown']) removeEventListener(ev, unlock, true); unlock = null; }
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', vis);
    const cm = globalThis.__cityMusic; if (cityWas && cm && cm.fadeIn) cm.fadeIn(2000); cityWas = false;
  };
  M.state = () => ({ enabled: M.enabled, cur, want, ...Object.fromEntries(Object.entries(tracks).map(([k, t]) => [k, { on: t.on, paused: t.el.paused, src: String(t.el.src).split('/').pop(), g: +t.g.gain.value.toFixed(2), time: +(t.el.currentTime || 0).toFixed(1) }])) });
  return M;
}
