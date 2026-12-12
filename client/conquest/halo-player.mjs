// Ground Conquest · Halo-style combat, the player's side (Dec 10, 2026). Rules live in combat-core.mjs; this module is the
// page part: shield bar over health (recharges after 4 s out of fire, breaks with a flash), melee (F / optional touch control), frag
// grenades (G / ● button, two per life, arc along your aim, blinking light, blast FX, a warning arrow when one lands near
// you), weapon pickups from fallen enemies (E / tap the prompt: 3 magazines, then back to your own gun), the enemy under
// your crosshair is marked so the AI knows to dodge, and your shots make noise the AI can hear (suppressors are quiet).
// Kill switch ?halo=0 (conquest.mjs never mounts this). Budget: grenades 1 draw (shares the rocks' program), blasts and
// blinks reuse the weapon-FX flash pool (0 draws). Phone-first: buttons sit in the right-thumb cluster, the prompt is a
// big tap target above the status box.
import * as THREE from 'three';
import * as K from './conquest-core.mjs';
import * as H from './combat-core.mjs';

export function mountHalo(o) {
  const { S, st, P, gy, touch, gearLab, FXW, net, feed, hitMark, C, foeName, ownName } = o;
  const $ = id => document.getElementById(id), hud = $('cqHud'), vit = $('cqVit');
  // ---- DOM: shield bar (first row of the status box), melee + grenade buttons, pickup prompt, grenade warning
  const shBar = document.createElement('div'); shBar.className = 'bar sh'; shBar.setAttribute('aria-label', 'Shield'); shBar.innerHTML = '<i id="cqSh"></i>'; vit.prepend(shBar);
  const mk = (id, label, text) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'cqHalo'; b.setAttribute('aria-label', label); b.textContent = text; hud.append(b); return b; };
  const NADE_KEY = gearLab ? 'KeyT' : 'KeyG';
  const meleeBtn = mk('cqMelee', 'Melee (F)', 'MELEE'); meleeBtn.hidden = true;
  const nadeBtn = mk('cqNade', `Throw grenade (${NADE_KEY.slice(3)})`, '● 2');
  const pickBtn = mk('cqPick', 'Take weapon (E)', ''); pickBtn.hidden = true;
  const warn = document.createElement('div'); warn.id = 'cqNadeWarn'; warn.setAttribute('aria-hidden', 'true'); warn.hidden = true; warn.textContent = '⚠'; hud.append(warn);
  document.body.classList.add('halo'); document.body.classList.toggle('cqLab', !!gearLab);
  const keys = $('cqKeys'); if (keys) keys.textContent += ` · F melee · ${NADE_KEY.slice(3)} grenade · E take weapon`;

  // ---- grenades: 1 draw, same material setup as the rocks (instanced, flat-shaded MeshStandardMaterial) so no new program
  const NG = 12, nadeIM = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.11, 0), new THREE.MeshStandardMaterial({ color: 0x2c3326, roughness: .6, flatShading: true }), NG);
  nadeIM.count = 0; nadeIM.frustumCulled = false; nadeIM.name = 'cq_nades'; S.add(nadeIM);
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), One = new THREE.Vector3(1, 1, 1), W = new THREE.Vector3();

  let frameSh = P.sh || 0, shHitT = 0;
  let wasSh = P.sh || 0, brokeT = 0, lastNadeT = -9, pickT = 0, near = null;
  const alive = () => o.alive() && P.alive && !st.over;
  function doMelee(auto = false) {
    if (!alive() || (P.meleeT ?? -9) > st.t) return null;
    P.yaw = o.yaw();
    const visible = auto ? v => H.clearClosePath(st, P, v) : null;
    if (auto && !H.meleeTarget(st, P, visible)) return null;
    o.onAttack?.();
    const guest = net.guest, v = H.melee(st, P, !guest, visible);
    if (v) { if (guest) net.queueHit(v.id, H.MELEE_DMG); const kill = !v.alive; hitMark(kill ? 3 : 1); if (kill) feed(`✖ ${v.name} · melee`); }
    o.kick(.03);
    return v;
  }
  function doNade() {
    if (!alive() || !(P.nades > 0) || st.t - lastNadeT < .6) return null;
    lastNadeT = st.t;
    const yaw = o.yaw(), pitch = Math.max(-.2, Math.min(.9, o.pitch() + .32));
    const n = H.throwNade(st, P, yaw, pitch, 15, 1.5);
    if (n) o.onAttack?.();
    if (n && net.guest) { n.local = true; net.nadeRemote(yaw, pitch); }
    H.noise(st, P, 18);
    return n;
  }
  function doPick() {
    if (!alive() || !near) return false;
    const d = near, ok = H.takeDrop(st, P, d);
    if (ok) { feed(`Picked up ${foeName(d)} · ${H.PICK_MAGS} mags`); o.onSwap(); }
    return ok;
  }
  // reload with a picked-up weapon spends one of its magazines; the last one empty = back to your own gun
  function reload() {
    if (P.pick && P.alive && P.reload <= 0 && P.mag < K.weaponOf(P).mag) { if (H.pickReload(P)) { backToOwn(); return true; } }
    return false;
  }
  function magOut() { if (!P.pick) return false; if (H.pickReload(P)) { backToOwn(); return true; } return false; }
  function backToOwn() { P.mag = K.weaponOf(P).mag; P.reload = 0; P.cd = .5; feed(`Out of ammo · back to your ${ownName()}`); o.onSwap(); }

  const press = (b, fn) => b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
  press(meleeBtn, () => doMelee()); press(nadeBtn, doNade); press(pickBtn, doPick);
  addEventListener('keydown', e => {
    if (e.repeat || e.target.closest?.('input,textarea') || hud.hidden) return;
    if (e.code === 'KeyF') doMelee(); else if (e.code === NADE_KEY) doNade(); else if (e.code === 'KeyE') doPick();
  });

  // ---- per frame (before the core step): shield regen for co-op guests (the host's step does everyone else), guest
  // grenades fly locally without damage, the pickup in reach, then the blasts and grenade drawing
  function step(dt) {
    if (net.guest) { if (P.alive) H.regen(st, P, dt); H.tickNades(st, dt, false); }
    near = alive() ? H.nearDrop(st, P) : null;
    if (st.drops?.length) st.drops = st.drops.filter(d => d.until > st.t);
  }
  function draw(dt) {
    // Compact shield hit indicator remains visible when the body is hidden in first person.
    const sh = P.sh || 0; if (sh < frameSh - .5 && alive()) { vit.classList.add('shHit'); clearTimeout(shHitT); shHitT = setTimeout(() => vit.classList.remove('shHit'), 220); } frameSh = sh;
    // blasts: take the grenade booms before the page's line-burst fallback sees them
    for (const b of st.booms || []) if (b.nade && !b.drawn) { b.drawn = true; FXW.explode(V.set(b.x, gy(b.x, b.z) + .4, b.z), H.NADE_R); if (Math.hypot(b.x - P.x, b.z - P.z) < H.NADE_R * 1.6 && alive()) o.kick(.035); }
    const L = st.nades || []; let n = 0, warnAt = null;
    for (const g of L) {
      if (n >= NG) break;
      E.set(g.fuse * 9, g.fuse * 6, 0); Qt.setFromEuler(E); M.compose(V.set(g.x, g.y, g.z), Qt, One); nadeIM.setMatrixAt(n++, M);
      if (Math.floor(g.fuse * (g.fuse < .5 ? 12 : 5)) % 2 === 0) FXW.blip(V, .3, g.side === 'p' ? 0x55b4ff : 0xff4636);
      if (g.side !== 'p' && alive() && Math.hypot(g.x - P.x, g.z - P.z) < H.NADE_R * 1.4 && (!warnAt || g.fuse < warnAt.fuse)) warnAt = g;
    }
    nadeIM.count = n; if (n) nadeIM.instanceMatrix.needsUpdate = true;
    // warning: an arrow on screen (clamped to the edge) where an enemy grenade lies
    warn.hidden = !warnAt;
    if (warnAt) { W.set(warnAt.x, warnAt.y + .3, warnAt.z).project(C); let x = W.x, y = W.y; if (W.z > 1) { x = -x; y = -y; }
      const m = Math.max(Math.abs(x), Math.abs(y)); if (m > .85 || W.z > 1) { x = x / m * .85; y = y / m * .85; }
      warn.style.transform = `translate(${((x + 1) / 2 * innerWidth - 16).toFixed(0)}px,${((1 - y) / 2 * innerHeight - 16).toFixed(0)}px)`; }
  }
  // ---- HUD (every few frames)
  function renderHud() {
    const max = P.shMax || 0, sh = Math.max(0, P.sh || 0);
    $('cqSh').style.width = (max ? sh / max * 100 : 0) + '%';
    if (wasSh > 0 && sh <= 0 && max) { brokeT = performance.now(); vit.classList.add('shBroke'); }
    if (brokeT && performance.now() - brokeT > 700) { brokeT = 0; vit.classList.remove('shBroke'); }
    vit.classList.toggle('shLow', max > 0 && sh < max * .35);
    vit.classList.toggle('shCharge', max > 0 && sh > wasSh + .01 && sh < max);
    wasSh = sh;
    nadeBtn.textContent = '● ' + (P.nades | 0); nadeBtn.disabled = !(P.nades > 0);
    meleeBtn.classList.toggle('cd', (P.meleeT ?? -9) > st.t);
    meleeBtn.hidden = !touch || !o.manualTouchMelee?.() || !$('cqBreath').hidden;   // the hold-breath button takes this spot while scoped
    nadeBtn.hidden = !touch;
    if (near) { const t = `${touch ? 'Tap' : 'E'} · take ${foeName(near)}`; if (pickBtn.textContent !== t) pickBtn.textContent = t; }
    pickBtn.hidden = !near;
  }
  // the enemy under the crosshair (the AI dodges when you aim at it) and the noise your shots make
  const aimAt = v => { st.aimedAt = v ? v.id : null; };
  const shotNoise = gp => H.noise(st, P, H.HEAR_R * (gp?.loud ?? 1));
  return { step, draw, renderHud, reload, magOut, aimAt, shotNoise, autoMelee: () => doMelee(true), melee: () => doMelee(), nade: doNade, pick: doPick,
    state: () => ({ sh: P.sh, shMax: P.shMax, nades: P.nades, pick: P.pick, near: near && { cls: near.cls, id: near.id }, drops: (st.drops || []).length, live: (st.nades || []).length, aimedAt: st.aimedAt ?? null, meleeT: P.meleeT ?? null }) };
}
