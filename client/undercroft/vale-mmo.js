// Dawnmere 2 runtime: MMO-style towns, foes, quest-givers and a world boss for Dawnmere Vale.
// Data and rules live in vale-mmo.mjs / vale-quests.mjs (Node-tested); this file builds and drives them in the scene.
// Assets (CC0, see assets/CREDITS.md): KayKit Medieval Hexagon pieces (one merged mesh per town, one material) and
// KayKit Adventurers bodies (brigands, cutthroats, the Redcap chief, town guards; one shared clip set), both by Kay Lousberg.
// The alpha wolf and the Thornmother reuse the vale's Quaternius wolf/spider. No lights are added (shaders never recompile);
// everything loads lazily the first time the hero comes within reach of a new place. Kill switch: ?vale2=0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as MM from './vale-mmo.mjs';
import * as MQ from './vale-quests.mjs';
import { Enemy, ATK } from './actors.js';
import { Critter } from './undead.js';
import { Hero } from './hero.js';
import * as MAP from './ruin-map.mjs';
import { ringAt } from './vale-life.mjs';
import { POIS } from './dawnmere-gen.mjs';

const MD = new URL('./assets/models/dawnmere/', import.meta.url).href;
const V = () => new THREE.Vector3();
const LOAD_R = 380;   // start loading the kit/bodies when this close to any Dawnmere 2 place

// quantized (KHR_mesh_quantization) attributes -> plain float, so pieces can be transformed and merged
function toFloat(g) {
  for (const k of Object.keys(g.attributes)) { const a = g.attributes[k]; if (k === 'skinIndex') continue; if (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.normalized) { const n = a.count, c = a.itemSize, out = new Float32Array(n * c); for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) out[i * c + j] = [a.getX, a.getY, a.getZ, a.getW][j].call(a, i); g.setAttribute(k, new THREE.BufferAttribute(out, c)); } }
  return g;
}

