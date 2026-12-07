import * as THREE from 'three';
import { mountRoostFeed } from './roost-feed.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BEAT_SECONDS, CAGE_X, CORNER_X, cageStage, draftRoostRoster, callUpReserves, runExhibition, ROOST_PENS, ROOST_FINISHES, previewExhibitionBird } from './chicken-arena-core.mjs';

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

const cageIron=matte(0x766351), tray=matte(0x5a4232);
function holdingCage(ring, [x,y,z], pen) {
  const side=Math.sign(x), sideIndex=pen%2, reserve=pen>=2;
  const root=new THREE.Group();
  root.name=`Roost ${sideIndex?'blue':'red'} holding cage`;
  root.position.set(x,y,z);
  if (reserve) root.name = `Roost reserve pen ${pen-1}`;
  ring.add(root);
  const door=new THREE.Group();
  door.name='Roost sliding cage gate';
  door.position.x=-side*.72;
  root.add(door);
  // Group the bars and fittings by material instead of one draw per bar.
  const shellParts=new Map(),doorParts=new Map();
  const add=(batch,mat,w,h,d,x,y,z)=>{
    const geo=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
    if(!batch.has(mat))batch.set(mat,[]);
    batch.get(mat).push(geo);
  };
  const flush=(batch,part)=>{
    for(const [mat,geos] of batch){
      part.add(new THREE.Mesh(mergeGeometries(geos),mat));
      for(const geo of geos)geo.dispose();
    }
  };
  add(shellParts,tray,1.41,.045,1.39,0,.015,0);
  for(const x of [-.72,.72])for(const z of [-.72,.72]){
    add(shellParts,blackwood,.11,2.09,.11,x,1.04,z);
    add(shellParts,brass,.14,.16,.14,x,2.08,z);
  }
  for(let i=-2;i<=2;i++){
    for(const z of [-.71,.71])add(shellParts,cageIron,.041,2,.036,i*.23,1.03,z);
    add(shellParts,cageIron,.041,2,.041,side*.72,1.03,i*.23);
    add(shellParts,cageIron,1.41,.037,.044,0,2.08,i*.255);
    add(doorParts,cageIron,.047,1.91,.046,0,1.035,i*.236);
  }
  for(const y of [.1,1.99]){
    add(doorParts,brass,.085,.065,1.33,0,y,0);
    for(const z of [-.72,.72])add(shellParts,cageIron,1.41,.053,.058,0,y,z);
  }
  add(shellParts,(reserve ? brass : sideMats[sideIndex]),.24,.11,.04,0,1.95,-.75);
  flush(shellParts,root);flush(doorParts,door);
  return door;
}

