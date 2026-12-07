// Thornback Deep runtime: builds the ravine dungeon (rules + layout in ravine-deep.mjs), its door on the ravine floor, the
// Mother's cult (realistic folk bodies via vale-gear.js dressFolk, the vale's Quaternius spider) and the Herald boss fight.
// Created lazily by game.js enterVale after Dawnmere 2 (vale-mmo.js); ?dungeon=0 = never created.
// Perf rules: no lights are added (the hero's existing `fill` PointLight becomes a carried lantern while inside), the whole
// dungeon is ONE merged stone mesh + one glow mesh + a handful of moving parts (gates, lever, braziers, chest, decals); every
// program (stone, iron, glow, decals, each foe kind's body + gear) is compiled with G.compileFor on the first entry while all
// of it is visible, so nothing links mid-fight. While inside, the vale's root, sky, water and grass are hidden; the vale keeps
// streaming round the door (game.js passes `anchor`), and the dungeon is >2 km away from anything in the vale.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as D from './ravine-deep.mjs';
import { Enemy, ATK } from './actors.js';
import { Critter } from './undead.js';
import { dressFolk } from './vale-gear.js';
import * as MAP from './ruin-map.mjs';
import { ON as STORY } from './vale-story.mjs';

const C = h => new THREE.Color(h);
function paint(g, col, jitter = 0, seed = 1) {   // vertex colours (with a little per-vertex variation for stone)
  g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), c = C(col), p = g.attributes.position;
  for (let i = 0; i < n; i++) { const h = jitter ? (Math.sin(p.getX(i) * 12.9898 + p.getY(i) * 78.233 + p.getZ(i) * 37.719 + seed) * 43758.5453 % 1 + 1) % 1 : .5, k = 1 + (h - .5) * jitter; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g;
}
const at = (g, x, y, z, ry = 0, rx = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); return g; };
const STONE = 0x5c574e, STONE_D = 0x433e38, FLOOR_C = 0x4a463e, MOSS = 0x3a4a2a, THORN = 0x2c3a1c, SILK = 0xb8c0a8, WOOD = 0x3a2616, WAX = 0x3a8a2a;

// wall pieces round every room, with openings where another room or corridor touches the edge
function wallSegments() {
  const out = [];
  for (const R of D.ROOMS) {
    const edges = [{ ax: 'x', at: R.z0, a: R.x0, b: R.x1, out: -1 }, { ax: 'x', at: R.z1, a: R.x0, b: R.x1, out: 1 }, { ax: 'z', at: R.x0, a: R.z0, b: R.z1, out: -1 }, { ax: 'z', at: R.x1, a: R.z0, b: R.z1, out: 1 }];
    for (const E of edges) {
      let segs = [[E.a, E.b]];
      for (const Q of D.ROOMS) { if (Q === R) continue; const on = E.ax === 'x' ? (Q.z0 <= E.at && Q.z1 >= E.at) : (Q.x0 <= E.at && Q.x1 >= E.at); if (!on) continue;
        const lo = E.ax === 'x' ? Q.x0 : Q.z0, hi = E.ax === 'x' ? Q.x1 : Q.z1; if (hi - lo <= 0) continue;
        // only openings where Q actually continues beyond this edge (it is not just a room sharing the same line inside R)
        const inside = E.ax === 'x' ? (E.out > 0 ? Q.z1 > E.at : Q.z0 < E.at) : (E.out > 0 ? Q.x1 > E.at : Q.x0 < E.at); if (!inside) continue;
        segs = segs.flatMap(([s0, s1]) => { const a = Math.max(s0, lo), b = Math.min(s1, hi); if (b <= a) return [[s0, s1]]; const r = []; if (a > s0) r.push([s0, a]); if (s1 > b) r.push([b, s1]); return r; }); }
      for (const [s0, s1] of segs) if (s1 - s0 > .05) out.push({ ax: E.ax, at: E.at, a: s0, b: s1, out: E.out });
    }
  }
  return out;
}

