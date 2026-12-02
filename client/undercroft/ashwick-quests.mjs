// Ashwick quests: branching side stories with consequences, plus topic lists for the Oblivion-style
// dialogue view, a journal and map markers. Pure data + functions (Node-testable). Original writing.
// State lives in the local RPG save only: save.ashwick[questId] = { s, step, n, c, p } and save.ashwickRel[folkId].
import * as R from './rpg-core.mjs';
import { LAKE, POIS, heightAt, biomeAt, BIOME_NAME, WATER } from './dawnmere-gen.mjs';
import { FOLK, fameOf } from './ashwick-life.mjs';

const poi = id => POIS.find(p => p.id === id);
// three moonpetals on the south shore of Mirrorwater (dry land just past the waterline)
export const PETALS = [1.2, 1.62, 2.05].map(a => {
  for (let k = 1.05; k < 1.5; k += .02) { const x = LAKE.x + Math.cos(a) * LAKE.rx * k, z = LAKE.z + Math.sin(a) * LAKE.rz * k; if (heightAt(x, z) > WATER + .6 && BIOME_NAME[biomeAt(x, z)] !== 'water') return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; }
  return { x: LAKE.x + Math.cos(a) * LAKE.rx * 1.3, z: LAKE.z + Math.sin(a) * LAKE.rz * 1.3 };
});
const NAME = Object.fromEntries(FOLK.map(f => [f.id, f.n]));

export function qs(save) { if (!save.ashwick || typeof save.ashwick !== 'object') save.ashwick = {}; if (!save.ashwickRel || typeof save.ashwickRel !== 'object') save.ashwickRel = {}; return save.ashwick; }
export const stateOf = (save, id) => (save.ashwick && save.ashwick[id]) || null;
export const relOf = (save, id) => (save.ashwickRel && save.ashwickRel[id]) || 0;
function rel(save, id, d) { qs(save); save.ashwickRel[id] = Math.max(-5, Math.min(5, relOf(save, id) + d)); }
const gold = save => (save.hero && save.hero.gold) || 0;

export const QUESTS = {
  bloom: { n: 'Mirrorwater Bloom', giver: 'millie', d: 'Millie the herb-seller needs three moonpetals from the south shore of Mirrorwater, where they open in the morning fog.' },
  debt: { n: 'The Miller\u2019s Debt', giver: 'harl', d: 'Harl the miller owes Brenna the smith forty gold for a new mill axle, and the river spoiled his flour. He asked you to speak to her.' },
  watch: { n: 'Hollow Ford Watch', giver: 'tamsin', d: 'Tamsin of the Ashwick watch wants the risen reavers at Hollow Ford Camp dealt with, by blade or by careful scouting.' },
  letter: { n: 'A Sealed Letter', giver: 'odran', d: 'Odran of the Pale Hart asked you to leave a sealed letter on the Wayside Shrine of the Ember, and not to ask why.' },
};

// what the journal says you should do now
export function stepText(save, id) {
  const s = stateOf(save, id); if (!s) return '';
  if (s.s === 'done') return outcomeText(save, id);
  if (id === 'bloom') return s.step === 'gather' ? `Gather moonpetals on the south shore of Mirrorwater (${s.n || 0}/3).` : 'Bring the moonpetals to Millie in Ashwick, or sell them to Odran at the Pale Hart.';
  if (id === 'debt') return s.step === 'brenna' ? 'Speak to Brenna the smith about Harl\u2019s debt.' : 'Tell Harl how it went with Brenna.';
  if (id === 'watch') return s.c === 'scout' ? (save.world && save.world.discovered && save.world.discovered.camp ? 'Report what you saw at Hollow Ford to Tamsin.' : 'Scout Hollow Ford Camp, east of Ashwick.') : (save.world && save.world.campCleared ? 'Tell Tamsin that Hollow Ford Camp is clear.' : 'Destroy the risen reavers at Hollow Ford Camp.');
  if (id === 'letter') return s.step === 'shrine' ? 'Leave Odran\u2019s letter on the Wayside Shrine of the Ember.' : 'Return to Odran at the Pale Hart.';
  return '';
}
export function outcomeText(save, id) {
  const s = stateOf(save, id) || {}, c = s.c;
  return ({
    bloom: { give: 'You gave Millie all three moonpetals. She paid well and will remember it.', keep: 'You kept one moonpetal and brewed a draught; Millie got two and noticed.', odran: 'You sold the moonpetals to Odran for his brew. Millie heard about it.' },
    debt: { paid: 'You paid Harl\u2019s debt yourself. Harl and Brenna both think well of you.', half: 'You talked Brenna into forgiving half of Harl\u2019s debt.', brenna: 'You told Brenna about Harl\u2019s hidden flour. She collected, and cut you in. Harl won\u2019t forget.' },
    watch: { clear: 'You cleared Hollow Ford Camp and took the watch\u2019s bounty in gold.', steel: 'You cleared Hollow Ford Camp and took the watch\u2019s bounty in steel.', scout: 'You scouted Hollow Ford. Tamsin posted the watch there and thinned the reavers.' },
    letter: { sealed: 'You left Odran\u2019s letter sealed on the shrine. He trusts you now.', told: 'You read Odran\u2019s letter and told him so. He forgave you, and told you about his sister.', lied: 'You read Odran\u2019s letter and kept quiet. The broken seal gave you away.' },
  }[id] || {})[c] || 'Completed.';
}

