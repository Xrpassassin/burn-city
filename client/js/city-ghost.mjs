import { guardStorage } from './safe-save-core.mjs';   // validated saves + backup slot (Jan 1, 2027)
// Burn City — Destiny-inspired "Ember Ghost" 3D Companion & Transmat Portal Cinematics.
// Features:
//  1. Articulated 3D floating Ember Ghost shell that follows your shoulder in Explore mode,
//     flares its petals when speaking/scanning/transmatting, and responds to [G], HUD button, or 3D click.
//  2. Diegetic Ghost comms bar with context-aware guidance, one-tap 3D golden Waypoint Beacons,
//     and interactive "Ask Ghost" (hooks into /api/npcs/chat when available + rich built-in city knowledge).
//  3. Smooth ~1.0s Destiny-style Transmat Portal cinematics for Explore <-> Drone flight transitions
//     with counter-rotating runic-hex ground portal, vertical light pillar, rising/descending motes,
//     avatar dissolve/materialize, smooth camera sweep, and procedural Web Audio chimes/swells.
import * as THREE from 'three';
import {ghostConciergeAction,ghostConciergeIntent} from './city-ghost-concierge.mjs';
import {initGhostWarp} from './ghost-warp.mjs';   // "Warp there" fast-travel cutscene (?ghostwarp=0 = off)
import {isWarpTravelAction,warpLabel,ghostWarpIntent} from './ghost-warp-core.mjs';
import {
  TRANSMAT_DURATION_MS,
  TRANSMAT_DROP_DURATION_MS,
  TRANSMAT_REDUCED_MS,
  WAYPOINT_ARRIVAL_RADIUS,
  resolveGhostLandmarks,
  findNearestLandmark,
  formatDistance,
  ghostContextLine,
  ghostOfflineReply,
  computeTransmatPose,
  shouldHideGhost,
  createGhostMemory,
  createGhostFollower,
} from './city-ghost-core.mjs';

const Q = new URLSearchParams(location.search);
if (Q.get('ghost') === '0') {
  // Kill switch if ever needed
} else {
  const waitCity = () => {
    if (window.__city && window.__city.S && window.__city.C && window.__city.P && window.__city.avatar) {
      initCityGhost(window.__city);
    } else {
      setTimeout(waitCity, 80);
    }
  };
  waitCity();
}

let reducedMotionQuery=null;
function prefersReducedMotion() {
  try { reducedMotionQuery||=window.matchMedia?.('(prefers-reduced-motion: reduce)');return !!reducedMotionQuery?.matches; } catch { return false; }
}

// ---------- Procedural Canvas Textures (zero external network fetches, crisp additive glow) ----------
function makeRadialGlowTexture(inner = 'rgba(255,220,140,1)', mid = 'rgba(255,140,48,0.45)', outer = 'rgba(255,90,20,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, mid);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makePortalRingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const cx = 256, cy = 256;
  g.clearRect(0, 0, 512, 512);

  // Outer luminous ring
  g.strokeStyle = 'rgba(255, 195, 95, 0.95)';
  g.lineWidth = 10;
  g.beginPath(); g.arc(cx, cy, 232, 0, Math.PI * 2); g.stroke();

  // Secondary cyan-gold segmented arcs
  g.strokeStyle = 'rgba(110, 242, 255, 0.9)';
  g.lineWidth = 6;
  for (let i = 0; i < 6; i++) {
    const a0 = i * (Math.PI / 3) + 0.08;
    const a1 = a0 + (Math.PI / 3) - 0.16;
    g.beginPath(); g.arc(cx, cy, 206, a0, a1); g.stroke();
  }

  // Geometric runic ticks around perimeter
  g.strokeStyle = 'rgba(255, 226, 150, 0.92)';
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 174 : 186;
    const r1 = 224;
    g.lineWidth = i % 3 === 0 ? 4 : 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.stroke();
  }

  // Inner sharp hex outline
  g.strokeStyle = 'rgba(255, 168, 66, 0.85)';
  g.lineWidth = 5;
  g.beginPath();
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = cx + Math.cos(a) * 168, y = cy + Math.sin(a) * 168;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makePortalDiscTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const cx = 256, cy = 256;
  const gr = g.createRadialGradient(cx, cy, 8, cx, cy, 248);
  gr.addColorStop(0, 'rgba(255, 245, 210, 0.92)');
  gr.addColorStop(0.28, 'rgba(110, 242, 255, 0.55)');
  gr.addColorStop(0.65, 'rgba(255, 152, 48, 0.35)');
  gr.addColorStop(1, 'rgba(255, 100, 20, 0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);

  // Nested counter-rotated hexes + radial spokes
  g.strokeStyle = 'rgba(255, 232, 175, 0.82)';
  for (const [r, rot, lw] of [[190, 0, 4], [135, Math.PI / 6, 3.5], [76, 0, 3]]) {
    g.lineWidth = lw;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = rot + (i / 6) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(125, 244, 255, 0.65)';
  g.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
    g.lineTo(cx + Math.cos(a) * 210, cy + Math.sin(a) * 210);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeBeamTexture(topColor = 'rgba(255, 168, 66, 0)', midColor = 'rgba(115, 240, 255, 0.34)', botColor = 'rgba(255, 210, 120, 0.92)') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, topColor);
  gr.addColorStop(0.55, midColor);
  gr.addColorStop(0.92, botColor);
  gr.addColorStop(1, 'rgba(255, 245, 220, 0.95)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 256);
  // Subtle vertical energy streaks
  g.fillStyle = 'rgba(255,255,255,0.18)';
  for (let x = 6; x < 64; x += 12) g.fillRect(x, 40, 2, 216);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// ---------- Procedural Web Audio (respects Burn City audio mute toggle) ----------
function playGhostChirp(city, kind = 'summon') {
  try {
    const a = city.audio?.();
    if (!a || !a.AC || !a.on || !a.master) return;
    const AC = a.AC;
    const now = AC.currentTime;
    const notes = kind === 'arrive'
      ? [740, 987.77, 1318.5]
      : kind === 'waypoint'
        ? [659.25, 880]
        : kind === 'dismiss'
          ? [784, 587.33]
          : [587.33, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.055;
      const osc = AC.createOscillator();
      const osc2 = AC.createOscillator();
      const gain = AC.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.04, t0 + 0.11);
      osc2.frequency.setValueAtTime(freq * 2, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(a.master);
      osc.start(t0); osc2.start(t0);
      osc.stop(t0 + 0.21); osc2.stop(t0 + 0.21);
    });
  } catch {}
}

function playTransmatSwell(city, direction = 'ascend') {
  try {
    const a = city.audio?.();
    if (!a || !a.AC || !a.on || !a.master) return;
    const AC = a.AC;
    const now = AC.currentTime;
    const dur = 0.92;
    const osc = AC.createOscillator();
    const shimmer = AC.createOscillator();
    const filter = AC.createBiquadFilter();
    const gain = AC.createGain();

    osc.type = 'sawtooth';
    shimmer.type = 'sine';
    filter.type = 'bandpass';
    filter.Q.value = 3.2;

    if (direction === 'ascend') {
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + dur * 0.85);
      shimmer.frequency.setValueAtTime(440, now);
      shimmer.frequency.exponentialRampToValueAtTime(1320, now + dur);
      filter.frequency.setValueAtTime(240, now);
      filter.frequency.exponentialRampToValueAtTime(2600, now + dur);
    } else {
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + dur * 0.88);
      shimmer.frequency.setValueAtTime(1180, now);
      shimmer.frequency.exponentialRampToValueAtTime(330, now + dur);
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + dur);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.08);

    osc.connect(filter);
    shimmer.connect(filter);
    filter.connect(gain);
    gain.connect(a.master);
    osc.start(now); shimmer.start(now);
    osc.stop(now + dur + 0.1); shimmer.stop(now + dur + 0.1);
  } catch {}
}

