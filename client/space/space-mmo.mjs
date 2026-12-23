// Space MMO v1 (client side of server/space-mmo.js, ws ?mode=space): other pilots flying in your star system and other
// players walking inside Burn Station, with names and their server-verified faction tag. Same pattern as the City/Ithren
// presence: 5 Hz state out, 5 Hz snapshots in, interpolated here. Rooms cap at 16 per zone shard (server).
// Draws: space peers 1 (InstancedMesh, ≤ 15), station peers ≤ 8 posed walker bodies (lite). Labels: DOM, nearest 6.
// The socket opens only while you fly or walk the station, and closes after 20 s idle. ?spacemmo=0 = off.
import * as THREE from 'three';
import { buildPlayerWalker, poseWalker } from '../js/walker.js';
import { guestId } from './gof-net.mjs';
import { loadShipModels, HULL_MODEL, SHIP_MODELS_ON, shipQuat } from './space-ship-models.mjs';

const SEND_MS = 200, IDLE_CLOSE_MS = 20000, MAX_SHIPS = 15, MAX_WALKERS = 8, LABELS = 6;
// other pilots' squadron wingmen (presence `wg`, relayed by server/space-mmo.js at 2.5 Hz): drawn with their class hull
// (talon / raptor / warden / mender, the same InstancedMeshes as peer hulls), nearest MAX_PEER_WINGS. ?wingshare=0 = off.
const MAX_PEER_WINGS = 24, WING_HULL = ['talon', 'raptor', 'warden', 'mender'];
const WING_SHARE = (() => { try { return new URLSearchParams(location.search).get('wingshare') !== '0'; } catch { return true; } })();
function wsUrl() {
  const host = location.hostname, http = /fly\.dev$|localhost$|^127\.0\.0\.1$/.test(host) ? location.origin : 'https://burn-city-game.fly.dev';
  const u = new URL(http); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; u.pathname = '/'; u.search = '';
  u.searchParams.set('mode', 'space'); u.searchParams.set('guest', guestId());
  try { const t = localStorage.getItem('bcToken'); if (t) u.searchParams.set('token', t); } catch {}
  return u.toString();
}
const myName = () => { try { return (localStorage.getItem('bc_name') || 'Pilot').slice(0, 16); } catch { return 'Pilot'; } };

