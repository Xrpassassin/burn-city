import * as THREE from 'three';
import { chickenRunActive, openChickenRun } from './chicken-run.mjs';
import { openRoostYard } from './roost-yard.mjs';
import { mountRoostFlock } from './roost-flock.mjs';
import { mountRoostTraining } from './roost-training.mjs';
import { withTraining } from './roost-training-core.mjs';
import { mountRoostFeed } from './roost-feed.mjs';
import { createRoostBirdVisual } from './roost-bird-visual.mjs';
import { visualLevels } from './roost-shop-core.mjs';
import { readLaserPref } from './roost-laser-core.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { BEAT_SECONDS, CAGE_X, CORNER_X, cageStage, draftRoostRoster, callUpReserves, runExhibition, ROOST_PENS, ROOST_FINISHES, ROOST_ACCESSORIES, previewExhibitionBird, roostCompanionName, tickRoostCompanion, roostPuntDistance, roostPuntPose, ROOST_PUNT_RANGE, roostLook } from './chicken-arena-core.mjs';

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

// Billboard stays level while the bird ducks, pecks, or turns.
function fightMarker(ring, i) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 24;
  const ctx = canvas.getContext('2d'), texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, toneMapped: false }));
  bar.scale.set(.93,.175,1);
  ring.add(bar);
  const crown = new THREE.Group(), gold = matte(0xffc54a,0x583006);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.17,.152,.075,7),gold);
  crown.add(base);
  for (let tooth=0; tooth<7; tooth++) {
    const a=tooth*Math.PI*2/7;
    const point=new THREE.Mesh(new THREE.ConeGeometry(.052,.143,4),gold);
    point.position.set(.126*Math.cos(a),.09,.126*Math.sin(a));
    point.rotation.y=-a;
    crown.add(point);
  }
  ring.add(crown);
  bar.visible=crown.visible=false;
  return { bar, crown, fill(value, max) {
    const part=Math.min(1,Math.max(0,value/max));
    ctx.fillStyle='#0e0a13';ctx.fillRect(0,0,128,24);
    ctx.strokeStyle='#fff0d7';ctx.strokeRect(1,1,126,22);
    ctx.fillStyle=part<=.25?'#ffc559':i===0?'#ff8e73':'#76d6ed';
    ctx.fillRect(4,4,120*part,16);
    texture.needsUpdate=true;
  } };
}

// Original synthesized clucks, kept quiet and enabled only by a Roost gesture.
function roostSound() {
  let audio, bus, enabled=true;
  return {
    arm() {
      if (!enabled) return;
      try {
        const Context=window.AudioContext||window.webkitAudioContext;
        if (!Context) return;
        if (!audio) { audio=new Context();bus=audio.createGain();bus.gain.value=.22;bus.connect(audio.destination); }
        if (audio.state!=='running') return audio.resume().catch(()=>{});
      } catch { /* Audio is optional. */ }
    },
    toggle() {
      enabled=!enabled;
      if(bus) bus.gain.value=enabled ? .22 : 0;
      return enabled;
    },
    cluck(side, count=1) {
      if (!enabled || audio?.state!=='running') return;
      for(let j=0;j<count;j++) {
        const t=audio.currentTime+.011+j*.088, f=(side===0?530:670)*(1+j*.09);
        const voice=audio.createOscillator(), envelope=audio.createGain(), throat=audio.createBiquadFilter();
        voice.type='triangle'; throat.type='bandpass';throat.frequency.value=1250;throat.Q.value=.83;
        voice.frequency.setValueAtTime(f,t);
        voice.frequency.exponentialRampToValueAtTime(f*1.22,t+.023);
        voice.frequency.exponentialRampToValueAtTime(f*.61,t+.079);
        envelope.gain.setValueAtTime(.001,t);
        envelope.gain.exponentialRampToValueAtTime(.36,t+.012);
        envelope.gain.exponentialRampToValueAtTime(.001,t+.083);
        voice.connect(throat).connect(envelope).connect(bus);
        voice.onended=()=>{voice.disconnect();throat.disconnect();envelope.disconnect();};
        voice.start(t);voice.stop(t+.087);
      }
    },
  };
}