// ---------- 3D Articulated Ember Ghost Companion Rig ----------
function buildGhostRig(scene, glowTex) {
  const root = new THREE.Group();
  root.name = 'emberGhostRoot';
  const body = new THREE.Group();
  root.add(body);

  // Inner glowing eye core
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), coreMat);
  core.userData.isGhostHit = true;
  body.add(core);

  const irisMat = new THREE.MeshBasicMaterial({ color: 0xfff7e2 });
  const iris = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), irisMat);
  iris.position.z = 0.09;
  body.add(iris);

  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const aura = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 12), auraMat);
  body.add(aura);

  // Soft additive halo sprite (zero PointLight shader recompiles)
  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffa84c,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(1.15, 1.15, 1);
  body.add(halo);

  // Articulated faceted obsidian-gunmetal outer shell petals (8 pieces: 4 cardinal + 4 diagonal)
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x1b2232,
    metalness: 0.86,
    roughness: 0.22,
    emissive: 0x261508,
    emissiveIntensity: 0.65,
  });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0xff9e3d });
  const shellGroup = new THREE.Group();
  body.add(shellGroup);

  const petals = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const isCardinal = i % 2 === 0;
    const pivot = new THREE.Group();
    pivot.rotation.z = angle;

    const geom = isCardinal
      ? new THREE.ConeGeometry(0.11, 0.27, 4)
      : new THREE.ConeGeometry(0.085, 0.21, 4);
    const petal = new THREE.Mesh(geom, shellMat);
    petal.scale.set(1.0, 1.0, 0.55);
    petal.position.y = isCardinal ? 0.27 : 0.23;
    petal.userData.isGhostHit = true;
    pivot.add(petal);

    // Subtle glowing ember trim line along inner ridge
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.022, isCardinal ? 0.14 : 0.10, 0.065), trimMat);
    trim.position.y = isCardinal ? 0.20 : 0.18;
    pivot.add(trim);

    shellGroup.add(pivot);
    petals.push({ pivot, baseY: isCardinal ? 0.27 : 0.23, isCardinal, petal, trim });
  }

  // Orbiting telemetry ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x6ef2ff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const orbitRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.355, 32), ringMat);
  orbitRing.rotation.x = Math.PI * 0.42;
  body.add(orbitRing);

  // Holographic scan ring projected beneath Ghost when summoned/scanning
  const scanMat = new THREE.MeshBasicMaterial({
    color: 0x6ef2ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const scanRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.46, 24), scanMat);
  scanRing.rotation.x = -Math.PI / 2;
  scanRing.position.y = -0.38;
  root.add(scanRing);

  // Invisible generous hit sphere for easy clicking/tapping in 3D
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 10, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData.isGhostHit = true;
  body.add(hitMesh);

  root.visible = false;
  scene.add(root);

  const cIdle = new THREE.Color(0xffa84c);
  const cScan = new THREE.Color(0x62f4ff);
  const cGuide = new THREE.Color(0xffd466);
  const curColor = new THREE.Color(0xffa84c);

  return {
    root,
    body,
    hitMesh,
    setVisual(t, flare, stateName) {
      const targetCol = stateName === 'portal' || stateName === 'scan'
        ? cScan
        : stateName === 'guide'
          ? cGuide
          : cIdle;
      curColor.lerp(targetCol, 0.12);
      coreMat.color.copy(curColor);
      auraMat.color.copy(curColor);
      haloMat.color.copy(curColor);
      trimMat.color.copy(curColor);
      ringMat.color.copy(stateName === 'portal' ? cScan : curColor);

      const spinSpeed = stateName === 'portal' ? 3.8 : stateName === 'scan' ? 1.4 : 0.45;
      shellGroup.rotation.z = Math.sin(t * spinSpeed) * 0.25 + (stateName === 'portal' ? t * 2.8 : 0);
      orbitRing.rotation.z = t * (stateName === 'portal' ? 4.2 : 1.1);
      orbitRing.rotation.y = Math.sin(t * 1.4) * 0.45;

      const f = Math.max(0, Math.min(1, flare));
      for (const p of petals) {
        const extra = f * (p.isCardinal ? 0.16 : 0.12);
        p.petal.position.y = p.baseY + extra;
        p.petal.rotation.x = f * 0.36;
        p.trim.position.y = (p.isCardinal ? 0.20 : 0.18) + extra * 0.85;
      }

      const pulse = 1 + Math.sin(t * (stateName === 'portal' ? 12 : 4.2)) * 0.08 + f * 0.18;
      halo.scale.set(1.1 * pulse, 1.1 * pulse, 1);

      const wantScan = stateName === 'scan' || stateName === 'portal';
      scanMat.opacity += ((wantScan ? 0.48 : 0) - scanMat.opacity) * 0.16;
      scanRing.rotation.z = -t * 1.8;
      const sc = 0.85 + Math.sin(t * 3.5) * 0.12 + f * 0.35;
      scanRing.scale.set(sc, sc, 1);
    },
  };
}

// ---------- 3D Glowing Waypoint Beacon ----------
function buildWaypointBeacon(scene, beamTex) {
  const grp = new THREE.Group();
  grp.name = 'emberGhostWaypoint';
  grp.visible = false;

  const pillarMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: 0xffc857,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.45, 155, 20, 1, true), pillarMat);
  pillar.position.y = 77.5;
  grp.add(pillar);

  const groundRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(new THREE.RingGeometry(2.5, 3.3, 36), groundRingMat);
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.18;
  grp.add(groundRing);

  const pulseRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe49a,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.2, 28), pulseRingMat);
  pulseRing.rotation.x = -Math.PI / 2;
  grp.add(pulseRing);

  const diamondMat = new THREE.MeshBasicMaterial({ color: 0xffe082 });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 0), diamondMat);
  diamond.position.y = 64;
  grp.add(diamond);

  scene.add(grp);

  return {
    grp,
    setPosition(x, y, z) {
      grp.position.set(x, y, z);
      grp.visible = true;
    },
    hide() { grp.visible = false; },
    update(t) {
      if (!grp.visible) return;
      groundRing.rotation.z = t * 0.9;
      const u = (t * 0.65) % 1;
      pulseRing.position.y = 0.3 + u * 26;
      const ps = 1 + u * 0.65;
      pulseRing.scale.set(ps, ps, 1);
      pulseRingMat.opacity = (1 - u) * 0.65;
      diamond.rotation.y = t * 1.6;
      diamond.position.y = 64 + Math.sin(t * 2.4) * 3.2;
      pillarMat.opacity = 0.58 + Math.sin(t * 3.2) * 0.12;
    },
  };
}

