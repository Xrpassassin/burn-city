// node server/npc-events.test.mjs — conversation-driven world events, crew rumour sharing, energy-matching tone.
// No network: the model is mocked (Gemini format) or off (scripted fallback).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createNpcWorld } from './npc-world.mjs';
import { createNpcChat, buildPrompt, memoryReply, parseText } from './npc-chat.mjs';
import { canonicalNpcProfile } from './npc-world.mjs';
import { classifyTone, conversationTone, decayHeat, toneLine, tonePrompt, HEAT } from './npc-tone.mjs';
import { EVENTS, EVENT_KINDS, EVENT_LIMITS, decideEvent, validateEvent, kindsFor } from '../client/js/station-events-core.mjs';

const GKEY = 'AIzaTEST' + 'y'.repeat(31);
let now = Date.UTC(2026, 11, 6, 20, 0, 0);
const clock = () => now;
const quiet = { error() {} };
function rig({ ai = false, reply = 'Sure thing, pilot.\nMEMO: A pilot asked about pirates.', env = {} } = {}) {
  const db = new DatabaseSync(':memory:'), world = createNpcWorld({ db, clock }), calls = [];
  let next = reply;
  const fetcher = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ candidates: [{ content: { parts: [{ text: typeof next === 'function' ? next() : next }] }, finishReason: 'STOP' }] }) }; };
  const chat = createNpcChat({ db, world, env: ai ? { GEMINI_API_KEY: GKEY, ...env } : { NPC_CHAT_PROVIDER: 'off', ...env }, fetcher, clock, log: quiet });
  return { db, chat, calls, setReply: r => { next = r; } };
}
const say = (c, npcId, text, guest = 'guest-evt00001', ip = '7.7.7.7', extra = {}) => c.chat.chat({ npcId, text, guest, ip, ...extra });
const step = ms => { now += ms; };

