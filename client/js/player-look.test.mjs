// Other players' looks over presence (client/js/player-look.mjs + server/player-look.js): allow-list, NFT art
// cache, Estates / Homefront Graveyard wiring, peers built on their chosen body with exactly one body under an NFT
// look, a live body switch with no duplicate, and a downed NFT wearer settling (the mage 'Sit' state, no hover).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(specifier, context, next) { if (specifier === 'three') return { url: new URL('../vendor/three/build/three.module.min.js', import.meta.url).href, shortCircuit: true }; return next(specifier, context); } });
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
globalThis.Image ??= class Image { set src(v) { this.height = 1; setTimeout(() => this.onload?.()); } addEventListener(t, f) { if (t === 'error') this.onerror = f; } removeEventListener() {} };
globalThis.self ??= globalThis;
globalThis.ProgressEvent ??= class ProgressEvent extends Event { constructor(t, o = {}) { super(t); Object.assign(this, o); } };
globalThis.innerWidth = 1280; globalThis.devicePixelRatio = 2; globalThis.matchMedia = () => ({ matches: false });
globalThis.fetch = async input => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('file:')) throw new Error('no network in tests');
  try { return new Response(readFileSync(fileURLToPath(url.split('?')[0]))); } catch { return new Response('', { status: 404 }); }
};
const _err = console.error, _warn = console.warn; console.error = console.warn = () => {};
const { lookModel, lookNftRef, nftLookFor, nftLookReady, clearNftLookCache, myPmWire, WIRE_MODELS } = await import('./player-look.mjs');
const { buildPlayerWalker, setWalkerModel } = await import('./walker.js');
const { buildNftChar, disposeNftChar } = await import('./nftchar.js');
const { playerLookPm, fetchHomefront } = await import('../arena/homefront-guest.mjs');
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setTimeout(r, 5)); };
const ID = 'C'.repeat(60) + '0589';

// ---- 1) wire allow-list: missing / junk = the reaper base
assert.equal(lookModel(undefined), 'human');
assert.equal(lookModel(null), 'human');
assert.equal(lookModel({}), 'human');
assert.equal(lookModel({ pm: 'g' }), 'human');
assert.equal(lookModel({ pm: 'm' }), 'hover-mage');
for (const junk of ['zz', 'gas-mask-guy', '__proto__', 'constructor', 7, { x: 1 }]) assert.equal(lookModel({ pm: junk }), 'human');
const { WARDROBE, FREE_HUMAN_LOOKS } = await import('./wardrobe-catalog.mjs');
assert.deepEqual(Object.keys(WIRE_MODELS), ['m', ...WARDROBE.map(look => look.wire)]);
assert.equal(lookModel({ pm: 'ash' }), 'ashenborn');
assert.deepEqual(lookNftRef({ nft: { c: '589', i: ID.toLowerCase() } }), { c: '589', i: ID });
assert.equal(lookNftRef({ nft: { c: 'evil', i: ID } }), null, 'unknown collection');
assert.equal(lookNftRef({ nft: { c: 'fk', i: 'nope' } }), null, 'bad token id');
assert.equal(myPmWire('', { getItem: () => null, setItem() {}, removeItem() {} }), 'h', 'the local default sends the basic human');
assert.equal(myPmWire('?playermodel=gas-mask-guy', null), 'h');
{
  const entries = new Map(), storage = { getItem: key => entries.get(key) };
  for (const { id, wire } of FREE_HUMAN_LOOKS) {
    entries.set('bc-guest-human-look', id);
    assert.equal(myPmWire('', storage), wire);
    assert.equal(lookModel({ pm: wire }), id);
  }
  entries.set('bcToken', 'wallet-token');
  entries.set('bcAcct', 'wallet-account');
  assert.equal(myPmWire('', storage), 'h', 'guest look does not overwrite wallet look');
  entries.clear();
  entries.set('bc-guest-human-look', 'ashenborn');
  assert.equal(myPmWire('', storage), 'h', 'guest storage accepts only free humans');
}


