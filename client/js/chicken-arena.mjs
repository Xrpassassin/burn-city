import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BEAT_SECONDS, draftChickens, runExhibition } from './chicken-arena-core.mjs';

const modelURL = new URL('../assets/chicken-arena/blacktide-hen.glb', import.meta.url);
const cssURL = new URL('../chicken-arena.css', import.meta.url);
const matte = (color, emissive = 0) => new THREE.MeshStandardMaterial({ color, roughness: .85, emissive });
const brass = matte(0xb87b43), blackwood = matte(0x241711);
const linen = matte(0x805a4f), canvas = matte(0x422a29);
const red = matte(0xe96e50, 0x401710), blue = matte(0x4cbdca, 0x123643);
const sideMats = [red, blue];
const box = (root, mat, w, h, d, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
  mesh.position.set(x,y,z);
  root.add(mesh);
  return mesh;
};
const orb = new THREE.SphereGeometry(1, 10, 7);
function shape(root, mat, x,y,z, a,b,c) {
  const mesh = new THREE.Mesh(orb, mat);
  mesh.position.set(x,y,z);
  mesh.scale.set(a,b,c);
  root.add(mesh);
  return mesh;
}
function placeRing(root) {
  box(root, blackwood, 6.9, .26, 5.5, 0,.17,0);
  box(root, canvas, 6.53, .06, 5.14, 0,.33,0);
  box(root, linen, .035,.007,4.98,0,.365,0);
  for (const side of [-1,1]) {
    const paint = sideMats[Number(side < 0)];
    box(root, paint, .43,.015,1.15,side*2.9,.363,0);
    for (const z of [-2.62,2.62]) {
      box(root, blackwood,.19,1.15,.19, side*3.34,.68,z);
      shape(root, paint, side*3.34,1.27,z,.13,.13,.13);
    }
    // Open along the spectator side; rail does not block the deck route.
    for (const y of [.64,.94]) box(root, linen,.035,.04,5.19,side*3.34,y,0);
  }
  for (const y of [.64,.94]) {
    box(root, linen,6.59,.04,.04,0,y,2.62);
    for (const s of [-1,1]) box(root, linen,2.24,.04,.04,s*2.18,y,-2.62);
  }
  for (const x of [-1.8,1.8]) box(root,blackwood,.14,1.75,.16,x,1.11,2.68);
  box(root, brass, 1.98,.14,.46,0,.15,-2.89);
}