// Small original meshes, attached in bind pose to the rig so they follow pecks and turns.
function createBirdGear(bind, figure) {
  const anchors = { face:figure.getObjectByName('Head'), neck:figure.getObjectByName('Bone004')||figure.getObjectByName('Bone.004') };
  const active = {}, items = {}, inverseBind={};
  let character;
  bind.updateMatrixWorld(true);
  for(const [slot,bone] of Object.entries(anchors)){
    if(bone)inverseBind[slot]=bone.matrixWorld.clone().invert();
  }
  function build(slot, id) {
    const group=new THREE.Group();
    group.name=`roost-gear-${slot}-${id}`;
    if(slot==='face'){
      const frame=id==='brass'?brass:blackwood;
      const lens=matte(id==='brass'?0x43a5bf:0x574a74, id==='brass'?0x174a64:0x37274b);
      for(const sign of [-1,1]){
        const x=sign*.065;
        shape(group,frame,x,1.555,.431,.066,.052,.027);
        shape(group,lens,x,1.555,.452,.052,.039,.013);
        box(group,frame,.021,.017,.11,sign*.126,1.557,.388);
      }
      box(group,frame,.055,.017,.025,0,1.566,.445);
    } else {
      const cloth=matte(id==='captain'?0xd5293b:0x217d88);
      const loop=new THREE.Mesh(new THREE.TorusGeometry(.145,.034,8,18),cloth);
      loop.rotation.x=Math.PI/2+.16;
      loop.scale.y=1.08;
      loop.position.set(0,1.19,.333);
      group.add(loop);
      const knot=shape(group,cloth,.08,1.172,.483,.069,.05,.04);
      knot.rotation.z=.25;
      const tail=new THREE.Mesh(new THREE.ConeGeometry(.076,.179,3),cloth);
      tail.position.set(.047,1.104,.491);
      tail.rotation.z=2.84;
      group.add(tail);
    }
    const bone=anchors[slot];
    if(bone){
      group.applyMatrix4(inverseBind[slot]);
      bone.add(group);
    } else bind.add(group);
    return group;
  }
  function buildCharacter() {
    const group=new THREE.Group(); group.name='roost-character-style';
    const browMat=matte(0x63334a);
    const crest=matte(0x75328c,0x200529);
    const eyebrows=[-1,1].map(side=>box(group,browMat,.112,.025,.027,side*.085,1.631,.446));
    const spikes=[-1,1].map(side=>{
      const horn=new THREE.Mesh(new THREE.ConeGeometry(.053,.22,6),crest);
      horn.position.set(side*.107,1.738,.335);horn.rotation.z=side*-.35;group.add(horn);
      return horn;
    });
    if(anchors.face){group.applyMatrix4(inverseBind.face);anchors.face.add(group);}else bind.add(group);
    return {group,eyebrows,spikes,browMat,crest};
  }
  // Build on first outfit during setup only; the sample bird stays in a closed cage
  // while controls change, and no gear meshes are built for ordinary house birds.
  return (outfit,rawLook)=>{
    for(const slot of ['face','neck']){
      const id=Object.hasOwn(ROOST_ACCESSORIES[slot],outfit?.[slot])?outfit[slot]:'none';
      if(active[slot])active[slot].visible=false;
      active[slot]=id==='none'?null:(items[slot+id]??=build(slot,id));
      if(active[slot])active[slot].visible=true;
    }
    if(!rawLook||!rawLook.intensity||!(rawLook.temperament||rawLook.fear)){
      if(character)character.group.visible=false;
      return;
    }
    const look=roostLook(rawLook), strength=look.intensity/100;
    character??=buildCharacter();
    character.group.visible=true;
    const expression=look.temperament*strength/100, spooky=look.fear*strength/100;
    character.browMat.color.setHex(expression<0?0x661e22:0x966250);
    character.crest.color.setHex(look.alignment<0?0x8e3079:0x534c9c);
    character.crest.emissive.setHex(look.alignment<0?0x320412:0x1c1657);
    character.eyebrows.forEach((b,i)=>{
      b.visible=Math.abs(expression)>.02;
      b.rotation.z=(i===0?-1:1)*expression*.69;
      b.scale.x=.7+Math.abs(expression)*.65;
    });
    character.spikes.forEach(h=>{h.visible=spooky>.02;h.scale.set(spooky,spooky,spooky);});
  };
}

