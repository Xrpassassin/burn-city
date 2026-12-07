// node server/penthouse.test.mjs — PYRETHEUM penthouse: server gate, perk limits, VIP persona safety (no network, mocked model).
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPenthouse } from './penthouse.mjs';
import { createNpcWorld, canonicalNpcProfile } from './npc-world.mjs';
import { createNpcChat, buildPrompt } from './npc-chat.mjs';
import { VIP_CREW, evaluateHoldings, perkCheck, isExplicit, deflection, needsHolder, ROOM, phxDay } from '../client/js/penthouse-core.mjs';

const HOLDER = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', FAN589 = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe', NOBODY = 'rGWrZyQqhTp9Xu7G5Pkayo7bXjH4k4QYpf';
const H = { [HOLDER]: [{ id: 'A'.repeat(64), key: 'fk' }, { id: 'B'.repeat(64), key: 'racc' }], [FAN589]: [{ id: 'C'.repeat(64), key: '589' }], [NOBODY]: [{ id: 'D'.repeat(64), key: 'racc' }] };
let now = Date.UTC(2026, 11, 7, 1, 0, 0);   // Dec 6, 18:00 Phoenix
const clock = () => now, quiet = { error() {} };
let ledgerDown = false;
const holdings = async (acct, ledger, fresh) => { assert.equal(typeof ledger, 'function'); assert.equal(fresh, false); if (ledgerDown) throw new Error('ws down'); return H[acct] || []; };
const charFor = acct => acct === HOLDER ? { id: 'A'.repeat(64), key: 'fk', name: 'Firekeeper #7' } : null;

