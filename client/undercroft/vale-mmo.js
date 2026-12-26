// Dawnmere 2 runtime: MMO-style towns, foes, quest-givers and a world boss for Dawnmere Vale.
// Data and rules live in vale-mmo.mjs / vale-quests.mjs (Node-tested); this file builds and drives them in the scene.
// Assets (CC0, see assets/CREDITS.md): KayKit Medieval Hexagon pieces (one merged mesh per town, one material). The Redcaps
// (brigands, cutthroats, Grimjaw) and the town guards are realistic folk bodies (the heroes' rig) dressed by vale-gear.js.
// The alpha wolf and the Thornmother reuse the vale's Quaternius wolf/spider. No lights are added (shaders never recompile);
// everything loads lazily the first time the hero comes within reach of a new place. Kill switch: ?vale2=0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as MM from './vale-mmo.mjs';
import * as MQ from './vale-quests.mjs';
import { Enemy, ATK } from './actors.js';
import { Critter } from './undead.js';
import { Hero } from './hero.js';
import { dressFolk, disposeGear, mergeFolkParts } from './vale-gear.js';
import * as MAP from './ruin-map.mjs';
import { ringAt } from './vale-life.mjs';
import { POIS } from './dawnmere-gen.mjs';
import { ON as STORY } from './vale-story.mjs';
import { createTown } from './vale-town.js';
import { windowLight } from './vale-routines.mjs';
import { createLootUI } from './loot-ui.js';

const MD = new URL('./assets/models/dawnmere/', import.meta.url).href;
const V = () => new THREE.Vector3();
const LOAD_R = 380;   // start loading the town kit (and warming the folk foes) when this close to any Dawnmere 2 place

// quantized (KHR_mesh_quantization) attributes -> plain float, so pieces can be transformed and merged
function toFloat(g) {
  for (const k of Object.keys(g.attributes)) { const a = g.attributes[k]; if (k === 'skinIndex') continue; if (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.normalized) { const n = a.count, c = a.itemSize, out = new Float32Array(n * c); for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) out[i * c + j] = [a.getX, a.getY, a.getZ, a.getW][j].call(a, i); g.setAttribute(k, new THREE.BufferAttribute(out, c)); } }
  return g;
}

// ---------- town kit: KayKit Medieval Hexagon pieces baked to geometries sharing one material
let KIT = null;
export function loadTownKit() {
  if (KIT) return KIT;
  return KIT = new GLTFLoader().loadAsync(MD + 'vale_town_kit.glb').then(g => {
    const parts = {}; let mat = null; g.scene.updateMatrixWorld(true);
    for (const node of g.scene.children) {
      const geos = []; node.traverse(o => { if (!o.isMesh) return; mat = mat || o.material; const ge = toFloat(o.geometry.clone()); ge.applyMatrix4(o.matrixWorld); for (const k of Object.keys(ge.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ge.deleteAttribute(k); if (!ge.attributes.normal) ge.computeVertexNormals(); geos.push(ge); });
      if (!geos.length) continue; const ge = geos.length > 1 ? mergeGeometries(geos, false) : geos[0]; ge.computeBoundingBox(); const bb = ge.boundingBox;
      ge.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); ge.computeBoundingBox(); parts[node.name] = ge;
    }
    const m = new THREE.MeshStandardMaterial({ map: mat && mat.map, roughness: .86, metalness: 0 }); m.userData.shared = false;
    if (TOWNLIFE && m.map) litWindows(m);   // window glass glows warm at night (uniforms only: one program, ?townlife=0 = dark)
    return { parts, mat: m };
  }).catch(e => { KIT = null; throw e; });
}
function placeGeo(kit, p, heightAt) {
  const src = kit.parts[p.n]; if (!src) return null; const g = src.clone(), bb = src.boundingBox, hw = (bb.max.x - bb.min.x) / 2 * p.s, hd = (bb.max.z - bb.min.z) / 2 * p.s;
  let y = heightAt(p.x, p.z); for (const [ox, oz] of [[hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd]]) { const c = Math.cos(p.y), s = Math.sin(p.y); y = Math.min(y, heightAt(p.x + ox * c + oz * s, p.z - ox * s + oz * c)); }
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - .05, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.y), new THREE.Vector3(p.s, p.s, p.s))); return g;
}