// ---- 2) NFT art: one fetch per token, shared by every peer wearing it; misses retry later
{ clearNftLookCache(); let calls = 0;
  const fake = async url => { calls++; assert(url.endsWith('/api/nft/look/' + ID), url); return { ok: true, json: async () => ({ nft: { id: ID, key: '589', name: '589 #1', pal: {}, metaVersion: 2 } }) }; };
  const look = { pm: 'g', nft: { c: '589', i: ID } };
  assert.equal(nftLookFor(look, 'https://srv', fake), null, 'first sight: art not here yet');
  assert.equal(nftLookFor(look, 'https://srv', fake), null, 'in flight: no second request');
  const n = await nftLookReady(look, 'https://srv', fake);
  assert.equal(n.id, ID); assert.equal(nftLookFor(look, 'https://srv', fake).id, ID, 'cached');
  assert.equal(calls, 1, 'one fetch per token');
  clearNftLookCache(); let miss = 0; const none = async () => { miss++; return { ok: false, json: async () => ({}) }; };
  await nftLookReady(look, '', none); nftLookFor(look, '', none); nftLookFor(look, '', none);
  assert.equal(miss, 1, 'a 404 (not worn any more) is not hammered'); clearNftLookCache(); }

// ---- 3) Homefront world requests carry an x-bc-pm header (URLs unchanged); the 6/s steering streams do not
assert.equal(playerLookPm('/api/homefront/world'), 'h');
assert.equal(playerLookPm('/api/homefront/world/enter'), 'h');
assert.equal(playerLookPm('/api/homefront/world/exploration?x=1'), 'h');
assert.equal(playerLookPm('/api/homefront/world/move-input'), null);
assert.equal(playerLookPm('/api/homefront/world/vehicle/drive'), null);
assert.equal(playerLookPm('/api/homefront/action'), null, 'refuge (single-player) requests unchanged');
assert.equal(playerLookPm('/api/jetpack'), null);
{ const seen = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => { seen.push([u, new Headers(o.headers || {}).get('x-bc-pm'), new Headers(o.headers || {}).get('authorization')]); return { ok: true, status: 200 }; };
  try {
    await fetchHomefront('https://srv', '/api/homefront/world', { headers: { authorization: 'Bearer t' } });
    await fetchHomefront('https://srv', '/api/homefront/world/move-input', { method: 'POST' });
    await fetchHomefront('https://srv', '/api/homefront/action', { method: 'POST' });
  } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(seen[0], ['https://srv/api/homefront/world', 'h', 'Bearer t'], 'URL byte-identical, header added, auth kept');
  assert.deepEqual(seen[1], ['https://srv/api/homefront/world/move-input', null, null], 'steering stream untouched');
  assert.deepEqual(seen[2], ['https://srv/api/homefront/action', null, null], 'refuge untouched'); }

// ---- 4) a peer built from its look, a live switch, an NFT worn over it: exactly one body each time
const drawn = root => { const out = []; root.updateMatrixWorld(true); root.traverse(o => { if (!(o.isMesh || o.isSprite)) return; for (let p = o; p; p = p.parent) if (!p.visible) return; out.push(o); }); return out; };
const named = (root, name) => { let n = 0; root.traverse(o => { if (o.name === name) n++; }); return n; };
{ const peer = buildPlayerWalker({ lite: true, model: lookModel({ pm: 'm' }) }); await settle();
  assert.equal(peer.userData.avatarSkin.model, 'hover-mage');
  assert.equal(named(peer, 'hover-mage'), 1, 'peer = one reaper body');
  setWalkerModel(peer, 'gas-mask-guy'); await settle();
  assert.equal(peer.userData.avatarSkin.model, 'gas-mask-guy', 'live switch to Gas Mask Guy');
  assert.equal(named(peer, 'hover-mage'), 0, 'the old body is gone (no duplicate)');
  setWalkerModel(peer, lookModel({ pm: 'm' })); await settle();
  assert.equal(named(peer, 'hover-mage'), 1, 'and back to the reaper: still one body');
  assert.equal(named(peer, 'gas-mask-guy'), 0);
  assert.equal((peer.userData.avatarBody || []).some(o => o.visible), false, 'no primitive rig'); }