// ---------- 3D Destiny-Style Transmat Portal Rig (Pooled, Zero Leaks) ----------
function buildTransmatPortal(scene, glowTex, beamTex) {
  const grp = new THREE.Group();
  grp.name = 'emberTransmatPortal';
  grp.visible = false;

  const outerTex = makePortalRingTexture();
  const discTex = makePortalDiscTexture();

  const outerMat = new THREE.MeshBasicMaterial({
    map: outerTex,
    transparent: true,
    opacity: 0.65,
    color: 0xffa840,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), outerMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.16;
  grp.add(outerRing);

  const innerMat = new THREE.MeshBasicMaterial({
    map: discTex,
    transparent: true,
    opacity: 0.38,
    color: 0x45d8f0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerDisc = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), innerMat);
  innerDisc.rotation.x = -Math.PI / 2;
  innerDisc.position.y = 0.22;
  grp.add(innerDisc);

  // Elevated shockwave ring that sweeps up/down the beam
  const waveMat = new THREE.MeshBasicMaterial({
    color: 0x7df4ff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const waveRing = new THREE.Mesh(new THREE.RingGeometry(1.65, 2.35, 36), waveMat);
  waveRing.rotation.x = -Math.PI / 2;
  grp.add(waveRing);

  // Vertical translucent light-pillar beam
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: 0xe68422,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.25, 42, 24, 1, true), beamMat);
  beam.position.y = 21;
  grp.add(beam);

  // Inner bright core beam
  const coreBeamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: 0x35d0e8,
    transparent: true,
    opacity: 0.20,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 38, 16, 1, true), coreBeamMat);
  coreBeam.position.y = 19;
  grp.add(coreBeam);

  // 72 pooled golden-amber & cyan transmat motes
  const MOTE_N = 72;
  const motePos = new Float32Array(MOTE_N * 3);
  const moteCol = new Float32Array(MOTE_N * 3);
  const moteSeed = new Float32Array(MOTE_N * 3);
  for (let i = 0; i < MOTE_N; i++) {
    moteSeed[i * 3] = Math.random() * Math.PI * 2;        // angle
    moteSeed[i * 3 + 1] = 0.35 + Math.random() * 2.15;    // radius
    moteSeed[i * 3 + 2] = Math.random();                  // phase
    const isCyan = i % 3 === 0;
    moteCol[i * 3] = isCyan ? 0.45 : 1.0;
    moteCol[i * 3 + 1] = isCyan ? 0.96 : 0.76;
    moteCol[i * 3 + 2] = isCyan ? 1.0 : 0.32;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteCol, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.85,
    map: glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  grp.add(motes);

  // Ghost projection cone from Ghost down to portal center
  const projMat = new THREE.MeshBasicMaterial({
    color: 0x72f3ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const projCone = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.0, 16, 1, true), projMat);
  projCone.position.y = 1.65;
  grp.add(projCone);

  scene.add(grp);

  return {
    grp,
    showAt(x, y, z) {
      grp.position.set(x, y, z);
      grp.visible = true;
    },
    hide() {
      grp.visible = false;
    },
    update(t, progress, direction, portalScale, beamIntensity) {
      if (!grp.visible) return;
      const sc = Math.max(0.01, portalScale);
      outerRing.scale.set(sc, sc, 1);
      innerDisc.scale.set(sc, sc, 1);
      outerRing.rotation.z = t * 2.2 * (direction === 'ascend' ? 1 : -1);
      innerDisc.rotation.z = -t * 3.4 * (direction === 'ascend' ? 1 : -1);

      const bi = Math.max(0, beamIntensity);
      beam.scale.set(0.65 + sc * 0.45, 0.4 + bi * 0.8, 0.65 + sc * 0.45);
      beamMat.opacity = bi * 0.26;
      coreBeam.scale.set(0.5 + sc * 0.5, 0.5 + bi * 0.75, 0.5 + sc * 0.5);
      coreBeamMat.opacity = bi * 0.20;
      projMat.opacity = bi * 0.16;

      const waveY = direction === 'ascend' ? progress * 24 : (1 - progress) * 24;
      waveRing.position.y = 0.25 + waveY;
      const wsc = 0.8 + Math.sin(progress * Math.PI) * 0.75;
      waveRing.scale.set(wsc, wsc, 1);
      waveMat.opacity = bi * 0.48;

      const pa = moteGeo.attributes.position;
      for (let i = 0; i < MOTE_N; i++) {
        const a0 = moteSeed[i * 3];
        const r0 = moteSeed[i * 3 + 1];
        const ph = moteSeed[i * 3 + 2];
        const u = (ph + progress * 1.65) % 1;
        const h = direction === 'ascend' ? u * 26 : (1 - u) * 26;
        const swirl = a0 + (direction === 'ascend' ? u * 5.2 : -u * 5.2);
        const rad = r0 * (1 - u * 0.35) * sc;
        pa.setXYZ(i, Math.cos(swirl) * rad, h + 0.2, Math.sin(swirl) * rad);
      }
      pa.needsUpdate = true;
      moteMat.opacity = Math.min(0.85, bi * 0.9);
    },
  };
}

// ---------- Safe Drop Spot Resolver (matches app.js Explore drop-in safety) ----------
function computeDropSpot(city, camPos) {
  const es = window.__estate;
  let x = camPos.x, z = camPos.z;
  if (es && es.inCityIsland?.(x, z)) {
    x = es.islandEntrance.x;
    z = es.islandEntrance.z;
  } else if (es && es.inLake?.(x, z)) {
    let dx = x - es.lakeC.x, dz = z - es.lakeC.z;
    if (Math.hypot(dx, dz) < 1) { dx = -es.dir.x; dz = -es.dir.z; }
    const dl = Math.hypot(dx, dz) || 1;
    for (let k = 0; k < 400 && (es.inLake(x, z) || es.inCityIsland?.(x, z)); k++) {
      x += dx / dl; z += dz / dl;
    }
    x += (dx / dl) * 2; z += (dz / dl) * 2;
  }
  x = Math.max(-900, Math.min(900, x));
  z = Math.max(-900, Math.min(900, z));
  const ground = city.groundAt ? city.groundAt(x,z,camPos.y) : 0;
  return new THREE.Vector3(x,Math.max(ground,Math.min(camPos.y-2.5,ground+30)),z);
}

