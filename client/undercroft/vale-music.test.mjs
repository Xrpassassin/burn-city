// Dawnmere Vale music (vale-music.js): Derrik Hicks' "Whispers of the Wilderness" while exploring, crossfading to
// "Beneath the Hollow" in forest combat. Covers: what plays where (inn / indoors silent, battle only for forest fights,
// held through a fight that drifts out of the trees), crossfade timings, the graph routes through the game's music or
// master bus (so mute + volume sliders apply), the battle track is fetched lazily, the soundscape pad rests while a
// track plays, the files exist and are credited, the game wiring, and the ?valemusic=0 kill switch.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
globalThis.addEventListener ??= () => { }; globalThis.removeEventListener ??= () => { };
const VM = await import('./vale-music.js');
const { musicWant: want, fadeFor } = VM;

assert.equal(VM.VALEMUSIC, true);
assert.equal(want({ biome: 'meadow' }), 'explore'); assert.equal(want({ biome: 'forest' }), 'explore', 'quiet forest = exploring');
assert.equal(want({ biome: 'forest', combat: true }), 'battle'); assert.equal(want({ biome: 'grove', combat: true }), 'battle');
assert.equal(want({ biome: 'meadow', combat: true }), 'explore', 'open-field fights keep the exploring track');
assert.equal(want({ biome: 'meadow', combat: true, recentForest: true }), 'battle', 'a forest fight that spills out keeps its track');
assert.equal(want({ inn: true, biome: 'meadow' }), null); assert.equal(want({ indoors: true, combat: true, biome: 'forest' }), null); assert.equal(want({ inVale: false }), null);
assert.ok(fadeFor('explore', 'battle') < 2 && fadeFor('battle', 'explore') >= 3 && fadeFor('explore', null) > 1);

// ---------- graph against a fake Web Audio context
const ramps = [];
class Param { constructor(v) { this.value = v; } cancelScheduledValues() { } setValueAtTime(v) { this.value = v; } linearRampToValueAtTime(v, t) { ramps.push([this, v, t]); this.value = v; } }
class Node { constructor() { this.out = []; this.ins = new Set(); } connect(n) { this.out.push(n); n.ins.add(this); return n; } disconnect() { for (const n of this.out) n.ins.delete(this); this.out = []; } }
const AC = { currentTime: 0, state: 'running', createGain() { const g = new Node(); g.gain = new Param(1); return g; }, createMediaElementSource(el) { const n = new Node(); n.el = el; return n; }, resume: async () => { } };
const master = new Node(), musicBus = new Node(), els = [];
const makeAudio = () => { const el = { paused: true, currentTime: 0, src: '', setAttribute() { }, removeAttribute() { this.src = ''; }, load() { }, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } }; els.push(el); return el; };
for (const bus of [null, musicBus]) {
  els.length = 0;
  const M = VM.createValeMusic({ audio: () => ({ AC, master, music: bus || undefined }), makeAudio });
  let on = M.update({ dt: .1, biome: 'meadow' }); assert.equal(on, true);
  let s = M.state(); assert.equal(s.cur, 'explore'); assert.equal(s.explore.src, 'whispers-of-the-wilderness.mp3'); assert.equal(s.explore.paused, false); assert.equal(s.explore.g, VM.MUSIC_VOL.explore);
  assert.equal(els.length, 1, 'battle track not fetched yet');
  const target = bus || master; assert.equal(target.ins.size, 1, 'music routes through ' + (bus ? 'the music bus (volume slider)' : 'the master bus (mute)'));
  els[0].currentTime = 9; M.update({ dt: .1, biome: 'meadow' }); assert.equal(els.length, 2, 'prefetch after exploring settles'); assert.equal(M.state().battle.paused, true);
  M.update({ dt: .1, biome: 'forest', combat: true }); s = M.state(); assert.equal(s.cur, 'battle'); assert.equal(s.battle.src, 'beneath-the-hollow.mp3'); assert.equal(s.battle.g, VM.MUSIC_VOL.battle); assert.equal(s.explore.g, 0); assert.equal(s.explore.on, false);
  M.update({ dt: 1, biome: 'meadow', combat: true }); assert.equal(M.state().cur, 'battle', 'held at the forest edge');
  for (let i = 0; i < 13; i++) M.update({ dt: 1, biome: 'meadow', combat: true }); assert.equal(M.state().cur, 'explore', 'long after leaving the trees the field track returns');
  M.update({ dt: .1, biome: 'meadow', inn: true }); assert.equal(M.state().cur, null); assert.equal(M.update({ dt: .1, biome: 'meadow', inn: true }), false, 'soundscape pad comes back in the inn');
  M.stop(); M.dispose(); assert.equal(target.ins.size, 0, 'dispose disconnects'); assert.ok(els.every(e => e.paused && !e.src));
}
// no audio context yet (before the first tap): does nothing, never throws
assert.equal(VM.createValeMusic({ audio: () => null, makeAudio }).update({ dt: .1 }), false);

// ---------- files, credits, wiring
for (const k of ['explore', 'battle']) { const u = new URL(VM.MUSIC_SRC[k], import.meta.url); assert.ok(existsSync(u) && statSync(u).size > 1e6, VM.MUSIC_SRC[k]); }
assert.match(read('./assets/CREDITS.md'), /Music by Derrik Hicks/);
const game = read('./game.js');
assert.match(game, /import \{ createValeMusic \} from '\.\/vale-music\.js'/);
assert.match(game, /G\.music = createValeMusic\(\{ audio: SFX\.audio \}\)/);
assert.match(game, /if \(G\.scape\) G\.scape\.music = !tune;/, 'pad rests while a track plays');
assert.match(game, /G\.music\.stop\(\); G\.scape\.music = true;/, 'leaving the vale stops the tracks');
assert.match(game, /if \(G\.music\) G\.music\.dispose\(\)/);
assert.match(read('./soundscape.js'), /S\.music && !ctx\.muted/, 'soundscape honours S.music');

// ---------- kill switch
globalThis.location = { search: '?entry=vale&valemusic=0' };
const off = await import('./vale-music.js?killswitch');
assert.equal(off.VALEMUSIC, false); const M0 = off.createValeMusic({ audio: () => ({ AC, master }), makeAudio }); assert.equal(M0.update({ dt: .1, biome: 'forest', combat: true }), false); assert.equal(M0.state().cur, null);
console.log('vale-music ok: explore/battle crossfade, buses, lazy battle track, credits, kill switch');
