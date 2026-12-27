// INFAMOUS combat presentation (Dec 23, 2026): reuses the space-game ground-battle combat pieces instead of
// building new ones: Ground Conquest weapon motion + recoil profiles (conquest/weapon-motion.mjs, weapon-fx.mjs FX)
// and the shared PUBG-style gunplay sights/ADS/scopes (conquest/gunplay-core.mjs SIGHTS via space/boarding-gunplay.mjs).
// Presentation only: the city server still owns hits, damage, ammo and cooldowns.
import * as THREE from 'three';
import { actionMotion } from '../conquest/weapon-motion.mjs';
import { FX } from '../conquest/weapon-fx.mjs';
import { SIGHTS } from '../conquest/gunplay-core.mjs';
import { newAim, stepAim, fireAim } from '../space/boarding-gunplay.mjs';

import {createCityOptics,effectiveCityFov} from './infamous-ads-core.mjs';
import { attackPose, MELEE_MS, SHOT_MS, SIGHT_ORDER } from './infamous-combat-core.mjs';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export { attackPose, MELEE_MS, SHOT_MS, SIGHT_ORDER };

export function makeInfamousCombat() {
  let attack = null, aim = null, adsHeld = false, fireHeld = false, sight = 'iron', overlay, flash, flashAt = -Infinity, flashScene = null;
  const optics=createCityOptics();
  let applied = [], hitMark = null, hitAt = -Infinity, lastNow = 0, adsAmount = 0;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const bones = new WeakMap();
  function rig(avatar) {
    let r = bones.get(avatar);
    // Only the verified exact NFT presentation selects this rig. Its
    // fallback and every ordinary avatar retain the existing combat path.
    const nft=avatar.userData.nftCharacter;
    const special=nft?.userData.representation==='burned-knight-verified'?nft.getObjectByName('firekeeper-burned-knight-visual'):null;
    const visual = special || avatar.getObjectByName('gas-mask-guy');
    if (r && r.visual === visual) return r;
    r = { visual, map: {} };
    if(special)special.traverse(n=>{
      const arm=n.isBone&&/^(upperarm|forearm|hand)[._]?([LR])$/.exec(n.name);
      const key=arm?arm[1]+'.'+arm[2]:n.isBone&&/^(chest|spine)$/.test(n.name)?n.name:null;
      if(key&&!r.map[key])r.map[key]=n;
    });
    else avatar.traverse(n => { if (/^(upperarm|forearm|hand)\.[LR]$|^(chest|spine)$/.test(n.name || '') && !r.map[n.name]) r.map[n.name] = n; });
    bones.set(avatar, r);
    return r;
  }
  // world-axis rotation applied on top of the current animated pose (same idea as the avatar's own poseWeb aim)
  function turn(avatar, bone, axisWorld, angle) {
    if (!bone || !angle) return;
    avatar.updateWorldMatrix(true, true);
    bone.getWorldQuaternion(q);
    const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    const dq = new THREE.Quaternion().setFromAxisAngle(axisWorld, angle);
    bone.quaternion.copy(parentQ.multiply(dq.multiply(q)));
    bone.updateWorldMatrix(false, true);
    applied.push(bone);
  }
  function flashMesh(scene) {
    if (flash && flashScene === scene) return flash;
    flash = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff7cf5, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.name = 'infamous-muzzle-flash'; flash.visible = false; flashScene = scene; scene.add(flash);
    return flash;
  }
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div'); overlay.id = 'infamousScope'; overlay.hidden = true; overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = '<i class="is-ring"></i><i class="is-h"></i><i class="is-v"></i><i class="is-dot"></i><b class="is-label"></b>';
    const st = document.createElement('style'); st.id = 'infamousScopeCss';
    st.textContent = '#infamousScope{position:fixed;inset:0;pointer-events:none;z-index:7;display:grid;place-items:center}'
      + '#infamousScope[hidden]{display:none}#infamousScope i{position:absolute;display:block}'
      + '#infamousScope .is-h{width:min(60vmin,420px);height:2px;background:linear-gradient(90deg,transparent,#bff4ffcc 18%,#bff4ffcc 82%,transparent)}'
      + '#infamousScope .is-v{height:min(60vmin,420px);width:2px;background:linear-gradient(180deg,transparent,#bff4ffcc 18%,#bff4ffcc 82%,transparent)}'
      + '#infamousScope .is-dot{width:6px;height:6px;border-radius:50%;background:#ff3b3b;box-shadow:0 0 6px #ff3b3b}'
      + '#infamousScope .is-ring{display:none}'
      + '#infamousScope.scope .is-ring,#infamousScope.acog .is-ring{display:block;width:78vmin;height:78vmin;border-radius:50%;box-shadow:0 0 0 100vmax #000e;border:3px solid #0a0a0a}'
      + '#infamousScope.acog .is-dot{background:#ff4040;width:5px;height:5px}'
      + '#infamousScope.dot .is-h,#infamousScope.dot .is-v{display:none}'
      + '#infamousScope:not(.dot) .is-dot{display:none}#infamousScope.scope .is-dot,#infamousScope.acog .is-dot{display:block}'
      + '#infamousScope .is-label{position:absolute;top:calc(50% + 42vmin);font:800 14px "Barlow Condensed",system-ui;color:#bff4ff;letter-spacing:.08em}'
      + '#infamousHit{position:fixed;left:50%;top:50%;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;z-index:7;opacity:0;transition:opacity .12s}'
      + '#infamousHit.on{opacity:1}#infamousHit i{position:absolute;width:12px;height:3px;background:#fff}';
    document.head.append(st);
    hitMark = document.createElement('div'); hitMark.id = 'infamousHit'; hitMark.setAttribute('aria-hidden', 'true');
    hitMark.innerHTML = '<i style="left:0;top:4px;transform:rotate(45deg)"></i><i style="right:0;top:4px;transform:rotate(-45deg)"></i><i style="left:0;bottom:4px;transform:rotate(-45deg)"></i><i style="right:0;bottom:4px;transform:rotate(45deg)"></i>';
    document.body.append(overlay, hitMark);
    return overlay;
  }
  // A validated input can start the wall-clock blend before the next rendered
  // frame. Its first sample is continuous, regardless of how late that frame
  // arrives; the render loop remains the sole owner of overlay/display state.
  function primeOptics(world,now=performance.now()) {
    if(!world||world.getMode?.()!=='explore')return;
    const optical=optics.step(world.C,adsHeld||fireHeld,sight,now,true);
    adsAmount=optical.amount;
    if(optical.lost){adsHeld=false;fireHeld=false;}
  }
  const api = {
    melee(now = performance.now(), hit = false) { attack = { kind: 'melee', at: now, hit }; },
    shot(now = performance.now(), hit = false) {
      attack = { kind: 'shot', at: now, hit };
      if (!aim) aim = newAim('pistol');
      fireAim(aim); flashAt = now;
    },
    hit(now = performance.now()) { hitAt = now; },
    setAds(on,world,now) { adsHeld = !!on; if (adsHeld && !aim) aim = newAim('pistol'); primeOptics(world,now); },
    setFireAds(on,world,now) { fireHeld = !!on; if (fireHeld && !aim) aim = newAim('pistol'); primeOptics(world,now); },
    clearAds() { adsHeld = false; fireHeld = false; },
    cancelOptics() { adsHeld=false;fireHeld=false;adsAmount=0;optics.release();if(overlay)overlay.hidden=true; },
    get manualAds() { return adsHeld; },
    get fireAds() { return fireHeld; },
    get ads() { return adsHeld || fireHeld; },
    lookScale() { return optics.lookScale(); },
    get adsAmount() { return adsAmount; },
    cycleSight(world,now) { sight = SIGHT_ORDER[(SIGHT_ORDER.indexOf(sight) + 1) % SIGHT_ORDER.length]; primeOptics(world,now); return sight; },
    setSight(id) { if (SIGHT_ORDER.includes(id)) sight = id; return sight; },
    get sight() { return sight; },
    sightLabel() { return SIGHTS[sight].label; },
    get attacking() { return !!attack; },
    get kind() { return attack?.kind || null; },
    // camera zoom: called by the frame after poseMe; uses the ground-battle sight FOVs
    frameCamera(world, armed, now = performance.now()) {
      const C = world?.C, eligible=!!(armed&&world?.getMode?.()==='explore');
      const dt = clamp((now - (lastNow || now)) / 1000, 0, .1); lastNow = now;
      if (!aim) aim = newAim('pistol');
      const want=eligible&&(adsHeld||fireHeld);
      // The City's drone show(false) restores the raw FOV every render.
      // Use actual temporary perspective zoom instead; the game's original
      // FOV/pose stay unchanged while the effective rendered FOV narrows.
      const optical=optics.step(C,want,sight,now,eligible);
      adsAmount=optical.amount;
      if(optical.lost||!eligible){adsHeld=false;fireHeld=false;}
      if (want&&!optical.lost) stepAim(aim, dt, { ads: true });
      const ov = ensureOverlay();
      const show = armed && adsAmount > .6;
      ov.hidden = !show;
      if (show) {
        const o = sight === 'iron' ? '' : sight;
        if (ov.className !== o) ov.className = o;
        const lab = ov.querySelector('.is-label'), txt = sight === 'iron' ? '' : SIGHTS[sight].name;
        if (lab.textContent !== txt) lab.textContent = txt;
      }
      if (hitMark) hitMark.classList.toggle('on', now - hitAt < 220);
    },
    // body pose: called right after the walker's own pose so the attack layers on top
    poseBody(world, now = performance.now()) {
      const avatar = world?.avatar; if (!avatar) return;
      if (flash && flash.visible && now - flashAt > 110) flash.visible = false;
      const adsPose = adsAmount;
      if (!attack && adsPose <= .01) return;
      let pose = null;
      if (attack) {
        pose = attackPose(attack.kind, now - attack.at);
        if (!pose.active) { if (attack.hit && attack.kind) hitAt = now; attack = null; pose = null; }
      }
      if (!pose && adsPose <= .01) return;
      if (!avatar.visible && !world.P?.fp) return;
      const r = rig(avatar);
      avatar.updateWorldMatrix(true, false);
      const right = v.set(1, 0, 0).applyQuaternion(avatar.getWorldQuaternion(new THREE.Quaternion())).clone();
      const up = new THREE.Vector3(0, 1, 0);
      const m = r.map;
      if (m['upperarm.R'] || avatar.userData.arms) {
        const kind = pose?.kind;
        if (kind === 'melee') {
          const s = pose.swing, w = pose.windup;
          if (m['upperarm.R']) {
            turn(avatar, m['upperarm.R'], right, 1.0 * w - 2.1 * s);
            turn(avatar, m['forearm.R'], right, -.9 * w - .5 * (1 - s) * (1 - w) - .1);
            turn(avatar, m['chest'], up, .55 * w - .6 * s);
            turn(avatar, m['spine'], up, .2 * w - .25 * s);
            turn(avatar, m['upperarm.L'], right, -.5 * s);
          } else if (avatar.userData.arms) {
            avatar.userData.arms[1].rotation.x = -1.0 * w + 2.1 * s - 1.2;
            if (avatar.userData.torso) avatar.userData.torso.rotation.y = -.55 * w + .6 * s;
          }
          avatar.position.z += 0; // lunge is visual only through torso lean
          if (m['chest']) turn(avatar, m['chest'], right, -.22 * pose.lunge);
        } else {
          const a = kind === 'shot' ? 1 : adsPose;
          const kick = pose?.kick || 0;
          if (m['upperarm.R']) {
            turn(avatar, m['upperarm.R'], right, -1.45 * a - .18 * kick);
            turn(avatar, m['forearm.R'], right, -.15 * a);
            turn(avatar, m['upperarm.L'], right, -1.25 * a - .12 * kick);
            turn(avatar, m['forearm.L'], right, -.55 * a);
            turn(avatar, m['chest'], up, .18 * a);
          } else if (avatar.userData.arms) {
            avatar.userData.arms[1].rotation.x = -1.45 * a; avatar.userData.arms[0].rotation.x = -1.25 * a;
          }
          if (kind === 'shot' && pose.flash > 0 && world.S) {
            const f = flashMesh(world.S);
            const hand = m['hand.R'];
            if (hand) hand.getWorldPosition(f.position); else f.position.copy(world.P.pos).setY(world.P.pos.y + 1.3);
            const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(avatar.getWorldQuaternion(new THREE.Quaternion()));
            f.position.addScaledVector(fwd, .45);
            const sz = FX.pistol.flash * (.8 + pose.flash * .6);
            f.scale.set(sz, sz, 1); f.material.opacity = pose.flash; f.visible = true;
          }
        }
      }
      applied.length = 0;
    },
    reset(world) {
      attack = null; adsHeld = false; fireHeld = false; adsAmount = 0;
      optics.release();
      if (overlay) overlay.hidden = true;
      if (flash) flash.visible = false;
      if (hitMark) hitMark.classList.remove('on');
    },
    state() {
      const C=window.__city?.C;
      return {kind:attack?.kind||null,ads:adsHeld||fireHeld,manualAds:adsHeld,fireAds:fireHeld,adsAmount,sight,
        fov:C?effectiveCityFov(C.fov,C.zoom):null,rawFov:C?.fov??null,zoom:C?.zoom??null};
    }
  };
  return api;
}