// topics a villager (or the shrine) offers right now: [{ id, label }]
export function topics(save, fid) {
  const out = [], a = save.ashwick || {}, w = save.world || {};
  for (const [id, Q] of Object.entries(QUESTS)) {
    const s = a[id];
    if (Q.giver === fid && (!s || s.s !== 'done')) out.push({ id, label: Q.n });
  }
  if (fid === 'brenna' && a.debt && a.debt.s === 'active' && a.debt.step === 'brenna') out.push({ id: 'debt', label: 'Harl\u2019s debt' });
  if (fid === 'odran' && a.bloom && a.bloom.s === 'active' && a.bloom.step === 'return') out.push({ id: 'bloom', label: 'Moonpetals' });
  if (fid === 'shrine' && a.letter && a.letter.s === 'active' && a.letter.step === 'shrine') out.push({ id: 'letter', label: 'Odran\u2019s letter' });
  void w; return out;
}

// open a topic: { line, choices: [{ id, label, dis, why }] }
export function open(save, fid, id) {
  const s = stateOf(save, id), fame = fameOf(save), H = save.hero || {}, w = save.world || {};
  const C = (cid, label, dis, why) => ({ id: cid, label, dis: !!dis, why: why || '' });
  if (id === 'bloom') {
    if (!s) return { line: 'Moonpetals open on the south shore of Mirrorwater when the fog lies on the lake. I need three for my winter tinctures, and my knees won\u2019t take that walk anymore. I\u2019ll pay fair.', choices: [C('accept', 'I\u2019ll fetch your moonpetals.'), C('decline', 'Not today.')] };
    if (s.step === 'gather') return { line: `${s.n || 0} of three so far. They glow a little, pale blue. Look along the shore, south side, past the reeds.`, choices: [C('ok', 'I\u2019ll keep looking.')] };
    if (fid === 'odran') return { line: 'Moonpetals? Fresh ones? I\u2019d pay forty-five for the three. They make a dream-ale the travellers go mad for. Millie needn\u2019t know.', choices: [C('sell', 'Sell them to Odran. (45 gold)'), C('no', 'They\u2019re promised to Millie.')] };
    return { line: 'Oh, you found them! Look at that colour. Three, just like I asked.', choices: [C('give', 'Hand over all three. (30 gold)'), C('keep', 'Give her two and keep one to brew a draught. (15 gold, 2 Magicka Draughts)')] };
  }
  if (id === 'debt') {
    if (!s) return { line: 'Brenna forged me a new axle for the mill. Forty gold, and the river came up and ruined the flour I meant to pay her with. She\u2019s a fair woman but a hard one. Would you speak to her for me?', choices: [C('accept', 'I\u2019ll speak to Brenna.'), C('decline', 'Your debts are your own, Harl.')] };
    if (s.step === 'brenna' && fid === 'brenna') {
      const canPlead = fame >= 18 || H.race === 'ironhide' || relOf(save, 'brenna') >= 1;
      return { line: 'Harl sent you? Forty gold for that axle, and I\u2019ve had nothing but excuses. I know for a fact he\u2019s sitting on sacks of dry flour in his loft.', choices: [C('pay', 'Pay the forty gold yourself.', gold(save) < 40, 'You need 40 gold.'), C('plead', 'Ask her to forgive half; the river wasn\u2019t his fault.', !canPlead, 'She doesn\u2019t know you well enough yet (fame: known).'), C('side', 'Tell her where the flour is hidden. Let her collect.')] };
    }
    if (s.step === 'brenna') return { line: 'Have you seen Brenna yet? Her forge is on the east side of the square.', choices: [C('ok', 'Not yet.')] };
    if (s.c === 'paid') return { line: 'You paid it? Out of your own purse? Gods. Take these, they\u2019re all I have that\u2019s worth anything, and you\u2019ll never pay for bread in Ashwick again.', choices: [C('done', 'Glad to help.')] };
    return { line: 'Half! Twenty gold I can find. You\u2019ve a silver tongue, friend. Here, it\u2019s not much.', choices: [C('done', 'Pay her soon, Harl.')] };
  }
  if (id === 'watch') {
    if (!s) {
      const ch = [C('clear', 'I\u2019ll clear the camp.'), C('scout', 'I\u2019ll scout it and report back.'), C('decline', 'Later.')];
      if (w.campCleared) ch.unshift(C('already', 'It\u2019s done. Hollow Ford Camp is clear.'));
      return { line: 'The reavers who died at Hollow Ford won\u2019t stay dead. Bones in old mail, walking the ford at night. I need a blade out there, or at least eyes. Which are you?', choices: ch };
    }
    const ready = s.c === 'scout' ? !!(w.discovered && w.discovered.camp) : !!w.campCleared;
    if (!ready) return { line: s.c === 'scout' ? 'Hollow Ford is east of here. Get close enough to count them, then come back.' : 'Still standing out there, are they? The ford\u2019s east of Ashwick.', choices: [C('ok', 'I\u2019m on it.')] };
    if (s.c === 'scout') return { line: 'Four of them? Five? Right. That\u2019s enough to justify a proper watch post. Thank you.', choices: [C('report', 'Tell her what you saw. (20 gold)')] };
    return { line: 'Clear? All of them? Then the watch owes you its bounty. Gold, or steel from the armoury, your choice.', choices: [C('gold', 'The gold. (50 gold)'), C('steel', 'The steel. (Steel Sabre)')] };
  }
  if (id === 'letter') {
    if (!s) return { line: 'I\u2019ve a letter needs leaving on the Wayside Shrine, down the south road. Leave it on the stone and come back. And don\u2019t ask me what\u2019s in it.', choices: [C('accept', 'I\u2019ll take it.'), C('decline', 'Find another errand-runner.')] };
    if (fid === 'shrine') return { line: 'The ember in the shrine burns low. Odran\u2019s letter is sealed with plain wax, a hart pressed into it.', choices: [C('sealed', 'Leave it sealed on the stone.'), C('read', 'Break the seal and read it.')] };
    if (s.step === 'shrine') return { line: 'The shrine\u2019s down the south road, past the bend. Go on.', choices: [C('ok', 'On my way.')] };
    if (s.c === 'sealed') return { line: 'Left it sealed? Good. Most wouldn\u2019t have. Here, and your next night at the Pale Hart is on me.', choices: [C('done', 'You\u2019re welcome.')] };
    return { line: 'The seal\u2019s broken. I can see it on your face. Did you read it?', choices: [C('told', 'Yes. I\u2019m sorry.'), C('lied', 'No. It must have cracked on the stone.')] };
  }
  return { line: '', choices: [] };
}

