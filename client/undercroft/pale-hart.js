// The Pale Hart, enterable: a low-poly inn cell (hearth, bar, tables, alcove bed),
// Odran on the existing dialogue view, two patrons on the existing gossip lines,
// and Senn the bard on a positional WebAudio lute. Exterior world is hidden while
// you are inside so phones are not drawing the vale at the same time.
// Geometry and the tune are original. Folk bodies are the CC0 Quaternius heroes already loaded.
import { audio } from './sfx.js';
import { POIS } from './dawnmere-gen.mjs';
import { tally as tallyDeed } from './deeds.mjs';
import {
  ROOM, SPOTS, exteriorDoor, collideRoom, rentLabel, rentChoices,
  applyRent, applyRest, restedBuff, REST_SEC, patronLine, PATRONS,
} from './pale-hart.mjs';

const MELODY = [0, 3, 7, 10, 7, 3, 0, -2, 0, 5, 7, 3]; // semitones over G3, a slow inn tune
const ROOT = 196;

export function createPaleHart({ THREE, scene, camera, renderer, cam, Hero, Life, UI, SFX, G, persist }) {
  const state = { inside: false, busy: false, attached: false, origin: null, yaw: 0.15, floor: 0, saved: null, bard: null, lute: null, fire: null, light: null, candles: [], group: null, tune: null, tuneT: 0, tuneI: 0 };
  const mats = [];
  const geos = [];

  function mat(color, opts = {}) {
    const m = new THREE.MeshLambertMaterial({ color, ...opts });
    mats.push(m);
    return m;
  }
  const wood = mat(0x6b4428);
  const woodD = mat(0x3e2918);
  const plaster = mat(0xcbb892);
  const stone = mat(0x6a6258);
  const stoneD = mat(0x4a4038);
  const cloth = mat(0x7a2e2a);
  const clothG = mat(0x8a6a32);
  const straw = mat(0xc4a15a);
  const iron = mat(0x3a3c40);
  const ember = new THREE.MeshBasicMaterial({ color: 0xffb050 });
  mats.push(ember);

  function box(material, w, h, d, x, y, z, parent) {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    const m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    m.castShadow = false;
    m.receiveShadow = false;
    (parent || state.group).add(m);
    return m;
  }
  function cyl(material, rt, rb, h, x, y, z, seg = 8) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geos.push(g);
    const m = new THREE.Mesh(g, material);
    m.position.set(x, y, z);
    m.castShadow = false;
    m.receiveShadow = false;
    state.group.add(m);
    return m;
  }

  function buildRoom(tier) {
    const g = new THREE.Group();
    g.name = 'pale-hart';
    g.visible = false;
    state.group = g;
    const H = ROOM.h, hx = ROOM.hx, hz = ROOM.hz;
    const floor = box(woodD, hx * 2, 0.16, hz * 2, 0, -0.08, 0); // floor
    floor.receiveShadow = true;
    box(wood, hx * 2, 0.12, hz * 2, 0, H, 0); // ceiling
    // walls, with a door gap on the south (+z) and an alcove opening on the east
    const t = 0.28;
    box(plaster, hx * 2 + t, H, t, 0, H / 2, -hz); // north
    box(plaster, t, H, hz * 2, -hx, H / 2, 0); // west
    // south, split by the door
    box(plaster, 5.6, H, t, -4.2, H / 2, hz);
    box(plaster, 5.6, H, t, 4.2, H / 2, hz);
    box(woodD, 1.7, 0.28, t, 0, H - 0.14, hz);
    // east wall, split so the alcove reads as a side room
    box(plaster, t, H, 4.2, hx, H / 2, 3.4);
    box(plaster, t, H, 2.4, hx, H / 2, -4.4);
    box(wood, 0.18, H, 0.18, hx - 0.1, H / 2, -1.5);
    // beams
    for (const z of [-3.2, 0, 3.2]) box(woodD, hx * 2 - 0.4, 0.18, 0.28, 0, H - 0.16, z);
    // windows: warm glass, no extra lights
    const glass = mat(0xffd090, { emissive: 0xffb050, emissiveIntensity: 0.85 });
    box(woodD, 1.15, 1.35, 0.08, -4.2, 1.7, hz - 0.05);
    box(glass, 0.9, 1.05, 0.06, -4.2, 1.75, hz + 0.02);
    box(woodD, 1.15, 1.35, 0.08, 3.4, 1.7, hz - 0.05);
    box(glass, 0.9, 1.05, 0.06, 3.4, 1.75, hz + 0.02);
    // hearth
    const hs = SPOTS.hearth;
    box(stoneD, 2.5, 1.7, 0.7, hs.x, 0.85, hs.z - 0.15);
    box(stone, 1.5, 0.9, 0.45, hs.x, 0.45, hs.z + 0.15);
    const hearthGlow = mat(0xffb060, { emissive: 0xff6a20, emissiveIntensity: 0.9 });
    box(hearthGlow, 0.9, 0.28, 0.32, hs.x, 0.32, hs.z + 0.28);
    box(stone, 2.7, 0.22, 0.85, hs.x, 1.75, hs.z - 0.1);
    cyl(stoneD, 0.18, 0.22, 1.3, hs.x, 2.55, hs.z - 0.35, 6);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), ember);
    geos.push(flame.geometry);
    flame.position.set(hs.x, 0.55, hs.z + 0.22);
    flame.name = 'hart-flame';
    g.add(flame);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.push(glowMat);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), glowMat);
    geos.push(glow.geometry);
    glow.position.set(hs.x, 0.7, hs.z + 0.35);
    g.add(glow);
    state.fire = { flame, glow };
    const n = tier === 'low' ? 8 : 16;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 0.45, Math.random() * 0.8, (Math.random() - 0.5) * 0.3], i * 3);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geos.push(pg);
    const sparks = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffc070, size: tier === 'low' ? 0.09 : 0.07, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    sparks.position.set(hs.x, 0.45, hs.z + 0.2);
    sparks.frustumCulled = false;
    g.add(sparks);
    state.fire.sparks = sparks;
    state.fire.pos = pos;
    // Hearth throws one shadow on the low tier (a spot, one map, 256 px). Candles do not.
    const spot = new THREE.SpotLight(0xffb060, tier === 'low' ? 9 : 5, 16, 1.05, 0.7, 1.15);
    spot.position.set(hs.x, 2.4, hs.z + 0.2);
    spot.target.position.set(0.1, 1.05, 2.4);
    spot.castShadow = tier === 'low';
    if (tier === 'low') {
      spot.shadow.mapSize.set(256, 256);
      spot.shadow.bias = -0.001;
      spot.shadow.normalBias = 0.04;
      spot.shadow.camera.near = 0.4;
      spot.shadow.camera.far = 14;
    }
    g.add(spot, spot.target);
    state.light = spot;
    const fill = new THREE.PointLight(0xffc090, tier === 'low' ? 2.2 : 1.2, 7, 2);
    fill.castShadow = false;
    fill.position.set(hs.x, 1.2, hs.z + 0.7);
    g.add(fill);
    state.hearthFill = fill;
    // antlers over the hearth (the pale hart)
    const antler = mat(0xe6d7b8);
    for (const s of [-1, 1]) {
      const a = cyl(antler, 0.03, 0.05, 0.7, hs.x + s * 0.22, 2.15, hs.z - 0.05, 5);
      a.rotation.z = s * 0.7;
      a.rotation.x = 0.3;
    }
    // bar, just in front of Odran
    box(woodD, 2.5, 0.95, 0.7, -1.95, 0.48, -3.45);
    box(wood, 2.6, 0.1, 0.82, -1.95, 0.98, -3.4);
    cyl(woodD, 0.12, 0.14, 0.7, -3.05, 0.35, -3.15, 6);
    cyl(woodD, 0.12, 0.14, 0.7, -0.9, 0.35, -3.15, 6);
    for (const x of [-2.5, -1.9, -1.3]) box(clothG, 0.1, 0.22, 0.1, x, 1.18, -3.35);
    // tables and benches
    table(-3.55, 0.15);
    table(3.35, 0.55);
    lantern(-1.95, 1.12, -3.32);
    lantern(-3.55, 0.82, 0.15);
    lantern(3.35, 0.82, 0.55);
    // stools near the bard
    cyl(woodD, 0.22, 0.24, 0.45, SPOTS.bard.x, 0.23, SPOTS.bard.z + 0.05, 6);
    // alcove bed
    box(woodD, 1.7, 0.35, 2.0, 5.75, 0.28, -3.4);
    box(straw, 1.5, 0.16, 1.75, 5.75, 0.5, -3.35);
    box(cloth, 1.5, 0.06, 1.1, 5.75, 0.58, -3.15);
    box(clothG, 0.5, 0.1, 0.36, 5.75, 0.64, -4.16);
    box(wood, 0.08, 1.4, 1.1, 6.85, 1.2, -3.3); // curtain against the east wall, out of the bed view
    box(cloth, 0.05, 1.2, 0.9, 6.78, 1.1, -3.3);
    // rug in front of the hearth
    box(cloth, 2.4, 0.02, 1.6, 0, 0.02, -3.3);
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    floor.receiveShadow = true;
    scene.add(g);
    return g;
  }

  function lantern(x, y, z) {
    cyl(iron, 0.045, 0.055, 0.14, x, y, z, 6);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), ember);
    geos.push(flame.geometry);
    flame.position.set(x, y + 0.12, z);
    state.group.add(flame);
    const L = new THREE.PointLight(0xffc888, 1.4, 6.2, 2);
    L.castShadow = false;
    L.position.set(x, y + 0.22, z);
    state.group.add(L);
    state.candles.push(L);
  }

  function table(x, z) {
    box(wood, 1.7, 0.08, 0.85, x, 0.72, z);
    box(woodD, 0.1, 0.7, 0.1, x - 0.7, 0.35, z - 0.32);
    box(woodD, 0.1, 0.7, 0.1, x + 0.7, 0.35, z - 0.32);
    box(woodD, 0.1, 0.7, 0.1, x - 0.7, 0.35, z + 0.32);
    box(woodD, 0.1, 0.7, 0.1, x + 0.7, 0.35, z + 0.32);
    box(woodD, 1.5, 0.1, 0.32, x, 0.42, z - 0.62);
    box(woodD, 1.5, 0.1, 0.32, x, 0.42, z + 0.62);
  }

  function spotFor(id) { return id === 'odran' ? SPOTS.keeper : (SPOTS[id] || null); }

  function findInn(vale) {
    const p = POIS.find(x => x.id === 'inn');
    if (!p) return null;
    const inn = { x: p.x, z: p.z };
    let yaw = 0.15;
    if (vale.root) {
      vale.root.traverse(o => {
        if (!o.position || !o.children || o.children.length < 5) return;
        if (Math.abs(o.position.x - inn.x) < 0.25 && Math.abs(o.position.z - inn.z) < 0.25) yaw = o.rotation.y || yaw;
      });
    }
    return { inn, yaw };
  }

  function wpos(spot) {
    return { x: state.origin.x + spot.x, z: state.origin.z + spot.z };
  }

  function shield(list) {
    for (const it of list) {
      if (!it || it._hart || (it.kind && String(it.kind).startsWith('hart-'))) continue;
      const prev = it.when;
      it.when = () => !state.inside && (!prev || prev());
      it._hart = true;
    }
  }

  function pushTalk(list) {
    const add = (spot, kind, verb, label) => {
      const p = wpos(spot);
      list.push({ kind, id: spot.id, x: p.x, z: p.z, r: spot.r, verb, label, when: () => state.inside, _hartSpot: spot });
    };
    add(SPOTS.keeper, 'inn', 'Talk', 'to Odran, keeper of the Pale Hart');
    add(SPOTS.millie, 'villager', 'Talk', 'to Millie');
    add(SPOTS.harl, 'villager', 'Talk', 'to Harl');
    const bed = wpos(SPOTS.bed);
    list.push({ kind: 'hart-bed', id: 'bed', x: bed.x, z: bed.z, r: SPOTS.bed.r, verb: 'Rest', label: 'in the alcove bed', when: () => state.inside && !state.rest });
    const bard = wpos(SPOTS.bard);
    list.push({ kind: 'hart-bard', id: 'senn', x: bard.x, z: bard.z, r: SPOTS.bard.r, verb: 'Listen', label: 'to Senn the bard', when: () => state.inside });
    const exit = wpos(SPOTS.exit);
    list.push({ kind: 'hart-door', id: 'leave', x: exit.x, z: exit.z, r: SPOTS.exit.r, verb: 'Leave', label: 'the Pale Hart', when: () => state.inside });
  }

  // Called from the existing topic list, just before the dialogue view opens.
  function dress({ fid, items, line }) {
    if (!state.inside || !items) return { line };
    if (fid === 'odran' && items.some(i => i.id === 'bye') && !items.some(i => String(i.id).startsWith('c:') || String(i.id).startsWith('hart:'))) {
      const bye = items.findIndex(i => i.id === 'bye');
      items.splice(bye >= 0 ? bye : items.length, 0, { id: 'hart:rent', label: rentLabel(G.save), kind: 't' });
    }
    if (PATRONS.includes(fid) && items.some(i => i.id === 'rumors') && line && line.charAt(0) !== '\u201c' && line.charAt(0) !== '"') {
      const day = Math.floor(((G.weather && G.weather.hourTotal) || 0) / 24);
      const fromLife = Life && Life.gossip ? Life.gossip(G.save, { day, id: fid }) : [];
      const gossipLine = (fromLife && fromLife[0]) || patronLine(G.save, fid, day);
      if (gossipLine && !line.includes(gossipLine.slice(0, 28))) line = line.replace(/\s*$/, ' ') + gossipLine;
    }
    return { line };
  }

  function openRent(ctx) {
    const view = rentChoices(G.save);
    const f = G.dialog && G.dialog.f;
    const role = f ? f.role : 'keeper of the Pale Hart';
    UI.dialog({
      name: 'Odran', role, line: view.line,
      items: view.choices.map(c => ({ id: 'hart:' + c.id, label: c.label, kind: c.id === 'pay' ? 'c' : 'bye', dis: !!c.dis, why: c.why || '' })),
      onPick: id => {
        if (id !== 'hart:pay') { ctx.show(ctx.line); return; }
        const r = applyRent(G.save);
        if (r.ok && r.cost > 0) { try { SFX.play('coins'); } catch (e) { /* audio optional */ } UI.msg('−' + r.cost + ' gold'); }
        else if (r.ok) UI.msg('The night is on the house.', 'g');
        else UI.msg(r.reason === 'poor' ? 'Not enough gold.' : 'The room is already yours.');
        try { persist && persist(); } catch (e) { /* save is best-effort */ }
        UI.dialog({ name: 'Odran', role, line: r.line, items: [{ id: 'bye', label: 'Goodbye', kind: 'bye' }], onPick: () => ctx.bye() });
      },
    });
  }

  function fade(fn) {
    let e = document.getElementById('valeFade');
    if (!e) { e = document.createElement('div'); e.id = 'valeFade'; document.body.appendChild(e); }
    e.classList.add('on');
    setTimeout(() => { try { fn(); } finally { requestAnimationFrame(() => e.classList.remove('on')); } }, 280);
  }

  function rememberExterior() {
    const vale = G.vale;
    state.saved = {
      folk: (G.folkLife || []).map(L => ({ L, x: L.x, z: L.z, yaw: L.yaw })),
      sunI: vale.sun.intensity, sunC: vale.sun.color.clone(),
      hemiI: vale.hemi.intensity, hemiC: vale.hemi.color.clone(), hemiG: vale.hemi.groundColor.clone(),
      ambI: vale.amb.intensity, ambC: vale.amb.color.clone(),
      shadow: vale.sun.castShadow,
      bg: scene.background ? scene.background.clone() : null,
      exp: renderer.toneMappingExposure,
      shadowOn: renderer.shadowMap.enabled,
      shadowType: renderer.shadowMap.type,
    };
  }

  function hideExterior(on) {
    const vale = G.vale;
    if (!vale) return;
    vale.root.visible = !on;
    if (vale.sky) vale.sky.visible = !on;
    if (vale.water) vale.water.visible = !on;
    if (G.loreRoot) G.loreRoot.visible = !on;
    vale.sun.castShadow = on ? false : (G.tier === 'high' && state.saved ? state.saved.shadow : vale.sun.castShadow);
    if (on) {
      // Warm fill so armor and faces read with the player's back to the hearth. The sun does not shadow indoors.
      vale.sun.intensity = G.tier === 'low' ? 0.9 : 0.55;
      vale.sun.color.set(0xffe6c2);
      vale.hemi.intensity = G.tier === 'low' ? 1.25 : 0.8;
      vale.hemi.color.set(0xffe8c4);
      vale.hemi.groundColor.set(0x8a5430);
      vale.amb.intensity = G.tier === 'low' ? 1.05 : 0.62;
      vale.amb.color.set(0xffd7a6);
      scene.background = new THREE.Color(0x2a1a12);
      renderer.toneMappingExposure = G.tier === 'low' ? 1.55 : 1.22;
      if (G.tier === 'low') { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }
      try { SFX.setReverb(0.18); } catch (e) { /* reverb is optional */ }
    } else if (state.saved) {
      const s = state.saved;
      vale.sun.intensity = s.sunI; vale.sun.color.copy(s.sunC);
      vale.hemi.intensity = s.hemiI; vale.hemi.color.copy(s.hemiC); vale.hemi.groundColor.copy(s.hemiG);
      vale.amb.intensity = s.ambI; vale.amb.color.copy(s.ambC);
      renderer.shadowMap.enabled = s.shadowOn;
      if (s.shadowType != null) renderer.shadowMap.type = s.shadowType;
      if (vale.applySky) vale.applySky();
      try { SFX.setReverb(0); } catch (e) { /* ignore */ }
      renderer.toneMappingExposure = s.exp;
    }
  }

  function seatFolk() {
    const byId = id => (G.folkLife || []).find(L => L.f && L.f.id === id);
    for (const id of ['odran', 'millie', 'harl']) {
      const spot = spotFor(id);
      const L = byId(id);
      if (!L || !spot) continue;
      const p = wpos(spot);
      L.a.root.visible = true;
      L.a.root.position.set(p.x, state.floor, p.z);
      const face = G.player ? Math.atan2(G.player.x - p.x, G.player.z - p.z) : spot.yaw;
      const talking = G.dialog && G.dialog.fid === id;
      L.a.root.rotation.y = talking ? face : spot.yaw;
      L.x = p.x; L.z = p.z;
      if (L.it) { L.it.x = p.x; L.it.z = p.z; }
      try { if (L.a.curName !== 'Idle') L.a.play('Idle', { fade: 0.2 }); } catch (e) { /* clip missing is fine */ }
    }
    for (const L of G.folkLife || []) {
      if (!PATRONS.includes(L.f.id) && L.f.id !== 'odran') L.a.root.visible = false;
    }
  }

  function restoreFolk() {
    if (!state.saved) return;
    for (const s of state.saved.folk) {
      s.L.x = s.x; s.L.z = s.z; s.L.yaw = s.yaw;
      if (s.L.it) { s.L.it.x = s.x; s.L.it.z = s.z; }
    }
  }

  function ensureBard() {
    if (state.bard || !G.folk || !Hero) return;
    try {
      const a = new Hero(G.folk, { race: 'human', sex: 'm', skin: 0, hair: 2, hairCol: 1, armor: 'ragged_robe' });
      a.play('Idle');
      const lute = new THREE.Group();
      const body = box(wood, 0.28, 0.06, 0.42, 0, 0, 0, lute);
      body.rotation.z = 0.5;
      box(woodD, 0.06, 0.5, 0.06, 0.05, 0.28, -0.02, lute);
      lute.position.set(0.05, 1.02, 0.32);
      a.root.add(lute);
      a.root.visible = false;
      scene.add(a.root);
      state.bard = a;
      state.lute = lute;
    } catch (e) { state.bard = null; }
  }

  function placeBard() {
    if (!state.bard) return;
    const p = wpos(SPOTS.bard);
    state.bard.root.visible = state.inside;
    state.bard.root.position.set(p.x, state.floor, p.z);
    state.bard.root.rotation.y = SPOTS.bard.yaw;
  }

  function ensureTune() {
    if (state.tune) return;
    const A = audio();
    if (!A) return;
    const { AC, master } = A;
    const gain = AC.createGain();
    gain.gain.value = 0;
    const filter = AC.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1600;
    let panner = null;
    try {
      panner = AC.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.2;
      panner.maxDistance = 14;
      panner.rolloffFactor = 1.15;
    } catch (e) { panner = null; }
    const osc = AC.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = ROOT;
    const g2 = AC.createGain();
    g2.gain.value = 0.55;
    osc.connect(g2); g2.connect(filter); filter.connect(gain);
    if (panner) { gain.connect(panner); panner.connect(master); } else gain.connect(master);
    osc.start();
    state.tune = { AC, osc, gain, panner };
  }

  function tickTune(dt) {
    const t = state.tune;
    if (!t) return;
    const on = state.inside && !G.muted;
    const target = on ? (G.tier === 'low' ? 0.03 : 0.04) : 0;
    try { t.gain.gain.setTargetAtTime(target, t.AC.currentTime, 0.4); } catch (e) { t.gain.gain.value = target; }
    if (!on) return;
    state.tuneT += dt;
    if (state.tuneT > 0.42) {
      state.tuneT = 0;
      state.tuneI = (state.tuneI + 1) % MELODY.length;
      const f = ROOT * Math.pow(2, MELODY[state.tuneI] / 12);
      try { t.osc.frequency.setTargetAtTime(f, t.AC.currentTime, 0.04); } catch (e) { t.osc.frequency.value = f; }
    }
    if (t.panner && state.bard) {
      const p = state.bard.root.position;
      const set = (obj, x, y, z) => {
        if (obj.positionX) { obj.positionX.value = x; obj.positionY.value = y; obj.positionZ.value = z; }
        else if (obj.setPosition) obj.setPosition(x, y, z);
      };
      set(t.panner, p.x, p.y + 1.2, p.z);
      const L = t.AC.listener;
      set(L, camera.position.x, camera.position.y, camera.position.z);
    }
  }

  function fitCamera() {
    if (!state.inside || !G.player || G.dialog) return;
    const P = G.player;
    const portrait = innerHeight > innerWidth;
    const pitch = cam.pitch + (portrait ? 0.06 : 0);
    const mul = portrait ? 1.28 : 1;
    let dist = cam.dist * mul;
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const lx = P.x - state.origin.x, lz = P.z - state.origin.z;
    const hx = ROOM.hx - 0.4, hz = ROOM.hz - 0.4;
    for (let i = 0; i < 10; i++) {
      const cx = lx - fx * dist * Math.cos(pitch);
      const cz = lz - fz * dist * Math.cos(pitch);
      const cy = 1.6 + dist * Math.sin(pitch) + 0.2;
      if (Math.abs(cx) < hx && Math.abs(cz) < hz && cy < ROOM.h - 0.2) break;
      dist *= 0.84;
    }
    const cap = Math.max(2.15, dist / mul);
    if (cam.dist > cap) cam.dist = cap;
  }

  function placePlayer(spot, yaw) {
    const P = G.player;
    if (!P) return;
    const p = wpos(spot);
    P.x = p.x; P.z = p.z; P.y = state.floor; P.vx = P.vz = 0;
    P.yaw = yaw;
    if (cam) { cam.yaw = yaw; cam.pitch = 0.2; cam.dist = innerHeight > innerWidth ? 3.1 : 4.2; }
    G.camInit = false;
    if (P.actor) { P.actor.root.position.set(P.x, P.y, P.z); P.actor.root.rotation.y = P.yaw; }
  }

  function goIn() {
    const vale = G.vale;
    if (!vale || state.inside) return;
    rememberExterior();
    state.inside = true;
    if (state.group) { state.group.visible = true; state.group.position.set(state.origin.x, state.floor, state.origin.z); }
    hideExterior(true);
    ensureBard();
    placeBard();
    seatFolk();
    placePlayer(SPOTS.spawn, SPOTS.spawn.yaw);
    ensureTune();
    if (UI.region) UI.region('The Pale Hart');
    if (UI.banner) UI.banner('The Pale Hart', 'Ashwick · a fire and a bench');
    const P = G.player;
    if (P) { P.state = 'move'; P.actor && P.actor.play && P.actor.play('Idle', { force: true }); }
  }

  function goOut() {
    if (!state.inside) return;
    state.inside = false;
    if (state.group) state.group.visible = false;
    if (state.bard) state.bard.root.visible = false;
    restoreFolk();
    hideExterior(false);
    const door = exteriorDoor(state.origin, state.yaw);
    const P = G.player;
    if (P) {
      P.x = door.x; P.z = door.z; P.vx = P.vz = 0;
      P.y = G.vale ? G.vale.heightAt(P.x, P.z) : state.floor;
      P.yaw = state.yaw; // face out, away from the door
      if (cam) { cam.yaw = P.yaw; cam.dist = 4.6; }
      G.camInit = false;
      P.state = 'move';
      if (P.actor) { P.actor.root.position.set(P.x, P.y, P.z); P.actor.root.rotation.y = P.yaw; }
    }
    if (UI.banner) UI.banner('Ashwick', 'The road is where you left it');
  }

  // Feet on the south of the mattress. The lie pitch sends the head ~1.53 m north, onto the pillow.
  const STAND = { x: 5.35, z: -1.65 };
  const LIE = { x: 5.75, z: -2.63, yaw: 0 };

  function ensureSleepCss() {
    if (document.getElementById('hartSleepCss')) return;
    const s = document.createElement('style');
    s.id = 'hartSleepCss';
    s.textContent = '#hartPick{position:fixed;inset:0;z-index:28;display:flex;align-items:flex-end;justify-content:center;background:rgba(12,8,6,.35);padding:18px}'
      + '#hartPick .panel{width:min(420px,94vw);margin-bottom:8vh}'
      + '#hartPick input[type=range]{width:100%}'
      + '#hartSleep{position:fixed;inset:0;z-index:27;pointer-events:auto;background:radial-gradient(ellipse at center,rgba(90,40,16,.15) 0%,rgba(28,12,8,.78) 72%,rgba(8,4,2,.92) 100%);opacity:0;transition:opacity .6s linear}'
      + '#hartSleep .zzz{position:absolute;left:58%;top:28%;font-family:Georgia,serif;font-size:42px;color:#f3e2c2;letter-spacing:.2em;text-shadow:0 0 12px #ffb060;animation:hartZzz 2.8s ease-in-out infinite}'
      + '#hartSleep .hrs{position:absolute;left:0;right:0;bottom:18%;text-align:center;color:#f6e6cc;font-family:Georgia,serif;font-size:18px}'
      + '@keyframes hartZzz{0%,100%{transform:translateY(0);opacity:.55}50%{transform:translateY(-10px);opacity:1}}'
      + '#hartSleep.low{backdrop-filter:none}#hartSleep.hi{backdrop-filter:blur(2px)}'
      + 'body.hart-rest #acts,body.hart-rest #touch,body.hart-rest #wpn,body.hart-rest #xh,body.hart-rest #ret{display:none!important}';
    document.head.appendChild(s);
  }

  function openPicker() {
    if (!rentOfSafe()) { UI.msg('You have not rented a room. Odran keeps the alcove bed for guests who have paid.'); return; }
    if (state.rest || document.getElementById('hartPick')) return;
    ensureSleepCss();
    document.exitPointerLock && document.exitPointerLock();
    G.modal = 'hartrest';
    const d = document.createElement('div');
    d.id = 'hartPick';
    d.innerHTML = '<div class="panel parch"><h2>Rest</h2><p>The world keeps its hour. How long will you lie down?</p>'
      + '<input id="hartHours" type="range" min="1" max="12" value="8" step="1">'
      + '<p><b id="hartHoursN">8 hours</b> · about 8 seconds</p>'
      + '<p style="display:flex;gap:8px;justify-content:flex-end"><button class="btn dark" id="hartNo" type="button">Not now</button><button class="btn" id="hartGo" type="button">Lie down</button></p></div>';
    document.body.appendChild(d);
    const hours = () => Math.max(1, Math.min(12, +d.querySelector('#hartHours').value || 8));
    const label = d.querySelector('#hartHoursN');
    d.querySelector('#hartHours').oninput = () => { const h = hours(); label.textContent = h + (h === 1 ? ' hour' : ' hours') + ' · about ' + h + (h === 1 ? ' second' : ' seconds'); };
    const close = () => { d.remove(); if (G.modal === 'hartrest' && !state.rest) G.modal = null; };
    d.querySelector('#hartNo').onclick = close;
    d.querySelector('#hartGo').onclick = () => { const h = hours(); close(); beginRest(h); };
  }

  function showSleepVeil() {
    ensureSleepCss();
    let e = document.getElementById('hartSleep');
    if (!e) {
      e = document.createElement('div');
      e.id = 'hartSleep';
      e.className = G.tier === 'low' ? 'low' : 'hi';
      e.innerHTML = '<div class="zzz">Zzz</div><div class="hrs" id="hartHrs"></div>';
      e.onclick = () => finishRest(true);
      document.body.appendChild(e);
    }
    return e;
  }

  function restPose(t) {
    const stand = wpos(STAND), lie = wpos(LIE);
    const climb = Math.min(1, Math.max(0, (t - 0.4) / 0.9));
    const e = climb * climb * (3 - 2 * climb);
    return {
      x: stand.x + (lie.x - stand.x) * e,
      z: stand.z + (lie.z - stand.z) * e,
      y: state.floor + 0.62 * e,
      yaw: (Math.PI / 2) * (1 - e),
      k: e,
      e,
    };
  }

  function beginRest(hours) {
    const P = G.player;
    if (!P || !state.inside || !rentOfSafe()) return;
    const pose = restPose(0);
    state.rest = { chosen: hours, t: 0, x: pose.x, z: pose.z, y: pose.y, yaw: pose.yaw };
    P.x = pose.x; P.z = pose.z; P.y = pose.y; P.yaw = pose.yaw; P.vx = P.vz = 0;
    P.state = 'busy'; P.t = 0; P.busyFor = 999;
    if (P.actor) {
      P.actor.restK = 0;
      try { P.actor.play('HartRest', { force: true, fade: 0.2 }); } catch (e) { /* idle is the lie pose */ }
      P.actor.stowGear(true);
      P.actor.root.position.set(P.x, P.y, P.z);
      P.actor.root.rotation.y = P.yaw;
    }
    document.body.classList.add('hart-rest');
    document.exitPointerLock && document.exitPointerLock();
    G.modal = 'hartrest';
    const veil = showSleepVeil();
    veil.style.opacity = '0';
  }

  function finishRest(early) {
    const rest = state.rest;
    if (!rest) return;
    const slept = Math.max(0, Math.min(rest.chosen, rest.t / REST_SEC));
    const P = G.player, S = G.stats || {};
    const r = applyRest(G.save, {
      chosen: rest.chosen, slept: early ? slept : rest.chosen,
      hp: P && P.hp, hpM: S.hp, mp: P && P.mp, mpM: S.mp, st: P && P.st, stM: S.st, now: Date.now(),
    });
    state.rest = null;
    if (r.ok) tallyDeed(G.save, 'rest');   // Ledger of Deeds (local only); persisted with the rest below
    const veil = document.getElementById('hartSleep'); if (veil) veil.remove();
    if (G.modal === 'hartrest') G.modal = null;
    document.body.classList.remove('hart-rest');
    if (P) {
      if (r.ok) { P.hp = r.hp; P.mp = r.mp; P.st = r.st; }
      const side = wpos(SPOTS.bed);
      P.x = side.x; P.z = side.z; P.y = state.floor; P.vx = P.vz = 0; P.state = 'move'; P.t = 0; P.yaw = Math.PI / 2;
      if (P.actor) {
        P.actor.restK = null;
        P.actor.model.rotation.x = 0;
        P.actor.model.position.y = 0;
        P.actor.stowGear(false);
        try { P.actor.play('Idle', { force: true }); } catch (e) { /* ignore */ }
        P.actor.root.position.set(P.x, P.y, P.z);
        P.actor.root.rotation.y = P.yaw;
      }
    }
    try { if (r.ok) SFX.play('heal'); } catch (e) { /* ignore */ }
    if (r.ok) { UI.banner(r.well ? 'Well Rested' : 'Rested', r.line); UI.msg(r.well ? '+10% experience and stamina for a while.' : 'You feel a little restored.', 'b'); }
    try { persist && persist(); } catch (e) { /* ignore */ }
  }

  const api = {
    get inside() { return state.inside; },
    get anchor() { return state.origin; },
    attach() {
      const vale = G.vale;
      if (!vale || state.attached) return;
      const found = findInn(vale);
      if (!found) return;
      state.origin = { x: found.inn.x, z: found.inn.z };
      state.yaw = found.yaw;
      state.floor = vale.heightAt(found.inn.x, found.inn.z);
      const origH = vale.heightAt;
      const origC = vale.collide;
      vale.heightAt = (x, z) => {
        if (state.rest) { const dx = x - state.rest.x, dz = z - state.rest.z; if (dx * dx + dz * dz < 1.2) return state.rest.y; }
        if (!state.inside) return origH(x, z);
        if (Math.abs(x - state.origin.x) < ROOM.hx + 1.2 && Math.abs(z - state.origin.z) < ROOM.hz + 1.2) return state.floor;
        return origH(x, z);
      };
      vale.collide = (x, z, r, ox, oz) => {
        if (state.rest) return [state.rest.x, state.rest.z];
        return state.inside ? collideRoom(x, z, r, ox, oz, state.origin) : origC(x, z, r, ox, oz);
      };
      state._orig = { heightAt: origH, collide: origC };
      buildRoom(G.tier || 'low');
      state.group.position.set(state.origin.x, state.floor, state.origin.z);
      shield(vale.interact);
      const door = exteriorDoor(state.origin, state.yaw);
      vale.interact.push({ kind: 'hart-door', id: 'enter', x: door.x, z: door.z, r: 1.75, verb: 'Enter', label: 'the Pale Hart', when: () => !state.inside && !state.busy });
      pushTalk(vale.interact);
      state.attached = true;
    },
    use(it) { return useHart(it); },
    dress(d) { return dress(d); },
    onTalk(id, ctx) { if (id === 'hart:rent') openRent(ctx); },
    buff() { return restedBuff(G.save, Date.now()); },
    resting() { return !!state.rest; },
    startRest(h) { beginRest(h); },
    frameSleep(camera, camLook, dt) {
      if (!state.rest) return;
      const r = state.rest;
      if (!r.cam0) r.cam0 = camera.position.clone();
      if (!r.look0) r.look0 = camLook.clone();
      const u = Math.min(1, r.t / 0.8);
      const e = u * u * (3 - 2 * u);
      const lie = wpos(LIE);
      const body = new THREE.Vector3(lie.x, state.floor + 0.72, lie.z - 0.8);
      const want = new THREE.Vector3(body.x - 2.8, body.y + 1.85, body.z + 2.15);
      const look = body;
      camera.position.copy(r.cam0).lerp(want, e);
      camLook.copy(r.look0).lerp(look, e);
    },
    tick(dt) {
      if (!state.attached) return;
      if (state.rest) {
        state.rest.t += dt;
        const P = G.player;
        if (P) {
          const pose = restPose(state.rest.t);
          state.rest.x = pose.x; state.rest.z = pose.z; state.rest.y = pose.y; state.rest.yaw = pose.yaw;
          P.x = pose.x; P.z = pose.z; P.y = pose.y; P.yaw = pose.yaw; P.vx = P.vz = 0;
          P.state = 'busy'; P.busyFor = 999; P.t = 0;
          if (P.actor) {
            P.actor.restK = pose.k;
            P.actor.stowGear(true);
            P.actor.root.position.set(P.x, P.y, P.z);
            P.actor.root.rotation.y = P.yaw;
          }
        }
        const veil = document.getElementById('hartSleep');
        if (veil) {
          const fade = state.rest.t < 1.4 ? 0 : Math.min(0.62, (state.rest.t - 1.4) / 1.15);
          const pulse = 0.92 + Math.sin(state.rest.t * 1.5) * 0.08;
          veil.style.opacity = String(fade * pulse);
          const hrs = veil.querySelector('#hartHrs');
          if (hrs) {
            const slept = Math.min(state.rest.chosen, state.rest.t / REST_SEC);
            hrs.textContent = slept.toFixed(0) + ' / ' + state.rest.chosen + ' hours · tap to wake';
          }
        }
        if (state.rest.t >= state.rest.chosen * REST_SEC) finishRest(false);
      }
      if (state.inside) {
        seatFolk();
        placeBard();
        if (state.bard) state.bard.update(dt);
        if (state.lute) state.lute.rotation.x = Math.sin(performance.now() * 0.008) * 0.1;
        const f = state.fire;
        if (f) {
          const t = performance.now() * 0.001;
          f.flame.scale.setScalar(0.85 + Math.sin(t * 11) * 0.18);
          f.glow.material.opacity = 0.22 + Math.sin(t * 7) * 0.1;
          f.glow.lookAt(camera.position);
          const pos = f.pos;
          for (let i = 0; i < pos.length; i += 3) {
            pos[i + 1] += dt * 0.7;
            if (pos[i + 1] > 1.1) { pos[i] = (Math.random() - 0.5) * 0.4; pos[i + 1] = 0; pos[i + 2] = (Math.random() - 0.5) * 0.25; }
          }
          f.sparks.geometry.attributes.position.needsUpdate = true;
        }
        if (state.light) { const base = G.tier === 'low' ? 9 : 5; state.light.intensity = base + Math.sin(performance.now() * 0.008) * 0.6; }
        if (state.hearthFill) state.hearthFill.intensity = (G.tier === 'low' ? 2.2 : 1.2) + Math.sin(performance.now() * 0.011) * 0.2;
        state.candles.forEach((L, i) => { L.intensity = (G.tier === 'low' ? 1.7 : 1.15) + Math.sin(performance.now() * 0.009 + i * 1.7) * 0.18; });
        for (const e of G.enemies || []) if (e.a && e.a.root) e.a.root.visible = false;
        if (scene.fog) { scene.fog.color.set(0x5a3a28); scene.fog.density = G.tier === 'low' ? 0.006 : 0.008; }
        renderer.toneMappingExposure = G.tier === 'low' ? 1.55 : 1.22;
        if (!state.rest) fitCamera();
        if (UI.region) UI.region('The Pale Hart');
        if (G.dialog && G.dialog.L) {
          const spot = spotFor(G.dialog.fid);
          if (spot && spot.x != null) { const p = wpos(spot); G.dialog.L.x = p.x; G.dialog.L.z = p.z; }
        }
      }
      tickTune(dt);
    },
    // test / screenshot helper: enter without waiting on the fade
    enterNow() { if (!state.attached) api.attach(); goIn(); },
    dispose() {
      try { if (state.inside) { state.inside = false; hideExterior(false); restoreFolk(); } } catch (e) { /* tearing down */ }
      if (state.tune) { try { state.tune.osc.stop(); state.tune.gain.disconnect(); } catch (e) { /* already stopped */ } state.tune = null; }
      if (state.bard) { scene.remove(state.bard.root); try { state.bard.dispose(); } catch (e) { /* ignore */ } state.bard = null; }
      if (state.group) { scene.remove(state.group); state.group = null; }
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      const vale = G.vale;
      if (vale && state._orig) { vale.heightAt = state._orig.heightAt; vale.collide = state._orig.collide; }
      state.attached = false;
    },
  };

  function rentOfSafe() { return !!(G.save && G.save.world && G.save.world.hartRent); }

  function useHart(it) {
    if (!it || !it.kind || !String(it.kind).startsWith('hart-')) return false;
    if (state.busy && it.kind === 'hart-door') return true;
    if (it.kind === 'hart-door') {
      state.busy = true;
      const P = G.player;
      if (P) { P.state = 'busy'; P.t = 0; P.busyFor = 0.35; P.vx = P.vz = 0; }
      fade(() => { if (state.inside) goOut(); else goIn(); state.busy = false; });
      return true;
    }
    if (it.kind === 'hart-bed') { openPicker(); return true; }
    if (it.kind === 'hart-bard') {
      const day = Math.floor(((G.weather && G.weather.hourTotal) || 0) / 24);
      const aside = (Life && Life.gossip ? Life.gossip(G.save, { day, id: 'odran' })[0] : '') || patronLine(G.save, 'odran', day);
      UI.msg(aside ? 'Senn plays, and between verses says, “' + aside + '”' : 'Senn keeps a low tune on a road-lute. The fire keeps time.');
      return true;
    }
    return false;
  }

  return api;
}