// ---------- KayKit bodies: merge each character's skinned parts into ONE skinned mesh (one draw), share one clip set
function mergeSkinned(scene) {
  const parts = []; scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
  if (parts.length < 2) return;
  const m0 = parts[0]; if (!parts.every(p => p.bindMatrix.equals(m0.bindMatrix) && p.material === m0.material && p.skeleton.bones.length === m0.skeleton.bones.length && p.skeleton.bones.every((b, i) => b === m0.skeleton.bones[i]))) return;
  const geos = parts.map(p => { const g = toFloat(p.geometry.clone()); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k); { const a = g.attributes.skinIndex, out = new Uint16Array(a.count * 4); for (let i = 0; i < a.count; i++) { out[i * 4] = a.getX(i); out[i * 4 + 1] = a.getY(i); out[i * 4 + 2] = a.getZ(i); out[i * 4 + 3] = a.getW(i); } g.setAttribute('skinIndex', new THREE.BufferAttribute(out, 4)); } return g; });   // read through the accessor: the source may be interleaved
  const merged = mergeGeometries(geos, false); if (!merged) return;
  const sm = new THREE.SkinnedMesh(merged, m0.material); sm.name = 'body'; sm.bind(m0.skeleton, m0.bindMatrix); m0.parent.add(sm);
  for (const p of parts) p.parent.remove(p);
}
let KK = null;
export function loadKayKit() {
  if (KK) return KK; const L = new GLTFLoader();
  return KK = Promise.all(['barbarian', 'rogue', 'knight'].map(k => L.loadAsync(MD + 'kk_' + k + '.glb').then(g => { mergeSkinned(g.scene); return [k, g]; })))
    .then(arr => { const o = Object.fromEntries(arr), clips = {}; for (const c of o.barbarian.animations) clips[c.name] = c; return { ...Object.fromEntries(arr.map(([k, g]) => [k, { g }])), clips }; })
    .catch(e => { KK = null; throw e; });
}
const KK_MAP = { Idle_Combat: 'Idle', Taunt: 'Cheer', Skeletons_Awaken_Standing: 'Idle', Skeletons_Awaken_Floor: 'Idle', Pistol_Aim_Neutral: '1H_Ranged_Aiming', Walking_B: 'Walking_A', Spellcast_Summon: 'Spellcast_Raise', Spellcast_Shoot: 'Spellcast_Raise', '1H_Ranged_Shoot': '1H_Ranged_Shoot' };
export class KKActor {
  constructor(pack, model, { gear = [], tint = null, size = 1, h = 1.85, map = {} } = {}) {
    const P = pack[model]; this.root = new THREE.Group(); this.model = SU.clone(P.g.scene); this.root.add(this.model);
    this.clips = pack.clips; this.mixer = new THREE.AnimationMixer(this.model); this.actions = {}; this.mats = []; this.cur = null; this.flash = 0; this.map = { ...KK_MAP, ...map };
    const swap = new Map(), named = o => { for (let n = o; n && n !== this.model; n = n.parent) if (gear.includes(n.name)) return true; return false; };
    this.model.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = false;
      if (!o.isSkinnedMesh && !named(o)) { o.visible = false; return; }
      let m = swap.get(o.material); if (!m) { m = o.material.clone(); m.metalness = 0; if (tint != null && o.isSkinnedMesh) m.color.set(0xffffff).lerp(new THREE.Color(tint), .38); m.userData.e0 = m.emissive ? m.emissive.clone() : new THREE.Color(0); m.userData.ei0 = m.emissiveIntensity || 0; swap.set(o.material, m); this.mats.push(m); } o.material = m; });
    this.model.updateMatrixWorld(true); const b = new THREE.Box3(); this.model.traverse(o => { if (o.isSkinnedMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); b.union(bb); } });
    const s = (h * size) / Math.max(.5, b.max.y - b.min.y); this.model.scale.setScalar(s); this.model.position.y = -b.min.y * s;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthWrite: false }));
    blob.position.y = .04; blob.scale.setScalar(1.1 * size); this.root.add(blob); this.blob = blob;
  }
  action(name) { const id = this.clips[name] ? name : this.map[name] && this.clips[this.map[name]] ? this.map[name] : 'Idle'; if (!this.actions[id]) this.actions[id] = this.mixer.clipAction(this.clips[id]); return this.actions[id]; }
  play(name, { fade = .15, once = false, speed = 1, force = false } = {}) {
    const a = this.action(name); if (!a) return 0; if (this.cur === a && !force && !once) { a.timeScale = speed; this.curName = name; return a.getClip().duration / speed; }
    a.reset(); a.timeScale = speed; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.enabled = true; a.setEffectiveWeight(1);
    if (this.cur && this.cur !== a) a.crossFadeFrom(this.cur, fade, false); a.play(); this.cur = a; this.curName = name; return a.getClip().duration / speed;
  }
  hit(col = 0xffffff, k = 1) { this.flash = .14 * k; this.flashCol = new THREE.Color(col); }
  attach() { return null; }
  update(dt) { this.mixer.update(dt); if (this.flash > 0) { this.flash -= dt; const k = Math.max(0, this.flash / .14); for (const m of this.mats) if (m.emissive) { m.emissive.copy(m.userData.e0).lerp(this.flashCol, k); m.emissiveIntensity = Math.max(m.userData.ei0, k); } } }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); for (const m of this.mats) m.dispose(); this.blob.geometry.dispose(); this.blob.material.dispose(); }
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
    return { parts, mat: m };
  }).catch(e => { KIT = null; throw e; });
}
function placeGeo(kit, p, heightAt) {
  const src = kit.parts[p.n]; if (!src) return null; const g = src.clone(), bb = src.boundingBox, hw = (bb.max.x - bb.min.x) / 2 * p.s, hd = (bb.max.z - bb.min.z) / 2 * p.s;
  let y = heightAt(p.x, p.z); for (const [ox, oz] of [[hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd]]) { const c = Math.cos(p.y), s = Math.sin(p.y); y = Math.min(y, heightAt(p.x + ox * c + oz * s, p.z - ox * s + oz * c)); }
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - .05, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.y), new THREE.Vector3(p.s, p.s, p.s))); return g;
}