// pick a choice: mutates the save; returns { line, xp, gold, items, msgs, started, done }
export function pick(save, fid, id, cid) {
  const a = qs(save), H = save.hero, r = { line: '', xp: 0, gold: 0, items: [], msgs: [], started: false, done: false };
  const give = (g, items = []) => { if (H) { H.gold = Math.max(0, (H.gold || 0) + g); for (const [it, q] of items) R.addItem(H, it, q); } r.gold += g; r.items.push(...items); };
  const finish = (c, xp) => { a[id].s = 'done'; a[id].c = c; a[id].step = 'done'; r.done = true; r.xp += xp; };
  if (['decline', 'ok', 'no'].includes(cid)) { r.line = cid === 'decline' ? 'Suit yourself.' : cid === 'no' ? 'Pity. Offer stands.' : 'Right then.'; return r; }
  if (id === 'bloom') {
    if (cid === 'accept') { a.bloom = { s: 'active', step: 'gather', n: 0, p: [false, false, false] }; r.started = true; r.line = 'Bless you. South shore, mind. They close by noon.'; }
    else if (cid === 'give') { give(30); rel(save, 'millie', 2); finish('give', 25); r.line = 'All three! You\u2019re a treasure. If you ever need a poultice, you come to me first.'; }
    else if (cid === 'keep') { give(15, [['potion_mp', 2]]); rel(save, 'millie', -1); finish('keep', 20); r.line = 'Two? Well. Two is better than none, I suppose.'; }
    else if (cid === 'sell') { give(45); rel(save, 'millie', -2); rel(save, 'odran', 1); finish('odran', 20); r.line = 'Pleasure doing business. Mind you don\u2019t mention it to the herb-woman.'; }
    return r;
  }
  if (id === 'debt') {
    const s = a.debt;
    if (cid === 'accept') { a.debt = { s: 'active', step: 'brenna' }; r.started = true; r.line = 'Thank you. She\u2019s at the forge, east side of the square. Don\u2019t mention the flour.'; }
    else if (cid === 'pay' && gold(save) >= 40) { give(-40); rel(save, 'harl', 2); rel(save, 'brenna', 1); s.step = 'harl'; s.c = 'paid'; r.line = 'Paid in full, by a stranger. Huh. Tell Harl he owes you, not me.'; }
    else if (cid === 'plead') { rel(save, 'harl', 1); s.step = 'harl'; s.c = 'half'; r.line = 'Half, then. Twenty. Because you asked, not because he did.'; }
    else if (cid === 'side') { give(15); rel(save, 'harl', -3); rel(save, 'brenna', 2); finish('brenna', 15); r.line = 'In the loft? I knew it. Here, fifteen for your trouble. I\u2019ll go and collect myself.'; }
    else if (cid === 'done' && s && s.step === 'harl') { if (s.c === 'paid') { give(0, [['potion_hp', 3]]); finish('paid', 35); } else { give(0, [['potion_hp', 2]]); finish('half', 25); } r.line = 'Ashwick won\u2019t forget this.'; }
    return r;
  }
  if (id === 'watch') {
    if (cid === 'clear' || cid === 'scout') { a.watch = { s: 'active', step: cid, c: cid }; r.started = true; r.line = cid === 'clear' ? 'Good. Burn what\u2019s left of them, if you can.' : 'Careful. Count them, don\u2019t fight them.'; }
    else if (cid === 'already') { a.watch = { s: 'active', step: 'clear', c: 'clear' }; give(50); rel(save, 'tamsin', 2); finish('clear', 50); r.started = true; r.line = 'Already? Then here\u2019s the bounty, and a drink on the watch.'; }
    else if (cid === 'gold') { give(50); rel(save, 'tamsin', 2); finish('clear', 60); r.line = 'Fifty gold. Earned. The east road is open again because of you.'; }
    else if (cid === 'steel') { give(0, [['steel_sabre', 1]]); rel(save, 'tamsin', 2); finish('steel', 60); r.line = 'Best blade in the armoury. Keep it sharp.'; }
    else if (cid === 'report') { give(20); rel(save, 'tamsin', 1); finish('scout', 30); r.line = 'I\u2019ll post the watch at the ford. There\u2019ll be fewer of them by morning.'; }
    return r;
  }
  if (id === 'letter') {
    const s = a.letter;
    if (cid === 'accept') { a.letter = { s: 'active', step: 'shrine' }; r.started = true; r.line = 'There. Mind the wax.'; }
    else if (cid === 'sealed') { s.step = 'odran'; s.c = 'sealed'; r.line = 'You set the letter on the warm stone. The ember brightens for a moment, then settles.'; }
    else if (cid === 'read') { s.step = 'odran'; s.c = 'read'; r.line = '\u201cIlse. Twelve winters since you went down into Vael Ithren with your lumen-lamps and your songs. The Hollow King\u2019s halls are dark now, they say. If any of the lumenwrights remember the way up, I keep a fire lit. Your brother, Odran.\u201d You leave it on the stone.'; r.lore = 'odran_letter'; }
    else if (cid === 'done' && s && s.c === 'sealed') { give(20); rel(save, 'odran', 2); finish('sealed', 25); r.line = 'The Pale Hart is your home whenever you need it.'; }
    else if (cid === 'told') { rel(save, 'odran', 1); finish('told', 35); r.line = 'Ilse was my sister. She went down to tend the lumens before the Hollow King woke. If you ever go back below\u2026 look for a lamp with a hart on it.'; }
    else if (cid === 'lied') { give(10); rel(save, 'odran', -2); finish('lied', 15); r.line = 'Cracked on the stone. Of course it did. Here, ten for the walk.'; }
    return r;
  }
  return r;
}

