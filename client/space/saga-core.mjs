// KOTOR-style saga v1 (pure; shared by the client and server/space-gof.mjs). "The Ember Ledger": a 5-mission main arc told
// through hand-written branching dialogue, a Light/Dark alignment meter, and one recruitable companion (Ace pilot Dax Moreno,
// a Burn Station crew member) with approval and a loyalty side quest. Fully playable with AI off: every line here is
// scripted; Gemini only adds optional flavour elsewhere. Content stays non-sexual. Credits are in-game only and are granted
// by the server through gof-core's daily-capped grant().

export const SAGA_VERSION = 1;
export const CAST = Object.freeze({
  sela: Object.freeze({ name: 'Commander Sela Hart', crew: 'bst-commander', color: '#ffb35c' }),
  dax: Object.freeze({ name: 'Dax Moreno', crew: 'bst-ace', color: '#7fd8ff' }),
  vey: Object.freeze({ name: 'Quartermaster Vey Sallow', comm: true, color: '#c9f27a' }),
  krell: Object.freeze({ name: 'Captain Krell Varga', comm: true, color: '#ff6a5a' }),
  sys: Object.freeze({ name: '', color: '#d8d0c0' }),
});
export const MISSIONS = Object.freeze([
  null,
  Object.freeze({ n: 1, title: 'Embers in the Dark', where: 'Burn Station' }),
  Object.freeze({ n: 2, title: 'The Ashfall Ledger', where: 'Ashfall Belt' }),
  Object.freeze({ n: 3, title: 'Wreck in the Veil', where: 'Crimson Veil' }),
  Object.freeze({ n: 4, title: 'Redline Haven', where: 'Crimson Veil' }),
  Object.freeze({ n: 5, title: 'Homecoming', where: 'Burn Station' }),
]);
// perks unlocked by alignment (gof-core.perks reads the same thresholds for prices)
export const ALIGN_PERKS = Object.freeze([
  Object.freeze({ id: 'trust', side: 'light', at: 30, name: 'League Trust', text: '−5 % ship and upgrade prices at League stations' }),
  Object.freeze({ id: 'beacon', side: 'light', at: 60, name: 'Beacon', text: '+10 % pay on League missions' }),
  Object.freeze({ id: 'feared', side: 'dark', at: -30, name: 'Feared', text: '+6 % sell prices at Redline; Redline always lets you dock' }),
  Object.freeze({ id: 'ledger', side: 'dark', at: -60, name: 'Black Ledger', text: 'every Redline contract is open to you' }),
]);
export const perkOn = (p, align) => p.side === 'light' ? align >= p.at : align <= p.at;
export const WRECK = Object.freeze({ system: 'crimson', x: -400, y: 760, z: -2600, r: 420, foes: 3 });
export const HOLLOW = Object.freeze({ system: 'crimson', x: 1400, y: 700, z: -1200, r: 380, foes: 2 });