export function startSpaceMmo({ city, root, layer, getShip = () => 'cb1', getCb1 = () => null, getGun = () => null, test = false }) {
  const c = city, C = c.C, low = c.MOBILE || c.TIER === 'low';
  let ws = null, open = false, lastUse = 0, sendT = 0, backoff = 2000, retryAt = 0, zone = null, me = null, myId = null;
  const peers = new Map();   // id -> { id, n, tag, ship, cur:{x,y,z,yaw,pitch}, tgt, lv, a, seen, w? }
  let snaps = 0, room = 0, roomN = 0, patrol = null;
  let trigger = false, special = false, lock = 0, transportDisabled=false;
  const patrolEvents = [];
  function resetPatrol() { patrol=null;patrolEvents.length=0;trigger=false;special=false;lock=0; }
  function connect() {
    if (ws || transportDisabled || performance.now() < retryAt) return;
    try { ws = new WebSocket(wsUrl()); } catch { retryAt = performance.now() + backoff; return; }
    const link = ws;
    link.onopen = () => { if (ws !== link) return; open = true; sendT = SEND_MS; backoff = 2000; };
    link.onmessage = e => { if (ws !== link) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m?.t !== 'space') return; if (m.e === 'hello') myId = m.id; else if (m.e === 'snap') onSnap(m);
      else if (m.e==='patrolKill'||m.e==='patrolHit'||m.e==='patrolJoin') { if (m.zone===zone&&patrol&&m.epoch===patrol.epoch&&patrolEvents.length<60)patrolEvents.push(m); }
      else for (const f of evHooks) try { f(m); } catch {} };
    link.onclose = e => { if (ws !== link) return; if (e && e.code===4003) transportDisabled=true; ws = null; open = false; resetPatrol(); peers.forEach(dropPeer); peers.clear(); retryAt = performance.now() + backoff; backoff = Math.min(30000, backoff * 2); };
    link.onerror = () => {};
  }
  function onSnap(m) {
    if (m.zone !== zone) return;
    snaps++; room = m.room; roomN = m.n; const now = performance.now(), seen = new Set();
    if(Array.isArray(m.patrol)&&(Array.isArray(m.dl)||Array.isArray(m.wh))&&patrolEvents.length<60)patrolEvents.push({e:'dealt',epoch:m.patrolEpoch,dl:m.dl||[],wh:m.wh||[]});   // hit confirmations
    if(Array.isArray(m.patrol))patrol={epoch:m.patrolEpoch,foes:m.patrol.slice(0,12),hg:Array.isArray(m.hg)?m.hg.filter(Number.isSafeInteger).slice(0,8):[],tracers:Array.isArray(m.tracers)?m.tracers.slice(0,24).filter(o=>Array.isArray(o)&&o[6]!==myId):[],at:now};
    if(patrol&&Array.isArray(m.tracers)&&Array.isArray(m.tk)){const keep=m.tracers.slice(0,24).map((o,i)=>[o,m.tk[i]|0]).filter(([o])=>Array.isArray(o)&&o[6]!==myId);patrol.kinds=keep.map(x=>x[1]);}   // weapon kind per tracer (plasma/acid look)
    if(patrol&&Array.isArray(m.bm))patrol.beams=m.bm.slice(0,8).filter(q=>Array.isArray(q)&&q.length>=7&&q.slice(0,6).every(Number.isFinite)&&q[7]!==myId);   // other pilots' beams
    for (const p of m.peers || []) {
      seen.add(p.id); let q = peers.get(p.id);
      if (!q) { q = { id: p.id, cur: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch || 0 } }; peers.set(p.id, q); }
      Object.assign(q, { n: p.n || 'Pilot', tag: p.tag || '', ship: p.ship, lv: p.lv | 0, a: p.a | 0, tgt: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch || 0 }, seen: now });
      if (m.wt && WING_SHARE) {   // wing frames: every other snapshot; no `wg` on one = that pilot has no wingmen out
        const list = Array.isArray(p.wg) ? p.wg.slice(0, 6).filter(w => Array.isArray(w) && w.length >= 6 && w.slice(0, 6).every(Number.isFinite)) : [];
        q.wg = list.map((w, i) => { const o = q.wg?.[i], t = { x: w[0], y: w[1], z: w[2], yaw: w[3], pitch: w[4] };
          return { c: Math.max(0, Math.min(3, w[5] | 0)), tgt: t, cur: o && Math.hypot(o.cur.x - t.x, o.cur.y - t.y, o.cur.z - t.z) < 1500 ? o.cur : { ...t } }; });
      }
    }
    for (const [id, q] of peers) if (!seen.has(id)) { dropPeer(q); peers.delete(id); }
  }
  function send(o) { if (open && ws?.readyState === 1 && ws.bufferedAmount < 32000) try { ws.send(JSON.stringify(o)); } catch {} }
  function use(z) { lastUse = performance.now(); if (zone !== z) { zone = z; room = 0; roomN = 0; sendT = SEND_MS; resetPatrol(); peers.forEach(dropPeer); peers.clear(); } connect(); }
  function idle() {
    if (zone !== null) send({ t: 'st', zone: null });
    zone = null; room = 0; roomN = 0; resetPatrol(); for (const q of peers.values()) dropPeer(q); peers.clear(); ships.count = 0; for (const o of real.values()) { o.count = 0; o.visible = false; } labels.forEach(l => l.hidden = true);
    if (ws && performance.now() - lastUse > IDLE_CLOSE_MS) { try { ws.close(); } catch {} ws = null; open = false; }
  }
  // ---- smoothing: exponential approach to the latest snapshot (snapshots are 200 ms apart)
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function smooth(q, dt) { const k = 1 - Math.exp(-dt * 6), t = q.tgt; if (!t) return; const cu = q.cur;
    if (Math.hypot(t.x - cu.x, t.y - cu.y, t.z - cu.z) > (zone === 'bst' ? 6 : 1500)) Object.assign(cu, t);   // teleport/jump: snap
    cu.x += (t.x - cu.x) * k; cu.y += (t.y - cu.y) * k; cu.z += (t.z - cu.z) * k; cu.yaw += wrap(t.yaw - cu.yaw) * k; cu.pitch += (t.pitch - cu.pitch) * k; }

  // ---- space peers: one InstancedMesh of a small dart hull, engine-lit, coloured by faction tag
  const hullGeo = (() => { const g = new THREE.ConeGeometry(4, 18, 6); g.rotateX(-Math.PI / 2); const w = new THREE.BoxGeometry(16, 1.2, 5); w.translate(0, 0, 3); const pos = [...g.toNonIndexed().attributes.position.array, ...w.toNonIndexed().attributes.position.array]; const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.computeVertexNormals(); return out; })();
  const ships = new THREE.InstancedMesh(hullGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), MAX_SHIPS);
  ships.name = 'space_mmo_peers'; ships.frustumCulled = false; ships.layers.set(layer); root.add(ships);
  ships.setColorAt(0, new THREE.Color(0xffffff)); ships.count = 1;   // warm the instanced-colour program now, not when the first pilot shows up
  (async () => { const R = c.R; try { if (R?.compileAsync) await R.compileAsync(ships, C, c.S); } catch {} ships.count = 0; })();
  // real hulls (Space Fleet, Dec 8 2026): a peer flying a Frontier/GoF hull draws that model from the shared ship-model cache
  // (space-ship-models.mjs loadShipModels: one load per page, survives every area change). One InstancedMesh per hull that
  // is actually flying near you (≤ 6 hulls), built exactly like Space War's wingmen (instanced colour, same materials) so it
  // reuses their programs, warmed before showing. For CB1 share the airport low-detail model.
  // The generic dart is only a temporary loading/error fallback (or if models are disabled).
  const real = new Map(); let realModels = null, loading = null, retryModelsAt = 0;
  const cb1Local = new THREE.Matrix4();
  function realMesh(id) {
    if (!SHIP_MODELS_ON) return null;
    const key = id === 'cb1' ? id : Object.hasOwn(HULL_MODEL, id) ? HULL_MODEL[id] : null;
    if (!key) return null;
    let o = real.get(key); if (o) return o.ready ? o : null;
    let m;
    if (key === 'cb1') {
      const source = getCb1(); if (!source) return null;
      let mesh; source.traverse(node => { if (node.isMesh && !mesh) mesh = node; });
      if (!mesh) return null;
      source.updateWorldMatrix(true, true);
      // Use the model's local airport scale/orientation, without its aircraft's world pose.
      cb1Local.copy(source.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
      m = mesh;
    } else {
      if (!realModels && !loading && performance.now() >= retryModelsAt) {
        loading = loadShipModels({ lo: low }).then(r => { realModels = r.models; })
          .catch(() => { retryModelsAt = performance.now() + 20000; }).finally(() => { loading = null; });
      }
      m = realModels?.get(key); if (!m) return null;
    }
    const cap = MAX_SHIPS + MAX_PEER_WINGS;   // peer hulls + peers' wingmen of this hull
    o = new THREE.InstancedMesh(m.geometry, m.material, cap); o.name = 'space_mmo_' + key; o.frustumCulled = false; o.layers.set(layer);
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    o.count = 0; o.ready = false; o.userData.hull = key; real.set(key, o); root.add(o);
    (async () => { const R = c.R; o.count = 1; try { if (R?.compileAsync) await R.compileAsync(o, C, c.S); } catch {} o.count = 0; o.ready = true; })();
    return null;
  }
  const TAGC = { LEAGUE: 0xffb35c, CORSAIR: 0xff6a5a, EMBER: 0xc9f27a }, col = new THREE.Color(), M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
  // ---- labels (name + tag)
  const css = document.createElement('style'); css.textContent = `.bcMmoTag{position:fixed;left:0;top:0;z-index:39;pointer-events:none;transform-origin:0 0;font:700 11px/1.15 system-ui;color:#fff;text-shadow:0 1px 2px #000,0 0 4px #000;text-align:center;white-space:nowrap}
.bcMmoTag small{display:block;font:800 9.5px/1.2 system-ui;letter-spacing:.06em;color:var(--c,#ffd79a)}body.bc-sw-fight .bcMmoTag{opacity:.55}`; document.head.append(css);
  const labels = Array.from({ length: LABELS }, () => { const d = document.createElement('div'); d.className = 'bcMmoTag'; d.hidden = true; d.innerHTML = '<span></span><small></small>'; document.body.append(d); return d; });
  function label(i, q, wp, lift) {
    const d = labels[i]; P.copy(wp); P.y += lift; P.project(C);
    if (P.z > 1 || Math.abs(P.x) > 1.05 || Math.abs(P.y) > 1.05) { d.hidden = true; return; }
    d.hidden = false; const x = (P.x + 1) / 2 * innerWidth, y = (1 - P.y) / 2 * innerHeight;
    d.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
    if (d.dataset.k !== q.n + q.tag) { d.dataset.k = q.n + q.tag; d.firstChild.textContent = q.n; d.lastChild.textContent = q.tag; d.style.setProperty('--c', '#' + new THREE.Color(TAGC[q.tag.split(' ')[0]] || 0xffd79a).getHexString()); }
  }
  let wingDraws = 0, lastSend = -1e9, sent = 0;
  // Presence goes out every SEND_MS of WALL clock. It used to count the frame dt, which the City clamps to 50 ms, so below
  // 20 fps it slowed down (2 fps → one frame per 2 s) and the shared battle (server/space-patrol.js, 1.6 s staleness)
  // dropped you from the fight: your shots and lock stopped counting on a struggling phone (Dec 9 2026 hit-registration fix).
  const due = () => { const n = performance.now(); if (sendT >= SEND_MS) { sendT = 0; lastSend = n - SEND_MS; } if (n - lastSend < SEND_MS) return false; lastSend = n; sent++; return true; };
  function flight(dt, f, system, patrolEnabled=false, wings=null) {
    use('sys:' + (system || 'burn'));
    if (due()) { const wg = WING_SHARE && typeof wings === 'function' ? wings() : null;
      const gun = patrolEnabled ? getGun() : null;
      send({ t: 'st', zone, x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: f.pitch, ship: getShip(), ...(gun&&{gun}), n: myName(), war: patrolEnabled?1:0, trigger:trigger?1:0, special:special?1:0, ...(lock&&{lock}), ...(wg&&{wg}) }); trigger=false;special=false; }
    const list = [...peers.values()].slice(0, MAX_SHIPS); let n = 0;
    const camL = P.copy(C.position).sub(root.position).clone();
    list.sort((a, b) => Math.hypot(a.cur.x - camL.x, a.cur.y - camL.y, a.cur.z - camL.z) - Math.hypot(b.cur.x - camL.x, b.cur.y - camL.y, b.cur.z - camL.z));
    for (const o of real.values()) o.count = 0;
    for (const q of list) {
      smooth(q, dt); const o = realMesh(q.ship); shipQuat(o?.userData.hull ?? 'cb1', q.cur.yaw, q.cur.pitch, 0, Qt);
      M.compose(P.set(q.cur.x, q.cur.y, q.cur.z), Qt, S1);
      if (o) { if (o.userData.hull === 'cb1') M.multiply(cb1Local); o.setMatrixAt(o.count++, M); continue; }
      ships.setMatrixAt(n, M); ships.setColorAt(n, col.setHex(TAGC[q.tag.split(' ')[0]] || 0x9fd8ff)); n++;
    }
    // peers' wingmen (nearest first, ≤ MAX_PEER_WINGS), smoothed like the peers
    wingDraws = 0;
    if (WING_SHARE) for (const q of list) for (const w of q.wg || []) {
      if (wingDraws >= MAX_PEER_WINGS) break;
      const k = 1 - Math.exp(-dt * 6), cu = w.cur, t = w.tgt;
      cu.x += (t.x - cu.x) * k; cu.y += (t.y - cu.y) * k; cu.z += (t.z - cu.z) * k; cu.yaw += wrap(t.yaw - cu.yaw) * k; cu.pitch += (t.pitch - cu.pitch) * k;
      const o = realMesh(WING_HULL[w.c]); if (!o || o.count >= o.instanceMatrix.count) continue;
      shipQuat(o.userData.hull, cu.yaw, cu.pitch, 0, Qt); M.compose(P.set(cu.x, cu.y, cu.z), Qt, S1); o.setMatrixAt(o.count++, M); wingDraws++;
    }
    for (const o of real.values()) { o.visible = o.count > 0; if (o.count) o.instanceMatrix.needsUpdate = true; }
    ships.count = n; ships.instanceMatrix.needsUpdate = true; if (ships.instanceColor) ships.instanceColor.needsUpdate = true;
    const wp = new THREE.Vector3();
    for (let i = 0; i < LABELS; i++) { const q = list[i]; if (!q) { labels[i].hidden = true; continue; } wp.set(q.cur.x, q.cur.y, q.cur.z).add(root.position); label(i, q, wp, 14); }
  }
  // ---- station peers: posed walker bodies (lite), only on your deck
  const pool = [];
  function walkerFor(q, sroot) {
    if (q.w) return q.w; let w = pool.pop();
    if (!w) { if ([...peers.values()].filter(x => x.w).length >= MAX_WALKERS) return null; w = buildPlayerWalker({ suit: 0x3a4a5e, accent: 0xffb35c, skin: q.id % 5, lite: true }); w.name = 'bst_peer'; }
    if (w.parent !== sroot) sroot.add(w); w.traverse(o => o.layers.set(11)); w.visible = true; q.w = w; q.ph = 0; return w;
  }
  function dropPeer(q) { if (q.w) { q.w.visible = false; pool.push(q.w); q.w = null; } }
  let layerT = 0;
  function walk(dt, pose, { root: sroot, floorY }) {
    use('bst');
    if (due()) { send({ t: 'st', zone, x: pose.x, y: floorY(pose.level), z: pose.z, yaw: pose.yaw, lv: pose.level, a: pose.moving ? 1 : 0, n: myName() }); }
    const now = performance.now() / 1000, wp = new THREE.Vector3(); let li = 0;
    if ((layerT -= dt) <= 0) { layerT = .5; for (const q of peers.values()) q.w?.traverse(o => o.layers.set(11)); }   // models mount asynchronously
    for (const q of peers.values()) {
      smooth(q, dt);
      if (q.lv !== pose.level) { dropPeer(q); continue; }
      const w = walkerFor(q, sroot); if (!w) continue;
      w.position.set(q.cur.x, floorY(q.lv), q.cur.z); w.rotation.set(0, -q.cur.yaw, 0);
      q.ph += dt * (q.a ? 2.4 : 0); poseWalker(w, q.ph, q.a ? 1 : 0, now, false, q.a ? 1.4 : 0, false, null);
      if (li < LABELS) { wp.set(q.cur.x, floorY(q.lv), q.cur.z).add(sroot.position); label(li++, q, wp, 2.1); }
    }
    for (; li < LABELS; li++) labels[li].hidden = true;
    ships.count = 0; for (const o of real.values()) { o.count = 0; o.visible = false; }
  }
  const api = { flight, walk, idle,
    patrol: () => open && zone==='sys:burn' && patrol && performance.now()-patrol.at<1800 ? patrol : null,
    patrolDisabled: () => transportDisabled,
    patrolInput: (fire,useSpecial,lockId=0) => { trigger=trigger||!!fire;special=special||!!useSpecial;lock=Number.isSafeInteger(lockId)&&lockId>0?lockId:0; },
    drainPatrol: () => patrolEvents.splice(0),
    engagePatrol: site => { if(!api.patrol())return false;send({t:'engage',site});return true; },
    stats: () => ({ open, zone, room, roomN, peers: peers.size, snaps, sent, ships: ships.count, peerWings: wingDraws, real: Object.fromEntries([...real].map(([k, o]) => [k, o.ready ? o.count : 'warming'])), walkers: [...peers.values()].filter(q => q.w).length, myId }) };
  if (test) api.peers = () => [...peers.values()].map(q => ({ id: q.id, n: q.n, tag: q.tag, ship: q.ship, lv: q.lv, x: +q.cur.x.toFixed(1), z: +q.cur.z.toFixed(1), body: !!q.w,
    wings: (q.wg || []).map(w => ({ c: w.c, hull: WING_HULL[w.c], x: Math.round(w.cur.x), y: Math.round(w.cur.y), z: Math.round(w.cur.z) })) }));
  // Faction War (faction-war.mjs): PvP shots ride this socket; other server events (pvpHit/pvpDown) go to listeners
  const evHooks = new Set();
  Object.assign(api, { send: o => send(o), onEvent: f => { evHooks.add(f); return () => evHooks.delete(f); }, myId: () => myId, zone: () => zone,
    list: () => [...peers.values()].map(q => ({ id: q.id, n: q.n, tag: q.tag || '', ship: q.ship, x: q.cur.x, y: q.cur.y, z: q.cur.z, yaw: q.cur.yaw, pitch: q.cur.pitch,
      wings: (q.wg || []).map((w, i) => ({ w: i, c: w.c, hull: WING_HULL[w.c], x: w.cur.x, y: w.cur.y, z: w.cur.z, yaw: w.cur.yaw, pitch: w.cur.pitch })) })) });
  return api;
}