function scorecard(onStart, onReroll) {
  if (!document.querySelector('link[data-chicken-arena]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = cssURL.href; link.dataset.chickenArena = '';
    document.head.append(link);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'chicken-arena-card';
  dialog.setAttribute('aria-label', 'Blacktide Roost chicken arena');
  // Static markup only. Fighter and result strings are written as text.
  dialog.innerHTML = `<header><div><small>BLACKTIDE PARTY SHIP</small><h2>The Roost</h2></div>
    <form method="dialog"><button class="close" aria-label="Close arena">×</button></form></header>
    <div class="matchup"><div data-side="red"></div><div data-side="blue"></div></div>
    <p class="call" role="status" aria-live="polite"></p>
    <div class="actions"><button type="button" data-fight>Start exhibition</button><button type="button" data-reroll>New lineup</button></div>
    <small>Cartoon exhibition · No wagers or wallet required</small>`;
  const cards = [...dialog.querySelectorAll('[data-side]')].map(node => {
    const title = document.createElement('strong'), desc = document.createElement('span');
    const stats = document.createElement('span'), meter = document.createElement('progress');
    node.append(title, desc, stats, meter);
    return { title, desc, stats, meter };
  });
  const start = dialog.querySelector('[data-fight]');
  const reroll = dialog.querySelector('[data-reroll]');
  const call = dialog.querySelector('.call');
  start.addEventListener('click', onStart);
  reroll.addEventListener('click', onReroll);
  for (const event of ['keydown','keyup','pointerdown','pointerup','click','contextmenu','touchstart','touchend']) {
    dialog.addEventListener(event, e => e.stopPropagation());
  }
  document.body.append(dialog);
  return {
    dialog, call, start, reroll, cards,
    lineup(birds, full) {
      birds.forEach(({name, mutation, stats}, i) => {
        const card = cards[i];
        card.title.textContent = name;
        card.desc.textContent = mutation.name;
        card.desc.title = mutation.hint;
        card.stats.textContent = `PWR ${stats.power} · SPD ${stats.speed} · STA ${stats.stamina}`;
        card.meter.setAttribute('aria-label', `${name} stamina`);
        card.meter.max = full[i]; card.meter.value = full[i];
      });
    },
  };
}

export function createChickenArena({ root, x, y, z, scale, mark }) {
  const ring = new THREE.Group();
  ring.name = 'The Roost · Chicken Arena';
  ring.position.set(x, y, z);
  ring.scale.setScalar(scale);
  root.add(ring);
  placeRing(ring);
  mark(ring);
  const anchors = [1,-1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 2.15,.385,0);
    pivot.rotation.y = -side * Math.PI/2;
    ring.add(pivot);
    return pivot;
  });
  const tables = [[], []];
  let ui, loaded, loading, birds, result, elapsed = 0, lastBeat = -1, running = false, loadFailed = false, celebration = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const resetPose = () => anchors.forEach((node,i) => {
    const side = 1 - i * 2;
    node.position.set(side * 2.15,.385,0);
    node.rotation.set(0,-side * Math.PI/2,0);
  });
  function chicken(i, data) {
    const node = anchors[i];
    if (!node.children.length && loaded) {
      const gltf = loaded;
      const figure = clone(gltf.scene);
      figure.scale.setScalar(.13);
      // All source meshes face +Z after the Blender glTF axis conversion.
      figure.traverse(o => {
        if (o.isSkinnedMesh) o.frustumCulled = false;
        if (!o.isMesh) return;
        const original = Array.isArray(o.material) ? o.material : [o.material];
        const mats = original.map(mat => mat.clone());
        o.material = Array.isArray(o.material) ? mats : mats[0];
        tables[i].push(...mats);
      });
      const mixer = new THREE.AnimationMixer(figure);
      const motions = Object.fromEntries(gltf.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
      const extra = new THREE.Group();
      const extraMat = matte(0xe7bb77);
      shape(extra, extraMat,.30,1.07,.30,.25,.41,.25);
      shape(extra, extraMat,.35,1.49,.44,.20,.24,.21);
      shape(extra, red,.35,1.72,.43,.075,.13,.12);
      shape(extra, brass,.35,1.42,.64,.105,.075,.12);
      for (const side of [-1,1]) shape(extra, blackwood,.35+side*.155,1.54,.52,.037,.042,.035);
      const figureGroup = new THREE.Group();
      figureGroup.add(figure, extra);
      node.add(figureGroup);
      node.userData = { mixer, motions, extra, extraMat, current: null };
    }
    const { extra, extraMat } = node.userData;
    if (!extra) return;
    extra.visible = data.mutation.id === 'double';
    extraMat.color.setHex(data.mutation.color);
    for (const mat of tables[i]) {
      if (mat.name === 'Arena feathers') mat.color.setHex(data.mutation.color);
      if (mat.name === 'Arena comb') mat.color.setHex(data.mutation.id === 'copper' ? 0xc5793f : 0xcb473b);
    }
    animate(node,'Idle1');
  }
  function animate(node, name, once = false) {
    const { motions, current } = node.userData;
    const action = motions?.[name];
    if (!action || current === action && !once) return;
    if (current !== action) current?.fadeOut(.13);
    action.reset().setEffectiveTimeScale(once ? 1.5 : 1).setEffectiveWeight(1)
      .setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity).fadeIn(.13).play();
    node.userData.current = action;
  }
  function loadBirds() {
    if (loaded || loading || loadFailed) return;
    loading = new GLTFLoader().loadAsync(modelURL.href).then(asset => {
      loaded = asset;
      birds.forEach((bird,i) => chicken(i,bird));
      if (ui) {
        ui.start.disabled = running;
        ui.call.textContent = 'The flock is ready.';
      }
    }).catch(error => {
      loadFailed = true;
      if (ui) ui.call.textContent = 'The flock missed the boat. Close and reopen to retry.';
      console.warn('Blacktide chicken arena model', error);
    }).finally(() => { loading = null; });
  }
  function lineup() {
    if (running) return;
    birds = draftChickens();
    result = null;
    celebration = 0;
    resetPose();
    birds.forEach((bird,i) => chicken(i,bird));
    if (ui) {
      ui.lineup(birds,birds.map(({stats}) => 18 + stats.stamina * 2));
      ui.call.textContent = loaded ? 'The flock is ready.' : 'Bringing the flock up from below deck…';
      ui.start.disabled = !loaded;
      ui.start.textContent = 'Start exhibition';
    }
  }
  function start() {
    if (running || !loaded) return;
    resetPose();
    result = runExhibition(birds);
    elapsed = 0; lastBeat = -1; running = true; celebration = 0;
    ui.lineup(birds,result.full);
    ui.start.disabled = ui.reroll.disabled = true;
    ui.call.textContent = 'The bell rings.';
  }
  function update(dt, cameraDistance, active) {
    if (active && cameraDistance < 62) loadBirds();
    if (!active && ui?.dialog.open) ui.dialog.close();
    if (!active || cameraDistance > 90 || !loaded) return;
    anchors.forEach(node => node.userData.mixer?.update(dt));
    if (!running) {
      if (celebration > 0 && !reduced.matches) {
        celebration = Math.max(0,celebration - dt);
        const t = 1 - celebration / 1.15;
        const lost = 1 - result.winner;
        const side = 1 - lost * 2;
        anchors[lost].position.x = side * (2.15 + t * .58);
        anchors[lost].rotation.y = side * Math.PI/2;
        anchors[result.winner].position.y = .385 + Math.abs(Math.sin(t * Math.PI * 2)) * .22 * (1-t);
        if (!celebration) animate(anchors[lost],'Idle1');
      }
      return;
    }
    elapsed += Math.min(.1, Math.max(0,dt));
    const ix = Math.floor(elapsed / BEAT_SECONDS);
    if (ix >= result.beats.length) {
      running = false;
      resetPose();
      anchors.forEach(node => animate(node,'Idle1'));
      if (result.winner !== null && !reduced.matches) {
        celebration = 1.15;
        animate(anchors[1-result.winner],'Walk');
      }
      ui.call.textContent = result.winner === null ? 'A draw! Both birds strut away.'
        : `${birds[result.winner].name} wins! The other bird shakes it off and waddles away.`;
      ui.start.disabled = ui.reroll.disabled = false;
      ui.start.textContent = 'Rematch';
      return;
    }
    const beat = result.beats[ix];
    if (ix !== lastBeat) {
      lastBeat = ix;
      const n = birds[beat.attacker], other = birds[beat.defender];
      resetPose();
      ui.call.textContent = beat.kind === 'bicker' ? `${n.name}’s two heads start arguing!`
        : beat.kind === 'dodge' ? `${other.name} sidesteps the peck!`
        : beat.kind === 'special' ? `${n.name} pulls off ${n.mutation.move.toLowerCase()}!`
        : `${n.name} lands a peck.`;
      ui.cards.forEach((card,i) => { card.meter.value = beat.energy[i]; });
      if (!reduced.matches) {
        animate(anchors[beat.attacker],beat.kind === 'special' ? 'Pecking2' : 'Pecking1',true);
        animate(anchors[beat.defender], beat.kind === 'dodge' ? 'Walk' : 'Idle1');
      }
    }
    if (!reduced.matches) {
      const swing = Math.sin(Math.PI*(elapsed/BEAT_SECONDS-ix));
      const lead = anchors[beat.attacker], rear = anchors[beat.defender];
      const side = 1-beat.attacker*2;
      lead.position.x = side*(2.15 - swing*(beat.kind === 'bicker' ? .14 : 1.65));
      lead.rotation.z = beat.kind === 'bicker' ? Math.sin(elapsed*24)*.15 : 0;
      rear.position.z = beat.kind === 'dodge' ? swing * .67 : 0;
      rear.position.x = -side*(2.15 - swing*(beat.kind === 'dodge' ? .65 : 1.23));
      rear.position.y = .385 + swing * (beat.kind === 'dodge' ? .16 : .055);
    }
  }
  function open() {
    if (!ui) { ui = scorecard(start,lineup); lineup(); }
    if (!ui.dialog.open) ui.dialog.showModal();
    loadFailed = false;
    loadBirds();
  }
  lineup();
  return { ring, open, update };
}
