// Battlefront assaults, the rules (Dec 31, 2026; Derrik asked for Star Wars Battlefront style multi-layered battles).
// Pure: no DOM, no three. Layered on the Conquest core (conquest-core.mjs posts/tickets/units/think) through small hooks:
//   st.rules  = stepFront (staged objectives decide the battle instead of bleed/posts)
//   st.route  = nav-node routing (doors, gates) for AI goals (conquest-core think)
//   st.face   = the active objective (spawns face it)
//   u.wp      = a squad waypoint {id, x, z, r} set by assignSquads (think treats it like a commander post)
//   p.lock    = posts outside the current stage (or already taken) don't change hands
// Galactic Assault chain (campaign, carried in the URL + sessionStorage by the page):
//   ground stages 1-3 (relay → trench line + AA batteries → shield generator) ─ generator down (link 's') ─▶
//   ship invasion (hangar → corridors → power conduits → reactor core) ─ reactor destroyed (link 'r') ─▶
//   ground stage 4 (command bunker) with the enemy's reinforcements CUT and orbital strikes on call.
//   A capital ship destroyed in space (capital-battle, from=capital) arrives with link 'r' already: the invasion is skipped.
// Cross-layer effects: AA down = air support (orbital strikes, fleet + player); generator down = the flagship's shields drop
// (the invasion opens); reactor down = defenders get a finite ticket pool (no more reinforcements) on the ground.
import { RING, CLASSES, hurt, los, pushOut, weaponOf, ability } from './conquest-core.mjs';
import { segSeg2 } from './incursion-maps.mjs';

export const BF = Object.freeze({ TICKETS_PER: 5, STAGE_BONUS: 25, INF: 9999, CUT_EXTRA: 8, STRIKE_CD: 45, PLAYER_STRIKE_CD: 60, STRIKE_DELAY: 2.6, STRIKE_R: 9,
  STRIKE_DMG: 160, STRIKE_OBJ: 320, REPAIR: 9, AI_OBJ_RANGE: 46, AI_OBJ_HIT: .55, ROCKET_OBJ: 120, NADE_OBJ: 95, ASSIGN_S: 3, REGROUP_S: 10, SUPPRESS: .22, DEF_SHARE: .38, DEF_RESPAWN: 5 });
