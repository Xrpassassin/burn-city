import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CINDER_BEATS, CINDER_ACTIVE_MS, CINDER_CYCLE, CINDER_SHARED_POLL_MS, cinderSample, cinderSharedTarget } from './cinder-batteries-core.mjs';

import { createChallengeHud } from './cinder-batteries-challenge.mjs';
import { createCinderAssist } from './cinder-batteries-assist.mjs';
import { cinderAssist } from '../space/gof-net.mjs';

const DISH = new URL('../arena/assets/cosmo/kenney-satelliteDish.glb', import.meta.url);
const POLL_MS = 24000;
const SHAPES = [[-42, 190, -38], [27, 231, -65], [62, 164, -16]];
const clamp = p => Math.max(0, Math.min(1, p));

export function createCinderBatteries({ THREE, parent, ground, orbit, orbitalLayer, districtPos, notify, eventsEnabled = true, fetchCue = fetch, sendAssist = cinderAssist, clock = () => performance.now() }) {
  let scene = null, offset = 0, next = 0, pending = false, pack = null, announced = '', last = null, lease = 0, drawing = null;
  const assist = createCinderAssist(), challenge = createChallengeHud(notify);
  let button = null, assistScene = null, submitting = false, attempted = '', announcedAssist = '';
  function queueShared(target) {
    submitting = true;
    attempted = target.id + ':' + target.assistRound;
    offerButton(false);
    void Promise.resolve(sendAssist({ op: 'cinder-assist', id: target.id, round: target.assistRound })).then(reply => {
      if (reply?.ok && scene?.id === target.id && scene.assistRound === target.assistRound)
        scene = { ...scene, assistBeat: reply.scene.assistBeat };
      if (!reply?.ok) notify?.(reply?.reason === 'already_queued' ? 'Another pilot already queued termination' :
        reply?.reason === 'join_battle' ? 'Join the Iron Drift battle to assist' : 'Termination window closed');
    }).catch(() => notify?.('Tower Control link unavailable')).finally(() => { submitting = false; });
  }
  function offerButton(show) {
    if (!button && show) {
      button = document.createElement('button');
      button.id = 'bcCinderAssist';
      button.type = 'button';
      button.textContent = 'Terminate orbital debris';
      button.style.cssText = 'position:fixed;z-index:65;top:calc(env(safe-area-inset-top, 0px) + 98px);left:50%;transform:translateX(-50%);min-height:44px;max-width:62vw;padding:6px 14px;border:1px solid #81ead9;border-radius:9px;background:#081c26f5;color:#bcfff1;font:700 13px system-ui;box-shadow:0 0 15px #68ffdf2c;pointer-events:auto;touch-action:manipulation';
      for (const event of ['pointerdown', 'pointerup']) button.addEventListener(event, e => e.stopPropagation());
      button.addEventListener('click', e => {
        e.stopPropagation();
        const tick = clock();
        if (document.hidden || tick >= lease || submitting || !assistScene) return;
        if (assistScene.sharedAssist) {
          if (attempted !== assistScene.id + ':' + assistScene.assistRound && cinderSharedTarget(assistScene, tick + offset) >= 0)
            queueShared(assistScene);
          return;
        }
        if (!assist.engage(assistScene, tick + offset)) return;
        offerButton(false);
        notify?.('Termination queued · debris breaking up near BURN City');
      });
      document.body.append(button);
    }
    if (button && button.hidden === show) button.hidden = !show;
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pull = async tick => {
    next = tick + POLL_MS; pending = true;
    try {
      const r = await fetchCue('/api/space/gof/cinder', { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!r.ok) { scene = null; return; }
      const reply = await r.json(), end = clock(), v = reply?.scene;
      if (Number.isSafeInteger(reply?.serverTime)) {
        offset = reply.serverTime - (tick + end) / 2; lease = end + POLL_MS * 1.7;
        if (Number.isSafeInteger(v?.until)) next = Math.min(next, end + Math.max(1500, v.until - reply.serverTime + 100));
        const previous = scene;
        scene = v && typeof v.id === 'string' && Number.isSafeInteger(v.at) && Number.isSafeInteger(v.until) && v.at <= reply.serverTime && v.until > reply.serverTime ? v : null;
        if (scene?.sharedAssist && scene.id === previous?.id && scene.assistRound === previous.assistRound && previous.assistBeat != null)
          scene = { ...scene, assistBeat: previous.assistBeat }; // A late GET cannot undo the server acknowledgement.
        if (scene?.sharedAssist && (reply.serverTime - scene.at) % CINDER_CYCLE < CINDER_ACTIVE_MS)
          next = end + CINDER_SHARED_POLL_MS;
      }
    } catch { /* no active cue when the last one expires */ } finally { pending = false; }
  };
  let station = null;
  const mountStation = () => {
    const body = new THREE.Group(), hinge = new THREE.Group();
    body.name = 'Cinder Battery · Airport';
    body.position.set(ground.x, ground.y, ground.z);
    body.add(hinge);
    parent.add(body);
    const plate = new THREE.MeshStandardMaterial({ color: 0x536b7b, roughness: .72 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5, .85, 8), plate);
    base.position.y = .425; body.add(base);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.1, .16, .15),
      new THREE.MeshBasicMaterial({ color: 0x86eada }));
    lamp.position.set(0, .57, 4.49); body.add(lamp);
    hinge.position.y = 1.5;
    hinge.rotation.x = .22;
    const carrier = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), plate);
    carrier.scale.set(2.6, .65, 2.6); hinge.add(carrier);
    let model = false;
    // Kenney Space Kit / CC0. The existing dish is a fictional debris emitter.
    new GLTFLoader().load(DISH.href, ({ scene: dish }) => {
      dish.scale.setScalar(6); hinge.add(dish); carrier.visible = false; model = true;
    }, undefined, () => {});
    return { body, hinge, get model() { return model; } };
  };
  const mount = () => {
    const root = new THREE.Group(); root.name = 'Cinder Batteries'; parent.add(root);
    const stone = new THREE.IcosahedronGeometry(1, 0);
    const streakGeo = new THREE.CylinderGeometry(.22, .54, 1, 5);
    const lit = new THREE.MeshBasicMaterial({ color: 0xffac59, toneMapped: false, fog: false });
    const ember = new THREE.MeshBasicMaterial({ color: 0xff7a43, toneMapped: false, fog: false });
    const pulse = new THREE.MeshBasicMaterial({ color: 0xffe4aa, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    const flash = new THREE.Mesh(stone, pulse); root.add(flash);
    const traces = [0, 1, 2].map(() => { const m = new THREE.Mesh(streakGeo, lit); root.add(m); return m; });
    const chunks = [0, 1, 2].map(() => { const m = new THREE.Mesh(stone, ember); root.add(m); return m; });
    const aim = new THREE.Vector3(), anchor = new THREE.Vector3(), point = new THREE.Vector3(), axis = new THREE.Vector3(0, 1, 0);
    return { root, flash, traces, chunks, aim, anchor, point, axis, pulse };
  };
  function frame(view, nearCity = false, nearAirport = true) {
    const showStation = view === 'street' && nearAirport && !document.hidden;
    if (showStation && !station) station = mountStation();
    if (station) station.body.visible = showStation;
    if (!eventsEnabled) return;
    const tick = clock();
    if (view !== 'orbit') challenge.frame(false, tick);
    if (view && !document.hidden && !pending && tick >= next) void pull(tick);
    const t = tick + offset, present = view && !document.hidden && tick < lease;
    const sample = present ? cinderSample(scene, t) : null;
    // Keep the button out of the street, boarding, other sectors and hidden tabs.
    // Shared mode checks active flagship participation on the server; local mode stays near the city.
    assistScene = present && view === 'orbit' && (nearCity || scene?.sharedAssist) ? scene : null;
    offerButton(assistScene?.sharedAssist
      ? !submitting && attempted !== assistScene.id + ':' + assistScene.assistRound && cinderSharedTarget(assistScene, t) >= 0
      : assist.canAssist(assistScene, t));
    if (present && scene?.sharedAssist && scene.assistBeat != null) {
      const key = scene.id + ':' + scene.assistRound;
      if (announcedAssist !== key && t < scene.at + scene.assistRound * CINDER_CYCLE + CINDER_BEATS[scene.assistBeat]) {
        announcedAssist = key;
        notify?.('Tower Control · debris termination imminent');
      }
    }
    const guided = sample && (scene.sharedAssist ? sample.guided === true : assistScene && assist.active(assistScene, t, sample.index));
    last = sample ? { id: scene.id, view, ...sample, guided: !!guided } : null;
    if (sample) {
      const round = Math.floor((t - scene.at) / CINDER_CYCLE), wave = scene.id + ':' + round;
      if (announced !== wave) { announced = wave; notify?.(`Orbital debris inbound · ${sample.district} defense ${(sample.rate / 10000).toFixed(4)}%`); }
    }
    if (!sample) {
      if (pack) pack.root.visible = false;
      if (showStation) station.hinge.rotation.set(.22, 0, 0);
      return;
    }
    const a = pack || (pack = mount()), { root, flash, traces, chunks, aim, anchor, point, axis, pulse } = a;
    const far = view === 'orbit', absorbs = sample.district !== 'BURN';
    const origin = far ? orbit : (absorbs ? districtPos?.(sample.district) || ground : ground);
    root.visible = true; root.position.set(origin.x, origin.y, origin.z); root.scale.setScalar(far ? 2.6 : 1);
    if (drawing !== view) { drawing = view; root.traverse(x => x.layers.set(far ? orbitalLayer : 0)); }
    const p = sample.t, hit = .68, reached = (sample.cleared || guided) && p >= hit, calm = motion.matches, [x, y, z] = SHAPES[sample.index];
    pulse.color.setHex(guided ? 0x82ffee : absorbs ? 0xb887ff : 0xffe4aa);
    anchor.set(0, 4, 0); point.set(absorbs ? 0 : x, absorbs ? 27 : y, absorbs ? 0 : z); aim.copy(point).sub(anchor);
    chunks[0].material.color.setHex(guided ? 0x7efce7 : sample.kind === 'barrage' ? 0xff8366 : 0xffaa66);
    // Only a decorative hinge follows the authored camera-friendly poses.
    const settle = calm ? 1 : clamp(p / .23);
    if (showStation) {
      if (absorbs) station.hinge.rotation.set(.22, 0, 0);
      else station.hinge.rotation.set(.15 + settle * .72, 0, -.22 + sample.index * .22 * settle);
    }
    for (let i=0;i<3;i++) {
      const m=traces[i], u=(p-.20-i*.08)/.45;
      m.visible=!absorbs && u>0 && u<1 && (!calm||i===0);
      if (m.visible) {
        m.position.copy(anchor).addScaledVector(aim,u);
        if (!sample.cleared) m.position.x += 32 * u;
        m.quaternion.setFromUnitVectors(axis,a.aim.normalize());
        m.scale.set(1 + (far ? .8 : 0), 13 + i * 3, 1 + (far ? .8 : 0));
        aim.copy(point).sub(anchor);
      }
      const c=chunks[i], n=clamp(p/hit);
      c.visible=!calm||i===0;
      c.position.copy(point).add( a.anchor.set((i-1)*8+(1-n)*(-80), (1-n)*115, (1-n)*43));
      if (!sample.cleared && !guided && p>hit) c.position.add(a.anchor.set((p-hit)*124,-(p-hit)*55,(p-hit)*55));
      if ((guided || (absorbs && sample.cleared)) && !calm && n < 1) {
        const radius = 30 * (1 - n) * Math.sin(Math.PI * n);
        const phase = n * Math.PI * 2 + i * 2.1;
        c.position.x += Math.cos(phase) * radius;
        c.position.z += Math.sin(phase) * radius;
      }
      if (reached) c.position.add(a.anchor.set((p-hit)*(i-1)*(absorbs?12:62),-(p-hit)*(absorbs?18:48),(p-hit)*(i-1)*27));
      c.scale.setScalar(Math.max(.1,(i===1?3.3:1.8)*(reached?1-(p-hit)*(absorbs?3.1:2.9):1)));
      c.rotation.set(calm?0:p*(i+2),calm?0:p*3,0);
      anchor.set(0,4,0);
    }
    flash.visible=reached;
    if (reached) { const fade=clamp((p-hit)/(1-hit)); flash.position.copy(point); flash.scale.setScalar(calm?6:4+15*fade); pulse.opacity=(calm?.54:.8)*(1-fade); }
  }
  return { frame, towerFrame: inZone => eventsEnabled && challenge.frame(inZone, clock()), acceptCityContact: () => eventsEnabled && challenge.contact(true, clock()), stats: () => ({ last, challenge: challenge.phase(), model: station?.model ?? false, landmark: station?.body.visible ?? false, allocated: !!pack, visible: pack?.root.visible ?? false }) };
}