// ---------- quest markers: "!" new quest, "?" ready to hand in, grey "…" in progress
function markTex(ch, col) { const c = document.createElement('canvas'); c.width = 64; c.height = 96; const x = c.getContext('2d'); x.font = 'bold 84px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#2a1a04'; x.strokeText(ch, 32, 52); x.fillStyle = col; x.fillText(ch, 32, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createMMO(ctx) {
  const { G, scene, renderer, camera, UI, R, Deeds, persist, gainXp, endTalk, hurtPlayer, travelTo } = ctx;
  const V2 = G.vale, root = new THREE.Group(); root.name = 'dawnmere2'; V2.root.add(root);
  const lite = G.tier === 'low', S = { kk: null, kit: null, loading: false, built: false, sites: {}, t: 0, npcs: [], guards: [], adds: [], rings: [] };
  const sfx = (n, at) => G.sfx && G.sfx(n, at);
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
    for (const N of MM.NPCS) { try { const a = new Hero(G.folk, N.look); a.root.position.set(N.x, V2.heightAt(N.x, N.z), N.z); a.root.rotation.y = N.yaw; a.play('Idle'); root.add(a.root);
      const L = { N, a, x: N.x, z: N.z, yaw: N.yaw, talkT: 0, sp: mkSprite() }; L.sp.position.set(N.x, V2.heightAt(N.x, N.z) + 2.45, N.z);
      V2.interact.push({ kind: 'mm-npc', id: N.id, x: N.x, z: N.z, r: 2.7, verb: 'Talk', label: 'to ' + N.n + ', ' + N.role }); S.npcs.push(L); } catch (e) { console.warn('Dawnmere 2 folk', N.id, e); } }
  }
  function buildGuards() {
    const list = lite ? MM.GUARDS.slice(0, 2).concat(MM.GUARDS.filter(g => g.town === 'outpost').slice(0, 1)) : MM.GUARDS;
    for (const g of list) { const a = new KKActor(S.kk, 'knight', { gear: ['1H_Sword', 'Round_Shield', 'Knight_Helmet', 'Knight_Cape'], size: 1.04 }); a.root.position.set(g.x, V2.heightAt(g.x, g.z), g.z); a.root.rotation.y = g.yaw; a.play('Idle'); a.mixer.update(Math.random() * 2); root.add(a.root); S.guards.push({ a, g }); }
  }

  // ---- foes
  G.mmActor = kind => {
    const D = MM.ROSTER[kind]; if (!D) return null;
    if (D.model === 'barbarian' || D.model === 'rogue') { if (!S.kk) return null; return new KKActor(S.kk, D.model, { gear: D.gear, tint: D.tint, size: D.size, map: kind === 'chief' ? { Idle_Combat: '2H_Melee_Idle' } : {} }); }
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
    const reach = this.st.reach || 3.4; if (d < reach && this.cd <= 0) return this.startAttack(ATK.thornmother[Math.random() < .35 ? 1 : 0]);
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
      if (Site.kinds.some(k => MM.KK_KINDS.includes(k)) && !S.kk) continue;
      if (crowd > 30) continue;
      const kinds = lite ? Site.kinds.slice(0, Math.max(1, Math.ceil(Site.kinds.length * .67))) : Site.kinds, spots = MM.groupSpots(Site);
      st.cleared = null; kinds.forEach((k, i) => { let x = pos.x + spots[i][0], z = pos.z + spots[i][1]; if (!V2.walkable(x, z)) { x = pos.x; z = pos.z; } st.live.push(spawn(Site, k, x, z)); });
    }
  }
  function onKill(e) {
    if (e.home !== 'vale2') return;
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
      if (id.startsWith('c:')) { const [, qid, cid] = id.split(':'), r = MQ.pick(G.save, N.id, qid, cid), Q = MQ.QUESTS[qid];
        if (r.started) { UI.banner(Q.n, 'Quest accepted · added to your journal'); sfx('quest'); }
        if (r.done) { UI.banner(Q.n, 'Quest complete'); sfx('quest'); if (r.gold) UI.msg(`+${r.gold} gold`, 'g'); for (const [it, q] of r.items) UI.msg(`Received ${R.ITEMS[it].n}${q > 1 ? ' ×' + q : ''}.`, 'g'); if (r.xp) gainXp(r.xp); Deeds.tally(G.save, 'contract'); }
        persist(); return show(r.line || greet); }
    };
    show(greet);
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
    if (it.kind === 'mm-npc') { const L = S.npcs.find(l => l.N.id === it.id); if (L) talk(L); return true; }
    if (it.kind === 'mm-board') { board(MM.BOARDS.find(b => b.id === it.id)); return true; }
    return false;
  }
  // ---- journal + markers
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function journal() { const J = MQ.journal(G.save); if (!J.length) return ''; return '<h4>Fernhollow &amp; Greywatch</h4>' + J.map(q => `<div class="q ${q.s === 'done' ? 'done' : ''}"><h3>${q.s === 'done' ? '✓' : '◇'} ${esc(q.n)} <span style="font-size:13px;font-weight:400">· ${esc(q.town)} · ${esc(q.giver)}</span></h3><div class="s">${esc(q.step)}</div><div style="font-size:14px">${esc(q.d)}</div></div>`).join(''); }
  const marks = () => MQ.markers(G.save);

  // ---- lazy loading + warmup
  async function ensureLoaded() {
    if (S.loading) return; S.loading = true;
    try {
      const [kit, kk] = await Promise.all([loadTownKit(), loadKayKit()]); if (S.dead) return;
      S.kit = kit; S.kk = kk; buildPlaces(); buildFolk(); buildGuards();
      // warm every new program once (KayKit skinned + kit + folk) so nothing compiles mid-fight
      const tmp = [new KKActor(kk, 'barbarian', { gear: ['1H_Axe'] }), new KKActor(kk, 'rogue', { gear: ['1H_Crossbow'] })]; for (const k of ['alpha', 'thornmother']) { const c = G.mmActor(k); if (c) tmp.push(c); }
      const deco = [new THREE.Mesh(new THREE.RingGeometry(.7, .85, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: .7, depthWrite: false })), new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x7aff4a, transparent: true, opacity: .5, depthWrite: false, toneMapped: false }))];
      for (const a of tmp) { a.root.position.set(G.player.x, -500, G.player.z); root.add(a.root); } for (const m of deco) { m.position.set(G.player.x, -500, G.player.z); root.add(m); }
      try { if (renderer.compileAsync) await renderer.compileAsync(root, camera, scene); } catch (e) { }
      for (const a of tmp) { root.remove(a.root); a.dispose(); } for (const m of deco) { root.remove(m); m.material.dispose(); if (m.geometry !== ringGeo) m.geometry.dispose(); }
    } catch (e) { console.warn('Dawnmere 2 assets', e); S.loading = false; S.retry = 20; }
  }
  const NEAR = MM.SITES.map(s => MM.sitePos(s)).concat(MM.NPCS.map(n => ({ x: n.x, z: n.z })));
  function update(dt) {
    if (S.dead) return; const P = G.player; S.t -= dt; updateRings(dt);
    const far = lite ? 55 : 95;   // town folk and guards draw (and animate) only near the hero: low tier keeps its draw-call cap
    for (const L of S.npcs) { const d = Math.hypot(L.x - P.x, L.z - P.z); L.a.root.visible = d < far; if (d < far) { L.a.update(dt); if (L.talkT > 0 && L.talkT < 1e8) { L.talkT -= dt; if (L.talkT <= 0) L.a.root.rotation.y = L.N.yaw; } } }
    for (const g of S.guards) { const d = Math.hypot(g.g.x - P.x, g.g.z - P.z); g.a.root.visible = d < far; if (d < far) g.a.update(dt); }
    if (S.t > 0) return; S.t = .5;
    if (!S.loading && (S.retry = (S.retry || 0) - .5) <= 0 && NEAR.some(p => Math.hypot(p.x - P.x, p.z - P.z) < LOAD_R)) ensureLoaded();
    updateSites(performance.now() / 1000);
    for (const L of S.npcs) { const m = MQ.marker(G.save, L.N.id); L.sp.visible = !!m && Math.hypot(L.x - P.x, L.z - P.z) < 80; if (m) L.sp.material = MK[m]; }
    for (const B of MM.BOARDS) if (B.sp) { const any = MQ.IDS.some(id => MQ.QUESTS[id].town === B.town && MQ.available(G.save, id)); B.sp.visible = any && Math.hypot(B.x - P.x, B.z - P.z) < 80; }
  }
  function dispose() {
    S.dead = true; V2.collide = baseCollide; G.mmActor = null; G.worldBoss = null;
    for (const L of S.npcs) { root.remove(L.a.root); L.a.dispose && L.a.dispose(); } for (const g of S.guards) { root.remove(g.a.root); g.a.dispose(); }
    for (const r of S.rings) { root.remove(r.m); r.m.material.dispose(); } ringGeo.dispose(); for (const m of Object.values(MK)) { m.map.dispose(); m.dispose(); }
    S.npcs = []; S.guards = []; S.rings = [];
  }
  const api = { update, onKill, use, journal, marks, dispose, ensureLoaded, state: S, spawn, AI };
  return api;
}