const other = s => s === 'p' ? 'e' : 'p';
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------- switches + campaign (the page passes its URLSearchParams; the server's BATTLEFRONT=0 arrives as war.battlefront === false)
export const bfWanted = q => q.get('battlefront') !== '0' && ['1', 'ground', 'invasion'].includes(q.get('bf') || '');
export function parseCampaign(q) {
  const phase = q.get('phase') === 'invasion' || q.get('bf') === 'invasion' ? 'invasion' : 'ground';
  const stage = Math.max(0, Math.min(3, parseInt(q.get('stage') || '0', 10) || 0));
  const lk = String(q.get('link') || '').replace(/[^sra]/g, '');
  const camp = /^[a-z0-9]{6,16}$/.test(q.get('camp') || '') ? q.get('camp') : null;
  return { phase, stage, link: { s: lk.includes('s'), r: lk.includes('r'), a: lk.includes('a') }, camp };
}
export const linkStr = l => (l.a ? 'a' : '') + (l.s ? 's' : '') + (l.r ? 'r' : '');
// where the campaign goes after a phase break (pure): the same page with phase/stage/link rewritten
export function nextPhaseUrl(href, over, link, camp) {
  const u = new URL(href), L = { ...link };
  if (over.next === 'invasion') L.s = true;
  if (over.next === 'ground') L.r = true;
  if (over.air) L.a = true;
  u.searchParams.set('bf', '1'); u.searchParams.set('phase', over.next); u.searchParams.set('stage', String(over.stage | 0));
  u.searchParams.set('link', linkStr(L)); if (camp) u.searchParams.set('camp', camp);
  for (const k of ['terrain', 'defend', 'bonus']) u.searchParams.delete(k);
  return u.href;
}
// the ground map resumes at the stage after the generator; the invasion always starts at its hangar
export const resumeStage = (phase, stage) => phase === 'invasion' ? 0 : stage;
// soldiers on the field per device tier (both sides, AI + humans): iPhone SE class 16, phones 22, 4-core desktops 26, desktop 36
export function tierCap({ touch = false, w = 1280, h = 800, cores = 8, tier = '' } = {}) {
  if (tier === 'se' || (touch && Math.min(w, h) <= 340)) return 16;
  if (touch || tier === 'low' || tier === 'phone') return 22;
  if (cores <= 4) return 26;
  return 36;
}

// ---------- setup
// opts: { stage (index to start at), link {s, r, a} }
export function createFront(st, { stage = 0, link = {} } = {}) {
  const map = st.map, spec = map.bf; if (!spec) return null;
  const targets = new Map();
  spec.stages.forEach((s, si) => s.objs.forEach(o => { if (o.kind === 'destroy') targets.set(o.id, { ...o, stage: si, max: o.hp, hp: o.hp, dead: false, dmgT: -9 }); }));
  const bf = st.bf = { kind: spec.kind, stages: spec.stages, stage: -1, link: { s: !!link.s, r: !!link.r, a: !!link.a }, targets, tEnd: 0, air: spec.kind === 'ground' && !!(link.a || link.s), cut: false,
    strikes: [], fx: [], fleetT: 0, playerT: 0, assignT: 0, squads: new Map(), strategy: { p: null, e: null }, done: [], msgs: [], boomSeen: new WeakSet(), shotSeen: 0, seq: 0, nav: null };
  // destroy objectives are solid (you take cover behind a generator; bullets stop on it)
  for (const t of targets.values()) { t.solid = { x: t.x, z: t.z, r: t.r, h: t.h, kind: 'objective', obj: t.id, cover: true }; map.rocks.push(t.solid); }
  st.tickets.p = Math.round(st.cap / 2 * BF.TICKETS_PER * 2);   // ~10 lives per attacker slot (a 36-soldier battle: 180)
  st.tickets.e = BF.INF;
  if (bf.link.r) cutReinforcements(st, 'orbit');
  for (const p of st.posts) p.lock = true;
  // earlier stages already won (resuming the ground map after the invasion): their posts are ours, targets down
  const start = Math.max(0, Math.min(spec.stages.length - 1, stage | 0));
  for (let i = 0; i < start; i++) for (const o of spec.stages[i].objs) { if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); if (p) { p.own = 'p'; p.prog = 1; } } else { const t = targets.get(o.id); t.hp = 0; t.dead = true; dropSolid(st, t); } }
  bf.nav = buildNav(map);
  st.route = (u, g) => route(st, u, g);
  // attackers' squad spawn (Battlefront II): a fallen soldier rejoins his squad leader when the leader is alive, not fighting and
  // has no enemy within 24 m (once per 7 s per squad); else he comes from the front post like everyone else
  st.rally = u => {
    if (u.side !== 'p' || !u.squad) return null;
    const L = st.units.find(v => v.squad === u.squad && v.lead && v.alive && v !== u); if (!L || L.target != null) return null;
    const S = bf.squads.get(u.squad); if (S && st.t - (S.rallyT ?? -9) < 7) return null;
    if (st.units.some(v => v.alive && v.side === 'e' && Math.hypot(v.x - L.x, v.z - L.z) < 24)) return null;
    if (S) S.rallyT = st.t; const k = (u.id % 3) - 1;
    return { x: L.x - Math.sin(L.yaw) * 2.5 + Math.cos(L.yaw) * k * 2, z: L.z + Math.cos(L.yaw) * 2.5 + Math.sin(L.yaw) * k * 2 };
  };
  // defenders don't redeploy inside a post the attackers are on (they come from the next post back, like Galactic Assault)
  st.spawnOk = (side, p) => side !== 'e' || p.lock || !st.units.some(u => u.alive && u.side === 'p' && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 < (RING * 2.6) ** 2);
  st.rules = (s, dt) => stepFront(s, dt);
  beginStage(st, start, true);
  // Galactic Assault odds: the defenders field fewer soldiers (DEF_SHARE of the AI) but respawn forever (until the reactor falls)
  const eAI = st.units.filter(u => u.side === 'e' && u.ai), keep = Math.max(2, Math.round(st.cap * BF.DEF_SHARE));
  eAI.forEach((u, i) => { if (i >= keep) { u.bench = true; u.alive = false; } });
  // everyone redeploys at the posts this stage gives them (conquest-core step respawns AI with respawn 0 on the next tick)
  for (const u of st.units) if (u.ai && u.alive) { u.alive = false; u.respawn = 0; }
  return bf;
}
export function cutReinforcements(st, why = 'reactor') {
  const bf = st.bf; if (!bf || bf.cut) return;
  bf.cut = true; const alive = st.units.filter(u => u.side === 'e' && u.alive).length;
  st.tickets.e = Math.min(st.tickets.e, Math.max(alive, Math.round(st.cap / 2)) + BF.CUT_EXTRA);
  msg(st, why === 'orbit' ? 'The enemy flagship is gone: their reinforcements are cut' : 'Reactor destroyed: enemy reinforcements are cut');
}
function dropSolid(st, t) { const i = st.map.rocks.indexOf(t.solid); if (i >= 0) st.map.rocks.splice(i, 1); }
const msg = (st, text) => { st.bf.msgs.push({ t: st.t, text }); if (st.bf.msgs.length > 6) st.bf.msgs.shift(); (st.feed ||= []).push({ t: st.t, text }); if (st.feed.length > 6) st.feed.shift(); };
function beginStage(st, i, first = false) {
  const bf = st.bf, s = bf.stages[i]; bf.stage = i;
  for (const o of s.objs) if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); if (p) p.lock = false; }
  bf.tEnd = (first ? st.t : Math.min(Math.max(st.t, bf.tEnd), st.t + 120)) + s.time;   // unused time carries over, up to 2 min
  const a = activeObjectives(st)[0]; st.face = a ? { x: a.x, z: a.z } : st.posts[1];
  bf.assignT = 0;
  msg(st, `${first ? 'Objective' : 'Next objective'}: ${s.name}`);
}
// ---------- objectives
export const stageOf = st => st.bf?.stages[st.bf.stage] || null;
export function objDone(st, o) {
  if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); return !!p && p.own === 'p' && p.prog >= 1; }
  return !!st.bf.targets.get(o.id)?.dead;
}
// the stage's open objectives as points: { id, kind, name, x, z, r, hp?, max?, post? }
export function activeObjectives(st) {
  const s = stageOf(st); if (!s) return [];
  return s.objs.filter(o => !objDone(st, o)).map(o => {
    if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); return { id: o.id, kind: 'capture', name: p?.name || o.post, post: o.post, x: p.x, z: p.z, r: RING, prog: p.prog, who: p.who }; }
    const t = st.bf.targets.get(o.id); return { id: o.id, kind: 'destroy', name: t.name, x: t.x, z: t.z, r: t.r, hp: t.hp, max: t.max, look: t.look };
  });
}
// damage to a destroy objective at a world point (player bullets, rockets, grenades, strikes); only the current stage's
// targets take damage, only from the attackers. Returns the target hit (or null).
export function hitObjective(st, x, y, z, dmg, side = 'p', pad = .5) {
  const bf = st.bf; if (!bf || side !== 'p' || st.over) return null;
  for (const t of bf.targets.values()) {
    if (t.dead || t.stage !== bf.stage) continue;
    if (Math.hypot(x - t.x, z - t.z) > t.r + pad || (y != null && y > t.h + 1.5)) continue;
    t.hp = Math.max(0, t.hp - dmg); t.dmgT = st.t;
    if (t.hp <= 0) { t.dead = true; dropSolid(st, t); msg(st, `✔ ${t.name} destroyed`); (st.booms ||= []).push({ x: t.x, z: t.z, t: st.t, big: true }); bf.fx.push({ k: 'wreck', x: t.x, z: t.z, t: st.t, r: t.r }); }
    return t;
  }
  return null;
}
// ---------- orbital strikes (air support): the fleet (AI) and the player share the idea, not the cooldown
export const strikeReady = (st, who = 'player') => !!st.bf?.air && !st.over && st.t >= (who === 'player' ? st.bf.playerT : st.bf.fleetT);
export function callStrike(st, x, z, who = 'player') {
  const bf = st.bf; if (!strikeReady(st, who)) return false;
  [x, z] = pushOut(st.map, x, z, .1);
  bf.strikes.push({ id: ++bf.seq, x, z, at: st.t + BF.STRIKE_DELAY, who });
  if (who === 'player') bf.playerT = st.t + BF.PLAYER_STRIKE_CD; else bf.fleetT = st.t + BF.STRIKE_CD;
  msg(st, who === 'player' ? '☄ Orbital strike inbound' : '☄ Fleet strike inbound');
  return true;
}
function tickStrikes(st) {
  const bf = st.bf;
  for (let i = bf.strikes.length - 1; i >= 0; i--) {
    const s = bf.strikes[i]; if (st.t < s.at) continue; bf.strikes.splice(i, 1);
    for (const v of st.units) { if (v.side === 'p' || !v.alive) continue; const d = Math.hypot(v.x - s.x, v.z - s.z); if (d <= BF.STRIKE_R) hurt(st, v, BF.STRIKE_DMG * (1 - d / BF.STRIKE_R * .6), null); }
    hitObjective(st, s.x, null, s.z, BF.STRIKE_OBJ, 'p', BF.STRIKE_R);
    for (let k = 0; k < 3; k++) (st.booms ||= []).push({ x: s.x + (k - 1) * 2.4, z: s.z + ((k * 7) % 3 - 1) * 2.4, t: st.t, strike: true });
    if (st.booms.length > 12) st.booms.splice(0, st.booms.length - 12);
    bf.fx.push({ k: 'strike', x: s.x, z: s.z, t: st.t }); if (bf.fx.length > 8) bf.fx.shift();
  }
}
// the fleet picks the densest enemy group (3+ within the blast) near the open objective, away from our own troops
function fleetStrike(st) {
  const objs = activeObjectives(st); if (!objs.length) return;
  let best = null, bn = 2;
  for (const v of st.units) {
    if (v.side !== 'e' || !v.alive || !objs.some(o => d2(o, v) < 38)) continue;
    let n = 0, own = 0; for (const w of st.units) { if (!w.alive) continue; const d = d2(v, w); if (w.side === 'e' && d < BF.STRIKE_R * .8) n++; else if (w.side === 'p' && d < BF.STRIKE_R + 3) own++; }
    if (!own && n > bn) { bn = n; best = v; }
  }
  if (best) callStrike(st, best.x, best.z, 'fleet');
}
// ---------- the battle step (st.rules)
export function stepFront(st, dt) {
  const bf = st.bf; if (!bf || st.over) return;
  tickStrikes(st);
  for (const u of st.units) { if (u.alive) u.bfDown = false; else if (u.side === 'e' && u.ai && !u.bfDown && !u.bench) { u.bfDown = true; u.respawn += BF.DEF_RESPAWN; } }   // defenders wait longer to redeploy
  // rockets + grenades that burst at a target damage it (attackers only)
  for (const b of st.booms || []) { if (bf.boomSeen.has(b)) continue; bf.boomSeen.add(b); if (b.strike || b.big) continue; if (b.side === 'p') hitObjective(st, b.x, null, b.z, b.rocket ? BF.ROCKET_OBJ : BF.NADE_OBJ, 'p', 3); }
  aiObjectives(st, dt);
  faceObjectives(st);
  suppression(st);
  if (bf.air && st.t >= bf.fleetT) fleetStrike(st);
  if ((bf.assignT -= dt) <= 0) { bf.assignT = BF.ASSIGN_S; if (!st.cmdFront) { assignSquads(st, 'p', 'push'); assignSquads(st, 'e', 'hold'); } }
  // stage complete → next stage (or a phase break / the win)
  const s = stageOf(st);
  if (s && s.objs.every(o => objDone(st, o))) {
    bf.done.push(s.id);
    for (const o of s.objs) if (o.kind === 'capture') { const p = st.posts.find(q => q.id === o.post); if (p) p.lock = true; }
    st.tickets.p += BF.STAGE_BONUS;
    if (s.air && !bf.air) { bf.air = true; bf.fleetT = st.t + 8; bf.playerT = st.t; msg(st, 'AA down: air support online · orbital strikes ready'); }
    msg(st, `✔ ${s.name} · +${BF.STAGE_BONUS} reinforcements`);
    const last = bf.stage >= bf.stages.length - 1;
    if (s.brk === 'invasion' && bf.link.r) { msg(st, 'The flagship already fell in orbit: push on to the bunker'); }
    else if (s.brk) { st.over = { win: 'p', why: 'phase', next: s.brk, stage: s.brk === 'invasion' ? bf.stage + 1 : 3, air: bf.air, t: st.t }; return; }
    if (last) { st.over = { win: 'p', why: 'objectives', t: st.t }; return; }
    beginStage(st, bf.stage + 1);
  }
  // defeat / victory by reinforcements or time
  if (st.tickets.p <= 0 && !st.units.some(u => u.side === 'p' && u.alive)) { st.over = { win: 'e', why: 'tickets', t: st.t }; return; }
  if (bf.cut && st.tickets.e <= 0 && !st.units.some(u => u.side === 'e' && u.alive)) { st.over = { win: 'p', why: 'tickets', t: st.t }; return; }
  if (st.t >= bf.tEnd) st.over = { win: 'e', why: 'time', t: st.t };
}
// AI and objectives: attackers with nothing to shoot fire at the open target in sight (heavies fire rockets); defender
// engineers beside a damaged target repair it; soldiers near a called strike get out of the blast
const OBJ_PT = { x: 0, z: 0 };
function aiObjectives(st, dt) {
  const bf = st.bf;
  const live = [...bf.targets.values()].filter(t => !t.dead && t.stage === bf.stage);
  for (const u of st.units) {
    if (!u.ai || !u.alive) continue;
    for (const s of bf.strikes) if (u.side === 'e' && d2(u, s) < BF.STRIKE_R + 3 && u.target == null) { const a = Math.atan2(u.z - s.z, u.x - s.x); u.goal = { x: s.x + Math.cos(a) * (BF.STRIKE_R + 6), z: s.z + Math.sin(a) * (BF.STRIKE_R + 6) }; u.goalT = 2; }
    if (!live.length || u.target != null) continue;
    let t = null, td = BF.AI_OBJ_RANGE;
    for (const o of live) { const d = d2(u, o); if (d < td) { td = d; t = o; } }
    if (!t) continue;
    if (u.side === 'e') {   // engineers patch up the generator / conduits / reactor
      if (u.cls === 'engineer' && t.hp < t.max && td < t.r + 6 && st.t - t.dmgT > 1.5) t.hp = Math.min(t.max, t.hp + BF.REPAIR * dt);
      continue;
    }
    const a = Math.atan2(u.x - t.x, u.z - t.z); OBJ_PT.x = t.x + Math.sin(a) * (t.r + .35); OBJ_PT.z = t.z + Math.cos(a) * (t.r + .35);
    if (!los(st.map, u, OBJ_PT)) continue;
    u.yaw = Math.atan2(t.x - u.x, -(t.z - u.z));
    const w = weaponOf(u);
    if (CLASSES[u.cls].ab.id === 'rocket' && u.abT <= st.t && td < 40) ability(st, u);
    if (u.cd > 0 || u.reload > 0 || u.mag <= 0) continue;
    u.cd = w.rate; u.mag--; if (u.mag <= 0) u.reload = w.reload;
    const rocket = u.rocket; u.rocket = false;
    const L = st.shots ||= []; L.push({ n: st.shotSeq = (st.shotSeq || 0) + 1, t: st.t, id: u.id, side: u.side, cls: u.cls, to: [OBJ_PT.x, 1 + (u.id % 5) * .6, OBJ_PT.z], hit: true, kind: rocket ? 'rocket' : 'bolt', at: null });
    if (L.length > 48) L.shift();
    hitObjective(st, t.x, null, t.z, rocket ? BF.ROCKET_OBJ : w.dmg * BF.AI_OBJ_HIT, 'p');
  }
}
// suppressive fire: shots from an overwatch squad pin whoever they were aimed at and anyone beside them (more time in cover)
function suppression(st) {
  const bf = st.bf;
  for (const s of st.shots || []) {
    if (s.n <= bf.shotSeen) continue; bf.shotSeen = s.n;
    const u = st.units.find(v => v.id === s.id); if (!u || u.bfRole !== 'overwatch' || s.at == null) continue;
    for (const v of st.units) if (v.alive && v.side !== u.side && Math.hypot(v.x - s.to[0], v.z - s.to[2]) < 4) v.sup = Math.min(1.5, (v.sup || 0) + BF.SUPPRESS);
  }
}
// ---------- squads: roles per strategy (the commander, commander.mjs createFrontCommander, picks the strategy)
export const ROLES = Object.freeze({
  p: Object.freeze({ push: ['assault', 'assault', 'flank', 'overwatch'], flank: ['flank', 'assault', 'flank', 'overwatch'], siege: ['overwatch', 'assault', 'overwatch', 'flank'], regroup: ['regroup', 'overwatch', 'regroup', 'assault'] }),
  e: Object.freeze({ hold: ['defend', 'hold', 'defend', 'counter'], counter: ['defend', 'counter', 'counter', 'hold'], fallback: ['defend', 'defend', 'defend', 'hold'], regroup: ['regroup', 'defend', 'regroup', 'defend'] }),
});
// how hard a role keeps moving to its waypoint while in a firefight (0 = fight where you stand)
const PUSH = Object.freeze({ assault: .9, flank: .7, counter: .6, escort: .5, regroup: 1, defend: 0, hold: 0, overwatch: 0 });
export function squadsOf(st, side) {
  const m = new Map(); let i = 0;
  for (const u of st.units) { if (u.side !== side || u.bench || u.ghost) continue; const k = u.squad || `${side}x${Math.floor(i++ / 4)}`; if (!m.has(k)) m.set(k, []); m.get(k).push(u); }
  return m;
}
// the attackers' front: their owned post nearest the open objective (where flanks and overwatch are measured from)
export function frontOf(st, side, obj) {
  const mine = st.posts.filter(p => p.own === side); if (!mine.length) return st.posts[0];
  return mine.slice().sort((a, b) => d2(a, obj) - d2(b, obj))[0];
}
export function assignSquads(st, side, strategy) {
  const bf = st.bf; if (!bf) return;
  bf.strategy[side] = strategy;
  const objs = activeObjectives(st); if (!objs.length) return;
  const table = ROLES[side][strategy] || ROLES[side][side === 'p' ? 'push' : 'hold'];
  const P = st.units.find(u => !u.ai && !u.ghost && u.side === side);
  const sq = [...squadsOf(st, side)].filter(([, m]) => m.some(u => u.ai));
  const fp = frontOf(st, 'p', objs[0]);
  sq.forEach(([id, m], i) => {
    const S = bf.squads.get(id) || { role: null, since: st.t, phase: 0 }; bf.squads.set(id, S);
    const alive = m.filter(u => u.alive), hp = alive.reduce((a, u) => a + u.hp / CLASSES[u.cls].hp, 0) / Math.max(1, alive.length);
    const obj = objs[i % objs.length], toF = Math.atan2(fp.x - obj.x, fp.z - obj.z), lat = (i % 2 ? 1 : -1);
    let role = table[i % table.length];
    // a shattered squad (1 of 3+ left, or half health) falls back to regroup at its own front, for REGROUP_S or until it is 3 again
    if (S.role === 'regroup' && (st.t - S.since < BF.REGROUP_S || alive.length < Math.min(3, m.length))) role = 'regroup';
    else if (m.length >= 3 && (alive.length <= 1 || hp < .35) && S.role !== 'regroup') role = 'regroup';
    const escort = P && m.includes(P) && P.alive;
    if (escort) role = 'escort';
    if (role !== S.role) { S.role = role; S.since = st.t; S.phase = 0; }
    let wp;
    if (role === 'escort') wp = { id: 'esc', x: P.x, z: P.z, r: 7 };
    else if (role === 'regroup') { const f = frontOf(st, side, obj); wp = { id: 'rg' + f.id, x: f.x, z: f.z, r: 7 }; }
    else if (role === 'assault' || role === 'defend') wp = { id: (role[0]) + obj.id, x: obj.x, z: obj.z, r: obj.kind === 'capture' ? RING - 1 : obj.r + 7 };
    else if (role === 'overwatch' || role === 'hold') {
      const back = role === 'overwatch' ? 30 : 22, x = obj.x + Math.sin(toF) * back + Math.cos(toF) * lat * 12, z = obj.z + Math.cos(toF) * back - Math.sin(toF) * lat * 12;
      const [px, pz] = spotNear(st, x, z, obj); wp = { id: role[0] + obj.id + lat, x: px, z: pz, r: 4, hold: true };
    } else {   // flank (attackers) / counter (defenders): swing wide along the side lane, then close in
      const L = alive.find(u => u.lead) || alive[0];
      const x = obj.x + Math.cos(toF) * lat * 26 + Math.sin(toF) * (role === 'counter' ? 30 : 14), z = obj.z - Math.sin(toF) * lat * 26 + Math.cos(toF) * (role === 'counter' ? 30 : 14);
      const [px, pz] = pushOut(st.map, x, z, .6);
      if (S.phase === 0 && L && (Math.hypot(L.x - px, L.z - pz) < 10 || st.t - S.since > 28)) S.phase = 1;
      wp = S.phase === 0 ? { id: 'f' + obj.id + lat, x: px, z: pz, r: 5 } : { id: 'a' + obj.id, x: obj.x, z: obj.z, r: obj.kind === 'capture' ? RING - 1 : obj.r + 7 };
    }
    const push = PUSH[role] ?? 0;
    for (const u of m) { if (!u.ai) continue; u.wp = wp; u.post = null; u.bfRole = role; u.bfPush = role === 'defend' ? (d2(u, obj) > (wp.r + 4) ? .8 : 0) : (role === 'flank' || role === 'counter') && S.phase === 0 ? .8 : push; if (role === 'flank' || role === 'counter') u.role = u.lead ? 'lead' : 'flank'; }
  });
}
// a firing spot near (x, z): the closest nav node (nodes are always on walkable floor) with sight of the objective, 14-44 m
// from it; cached per objective + rounded spot (assignSquads runs every 3 s)
function spotNear(st, x, z, obj) {
  const nav = st.bf.nav, key = obj.id + ':' + Math.round(x / 4) + ':' + Math.round(z / 4), c = (st.bf.spots ||= new Map()).get(key); if (c) return c;
  let best = null, bd = Infinity;
  for (const n of nav?.N || []) { const d = Math.hypot(n.x - x, n.z - z), o = d2(n, obj); if (o < 14 || o > 44 || d >= bd || !los(st.map, n, obj)) continue; bd = d; best = [n.x, n.z]; }
  const out = best || pushOut(st.map, x, z, .6); st.bf.spots.set(key, out); return out;
}
// overwatch/hold squads at their spot face the objective so their view cone covers it (combat-core sees)
export function faceObjectives(st) {
  const objs = activeObjectives(st); if (!objs.length) return;
  for (const u of st.units) if (u.ai && u.alive && u.wp?.hold && !u.moving && u.target == null) { const o = objs.reduce((a, b) => d2(a, u) < d2(b, u) ? a : b); u.yaw = Math.atan2(o.x - u.x, -(o.z - u.z)); }
}
// ---------- nav: nodes connected by line of sight (≤ 44 m), all-pairs shortest paths (Floyd; ≤ ~80 nodes)
export function buildNav(map) {
  const N = (map.bf.nav || []).map(p => ({ x: p.x, z: p.z })), n = N.length, D = Array.from({ length: n }, () => new Float64Array(n).fill(Infinity));
  for (let i = 0; i < n; i++) { D[i][i] = 0; for (let j = i + 1; j < n; j++) { const d = d2(N[i], N[j]); if (d <= 44 && los(map, N[i], N[j]) && clearWalk(map, N[i], N[j])) D[i][j] = D[j][i] = d; } }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const a = D[i][k]; if (a === Infinity) continue; for (let j = 0; j < n; j++) { const b = a + D[k][j]; if (b < D[i][j]) D[i][j] = b; } }
  return { N, D };
}
// walkable straight line: line of sight plus no low cover (sandbags / barricades) across it
function clearWalk(map, a, b) {
  const x0 = Math.min(a.x, b.x) - 2, x1 = Math.max(a.x, b.x) + 2, z0 = Math.min(a.z, b.z) - 2, z1 = Math.max(a.z, b.z) + 2;
  for (const o of map.rocks) { if (!o.low) continue; const ox0 = Math.min(o.x, o.x2 ?? o.x), ox1 = Math.max(o.x, o.x2 ?? o.x), oz0 = Math.min(o.z, o.z2 ?? o.z), oz1 = Math.max(o.z, o.z2 ?? o.z);
    if (ox1 < x0 || ox0 > x1 || oz1 < z0 || oz0 > z1) continue; if (segDist(o, a, b) < o.r + .4) return false; }
  return true;
}
const segDist = (o, a, b) => Math.sqrt(segSeg2(a.x, a.z, b.x, b.z, o.x, o.z, o.x2 ?? o.x, o.z2 ?? o.z));
// route(u, goal): the goal itself when it is in sight, else the visible nav node on the shortest path to it (cached 0.8 s)
export function route(st, u, g) {
  const nav = st.bf?.nav; if (!nav || !nav.N.length) return g;
  const c = u.rt;
  if (c && c.gx === g.x && c.gz === g.z && st.t - c.t < .8) { if (c.to && d2(u, c.to) < 2) u.rt = null; else return c.to || g; }
  let to = null;
  if (!los(st.map, u, g) || !clearWalk(st.map, u, g)) {   // walls block sight; sandbags / wire / barricades only block walking
    const { N, D } = nav, ends = [];
    for (let j = 0; j < N.length; j++) { const d = d2(N[j], g); if (d < 46 && los(st.map, N[j], g) && clearWalk(st.map, N[j], g)) ends.push([j, d]); }
    let best = Infinity;
    for (let i = 0; i < N.length; i++) { const di = d2(u, N[i]); if (di < 2 || di > 46 || !los(st.map, u, N[i]) || !clearWalk(st.map, u, N[i])) continue;
      for (const [j, dj] of ends) { const s = di + D[i][j] + dj; if (s < best) { best = s; to = N[i]; } } }
  }
  u.rt = { gx: g.x, gz: g.z, t: st.t, to };
  return to || g;
}
// ---------- co-op snapshot (host → guests): stage, target health, strikes, timer, links
export function frontSnapshot(st) {
  const bf = st.bf; if (!bf) return null;
  return { s: bf.stage, e: +bf.tEnd.toFixed(1), a: bf.air ? 1 : 0, c: bf.cut ? 1 : 0, l: linkStr(bf.link), h: [...bf.targets.values()].map(t => Math.round(t.hp)),
    k: bf.strikes.slice(0, 4).map(s => [s.id, +s.x.toFixed(1), +s.z.toFixed(1), +(s.at - st.t).toFixed(1)]),
    ...(st.over?.why === 'phase' ? { x: { next: st.over.next, stage: st.over.stage, air: !!st.over.air } } : {}) };   // the phase break, so guests follow
}
export function applyFrontSnapshot(st, s) {
  const bf = st.bf; if (!bf || !s || typeof s !== 'object') return;
  if (Number.isInteger(s.s) && s.s !== bf.stage && s.s >= 0 && s.s < bf.stages.length) beginStage(st, s.s);
  bf.tEnd = +s.e || bf.tEnd; bf.air = !!s.a; if (s.c && !bf.cut) { bf.cut = true; }
  if (Array.isArray(s.h)) [...bf.targets.values()].forEach((t, i) => { const h = +s.h[i]; if (!Number.isFinite(h)) return; if (h < t.hp) t.dmgT = st.t; t.hp = Math.max(0, Math.min(t.max, h)); if (t.hp <= 0 && !t.dead) { t.dead = true; dropSolid(st, t); bf.fx.push({ k: 'wreck', x: t.x, z: t.z, t: st.t, r: t.r }); } });
  if (s.x && ['invasion', 'ground'].includes(s.x.next) && st.over?.why !== 'phase') st.over = { win: 'p', why: 'phase', next: s.x.next, stage: Math.max(0, Math.min(3, s.x.stage | 0)), air: !!s.x.air, t: st.t };
  if (Array.isArray(s.k)) { const have = new Set(bf.strikes.map(x => x.id)); for (const [id, x, z, left] of s.k.slice(0, 4)) if (!have.has(id)) bf.strikes.push({ id, x: +x, z: +z, at: st.t + Math.max(0, +left || 0), who: 'fleet', ghost: true }); }
}
// guests only draw strikes (the host applies the damage)
export function tickGuestStrikes(st) { const bf = st.bf; if (!bf) return; for (let i = bf.strikes.length - 1; i >= 0; i--) { const s = bf.strikes[i]; if (st.t < s.at) continue; bf.strikes.splice(i, 1); bf.fx.push({ k: 'strike', x: s.x, z: s.z, t: st.t }); (st.booms ||= []).push({ x: s.x, z: s.z, t: st.t, strike: true }); } }
// ---------- HUD text (compact: one line on phones)
export function objectiveText(st, short = false) {
  const bf = st.bf, s = stageOf(st); if (!s) return '';
  const objs = activeObjectives(st), left = Math.max(0, Math.ceil(bf.tEnd - st.t)), clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const parts = objs.map(o => o.kind === 'capture' ? `${short ? '' : 'Take '}${o.post} ${Math.round(Math.max(0, o.prog) * 100)}%` : `${short ? o.name.split(' ').pop() : o.name} ${Math.round(o.hp / o.max * 100)}%`);
  return `◆ ${bf.stage + 1}/${bf.stages.length} ${s.name}${parts.length ? ' · ' + parts.join(' · ') : ''} · ${clock}`;
}
export const ticketText = n => n >= BF.INF - 500 ? '∞' : String(n);