export function createDeep(ctx) {
  const { G, scene, camera, cam, UI, R, Deeds, persist, gainXp, fill, hurtPlayer, sfx, inCombat } = ctx;
  if (!D.ON) return null;
  const V2 = G.vale, lite = G.tier === 'low';
  Object.assign(ATK, D.ATK);   // the cult's attacks join the shared attack table (new keys only)
  const S = { inside: false, busy: false, built: false, warm: false, group: null, foes: [], adds: [], boss: null, fight: false, bossDead: false, chestOpen: false, T: {}, decals: [], live: [], seed: 0, userDist: null, lastDist: null };
  const st = () => G.save.deep || (G.save.deep = D.cleanDeep(null));
  const gst = () => ({ lever: st().lever, fight: S.fight });
  const W = (lx, lz) => D.toWorld(lx, lz);
  const say = (m, c) => UI.msg(m, c);

  // ---- the vale's height / walk / collide know the dungeon (box test first, so the vale itself is untouched)
  const baseH = V2.heightAt, baseW = V2.walkable, baseC = V2.collide;
  V2.heightAt = (x, z) => D.inBox(x, z) ? D.FLOOR : baseH(x, z);
  V2.walkable = (x, z) => D.inBox(x, z) ? D.walkable(x, z, gst()) : baseW(x, z);
  V2.collide = (x, z, r, ox, oz) => D.inBox(ox, oz) ? D.collide(x, z, r, ox, oz, gst()) : baseC(x, z, r, ox, oz);
  // ---- actors for the cult (Enemy asks G.mmActor first)
  const prevActor = G.mmActor;
  function actor(k) {
    const Rs = D.ROSTER[k]; if (!Rs) return prevActor ? prevActor(k) : null;
    if (Rs.model === 'folk') { if (!G.folk) return null; return dressFolk(G.folk, G.arsenal, Rs, S.seed = (S.seed || 0) + 1); }
    if (!G.critters || !G.critters[Rs.model]) return null; const c = new Critter(G.critters, Rs.model); c.root.scale.setScalar(Rs.size); for (const m of c.mats) if (m.color) m.color.lerp(C(Rs.tint), .5); return c;
  }
  G.mmActor = actor;

  // ---- materials
  const stoneM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 });
  const ironM = new THREE.MeshStandardMaterial({ color: 0x2e2c2a, roughness: .55, metalness: .4 });
  const woodM = new THREE.MeshStandardMaterial({ color: 0x4a301a, roughness: .9 });
  const glowM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const flameM = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x6a3a1a, toneMapped: false }));
  const decM = () => new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const mats = [stoneM, ironM, woodM, glowM, ...flameM];

  // ---- the door on the ravine floor (in the vale)
  const door = new THREE.Group(); door.name = 'deep-door';
  { const E = D.ENTRANCE, y = baseH(E.x, E.z); const g = [];
    for (const s of [-1, 1]) g.push(paint(at(new THREE.BoxGeometry(.7, 3.4, .9), s * 1.55, 1.7, 0), STONE, .25, s));
    g.push(paint(at(new THREE.BoxGeometry(3.9, .7, 1), 0, 3.6, 0), STONE_D, .25), paint(at(new THREE.BoxGeometry(4.6, .3, 2.6), 0, .15, .6), STONE_D, .2));
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI; g.push(paint(at(new THREE.ConeGeometry(.07, .7, 5), Math.cos(a) * 2.1, 2.2 + Math.sin(a) * 1.9, -.1, 0, 0, -a + Math.PI / 2), THORN)); }
    const frame = new THREE.Mesh(mergeGeometries(g, false), stoneM); for (const x of g) x.dispose(); door.add(frame);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, .18), woodM); leaf.position.set(0, 1.6, .05); door.add(leaf);
    const seals = []; for (const [sx, sy] of [[-.5, 2.1], [.5, 2.1], [0, 1.3]]) seals.push(paint(at(new THREE.CylinderGeometry(.16, .16, .05, 10), sx, sy, .16, 0, Math.PI / 2), WAX));
    const sealM = new THREE.Mesh(mergeGeometries(seals, false), glowM); door.add(sealM); for (const x of seals) x.dispose();
    door.position.set(E.x, y, E.z); door.rotation.y = E.yaw;   /* the face (seals) toward the ravine floor, where you stand */ V2.root.add(door); }

  // ---- the dungeon (built on the first entry)
  function build() {
    if (S.built) return; const g = [], glow = [], root = new THREE.Group(); root.name = 'thornback-deep'; root.position.set(D.ORIGIN.x, D.FLOOR, D.ORIGIN.z);
    let k = 0; const rnd = () => { k++; return (Math.sin(k * 91.7 + 13.1) * 43758.5453 % 1 + 1) % 1; };
    for (const Rm of D.ROOMS) { const w = Rm.x1 - Rm.x0, d = Rm.z1 - Rm.z0; g.push(paint(at(new THREE.BoxGeometry(w + .02, .3, d + .02), (Rm.x0 + Rm.x1) / 2, -.15, (Rm.z0 + Rm.z1) / 2), FLOOR_C, .35, k++));
      // moss + rubble patches on the floor
      for (let i = 0; i < Math.ceil(w * d / 60); i++) { const x = Rm.x0 + .8 + rnd() * (w - 1.6), z = Rm.z0 + .8 + rnd() * (d - 1.6); g.push(paint(at(new THREE.CylinderGeometry(.4 + rnd() * .9, .6 + rnd(), .04, 7), x, .02, z), MOSS, .4, i)); if (rnd() < .5) g.push(paint(at(new THREE.DodecahedronGeometry(.15 + rnd() * .2, 0), x + .7, .1, z - .4, rnd() * 3), STONE, .3, i)); } }
    const H = 4.6;
    for (const sgm of wallSegments()) { const len = sgm.b - sgm.a, mid = (sgm.a + sgm.b) / 2, th = .7, x = sgm.ax === 'x' ? mid : sgm.at + sgm.out * th / 2, z = sgm.ax === 'x' ? sgm.at + sgm.out * th / 2 : mid;
      g.push(paint(at(new THREE.BoxGeometry(sgm.ax === 'x' ? len + th * 2 : th, H, sgm.ax === 'x' ? th : len + th * 2), x, H / 2, z), STONE, .3, k++));
      // thorn vines and silk hanging on the walls
      for (let t = 1.2; t < len - .6; t += 2.6 + rnd() * 2) { const a = sgm.a + t, vx = sgm.ax === 'x' ? a : sgm.at, vz = sgm.ax === 'x' ? sgm.at : a, ry = sgm.ax === 'x' ? 0 : Math.PI / 2;
        const vine = paint(at(new THREE.CylinderGeometry(.05, .08, 2.6 + rnd() * 1.4, 5), vx, 1.8, vz, ry, 0, (rnd() - .5) * .7), THORN); g.push(vine);
        for (let j = 0; j < 3; j++) { const ox = sgm.ax === 'x' ? 0 : -sgm.out * .12, oz = sgm.ax === 'x' ? -sgm.out * .12 : 0; g.push(paint(at(new THREE.ConeGeometry(.04, .22, 4), vx + ox, .9 + j * .8 + rnd() * .3, vz + oz, 0, sgm.ax === 'x' ? -sgm.out * 1.4 : 0, sgm.ax === 'x' ? 0 : sgm.out * 1.4), THORN)); }
        if (rnd() < .35) g.push(paint(at(new THREE.PlaneGeometry(1.4, 1.1), vx - (sgm.ax === 'x' ? 0 : sgm.out * .05), 3.4, vz - (sgm.ax === 'x' ? sgm.out * .05 : 0), ry + (sgm.out < 0 ? 0 : Math.PI)), SILK, .3)); } }
    for (const p of D.PILLARS) { g.push(paint(at(new THREE.CylinderGeometry(p.r * .9, p.r, H, 7), p.x, H / 2, p.z), STONE_D, .3, k++)); g.push(paint(at(new THREE.CylinderGeometry(.06, .09, H * .9, 5), p.x + p.r * .9, H * .45, p.z, 0, 0, .25), THORN)); }
    // stair (the way back up) on the south wall: steps rising into a shaft of daylight
    for (let i = 0; i < 6; i++) g.push(paint(at(new THREE.BoxGeometry(3.2, .3 + i * .3, .6), 0, (.3 + i * .3) / 2, -.1 - i * .55 + 0), STONE, .25, i));
    glow.push(paint(at(new THREE.PlaneGeometry(2.6, 5), 0, 2.6, -2.9), 0x5a6a7a));
    // the Mother's altar: dais, thorn crown and a green heart-crystal
    g.push(paint(at(new THREE.BoxGeometry(9, .6, 5), 0, .3, 103), STONE_D, .25), paint(at(new THREE.BoxGeometry(6, .6, 3), 0, .9, 104), STONE, .25));
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; g.push(paint(at(new THREE.ConeGeometry(.12, 2.4 + rnd() * 1.6, 5), Math.cos(a) * 2.4, 2.1, 104.5 + Math.sin(a) * 1.2, 0, Math.sin(a) * .35, -Math.cos(a) * .35), THORN)); }
    glow.push(paint(at(new THREE.OctahedronGeometry(.55, 0), 0, 2.4, 104.5), 0x4aff6a));
    // braziers (bowls) + wall sconces (glow) along the way
    for (const id of ['cp1', 'cp2']) { const B = D.SPOTS[id]; g.push(paint(at(new THREE.CylinderGeometry(.45, .2, .5, 8), B.x, 1.05, B.z), 0x2a2622), paint(at(new THREE.CylinderGeometry(.08, .12, .8, 6), B.x, .4, B.z), 0x2a2622)); }
    for (const [x, z] of [[-3.3, 8], [3.3, 8], [-9.3, 30], [9.3, 40], [-31.3, 32], [-31.3, 40], [-9.3, 62], [9.3, 66], [-14.3, 92], [14.3, 92]]) { glow.push(paint(at(new THREE.ConeGeometry(.12, .34, 6), x, 2.6, z), 0xffa040)); g.push(paint(at(new THREE.BoxGeometry(.25, .12, .25), x, 2.38, z), 0x2a2622)); }
    // lever base in the crypt
    g.push(paint(at(new THREE.BoxGeometry(.9, .5, .9), D.SPOTS.lever.x, .25, D.SPOTS.lever.z), STONE_D, .2));
    const stone = new THREE.Mesh(mergeGeometries(g, false), stoneM); stone.name = 'deep-stone'; stone.receiveShadow = G.tier === 'high'; root.add(stone);
    const glowMesh = new THREE.Mesh(mergeGeometries(glow, false), glowM); glowMesh.name = 'deep-glow'; root.add(glowMesh); for (const x of g.concat(glow)) x.dispose();
    // moving parts
    const bars = (w) => { const b = []; for (let x = -w / 2 + .15; x <= w / 2; x += .4) b.push(at(new THREE.BoxGeometry(.08, 4.2, .08), x, 2.1, 0)); b.push(at(new THREE.BoxGeometry(w, .12, .1), 0, 3.9, 0), at(new THREE.BoxGeometry(w, .12, .1), 0, 1.4, 0)); for (const x of b) for (const kk of Object.keys(x.attributes)) if (!['position', 'normal'].includes(kk)) x.deleteAttribute(kk); const m = mergeGeometries(b, false); for (const x of b) x.dispose(); return m; };
    S.gates = {}; for (const [id, Gt] of Object.entries(D.GATES)) { const m = new THREE.Mesh(bars(Gt.x1 - Gt.x0 + .2), ironM); m.position.set(0, 0, (Gt.z0 + Gt.z1) / 2); m.name = 'deep-gate-' + id; root.add(m); S.gates[id] = m; }
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 1.1, 6).translate(0, .55, 0), ironM); lever.position.set(D.SPOTS.lever.x, .5, D.SPOTS.lever.z); lever.rotation.x = -.7; root.add(lever); S.lever = lever;
    S.flames = ['cp1', 'cp2'].map((id, i) => { const B = D.SPOTS[id], f = new THREE.Mesh(new THREE.ConeGeometry(.3, .9, 7).translate(0, .45, 0), flameM[i]); f.position.set(B.x, 1.3, B.z); root.add(f); return f; });
    const chest = new THREE.Group(); chest.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, .7, .8).translate(0, .35, 0), woodM)); const lid = new THREE.Mesh(new THREE.BoxGeometry(1.24, .22, .84).translate(0, .11, .42), ironM); lid.position.set(0, .7, -.42); chest.add(lid); chest.position.set(D.SPOTS.chest.x, .6, D.SPOTS.chest.z); root.add(chest); S.chest = chest; S.lid = lid;
    const upG = paint(at(new THREE.PlaneGeometry(1.8, 5.5), 0, 2.75, 0), 0x6a7a8a), up = new THREE.Mesh(upG, glowM); up.position.set(D.SPOTS.up.x, 0, D.SPOTS.up.z + 2.2); root.add(up); S.up = up;
    // telegraph decals (pool): a strip, four discs + rims, a melee cone
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), decM()); strip.name = 'deep-strip';
    const discs = [0, 1, 2, 3].map(() => { const g2 = new THREE.Group(), f = new THREE.Mesh(new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2), decM()), r = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 36).rotateX(-Math.PI / 2), decM()); g2.add(f, r); g2.userData = { f, r }; return g2; });
    const cone = new THREE.Mesh(new THREE.CircleGeometry(1, 20, -Math.PI / 2 - .6, 1.2).rotateX(-Math.PI / 2), decM()); cone.name = 'deep-cone';
    S.dec = { strip, discs, cone }; for (const o of [strip, cone, ...discs]) { o.renderOrder = 3; root.add(o); }
    root.traverse(o => { if (o.isMesh && o.material && o.material.transparent) mats.includes(o.material) || mats.push(o.material); });
    S.group = root; scene.add(root); S.built = true; root.visible = false; syncProps(true);
  }
  function syncProps(now) {
    if (!S.built) return; const s = st();
    for (const [id, m] of Object.entries(S.gates)) { const want = D.gateClosed(id, gst()) ? 0 : 3.9; m.position.y = now ? want : m.position.y + (want - m.position.y) * .12; }
    S.lever.rotation.x = s.lever ? .7 : -.7;
    S.flames.forEach((f, i) => { const lit = s.cp > i; f.material.color.set(lit ? 0xffa040 : 0x3a2010); f.scale.setScalar(lit ? 1 : .35); });
    S.chest.visible = S.bossDead; S.lid.rotation.x = S.chestOpen ? -1.6 : 0; S.up.visible = S.bossDead;
  }
  // ---- warm every program once: dungeon + one of each foe + every decal, all visible
  async function warm() {
    if (S.warm) return; const tmp = []; for (const k of D.KINDS) { const a = actor(k); if (a) { a.root.position.set(0, -30, 0); S.group.add(a.root); tmp.push(a); } }
    const vis = []; S.group.traverse(o => { if (!o.visible) { vis.push(o); o.visible = true; } }); for (const o of [S.dec.strip, S.dec.cone, ...S.dec.discs.flatMap(d => [d.userData.f, d.userData.r])]) o.material.opacity = .5;
    S.group.visible = true; try { if (G.compileFor) await G.compileFor(S.group, camera, scene); } catch (e) { }
    for (const o of vis) o.visible = false; S.group.visible = S.inside; for (const a of tmp) { S.group.remove(a.root); a.dispose(); } hideDecals(); S.warm = true; syncProps(true);
  }
  function hideDecals() { const d = S.dec; if (!d) return; d.strip.visible = false; d.cone.visible = false; for (const g2 of d.discs) g2.visible = false; S.live = []; }

  // ---- foes
  function spawn(kind, lx, lz, extra = {}) {
    const [x, z] = W(lx, lz), H = G.save.hero, Rs = D.ROSTER[kind], lvl = D.lvlFor(kind, H.lvl), stt = { ...R.enemyStats(kind, lvl), lvl };
    const e = new Enemy(G, { k: kind, x: x / MAP.TILE, z: z / MAP.TILE }, stt); e.x = x; e.z = z; e.y = D.FLOOR; e.state = 'idle'; e.home = 'deep'; e.ring = D.DEEP_RING; e.hx = x; e.hz = z;
    e.aggroR = Rs.aggroR; e.leash = Rs.leash; e.yaw = extra.yaw != null ? extra.yaw : Math.PI; e.pack = extra.pack || null; if (G.mm && G.mm.AI) e.mm = G.mm.AI;
    if (kind === 'lurker') e.think = function (dt, d) { return this.critterThink(dt, d, 'lurker'); };
    if (kind === 'herald') { e.think = heraldThink; e.elite = { named: true, title: stt.n }; e.mm = null; /* never leashes: the arena gate holds the fight, a death resets it */ e.aggroR = 13; e.ph = 1; const ring = new THREE.Mesh(new THREE.RingGeometry(.8, .95, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7aff4a, transparent: true, opacity: .7, depthWrite: false })); ring.position.y = .06; e.a.root.add(ring); }
    e.a.root.position.set(x, D.FLOOR, z); G.enemies.push(e); S.foes.push(e); return e;
  }
  function spawnAll() {
    for (const P of D.packsFor(st().cp)) for (const [k, x, z] of P.foes) spawn(k, x, z, { pack: P.id });
    S.boss = spawn('herald', D.SPOTS.boss.x, D.SPOTS.boss.z, { yaw: D.SPOTS.boss.yaw }); S.bossDead = false; S.chestOpen = false;
  }
  function despawn() { for (const e of S.foes) { const i = G.enemies.indexOf(e); if (i >= 0) G.enemies.splice(i, 1); e.dispose(); } S.foes = []; S.adds = []; S.boss = null; if (G.worldBoss && G.worldBoss.home === 'deep') G.worldBoss = null; }

  // ---- the Herald
  function heraldThink(dt, d) {
    const P = G.player, ph = D.phaseOf(this.hp / this.max);
    if (ph !== this.ph) { this.ph = ph; S.T = D.phaseTimers(ph); const Ph = D.PHASES[ph - 1]; UI.banner(Ph.n, Ph.b); sfx('roar', this);
      if (ph === 3 && !this.enraged) { this.enraged = true; this.st = { ...this.st, dmg: this.st.dmg * D.ENRAGE.dmg, spd: this.st.spd * D.ENRAGE.spd }; } }
    D.tickTimers(S.T, dt);
    const sp = P.alive ? D.nextSpecial(ph, S.T, { adds: S.adds.filter(a => a.alive).length, d }) : null;
    if (sp && this.cd <= .4) { S.T[sp] = D.resetTimer(ph, sp); return special(this, sp); }
    const reach = this.st.reach || 3; const opts = ATK.herald;
    if (d < reach && this.cd <= 0) { const atk = d < 2.4 && Math.random() < .35 ? opts[2] : opts[Math.random() < .55 ? 0 : 1]; this.startAttack(atk); if (this.enraged) this.cd = 0; showCone(this, atk); return; }
    if (d > reach * .8) { this.moveToward(P.x, P.z, dt, this.st.spd * (d > 6 ? 1.1 : .9)); if (this.a.curName !== 'Running_A' && this.a.curName !== 'Walking_A') this.a.play(d > 5 ? 'Running_A' : 'Walking_A'); }
    else { this.faceTo(P.x, P.z, dt, 5); if (this.a.curName !== '2H_Melee_Idle') this.a.play('2H_Melee_Idle'); }
    this.place(dt);
  }
  function special(e, kind) {
    const P = G.player, SP = D.SPECIAL[kind], fast = e.enraged ? .85 : 1;
    e.state = 'cast'; e.t = 0; e.castDone = true; e.castKind = kind; e.castLen = e.a.play(kind === 'summon' ? 'Spellcast_Summon' : 'Spellcast_Raise', { once: true, speed: 1.1, fade: .1 }) || 1.2; e.castAt = 0;
    if (kind === 'line') { const yaw = Math.atan2(P.x - e.x, P.z - e.z); e.yaw = yaw; addDecal({ kind, x: e.x, z: e.z, yaw, len: SP.len, w: SP.w, at: SP.wind * fast, dmg: e.st.dmg * SP.m, e }); }
    if (kind === 'snare') for (const [x, z] of D.snareSpots(P.x, P.z, P.vx || 0, P.vz || 0)) addDecal({ kind, x, z, r: SP.r, at: SP.wind * fast, dmg: e.st.dmg * SP.m, e });
    if (kind === 'nova') addDecal({ kind, x: e.x, z: e.z, r: SP.r, at: SP.wind * fast, dmg: e.st.dmg * SP.m, e });
    if (kind === 'summon') { for (const sx of [-1, 1]) { const a = spawn('zealot', sx * 9, 85, { pack: 'adds' }); a.state = 'chase'; a.aggro = true; a.aggroR = 40; a.leash = 60; S.adds.push(a); } say('Zealots pour from the alcoves!', 'b'); }
    e.castLen = Math.max(e.castLen, kind === 'summon' ? 1 : SP.wind * fast * .9); sfx(kind === 'summon' ? 'bones' : 'ring', e);
  }
  function addDecal(o) {
    const d = S.dec; let m = null;
    if (o.kind === 'line') { m = d.strip; m.position.set(o.x - D.ORIGIN.x, .07, o.z - D.ORIGIN.z); m.rotation.y = o.yaw; m.scale.set(o.w, 1, o.len); m.material.color.set(0xff4a1a); }
    else { m = d.discs.find(g2 => !g2.visible); if (!m) return; m.position.set(o.x - D.ORIGIN.x, .08, o.z - D.ORIGIN.z); m.scale.setScalar(o.r); for (const mm of [m.userData.f, m.userData.r]) mm.material.color.set(o.kind === 'nova' ? 0xff2a10 : 0x7aff4a); }
    m.visible = true; S.live.push({ ...o, m, t: 0, done: false });
  }
  function showCone(e, atk) { const c = S.dec.cone; c.position.set(e.x - D.ORIGIN.x, .07, e.z - D.ORIGIN.z); c.rotation.y = e.yaw; c.scale.setScalar(atk.reach); c.visible = true; S.live.push({ kind: 'cone', m: c, e, t: 0, at: atk.wind / (e.atkSpd || 1), done: true }); }
  function updateDecals(dt) {
    const P = G.player;
    for (let i = S.live.length - 1; i >= 0; i--) { const L = S.live[i]; L.t += dt; const k = Math.min(1, L.t / Math.max(.05, L.at));
      if (L.kind === 'cone') { L.m.material.opacity = .15 + .4 * k; if (L.e && L.e.alive) { L.m.position.set(L.e.x - D.ORIGIN.x, .07, L.e.z - D.ORIGIN.z); L.m.rotation.y = L.e.yaw; } }
      else if (L.kind === 'line') L.m.material.opacity = .14 + .45 * k * (.75 + .25 * Math.sin(L.t * 26));
      else { L.m.userData.f.material.opacity = .1 + .3 * k; L.m.userData.r.material.opacity = .55 + .35 * Math.sin(L.t * 24); L.m.userData.f.scale.setScalar(Math.max(.05, k)); }
      if (!L.done && L.t >= L.at) { L.done = true; const hit = L.kind === 'line' ? D.inLine(P.x, P.z, L.x, L.z, L.yaw, L.len, L.w) : D.inRing(P.x, P.z, L.x, L.z, L.r);
        if (hit && P.alive && S.fight) { if (P.iframe) UI.num({ x: P.x, y: 2, z: P.z }, 'Dodged', 'blk'); else hurtPlayer(L.dmg, { x: L.x, z: L.z }, L.kind === 'nova' ? 1.6 : 1.2, 'ground'); }
        if (L.kind !== 'cone') { if (L.kind === 'line') L.m.material.color.set(0xffd080); else L.m.userData.f.material.color.set(0xffe0a0); } }
      if (L.t > L.at + .35 || (L.kind === 'cone' && L.e && (!L.e.alive || L.e.state !== 'attack'))) { L.m.visible = false; S.live.splice(i, 1); } }
  }

  // ---- entering / leaving
  let fadeEl = null; const fade = on => { if (!fadeEl) { fadeEl = document.getElementById('valeFade') || document.createElement('div'); if (!fadeEl.id) { fadeEl.id = 'valeFade'; document.body.appendChild(fadeEl); } } fadeEl.classList.toggle('on', on); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function hideExterior(on) { V2.root.visible = !on; if (V2.sky) V2.sky.visible = !on; if (V2.water) V2.water.visible = !on; if (V2.dress && V2.dress.grp) V2.dress.grp.visible = !on; if (G.loreRoot) G.loreRoot.visible = !on; if (S.group) S.group.visible = on; }
  function place(spot) { const P = G.player, [x, z] = spot.lx != null ? W(spot.lx, spot.lz) : [spot.x, spot.z]; P.x = x; P.z = z; P.y = V2.heightAt(x, z); P.vx = P.vz = 0; P.yaw = spot.yaw || 0; cam.yaw = P.yaw; cam.pitch = .22; G.camInit = false; P.state = 'move'; if (P.actor) { P.actor.root.position.set(P.x, P.y, P.z); P.actor.root.rotation.y = P.yaw; } }
  async function enter(opts = {}) {
    if (S.inside || S.busy) return false;
    if (!opts.force && inCombat()) { say('Not with foes at your back.'); return false; }
    if (!D.canEnter(G.save, STORY)) { say('The door is sealed with green wax pressed with thorns. Captain Isolde Varn at Greywatch may know what lies below.', 'b'); sfx('pedoff'); return false; }
    S.busy = true; fade(true); if (!opts.instant) await wait(380);
    try { build(); await warm(); } catch (e) { console.warn('Thornback Deep build', e); }
    S.inside = true; S.fight = false; hideExterior(true); despawn(); spawnAll(); hideDecals(); syncProps(true);
    const s = st(), sp = D.entrySpot(s.cp); place({ lx: sp.x, lz: sp.z, yaw: sp.yaw });
    S.userDist = cam.dist; S.lastDist = cam.dist; fill.distance = 16;
    UI.banner('Thornback Deep', s.cp ? 'You return to the last kindled brazier' : 'Below the ravine, the Mother\u2019s faithful keep her altar'); sfx('gate', G.player);
    persist(); S.busy = false; requestAnimationFrame(() => fade(false)); return true;
  }
  async function leave(why = 'stair', opts = {}) {
    if (!S.inside || S.busy) return false; S.busy = true; fade(true); if (!opts.instant) await wait(380);
    S.inside = false; S.fight = false; despawn(); hideDecals(); hideExterior(false); fill.intensity = 0; fill.distance = 9; if (S.userDist) cam.dist = S.userDist;
    const o = D.ENTRANCE.out; place({ x: o.x, z: o.z, yaw: o.yaw }); if (V2.stream) V2.stream.setCenter(o.x, o.z);
    UI.banner('Thornback Ravine', why === 'up' ? 'You climb out into the light' : 'The road lies open'); persist(); S.busy = false; requestAnimationFrame(() => fade(false)); return true;
  }
  // death inside: rise at the last kindled brazier; the Herald and the halls recover
  function respawn() {
    const s = st(), sp = D.entrySpot(s.cp); S.fight = false; hideDecals(); for (const a of S.adds) { const i = G.enemies.indexOf(a); if (i >= 0) G.enemies.splice(i, 1); const j = S.foes.indexOf(a); if (j >= 0) S.foes.splice(j, 1); a.dispose(); } S.adds = [];
    for (const e of S.foes) if (e.alive) { e.hp = e.max; e.state = 'idle'; e.aggro = false; e.atk = null; e.x = e.hx; e.z = e.hz; e.poise = e.st.poise; if (e === S.boss) { e.ph = 1; e.enraged = false; e.st = { ...R.enemyStats('herald', e.st.lvl), lvl: e.st.lvl }; e.yaw = D.SPOTS.boss.yaw; } e.a.play(e === S.boss ? '2H_Melee_Idle' : 'Idle'); }
    G.worldBoss = null; place({ lx: sp.x, lz: sp.z, yaw: sp.yaw }); syncProps(true);
    say(s.cp ? 'You rise again by the brazier. The Deep has healed its own.' : 'You wake at the foot of the stair. The Deep has healed its own.');
  }
  function onKill(e) {
    if (e.home !== 'deep') return; const s = st();
    if (G.mm && G.mm.state && G.mm.state.town) G.mm.state.town.onKill(e);   // story steps ('deep': the Herald drops her sigil)
    if (e.pack && e.pack !== 'adds' && !S.foes.some(m => m !== e && m.alive && m.pack === e.pack)) { const n = { hall: 'Silk Hall', crypt: 'The Lever Crypt', gallery: 'Thorn Gallery', altar: 'The altar guard' }[e.pack]; if (n) say(`${n}: cleared.`, 'b'); }
    if (e === S.boss) { S.bossDead = true; S.fight = false; G.worldBoss = null; for (const a of S.adds) if (a.alive) a.die(); hideDecals(); D.cleared(s); Deeds.tally(G.save, 'camp');
      UI.banner('The Herald falls', 'Thornback Deep is quiet · a way up opens behind the altar'); sfx('quest'); syncProps(false); }
    persist();
  }
  function use(it) {
    if (it.kind === 'deep-door') { enter(); return true; }
    if (it.kind === 'deep-exit') { leave('stair'); return true; }
    if (it.kind === 'deep-up') { leave('up'); return true; }
    if (it.kind === 'deep-lever') { if (D.pullLever(st())) { sfx('unlock', G.player); UI.banner('The Briar Gate rises', 'Somewhere north, iron grinds on stone'); persist(); } return true; }
    if (it.kind === 'deep-cp') { if (D.kindle(st(), it.n)) { sfx('ped', G.player); UI.banner('Brazier kindled', 'If you fall, you will rise here'); const P = G.player, S2 = G.stats; P.hp = Math.max(P.hp, S2.hp * .6); persist(); } return true; }
    if (it.kind === 'deep-chest') { if (S.chestOpen || !S.bossDead) return true; S.chestOpen = true; syncProps(false); const L = D.chestLoot(); R.rollItems(L.items, { ring: D.DEEP_RING, bonus: D.CHEST.bonus }); const H = G.save.hero; H.gold += L.gold; for (const [id, q, inst] of L.items) R.addItem(H, id, q, inst || null); sfx('chest', G.player); sfx('coins', G.player);
      document.exitPointerLock && document.exitPointerLock(); UI.loot('The Herald\u2019s coffer', L, () => { UI.msg(`Took ${L.gold} gold and ${L.items.map(([i, q, x]) => R.itemName(i, x) + (q > 1 ? ' \u00d7' + q : '')).join(', ')}.`, 'g'); persist(); }); return true; }
    return false;
  }
  const where = (lx, lz) => { const [x, z] = W(lx, lz); return { x, z }; };
  const items = [
    { kind: 'deep-door', id: 'deep-door', x: D.ENTRANCE.x, z: D.ENTRANCE.z, r: D.ENTRANCE.r, verb: 'Enter', label: 'Thornback Deep', when: () => !S.inside && !S.busy },
    { kind: 'deep-exit', id: 'deep-exit', ...where(D.SPOTS.exit.x, D.SPOTS.exit.z), r: D.SPOTS.exit.r, verb: 'Climb', label: 'back up to the ravine', when: () => S.inside && !S.busy },
    { kind: 'deep-lever', id: 'deep-lever', ...where(D.SPOTS.lever.x, D.SPOTS.lever.z), r: D.SPOTS.lever.r, verb: 'Pull', label: 'the rusted lever', when: () => S.inside && !st().lever },
    { kind: 'deep-cp', id: 'deep-cp1', n: 1, ...where(D.SPOTS.cp1.x, D.SPOTS.cp1.z), r: D.SPOTS.cp1.r, verb: 'Kindle', label: 'the brazier (checkpoint)', when: () => S.inside && st().cp < 1 },
    { kind: 'deep-cp', id: 'deep-cp2', n: 2, ...where(D.SPOTS.cp2.x, D.SPOTS.cp2.z), r: D.SPOTS.cp2.r, verb: 'Kindle', label: 'the brazier (checkpoint)', when: () => S.inside && st().cp < 2 },
    { kind: 'deep-chest', id: 'deep-chest', ...where(D.SPOTS.chest.x, D.SPOTS.chest.z), r: D.SPOTS.chest.r, verb: 'Open', label: 'the Herald\u2019s coffer', when: () => S.inside && S.bossDead && !S.chestOpen },
    { kind: 'deep-up', id: 'deep-up', ...where(D.SPOTS.up.x, D.SPOTS.up.z), r: D.SPOTS.up.r, verb: 'Climb', label: 'out into the light', when: () => S.inside && S.bossDead },
  ];
  V2.interact.push(...items);

  // ---- per frame (after the vale and weather): lighting, lantern, camera, the fight
  function tick(dt) {
    if (!S.inside || !S.built) return; const P = G.player;
    V2.sun.intensity = .32; V2.sun.color.set(0x8aa0b8); V2.hemi.intensity = lite ? 1.45 : 1.4; V2.hemi.color.set(0x8a9a88); V2.hemi.groundColor.set(0x3a3020); V2.amb.intensity = lite ? .9 : .85; V2.amb.color.set(0x7a8a7a);
    scene.background && scene.background.set ? scene.background.set(0x07090a) : (scene.background = C(0x07090a)); if (scene.fog) { scene.fog.color.set(0x0a0d0c); scene.fog.density = lite ? .034 : .028; }
    if (G.renderer) G.renderer.toneMappingExposure = lite ? 1.35 : 1.3;
    fill.position.set(P.x, (P.y || 0) + 2.6, P.z); fill.color.set(0xffc88a); fill.intensity = (lite ? 11 : 9) + Math.sin(performance.now() * .009) * .5;
    const t = performance.now() * .001; S.flames.forEach((f, i) => { if (st().cp > i) f.scale.set(1 + Math.sin(t * 13 + i) * .12, 1 + Math.sin(t * 9 + i * 3) * .2, 1); });
    syncProps(false); updateDecals(dt);
    // camera: keep it in front of walls (cap the zoom while inside; the player's own zoom comes back on the way out)
    if (cam.dist !== S.lastDist) S.userDist = cam.dist; let cap = S.userDist || 4.5; const [lx, lz] = D.toLocal(P.x, P.z), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), cp = Math.cos(cam.pitch), portrait = innerHeight > innerWidth, mul = portrait ? 1.28 : 1;
    for (let k = .5; k <= (S.userDist || 4.5) * mul; k += .25) { const x = lx - fx * k * cp, z = lz - fz * k * cp; if (!D.walkL(x, z, {}) || !D.walkL(x - fz * .35, z + fx * .35, {}) || !D.walkL(x + fz * .35, z - fx * .35, {})) { cap = Math.max(1.6, (k - .45) / mul); break; } }
    cam.dist = Math.min(S.userDist || cam.dist, cap); S.lastDist = cam.dist;
    // the Herald wakes when you step onto her floor; the arena gate shuts behind you
    const B = S.boss; if (B && B.alive && !S.fight && P.alive && lz > D.SPOTS.arenaIn) { S.fight = true; B.state = 'chase'; B.aggro = true; B.cd = 1.2; B.ph = 1; S.T = D.phaseTimers(1); const Ph = D.PHASES[0]; UI.banner(Ph.n, Ph.b); sfx('roar', B); }
    if (S.fight && B && B.alive) G.worldBoss = B;
    // packs wake together
    for (const e of S.foes) if (e.alive && e.aggro && e.pack && e.pack !== 'adds') for (const m of S.foes) if (m !== e && m.alive && m.pack === e.pack && m.state === 'idle') { m.state = 'chase'; m.aggro = true; }
  }
  const api = {
    get inside() { return S.inside; }, get anchor() { return D.ENTRANCE; }, get outSpot() { return D.ENTRANCE.out; },
    region() { const P = G.player, [lx, lz] = D.toLocal(P.x, P.z), Rm = D.roomAt(lx, lz); return Rm ? Rm.n : 'Thornback Deep'; },
    enter, leave, respawn, onKill, use, tick, state: S,
    // test hooks (?ugtest=1 exposes G.deep): jump straight to the altar, finish the boss
    tp(lx, lz, yaw = 0) { if (S.inside) place({ lx, lz, yaw }); },
    killBoss() { const B = S.boss; if (B && B.alive) { B.hp = 1; B.takeHit({ amt: 1e6, kind: 'heavy', from: G.player }); } },
    hurtBoss(f) { const B = S.boss; if (B && B.alive) { B.hp = Math.max(1, B.max * f); } },
    info() { return { inside: S.inside, fight: S.fight, bossDead: S.bossDead, phase: S.boss ? S.boss.ph : 0, foes: S.foes.filter(e => e.alive).length, adds: S.adds.filter(e => e.alive).length, decals: S.live.map(L => L.kind), save: { ...st() }, warm: S.warm }; },
    dispose() {
      try { if (S.inside) { despawn(); hideExterior(false); } } catch (e) { }
      V2.heightAt = baseH; V2.walkable = baseW; V2.collide = baseC; G.mmActor = prevActor;
      const i = V2.interact; for (const it of items) { const j = i.indexOf(it); if (j >= 0) i.splice(j, 1); }
      if (door.parent) door.parent.remove(door); door.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      if (S.group) { scene.remove(S.group); S.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !mats.includes(o.material)) o.material.dispose(); }); }
      for (const m of mats) m.dispose(); S.inside = false;
    },
  };
  // the door's own program (the vale warm-up ran before it existed)
  try { if (G.compileFor) G.compileFor(door, camera, scene); } catch (e) { }
  return api;
}