// ---- 5) a downed NFT wearer (Zombies): the mage settles ('Sit': no hover, no bob) instead of floating flat
{ const nc = buildNftChar({ id: ID, key: '589', name: '589 #1', pal: {}, metaVersion: 2 }, { card: true, model: 'hover-mage' }); await settle();
  let w = null; nc.traverse(o => { if (!w && o.userData?.avatarSkin) w = o; });
  const av = w.userData.defaultAvatar; assert.equal(av.model, 'hover-mage');
  for (let i = 0; i < 60; i++) nc.userData.anim(i * .05, false, true);
  const standing = av.motion.hover;
  for (let i = 0; i < 90; i++) nc.userData.anim(3 + i * .05, false, false, false, undefined, false, true);
  assert(av.motion.hover < 0 && av.motion.hover < standing - .2, 'downed: hover drops to the seated value (' + av.motion.hover.toFixed(3) + ' vs ' + standing.toFixed(3) + ')');
  assert(av.motion.bobAmp < .01, 'downed: no bob');
  for (let i = 0; i < 90; i++) nc.userData.anim(8 + i * .05, false, true);
  assert(av.motion.hover > .1, 'revived: hovers again');
  assert.equal(named(nc, 'hover-mage'), 1, 'the NFT look is one reaper body + the art card');
  disposeNftChar(nc); }

// ---- 6) wiring
{ const fx = read('../arena/fx.js');
  assert(/q\.nc\.userData\.anim\(t \+ p\.id, q\.spd > 0\.5 && !p\.down, !p\.down, false, undefined, false, !!p\.down\)/.test(fx), 'Zombies passes the downed state to NFT looks');
  const est = read('./estates-island-live.mjs');
  assert(est.includes("url.searchParams.set('pm',myPmWire())"), 'Estates presence joins with the body choice');
  assert(/msg\.t==='k'\)setPeerLook/.test(est), 'Estates applies live look switches');
  assert(/addEventListener\('bc-player-model',sendLook\)/.test(est) && /addEventListener\('bc-nft',sendLook\)/.test(est), 'Estates re-sends the look on a Settings > Player / NFT switch');
  assert(/buildWalker\(\{lite:!!window\.__city\?\.MOBILE,model:lookModel\(p\.lk\)\}\)/.test(est), 'Estates peers are built on their chosen body');
  assert(/peer\.mesh\.visible=!peer\.nc/.test(est), 'Estates: NFT look replaces the walker (one body)');
  const app = read('./app.js');
  assert(/installEstatesIslandLive\(\{[^}]*setWalkerModel,buildNftLook:NFT_PLAYER_AVATARS_ENABLED\?buildNftChar:null,disposeNftLook:disposeNftChar/.test(app), 'app.js hands Estates the look hooks');
  const gy = read('../arena/homefront-graveyard-3d.js');
  assert(gy.includes('model: isLocalPlayer ? getPlayerModel() : lookModel(p.look)'), 'Graveyard peers use their presence body');
  assert(gy.includes('nft:isLocalPlayer?NftPick.current():nftLookFor(p.look,API)'), 'Graveyard peers wear their NFT look');
  const sw = read('../sw.js'); assert(sw.includes("'js/player-look.mjs'"), 'precached');
  for (const f of ['./player-look.mjs', './estates-island-live.mjs', './app.js', './walker.js', './nft-avatar-placeholder.js', '../arena/fx.js', '../arena/homefront-graveyard-3d.js', '../arena/homefront-guest.mjs']) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: read(f) });
  } }
console.error = _err; console.warn = _warn;
console.log('player-look: peers show their chosen body + NFT look; live switches keep one body; downed NFT wearers settle');
