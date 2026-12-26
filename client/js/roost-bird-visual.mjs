// Shared Roost chicken visual applier: feather/comb finish, eyewear, neckwear, character look,
// plus procedural skill gear (Running anklets, Swimming float collar, Flying wing plumes,
// Climbing spur wraps) driven by skill levels 0..3.
// Used by the Roost arena / companion bird, the Chicken Run race & yard bird, and the
// Roost shop 3D preview so every view of a chicken matches. All attachments are original
// procedural meshes parented to the hen's rig bones in bind pose (no extra downloads).
import * as THREE from 'three';
import { ROOST_FINISHES, ROOST_ACCESSORIES, roostLook } from './chicken-arena-core.mjs';
import { VISUAL_SKILLS, cyberTierForLevels } from './roost-shop-core.mjs';
export { cyberTierForLevels };

const matte = (color, emissive = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, emissive, ...more });
const brass = matte(0xb87b43, 0, { metalness: .55, roughness: .38 }), blackwood = matte(0x241711);
const red = matte(0xe96e50, 0x401710);
const orb = new THREE.SphereGeometry(1, 10, 7);
function shape(root, mat, x, y, z, a, b, c) {
  const mesh = new THREE.Mesh(orb, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(a, b, c);
  root.add(mesh);
  return mesh;
}
const box = (root, mat, w, h, d, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
};

export const SKILL_GEAR_NAMES = Object.freeze({
  speed: 'Running anklets', swimming: 'Swimming float collar', flying: 'Flying wing plumes', climbing: 'Climbing spur wraps',
});

// Clone feather/comb materials once per mesh so finishes never bleed into shared GLB materials.
export function prepareBirdMaterials(figure) {
  const mats = [];
  figure.traverse(o => {
    if (o.isSkinnedMesh) o.frustumCulled = false;
    if (!o.isMesh) return;
    const original = Array.isArray(o.material) ? o.material : [o.material];
    const next = original.map(m => m.clone());
    o.material = Array.isArray(o.material) ? next : next[0];
    mats.push(...next);
  });
  return mats;
}

export function applyBirdFinish(mats, { palette, mutation, look } = {}) {
  const strength = (look?.intensity ?? 0) / 100;
  const feathers = new THREE.Color(palette?.feathers ?? mutation?.color ?? 0xe9c68d);
  const comb = new THREE.Color(palette?.comb ?? (mutation?.id === 'copper' ? 0xc5793f : 0xcb473b));
  if (look) {
    feathers.lerp(new THREE.Color(look.alignment < 0 ? 0x4b2539 : 0xf8ddb2), Math.abs(look.alignment) * strength * .0058);
    comb.lerp(new THREE.Color(look.fear > 0 ? 0x9c36cd : 0xfca381), Math.abs(look.fear) * strength * .007);
  }
  for (const mat of mats) {
    if (mat.name === 'Arena feathers') mat.color.copy(feathers);
    if (mat.name === 'Arena comb') mat.color.copy(comb);
  }
  return feathers;
}

const boneOf = (figure, ...names) => { for (const n of names) { const b = figure.getObjectByName(n); if (b) return b; } return null; };

// bind: the group holding the figure (bind-pose coordinate space used by the original gear).
export function createRoostBirdVisual(bind, figure) {
  const anchors = {
    face: boneOf(figure, 'Head'), neck: boneOf(figure, 'Bone004', 'Bone.004'),
    body: boneOf(figure, 'Backbone'), legL: boneOf(figure, 'Leg_L.001', 'Leg_L001'), legR: boneOf(figure, 'Leg_R.001', 'Leg_R001'),
  };
  const active = {}, items = {}, inverseBind = {};
  let character, mats = null;
  bind.updateMatrixWorld(true);
  for (const [slot, bone] of Object.entries(anchors)) if (bone) inverseBind[slot] = bone.matrixWorld.clone().invert();
  const attach = (group, slot) => {
    const bone = anchors[slot];
    if (bone) { group.applyMatrix4(inverseBind[slot]); bone.add(group); } else bind.add(group);
    return group;
  };

  function build(slot, id) {
    const group = new THREE.Group();
    group.name = `roost-gear-${slot}-${id}`;
    if (slot === 'face') {
      const frame = id === 'brass' ? brass : blackwood;
      const lens = matte(id === 'brass' ? 0x43a5bf : 0x574a74, id === 'brass' ? 0x174a64 : 0x37274b);
      for (const sign of [-1, 1]) {
        const x = sign * .065;
        shape(group, frame, x, 1.555, .431, .066, .052, .027);
        shape(group, lens, x, 1.555, .452, .052, .039, .013);
        box(group, frame, .021, .017, .11, sign * .126, 1.557, .388);
      }
      box(group, frame, .055, .017, .025, 0, 1.566, .445);
    } else {
      const cloth = matte(id === 'captain' ? 0xd5293b : 0x217d88);
      const loop = new THREE.Mesh(new THREE.TorusGeometry(.145, .034, 8, 18), cloth);
      loop.rotation.x = Math.PI / 2 + .16;
      loop.scale.y = 1.08;
      loop.position.set(0, 1.19, .333);
      group.add(loop);
      const knot = shape(group, cloth, .08, 1.172, .483, .069, .05, .04);
      knot.rotation.z = .25;
      const tail = new THREE.Mesh(new THREE.ConeGeometry(.076, .179, 3), cloth);
      tail.position.set(.047, 1.104, .491);
      tail.rotation.z = 2.84;
      group.add(tail);
    }
    return attach(group, slot);
  }
  function buildCharacter() {
    const group = new THREE.Group(); group.name = 'roost-character-style';
    const browMat = matte(0x63334a);
    const crest = matte(0x75328c, 0x200529);
    const eyebrows = [-1, 1].map(side => box(group, browMat, .112, .025, .027, side * .085, 1.631, .446));
    const spikes = [-1, 1].map(side => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(.053, .22, 6), crest);
      horn.position.set(side * .107, 1.738, .335); horn.rotation.z = side * -.35; group.add(horn);
      return horn;
    });
    attach(group, 'face');
    return { group, eyebrows, spikes, browMat, crest };
  }

  // ---- procedural skill gear -------------------------------------------------------------
  const leather = matte(0x6b3b22, 0, { roughness: .7 }), strap = matte(0x2c1d16, 0, { roughness: .6 });
  const gold = matte(0xe0b14a, 0x3a2505, { metalness: .7, roughness: .3 });
  const floatMat = matte(0xf28b3c, 0, { roughness: .55 }), floatStripe = matte(0xf6efe2, 0, { roughness: .55 });
  const plumeMats = [matte(0xf4efe6, 0, { roughness: .9 }), matte(0xd9ecf5, 0, { roughness: .9 }), matte(0xbfe3f2, 0x0a2230, { roughness: .8 })];
  const steel = matte(0xb9c0c7, 0, { metalness: .85, roughness: .28 });

  function buildSkill(skill, level) {
    const group = new THREE.Group();
    const parts = [];
    group.name = `roost-skill-${skill}-lv${level}`;
    if (skill === 'speed') {
      // Leather racing anklets with a brass buckle; level 2+ adds a gold band, level 3 adds a small spur flag.
      for (const side of ['L', 'R']) {
        const leg = new THREE.Group();
        const band = new THREE.Mesh(new THREE.TorusGeometry(.07, .022 + level * .004, 8, 18), leather);
        band.rotation.x = Math.PI / 2; leg.add(band);
        const buckle = box(leg, brass, .03, .026, .012, 0, 0, .085);
        buckle.rotation.x = 0;
        if (level >= 2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(.072, .008, 6, 18), gold); ring.rotation.x = Math.PI / 2; ring.position.y = .035; leg.add(ring); }
        if (level >= 3) { const flag = new THREE.Mesh(new THREE.ConeGeometry(.03, .11, 3), red); flag.rotation.z = side === 'L' ? -1.4 : 1.4; flag.position.set(side === 'L' ? .1 : -.1, .02, -.02); leg.add(flag); }
        leg.position.set(side === 'L' ? .16 : -.16, .27, .0);
        attach(leg, side === 'L' ? 'legL' : 'legR');
        parts.push(leg);
      }
      group.userData.parts = parts;
      return group;
    }
    if (skill === 'swimming') {
      // Inflatable float collar at the base of the neck; higher levels add stripes and side floats.
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.19 + level * .012, .05 + level * .008, 10, 24), floatMat);
      ring.rotation.x = Math.PI / 2 + .16; ring.position.set(0, 1.13, .31); group.add(ring);
      if (level >= 2) for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const s = box(group, floatStripe, .035, .075, .035, Math.sin(a) * .2, 1.13, .31 + Math.cos(a) * .2);
        s.rotation.y = a;
      }
      if (level >= 3) for (const side of [-1, 1]) shape(group, floatMat, side * .25, 1.12, .27, .07, .06, .1);
      return attach(group, 'neck');
    }
    if (skill === 'flying') {
      // Layered flight plumes along the wing edges; more and longer feathers per level.
      const count = 2 + level;
      for (const side of [-1, 1]) {
        for (let i = 0; i < count; i++) {
          const len = .26 + level * .05 + i * .025;
          const feather = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), plumeMats[Math.min(level - 1, 2)]);
          feather.scale.set(.045, .018, len / 2);
          feather.position.set(side * (.27 + i * .035), .98 - i * .035, -.02 - i * .07);
          feather.rotation.set(-.25, side * (.55 + i * .16), side * .35);
          group.add(feather);
        }
      }
      return attach(group, 'body');
    }
    // climbing: leather leg wraps with steel spurs; longer spurs and extra studs per level.
    for (const side of ['L', 'R']) {
      const leg = new THREE.Group();
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(.05, .054, .07 + level * .012, 12, 1, true), strap);
      leg.add(wrap);
      leg.position.set(side === 'L' ? .16 : -.16, .3, .0);
      const spur = new THREE.Mesh(new THREE.ConeGeometry(.014, .07 + level * .035, 7), steel);
      spur.rotation.x = -Math.PI / 2 + .25; spur.position.set(0, -.005, -.07 - level * .015); leg.add(spur);
      if (level >= 2) for (let k = 0; k < level; k++) shape(leg, brass, Math.sin(k * 2.1) * .066, .02, Math.cos(k * 2.1) * .066, .012, .012, .012);
      attach(leg, side === 'L' ? 'legL' : 'legR');
      parts.push(leg);
    }
    group.userData.parts = parts;
    return group;
  }


  // ---- cybernetic upgrades (progressive with total skill levels) ---------------------------
  // Tier 1: cyber-optic visor with glowing eye. Tier 2: + brushed titanium wing & chest plates.
  // Tier 3: + servo pistons on the legs and emissive cyan trim lines.
  const titanium = matte(0xc3ccd4, 0, { metalness: .9, roughness: .32 });
  const gunmetal = matte(0x3a4048, 0, { metalness: .8, roughness: .4 });
  const cyberGlow = new THREE.MeshStandardMaterial({ color: 0x39e6ff, emissive: 0x1fd2ff, emissiveIntensity: 1.6, roughness: .3 });
  const cyberTrim = new THREE.MeshStandardMaterial({ color: 0x7ff4ff, emissive: 0x39e6ff, emissiveIntensity: 1.2, roughness: .35 });
  function buildCyber(tier) {
    const group = new THREE.Group(); group.name = 'roost-cyber-tier' + tier;
    const parts = [];
    const head = new THREE.Group();
    box(head, titanium, .21, .04, .03, 0, 1.552, .458);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(.026, .026, .014, 14), cyberGlow);
    eye.rotation.x = Math.PI / 2; eye.position.set(.062, 1.552, .468); head.add(eye);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.03, .006, 6, 16), titanium);
    rim.position.set(.062, 1.552, .47); head.add(rim);
    if (tier >= 3) box(head, cyberTrim, .2, .006, .032, 0, 1.576, .456);
    attach(head, 'face'); parts.push(head);
    if (tier >= 2) {
      const body = new THREE.Group();
      const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), titanium);
      chest.scale.set(.17, .15, .06); chest.position.set(0, .84, .31); body.add(chest);
      for (const side of [-1, 1]) {
        const plate = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), titanium);
        plate.scale.set(.045, .14, .23); plate.position.set(side * .41, .92, -.02); plate.rotation.z = side * .2; body.add(plate);
        if (tier >= 3) box(body, cyberTrim, .008, .012, .3, side * .45, .95, -.02);
      }
      if (tier >= 3) box(body, cyberTrim, .16, .008, .012, 0, .8, .25);
      attach(body, 'body'); parts.push(body);
    }
    if (tier >= 3) {
      for (const side of ['L', 'R']) {
        const leg = new THREE.Group();
        const piston = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .16, 10), gunmetal);
        piston.position.set(side === 'L' ? .035 : -.035, .02, -.03); leg.add(piston);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .1, 8), titanium);
        rod.position.set(side === 'L' ? .035 : -.035, -.09, -.03); leg.add(rod);
        const joint = new THREE.Mesh(new THREE.SphereGeometry(.024, 10, 8), titanium);
        joint.position.set(0, .08, 0); leg.add(joint);
        const band = new THREE.Mesh(new THREE.TorusGeometry(.052, .006, 6, 16), cyberTrim);
        band.rotation.x = Math.PI / 2; band.position.y = -.05; leg.add(band);
        leg.position.set(side === 'L' ? .16 : -.16, .42, .02);
        attach(leg, side === 'L' ? 'legL' : 'legR'); parts.push(leg);
      }
    }
    group.userData.parts = parts;
    return group;
  }
  const cyberItems = {};
  let cyberActive = null;

  // ---- INFAMOUS tactical micro-laser ---------------------------------------------------------
  const anodized = matte(0x8d959e, 0, { metalness: .9, roughness: .28 });
  const anodizedEdge = matte(0x6d1620, 0, { metalness: .8, roughness: .3 });
  const harness = matte(0x1b1714, 0, { roughness: .75 });
  const emitterLens = new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff1a1a, emissiveIntensity: .35, roughness: .2 });
  let laser = null;
  function buildLaser() {
    const head = new THREE.Group(); head.name = 'roost-laser-attachment';
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(.034, .038, .17, 14), anodized);
    housing.rotation.x = Math.PI / 2; housing.position.set(.13, 1.7, .4); housing.scale.set(1.9, 1.6, 1.9); head.add(housing);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(.041, .041, .025, 14), anodizedEdge);
    collar.rotation.x = Math.PI / 2; collar.position.set(.1, 1.64, .51); collar.scale.set(1.4, 1, 1.4); head.add(collar);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.027, 16), emitterLens);
    lens.position.set(.1, 1.64, .504); lens.scale.setScalar(1.7); head.add(lens);
    box(head, anodizedEdge, .012, .018, .05, .1, 1.682, .37);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(.105, .012, 6, 22), harness);
    strap.rotation.y = Math.PI / 2; strap.position.set(0, 1.6, .36); head.add(strap);
    box(head, gunmetal, .07, .03, .06, .06, 1.61, .37);
    attach(head, 'face');
    return head;
  }
  function applyLaser(on, powered) {
    if (on) { laser ??= buildLaser(); laser.visible = true; }
    else if (laser) laser.visible = false;
    emitterLens.emissiveIntensity = on && powered ? 2.6 : .35;
  }

  const skillItems = {};
  const skillActive = {};
  const setSkillVisible = (g, v) => { if (!g) return; g.visible = v; for (const p of g.userData.parts || []) p.visible = v; };

  function applyGear(outfit, rawLook) {
    for (const slot of ['face', 'neck']) {
      const id = Object.hasOwn(ROOST_ACCESSORIES[slot], outfit?.[slot]) ? outfit[slot] : 'none';
      if (active[slot]) active[slot].visible = false;
      active[slot] = id === 'none' ? null : (items[slot + id] ??= build(slot, id));
      if (active[slot]) active[slot].visible = true;
    }
    if (!rawLook || !rawLook.intensity || !(rawLook.temperament || rawLook.fear)) {
      if (character) character.group.visible = false;
      return;
    }
    const look = roostLook(rawLook), strength = look.intensity / 100;
    character ??= buildCharacter();
    character.group.visible = true;
    const expression = look.temperament * strength / 100, spooky = look.fear * strength / 100;
    character.browMat.color.setHex(expression < 0 ? 0x661e22 : 0x966250);
    character.crest.color.setHex(look.alignment < 0 ? 0x8e3079 : 0x534c9c);
    character.crest.emissive.setHex(look.alignment < 0 ? 0x320412 : 0x1c1657);
    character.eyebrows.forEach((b, i) => {
      b.visible = Math.abs(expression) > .02;
      b.rotation.z = (i === 0 ? -1 : 1) * expression * .69;
      b.scale.x = .7 + Math.abs(expression) * .65;
    });
    character.spikes.forEach(h => { h.visible = spooky > .02; h.scale.set(spooky, spooky, spooky); });
  }

  function applySkills(levels) {
    for (const skill of VISUAL_SKILLS) {
      const level = Math.max(0, Math.min(3, Math.floor(Number(levels?.[skill]) || 0)));
      setSkillVisible(skillActive[skill], false);
      skillActive[skill] = level ? (skillItems[skill + level] ??= buildSkill(skill, level)) : null;
      setSkillVisible(skillActive[skill], true);
    }
  }

  function applyCyber(tier) {
    tier = Math.max(0, Math.min(3, Math.floor(Number(tier) || 0)));
    setSkillVisible(cyberActive, false);
    cyberActive = tier ? (cyberItems[tier] ??= buildCyber(tier)) : null;
    setSkillVisible(cyberActive, true);
  }

  // apply({ outfit, look, levels, palette, mutation, cyber, laser, laserPowered })
  const apply = (state = {}) => {
    applyGear(state.outfit, state.look);
    applySkills(state.levels);
    applyCyber(state.cyber ?? cyberTierForLevels(state.levels));
    applyLaser(!!state.laser, !!state.laserPowered);
    if (state.tint !== false && (state.palette || state.mutation || state.look)) {
      mats ??= prepareBirdMaterials(figure);
      applyBirdFinish(mats, state);
    }
  };
  apply.visibleSkills = () => VISUAL_SKILLS.filter(s => skillActive[s]);
  return apply;
}

export function paletteForFinish(finish) {
  return Object.hasOwn(ROOST_FINISHES, finish) ? ROOST_FINISHES[finish] : ROOST_FINISHES.natural;
}