// world events: { type: 'petal', i } | { type: 'camp' }
export function event(save, ev) {
  const a = qs(save), out = [];
  if (ev.type === 'petal' && a.bloom && a.bloom.s === 'active' && a.bloom.step === 'gather' && a.bloom.p && !a.bloom.p[ev.i]) {
    a.bloom.p[ev.i] = true; a.bloom.n = a.bloom.p.filter(Boolean).length; out.push(`Moonpetal gathered (${a.bloom.n}/3).`);
    if (a.bloom.n >= 3) { a.bloom.step = 'return'; out.push('Mirrorwater Bloom: bring the moonpetals to Millie.'); }
  }
  return out;
}
export const petalOpen = (save, i) => { const b = save.ashwick && save.ashwick.bloom; return !!(b && b.s === 'active' && b.step === 'gather' && b.p && !b.p[i]); };

// map/compass targets for active quests: [{ q, x, z } | { q, npc }]
export function markers(save) {
  const a = save.ashwick || {}, w = save.world || {}, out = [];
  const b = a.bloom; if (b && b.s === 'active') { if (b.step === 'gather') PETALS.forEach((p, i) => { if (!b.p || !b.p[i]) out.push({ q: 'bloom', x: p.x, z: p.z }); }); else out.push({ q: 'bloom', npc: 'millie' }); }
  const d = a.debt; if (d && d.s === 'active') out.push({ q: 'debt', npc: d.step === 'brenna' ? 'brenna' : 'harl' });
  const t = a.watch; if (t && t.s === 'active') { const ready = t.c === 'scout' ? !!(w.discovered && w.discovered.camp) : !!w.campCleared; if (ready) out.push({ q: 'watch', npc: 'tamsin' }); else { const c = poi('camp'); out.push({ q: 'watch', x: c.x, z: c.z }); } }
  const l = a.letter; if (l && l.s === 'active') { if (l.step === 'shrine') { const s = poi('shrine'); out.push({ q: 'letter', x: s.x, z: s.z }); } else out.push({ q: 'letter', npc: 'odran' }); }
  return out;
}

