// The reaper (Hover Mage) is the base body everywhere, with no legacy parts mixing in (bc-v223, Derrik Nov 28, 2026:
// "make sure the basic character model players load in as is the reaper one"). Covers: default + migration of old
// saved choices, exactly one body under a walker (no primitive capsule rig, no Gas Mask Guy nodes), NFT looks for the
// 589 / fk / racc collections built on the mage, hide/show + model swaps while an NFT is worn, the missing-file
// fallback, first-person bodies, and the wiring in city / arena / Homefront / Blacktide.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(specifier, context, next) { if (specifier === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return next(specifier, context); } });
const here = p => new URL(p, import.meta.url);
const read = p => readFileSync(here(p), 'utf8');

// Minimal DOM for the canvas glows; the GLBs load from disk through a fetch shim (textures are skipped in node).
globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.self ??= globalThis;   // GLTFLoader (webp probe + blob URLs); textures then fail to decode and are skipped
globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.innerWidth = 1280; globalThis.devicePixelRatio = 2; globalThis.matchMedia = () => ({ matches: false });
let failGasMask = true;
globalThis.fetch = async input => {
  const url = typeof input === 'string' ? input : input.url;
  if (/gas-mask-guy/.test(url) && failGasMask) throw new Error('offline');          // the legacy model's files are missing
  if (!url.startsWith('file:')) throw new Error('no network in tests');
  try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); }
};
const _err = console.error, _warn = console.warn; console.error = console.warn = () => {};   // GLTFLoader: "Couldn't load texture" in node
const THREE = await import('three');
const { buildPlayerWalker, setWalkerModel, setWalkerBodyHidden } = await import('./walker.js');
const { getPlayerModel, savePlayerModel, DEFAULT_PLAYER_MODEL } = await import('./player-model-choice.mjs');
const { buildNftChar, disposeNftChar } = await import('./nftchar.js');
const { createFPBody } = await import('../arena/fpbody.js');
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setTimeout(r, 5)); };

// ---- 1) default and migration of old saved values
const mem = init => { const m = new Map(Object.entries(init || {})); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
assert.equal(DEFAULT_PLAYER_MODEL, 'hover-mage');
assert.equal(getPlayerModel('', mem()), 'hover-mage', 'unset players load in as the mage');
{ const s = mem({ bc_player_model: 'gas-mask-guy' });
  assert.equal(getPlayerModel('', s), 'hover-mage', 'a Gas Mask Guy value saved before bc-v223 (no explicit-choice marker) migrates to the mage');
  assert.equal(s.m.has('bc_player_model'), false, 'and the stale key is cleared'); }
{ const s = mem({ bc_player_model: 'hover-mage' }); assert.equal(getPlayerModel('', s), 'hover-mage', 'a saved mage is kept'); }
{ const s = mem({ bc_player_model: 'old-rig-v1' }); assert.equal(getPlayerModel('', s), 'hover-mage'); assert.equal(s.m.has('bc_player_model'), false, 'junk from old builds is cleared'); }
{ const s = mem(); savePlayerModel('gas-mask-guy', s);
  assert.equal(s.m.get('bc_player_model_v'), '2', 'Settings > Player writes the explicit-choice marker');
  assert.equal(getPlayerModel('', s), 'gas-mask-guy', 'an explicit Gas Mask Guy opt-in is kept'); }
assert.equal(getPlayerModel('?playermodel=gas-mask-guy', mem()), 'gas-mask-guy', '?playermodel= still overrides for one visit');

// helpers: what is actually drawn under a root
function drawn(root) {
  const out = []; root.updateMatrixWorld(true);
  root.traverse(o => { if (!(o.isMesh || o.isSprite)) return; let v = true; for (let p = o; p; p = p.parent) if (!p.visible) { v = false; break; } if (v) out.push(o); });
  return out;
}
const named = (root, name) => { let n = 0; root.traverse(o => { if (o.name === name) n++; }); return n; };
const hasSkinned = root => { let s = false; root.traverse(o => { if (o.isSkinnedMesh) s = true; }); return s; };
const primVisible = w => (w.userData.avatarBody || []).some(o => o.visible);

// ---- 2) a default walker = exactly one body: the mage, nothing of the old rigs
const w = buildPlayerWalker({ suit: 0x2c4468, accent: 0x7ee0ff, skin: 1 });
assert.equal(w.userData.avatarSkin.model, 'hover-mage');
assert.equal(primVisible(w), false, 'the primitive capsule/visor rig never shows while the mage loads');
await settle();
assert.equal(w.userData.defaultAvatar.ready, true, 'mage loaded');
assert.equal(named(w, 'hover-mage'), 1, 'one mage');
assert.equal(named(w, 'gas-mask-guy'), 0, 'no Gas Mask Guy under the mage');
assert.equal(hasSkinned(w), false, 'no skeleton/skinned mesh under the mage');
assert.equal(primVisible(w), false, 'primitive rig stays hidden under the mage');
const baseDraws = drawn(w).length;
assert.ok(baseDraws <= 3, `default player draws <= 3 (mage + glow + shadow), got ${baseDraws}`);

// ---- 3) NFT worn on top (city applyMine): hide the body, swap model while worn, unhide
setWalkerBodyHidden(w, true);
assert.equal(drawn(w).filter(o => o.renderOrder !== -1).length, 0, 'hidden body draws nothing but its drop shadow');
setWalkerModel(w, 'gas-mask-guy'); await settle();                 // Settings > Player while an NFT is worn; GMG files missing here
assert.equal(primVisible(w), false, 'model swap while hidden does not reveal the old primitive rig');
assert.equal(named(w, 'hover-mage'), 0, 'the old mage is gone after the swap');
setWalkerModel(w, 'hover-mage'); await settle();
assert.equal(named(w, 'hover-mage'), 1); assert.equal(drawn(w).some(o => o.parent?.parent?.parent?.name === 'hover-mage' || o.name === 'hover-mage-aura'), false, 'swapped-in mage stays hidden while the NFT look is worn');
setWalkerBodyHidden(w, false);
assert.equal(drawn(w).length, baseDraws, 'unhidden: back to exactly the mage');
assert.equal(primVisible(w), false);

// ---- 4) a missing model file still shows something (the primitive rig), but only then
{ const g = buildPlayerWalker({ model: 'gas-mask-guy' }); await settle();
  assert.equal(primVisible(g), true, 'missing model file -> primitive fallback body');
  setWalkerBodyHidden(g, true); assert.equal(primVisible(g), false, 'and it hides with the body');
  g.userData.defaultAvatar.dispose(); }

// ---- 5) NFT wearers (589, fk, racc): one clean mage body + art card, no Gas Mask Guy, no primitive rig
for (const key of ['589', 'fk', 'racc']) {
  const n = { key, id: 'qa-' + key, img: '/qa/' + key + '.webp' };
  const look = buildNftChar(n, { srv: 'https://invalid.example', card: true });
  await settle();
  assert.equal(look.userData.avatarSkin.model, 'hover-mage', key + ': NFT look built on the mage');
  assert.equal(named(look, 'hover-mage'), 1, key + ': exactly one mage');
  assert.equal(named(look, 'gas-mask-guy'), 0, key + ': no Gas Mask Guy');
  assert.equal(hasSkinned(look), false, key + ': no skinned legacy mesh');
  assert.equal(look.children[0].userData.avatarBody.some(o => o.visible), false, key + ': primitive rig hidden');
  assert.ok(look.userData.card && look.userData.frame, key + ': art card overhead');
  const d = drawn(look).length;
  assert.ok(d <= baseDraws + 2, `${key}: NFT look draws <= mage + card + frame, got ${d}`);
  // the city puts the look on the avatar and hides the avatar's own body: one body in total
  const av = buildPlayerWalker({}); await settle();
  look.rotation.y = Math.PI; av.add(look); setWalkerBodyHidden(av, true);
  assert.equal(named(av, 'hover-mage'), 2, key + ': avatar mage + look mage exist');
  const visibleMages = []; av.traverse(o => { if (o.name === 'hover-mage') { let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) visibleMages.push(o); } });
  assert.equal(visibleMages.length, 1, key + ': exactly one visible body while worn');
  disposeNftChar(look); setWalkerBodyHidden(av, false);
  assert.equal(drawn(av).length, baseDraws, key + ': NFT cleared -> the plain mage again');
}