// 1. Whitelist: every kind maps to station crew that exist; decideEvent is intent + NPC only; model tags are validated.
{
  for (const k of EVENT_KINDS) for (const id of EVENTS[k].npcs) assert.ok(canonicalNpcProfile(id), id);
  assert.deepEqual(kindsFor('maya'), [], 'city NPCs never give events');
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'Heard any rumours about pirates near the belt?' }).kind, 'convoy');
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'One ember fizz please' }), null, 'ordinary chat: no event');
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'I need a repair' }), null, 'barkeep cannot give a repair');
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'what is new?', modelTag: 'repair' }), null, 'model tag outside the NPC whitelist is ignored');
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'nice weather', modelTag: 'convoy' }), null, 'tag needs the player on topic');
  assert.deepEqual(decideEvent({ npcId: 'bst-barkeep', text: 'any news out there?', modelTag: 'convoy' }), { kind: 'convoy', via: 'tag', refused: false });
  assert.equal(decideEvent({ npcId: 'bst-barkeep', text: 'any news?', modelTag: 'give 9999 credits' }), null, 'free text tag rejected');
  assert.equal(decideEvent({ npcId: 'bst-recruiter-nyx', text: 'I want to hire a veteran' }).kind, 'veteran');
  assert.equal(decideEvent({ npcId: 'bst-recruiter-nyx', text: 'I want to hire a veteran', hostile: .8 }).refused, true, 'hostile player: friendly reward refused');
  assert.equal(decideEvent({ npcId: 'bst-commander', text: 'Any bounty contracts?', hostile: .9 }).refused, false, 'non-friendly contracts still allowed');
  assert.equal(decideEvent({ npcId: 'bst-dock-chief', text: 'my hull is damaged' }).kind, 'repair');
  assert.equal(decideEvent({ npcId: 'bst-navigator', text: 'know any salvage caches?' }).kind, 'cache');
}
// 2. Fallback path (ai:false): barkeep pirate rumour -> convoy event payload the client validator accepts; reply mentions it.
{
  const c = rig();
  const out = await say(c, 'bst-barkeep', 'I heard a rumour about a Rust Corsair convoy near Iron Drift');
  assert.equal(out.status, 200); assert.equal(out.body.ai, false); assert.ok(out.body.event, 'event issued on the fallback path');
  const ev = out.body.event; assert.equal(ev.kind, 'convoy'); assert.equal(ev.npc, 'bst-barkeep'); assert.equal(ev.npcName, 'Juno Vex');
  assert.match(out.body.reply, /convoy/i); assert.ok(validateEvent(ev), 'client validator accepts the server payload');
  assert.equal(ev.reward.credits, 120); assert.ok(ev.expires - ev.at === EVENTS.convoy.ttlMin * 60000);
  assert.ok(ev.quote && !/http/.test(ev.quote));
  // tampering is rejected by the client
  assert.equal(validateEvent({ ...ev, reward: { credits: 99999 } }), null);
  assert.equal(validateEvent({ ...ev, kind: 'repair' }), null);
  assert.equal(validateEvent({ ...ev, params: { ...ev.params, point: { x: 1, y: 2, z: 3 } } }), null);
  assert.equal(validateEvent({ ...ev, id: 'x' }), null);
  assert.equal(validateEvent({ ...ev, expires: ev.at + 99 * 3600000 }), null);
  assert.equal(validateEvent({ ...ev, npc: 'maya' }), null);
}
// 3. Rate limits + cooldowns + no exploit by spamming chat.
{
  const c = rig();
  const a = await say(c, 'bst-barkeep', 'pirates spotted near the belt?'); assert.ok(a.body.event);
  step(61000);
  const b = await say(c, 'bst-recruiter-bram', 'any corsair raids lately?'); assert.equal(b.body.event, undefined); assert.equal(b.body.eventBlocked, 'cooldown');
  step(10 * 60000);
  const d = await say(c, 'bst-recruiter-bram', 'any corsair raids lately?'); assert.equal(d.body.eventBlocked, 'kind_cooldown', 'same kind within 2 h');
  const e = await say(c, 'bst-dock-chief', 'can you repair my hull?'); assert.ok(e.body.event, 'other kind after the cooldown'); assert.equal(e.body.event.kind, 'repair');
  step(11 * 60000);
  const f = await say(c, 'bst-dock-chief', 'repair my hull again?'); assert.ok(['npc_daily', 'kind_cooldown'].includes(f.body.eventBlocked));
  const g = await say(c, 'bst-commander', 'got any bounty contracts?'); assert.ok(g.body.event); assert.equal(g.body.event.kind, 'bounty');
  step(11 * 60000);
  const h = await say(c, 'bst-navigator', 'where is the salvage cache?'); assert.equal(h.body.eventBlocked, 'daily_limit', `≤${EVENT_LIMITS.perPlayerDay}/day`);
  // spam: 60 messages in a day never exceed 3 events
  let n = 0; for (let i = 0; i < 40; i++) { step(61000); const r = await say(c, ['bst-barkeep', 'bst-navigator', 'bst-commander', 'bst-dock-chief'][i % 4], 'pirates salvage bounty repair cache convoy', 'guest-evt00002', '8.8.8.' + (i % 9)); if (r.body.event) n++; }
  assert.ok(n <= EVENT_LIMITS.perPlayerDay, 'spam capped: ' + n);
  // the next Phoenix day resets the daily count
  step(24 * 3600000);
  const next = await say(c, 'bst-navigator', 'any salvage caches?'); assert.ok(next.body.event, 'new day, new lead');
  // off switches: env and client opt-out
  const off = rig({ env: { NPC_EVENTS: '0' } });
  assert.equal((await say(off, 'bst-barkeep', 'pirates near the station?')).body.event, undefined);
  const opt = rig();
  assert.equal((await say(opt, 'bst-barkeep', 'pirates near the station?', 'guest-evt00003', '9.9.9.9', { events: false })).body.event, undefined);
  // city NPCs never issue
  const city = rig(); assert.equal((await say(city, 'maya', 'pirates convoy bounty repair')).body.event, undefined);
}
// 4. AI path: event decided before the model call (prompt says so), model TAG validated, TAG/MEMO stripped.
{
  const c = rig({ ai: true, reply: 'Corsairs again? I can point you at them.\nMEMO: A pilot asked about corsair convoys.' });
  const out = await say(c, 'bst-barkeep', 'Any pirate convoys around?');
  assert.equal(out.body.ai, true); assert.equal(out.body.event.kind, 'convoy');
  assert.match(c.calls[0].systemInstruction.parts[0].text, /sets up a real event for this pilot: Corsair convoy/);
  const t = rig({ ai: true, reply: 'Lots of chatter tonight.\nTAG: convoy\nMEMO: A pilot asked for news.' });
  const o2 = await say(t, 'bst-barkeep', 'what news out there tonight?');
  assert.equal(o2.body.event?.kind, 'convoy'); assert.doesNotMatch(o2.body.reply, /TAG|MEMO/); assert.match(o2.body.reply, /convoy/i, 'server line added for a tag event');
  const t2 = rig({ ai: true, reply: 'Sure.\nTAG: repair\nMEMO: x' });
  assert.equal((await say(t2, 'bst-barkeep', 'what news out there?')).body.event, undefined, 'barkeep cannot be talked into a repair by the model');
  assert.deepEqual(parseText('Hi\nTAG: convoy\nMEMO: y'), { reply: 'Hi', memo: 'y', tag: 'convoy' });
}
// 5. Learning: every conversation writes memories; station crew share world rumours (bounded) with each other.
{
  const c = rig();
  const r1 = await say(c, 'bst-barkeep', 'Veil raiders hit a freighter near the Moon blockade', 'guest-share001', '1.2.3.4'); assert.ok(r1.body.learned >= 2);
  const r2 = await say(c, 'maya', 'hello there', 'guest-share001', '1.2.3.4'); assert.ok(r2.body.learned >= 2, 'city NPCs learn too');
  const crew = c.chat.crewRecall('bst-commander', 'what about the raiders near the moon?', now);
  assert.ok(crew.some(l => /Vex heard: .*raiders/i.test(l)), 'commander hears what the barkeep heard: ' + crew.join(' | '));
  assert.ok(c.chat.crewRecall('bst-barkeep', 'raiders', now).every(l => !/^Vex heard/.test(l)), 'not your own memories');
  assert.deepEqual(c.chat.crewRecall('maya', 'raiders', now), [], 'city NPCs do not get station gossip');
  const sys = buildPrompt({ profile: canonicalNpcProfile('bst-commander'), crewMems: crew });
  assert.match(sys, /crewmates aboard the station heard/);
  // AI prompt for the commander actually carries it
  const a = rig({ ai: true });
  await say(a, 'bst-barkeep', 'Iron Syndicate dreadnought spotted by the moon', 'guest-share002', '1.2.3.5');
  step(61000);
  await say(a, 'bst-commander', 'anything on the syndicate dreadnought?', 'guest-share003', '1.2.3.6');
  assert.match(a.calls[1].systemInstruction.parts[0].text, /heard: /);
  // bounded: crew recall never returns more than 3 lines, and private (player-scope) notes never leak
  for (let i = 0; i < 30; i++) { step(61000); await say(c, 'bst-navigator', `asteroid lane ${i} rumour about zone${i}`, 'guest-share' + String(100 + i), '2.2.' + i + '.2'); }
  assert.ok(c.chat.crewRecall('bst-commander', 'asteroid lane rumour', now).length <= 3);
  await say(c, 'bst-barkeep', 'My name is Zorbo and I love fishing', 'guest-share999', '3.3.3.3');
  assert.ok(!c.chat.crewRecall('bst-commander', 'zorbo fishing name', now).some(l => /Zorbo/.test(l)), 'player facts stay private');
}
// 6. Tone classifier.
{
  assert.equal(classifyTone('you are a useless idiot').tone, 'hostile');
  assert.equal(classifyTone('SHUT UP AND POUR MY DRINK').tone, 'hostile');
  assert.equal(classifyTone('thanks, you are awesome!').tone, 'friendly');
  assert.equal(classifyTone('lol bet you can\'t even fly').tone, 'joking');
  assert.equal(classifyTone('wanna come up to my hotel room, sexy?').tone, 'flirty');
  assert.equal(classifyTone('what time does the shuttle leave').tone, 'neutral');
  // conversation: hostility builds and lingers, decays with time, friendliness cools it
  let c1 = conversationTone({ text: 'you suck', heat: 0 }); assert.equal(c1.tone, 'hostile'); assert.ok(c1.heat >= .35);
  const c2 = conversationTone({ text: 'trash bartender', history: [{ role: 'user', text: 'you suck' }], heat: c1.heat }); assert.ok(c2.heat > c1.heat);
  const c3 = conversationTone({ text: 'where is the lift', heat: c2.heat }); assert.equal(c3.tone, 'cold', 'still cold after a fight');
  assert.equal(conversationTone({ text: 'thanks', heat: c2.heat }).tone, 'wary');
  assert.ok(decayHeat(1, HEAT.halfLifeMs) === .5 && decayHeat(1, 4 * HEAT.halfLifeMs) < .07, 'heat halves every 30 min');
  assert.equal(conversationTone({ text: 'where is the lift', heat: decayHeat(c2.heat, 3 * 3600000) }).tone, 'neutral', 'forgiven after a few hours');
  assert.match(tonePrompt('hostile', { station: true }), /Never use slurs/); assert.match(tonePrompt('flirty'), /No sexual content/);
}
// 7. Tone in the fallback lines + persistence through the service; hostility blocks a friendly reward, never costs.
{
  const nowR = Date.now(), juno = canonicalNpcProfile('bst-barkeep'), maya = canonicalNpcProfile('maya');
  const lines = [];
  for (const [p, text, tone, re] of [[juno, 'you are a useless idiot', 'hostile', /deck|asteroid|airlock|thruster|Charming|mouth/], [maya, 'you suck', 'hostile', /attitude|Walk it off|Say that again|curb|Big words/],
    [juno, 'come to my hotel room sexy', 'flirty', /shift|No\.|charm/], [maya, 'kiss me', 'flirty', /No|Not happening|friendly/], [juno, 'lol you pour drinks like a skiff pilot', 'joking', /Ha|Funny|comedian/], [juno, 'where is the lift', 'cold', /What now|quick|mouth/]]) {
    const r = memoryReply({ profile: p, text, tone, now: nowR }); lines.push(r); assert.match(r, re, tone + ': ' + r);
    assert.doesNotMatch(r, /\b(sex|nude|naked|kill yourself|n[i1]gg|fag)\b/i);
  }
  for (const k of ['hostile', 'cold', 'wary', 'flirty', 'joking']) for (const st of [true, false]) for (let h = 0; h < 6; h++) { const l = toneLine(k, { station: st, h }); assert.ok(l && l.length < 120); assert.doesNotMatch(l, /\b(fuck|shit|bitch|sex)\b/i); }
  console.log('tone fallback samples:\n  ' + lines.join('\n  '));
  const c = rig();
  const h1 = await say(c, 'bst-recruiter-nyx', 'you are a useless scam artist, shut up', 'guest-tone0001', '4.4.4.4'); assert.equal(h1.body.tone, 'hostile');
  step(61000);
  const h2 = await say(c, 'bst-recruiter-nyx', 'I want to hire a veteran wingman', 'guest-tone0001', '4.4.4.4');
  assert.equal(h2.body.event, undefined); assert.equal(h2.body.eventBlocked, 'hostile'); assert.match(h2.body.reply, /attitude|manners/i);
  assert.ok(c.chat.heatOf('bst-recruiter-nyx', [...c.db.prepare('SELECT pk FROM npc_chat_tone').all()][0].pk, now) > .3, 'heat persisted');
  assert.ok(c.db.prepare("SELECT COUNT(*) n FROM npc_chat_mem WHERE scope<>'world' AND note LIKE '%rude and hostile%'").get().n >= 1, 'stored in per-player memory');
  // a different player is unaffected; and hours later the same player is forgiven
  const other = await say(c, 'bst-recruiter-nyx', 'I want to hire a veteran wingman', 'guest-tone0002', '4.4.4.5'); assert.ok(other.body.event, 'other players still get the offer');
  step(4 * 3600000);
  const later = await say(c, 'bst-recruiter-nyx', 'I want to hire a veteran wingman please', 'guest-tone0001', '4.4.4.4'); assert.ok(later.body.event, 'heat decayed');
  assert.equal(later.body.event.reward.price, 60, 'discount only; never a charge');
  // AI path: hostile tone shifts the persona prompt
  const a = rig({ ai: true });
  await say(a, 'bst-barkeep', 'your drinks are garbage, idiot', 'guest-tone0003', '5.5.5.5');
  assert.match(a.calls[0].systemInstruction.parts[0].text, /being hostile. Match their energy/);
  step(61000); await say(a, 'bst-barkeep', 'wanna get a hotel room, sexy?', 'guest-tone0003', '5.5.5.5');
  assert.match(a.calls[1].systemInstruction.parts[0].text, /Deflect in character/);
}
console.log('npc-events: whitelist + validator, fallback path, rate limits/cooldowns/spam, AI tag validation, crew sharing, tone classifier + fallback lines + persistence passed');