export function journal(save) {
  const a = save.ashwick || {}, out = [];
  for (const [id, Q] of Object.entries(QUESTS)) { const s = a[id]; if (!s) continue; out.push({ id, n: Q.n, s: s.s, d: Q.d, giver: NAME[Q.giver], step: stepText(save, id) }); }
  return out.sort((x, y) => (x.s === 'done') - (y.s === 'done'));
}

// a relationship-coloured opener, and gossip about your choices
export function relNote(save, fid) { const r = relOf(save, fid); return r >= 2 ? 'Good to see you, friend. ' : r <= -2 ? 'Oh. It\u2019s you. ' : ''; }
export function questGossip(save) {
  const a = save.ashwick || {}, out = [];
  if (a.bloom && a.bloom.c === 'odran') out.push('Odran\u2019s new dream-ale smells of moonpetal. Millie\u2019s furious.');
  if (a.bloom && a.bloom.c === 'give') out.push('Millie\u2019s tinctures are back on the shelf. She says it was you who fetched the petals.');
  if (a.debt && a.debt.c === 'paid') out.push('They say you paid Harl\u2019s debt out of your own purse. Who does that?');
  if (a.debt && a.debt.c === 'brenna') out.push('Brenna hauled six sacks out of Harl\u2019s loft. He\u2019s been telling everyone you sold him out.');
  if (a.watch && a.watch.c === 'scout' && a.watch.s === 'done') out.push('Tamsin\u2019s posted the watch at Hollow Ford. Fewer bones walking out there now.');
  if (a.watch && (a.watch.c === 'clear' || a.watch.c === 'steel') && a.watch.s === 'done') out.push('The east road\u2019s quiet since you cleared the ford. Tamsin drinks to you most nights.');
  if (a.letter && a.letter.c === 'told') out.push('Odran\u2019s been talking about his sister again. First time in years.');
  return out;
}

// validate the quest state on load (unknown or malformed entries are dropped)
export function clean(raw) {
  const out = {}, rel = {};
  const a = raw && raw.ashwick; if (a && typeof a === 'object') for (const id of Object.keys(QUESTS)) { const v = a[id]; if (!v || typeof v !== 'object' || !['active', 'done'].includes(v.s)) continue; const e = { s: v.s, step: String(v.step || '').replace(/[^\w]/g, '').slice(0, 12) }; if (v.c) e.c = String(v.c).replace(/[^\w]/g, '').slice(0, 12); if (Number.isFinite(+v.n)) e.n = Math.max(0, Math.min(3, Math.floor(+v.n))); if (Array.isArray(v.p)) e.p = [0, 1, 2].map(i => !!v.p[i]); out[id] = e; }
  const r = raw && raw.ashwickRel; if (r && typeof r === 'object') for (const f of FOLK) if (Number.isFinite(+r[f.id])) rel[f.id] = Math.max(-5, Math.min(5, Math.round(+r[f.id])));
  return { ashwick: out, ashwickRel: rel };
}