// ---------- Diegetic HUD UI ----------
function mountGhostUI({ onToggle, onTransmat, onPickWaypoint, onClearWaypoint, onAsk, onConfirm, onWarp }) {
  const css = document.createElement('style');
  css.id = 'bcGhostStyle';
  css.textContent = `
    #ghostBtn{
      position:fixed;left:50%;transform:translateX(-50%);
      bottom:calc(env(safe-area-inset-bottom,0px) + 34px);
      z-index:46;display:inline-flex;align-items:center;gap:8px;
      min-height:44px;min-width:44px;padding:0 14px;
      border-radius:999px;border:1px solid rgba(255,176,84,.48);
      background:linear-gradient(180deg,rgba(16,20,31,.92),rgba(9,12,19,.94));
      color:#fff4e2;font:700 13px/1 var(--bc-font-ui,system-ui,sans-serif);
      letter-spacing:.04em;cursor:pointer;
      box-shadow:0 6px 24px rgba(0,0,0,.55),0 0 18px rgba(255,148,54,.18);
      backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
      transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease,bottom .2s ease;
    }
    #ghostBtn:hover{border-color:rgba(110,242,255,.75);box-shadow:0 8px 28px rgba(0,0,0,.62),0 0 22px rgba(110,242,255,.28)}
    #ghostBtn.on{border-color:rgba(110,242,255,.88);background:linear-gradient(180deg,rgba(17,29,42,.95),rgba(9,15,24,.96));color:#d8fcff}
    #ghostBtn .gh-ico{width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
    #ghostBtn .gh-kbd{font:700 10px/1 var(--f-mono,monospace);padding:3px 5px;border-radius:5px;border:1px solid rgba(255,255,255,.22);color:rgba(255,232,198,.8);background:rgba(255,255,255,.06)}
    body.mFly #ghostBtn{bottom:calc(env(safe-area-inset-bottom,0px) + 74px)}
    body.uiHudOpen #ghostBtn,body.uiHudOpen #ghostComms{opacity:0;pointer-events:none}
    body:has(#bcSpaceHud.on) #ghostBtn,body:has(#bcSpaceHud.on) #ghostComms,body.wl-travel #ghostBtn,body.wl-travel #ghostComms{display:none!important}
    body:has(.bc-wanted-panel[data-active='true']) #ghostBtn,body:has(.bc-wanted-panel[data-active='true']) #ghostComms{display:none!important}

    #ghostComms{
      position:fixed;left:50%;transform:translateX(-50%) translateY(10px);
      bottom:calc(env(safe-area-inset-bottom,0px) + 86px);
      z-index:48;width:min(440px,calc(100vw - 24px));
      border-radius:16px;border:1px solid rgba(255,172,78,.42);
      background:linear-gradient(180deg,rgba(12,16,26,.94),rgba(7,10,17,.96));
      color:#f4efe8;font:500 13px/1.45 var(--bc-font-ui,system-ui,sans-serif);
      box-shadow:0 18px 48px rgba(0,0,0,.68),0 0 0 1px rgba(110,242,255,.12) inset;
      backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
      padding:12px 14px 13px;opacity:0;pointer-events:none;
      transition:opacity .2s ease,transform .22s cubic-bezier(.22,1,.36,1),bottom .2s ease;visibility:hidden;box-sizing:border-box;
    }
    body.mFly #ghostComms{bottom:calc(env(safe-area-inset-bottom,0px) + 126px)}
    #ghostComms.open{visibility:visible;opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0)}

    #ghostComms .gh-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
    #ghostComms .gh-id{display:flex;align-items:center;gap:8px;min-width:0}
    #ghostComms .gh-dot{width:9px;height:9px;border-radius:50%;background:#6ef2ff;box-shadow:0 0 10px #6ef2ff;flex:0 0 auto}
    #ghostComms .gh-title{font:800 11px/1 var(--f-mono,monospace);letter-spacing:.14em;text-transform:uppercase;color:#ffb866}
    #ghostComms .gh-zone{font:600 11.5px/1 var(--bc-font-ui,system-ui,sans-serif);color:#9cc9dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #ghostComms .gh-close{min-width:34px;min-height:34px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#cbd5e1;font:700 14px/1 system-ui;cursor:pointer}
    #ghostComms .gh-close:hover{color:#fff;border-color:rgba(255,176,84,.5)}

    #ghostComms .gh-line{margin:0 0 10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.045);border-left:2px solid #ff9e3d;color:#f8f3eb;font-size:13px;line-height:1.42}
    #ghostComms .gh-wp{display:none;align-items:center;justify-content:space-between;gap:8px;margin:0 0 9px;padding:6px 10px;border-radius:9px;background:rgba(255,196,72,.12);border:1px solid rgba(255,196,72,.38);color:#ffe4a0;font:600 12px/1.2 var(--f-mono,monospace)}
    #ghostComms .gh-wp.on{display:flex}
    #ghostComms .gh-wp button{border:none;background:rgba(255,255,255,.12);color:#fff;border-radius:6px;padding:4px 8px;font:700 11px/1 system-ui;cursor:pointer}

    #ghostComms .gh-confirm{width:100%;min-height:44px;margin:0 0 9px;white-space:normal;line-height:1.25}
    #ghostComms .gh-confirm[hidden]{display:none}
    #ghostComms .gh-acts{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px}
    #ghostComms .gh-act{
      flex:1 1 auto;min-height:40px;padding:0 12px;border-radius:10px;
      border:1px solid rgba(255,176,84,.42);background:rgba(255,148,54,.14);
      color:#ffebd2;font:700 12.5px/1 var(--bc-font-ui,system-ui,sans-serif);
      cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;
      transition:background .15s,border-color .15s;
    }
    #ghostComms .gh-act:hover{background:rgba(255,148,54,.24);border-color:rgba(255,196,112,.75)}
    #ghostComms .gh-act.pri{background:linear-gradient(90deg,rgba(255,132,36,.32),rgba(98,244,255,.22));border-color:rgba(110,242,255,.55);color:#fff}
    #ghostComms .gh-act.pri:hover{border-color:#8cf7ff}

    #ghostComms .gh-dests{display:none;flex-wrap:wrap;gap:6px;margin-bottom:9px}
    #ghostComms .gh-dests.open{display:flex}
    #ghostComms .gh-dest{
      min-height:36px;padding:0 10px;border-radius:999px;
      border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);
      color:#e7eff8;font:600 11.5px/1 var(--bc-font-ui,system-ui,sans-serif);cursor:pointer;
    }
    #ghostComms .gh-dest:hover,#ghostComms .gh-dest.on{border-color:#ffd166;background:rgba(255,209,102,.18);color:#fff5d6}

    #ghostComms .gh-ask{display:flex;gap:6px}
    #ghostComms .gh-ask input{
      flex:1 1 auto;min-width:0;min-height:38px;padding:0 11px;border-radius:9px;
      border:1px solid rgba(255,255,255,.16);background:rgba(5,8,14,.75);color:#fff;
      font:500 12.5px/1 var(--bc-font-ui,system-ui,sans-serif);outline:none;
    }
    #ghostComms .gh-ask input:focus{border-color:rgba(110,242,255,.7)}
    #ghostComms .gh-ask button{
      min-height:38px;padding:0 12px;border-radius:9px;border:1px solid rgba(110,242,255,.45);
      background:rgba(98,244,255,.16);color:#dcfbff;font:700 12px/1 var(--bc-font-ui,system-ui,sans-serif);cursor:pointer;
    }

    @media (max-width:700px){
      #ghostBtn .gh-kbd{display:none}
      #ghostBtn{padding:0 12px;font-size:12.5px}
      #ghostBtn,body.mFly #ghostBtn,body.touch.mExplore #ghostBtn,body.touch.mFly #ghostBtn{
        left:calc(env(safe-area-inset-left,0px) + 10px);right:auto;transform:none;
        top:calc(env(safe-area-inset-top,0px) + 168px);bottom:auto;
      }
      #ghostComms,body.mFly #ghostComms,body.touch.mExplore #ghostComms{
        box-sizing:border-box;width:calc(100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));
        bottom:calc(env(safe-area-inset-bottom,0px) + 184px);
        max-height:max(140px,calc(100dvh - 408px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)));
        overflow-y:auto;overscroll-behavior:contain;
      }
      body.touch.mFly #ghostComms,body.mFly.mFly #ghostComms{
        bottom:calc(env(safe-area-inset-bottom,0px) + 230px);
        max-height:max(140px,calc(100dvh - 454px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)));
      }
      #ghostComms .gh-act{min-height:44px}
      #ghostComms .gh-dest,#ghostComms .gh-ask input,#ghostComms .gh-ask button,#ghostComms .gh-wp button{min-height:44px}
      #ghostComms .gh-close{min-width:44px;min-height:44px}
    }
    @media (max-height:600px) and (pointer:coarse){
      /* The close button lives in the compact panel; do not leave the opener under it. */
      #ghostBtn.on{display:none}
      #ghostComms,body.mFly #ghostComms,body.touch.mExplore #ghostComms,body.touch.mFly #ghostComms,body.mFly.mFly #ghostComms{
        top:calc(env(safe-area-inset-top,0px) + 8px);bottom:auto;
        width:min(360px,calc(100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)));
        max-height:calc(100dvh - 16px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));
        overflow-y:auto;overscroll-behavior:contain;
      }
      #ghostComms .gh-hdr{position:sticky;top:0;background:#0e1421;z-index:1;padding-bottom:4px}
      #ghostComms .gh-act,#ghostComms .gh-dest,#ghostComms .gh-ask input,#ghostComms .gh-ask button,#ghostComms .gh-wp button{min-height:44px}
      #ghostComms .gh-close{min-width:44px;min-height:44px}
    }
    @media (prefers-reduced-motion:reduce){#ghostBtn,#ghostComms,#ghostComms *{transition:none!important}}
  `;
  document.head.appendChild(css);

  const btn = document.createElement('button');
  btn.id = 'ghostBtn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Summon Ember Ghost companion');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls','ghostComms');
  btn.innerHTML = `
    <span class="gh-ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
        <polygon points="12,1.5 16.5,7.5 22.5,12 16.5,16.5 12,22.5 7.5,16.5 1.5,12 7.5,7.5" stroke="#ffb354" stroke-width="1.6" fill="rgba(255,158,61,0.16)"/>
        <polygon points="12,6.5 15.8,12 12,17.5 8.2,12" fill="#6ef2ff"/>
        <circle cx="12" cy="12" r="2.1" fill="#fff8e8"/>
      </svg>
    </span>
    <span class="gh-lbl">Ghost</span>
    <span class="gh-kbd">G</span>
  `;

  const panel = document.createElement('section');
  panel.id = 'ghostComms';
  panel.setAttribute('data-gm-avoid','');
  btn.setAttribute('data-gm-avoid','');
  panel.setAttribute('aria-label', 'Ember Ghost Comms');
  panel.setAttribute('aria-hidden','true');
  panel.inert=true;
  panel.innerHTML = `
    <div class="gh-hdr">
      <div class="gh-id">
        <span class="gh-dot" aria-hidden="true"></span>
        <span class="gh-title">Ember Ghost</span>
        <span class="gh-zone" id="ghZone">Burn City</span>
      </div>
      <button type="button" class="gh-close" id="ghClose" aria-label="Dismiss Ghost">✕</button>
    </div>
    <p class="gh-line" id="ghLine" role="status" aria-live="polite">Eyes up, Firekeeper. Ember Ghost online.</p>
    <div class="gh-wp" id="ghWp">
      <span id="ghWpText">Beacon: —</span>
      <button type="button" id="ghWpWarp" class="gh-warp" hidden aria-label="Warp to this beacon">⟡ Warp</button>
      <button type="button" id="ghWpClear">Clear</button>
    </div>
    <button type="button" class="gh-act pri gh-confirm" id="ghConfirm" hidden></button>
    <div class="gh-acts">
      <button type="button" class="gh-act pri" id="ghTransmat">✦ Launch Drone</button>
      <button type="button" class="gh-act" id="ghGuideToggle">◎ Guide Me</button>
    </div>
    <div class="gh-dests" id="ghDests"></div>
    <form class="gh-ask" id="ghAskForm">
      <input type="text" id="ghAskInput" aria-label="Ask Ember Ghost" maxlength="160" placeholder="Ask Ghost about Burn City…" autocomplete="off" />
      <button type="submit">Ask</button>
    </form>
  `;

  document.body.append(btn, panel);

  const elZone = panel.querySelector('#ghZone');
  const elLine = panel.querySelector('#ghLine');
  const elWp = panel.querySelector('#ghWp');
  const elWpText = panel.querySelector('#ghWpText');
  const elWpClear = panel.querySelector('#ghWpClear');
  const elTransmat = panel.querySelector('#ghTransmat');
  const elGuideToggle = panel.querySelector('#ghGuideToggle');
  const elDests = panel.querySelector('#ghDests');
  const elConfirm = panel.querySelector('#ghConfirm');
  elConfirm.addEventListener('click',e=>{e.stopPropagation();if(e.isTrusted)onConfirm();});
  const elAskForm = panel.querySelector('#ghAskForm');
  const elAskInput = panel.querySelector('#ghAskInput');
  const elClose = panel.querySelector('#ghClose');

  btn.addEventListener('click', (e) => { e.stopPropagation(); onToggle(); });
  elClose.addEventListener('click', (e) => { e.stopPropagation(); onToggle(false); });
  elTransmat.addEventListener('click', (e) => { e.stopPropagation(); onTransmat(); });
  elGuideToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    elDests.classList.toggle('open');
  });
  elWpClear.addEventListener('click', (e) => { e.stopPropagation(); onClearWaypoint(); });
  const elWpWarp = panel.querySelector('#ghWpWarp');
  elWpWarp.addEventListener('click', (e) => { e.stopPropagation(); onWarp?.(); });
  elAskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = elAskInput.value.trim();
    if (!text) return;
    elAskInput.value = '';
    onAsk(text);
  });
  // Stop keydowns inside input from triggering movement
  elAskInput.addEventListener('keydown', (e) => e.stopPropagation());

  return {
    btn,
    panel,
    setOpen(open) {
      btn.classList.toggle('on', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if(!open&&panel.contains(document.activeElement))btn.focus({preventScroll:true});
      panel.inert=!open;panel.setAttribute('aria-hidden',String(!open));
      panel.classList.toggle('open', open);
    },
    setAvailable(available){if(btn.hidden===!available)return;btn.hidden=!available;btn.style.display=available?'':'none';if(!available){panel.inert=true;panel.setAttribute('aria-hidden','true');panel.classList.remove('open');}},
    setLine(text) { if(elLine.textContent!==text)elLine.textContent = text; },
    setConfirm(action){elConfirm.hidden=!action;elConfirm.textContent=action?.label||'';},
    setWarpable(on){if(elWpWarp.hidden===!on)return;elWpWarp.hidden=!on;},
    setZone(text) { elZone.textContent = text; },
    setMode(mode) {
      elTransmat.textContent = mode === 'fly' ? '✦ Return to Ground' : '✦ Launch Drone';
    },
    setWaypoint(wp, dist) {
      if (!wp) {
        elWp.classList.remove('on');
        elDests.querySelectorAll('.gh-dest').forEach((b) => b.classList.remove('on'));
        return;
      }
      elWp.classList.add('on');
      elWpText.textContent = `◎ ${wp.name} · ${formatDistance(dist)}`;
      elDests.querySelectorAll('.gh-dest').forEach((b) => b.classList.toggle('on', b.dataset.id === wp.id));
    },
    renderDestinations(landmarks) {
      elDests.innerHTML = '';
      for (const lm of landmarks) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gh-dest';
        b.dataset.id = lm.id;
        b.textContent = lm.short+(lm.navigable===false?' · Info':'');
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          onPickWaypoint(lm.id);
        });
        elDests.appendChild(b);
      }
    },
    openDestinations() { elDests.classList.add('open'); },
  };
}

