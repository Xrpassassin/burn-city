// Wallet sessions + cloud progress (hark/progress-sync): server rules in-process + two simulated browsers running the real
// client module (client/js/progress-sync.mjs) against the real route handler. No network, no Xaman (sdk mocked).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcsync-'));
Object.assign(process.env, { DATA_DIR: DIR, TOKEN_SECRET: 'sync-test-secret', SESSIONS_STRICT: '1', DRY_RUN: 'true', XRPL_WSS: 'ws://127.0.0.1:1',
  XAMAN_API_KEY: '', XAMAN_API_SECRET: '', XUMM_API_KEY: '', XUMM_API_SECRET: '' });
delete process.env.PROGRESS_SYNC;
{ const f = require.resolve('../server/estate-access.js'); require.cache[f] = { id: f, filename: f, loaded: true, exports: { markRegistered: () => true } }; }   // wallet registry needs the Estates tables; not under test here
const Pay = require('../server/payments.js'), Sessions = require('../server/auth-sessions.js'), PS = require('../server/progress-sync.js');
const Sync = await import('../client/js/progress-sync.mjs');
const BCS = require('../client/js/bc-session.js');
const A = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', B = 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH';
let T0 = Date.now(), clockOff = 0; Sessions._clock.now = () => Date.now() + clockOff;
const advance = ms => { clockOff += ms; };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- fake HTTP against the real handler
async function call(method, url, { token, body } = {}) {
  const u = new URL(url, 'http://x'), text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = { method, url: u.pathname + u.search, headers: token ? { authorization: 'Bearer ' + token } : {}, async *[Symbol.asyncIterator]() { if (text) yield text; } };
  let out = null; const json = (_res, status, d) => { out = { status, d }; };
  const handled = await PS.handle(req, {}, u, { json, checkToken: Pay.checkToken, sign: Pay.sign });
  return handled ? out : { status: 404, d: {} };
}
// ---- a sign-in through the real finishSignIn (Xaman payload mocked)
Pay._sdk = () => ({ payload: { get: async uuid => ({ meta: { signed: true }, response: { account: uuid.split('|')[1] } }) } });
async function signIn(acct, ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1') {
  const sid = 'SI' + Math.random().toString(16).slice(2); Pay.sessions.set(sid, { created: Date.now(), kind: 'signin', uuid: 'u|' + acct });
  const r = await Pay.finishSignIn(sid, { session: true, ua }); assert.ok(r.ok && r.token, 'sign-in ok'); return r.token;
}

// 1. tokens: legacy rejected (strict), session tokens carry sid + untrusted 12 h, estate-wallet path mints nothing
const legacy = Pay.sign({ acct: A, exp: Date.now() + 86400e3 });
ok(Pay.checkToken(legacy) === null, 'legacy token (no session) rejected in strict mode');
process.env.SESSIONS_STRICT = '0'; ok(Pay.checkToken(legacy)?.acct === A, 'legacy accepted only with SESSIONS_STRICT=0 (dev/CI suites)'); process.env.SESSIONS_STRICT = '1';
const tA = await signIn(A), oA = BCS.decode(tA);
ok(oA.sid && oA.tr === 0 && Math.abs(oA.exp - Date.now() - 12 * 3600e3) < 5000, 'fresh sign-in: untrusted, 12 h');
ok(Pay.checkToken(tA)?.acct === A, 'session token accepted');
{ const sid = 'SIx'; Pay.sessions.set(sid, { created: Date.now(), kind: 'signin', uuid: 'u|' + A }); const r = await Pay.finishSignIn(sid); ok(r.ok && !r.token, 'estate-wallet owner check: no session, no token'); }
ok(Pay.checkToken(tA.slice(0, -2) + 'xx') === null, 'tampered token rejected');
ok(BCS.classify(legacy, { seen: '', cookie: '', now: Date.now() }) === 'legacy', 'client: legacy token → one-time sign-out');
ok(BCS.classify('NOT_A_TOKEN', { seen: '', cookie: '', now: Date.now() }) === 'foreign', 'client: a non-token value is left alone');