function scorecard(onStart, onReroll, onFeed, canServe, selectFinish, preview) {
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
    <div class="actions"><button type="button" data-fight>Start exhibition</button><button type="button" data-reroll>Call up reserves</button></div>
    <fieldset class="roost-reserves"><legend>Holding row</legend><div class="actions" data-reserves></div></fieldset>
    <details class="roost-dressing" data-roost-dressing hidden><summary>Try a chicken · Preview</summary>
      <p>Choose a feather finish for the first slot. Preview only: no purchase or persistent ownership.</p>
      <label>Feather finish <select data-roost-finish></select></label>
    </details>
    <div class="roost-tip" data-roost-tip></div>
    <p class="roost-feed-note" role="status" aria-live="polite"></p>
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
  const waiting = dialog.querySelector('[data-reserves]');
  const dressing=dialog.querySelector('[data-roost-dressing]'), finish=dressing.querySelector('select');
  if(preview){
    dressing.hidden=false;
    const opt=document.createElement('option');opt.value='';opt.textContent='House lineup';finish.append(opt);
    for(const [key,item] of Object.entries(ROOST_FINISHES)){
      const o=document.createElement('option');o.value=key;o.textContent=item.name;finish.append(o);
    }
    finish.addEventListener('change',()=>selectFinish(finish.value));
  }
  const feedButtons = ROOST_PENS.slice(2).map((_,i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => onFeed(i));
    waiting.append(button);
    return button;
  });
  start.addEventListener('click', onStart);
  reroll.addEventListener('click', onReroll);
  for (const event of ['keydown','keyup','pointerdown','pointerup','click','contextmenu','touchstart','touchend']) {
    dialog.addEventListener(event, e => e.stopPropagation());
  }
  const tip = mountRoostFeed({dialog, host: dialog.querySelector('[data-roost-tip]'), onServed: onFeed, canServe});
  document.body.append(dialog);
  return {
    tip,
    dialog, call, start, reroll, cards, finish, feedNote: dialog.querySelector('.roost-feed-note'),
    reserves(flock, ready) {
      feedButtons.forEach((button,i) => {
        button.textContent = `Feed ${flock[i].name} · Free`;
        button.disabled = !ready;
      });
    },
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
  const doors = ROOST_PENS.map((loc,i)=>holdingCage(ring,loc,i)).slice(0,2);
  box(ring,blackwood,3.18,.16,1.51,0,2.60,1.84);
  const anchors = ROOST_PENS.map(([x,y,z],i) => {
    const pivot = new THREE.Group(), side=Math.sign(x);
    pivot.name = i < 2 ? `Roost ${i?'blue':'red'} bird` : `Roost reserve bird ${i-1}`;
    pivot.position.set(x,y+.05,z);
    pivot.rotation.y = -side * Math.PI/2;
    ring.add(pivot);
    return pivot;
  });
  const fighters = anchors.slice(0,2);
  const tables = anchors.map(() => []);
  const preview = new URLSearchParams(location.search).get('roostpreview')==='1';
  let selectedFinish='';
  let flock = draftRoostRoster();
  const previewBird=flock[0];
  const activeFlock=()=>selectedFinish?[previewExhibitionBird(previewBird,selectedFinish),...flock.slice(1)]:flock;
  let ui, loaded, loading, birds, result, elapsed = 0, lastBeat = -1, running = false, loadFailed = false, staging = null, stageElapsed = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const resetPose = (x=CORNER_X, facingOut=false) => fighters.forEach((node,i) => {
    const side = 1 - i * 2;
    node.position.set(side * x,.415,0);
    node.rotation.set(0,(facingOut?side:-side) * Math.PI/2,0);
  });
  const gates = ratio => doors.forEach(door=>{door.position.y=ratio*2.05;});
  function chicken(i, data) {
    const node = anchors[i];
    clearFeed(node);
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
    const feathers=data.palette?.feathers??data.mutation.color;
    extraMat.color.setHex(feathers);
    for (const mat of tables[i]) {
      if (mat.name === 'Arena feathers') mat.color.setHex(feathers);
      if (mat.name === 'Arena comb') mat.color.setHex(data.palette?.comb??(data.mutation.id === 'copper' ? 0xc5793f : 0xcb473b));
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
      activeFlock().forEach((bird,i) => chicken(i,bird));
      if (ui) {
        ui.start.disabled = running;
        ui.reserves(flock.slice(2), true);
        ui.call.textContent = 'The birds are waiting in their cages.';
      }
    }).catch(error => {
      loadFailed = true;
      if (ui) ui.call.textContent = 'The flock missed the boat. Close and reopen to retry.';
      console.warn('Blacktide chicken arena model', error);
    }).finally(() => { loading = null; });
  }
  function lineup(rotate=false) {
    if (running) return;
    if (rotate) flock = callUpReserves(flock);
    birds = activeFlock().slice(0,2);
    result = null;
    staging = null;
    gates(0);resetPose(CAGE_X);
    activeFlock().forEach((bird,i) => chicken(i,bird));
    if (ui) {
      ui.reserves(flock.slice(2), !!loaded);
      ui.lineup(birds,birds.map(({stats}) => 18 + stats.stamina * 2));
      ui.call.textContent = loaded ? 'The birds are waiting in their cages.' : 'Bringing the flock up from below deck…';
      ui.start.disabled = !loaded;
      ui.start.textContent = 'Start exhibition';
    }
  }
  function start() {
    if (running || !loaded) return;
    resetPose(CAGE_X);
    result = runExhibition(birds);
    elapsed = 0; lastBeat = -1; running = true; staging = 'entry'; stageElapsed = 0;
    ui.lineup(birds,result.full);
    ui.start.disabled = ui.reroll.disabled = ui.finish.disabled = true;
    ui.call.textContent = 'The bell rings. The cage gates are opening.';
  }
  function update(dt, cameraDistance, active) {
    if (active && cameraDistance < 62) loadBirds();
    if (!active && ui?.dialog.open) ui.dialog.close();
    if (!active || cameraDistance > 90 || !loaded) return;
    anchors.forEach((node,i) => { if(i<2||cameraDistance<28) node.userData.mixer?.update(dt); });
    if (!running) return;
    const delta=Math.min(.1,Math.max(0,dt));
    if(staging){
      stageElapsed+=delta;
      const pose=cageStage(staging,reduced.matches?2:stageElapsed);
      gates(pose.gate);
      const returning=staging==='return';
      resetPose(pose.x,returning);
      for(const n of fighters)animate(n,!reduced.matches&&pose.gate>.999&&!pose.done?'Walk':'Idle1');
      if(pose.done){
        staging=null;
        if(returning){
          running=false;
          gates(0);resetPose(CAGE_X);
          ui.start.disabled=ui.reroll.disabled=ui.finish.disabled=false;
          ui.start.textContent='Rematch';
        }
      }
      return;
    }
    elapsed += delta;
    const ix = Math.floor(elapsed / BEAT_SECONDS);
    if (ix >= result.beats.length) {
      staging='return';stageElapsed=0;
      resetPose(CORNER_X,true);
      ui.call.textContent = result.winner === null ? 'A draw! Both birds head back to their cages.'
        : `${birds[result.winner].name} wins! Both birds head back to their cages.`;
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
      lead.position.x = side*(CORNER_X - swing*(beat.kind === 'bicker' ? .14 : .72));
      lead.rotation.z = beat.kind === 'bicker' ? Math.sin(elapsed*24)*.15 : 0;
      rear.position.z = beat.kind === 'dodge' ? swing * .67 : 0;
      rear.position.x = -side*(CORNER_X - swing*(beat.kind === 'dodge' ? .22 : .31));
      rear.position.y = .415 + swing * (beat.kind === 'dodge' ? .16 : .055);
    }
  }
  function clearFeed(node) {
    const { mixer, feedDone } = node.userData;
    if (feedDone) { mixer.removeEventListener('finished', feedDone); delete node.userData.feedDone; }
  }
  function feed(i) {
    if (!loaded || !Number.isInteger(i) || i<0 || i>=ROOST_PENS.length-2) return;
    const node = anchors[i+2], bird = flock[i+2];
    if (!reduced.matches) {
      const action = node.userData.motions.Pecking1;
      if (action) {
        const { mixer } = node.userData;
        clearFeed(node);
        const resume = event => {
          if (event.action !== action) return;
          clearFeed(node);
          if (node.userData.current === action) animate(node, 'Idle1');
        };
        node.userData.feedDone = resume;
        mixer.addEventListener('finished', resume);
        animate(node, 'Pecking1', true);
      }
    }
    ui.feedNote.textContent = `${bird.name} pecks at the grain. Feeding doesn’t change the fight.`;
  }
  function open() {
    if (!ui) { ui = scorecard(start,() => lineup(true), feed, () => !!loaded, finish=>{if(!running){selectedFinish=finish;lineup();}}, preview); lineup(); }
    if (!ui.dialog.open) { ui.dialog.showModal(); void ui.tip.refresh(); }
    loadFailed = false;
    loadBirds();
  }
  lineup();
  return { ring, open, update };
}