// ---------- Main Controller ----------
function initCityGhost(city) {
  if (window.__cityGhost) return;

  const glowTex = makeRadialGlowTexture();
  const beamTex = makeBeamTexture();
  const ghostRig = buildGhostRig(city.S, glowTex);
  const beacon = buildWaypointBeacon(city.S, beamTex);
  const portal = buildTransmatPortal(city.S, glowTex, beamTex);

  const ghostMemory = createGhostMemory({ storage: guardStorage(window.localStorage) });
  let warp = null; // ghost-warp.mjs runtime (null with ?ghostwarp=0)
  let lastVisitSync = 0;
  const state = {
    open: false,
    waypoint: null,
    pendingAction:null,
    speakingUntil: 0,
    lastZone: '',
    landmarks: resolveGhostLandmarks({ nodes: city.N, estate: window.__estate, undercroft: window.__undercroft }),
    transmat: null, // { direction, startedAt, duration, startCam, endCam, startLook, endLook, portalPos, endYaw, endPitch, baseFov, onDone, targetMode }
    pausedProgress: null,
  };

  // Local companion visual position; movement never touches player state.
  const ghostPos = new THREE.Vector3(0, 3, 52);
  const follower=createGhostFollower();
  const lookTarget = new THREE.Vector3();
  const _fwd = new THREE.Vector3();


  const refreshLandmarks = () => {
    const gate=window.__homefrontDirectory?.available?city.pick.find(o=>o.userData?.kind==='experience'&&o.userData.experienceId==='zombies'&&o.userData.returnTo==='airport')?.userData:null;
    state.landmarks = resolveGhostLandmarks({
      nodes:city.N,estate:window.__estate,undercroft:window.__undercroft,fish:window.__fishWorld,airport:window.__airport,
      homefrontGate:gate?{x:gate.returnX,z:gate.returnZ}:null,
    });
    const sig=state.landmarks.map(l=>l.id+':'+l.navigable).join('|');
    if(state.destSig!==sig){state.destSig=sig;ui.renderDestinations(state.landmarks);}

  };

  const getPlayerPos = () => {
    const m = city.getMode?.() || 'orbit';
    if (m === 'fly') return city.C.position;
    if (m === 'explore') return city.P.pos;
    return city.orbit?.target || city.P.pos;
  };

  const say = (text, chirpKind = null) => {
    ui.setLine(text);
    state.speakingUntil = performance.now() + 2600;
    if (chirpKind) playGhostChirp(city, chirpKind);
  };

  const setWaypoint = (id,silent=false) => {
    if(controlsBlocked())return false;
    if(!silent){state.pendingAction=null;ui.setConfirm(null);}
    refreshLandmarks();
    const lm = state.landmarks.find((l) => l.id === id);
    if(!lm)return false;
    if(lm.navigable===false){if(!silent)say(`${lm.name}: ${lm.tip} No verified city beacon is available yet.`);return false;}
    const player=getPlayerPos();
    if(silent&&Math.hypot(player.x-lm.x,player.z-lm.z)<=WAYPOINT_ARRIVAL_RADIUS){clearWaypoint(true);return true;}
    state.waypoint = lm;
    const gy = city.groundAt ? city.groundAt(lm.x, lm.z, 80) : 0;
    beacon.setPosition(lm.x, gy, lm.z);
    const d = Math.hypot((getPlayerPos().x || 0) - lm.x, (getPlayerPos().z || 0) - lm.z);
    ui.setWaypoint(lm, d);
    if(!silent)say(`Beacon locked on ${lm.name} (${formatDistance(d)}). Follow the golden light pillar.`, 'waypoint');
    return true;
  };

  const clearWaypoint = (silent = false) => {
    state.waypoint = null;
    beacon.hide();
    ui.setWaypoint(null, 0);
    if (!silent) say('Waypoint cleared. Standing by for your next coordinates.');
  };

  const sceneTakeover=()=>!!(city.isTour?.()||(window.__cityScene&&window.__cityScene!=='xrpl')||window.__cityWanted?.active||window.__estatesIslandLive?.active||window.__estateInteriorId||window.__burnTowerOpen||window.__undercroft?.active||city.privateLayer?.active||window.__wildsTravelLocked?.()||window.__boat?.active||window.__skate?.active||window.__traffic?.loaners?.active||window.__fleetShip?.()||window.__jet?.on||window.__jet?.fly||window.__web?.WEB?.a||window.__web?.WEB?.mom?.lengthSq?.()>.01||document.querySelector('#bcSpaceHud.on')||document.body.classList.contains('wl-travel'));
  const controlsBlocked=()=>!!(sceneTakeover()||window.__exploreLock?.()||window.__npcChatOpen||document.querySelector('dialog[open]')||document.body.classList.contains('uiHudOpen'));
  const askGhost = (question) => {
    if(controlsBlocked())return;
    state.pendingAction=null;ui.setConfirm(null);
    refreshLandmarks();
    const action=ghostConciergeIntent(question);
    if(action){clearWaypoint(true);state.pendingAction=action.id;ui.setConfirm(warp&&isWarpTravelAction(action.id)?{...action,label:warpLabel(action.label)}:action);say(action.text,'summon');return;}
    const warpId=warp&&ghostWarpIntent(question,state.landmarks);
    if(warpId&&setWaypoint(warpId,true)&&state.waypoint){say(`Beacon locked on ${state.waypoint.name}. Tap ⟡ Warp and I'll open a portal.`,'waypoint');return;}
    const nearest = findNearestLandmark(getPlayerPos(), state.landmarks);
    const ans = ghostOfflineReply(question, {mode:city.getMode?.()||'orbit',nearest,waypoint:state.waypoint,landmarks:state.landmarks,memory:ghostMemory,now:Date.now()});
    if(typeof ans==='string')say(ans,'summon');
    else{if(ans.suggestWaypoint)setWaypoint(ans.suggestWaypoint,true);say(ans.text,'summon');}
  };

  const confirmConcierge=async()=>{
    if(!state.open||controlsBlocked()||state.transmat)return;
    const action=ghostConciergeAction(state.pendingAction);
    state.pendingAction=null;ui.setConfirm(null);
    if(!action)return;
    clearWaypoint(true);setOpen(false);
    if(warp&&isWarpTravelAction(action.id)&&warp.travel(action.id,action.label).ok)return;
    try{const ok=await window.__ghostCityConcierge?.open(action.id,()=>!controlsBlocked()&&!state.transmat);
      if(!ok&&!controlsBlocked()){setOpen(true);say('That destination is unavailable right now. Try again when the city is ready.');}
    }catch{if(!controlsBlocked()){setOpen(true);say('I could not open that destination. Nothing was purchased.');}}
  };

  const cancelTransmat = () => {
    if (!state.transmat) return;
    const tm = state.transmat;
    state.transmat = null;
    state.pausedProgress = null;
    window.__ghostTransmatActive = false;
    portal.hide();
    const sameOwner=city.getMode?.()===tm.fromMode&&!sceneTakeover();
    if(sameOwner){
      city.avatar.position.copy(tm.originalAvatar.position);city.avatar.quaternion.copy(tm.originalAvatar.quaternion);city.avatar.scale.copy(tm.originalAvatar.scale);city.avatar.visible=tm.originalAvatar.visible;
      city.C.position.copy(tm.originalCam.position);city.C.quaternion.copy(tm.originalCam.quaternion);
    }else if(tm.writtenScale&&city.avatar.scale.equals(tm.writtenScale))city.avatar.scale.copy(tm.originalAvatar.scale);
    if(Number.isFinite(tm.baseFov)&&city.C.fov!==tm.baseFov&&(sameOwner||city.C.fov===tm.writtenFov)){
      city.C.fov=tm.baseFov;city.C.updateProjectionMatrix();
    }
  };

  const startTransmat = (fromMode, toMode, applyRealSetMode) => {
    // Cancel any in-flight transition cleanly so rapid toggles never strand camera/controls
    if (state.transmat) cancelTransmat();

    if(controlsBlocked())return false;
    if(prefersReducedMotion()){ghostMemory.recordTransmat(toMode === 'fly' ? 'ascend' : 'descend', Date.now());applyRealSetMode(toMode);return true;}
    const originalCam={position:city.C.position.clone(),quaternion:city.C.quaternion.clone()};
    const originalAvatar={position:city.avatar.position.clone(),quaternion:city.avatar.quaternion.clone(),scale:city.avatar.scale.clone(),visible:city.avatar.visible};
    const direction = toMode === 'fly' ? 'ascend' : 'descend';
    ghostMemory.recordTransmat(direction, Date.now());
    const baseFov = city.C.fov;

    if (direction === 'ascend') {
      const px = city.P.pos.x, pz = city.P.pos.z;
      const py = city.groundAt ? city.groundAt(px, pz, city.P.pos.y + 4) : city.P.pos.y;
      const portalPos = new THREE.Vector3(px, py, pz);
      const yaw = city.input?.yp?.yaw ?? city.avatar.rotation.y ?? 0;
      const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);

      const startCam = city.C.position.clone();
      const startLook = new THREE.Vector3(px + fwdX * 4, py + 1.8, pz + fwdZ * 4);
      const endCam = new THREE.Vector3(px - fwdX * 22, py + 32, pz - fwdZ * 22);
      const endLook = new THREE.Vector3(px + fwdX * 42, py + 16, pz + fwdZ * 42);

      portal.showAt(portalPos.x, portalPos.y, portalPos.z);
      playTransmatSwell(city, 'ascend');
      if (state.open) say('Opening transmat portal — ascending to aerial drone.', 'summon');

      window.__ghostTransmatActive = true;
      state.transmat = {
        direction: 'ascend',fromMode,originalCam,originalAvatar,
        targetMode: 'fly',
        startedAt: performance.now(),
        duration: TRANSMAT_DURATION_MS,
        startCam,
        endCam,
        startLook,
        endLook,
        portalPos,
        baseFov,
        applyRealSetMode,
      };
      return true;
    }

    // direction === 'descend' (fly -> explore)
    const dropPos = computeDropSpot(city, city.C.position);
    const camDir = city.C.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(-camDir.x, -camDir.z);
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);

    const startCam = city.C.position.clone();
    const startLook = dropPos.clone().add(new THREE.Vector3(0, 1.5, 0));
    const endCam = new THREE.Vector3(dropPos.x - fwdX * 6.5, dropPos.y + 2.4, dropPos.z - fwdZ * 6.5);
    const endLook = new THREE.Vector3(dropPos.x + fwdX * 4, dropPos.y + 1.6, dropPos.z + fwdZ * 4);

    portal.showAt(dropPos.x, dropPos.y, dropPos.z);
    playTransmatSwell(city, 'descend');
    if (state.open) say('Landing ring locked — transmatting back to street level.', 'summon');

    window.__ghostTransmatActive = true;
    state.transmat = {
      direction: 'descend',fromMode,originalCam,originalAvatar,
      targetMode: 'explore',
      startedAt: performance.now(),
      duration: TRANSMAT_DROP_DURATION_MS,
      startCam,
      endCam,
      startLook,
      endLook,
      portalPos: dropPos,
      dropPos,
      dropYaw: yaw,
      baseFov,
      applyRealSetMode,
    };
    return true;
  };

  const syncYawPitchFromCamera = (c) => {
    if (!c.input?.yp) return;
    const d = c.C.getWorldDirection(new THREE.Vector3());
    c.input.yp.yaw = Math.atan2(-d.x, -d.z);
    c.input.yp.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
  };

  const triggerTransmatAction = () => {
    if(controlsBlocked())return;
    state.pendingAction=null;ui.setConfirm(null);
    if(state.transmat){cancelTransmat();say('Transmat canceled. Standing by.');return;}
    const mode = city.getMode?.() || 'orbit';
    const next = mode === 'fly' ? 'explore' : 'fly';
    if (mode === 'orbit' && next === 'fly') {
      // From Orbit, enter Explore briefly or jump cleanly to Fly
      window.__setBurnModeCinematic?.('fly');
      ui.setMode('fly');
      return;
    }
    window.__setBurnModeCinematic?.(next);
  };

  const setOpen = (want) => {
    const next = typeof want === 'boolean' ? want : !state.open;
    if(next&&controlsBlocked())return;
    if (next === state.open) return;
    state.open = next;
    if(!next){state.pendingAction=null;ui.setConfirm(null);}
    ui.setOpen(next);
    if (next) {
      refreshLandmarks();
      const mode = city.getMode?.() || 'orbit';
      const nearest = findNearestLandmark(getPlayerPos(), state.landmarks);
      const wpDist = state.waypoint
        ? Math.hypot((getPlayerPos().x || 0) - state.waypoint.x, (getPlayerPos().z || 0) - state.waypoint.z)
        : Infinity;
      ui.setMode(mode);
      ui.setZone(city.P?.district ? `${city.P.district} District` : nearest.zoneName);
      if (state.waypoint) ui.setWaypoint(state.waypoint, wpDist);
      say(ghostContextLine({ mode, nearest, waypoint: state.waypoint, waypointDist: wpDist, district: city.P?.district || '', memory: ghostMemory, now: Date.now() }), 'summon');
    } else {
      playGhostChirp(city, 'dismiss');
    }
  };

  const ui = mountGhostUI({
    onToggle: (v) => setOpen(v),
    onTransmat: () => triggerTransmatAction(),
    onPickWaypoint: (id) => setWaypoint(id),
    onClearWaypoint: () => clearWaypoint(false),
    onAsk: (text) => askGhost(text),
    onConfirm:confirmConcierge,
    onWarp:()=>{
      if(!warp||!state.waypoint)return;
      const r=warp.toLandmark(state.waypoint);
      if(!r.ok)say(r.reason==='near'?`You're already at ${state.waypoint.name}.`:r.reason==='landing'?`No safe landing near ${state.waypoint.name} right now. Follow the beacon instead.`:'I can only warp you on foot in the city, outside vehicles and fights.');
    },
  });
  refreshLandmarks();

  // [G] keyboard shortcut (avoids conflict with skate.js and city-gear-wheel.mjs wanted mode)
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyG' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
    if (window.__skate?.active || window.__cityWanted?.active || window.__npcChatOpen || document.querySelector('#bcSpaceHud.on') || document.body.classList.contains('wl-travel')) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    setOpen();
  });

  // 3D click/tap on the Ghost mesh in canvas
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  (window.__tapHooks||=[]).push(e=>{
    if(controlsBlocked()||state.transmat||!ghostRig.root.visible||city.getMode?.()!=='explore')return false;
    const rect=city.R.domElement.getBoundingClientRect();
    ndc.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    raycaster.setFromCamera(ndc,city.C);
    if(!raycaster.intersectObject(ghostRig.hitMesh,false).length)return false;
    setOpen();return true;
  });

  // Per-frame update hooked cleanly into Burn City's __preRender loop
  let lastHudSync = 0;
  const tick = (dt, t) => {
    if(warp?.active()){ui.setAvailable(false);return;}   // ghost-warp.mjs owns the Ghost, camera and player during its cutscene
    const mode = city.getMode?.() || 'orbit';
    const now = performance.now();
    const motionTime=prefersReducedMotion()?0:t;

    const blocked=controlsBlocked();
    if(blocked&&state.open){state.open=false;state.pendingAction=null;ui.setConfirm(null);ui.setOpen(false);}
    if(blocked&&state.transmat)cancelTransmat();
    if(sceneTakeover()&&state.waypoint)clearWaypoint(true);
    ui.setAvailable(!blocked);
    // 1. Update active Transmat Portal cinematic
    if (state.transmat) {
      if(mode!==state.transmat.fromMode){cancelTransmat();return;}
      const tm = state.transmat;
      const rawProgress = state.pausedProgress != null
        ? state.pausedProgress
        : (now - tm.startedAt) / tm.duration;
      const progress = Math.max(0, Math.min(1, rawProgress));
      const pose = computeTransmatPose({
        direction: tm.direction,
        progress,
        startCam: tm.startCam,
        endCam: tm.endCam,
        startLook: tm.startLook,
        endLook: tm.endLook,
      });

      city.C.position.set(pose.cam.x, pose.cam.y, pose.cam.z);
      city.C.lookAt(pose.look.x, pose.look.y, pose.look.z);
      const wantFov = tm.baseFov + pose.fovOffset;
      if (Math.abs(city.C.fov - wantFov) > 0.05) {
        city.C.fov = wantFov;
        city.C.updateProjectionMatrix();
      }

      tm.writtenFov=city.C.fov;
      // Avatar dissolve (ascend) or materialize (descend) inside the portal beam
      const d = pose.avatarDissolve;
      if (tm.direction === 'ascend') {
        const sXZ = Math.max(0.02, 1 - d * 0.92);
        const sY = 1 + d * 0.55;
        city.avatar.visible = d < 0.92 && !city.P.fp;
        city.avatar.scale.set(tm.originalAvatar.scale.x*sXZ,tm.originalAvatar.scale.y*sY,tm.originalAvatar.scale.z*sXZ);
        city.avatar.position.y = tm.portalPos.y + d * 3.8;
      } else {
        const mat = 1 - d; // 0 -> 1 materialization
        const sXZ = Math.max(0.04, mat);
        const sY = Math.max(0.08, mat);
        city.avatar.visible = mat > 0.04 && !city.P.fp;
        city.avatar.scale.set(tm.originalAvatar.scale.x*sXZ,tm.originalAvatar.scale.y*sY,tm.originalAvatar.scale.z*sXZ);
        city.avatar.position.set(tm.dropPos.x, tm.dropPos.y + (1 - mat) * 2.2, tm.dropPos.z);
      }

      tm.writtenScale=tm.writtenScale||new THREE.Vector3();tm.writtenScale.copy(city.avatar.scale);
      portal.update(t, progress, tm.direction, pose.portalScale, pose.beamIntensity);

      // Position Ghost hovering above & projecting into the portal
      follower.reset();ghostRig.root.visible = true;
      ghostPos.set(
        tm.portalPos.x + Math.cos(t * 2.2) * 1.15,
        tm.portalPos.y + 3.05 + Math.sin(t * 4.5) * 0.16,
        tm.portalPos.z + Math.sin(t * 2.2) * 1.15
      );
      ghostRig.root.position.copy(ghostPos);
      ghostRig.root.lookAt(tm.portalPos.x, tm.portalPos.y + 0.3, tm.portalPos.z);
      ghostRig.setVisual(t, 0.85, 'portal');

      if (progress >= 1 && state.pausedProgress == null) {
        const finished = tm;
        // Restore original mode-owned state first, then invoke the ordinary
        // guarded mode setter exactly once. Never overwrite a refused transition
        // or the canonical player drop/ground/velocity state.
        cancelTransmat();
        if(!controlsBlocked())finished.applyRealSetMode(finished.targetMode);
        if(city.getMode?.()===finished.targetMode){
          city.C.position.copy(finished.endCam);
          city.C.lookAt(finished.endLook);
          syncYawPitchFromCamera(city);
          playGhostChirp(city,finished.targetMode==='fly'?'waypoint':'arrive');
          ui.setMode(finished.targetMode);
        }
      }
      return;
    }

    // 2. Update 3D Ghost Companion follow physics
    const hide = shouldHideGhost({
      mode,
      isTour: !!city.isTour?.(),
      undercroftActive: !!window.__undercroft?.active,
      burnTowerOpen: !!window.__burnTowerOpen,
      estatesInterior: !!window.__estatesIslandLive?.interiorActive,
      estatesFlight: !!window.__estatesIslandLive?.flightActive,
      transmatActive: false,
    });
    const otherExperience = !!document.querySelector('#bcSpaceHud.on') || document.body.classList.contains('wl-travel');
    ghostRig.root.visible = !hide && !otherExperience && !blocked;
    if (otherExperience && state.open) { state.open = false; ui.setOpen(false); }

    if(hide||blocked||otherExperience)follower.reset();
    if (!hide&&!blocked&&!otherExperience) {
      const yaw = city.avatar.rotation.y || 0;
      const follow=follower.step({player:city.P.pos,yaw,dt,time:motionTime,open:state.open,reducedMotion:prefersReducedMotion()});
      if(!follow){ghostRig.root.visible=false;return;}
      ghostPos.set(follow.pos.x,follow.pos.y,follow.pos.z);
      _fwd.set(-Math.sin(follow.heading),0,-Math.cos(follow.heading));

      ghostRig.root.position.copy(ghostPos);

      // Look-at behavior: face camera when summoned, glance at active waypoint, or look ahead with player
      if (state.open) {
        lookTarget.copy(city.C.position);
      } else if (state.waypoint) {
        lookTarget.set(state.waypoint.x, ghostPos.y, state.waypoint.z);
      } else {
        lookTarget.copy(ghostPos).addScaledVector(_fwd, 6);
      }
      ghostRig.root.lookAt(lookTarget);

      const isSpeaking = now < state.speakingUntil;
      const ghostState = state.open ? 'scan' : state.waypoint ? 'guide' : 'idle';
      const flare = state.open ? (isSpeaking ? 0.52 : 0.34) : (isSpeaking ? 0.32 : 0.06);
      ghostRig.setVisual(motionTime, flare, ghostState);
    }

    // 3. Update Waypoint Beacon & distance telemetry
    if(!blocked)beacon.update(motionTime);
    if (!blocked&&now - lastHudSync > 240) {
      lastHudSync = now;
      ui.setMode(mode);
      ui.setWarpable(!!(warp&&state.waypoint&&warp.eligibility(state.waypoint).ok));
      if (state.waypoint) {
        const p = getPlayerPos();
        const dist = Math.hypot((p.x || 0) - state.waypoint.x, (p.z || 0) - state.waypoint.z);
        ui.setWaypoint(state.waypoint, dist);
        if (dist <= WAYPOINT_ARRIVAL_RADIUS) {
          const arrived = state.waypoint;
          ghostMemory.recordVisit(arrived.id, Date.now(), { force: true });
          clearWaypoint(true);
          say(`Arrived at ${arrived.name}. ${arrived.tip}`, 'arrive');
        }
      }
      if (now - lastVisitSync > 1500) {
        lastVisitSync = now;
        const nearNow = findNearestLandmark(getPlayerPos(), state.landmarks);
        if (nearNow?.inside && nearNow.landmark?.id) ghostMemory.recordVisit(nearNow.landmark.id, Date.now());
      }
      if (state.open) {
        const nearest = findNearestLandmark(getPlayerPos(), state.landmarks);
        ui.setZone(city.P?.district ? `${city.P.district} District` : nearest.zoneName);
      }
    }
  };

  // Keep the Ghost controls off contextual HUD controls (fishing, shops, drones, prompts).
  // The default CSS position wins whenever it is free.
  function placeGhostHud() {
    if (document.hidden || document.querySelector('#bcSpaceHud.on') || document.body.classList.contains('wl-travel')) return;
    const W = window.innerWidth, H = window.innerHeight;
    const obstacles = [];
    const selector = 'button,a[href],input,select,textarea,[role=button],[role=dialog],dialog[open],#joy,#minimap,#hud,#rChip,#btns,#fBar,#droneBar,#prompt,#help,#cityChat,#recap,#banner';
    for (const el of document.querySelectorAll(selector)) {
      if (el.id === 'bcMenuGear' || el.closest('#ghostBtn,#ghostComms,#labels')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue;
      if (r.width * r.height > W * H * 0.55) continue;
      if (el.checkVisibility) {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) continue;
      } else {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1) continue;
      }
      obstacles.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }

    const place = (el) => {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h) return;
      const leftAligned = el === ui.btn && W <= 700;
      const bx = el.offsetLeft - (leftAligned ? 0 : w / 2);
      const by = el.offsetTop;
      const margin = 6;
      const free = (x, y) => {
        if (x < 0 || y < 0 || x + w > W + 0.5 || y + h > H + 0.5) return false;
        for (const o of obstacles) {
          if (Math.min(x + w, o.right) - Math.max(x, o.left) > 0 &&
              Math.min(y + h, o.bottom) - Math.max(y, o.top) > 0) return false;
        }
        return true;
      };
      let best = null;
      if (free(bx, by)) best = { x: bx, y: by, cost: 0 };
      else {
        const xs = [bx, 10, W - w - 10];
        const ys = [by, 10, H - h - 10];
        for (const o of obstacles) {
          xs.push(o.right + margin, o.left - w - margin);
          ys.push(o.bottom + margin, o.top - h - margin);
        }
        const cost = (x, y) => Math.abs(x - bx) * 1.35 + Math.abs(y - by);
        for (const x of [bx, 10, W - w - 10]) {
          for (const y of ys) {
            const c = cost(x, y);
            if ((!best || c < best.cost) && free(x, y)) best = { x, y, cost: c };
          }
        }
        for (const x of xs) {
          const c = cost(x, by);
          if ((!best || c < best.cost) && free(x, by)) best = { x, y: by, cost: c };
        }
        if (!best) {
          for (const x of xs) for (const y of ys) {
            const c = cost(x, y);
            if ((!best || c < best.cost) && free(x, y)) best = { x, y, cost: c };
          }
        }
      }
      const dx = best ? Math.round(best.x - bx) : 0;
      const dy = best ? Math.round(best.y - by) : 0;
      const value = dx || dy ? dx + 'px ' + dy + 'px' : '';
      if (el.style.translate !== value) el.style.translate = value;
      const x = best ? best.x : bx, y = best ? best.y : by;
      obstacles.push({ left: x, right: x + w, top: y, bottom: y + h });
    };
    place(ui.btn);
    if (state.open) place(ui.panel);
  }
  setInterval(placeGhostHud, 400);
  addEventListener('resize', placeGhostHud);
  window.__preRender = window.__preRender || [];

  window.__preRender.push(tick);
  try{
    warp=initGhostWarp({
      city,rig:ghostRig,ghostPos,follower,glowTex,ringTex:makePortalRingTexture(),discTex:makePortalDiscTexture(),
      controlsBlocked,isTransmat:()=>!!state.transmat,reducedMotion:prefersReducedMotion,
      say,setOpen:v=>setOpen(v),swell:d=>playTransmatSwell(city,d),chirp:k=>playGhostChirp(city,k),
      onArrive:w=>{
        if(w.kind!=='landmark')return;
        const lm=w.payload.lm;ghostMemory.recordVisit(lm.id,Date.now(),{force:true});
        if(state.waypoint?.id===lm.id)clearWaypoint(true);
        say(`Warped to ${lm.name}. ${lm.tip}`,null);
        window.__bcToast?.(`⟡ Warped to ${lm.name}`,'#6ef2ff');
      },
    });
  }catch(e){console.warn('ghost warp off',e);warp=null;}

  // Public hook consumed by app.js setMode() + QA inspection
  window.__cityGhost = {
    handleModeTransition(prevMode, nextMode, applyRealSetMode) {
      if (!window.__ready||controlsBlocked()) return false;
      if(state.transmat){const same=nextMode===prevMode||nextMode===state.transmat.targetMode;cancelTransmat();return same;}
      if (prevMode === nextMode) { if (state.transmat) { cancelTransmat(); return true; } return false; }
      if (document.querySelector('#bcSpaceHud.on') || document.body.classList.contains('wl-travel')) {
        if (state.transmat) cancelTransmat();
        return false;
      }
      if ((prevMode === 'explore' && nextMode === 'fly') || (prevMode === 'fly' && nextMode === 'explore')) {
        return startTransmat(prevMode, nextMode, applyRealSetMode);
      }
      if (state.transmat) cancelTransmat();
      return false;
    },
    summon: () => setOpen(true),
    dismiss: () => setOpen(false),
    toggle: () => setOpen(),
    setWaypoint,
    clearWaypoint,
    ask: askGhost,
    cancelTransmat,
    transmatTo(nextMode) { window.__setBurnModeCinematic?.(nextMode); },
    pauseTransmatAt(p) { state.pausedProgress = p; },
    getMemory: () => ghostMemory.getSnapshot(),
    noteNotableAction: (ev) => ghostMemory.recordNotable(ev),
    getState: () => ({
      open: state.open,
      ghostVisible: ghostRig.root.visible,
      ghostPos: ghostPos.toArray(),
      waypoint: state.waypoint ? { id: state.waypoint.id, name: state.waypoint.name } : null,
      beaconVisible: beacon.grp.visible,
      transmatActive: !!state.transmat,
      portalVisible: portal.grp.visible,
      mode: city.getMode?.() || 'orbit',
    }),
  };
}