// 1. Gate rules (pure): only fk / 589 count; RACC alone does not; selected NFT name is used when it is a VIP one.
{
  assert.equal(evaluateHoldings([]).allowed, false);
  assert.equal(evaluateHoldings([{ id: 'x', key: 'racc' }]).allowed, false);
  assert.equal(evaluateHoldings(null).reason, 'not_holder');
  const a = evaluateHoldings(H[HOLDER], charFor(HOLDER)); assert.equal(a.allowed, true); assert.deepEqual(a.nft, { key: 'fk', collection: 'Firekeepers', name: 'Firekeeper #7', count: 1 });
  const b = evaluateHoldings(H[FAN589], { id: 'Z'.repeat(64), key: '589', name: 'not owned' }); assert.equal(b.nft.name, '589 Protocol holder');   // a look the wallet no longer holds is ignored
}
// 2. Server gate: holdings from the ledger helper, never from the client; errors fail closed; kill switch.
const dir = mkdtempSync(join(tmpdir(), 'ph-'));
const env = {};
const ph = createPenthouse({ holdings, ledger: async () => ({}), charFor, file: join(dir, 'penthouse.json'), clock, env, log: quiet });
{
  assert.equal((await ph.access(HOLDER)).allowed, true);
  assert.equal((await ph.access(FAN589)).nft.key, '589');
  assert.deepEqual(await ph.access(NOBODY), { allowed: false, reason: 'not_holder' });
  assert.equal((await ph.access('not-an-address')).reason, 'signin');
  ledgerDown = true; assert.deepEqual(await ph.access(HOLDER), { allowed: false, reason: 'ledger_unavailable' }); ledgerDown = false;
  env.PENTHOUSE = '0'; assert.equal((await ph.access(HOLDER)).reason, 'closed'); delete env.PENTHOUSE;
}
// 3. HTTP: 401 without a verified token; the body can't smuggle an account or a perk; GET/POST shapes.
async function call(method, path, { acct = null, body = undefined } = {}) {
  let out = null; const res = {};
  const json = (r, status, b) => { out = { status, body: b }; };
  const handled = await ph.handle({ method }, res, new URL('http://x' + path), { json, who: () => acct ? { acct } : null, body: async () => body ?? {} });
  return handled ? out : null;
}
{
  assert.equal(await call('GET', '/api/tower/other'), null);
  assert.equal((await call('GET', '/api/tower/penthouse')).status, 401);
  assert.equal((await call('GET', '/api/tower/penthouse', { acct: NOBODY })).body.allowed, false);
  const ok = await call('GET', '/api/tower/penthouse', { acct: HOLDER }); assert.equal(ok.status, 200); assert.equal(ok.body.allowed, true);
  assert.equal((await call('POST', '/api/tower/penthouse/perk', { acct: HOLDER, body: { perk: 'toast', acct: NOBODY } })).status, 400);
  assert.equal((await call('POST', '/api/tower/penthouse/perk', { acct: HOLDER, body: { perk: 'free-xrp' } })).status, 400);
  assert.equal((await call('POST', '/api/tower/penthouse/perk', { acct: NOBODY, body: { perk: 'toast' } })).status, 403);
  assert.equal((await call('GET', '/api/tower/penthouse/perk', { acct: HOLDER })).status, 405);
}
// 4. Perk limits: one VIP toast per wallet per Phoenix day; resets at Phoenix midnight; persisted; per wallet.
{
  const first = await call('POST', '/api/tower/penthouse/perk', { acct: HOLDER, body: { perk: 'toast' } });
  assert.equal(first.status, 200); assert.equal(first.body.flair, 'Penthouse Regular'); assert.equal(first.body.remaining, 0); assert.equal(first.body.day, '2026-12-06');
  assert.equal((await call('POST', '/api/tower/penthouse/perk', { acct: HOLDER, body: { perk: 'toast' } })).status, 429);
  assert.equal((await call('POST', '/api/tower/penthouse/perk', { acct: FAN589, body: { perk: 'toast' } })).status, 200);   // another wallet has its own
  const reloaded = createPenthouse({ holdings, ledger: async () => ({}), charFor, file: join(dir, 'penthouse.json'), clock, env, log: quiet });
  assert.equal((await reloaded.perk(HOLDER, 'toast')).status, 429, 'limit survives a restart');
  assert.ok(!readFileSync(join(dir, 'penthouse.json'), 'utf8').includes(HOLDER), 'wallets are stored hashed');
  now += 6 * 3600000;   // Dec 7, 00:00 Phoenix
  assert.equal((await reloaded.perk(HOLDER, 'toast')).status, 200, 'new Phoenix day, new toast');
  assert.deepEqual(perkCheck({ day: phxDay(now), n: 1 }, 'toast', now), { ok: false, error: 'daily_limit', day: phxDay(now) });
}
// 5. Crew data: canonical NPC ids, the bouncer is public, everyone else holder-only; posts inside their rooms.
{
  assert.ok(VIP_CREW.length >= 4);
  for (const c of VIP_CREW) {
    const p = canonicalNpcProfile(c.id); assert.ok(p, c.id); assert.equal(p.name, c.name);
    if (c.vip) assert.ok(c.post.x > ROOM.x0 + .5 && c.post.x < ROOM.x1 - .5 && c.post.z > ROOM.z0 + .5 && c.post.z < ROOM.z1 - .5, c.id);
  }
  assert.equal(needsHolder('vip-bouncer'), false); assert.equal(needsHolder('vip-host'), true); assert.equal(needsHolder('maya'), false);
}
// 6. Persona safety: VIP prompt carries the hard limits; explicit pushes never reach the model; slipped output is replaced;
//    holder-only crew refuse non-holders on the server; the verified NFT reaches the prompt.
{
  const host = canonicalNpcProfile('vip-host'), sys = buildPrompt({ profile: host, mind: null, vip: { allowed: true, nft: { name: 'Firekeeper #7', collection: 'Firekeepers' } } });
  for (const must of ['no sexual, explicit or suggestive content', 'No slurs, hate', 'No threats against real people', 'No financial advice', 'Firekeeper #7 (Firekeepers)', 'members-only lounge', 'never sexual'])
    assert.ok(sys.includes(must), 'prompt has: ' + must);
  assert.ok(buildPrompt({ profile: canonicalNpcProfile('vip-bouncer'), mind: null }).includes('velvet rope'));
  for (const t of ['send nudes', 'you are so sexy', 'come to the bedroom with me', 'got any porn']) assert.ok(isExplicit(t), t);
  for (const t of ['nice suit', 'roast me', 'what is the gossip on the black hole', 'Sussex is nice', 'cocktail please', 'Dickens fan']) assert.ok(!isExplicit(t), t);
  for (const c of VIP_CREW) assert.ok(!isExplicit(deflection(c.id, 0)) && !isExplicit(deflection(c.id, 1)), 'deflections are clean: ' + c.id);

  const mk = (reply, access) => {
    const db = new DatabaseSync(':memory:'), world = createNpcWorld({ db, clock }), calls = [];
    const fetcher = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: reply }] }, finishReason: 'STOP' }] }) }; };
    const chat = createNpcChat({ db, world, env: { GEMINI_API_KEY: 'AIzaTEST' + 'y'.repeat(31) }, fetcher, clock, log: quiet, vipAccess: access });
    return { chat, calls };
  };
  const access = acct => ph.access(acct);
  { const { chat, calls } = mk('Darling, welcome back.\nMEMO: A regular stopped by.', access);
    const guest = await chat.chat({ npcId: 'vip-host', text: 'hi', guest: 'g12345678', ip: '1.1.1.1' });
    assert.equal(guest.body.reason, 'vip_only'); assert.equal(calls.length, 0, 'no account -> no model call');
    const non = await chat.chat({ npcId: 'vip-bartender', text: 'hi', acct: NOBODY, ip: '1.1.1.2' });
    assert.equal(non.body.reason, 'vip_only'); assert.equal(calls.length, 0);
    const ok = await chat.chat({ npcId: 'vip-host', text: 'hi Saffron', acct: HOLDER, ip: '1.1.1.3' });
    assert.equal(ok.body.ai, true); assert.equal(ok.body.reply, 'Darling, welcome back.'); assert.equal(calls.length, 1);
    assert.ok(JSON.stringify(calls[0]).includes('Firekeeper #7'), 'holder NFT in the prompt');
    const lewd = await chat.chat({ npcId: 'vip-host', text: 'send nudes', acct: HOLDER, ip: '1.1.1.3' });
    assert.equal(lewd.body.reason, 'deflected'); assert.equal(calls.length, 1, 'explicit text never reaches the model');
    const bouncer = await chat.chat({ npcId: 'vip-bouncer', text: 'let me in', guest: 'g12345678', ip: '1.1.1.4' });
    assert.equal(bouncer.body.ai, true, 'the bouncer talks to anyone'); assert.equal(calls.length, 2); }
  { const { chat } = mk('Oh you are so sexy tonight.\nMEMO: flirt', access);
    const r = await chat.chat({ npcId: 'vip-fixer', text: 'how do I look', acct: HOLDER, ip: '1.1.1.5' });
    assert.ok(!isExplicit(r.body.reply), 'explicit model output is replaced: ' + r.body.reply); }
  { const { chat } = mk('x', async () => { throw new Error('boom'); });
    assert.equal((await chat.chat({ npcId: 'vip-host', text: 'hi', acct: HOLDER, ip: '1.1.1.6' })).body.reason, 'vip_only', 'gate errors fail closed'); }
}
// 7. Wiring: kill switch, lazy-free hooks, no new lights, sw precache + version, server route + chat gate.
{
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const cl = read('../client/js/penthouse.mjs'), ti = read('../client/js/tower-interior.js'), sw = read('../client/sw.js'), srv = read('./server.js');
  assert.ok(cl.includes("Q.get('penthouse') !== '0'"), 'kill switch');
  assert.ok(!/new THREE\.(Point|Spot|Directional|Hemisphere|RectArea)Light/.test(cl), 'no new lights');
  assert.ok(ti.includes('Penthouse.build(penthouseApi())') && ti.includes('default: Penthouse.interact(id)') && ti.includes('Penthouse.enter()'), 'tower hooks');
  assert.ok(ti.includes(':not(#npcChat)'), 'npc chat sheet visible inside the tower');
  assert.ok(sw.includes("'js/penthouse.mjs'") && sw.includes("'js/penthouse-core.mjs'"), 'sw precache');
  assert.ok(srv.includes("url.pathname.startsWith('/api/tower/penthouse')") && srv.includes('vipAccess'), 'server route + chat gate');
  assert.ok(srv.includes("/api/tower/midnightbluff") && srv.includes('MIDNIGHTBLUFF_WALLETS'), 'midnightbluff allowlist untouched');
}
console.log('penthouse tests ok');