function scorecard(onStart, onReroll, onFeed, canServe, selectOutfit, preview, sound, companion, onTraining, onRace, onOwned, onYard) {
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
    <form method="dialog"><button type="button" data-roost-sound aria-pressed="true">Sound on</button> <button class="close" aria-label="Close arena">×</button></form></header>
    <div class="matchup"><div data-side="red"></div><div data-side="blue"></div></div>
    <p class="call" role="status" aria-live="polite"></p>
    <div class="actions"><button type="button" data-fight>Start exhibition</button><button type="button" data-reroll>Call up reserves</button> <button type="button" data-chicken-run-entry hidden disabled>Chicken Run · 3D</button></div>
    <fieldset class="roost-reserves"><legend>Holding row</legend><div class="actions" data-reserves></div></fieldset>
    <details class="roost-dressing" data-roost-dressing hidden><summary>Chicken wardrobe · Preview</summary>
      <p>Try a feather finish, eyewear, and neckwear on a sample bird. These change appearance only and are not for sale yet.</p>
      <div class="roost-outfit">
        <label>Feathers <select data-roost-finish></select></label>
        <label>Eyewear <select data-roost-face></select></label>
        <label>Neckwear <select data-roost-neck></select></label>
      </div>
      <fieldset class="roost-style">
        <legend>Character look · cosmetic only</legend>
        <label><span>Evil ↔ Good</span><input type="range" min="-100" max="100" value="0" data-roost-style="alignment"><output>Neutral</output></label>
        <label><span>Mean ↔ Nice</span><input type="range" min="-100" max="100" value="0" data-roost-style="temperament"><output>Neutral</output></label>
        <label><span>Not scary ↔ Scary</span><input type="range" min="-100" max="100" value="0" data-roost-style="fear"><output>Neutral</output></label>
        <label><span>Style intensity</span><input type="range" min="0" max="100" value="60" data-roost-style="intensity"><output>60%</output></label>
        <p>Try any intensity here, free. KYC3 spending and burn aren’t connected.</p>
      </fieldset>
      <div class="roost-companion" hidden>
        <label>Companion name <input data-roost-name maxlength="44" autocomplete="off"></label>
        <button type="button" data-roost-follow>Take on a walk</button>
        <p data-roost-companion-note role="status"></p>
      </div>
    </details>
    <details class="roost-dressing" data-roost-flock hidden></details>
    <details class="roost-dressing" data-roost-training hidden></details>
    <div class="roost-tip" data-roost-tip></div>
    <p class="roost-feed-note" role="status" aria-live="polite"></p>
    <small>Free practice exhibitions · House bot opponents · No wagers or payouts</small>`;
  const cards = [...dialog.querySelectorAll('[data-side]')].map(node => {
    const title = document.createElement('strong'), desc = document.createElement('span');
    const stats = document.createElement('span'), meter = document.createElement('progress');
    const hp=document.createElement('span'), badge=document.createElement('span');
    badge.className='roost-victory'; badge.textContent='♛ Roost champion';badge.hidden=true;
    node.append(title, desc, stats, meter, hp, badge);
    return { title, desc, stats, meter, hp, badge };
  });
  const soundButton=dialog.querySelector('[data-roost-sound]');
  soundButton.addEventListener('click',()=>{
    const on=sound.toggle();
    soundButton.ariaPressed=String(on);
    soundButton.textContent=on?'Sound on':'Sound off';
    if(on) sound.arm();
  });
  const start = dialog.querySelector('[data-fight]');
  const reroll = dialog.querySelector('[data-reroll]');
  const call = dialog.querySelector('.call');
  const waiting = dialog.querySelector('[data-reserves]');
  const race = dialog.querySelector('[data-chicken-run-entry]');
  race.hidden=!preview;
  if(preview)race.addEventListener('click',onRace);
  const dressing=dialog.querySelector('[data-roost-dressing]');
  const [finish, face, neck]=dressing.querySelectorAll('select');
  const styleControls=[...dressing.querySelectorAll('[data-roost-style]')];
  const outfitControls=[finish,face,neck,...styleControls];
  const styleLabels={alignment:['Evil','Good'],temperament:['Mean','Nice'],fear:['Not scary','Scary']};
  function styleValues(){
    return Object.fromEntries(styleControls.map(control=>{
      const n=Number(control.value), key=control.dataset.roostStyle;
      control.nextElementSibling.textContent=key==='intensity'?`${n}%`:n===0?'Neutral':`${styleLabels[key][Number(n>0)]} ${Math.abs(n)}%`;
      return [key,n];
    }));
  }
  if(preview){
    dressing.hidden=false;
    const add=(select,value,label)=>{const opt=new Option(label,value);select.add(opt);};
    add(finish,'','House lineup');
    Object.entries(ROOST_FINISHES).forEach(([key,item])=>add(finish,key,item.name));
    Object.entries(ROOST_ACCESSORIES.face).forEach(([key,label])=>add(face,key,label));
    Object.entries(ROOST_ACCESSORIES.neck).forEach(([key,label])=>add(neck,key,label));
    for(const control of outfitControls)control.addEventListener('change',()=>{
      // Picking an accessory switches from the house lineup to the sample bird.
      if(control!==finish&&!finish.value)finish.value='natural';
      if(!finish.value){
        face.value=neck.value='none';
        for(const slider of styleControls)slider.value=slider.dataset.roostStyle==='intensity'?60:0;
      }
      selectOutfit(finish.value,{face:face.value,neck:neck.value,look:styleValues()});
    });
    for(const slider of styleControls)slider.addEventListener('input',()=>{
      if(!finish.value)finish.value='natural';
      selectOutfit(finish.value,{face:face.value,neck:neck.value,look:styleValues()});
    });
  }
  const nameInput=dialog.querySelector('[data-roost-name]'), follow=dialog.querySelector('[data-roost-follow]');
  const companionNote=dialog.querySelector('[data-roost-companion-note]');
  if(companion){
    follow.parentElement.hidden=false;
    nameInput.value=companion.name();
    nameInput.addEventListener('change',()=>{nameInput.value=companion.rename(nameInput.value);});
    follow.addEventListener('click',()=>{nameInput.value=companion.rename(nameInput.value);companion.toggle();});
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
  const training=preview?mountRoostTraining(dialog,onTraining,()=>onFeed(0,true),onYard):null;
  const flockHost=dialog.querySelector('[data-roost-flock]');
  flockHost.hidden=!preview;
  const owned=preview?mountRoostFlock({host:flockHost,onSelect:bird=>onOwned(bird,training.selectBird(bird)),getXp:()=>training.xp()}):null;
  return {
    training, race, owned,
    tip,
    dialog, call, start, reroll, cards, outfitControls, feedNote: dialog.querySelector('.roost-feed-note'),
    reserves(flock, ready) {
      feedButtons.forEach((button,i) => {
        button.textContent = `Feed ${flock[i].name} · Free`;
        button.disabled = !ready;
      });
    },
    companionState(following,available) {
      follow.disabled=!available; nameInput.disabled=!available;
      follow.textContent=following?'Return to Roost':'Take on a walk';
      companionNote.textContent=following?'Your preview bird follows you on foot.':'Only visible to you. No wallet or purchase needed.';
    },
    winner(i) { cards.forEach((card,j)=>{card.badge.hidden=i!==j;}); },
    health(values) {
      cards.forEach((card,i)=>{
        card.meter.value=values[i];
        card.hp.textContent=`Health ${values[i]} / ${card.meter.max}`;
      });
    },
    lineup(birds, full) {
      this.winner(null);
      birds.forEach(({name, mutation, stats, practiceEvasion}, i) => {
        const card = cards[i];
        card.title.textContent = name;
        card.desc.textContent = mutation.name;
        card.desc.title = mutation.hint;
        card.stats.textContent = `PWR ${stats.power} · SPD ${stats.speed} · STA ${stats.stamina}`+(practiceEvasion?` · DODGE +${(practiceEvasion*100).toFixed(1)} pp`:'');
        card.meter.setAttribute('aria-label', `${name} health`);
        card.meter.max = full[i];
      });
      this.health(full);
    },
  };
}

export function createChickenArena({ root, x, y, z, scale, mark, companionScene }) {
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
  const markers=fighters.map((_,i)=>fightMarker(ring,i)), sound=roostSound();
  const tables = anchors.map(() => []);
  // The normal city shows the Roost. Live checkout is gated independently by the server.
  const preview = new URLSearchParams(location.search).get('roostpreview')!=='0';
  let selectedFinish='', selectedOutfit={}, trainingXP=null, ownedBird=null;
  const companionNode=preview&&companionScene ? new THREE.Group():null;
  const companionIx=anchors.length;
  let following=false, trail=null, companionName='Deckhand', punt=null, nextPunt=0;
  if(companionNode){
    try{companionName=roostCompanionName(localStorage.getItem('bc.roost.preview.name'));}catch{}
    companionNode.name='Roost preview companion';
    companionNode.scale.setScalar(.68);
    companionNode.visible=false;
    companionScene.add(companionNode);
    anchors.push(companionNode);tables.push([]);
  }
  let flock = draftRoostRoster();
  const previewBird=flock[0];
  const dressedBird=()=>{
    const owned=ownedBird&&ui?.owned?.snapshot()===ownedBird?ownedBird:null;
    let laser=false;try{laser=!!owned&&readLaserPref(null,localStorage.bcAcct||'');}catch{}
    if(owned)return {...withTraining({...previewExhibitionBird(previewBird,owned.finish,owned),name:owned.name},trainingXP),visualLevels:visualLevels(trainingXP),laser};
    return {...withTraining({...previewExhibitionBird(previewBird,selectedFinish||'natural',selectedOutfit),name:companionName,look:roostLook(selectedOutfit.look)},ownedBird?null:trainingXP),visualLevels:visualLevels(ownedBird?null:trainingXP)};
  };
  const activeFlock=()=>ownedBird||selectedFinish||following||Object.values(trainingXP||{}).some(Boolean)?[dressedBird(),...flock.slice(1)]:flock;
  let ui, loaded, loading, queuedRace, queuedYard, birds, result, elapsed = 0, lastBeat = -1, running = false, loadFailed = false, staging = null, stageElapsed = 0, champion = null;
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
      const gear=createRoostBirdVisual(figureGroup,figure);
      node.add(figureGroup);
      node.userData = { mixer, motions, extra, extraMat, gear, current: null };
    }
    const { extra, extraMat, gear } = node.userData;
    if (!extra) return;
    extra.visible = data.mutation.id === 'double';
    const look=data.look, strength=(look?.intensity??0)/100;
    const feathers=new THREE.Color(data.palette?.feathers??data.mutation.color);
    const comb=new THREE.Color(data.palette?.comb??(data.mutation.id==='copper'?0xc5793f:0xcb473b));
    if(look){
      feathers.lerp(new THREE.Color(look.alignment<0?0x4b2539:0xf8ddb2),Math.abs(look.alignment)*strength*.0058);
      comb.lerp(new THREE.Color(look.fear>0?0x9c36cd:0xfca381),Math.abs(look.fear)*strength*.007);
    }
    extraMat.color.copy(feathers);
    gear({ outfit: data.outfit, look, levels: data.visualLevels, laser: !!data.laser, tint: false });
    for (const mat of tables[i]) {
      if (mat.name === 'Arena feathers') mat.color.copy(feathers);
      if (mat.name === 'Arena comb') mat.color.copy(comb);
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
        ui.race.disabled = running;
        ui.companionState(following,!running);
        ui.reserves(flock.slice(2), true);
        ui.call.textContent = 'The birds are waiting in their cages.';
      }
      if(queuedYard!==undefined){const fromGate=queuedYard;queuedYard=undefined;void openYard(fromGate);}
      else if(queuedRace){const stage=queuedRace;queuedRace=null;openRace(stage);}
    }).catch(error => {
      loadFailed = true;
      if(queuedYard!==undefined){queuedYard=undefined;window.__bcToast?.('Training birds could not load. Tap the yard sign to retry.','#ffc381');}
      if(queuedRace){queuedRace=null;window.__bcToast?.('The race flock could not load. Tap Chicken Run to retry.','#ffc381');}
      if (ui) ui.call.textContent = 'The flock missed the boat. Close and reopen to retry.';
      console.warn('Blacktide chicken arena model', error);
    }).finally(() => { loading = null; });
  }
  const companion=companionNode?{
    name:()=>companionName,
    rename(value){
      companionName=roostCompanionName(value);
      try{localStorage.setItem('bc.roost.preview.name',companionName);}catch{}
      if(!running)lineup();
      return companionName;
    },
    toggle(){
      if(running||!loaded)return;
      following=!following;
      trail=null;
      if(!following)companionNode.visible=false;
      lineup();
      if(following)ui.dialog.close();
    },
  }:null;

  function updateCompanion(dt, pos) {
    if(!companionNode)return;
    trail=tickRoostCompanion(trail,following&&!running&&loaded ? pos : null,punt ? 0 : dt);
    companionNode.visible=!!trail;
    if(!trail){punt=null;companionNode.rotation.x=0;return;}
    if(!companionNode.userData.mixer)chicken(companionIx,dressedBird());
    companionNode.position.set(trail.pos.x,trail.pos.y+.025,trail.pos.z);
    const step=trail.pace;
    animate(companionNode,step==='idle'?'Idle1':'Walk');
    companionNode.userData.current?.setEffectiveTimeScale(step==='sprint'?1.85:1);
    companionNode.rotation.set(0,trail.yaw,0);
    if(punt){
      const pose=roostPuntPose((performance.now()-punt.at)/1000,reduced.matches);
      if(pose.done)punt=null;
      else {
        animate(companionNode,'Idle1');
        companionNode.position.set(punt.pos.x+punt.dx*pose.slide,punt.pos.y+.025+pose.rise,punt.pos.z+punt.dz*pose.slide);
        companionNode.rotation.set(pose.pitch,punt.yaw,0,'YXZ');
      }
    }
    companionNode.userData.mixer?.update(dt);
  }
  function puntDistance(pos){
    if(!following||running||!trail||!companionNode?.visible||ui?.dialog.open||punt||performance.now()<nextPunt)return Infinity;
    return roostPuntDistance(pos,trail.pos);
  }
  function interactCompanion(pos){
    const distance=puntDistance(pos);
    if(distance>ROOST_PUNT_RANGE)return null;
    // Nudge priority below doors, vendors and the Roost entrance.
    return {d:distance+1.65,label:`Kick ${companionName} · playful punt`,act(){
      const d=puntDistance(pos);
      if(d>ROOST_PUNT_RANGE)return;
      const at=performance.now(), yaw=d>.05?Math.atan2(trail.pos.x-pos.x,trail.pos.z-pos.z):trail.yaw;
      punt={at,yaw,pos:trail.pos,dx:Math.sin(yaw),dz:Math.cos(yaw)};
      nextPunt=at+1850;
      Promise.resolve(sound.arm()).then(()=>sound.cluck(1,2));
    }};

  }
  function lineup(rotate=false) {
    if (running) return;
    if (rotate) flock = callUpReserves(flock);
    birds = activeFlock().slice(0,2);
    result = null;
    champion=null;
    for(const {bar,crown} of markers)bar.visible=crown.visible=false;
    staging = null;
    gates(0);resetPose(CAGE_X);
    activeFlock().forEach((bird,i) => chicken(i,bird));
    if(companionNode?.userData.mixer)chicken(companionIx,dressedBird());
    if (ui) {
      ui.companionState(following,!!loaded&&!running);
      ui.reserves(flock.slice(2), !!loaded);
      ui.lineup(birds,birds.map(({stats}) => 18 + stats.stamina * 2));
      ui.call.textContent = loaded ? 'The birds are waiting in their cages.' : 'Bringing the flock up from below deck…';
      ui.start.disabled = !loaded;
      ui.race.disabled = !loaded || running;
      ui.start.textContent = 'Start exhibition';
    }
  }
  function start() {
    if (running || !loaded) return;
    sound.arm();
    champion=null;
    resetPose(CAGE_X);
    result = runExhibition(birds);
    elapsed = 0; lastBeat = -1; running = true; staging = 'entry'; stageElapsed = 0;
    ui.lineup(birds,result.full);
    ui.companionState(following,false);
    ui.training?.lock(true);
    ui.race.disabled=true;
    markers.forEach((marker,i)=>marker.fill(result.full[i],result.full[i]));
    ui.start.disabled = ui.reroll.disabled = true;
    ui.outfitControls.forEach(control=>{control.disabled=true;});
    ui.call.textContent = 'The bell rings. The cage gates are opening.';
  }
  function update(dt, cameraDistance, active) {
    if (active && cameraDistance < 62) loadBirds();
    if (!active && ui?.dialog.open) ui.dialog.close();
    if (!active || cameraDistance > 90 || !loaded) return;
    anchors.forEach((node,i) => { if(i<companionIx&&(i<2||cameraDistance<28)) node.userData.mixer?.update(dt); });
    for(let i=0;i<2;i++) {
      const {bar,crown}=markers[i], p=fighters[i].position;
      bar.visible=running&&!staging;
      bar.position.set(p.x,p.y+2.29,p.z);
      crown.visible=champion===i;
      crown.position.set(p.x,p.y+2.11,p.z);
      if(crown.visible&&!reduced.matches)crown.rotation.y+=Math.min(.1,Math.max(0,dt))*1.7;
    }
    if (!running) return;
    const delta=Math.min(.1,Math.max(0,dt));
    if(staging){
      stageElapsed+=delta;
      const pose=cageStage(staging,reduced.matches?2:stageElapsed);
      if(staging==='victory'){
        resetPose();
        const bird=fighters[champion];
        if(!reduced.matches){
          animate(bird,'Walk');
          bird.position.z=Math.sin(stageElapsed*9)*.18;
          bird.rotation.y=-Math.PI/2+champion*Math.PI+stageElapsed*Math.PI*2;
        }
        if(stageElapsed>1.25||reduced.matches){staging='return';stageElapsed=0;}
        return;
      }
      gates(pose.gate);
      const returning=staging==='return';
      resetPose(pose.x,returning);
      for(const n of fighters)animate(n,!reduced.matches&&pose.gate>.999&&!pose.done?'Walk':'Idle1');
      if(pose.done){
        staging=null;
        if(returning){
          running=false;
          gates(0);resetPose(CAGE_X);
          ui.start.disabled=ui.reroll.disabled=false;
          ui.outfitControls.forEach(control=>{control.disabled=false;});
          ui.start.textContent='Rematch';
          ui.companionState(following,true);
          ui.training?.lock(false);
          ui.race.disabled=false;
        }
      }
      return;
    }
    elapsed += delta;
    const ix = Math.floor(elapsed / BEAT_SECONDS);
    if (ix >= result.beats.length) {
      champion=result.winner;
      ui.winner(champion);
      staging=champion===null?'return':'victory';stageElapsed=0;
      if(champion!==null&&ui.dialog.open)sound.cluck(champion,4);
      resetPose(CORNER_X,true);
      ui.call.textContent = result.winner === null ? 'A draw! Both birds head back to their cages.'
        : `${birds[result.winner].name} wins the Roost crown!`;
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
      ui.health(beat.energy);
      markers.forEach((marker,i)=>marker.fill(beat.energy[i],result.full[i]));
      if(ui.dialog.open)sound.cluck(beat.kind==='dodge'?beat.defender:beat.attacker,beat.kind==='special'||beat.kind==='bicker'?2:1);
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
  function feed(i, kyc3Preview = false) {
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
    ui.feedNote.textContent = kyc3Preview === true
      ? `${bird.name} pecks at the KYC3-themed sample. No token spent and no stats changed.`
      : `${bird.name} pecks at the grain. Feeding doesn’t change the fight.`;
    return true;
  }
  let openingRace=false;
  async function openRace(stage){
    if(!preview||openingRace||openingYard||chickenRunActive())return;
    const fromTrack=!!stage?.root;
    if(running){window.__bcToast?.('The Roost exhibition is still running.','#ffc381');return;}
    if(!loaded){
      if(fromTrack){queuedRace=stage;loadFailed=false;loadBirds();window.__bcToast?.('Bringing the racers to the waterfront…','#ffc381',{key:'chicken-run-load'});}
      return;
    }
    const city=window.__city;
    if(!city?.R){
      if(ui)ui.call.textContent='Chicken Run is available from BURN City.';
      return;
    }
    for(const key of Object.keys(city.input.keys))city.input.keys[key]=0;
    if(!ui){
      // Build the existing training panel once to load its persisted skill XP.
      initUi();
    }
    openingRace=true;
    try{
      await ui.owned?.refresh();
      if(ui.dialog.open)ui.dialog.close();
      if(!openChickenRun({asset:loaded,avatar:city.avatar,bird:dressedBird(),xp:trainingXP,
        canvas:city.R.domElement,stage:fromTrack?stage:window.__cityProps?.chickenWaterfront,
        fromTrack,onExit:fromTrack?undefined:open,onUpgrades:openFlock})&&!fromTrack)open();
    }catch(error){
      console.warn('Chicken Run preview',error);
      if(!fromTrack){open();ui.call.textContent='Chicken Run couldn’t start. Try reopening the Roost.';}
      else window.__bcToast?.('Chicken Run couldn’t start. Tap the race sign to retry.','#ffc381');
    }finally{openingRace=false;}
  }
  let openingYard=false;
  async function openYard(fromGate=false){
    if(!preview||openingYard||openingRace||chickenRunActive())return;
    if(running){window.__bcToast?.('Wait for the exhibition to finish.','#ffc381');return;}
    if(!loaded){queuedYard=fromGate;loadFailed=false;loadBirds();return;}
    const city=window.__city;
    if(!city?.R||city.getMode()!=='explore')return;
    openingYard=true;
    try{
      initUi();
      await ui.owned?.refresh();
      if(city.getMode()!=='explore'||window.__estatesIslandLive?.active||window.__burnTowerOpen)return;
      for(const key of Object.keys(city.input.keys))city.input.keys[key]=0;
      if(ui.dialog.open)ui.dialog.close();
      if(!openRoostYard({asset:loaded,bird:dressedBird(),canvas:city.R.domElement,
        award:(id,xp)=>ui.training.awardYard(id,xp),onExit:fromGate?undefined:open})&&!fromGate)open();
    }catch(error){
      console.warn('Roost Training Grounds',error);
      if(!fromGate)open();
      window.__bcToast?.('The training grounds could not open. Please try again.','#ffc381');
    }finally{openingYard=false;}
  }
  function initUi(){
    if (!ui) { ui = scorecard(start,() => lineup(true), feed, () => !!loaded, (finish,outfit)=>{if(!running){selectedFinish=finish;selectedOutfit=outfit;lineup();}}, preview, sound, companion, xp=>{trainingXP=xp;lineup();}, openRace,(owned,xp)=>{ownedBird=owned;trainingXP=xp;lineup();},()=>openYard(false)); trainingXP=ui.training?.xp(); lineup(); }
  }
  function openFlock(intent){
    if(!preview)return false;
    open();
    const flock=ui.dialog.querySelector('[data-roost-flock]');
    if(!flock||flock.hidden)return false;
    flock.open=true;
    ui.owned?.browse?.(intent);
    flock.querySelector('summary')?.focus({preventScroll:true});flock.scrollIntoView({block:intent==='buy'||intent==='upgrade'?'start':'nearest'});
    return true;
  }
  function open() {
    initUi();
    if (!ui.dialog.open) { sound.arm(); ui.dialog.showModal(); void ui.tip.refresh(); void ui.owned?.refresh(); }
    loadFailed = false;
    loadBirds();
  }
  lineup();
  return { ring, open, openFlock, openRace, openYard, update, updateCompanion, interactCompanion };
}