const O = Object.freeze;
const c = (t, to, fx = {}) => O({ t, to, ...fx });
// Nodes: who speaks, text (+ textL/textD by alignment, alt by flag), up to 4 numbered choices.
// Choice fx: a (alignment Δ), ap (Dax approval Δ, only while he is your companion), cr (+reward / −cost), rep, set (flag),
// req { alignMin, alignMax, credits }, recruit, obj (main objective after the conversation), side (side objective), dax (his comment).
export const NODES = O({
  m1_sela: O({ who: 'sela', text: 'Pilot. A League convoy, the Ember Ledger, went dark past the Ashfall gate. Thirty crew, and a ledger of every League supply route. If the Corsairs crack it, every hauler in this system is a target.',
    choices: O([c('I\'ll find them. Thirty lives come first.', 'm1_sela2', { a: 8 }), c('What does the League pay for that?', 'm1_pay'),
      c('A ledger of routes? Sounds valuable to the right buyer.', 'm1_warn', { a: -8 }), c('Why me?', 'm1_why')]) }),
  m1_why: O({ who: 'sela', text: 'Because you\'re new. Nobody is paying you yet, and nobody is watching you. The Corsairs won\'t see you coming.',
    choices: O([c('Fair enough. I\'m in.', 'm1_sela2', { a: 4 }), c('And the pay?', 'm1_pay')]) }),
  m1_pay: O({ who: 'sela', text: 'Five hundred credits when the crew is home. The ledger comes back sealed or not at all.',
    choices: O([c('Deal.', 'm1_sela2'), c('Make it worth the risk, Commander.', 'm1_sela2', { a: -3, set: 'haggled' })]) }),
  m1_warn: O({ who: 'sela', text: 'Careful. I have heard pilots say that right before they vanish from my roster.',
    choices: O([c('Relax. I\'m in.', 'm1_sela2'), c('Just thinking out loud.', 'm1_sela2', { a: -2 })]) }),
  m1_sela2: O({ who: 'sela', text: 'Start at Ashfall Rig, through the jump gate east of here. Quartermaster Vey Sallow logs every ship through that belt. And take Dax Moreno. He is pacing the Concourse and he is bored.',
    choices: O([c('On my way.', null, { obj: 'm1_dax' })]) }),
  m1_dax: O({ who: 'dax', text: 'Sela sent you? Let me guess: the Ember Ledger. My old wingmate Lio flew escort on that run.',
    choices: O([c('Fly with me, Dax. We bring them home.', null, { recruit: true, ap: 10, obj: 'm2' }), c('Keep up and don\'t argue.', null, { recruit: true, ap: -5, obj: 'm2' }),
      c('Tell me about Lio.', 'm1_lio'), c('I fly alone.', null, { set: 'solo', obj: 'm2' })]) }),
  m1_lio: O({ who: 'dax', text: 'Lio Tarn. Best eyes in the League. If anyone on that convoy is still breathing, Lio kept them that way.',
    choices: O([c('Then let\'s go find Lio.', null, { recruit: true, ap: 15, obj: 'm2' }), c('Sentiment gets pilots killed.', 'm1_lio2', { a: -2 })]) }),
  m1_lio2: O({ who: 'dax', text: 'Noted. I\'m coming anyway. Somebody has to watch your six.',
    choices: O([c('Fine. Try to keep up.', null, { recruit: true, ap: -10, obj: 'm2' })]) }),
  d_again: O({ who: 'dax', text: 'Changed your mind about flying alone?',
    choices: O([c('Yeah. Fly with me.', null, { recruit: true, ap: 5 }), c('Not yet.', null)]) }),
  d_idle: O({ who: 'dax', text: 'Engines are warm. Say the word and I\'m on your wing.', textF: O({ league: 'League colours look good on you. Engines are warm.', corsairs: 'Corsair tag, huh? Don\'t expect me to fly a raid. Engines are warm, though.', covenant: 'The Covenant, really? Fine. Burn bright, I\'ll cover your six.' }), textL: 'Engines are warm. Flying with you feels like the old League days.', textD: 'Engines are warm. Just tell me who we\'re shooting today.',
    choices: O([c('Stay sharp.', null)]) }),
  m2_vey: O({ who: 'vey', text: 'The Ember Ledger? Sure, it came through my gate. Logs cost money out here, pilot. Or favours.',
    textRep: O({ lattice: O({ below: -30, text: 'You\'re the one shooting Lattice drones? Their machines keep my rig\'s lights on. Logs cost double for you. Or favours.' }), vorr: O({ below: -40, text: 'Word is the Vorr have a bounty on your hull. Bad for business. Fine, talk fast: the Ember Ledger, yes?' }) }),
    choices: O([c('[Pay 150 cr] Here. Now talk.', 'm2_logs', { cr: -150, req: O({ credits: 150 }) }),
      c('Your miners look short-handed. I\'ll haul you six loads of ore.', null, { a: 6, obj: 'm2_ore', dax: 'Good call. These people are barely holding on.', ap: 5 }),
      c('Talk, or I tell the Corsairs you sold them out.', 'm2_logs', { a: -10, ap: -5, dax: 'That was ugly. Effective, but ugly.' }),
      c('[Light] The League remembers who helped it.', 'm2_logs', { a: 4, req: O({ alignMin: 15 }) })]) }),
  m2_vey_ore: O({ who: 'vey', text: 'Six loads. My crews eat this week. All right, here is what you are after.',
    choices: O([c('Go on.', 'm2_logs')]) }),
  m2_logs: O({ who: 'vey', text: 'Its transponder died in the Crimson Veil, past the far gate. Corsair wreckers were all over it. If your crew is alive, Captain Krell has them working on Redline Haven.',
    choices: O([c('Thanks, Vey.', null, { a: 2, obj: 'm3' }), c('If this is a trap, I\'m coming back for you.', null, { a: -3, obj: 'm3' })]) }),
  m3_wreck: O({ who: 'sys', text: 'The Ember Ledger drifts, gutted. A sealed escape pod blinks weakly beside an unopened cargo vault.',
    choices: O([c('Open the pod first. Survivors before salvage.', 'm3_pod', { a: 10, ap: 5, dax: 'That\'s the pilot I signed up with.' }),
      c('Crack the vault. The dead don\'t need cargo.', 'm3_vault', { a: -10, ap: -10, cr: 250, dax: '...Lio might have been on that pod.' }),
      c('Tow both. We have time.', 'm3_pod', { a: 3, cr: 100 })]) }),
  m3_pod: O({ who: 'sys', text: 'Two crew inside, alive and shaking. "The rest... Krell took them to Redline. And the ledger."',
    choices: O([c('Next stop: Redline Haven.', null, { obj: 'm4' })]) }),
  m3_vault: O({ who: 'sys', text: 'Credits and spare parts. Behind you, the pod\'s light goes dark.',
    choices: O([c('...Next stop: Redline Haven.', null, { a: -2, obj: 'm4' })]) }),
  m4_krell: O({ who: 'krell', text: 'So the League\'s errand-runner found my haven. You have guts, or a death wish.', textD: 'I have heard about you. You don\'t scare easy. I like that.', textL: 'The League\'s shining hero, in my haven. You must be lost.', textF: O({ corsairs: 'One of my own, running League errands? Talk fast, sister-ship.', league: 'A League badge in my haven. Bold. Say your piece.' }),
    choices: O([c('[Light] Let the crew go. The League trades fairly for them.', 'm4_free', { a: 10, req: O({ alignMin: 20 }), dax: 'Didn\'t think that would work. Glad it did.' }),
      c('[Pay 400 cr] Name your price for the crew.', 'm4_free', { cr: -400, req: O({ credits: 400 }) }),
      c('Release them, or I start shooting.', 'm4_free', { a: -8, rep: O({ corsairs: -10 }), ap: 3 }),
      c('Keep the crew. Sell me the ledger and we both profit.', 'm4_betray')]) }),
  m4_betray: O({ who: 'krell', text: 'Now you\'re talking. Four hundred for your copy of the routes. The crew stays useful to me.',
    choices: O([c('Deal.', null, { a: -25, cr: 400, rep: O({ league: -15, corsairs: 20 }), set: 'betrayed', ap: -20, obj: 'm5', dax: 'You just sold out thirty people. Don\'t talk to me.' }),
      c('On second thought, I\'ll pay for the crew.', 'm4_free', { cr: -400, req: O({ credits: 400 }) }),
      c('On second thought, release them or I start shooting.', 'm4_free', { a: -8, rep: O({ corsairs: -10 }) })]) }),
  m4_free: O({ who: 'krell', text: 'Fine. Take them. But the Veil remembers faces.',
    choices: O([c('Home, then.', null, { set: 'rescued', obj: 'm5' })]) }),
  m5_sela: O({ who: 'sela', text: 'You brought them home. Thirty names back on my roster.',
    textRep: O({ vorr: O({ above: 20, text: 'You brought them home, and the Vorr let you pass. I don\'t know how you made friends with the Hive, and I\'m not sure I want to.' }) }), textL: 'You brought them home, and you did it clean. The League won\'t forget that, and neither will I.', textD: 'You brought them home. I won\'t ask how. I\'ve heard the stories.',
    textF: O({ corsairs: 'You brought them home, wearing a Corsair tag. I don\'t know whether to thank you or arrest you.', covenant: 'You brought them home. The Covenant will call it the flame\'s will. I call it good flying.' }),
    alt: O({ betrayed: 'Our routes are compromised. Haulers are being hit all over the system. You wouldn\'t know anything about that?' }),
    choices: O([c('Just doing the job.', 'm5_end'), c('About that bonus...', 'm5_end', { a: -1 }), c('[If you sold it] ...I sold the ledger.', 'm5_end', { a: 6, rep: O({ league: -5 }), req: O({ flag: 'betrayed' }) })]) }),
  m5_end: O({ who: 'sela', text: 'Five hundred, as promised. There will be more work, pilot. There always is.', alt: O({ betrayed: 'No bonus. Get out of my command deck before I change my mind.' }),
    choices: O([c('[Leave]', null, { cr: 500, crUnless: 'betrayed', obj: 'done' })]) }),
  l_dax: O({ who: 'dax', text: 'Before Redline... Lio\'s flight recorder. If the wreckers didn\'t take it, it\'s in the Veil\'s Hollow, near the east gate. I need to hear it.',
    choices: O([c('We\'ll get it.', null, { ap: 5, side: 'l_go' }), c('Later, Dax.', null)]) }),
  l_rec: O({ who: 'sys', text: 'The recorder plays Lio\'s last minutes: calm, covering the convoy\'s escape pods, buying them time.',
    choices: O([c('Give Dax the recorder. Let him listen alone.', 'l_done', { ap: 20, a: 4 }),
      c('Sell it on Redline. Recorders fetch a price.', 'l_sold', { ap: -30, a: -10, cr: 150 }),
      c('Play it on open comms. Everyone should hear it.', 'l_done', { ap: 5, a: 3 })]) }),
  l_done: O({ who: 'dax', text: 'Thanks. I owe you. Whatever you need out there, I\'m on your wing.',
    choices: O([c('[Leave]', null, { ap: 5, side: 'l_done' })]) }),
  l_sold: O({ who: 'dax', text: '...Right. Business.',
    choices: O([c('[Leave]', null, { side: 'l_failed' })]) }),
});
// objectives (main + Dax's side quest): what the player does next, and which node it opens
export const OBJECTIVES = O({
  m1: O({ mission: 1, kind: 'talk', npc: 'sela', start: 'm1_sela', text: 'Talk to Commander Sela Hart (Command deck)' }),
  m1_dax: O({ mission: 1, kind: 'talk', npc: 'dax', start: 'm1_dax', text: 'Find Dax Moreno on the Concourse (Commons)' }),
  m2: O({ mission: 2, kind: 'dock', station: 'ashfall-rig', start: 'm2_vey', text: 'Jump to the Ashfall Belt and dock at Ashfall Rig' }),
  m2_ore: O({ mission: 2, kind: 'deliver', station: 'ashfall-rig', good: 'ore', n: 6, start: 'm2_vey_ore', text: 'Mine 6 Ashfall ore and deliver it to Ashfall Rig' }),
  m3: O({ mission: 3, kind: 'reach', at: WRECK, start: 'm3_wreck', text: 'Jump to the Crimson Veil and find the Ember Ledger wreck' }),
  m4: O({ mission: 4, kind: 'dock', station: 'redline', start: 'm4_krell', text: 'Dock at Redline Haven (Crimson Veil)' }),
  m5: O({ mission: 5, kind: 'talk', npc: 'sela', start: 'm5_sela', text: 'Report to Commander Sela Hart on Burn Station' }),
  done: O({ mission: 6, kind: 'done', text: 'The Ember Ledger is closed. Check the mission board for work.' }),
  l_offer: O({ side: true, kind: 'talk', npc: 'dax', start: 'l_dax', text: 'Dax wants a word (Concourse)' }),
  l_go: O({ side: true, kind: 'reach', at: HOLLOW, start: 'l_rec', text: 'Recover Lio\'s flight recorder in the Veil\'s Hollow (Crimson Veil)' }),
  l_done: O({ side: true, kind: 'done', text: 'Dax is loyal' }),
  l_failed: O({ side: true, kind: 'done', text: 'Dax keeps his distance' }),
});
export const START_NODES = Object.freeze(['d_again', 'd_idle', ...Object.values(OBJECTIVES).map(o => o.start).filter(Boolean)]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function newSaga() {
  return { v: SAGA_VERSION, node: null, obj: 'm1', side: null, kills: 0, align: 0, flags: {}, comp: { recruited: false, approval: 0, left: false }, log: [] };
}
export function cleanSaga(raw) {
  const d = newSaga(); if (!raw || typeof raw !== 'object') return d;
  const s = { ...d };
  s.node = NODES[raw.node] ? raw.node : null;
  s.obj = OBJECTIVES[raw.obj] && !OBJECTIVES[raw.obj].side ? raw.obj : 'm1';
  s.side = OBJECTIVES[raw.side]?.side ? raw.side : null;
  s.kills = Number.isSafeInteger(raw.kills) ? clamp(raw.kills, 0, 20) : 0;
  s.align = clamp(Math.round(Number(raw.align) || 0), -100, 100);
  s.flags = {}; for (const k of Object.keys(raw.flags || {})) if (/^[a-z_]{1,16}$/.test(k)) s.flags[k] = true;
  s.comp = { recruited: !!raw.comp?.recruited, approval: clamp(Math.round(Number(raw.comp?.approval) || 0), -100, 100), left: !!raw.comp?.left };
  s.log = Array.isArray(raw.log) ? raw.log.filter(x => typeof x === 'string').slice(-12) : [];
  return s;
}
// Alignment flavour: the joined galaxy faction (gof-core FACTIONS) renames the Light/Dark bands.
const FLAVOUR = Object.freeze({
  none: ['Renegade', 'Dark', 'Grey', 'Light', 'Paragon'],
  league: ['Disgraced Officer', 'Hard-line Enforcer', 'League Regular', 'League Guardian', 'Paragon of the League'],
  corsairs: ['Corsair Reaver', 'Corsair Cutthroat', 'Corsair Hand', 'Honest Thief', 'Corsair with a Code'],
  covenant: ['Ash-sworn Zealot', 'Ember Fanatic', 'Ember Trader', 'Keeper of the Flame', 'Burn Saint'],
});
export const alignLabel = (a, faction = null) => { const f = FLAVOUR[faction] || FLAVOUR.none; return a <= -60 ? f[0] : a <= -20 ? f[1] : a < 20 ? f[2] : a < 60 ? f[3] : f[4]; };

// The text of a node for this saga state (flag alt > dark/light variant > base).
export function nodeText(id, s) {
  const n = NODES[id]; if (!n) return '';
  for (const [f, t] of Object.entries(n.alt || {})) if (s?.flags?.[f]) return t;
  for (const [race, r] of Object.entries(n.textRep || {})) { const v = s?.reps?.[race]; if (v != null && (r.below != null ? v <= r.below : v >= r.above)) return r.text; }   // NPC race rep (races-core) colours a few lines
  if (n.textF && s?.faction && n.textF[s.faction]) return n.textF[s.faction];
  if (n.textL && (s?.align || 0) >= 20) return n.textL;
  if (n.textD && (s?.align || 0) <= -20) return n.textD;
  return n.text;
}
// why a choice is locked (null = available). credits comes from the GoF state.
export function choiceLock(ch, s, credits = 0) {
  const r = ch.req; if (!r) return null;
  if (r.alignMin != null && s.align < r.alignMin) return 'Needs Light ' + r.alignMin;
  if (r.alignMax != null && s.align > r.alignMax) return 'Needs Dark ' + r.alignMax;
  if (r.credits != null && credits < r.credits) return 'Needs ' + r.credits + ' cr';
  if (r.flag && !s.flags[r.flag]) return 'hidden';
  return null;
}
// the node a conversation presents (choices annotated, hidden ones removed)
export function present(id, s, credits = 0, faction = null, reps = null) {
  if (faction || reps) s = { ...s, faction: faction || s.faction, reps: reps || s.reps };
  const n = NODES[id]; if (!n) return null;
  const choices = n.choices.map((ch, i) => ({ i, t: ch.t, lock: choiceLock(ch, s, credits) })).filter(ch => ch.lock !== 'hidden');
  return { id, who: n.who, name: CAST[n.who]?.name || '', comm: !!CAST[n.who]?.comm, color: CAST[n.who]?.color, text: nodeText(id, s), choices };
}

// Talking to a crew member: the node their conversation opens, if the saga has something for them.
export function talkNode(s, npc) {
  if (s.node) return null;
  const main = OBJECTIVES[s.obj], side = OBJECTIVES[s.side];
  if (main?.kind === 'talk' && main.npc === npc) return main.start;
  if (side?.kind === 'talk' && side.npc === npc && s.comp.recruited) return side.start;
  if (npc === 'dax' && !s.comp.recruited && !s.comp.left && s.flags.solo) return 'd_again';
  if (npc === 'dax' && s.comp.recruited) return 'd_idle';
  return null;
}
// A world event (dock at a station / arrive at a marker / deliver goods). Returns { saga, node?, take? } (take = goods to remove).
export function worldEvent(s0, ev, gof = {}) {
  const s = { ...s0, flags: { ...s0.flags }, comp: { ...s0.comp } };
  if (s.node) return { saga: s };
  for (const key of ['obj', 'side']) {
    const o = OBJECTIVES[s[key]]; if (!o) continue;
    if (o.side && !s.comp.recruited) continue;
    if (o.kind === 'dock' && ev.kind === 'dock' && ev.station === o.station) { s.node = o.start; return { saga: s, node: o.start }; }
    if (o.kind === 'deliver' && ev.kind === 'dock' && ev.station === o.station && (gof.cargo?.[o.good] || 0) >= o.n) { s.node = o.start; return { saga: s, node: o.start, take: { [o.good]: o.n } }; }
    if (o.kind === 'reach' && ev.kind === 'reach' && ev.system === o.at.system && Math.hypot(ev.x - o.at.x, ev.y - o.at.y, ev.z - o.at.z) <= o.at.r) {
      if (s.kills >= o.at.foes) { s.kills = 0; s.node = o.start; return { saga: s, node: o.start }; }
      return { saga: s, spawn: { n: o.at.foes - s.kills, tag: 'saga:' + s[key], at: o.at } };
    }
  }
  return { saga: s };
}
// a saga-tagged pirate kill (only counts while a reach objective is open)
export function sagaKill(s0) {
  const s = { ...s0 }; const open = [OBJECTIVES[s.obj], OBJECTIVES[s.side]].some(o => o?.kind === 'reach');
  if (open) s.kills = clamp((s.kills || 0) + 1, 0, 20); return s;
}
// Pick choice i at node id. Returns { ok, saga, next (node id | null), credits (Δ to apply), rep (Δ), dax (comment), events [] } or { ok:false }.
export function choose(s0, id, i, credits = 0) {
  if (s0.node !== id || !NODES[id]) return { ok: false, reason: 'not_here' };
  const ch = NODES[id].choices[i]; if (!ch) return { ok: false, reason: 'bad_choice' };
  const lock = choiceLock(ch, s0, credits); if (lock) return { ok: false, reason: 'locked', lock };
  const s = { ...s0, flags: { ...s0.flags }, comp: { ...s0.comp }, log: [...s0.log] }, events = [];
  if (ch.a) s.align = clamp(s.align + ch.a, -100, 100);
  if (ch.set) s.flags[ch.set] = true;
  if (ch.recruit && !s.comp.recruited) { s.comp.recruited = true; s.comp.left = false; events.push('recruited'); }
  if (ch.ap && s.comp.recruited) s.comp.approval = clamp(s.comp.approval + ch.ap, -100, 100);
  if (s.comp.recruited && s.comp.approval <= -40) { s.comp.recruited = false; s.comp.left = true; events.push('companion_left'); }
  let cr = ch.cr || 0; if (ch.crUnless && s.flags[ch.crUnless]) cr = 0;
  if (ch.obj) { s.obj = ch.obj; s.log.push(ch.obj); s.kills = 0; if (ch.obj === 'm3' && s.comp.recruited && !s.side) { s.side = 'l_offer'; events.push('side_offered'); } }
  if (ch.side) { s.side = ch.side; s.log.push(ch.side); if (ch.side === 'l_go') s.kills = 0; if (ch.side === 'l_done') events.push('loyal'); }
  s.node = ch.to || null;
  return { ok: true, saga: s, next: s.node, credits: cr, rep: ch.rep || null, dax: s.comp.recruited && ch.dax ? ch.dax : null, events };
}
// current objective lines (main first) for HUD/datapad
export function objectives(s) {
  const out = []; const m = OBJECTIVES[s?.obj];
  if (m) out.push({ id: s.obj, main: true, mission: MISSIONS[m.mission] || null, text: m.text, kind: m.kind, npc: m.npc, station: m.station, at: m.at || null });
  const d = OBJECTIVES[s?.side]; if (d && s.comp?.recruited && d.kind !== 'done') out.push({ id: s.side, main: false, text: d.text, kind: d.kind, npc: d.npc, at: d.at || null });
  return out;
}