// ---- 6) first-person: a mage player gets no first-person body (no Gas Mask Guy legs under the mage)
{ const scene = new THREE.Scene(), fp = createFPBody(scene, { model: 'hover-mage' });
  fp.update(.016, { x: 0, y: 0, z: 0, yaw: 0 });
  assert.equal(fp.group.visible, false, 'mage: no first-person legs');
  fp.dispose(); }

// ---- 7) wiring
{ const city = read('./city.js');
  assert.match(city, /buildNftChar\(n,\{[^}]*model:av\.userData\.avatarSkin\?\.model\}\)/, 'local NFT look uses my body');
  assert.match(city, /setWalkerBodyHidden\(av,true\)/, 'local body hidden under the NFT look (model + primitive rig)');
  assert.doesNotMatch(city, /defaultAvatar\?\.setVisible\(false\)/, 'no raw setVisible that revealed the old rig');
  assert.match(city, /!body\.includes\(k\)/, 'restoring after an NFT never re-shows the primitive rig');
  assert.match(city, /model:playerModelOr\(p\.pm\)\}\);p\.g\.add\(p\.nc\)/, 'remote NFT looks use their body choice');
  assert.match(city, /addEventListener\('bc-player-model',applyMine\)/); }
assert.match(read('./app.js'), /dispatchEvent\(new Event\('bc-player-model'\)\)/, 'Settings > Player rebuilds the NFT look');
assert.match(read('./app.js'), /hideFor!==m&&!avatar\.userData\.nftCharacter/, 'jetpack box stays hidden under an NFT look');
assert.match(read('../arena/fx.js'), /buildNftChar\(n, \{ srv, card: !low, model: pm \}\)/, 'Zombies NFT looks use their body');
assert.match(read('../arena/index.html'), /panel: false, model: 'gas-mask-guy' \}\)/, 'Tron seated riders keep Gas Mask Guy on purpose');
{ const hf = read('../arena/homefront-community-art.mjs');
  assert.match(hf, /model:walker\?\.userData\?\.avatarSkin\?\.model/, 'Homefront NFT look uses the walker body');
  assert.match(hf, /avatarSkin\.model!=='gas-mask-guy'\)return false;/, 'licensed survivor only replaces an explicit Gas Mask Guy'); }
assert.match(read('../arena/homefront.html'), /avatarSkin\?\.model==='hover-mage'\);/, 'Homefront refuge: no box backpack on the mage');
{ const bt = read('../blacktide/blacktide.js');
  assert.match(bt, /model: getPlayerModel\(\)/); assert.doesNotMatch(bt, /mountAvatar:mountDefaultPlayerAvatar/, 'Blacktide helm/shore/tavern use the player body'); }
assert.match(read('./tower-interior.js'), /getPlayerModel\(\) !== 'gas-mask-guy'/, 'tower interior: no Gas Mask Guy first-person body for mage players');

console.error = _err; console.warn = _warn;
console.log(`reaper base: default + migration, one body (${baseDraws} draws), hidden swaps, missing-file fallback, 589/fk/racc NFT looks, first person, wiring passed`);
process.exit(0);