// lit windows: the kit's window-glass palette swatch (column 6, row 1 of the 8x4 KayKit palette) gets a warm emissive at night.
// Per-window variety from a hash of the world cell, so some houses go dark after midnight. uLit = windowLight(hour) (0..1).
const TOWNLIFE = (() => { try { return !/[?&]townlife=0\b/.test(location.search); } catch (e) { return true; } })();
function litWindows(m) {
  const U = m.userData.lit = { uLit: { value: 0 }, uT: { value: 0 } };
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTLPos;').replace('#include <project_vertex>', '#include <project_vertex>\nvTLPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTLPos;\nuniform float uLit;\nuniform float uT;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 q = vMapUv; float wq = step(.75, q.x) * step(q.x, .875) * step(.25, q.y) * step(q.y, .5);
        float hh = fract(sin(dot(floor(vTLPos * .55), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        totalEmissiveRadiance += wq * step(hh, uLit) * vec3(1., .64, .3) * (1.55 + .2 * sin(uT * 5.3 + hh * 40.)); }`); };
  m.customProgramCacheKey = () => 'vale-town-lit';
}
export const windowsLit = () => TOWNLIFE;

// ---------- quest markers: "!" new quest, "?" ready to hand in, grey "…" in progress
function markTex(ch, col) { const c = document.createElement('canvas'); c.width = 64; c.height = 96; const x = c.getContext('2d'); x.font = 'bold 84px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#2a1a04'; x.strokeText(ch, 32, 52); x.fillStyle = col; x.fillText(ch, 32, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createMMO(ctx) {
  const { G, scene, renderer, camera, UI, R, Deeds, persist, gainXp, endTalk, hurtPlayer, travelTo } = ctx;
  const V2 = G.vale, root = new THREE.Group(); root.name = 'dawnmere2'; V2.root.add(root);
  const lite = G.tier === 'low', S = { warm: false, kit: null, loading: false, built: false, sites: {}, t: 0, npcs: [], guards: [], adds: [], rings: [] };
  const sfx = (n, at) => G.sfx && G.sfx(n, at);
  const LUI = createLootUI({ G, UI, R, persist, sfx });   // Brannoc's / Tilda's buy-sell windows (?loot2=0 = none)
  // collision: buildings block the hero (footprint circles), on top of the heightfield
  const baseCollide = V2.collide; V2.collide = (x, z, r, ox, oz) => { const [a, b] = baseCollide(x, z, r, ox, oz); return MM.pushOut(a, b, r || .4); };

  // ---- markers
  const MK = { '!': new THREE.SpriteMaterial({ map: markTex('!', '#ffd23a'), depthWrite: false }), '?': new THREE.SpriteMaterial({ map: markTex('?', '#ffd23a'), depthWrite: false }), '…': new THREE.SpriteMaterial({ map: markTex('?', '#b8b0a0'), depthWrite: false }) };
  const mkSprite = () => { const s = new THREE.Sprite(MK['!']); s.scale.set(.55, .82, 1); s.visible = false; root.add(s); return s; };

  // ---- static scenery: one merged mesh per place (+ crags), built once the kit arrives
  function buildPlaces() {
    const kit = S.kit, mat = kit.mat, groups = { ...Object.fromEntries(Object.keys(MM.TOWNS).map(id => [id, MM.townPieces(id)])), crags: lite ? MM.CRAGS.slice(0, 6) : MM.CRAGS };
    for (const [id, list] of Object.entries(groups)) {
      const geos = list.map(p => placeGeo(kit, p, V2.heightAt)).filter(Boolean); if (!geos.length) continue;
      const g = mergeGeometries(geos, false); for (const x of geos) x.dispose(); const mesh = new THREE.Mesh(g, mat); mesh.name = 'mm-' + id; mesh.receiveShadow = G.tier === 'high'; mesh.castShadow = G.tier === 'high'; root.add(mesh);
    }
    // bounty boards: posts + board (wood) and pinned notes (parchment), merged across both boards: two draws in all
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: .9 }), parch = new THREE.MeshStandardMaterial({ color: 0xe8d8b0, roughness: .95 }), wg = [], pg = [];
    const put = (list, geo, B, y0, x, y, z, rz = 0) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(B.x, y0, B.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), B.yaw), new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz), new THREE.Vector3(1, 1, 1))); const g = geo.clone().applyMatrix4(m); for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); list.push(g); };
    for (const B of MM.BOARDS) { const y = V2.heightAt(B.x, B.z);
      for (const dx of [-.9, .9]) put(wg, new THREE.BoxGeometry(.16, 2.4, .16), B, y, dx, 1.2, 0);
      put(wg, new THREE.BoxGeometry(2.2, 1.3, .1), B, y, 0, 1.7, 0); for (let i = 0; i < 4; i++) put(pg, new THREE.PlaneGeometry(.42, .55), B, y, -.72 + i * .48, 1.72 + (i % 2) * .08, .06, (i - 1.5) * .06);
      const sp = mkSprite(); sp.position.set(B.x, y + 3, B.z); B.sp = sp;
      V2.interact.push({ kind: 'mm-board', id: B.id, town: B.town, x: B.x, z: B.z, r: 2.6, verb: 'Read', label: 'the bounty board' }); }
    root.add(new THREE.Mesh(mergeGeometries(wg, false), wood), new THREE.Mesh(mergeGeometries(pg, false), parch)); for (const g of wg.concat(pg)) g.dispose();
    S.built = true;
  }
  // ---- town folk + guards
  function buildFolk() {
    for (const N of MM.NPCS) { try { const a = new Hero(G.folk, N.look); mergeFolkParts(a); /* outfit pieces + hair share draws */ a.root.position.set(N.x, V2.heightAt(N.x, N.z), N.z); a.root.rotation.y = N.yaw; a.play('Idle'); root.add(a.root);
      const L = { N, a, x: N.x, z: N.z, yaw: N.yaw, talkT: 0, sp: mkSprite() }; L.sp.position.set(N.x, V2.heightAt(N.x, N.z) + 2.45, N.z);
      L.it = { kind: 'mm-npc', id: N.id, x: N.x, z: N.z, r: 2.7, verb: 'Talk', label: 'to ' + N.n + ', ' + N.role }; V2.interact.push(L.it); S.npcs.push(L); } catch (e) { console.warn('Dawnmere 2 folk', N.id, e); } }
  }
  // Fernhollow story + townsfolk routines (vale-town.js): adopts Hale/Wrenna/Tobin into the day cycle, adds six more folk. ?story=0 = off
  function buildTown() {
    if (!STORY || S.town) return;
    try { S.town = createTown({ G, root, UI, R, Deeds, persist, gainXp, endTalk, MM, mmNpcs: () => S.npcs, mkSprite, MK, ride, sfx, lite, camera,
      mqOpen: (npc, qid) => MQ.open(G.save, npc, qid), mqChoose: (npc, qid, cid) => mqPick(npc, qid, cid), trade: LUI.shop }); S.town.build(); }
    catch (e) { console.warn('Fernhollow story', e); S.town = null; }
  }
  function buildGuards() {
    const list = lite ? MM.GUARDS.slice(0, 2).concat(MM.GUARDS.filter(g => g.town === 'outpost').slice(0, 1)) : MM.GUARDS;
    list.forEach((g, i) => { const a = dressFolk(G.folk, G.arsenal, MM.GUARD_KIT, i * 5 + 1); a.root.position.set(g.x, V2.heightAt(g.x, g.z), g.z); a.root.rotation.y = g.yaw; a.play('Idle'); a.mixer.update(Math.random() * 2); root.add(a.root); S.guards.push({ a, g }); });
  }

  // ---- foes
  G.mmActor = kind => {
    const D = MM.ROSTER[kind]; if (!D) return null;
    if (D.model === 'folk') { if (!G.folk) return null; return dressFolk(G.folk, G.arsenal, D, S.seed = (S.seed || 0) + 1); }
    if (!G.critters || !G.critters[D.model]) return null;
    const c = new Critter(G.critters, D.model); c.root.scale.setScalar(D.size); for (const m of c.mats) if (m.color) m.color.lerp(new THREE.Color(D.tint), .45); return c;
  };
  const AI = {
    tick(e, dt, d) {
      const P = G.player, hx = e.hx, hz = e.hz, homeD = Math.hypot(e.x - hx, e.z - hz);
      if (e.state === 'leash') { const r = MM.leashStep({ x: e.x, z: e.z, hx, hz, hp: e.hp, max: e.max, spd: e.st.spd, dt }); e.x = r.x; e.z = r.z; e.hp = r.hp; e.faceTo(hx, hz, dt); if (e.a.curName !== 'Running_A') e.a.play('Running_A');
        if (r.done) { e.state = 'idle'; e.aggro = false; e.poise = e.st.poise; e.a.play('Idle'); if (G.worldBoss === e) G.worldBoss = null; }
        e.place(dt); return true; }
      if (e.state === 'dormant' || e.state === 'dead') return false;
      const engaged = e.aggro || e.state !== 'idle';
      if ((engaged || !P.alive) && (MM.shouldLeash({ homeD, leash: e.leash, d, aggroR: e.aggroR }) || (!P.alive && homeD > 3))) {
        e.state = 'leash'; e.aggro = false; e.atk = null; e.guard = 0; e.cd = Math.max(e.cd, 1); if (P.alive && d < 30) UI.num({ x: e.x, y: 2.2 + e.y, z: e.z }, 'Evade', 'blk'); return false; }
      if (engaged) { const st = S.sites[e.site]; if (st) for (const m of st.live) if (m !== e && m.alive && m.state === 'idle') { m.state = 'chase'; m.aggro = true; }   // social aggro: the whole group answers
        const D = MM.ROSTER[e.k]; if (D && D.boss) G.worldBoss = e;
        if (D && D.enrage && !e.enraged && e.hp < e.max * D.enrage) { e.enraged = true; e.st = { ...e.st, dmg: e.st.dmg * 1.3, spd: e.st.spd * 1.2 }; e.a.play('Cheer', { once: true, force: true }); e.state = 'stagger'; e.t = 0; e.tEnd = .9; UI.msg(e.st.n + ' roars and comes on harder!', 'b'); sfx('roar', e); }
        if (D && D.howl && !e.howled && e.hp < e.max * D.howl) { e.howled = true; sfx('roar', e); UI.msg('Ashmane howls. The pack grows bolder.', 'b'); const st2 = S.sites[e.site]; for (const m of (st2 ? st2.live : [])) if (m.alive) m.st = { ...m.st, dmg: m.st.dmg * 1.3, spd: m.st.spd * 1.15 }; } }
      return false;
    },
  };
  function alphaThink(dt, d) { return this.critterThink(dt, d, 'alpha'); }
  function bossThink(dt, d) {
    const P = G.player, ph2 = this.hp < this.max * .5; this.webT = (this.webT == null ? 4 : this.webT) - dt; this.broodT = (this.broodT == null ? 9 : this.broodT) - dt;
    if (!this.ph2 && ph2) { this.ph2 = true; UI.banner('The Thornmother shrieks', 'Her brood answers'); sfx('roar', this); this.broodT = 0; }
    if (this.webT <= 0 && d < 24 && P.alive) { this.webT = ph2 ? 5.5 : 8.5; webBurst(P.x + P.vx * .4, P.z + P.vz * .4, this); }
    if (this.broodT <= 0 && S.adds.filter(a => a.alive).length < (ph2 ? 4 : 2)) { this.broodT = ph2 ? 11 : 17; for (let i = 0; i < 2; i++) { const a = i * Math.PI + Math.random(), x = this.x + Math.cos(a) * 4.5, z = this.z + Math.sin(a) * 4.5; const e = spawn({ id: 'm_boss', band: [8, 10] }, 'spider', V2.walkable(x, z) ? x : this.x, V2.walkable(x, z) ? z : this.z, { hx: this.hx, hz: this.hz, add: 1 }); e.state = 'chase'; e.aggro = true; S.adds.push(e); } sfx('bones', this); }
    const reach = this.st.reach || 3.4; if (d < reach && this.cd <= 0) return this.startAttack(ATK.thornmother[Math.random() < (this.aiPounceP || .35) ? 1 : 0]);   // aiPounceP: learned pounce/bite mix (foe-learn.js)
    if (d > reach * .8) { this.moveToward(P.x, P.z, dt, this.st.spd * (ph2 ? 1.15 : 1)); if (this.a.curName !== 'Walking_A') this.a.play('Walking_A', { speed: 1.3 }); }
    else { this.faceTo(P.x, P.z, dt, 4); if (this.a.curName !== 'Idle') this.a.play('Idle'); }
    this.place(dt);
  }
  // green web burst: a telegraphed ring on the ground, then poison damage inside it (dodge-roll avoids it)
  const ringGeo = new THREE.RingGeometry(.15, 3.1, 40).rotateX(-Math.PI / 2);
  function webBurst(x, z, e) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x7aff4a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); m.position.set(x, V2.heightAt(x, z) + .12, z); m.renderOrder = 3; root.add(m); S.rings.push({ m, x, z, t: 0, at: 1.25, e, done: false }); sfx('ring', { x, z }); }
  function updateRings(dt) { const P = G.player; for (let i = S.rings.length - 1; i >= 0; i--) { const r = S.rings[i]; r.t += dt; const k = Math.min(1, r.t / r.at); r.m.material.opacity = .2 + .55 * k * (.6 + .4 * Math.sin(r.t * 28)); r.m.scale.setScalar(.35 + .65 * k);
    if (!r.done && r.t >= r.at) { r.done = true; r.m.material.color.set(0xd0ff80); if (P.alive && Math.hypot(P.x - r.x, P.z - r.z) < 3.2) { if (P.iframe) UI.num({ x: P.x, y: 2 + (P.y || 0), z: P.z }, 'Dodged', 'blk'); else hurtPlayer(r.e.st.dmg * 1.1, { x: r.x, z: r.z }, 1.2, 'ground'); } }
    if (r.t > r.at + .45) { root.remove(r.m); r.m.material.dispose(); S.rings.splice(i, 1); } } }

  function spawn(Site, k, x, z, extra = {}) {
    const H = G.save.hero, D = MM.ROSTER[k], band = (D && D.band) || Site.band || [3, 6], lvl = Math.max(band[0], Math.min(band[1], H.lvl || 1));
    const st = { ...R.enemyStats(k, lvl), lvl };
    const e = new Enemy(G, { k, x: x / MAP.TILE, z: z / MAP.TILE }, st); e.x = x; e.z = z; e.y = V2.heightAt(x, z); e.state = 'idle'; e.home = 'vale2'; e.site = Site.id; e.hx = extra.hx != null ? extra.hx : x; e.hz = extra.hz != null ? extra.hz : z;
    e.aggroR = (D && D.aggroR) || 15; e.leash = (D && D.leash) || 50; if (extra.add) { e.aggroR = 30; e.leash = 70; } e.mm = AI; e.ring = ringAt(x, z); e.yaw = Math.random() * 6.28;
    if (D && (D.named || D.boss)) { e.elite = { named: true, title: st.n }; const ring2 = new THREE.Mesh(new THREE.RingGeometry(.7, .85, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: D.boss ? 0x7aff4a : 0xffb830, transparent: true, opacity: .7, depthWrite: false })); ring2.position.y = .06; e.a.root.add(ring2); }
    if (k === 'alpha') e.think = alphaThink; if (k === 'thornmother') e.think = bossThink;
    G.enemies.push(e); return e;
  }
  function updateSites(now) {
    const P = G.player, crowd = G.enemies.filter(e => e.alive).length;
    for (const Site of MM.SITES) {
      const st = S.sites[Site.id] || (S.sites[Site.id] = { live: [], cleared: null }), pos = MM.sitePos(Site, now), d = Math.hypot(pos.x - P.x, pos.z - P.z);
      st.live = st.live.filter(e => G.enemies.includes(e));
      if (Site.type === 'patrol') { let i = 0; for (const e of st.live) { const off = MM.groupSpots(Site)[i++] || [0, 0]; if (!e.aggro && e.state === 'idle') { e.patrolTo = [pos.x + off[0], pos.z + off[1]]; e.hx = e.patrolTo[0]; e.hz = e.patrolTo[1]; } } }
      if (st.live.length && d > MM.SITE_DESPAWN_R && !st.live.some(e => e.aggro)) { for (const e of st.live) { e.dispose(); G.enemies.splice(G.enemies.indexOf(e), 1); } st.live = []; continue; }
      if (st.live.length || d > MM.SITE_SPAWN_R) continue;
      if (!MM.respawnReady(st.cleared, now, Site.respawn)) continue;
      if (Site.persist === 'boss' && !MM.bossUp(G.save)) continue;
      if (Site.kinds.some(k => MM.FOLK_KINDS.includes(k)) && !S.warm) continue;   // folk foes spawn only after their programs are warm
      if (crowd > 30) continue;
      const kinds = lite ? Site.kinds.slice(0, Math.max(1, Math.ceil(Site.kinds.length * .67))) : Site.kinds, spots = MM.groupSpots(Site);
      if (Site.rare && !(S.forceRare === Site.rare || MM.rareReady(Math.random, Site.rare))) { st.cleared = now; continue; }   // a named rare shows up only sometimes; re-rolled after its respawn time
      st.cleared = null; kinds.forEach((k, i) => { let x = pos.x + spots[i][0], z = pos.z + spots[i][1]; if (!V2.walkable(x, z)) { x = pos.x; z = pos.z; } const e = spawn(Site, k, x, z); if (Site.rare) makeRare(e, Site.rare, d); st.live.push(e); });
    }
  }
  // a named rare: elite-scaled stats, bigger, a gold ring, its own name; kills still count as the base kind
  function makeRare(e, id, d) {
    const D = MM.RARES[id], H = G.save.hero, lvl = Math.max(D.lvl[0], Math.min(D.lvl[1], H.lvl || 1)), b = { ...R.enemyStats(e.k, lvl), lvl };
    e.st = { ...b, n: D.title, hp: Math.round(b.hp * D.hp), dmg: b.dmg * D.dmg, xp: Math.round(b.xp * D.xp), poise: (b.poise || 20) * 1.6 }; e.hp = e.max = e.st.hp; e.poise = e.st.poise; e.rare = id; e.elite = { named: true, title: D.n };
    e.a.root.scale.multiplyScalar(D.scale); e.aggroR = 18; e.leash = 60;
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(.7, .85, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: .7, depthWrite: false })); ring2.position.y = .06; e.a.root.add(ring2);
    if (d < 170) UI.msg(`${D.n} is abroad nearby. ${D.d}`, 'b'); S.forceRare = null;
  }
  function onKill(e) {
    if (e.home !== 'vale2') return;
    if (e.rare) { const D = MM.RARES[e.rare]; if (G.spawnDrop) G.spawnDrop(e, [[D.drop, 1]]); UI.banner(D.n + ' falls', 'Legendary: ' + R.ITEMS[D.drop].n); sfx('quest'); }
    if (S.town) S.town.onKill(e);
    for (const m of MQ.onKill(G.save, e.k)) { UI.msg(m, 'b'); if (/done\./.test(m)) sfx('quest'); }
    const Site = MM.SITES.find(s => s.id === e.site), st = S.sites[e.site];
    if (MM.ROSTER[e.k] && MM.ROSTER[e.k].boss) { G.save.vale2 = G.save.vale2 || { q: {} }; G.save.vale2.boss = Date.now(); G.worldBoss = null; UI.banner('The Thornmother is slain', 'Thornback Ravine falls quiet · she returns in 30 minutes'); sfx('quest'); for (const a of S.adds) if (a.alive) a.die(); S.adds = []; }
    if (Site && st && !st.live.some(m => m !== e && m.alive)) { st.cleared = performance.now() / 1000; if (Site.camp) { UI.banner(Site.n, 'Cleared · they will return in a few minutes'); sfx('quest'); Deeds.tally(G.save, 'camp'); } }
    persist();
  }
  // ---- talking, boards, riding
  function talk(L) {
    const N = L.N, P = G.player; L.talkT = 1e9; P.yaw = Math.atan2(N.x - P.x, N.z - P.z); L.a.root.rotation.y = Math.atan2(P.x - N.x, P.z - N.z);
    G.dialog = { fid: N.id, L, f: null }; document.exitPointerLock && document.exitPointerLock();
    const greet = { hale: 'Keep your blade sheathed inside the Crossing and we\u2019ll get on.', wrenna: 'Welcome to Fernhollow, traveller. The Gilded Acorn has a hot pot and a cold cellar.', tobin: 'Need to be somewhere fast? My horses know every road that has a name.', isolde: 'Greywatch. We watch the ravine so the vale can sleep.', pell: 'I ride the tracks between Greywatch and the Crossing. Need a lift?' }[N.id] || 'Well met.';
    const show = text => { const items = MQ.topics(G.save, N.id).map(t => ({ id: 'q:' + t.id, label: t.label, kind: 'q' })); if (N.service === 'ride') items.push({ id: 'ride', label: 'Hire a horse', kind: 't' }); items.push({ id: 'bye', label: 'Goodbye', kind: 'bye' }); UI.dialog({ name: N.n, role: N.role, line: text, items, onPick }); };
    const onPick = id => {
      sfx('click');
      if (id === 'bye') return endTalk();
      if (id === 'ride') { endTalk(); return ride(N); }
      if (id.startsWith('q:')) { const qid = id.slice(2), o = MQ.open(G.save, N.id, qid); return UI.dialog({ name: N.n, role: N.role, line: o.line, items: o.choices.map(c => ({ id: 'c:' + qid + ':' + c.id, label: c.label, kind: 'c' })), onPick }); }
      if (id.startsWith('c:')) { const [, qid, cid] = id.split(':'); return show(mqPick(N.id, qid, cid) || greet); }
    };
    show(greet);
  }
  // accept / hand in a Crossing or Greywatch contract (shared by the classic talk view and the Fernhollow talk view)
  function mqPick(npc, qid, cid) {
    const r = MQ.pick(G.save, npc, qid, cid), Q = MQ.QUESTS[qid];
    if (r.started) { UI.banner(Q.n, 'Quest accepted · added to your journal'); sfx('quest'); }
    if (r.done) { UI.banner(Q.n, 'Quest complete'); sfx('quest'); if (r.gold) UI.msg(`+${r.gold} gold`, 'g'); for (const [it, q] of r.items) UI.msg(`Received ${R.ITEMS[it].n}${q > 1 ? ' ×' + q : ''}.`, 'g'); if (r.xp) gainXp(r.xp); Deeds.tally(G.save, 'contract'); }
    persist(); return r.line;
  }
  function ride(N) {
    const sites = [{ id: 'here', n: MM.poi(N.town).n + ' (here)' }];
    for (const id of ['crossing', 'outpost']) if (id !== N.town && G.save.world.discovered[id]) sites.push({ id, n: MM.poi(id).n });
    for (const id of ['ashwick', 'waystone']) if (G.save.world.discovered[id]) sites.push({ id, n: POIS.find(p => p.id === id).n });
    UI.waystone(sites, id => travelTo(id), { title: N.n + '\u2019s horses', text: 'A horse to any town you have found. The ride is quick and free for now; the roads are not safe enough to charge.' });
  }
  function board(B) {
    const town = MM.poi(B.town), rows = MQ.IDS.filter(id => MQ.QUESTS[id].town === B.town).map(id => { const Q = MQ.QUESTS[id], s = MQ.stateOf(G.save, id), g = MM.NPCS.find(n => n.id === Q.giver);
      const st = !s ? (MQ.available(G.save, id) ? `<b>Ask ${g.n}</b>` : '<i>Later</i>') : s.s === 'done' ? '✓ done' : s.s === 'ready' ? `Return to ${g.n}` : `${s.n || 0}/${Q.need}`;
      return `<div class="q"><h3>${Q.boss ? '☠' : '◇'} ${Q.n} <span style="font-size:13px;font-weight:400">· recommended level ${Q.lvl}</span></h3><div style="font-size:14px">${Q.d}</div><div class="s">${st}</div></div>`; }).join('');
    const eta = MM.bossEta(G.save), boss = `<p style="font-size:14px"><b>World threat:</b> the Thornmother of Thornback Ravine ${eta > 0 ? 'was slain. Scouts expect her brood to raise another in about ' + Math.ceil(eta / 60000) + ' min.' : 'is <b>abroad</b>. Bring friends.'}</p>`;
    document.exitPointerLock && document.exitPointerLock(); UI.notice(town.n + ' · Bounty board', rows + boss);
  }
  function use(it) {
    if (it.kind === 'mm-npc') { const L = S.npcs.find(l => l.N.id === it.id); if (L) { if (S.town) S.town.talk(L); else talk(L); } return true; }
    if (it.kind === 'mm-board') { board(MM.BOARDS.find(b => b.id === it.id)); return true; }
    return false;
  }
  // ---- journal + markers
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function journal() { const T = S.town ? S.town.journal() : '', inT = S.town ? S.town.logged() : [], J = MQ.journal(G.save).filter(q => !inT.includes(q.id)); if (!J.length) return T; return T + '<h4>Fernhollow &amp; Greywatch contracts</h4>' + J.map(q => `<div class="q ${q.s === 'done' ? 'done' : ''}"><h3>${q.s === 'done' ? '✓' : '◇'} ${esc(q.n)} <span style="font-size:13px;font-weight:400">· ${esc(q.town)} · ${esc(q.giver)}</span></h3><div class="s">${esc(q.step)}</div><div style="font-size:14px">${esc(q.d)}</div></div>`).join(''); }
  const marks = () => MQ.markers(G.save).concat(S.town ? S.town.marks() : []);

  // ---- lazy loading + warmup
  async function ensureLoaded() {
    if (S.loading) return; S.loading = true;
    try {
      const kit = await loadTownKit(); if (S.dead) return;
      S.kit = kit; buildPlaces(); buildFolk(); buildTown(); buildGuards();
      // warm every new program once (kit + folk foes with their headgear + beasts) so nothing compiles mid-fight
      const tmp = MM.FOLK_KINDS.map(k => G.mmActor(k)).filter(Boolean); for (const k of ['alpha', 'thornmother']) { const c = G.mmActor(k); if (c) tmp.push(c); }
      const deco = [new THREE.Mesh(new THREE.RingGeometry(.7, .85, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: .7, depthWrite: false })), new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x7aff4a, transparent: true, opacity: .5, depthWrite: false, toneMapped: false }))];
      for (const a of tmp) { a.root.position.set(G.player.x, -500, G.player.z); root.add(a.root); } for (const m of deco) { m.position.set(G.player.x, -500, G.player.z); root.add(m); }
      try { if (G.compileFor) await G.compileFor(root, camera, scene); else if (renderer.compileAsync) await renderer.compileAsync(root, camera, scene); } catch (e) { }
      for (const a of tmp) { root.remove(a.root); a.dispose(); } S.warm = true; for (const m of deco) { root.remove(m); m.material.dispose(); if (m.geometry !== ringGeo) m.geometry.dispose(); }
    } catch (e) { console.warn('Dawnmere 2 assets', e); S.loading = false; S.retry = 20; }
  }
  const NEAR = MM.SITES.map(s => MM.sitePos(s)).concat(MM.NPCS.map(n => ({ x: n.x, z: n.z })));
  function update(dt) {
    if (S.dead) return; const P = G.player; S.t -= dt; updateRings(dt);
    const far = lite ? 55 : 95;   // town folk and guards draw (and animate) only near the hero: low tier keeps its draw-call cap
    if (S.kit && S.kit.mat.userData.lit) { const U = S.kit.mat.userData.lit; U.uLit.value = windowLight(V2.hour != null ? V2.hour : 12); U.uT.value += dt; }
    if (S.town) S.town.update(dt);   // adopted townsfolk walk, animate and wear their markers there
    for (const L of S.npcs) { if (L.town) continue; const d = Math.hypot(L.x - P.x, L.z - P.z); L.a.root.visible = d < far; if (d < far) { L.a.update(dt); if (L.talkT > 0 && L.talkT < 1e8) { L.talkT -= dt; if (L.talkT <= 0) L.a.root.rotation.y = L.N.yaw; } } }
    for (const g of S.guards) { const d = Math.hypot(g.g.x - P.x, g.g.z - P.z); g.a.root.visible = d < far; if (d < far) g.a.update(dt); }
    if (S.t > 0) return; S.t = .5;
    if (!S.loading && (S.retry = (S.retry || 0) - .5) <= 0 && NEAR.some(p => Math.hypot(p.x - P.x, p.z - P.z) < LOAD_R)) ensureLoaded();
    if(!G.ithren?.sharedFoes)updateSites(performance.now() / 1000);
    for (const L of S.npcs) { if (L.town) continue; const m = S.town ? S.town.marker(L.N.id) : MQ.marker(G.save, L.N.id); L.sp.visible = !!m && Math.hypot(L.x - P.x, L.z - P.z) < 80; if (m) L.sp.material = MK[m]; }
    for (const B of MM.BOARDS) if (B.sp) { const any = MQ.IDS.some(id => MQ.QUESTS[id].town === B.town && MQ.available(G.save, id)); B.sp.visible = any && Math.hypot(B.x - P.x, B.z - P.z) < 80; }
  }
  function dispose() {
    S.dead = true; V2.collide = baseCollide; G.mmActor = null; G.worldBoss = null; LUI.dispose();
    if (S.town) { try { S.town.dispose(); } catch (e) { } S.town = null; }
    for (const L of S.npcs) { if (L.own) continue; root.remove(L.a.root); L.a.dispose && L.a.dispose(); } for (const g of S.guards) { root.remove(g.a.root); g.a.dispose(); }
    for (const r of S.rings) { root.remove(r.m); r.m.material.dispose(); } ringGeo.dispose(); for (const m of Object.values(MK)) { m.map.dispose(); m.dispose(); }
    S.npcs = []; S.guards = []; S.rings = []; disposeGear();
  }
  const api = { update, onKill, use, journal, marks, dispose, ensureLoaded, state: S, spawn, AI, forceRare: id => { S.forceRare = id; const st = S.sites[MM.SITES.find(s => s.rare === id).id]; if (st) st.cleared = null; }, loot: LUI };
  return api;
}