// 2. "Trust this browser?" → trusted long session; too late to trust → refused
const tr = await call('POST', '/api/sessions/trust', { token: tA, body: { trusted: true } });
ok(tr.status === 200 && BCS.decode(tr.d.token).tr === 1 && Math.abs(tr.d.exp - Date.now() - 90 * 86400e3) < 5000, 'trusted: 90-day max token');
const tA2 = tr.d.token;
const tB = await signIn(A, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36');
advance(16 * 60e3);
ok((await call('POST', '/api/sessions/trust', { token: tB, body: { trusted: true } })).d.error === 'sign_in_again_to_trust', 'a stolen untrusted token cannot upgrade itself later');
clockOff = 0;

// 3. devices list
const ls = await call('GET', '/api/sessions', { token: tA2 });
ok(ls.status === 200 && ls.d.sessions.length === 2, 'two devices listed');
ok(ls.d.sessions.some(s => s.current && s.trusted && s.label === 'iPhone · Safari') && ls.d.sessions.some(s => !s.current && !s.trusted && s.label === 'Windows · Chrome'), 'labels + trusted flags + current');

// 4. two simulated browsers, same wallet, real client module
function browser(token) {
  const m = new Map(); const ls = { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  ls.setItem('bcToken', token);
  const listeners = {};
  return { m, localStorage: ls, location: { search: '', origin: 'http://x', hostname: 'x' }, BCSession: BCS, navigator: {}, document: null,
    setInterval: () => 0, clearInterval() {}, addEventListener: (k, f) => (listeners[k] ||= []).push(f), removeEventListener() {}, fire: k => (listeners[k] || []).forEach(f => f()),
    fetch: async (url, o = {}) => { const r = await call(o.method || 'GET', url.replace('http://x', ''), { token: (o.headers?.authorization || '').replace('Bearer ', ''), body: o.body ? JSON.parse(o.body) : undefined }); return { status: r.status, json: async () => r.d }; } };
}
const rpgSave = (lvl, gold) => JSON.stringify({ v: 3, hero: { name: 'Ash', lvl, xp: lvl * 100, gold, inv: [] }, quests: {}, world: { x: 1, z: 2 } });
const d1 = browser(tA2), d2 = browser(tB);
d1.localStorage.setItem('bcUndercroftRPG', rpgSave(4, 120));
d1.localStorage.setItem('burn-city.space-war.v1', JSON.stringify({ v: 1, xp: 900, troops: [] }));
d1.localStorage.setItem('bc.roost.preview.training.1', JSON.stringify({ speed: 5, flying: 2 }));
d1.localStorage.setItem('bc.space.controls.v1', '{"x":1}');   // per-device settings: never synced
await Sync.pullAll(['rpg', 'space', 'roost'], { win: d1, quiet: true });
ok(PS.read(A, 'rpg').v === 1 && PS.read(A, 'space').v === 1 && PS.read(A, 'roost').v === 1, 'device 1 first sign-in pushes its progress');
ok(!('bc.space.controls.v1' in PS.read(A, 'space').data), 'device-only settings are not synced');
const applied = await Sync.pullAll(['rpg', 'space', 'roost'], { win: d2, quiet: true });
ok(applied.length === 3 && JSON.parse(d2.localStorage.getItem('bcUndercroftRPG')).hero.lvl === 4, 'device 2 receives all three games');
// device 2 plays on; its watcher pushes; device 1 reloads and gets it
d2.localStorage.setItem('bcUndercroftRPG', rpgSave(5, 300));
const w2 = Sync.attach(['rpg'], { win: d2, debounce: 0, every: 1 }); w2.scan(); await new Promise(r => setTimeout(r, 20)); w2.scan(); await new Promise(r => setTimeout(r, 50));
ok(PS.read(A, 'rpg').v === 2, 'device 2 change pushed (debounced watcher)');
ok((await Sync.pullAll(['rpg'], { win: d1, quiet: true }))[0] === 'rpg' && JSON.parse(d1.localStorage.getItem('bcUndercroftRPG')).hero.lvl === 5, 'device 1 pulls the newer save');
ok(JSON.parse(d1.localStorage.getItem('bcSyncBackup.rpg')).data.bcUndercroftRPG.includes('"lvl":4'), 'replaced local copy kept as a one-level backup');
// stale write is refused with the current copy (version guard)
const stale = await call('POST', '/api/progress', { token: tA2, body: { game: 'rpg', baseV: 1, data: { bcUndercroftRPG: rpgSave(9, 1) } } });
ok(stale.status === 409 && stale.d.v === 2 && stale.d.data.bcUndercroftRPG.includes('"lvl":5'), 'stale write → 409 + current copy');
// both changed offline: the newer change wins
d1.localStorage.setItem('bcUndercroftRPG', rpgSave(6, 300)); { const w1 = Sync.attach(['rpg'], { win: d1, debounce: 1e9, every: 1 }); w1.scan(); }   // seen, not pushed yet
await new Promise(r => setTimeout(r, 5));
d2.localStorage.setItem('bcUndercroftRPG', rpgSave(7, 300)); await call('POST', '/api/progress', { token: tB, body: { game: 'rpg', baseV: 2, data: { bcUndercroftRPG: rpgSave(7, 300) } } });
await Sync.pullAll(['rpg'], { win: d1, quiet: true });
ok(JSON.parse(d1.localStorage.getItem('bcUndercroftRPG')).hero.lvl === 7, 'both changed: newer (cloud) wins');
// pagehide beacon path (token in body)
d1.localStorage.setItem('bcUndercroftRPG', rpgSave(8, 300));
let beacon = null; d1.navigator.sendBeacon = (u, blob) => { beacon = blob; return true; };
const w1b = Sync.attach(['rpg'], { win: d1 }); w1b.hide();
const bt = JSON.parse(await beacon.text()); ok(bt.token === tA2 && bt.game === 'rpg' && bt.baseV === 3, 'pagehide beacon carries token + base version');
ok((await call('POST', '/api/progress', { body: bt })).status === 200 && PS.read(A, 'rpg').v === 4, 'beacon write accepted');

// 5. revoked session rejected; sign out all other devices
const idB = ls.d.sessions.find(s => !s.current).id;
ok((await call('POST', '/api/sessions/revoke', { token: tA2, body: { id: idB } })).status === 200, 'revoke device 2 from device 1');
ok((await call('GET', '/api/progress?games=rpg', { token: tB })).status === 401 && Pay.checkToken(tB) === null, 'revoked session: token rejected everywhere');
const tC = await signIn(A), tD = await signIn(A);
const ro = await call('POST', '/api/sessions/revoke', { token: tA2, body: { others: true } });
ok(ro.d.revoked === 2 && !Pay.checkToken(tC) && !Pay.checkToken(tD) && Pay.checkToken(tA2), 'sign out all other devices');
const tE = await signIn(A); ok((await call('POST', '/api/sessions/revoke', { token: tE, body: { id: 'this' } })).d.current === true && !Pay.checkToken(tE), 'sign out this device');

// 6. idle / max lifetime
const tF = await signIn(B); advance(12 * 3600e3 + 60e3); ok(Pay.checkToken(tF) === null, 'untrusted: rejected after 12 h'); clockOff = 0;
const tG = (await call('POST', '/api/sessions/trust', { token: await signIn(B), body: { trusted: true } })).d.token;
advance(29 * 86400e3); ok(Pay.checkToken(tG), 'trusted: alive after 29 idle days'); advance(29 * 86400e3); ok(Pay.checkToken(tG), 'activity resets idle');
advance(31 * 86400e3); ok(Pay.checkToken(tG) === null, 'trusted: idle-expired after 30 days without use'); clockOff = 0;
{ const s = Sessions.create(B, { trusted: true }), tok = Pay.sign({ acct: B, exp: Date.now() + 365 * 86400e3, sid: s.sid, tr: 1 });
  for (let d = 0; d < 88; d += 20) { clockOff = d * 86400e3; ok(Pay.checkToken(tok), 'used every 20 days: day ' + d); }
  clockOff = 91 * 86400e3; ok(Pay.checkToken(tok) === null, 'trusted: absolute 90-day max even when active'); clockOff = 0; }
// cap: ≤ 5 live sessions per wallet, least recently used evicted
const C6 = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', toks = [];
for (let i = 0; i < 6; i++) { toks.push(await signIn(C6)); advance(1000); }
clockOff = 0; ok(Pay.checkToken(toks[0]) === null && toks.slice(1).every(t => Pay.checkToken(t)), '6th sign-in evicts the oldest (cap 5)');

// 7. size caps, whitelist, currency clamps
const big = 'x'.repeat(100 * 1024);
ok((await call('POST', '/api/progress', { token: tA2, body: { game: 'rpg', baseV: 4, data: { bcUndercroftRPG: big } } })).status === 413, 'oversize blob rejected');
ok((await call('POST', '/api/progress', { token: tA2, body: { game: 'space', baseV: 1, data: { 'burn-city.space-war.v1': 'y'.repeat(150 * 1024) } } })).status === 413, 'oversize request rejected');
const junk = await call('POST', '/api/progress', { token: tA2, body: { game: 'space', baseV: 1, data: { bcToken: 'steal', bcUndercroftRPG: rpgSave(99, 1), 'burn-city.space-war.v1': '{"v":1,"xp":5}' } } });
ok(junk.status === 200 && Object.keys(PS.read(A, 'space').data).join() === 'burn-city.space-war.v1', 'keys outside the game whitelist are dropped');
const G = 'rDsbeomae4FXwgQTJp9Rs64Qg9vDiTCdBv', tg = await signIn(G);
const first = await call('POST', '/api/progress', { token: tg, body: { game: 'rpg', baseV: 0, data: { bcUndercroftRPG: rpgSave(3, 1e12) } } });
ok(first.d.clamped && JSON.parse(PS.read(G, 'rpg').data.bcUndercroftRPG).hero.gold === 5e6, 'first write: gold clamped to the absolute cap');
await call('POST', '/api/progress', { token: tg, body: { game: 'rpg', baseV: 1, data: { bcUndercroftRPG: rpgSave(3, 1000) } } });
const jump = await call('POST', '/api/progress', { token: tg, body: { game: 'rpg', baseV: 2, data: { bcUndercroftRPG: rpgSave(3, 4e6) } } });
const g3 = JSON.parse(PS.read(G, 'rpg').data.bcUndercroftRPG).hero.gold;
ok(jump.d.clamped && g3 <= 1000 + 40000 / 60 + 1, 'gold can only grow at the per-hour allowance (' + g3 + ')');
await call('POST', '/api/progress', { token: tg, body: { game: 'space', baseV: 0, data: { 'burn-city.orbital-frontier.v1': JSON.stringify({ market: { credits: 500 }, wing: [] }) } } });
await call('POST', '/api/progress', { token: tg, body: { game: 'space', baseV: 1, data: { 'burn-city.orbital-frontier.v1': JSON.stringify({ market: { credits: 9e9 }, wing: [] }) } } });
ok(JSON.parse(PS.read(G, 'space').data['burn-city.orbital-frontier.v1']).market.credits <= 500 + 1001, 'space credits growth clamped');
await call('POST', '/api/progress', { token: tg, body: { game: 'roost', baseV: 0, data: { 'bc.roost.preview.training.1': '{"speed":999,"flying":-4,"x":7}', 'bc.roost.preview.name': '<b>Cluck</b>' } } });
{ const r = PS.read(G, 'roost').data; ok(JSON.parse(r['bc.roost.preview.training.1']).speed === 24 && JSON.parse(r['bc.roost.preview.training.1']).flying === 0 && !r['bc.roost.preview.name'].includes('<'), 'roost training clamped 0..24, name cleaned'); }
// spending is always allowed
await call('POST', '/api/progress', { token: tg, body: { game: 'rpg', baseV: 3, data: { bcUndercroftRPG: rpgSave(3, 10) } } });
ok(JSON.parse(PS.read(G, 'rpg').data.bcUndercroftRPG).hero.gold === 10, 'spending gold syncs unchanged');

// 8. guests unaffected + kill switch + nothing with money value reads the blobs
ok((await call('GET', '/api/progress?games=rpg')).status === 401 && (await call('POST', '/api/progress', { body: { game: 'rpg', baseV: 0, data: { bcUndercroftRPG: '{}' } } })).status === 401, 'no token: 401, nothing stored');
{ const g = browser(''); g.localStorage.removeItem('bcToken'); g.localStorage.setItem('bcUndercroftRPG', rpgSave(2, 5)); ok((await Sync.pullAll(['rpg'], { win: g })).length === 0 && g.localStorage.getItem('bcUndercroftRPG') === rpgSave(2, 5), 'guest: no network, local save untouched'); }
{ const g = browser(tA2); g.location.search = '?sync=0'; ok((await Sync.pullAll(['rpg'], { win: g })).length === 0, '?sync=0 client kill switch'); }
process.env.PROGRESS_SYNC = '0'; ok((await call('GET', '/api/progress?games=rpg', { token: tA2 })).status === 503, 'PROGRESS_SYNC=0 server kill switch'); delete process.env.PROGRESS_SYNC;
for (const f of fs.readdirSync(path.join(ROOT, 'server'))) {
  if (!/\.(m?js|cjs)$/.test(f) || /\.test\./.test(f) || ['progress-sync.js', 'server.js', 'auth-sessions.js'].includes(f)) continue;
  ok(!/require\(['"]\.\/progress-sync|FROM saves\b|account-sync\.db/.test(fs.readFileSync(path.join(ROOT, 'server', f), 'utf8')), `${f} never reads the synced saves`);
}
// mass sign-out never touches progress / purchases / Estates: the client removes ONLY bcToken + bcAcct
{ const src = fs.readFileSync(path.join(ROOT, 'client/js/bc-session.js'), 'utf8'); const rm = [...src.matchAll(/removeItem\('([^']+)'\)/g)].map(m => m[1]);
  ok(rm.length && rm.every(k => k === 'bcToken' || k === 'bcAcct'), 'bc-session only removes bcToken/bcAcct: ' + rm.join(',')); ok(!/localStorage\.clear|\.clear\(\)/.test(src), 'no storage clear'); }
ok(BCS.classify(tA2, { seen: BCS.tag(oA.sid), cookie: '', now: Date.now() }) === 'ok', 'trusted token survives a browser restart (no cookie needed)');
ok(BCS.classify(tB, { seen: BCS.tag(BCS.decode(tB).sid), cookie: '', now: Date.now() }) === 'closed', 'untrusted token + no session cookie (browser was closed) → signed out');
ok(BCS.classify(tB, { seen: 'other', cookie: '', now: Date.now() }) === 'new', 'new sign-in → ask "Trust this browser?"');
// decide() matrix
const L = { k: '1' }, Cd = { k: '2' };
ok(Sync.decide({ local: null, cloud: { v: 0 } }) === 'none' && Sync.decide({ local: L, cloud: { v: 0 } }) === 'push' && Sync.decide({ local: null, cloud: { v: 2, data: Cd } }) === 'apply', 'decide: empty cases');
ok(Sync.decide({ local: L, meta: { v: 1, h: Sync.hashData(L) }, cloud: { v: 2, data: Cd } }) === 'apply' && Sync.decide({ local: L, meta: { v: 2, h: 'x' }, cloud: { v: 2, data: Cd } }) === 'push', 'decide: one side changed');

Sessions.close();
fs.rmSync(DIR, { recursive: true, force: true });
console.log(`progress-sync: ${n} checks passed`);
process.exit(0);
