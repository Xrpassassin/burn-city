// Market Street boulevard into the Circle of XRPL Memes + the quarter ring road (Nov 28, 2026, Derrik approved).
// The boulevard: two carriageways (two lanes each), a planted median with trees and double-arm lamps, sidewalks, a
// "CIRCLE OF MEMES" arch at its downtown end, junction pads where it meets the link road and the quarter ring. The ring road
// circles the quarter just outside its disc and joins Kings Row, Grinder Yards, Degen Strip (and The Watchline) at the rim.
// Planning + clearance live in market-boulevard-core.mjs (pure, node-tested); traffic.mjs wires both into the road graph
// (window.__boulevard.graph). Kill switch: ?boulevard=0 (Market Street keeps its #715 link road). HANDOFF: "Market Street boulevard".
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as MB from './market-boulevard-core.mjs';
import { LANDMARKS } from './memes-promote-core.mjs';
import { gatewayArtEnabled, GATEWAY_STONE_MATERIAL, makeGatewayStoneGeometry, paintGatewaySign } from './market-gateway-art.mjs';

const Q = new URLSearchParams(location.search);
const OFF = Q.get('boulevard') === '0' || Q.get('memes') === '0';
const B = window.__boulevard = { ready: false, enabled: !OFF, plan: null, ring: null, error: null, graph: null, stats: () => ({ enabled: !OFF, ready: B.ready }) };
const fogU = () => THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
const FOGV = '\n#include <fog_pars_vertex>\n', FOGF = '\n#include <fog_pars_fragment>\n';
const NOISE = `float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;
const { MEDIAN, CURB, CARR, WALK, PAD_B0, PAD_Q } = MB.BLVD;
const XWALK = 2.8;   // zebra 0.3-2.1 m and stop bar 2.25-2.6 m outside a pad edge (traffic stops at pad + 2.8)

function colored(g, col) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new THREE.Color(col), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }

function build() {
  const c = window.__city, L = window.__cityLife, S = c.S, LOW = c.TIER === 'low', M = window.__memesCircle, mk = M.market, U = c.U;
  const cen = mk.cen, R = window.__memes ? window.__memes.R : 150, mkt = mk.mkt;
  const st = c.streets, base = st.map(s => s.type === 'ring' ? { type: 'ring', c: { x: s.c.x, z: s.c.z }, r: s.r } : { type: 'line', a: { x: s.a.x, z: s.a.z }, b: { x: s.b.x, z: s.b.z } });
  const junctions = (L.signals || []).map(p => ({ x: p.x, z: p.z, s: p.s.map(s => st.indexOf(s)) }));
  // ---- what the roads must keep clear of: buildings (colliders r >= 1, not the meme quarter's own), claimed lots, the lake,
  // promoted districts, wind turbines, and the fixed landmarks (power station, Wilds gate, lake, Estates bridge, AEGIS, airport)
  const big = (c.colliders || []).filter(o => o && !o.memes && !o.blvd && o.r >= 1);
  const promoted = Object.values(c.N || {}).filter(n => n.promoted && n.pos).map(n => ({ id: n.name, x: n.pos.x, z: n.pos.z, r: n.distR || 20 }));
  const turbines = (L.wind || []).map(t => ({ x: t.x, z: t.z, r: 2 }));
  const marks = { discs: LANDMARKS.discs.map(d => ({ ...d })).concat(L.power ? [{ id: 'power-station', x: L.power.x, z: L.power.z, r: 38 }] : []), bands: [], zmin: LANDMARKS.zmin, turbines, districts: promoted };
  const lake = (x, z, pad) => !!(window.__estate?.inLake?.(x, z, pad));
  const ok = (x, z, pad) => big.some(o => Math.hypot(o.x - x, o.z - z) < o.r + pad) ? ['building', Math.round(x), Math.round(z)] : (L.taken || []).some(o => Math.hypot(o.x - x, o.z - z) < o.r + pad) ? ['lot', Math.round(x), Math.round(z)] : lake(x, z, pad) ? ['lake', Math.round(x), Math.round(z)] : null;
  const blvdOk = (x, z, pad) => ok(x, z, pad) || (MB.roadHits([{ x, z }, { x, z }], pad, marks).map(h => [h.id, Math.round(x), Math.round(z)])[0] || null);
  if (Q.has('debug') || Q.has('boulevardtest')) B.inputs = { base, junctions, big: big.map(o => ({ x: o.x, z: o.z, r: o.r })), taken: (L.taken || []).map(o => ({ x: o.x, z: o.z, r: o.r })), marks, cen: { x: cen.x, z: cen.z }, R, mkt, turn: mk.turn };
  const plan = MB.planBoulevard({ base, junctions, cen, R, mkt, ok, blvdOk });
  B.plan = plan;
  if (!plan.ok) { B.why = plan.tried; B.ready = true; return; }
  const ring = MB.quarterRing(cen, R), ringP = MB.ringPts(ring, 240);
  const ringHits = MB.roadHits(ringP, MB.ROAD_HW + .4, { ...marks, districts: promoted }, { closed: true }), ringBuild = ringHits.length === 0 && !ringP.some(p => big.some(o => Math.hypot(o.x - p.x, o.z - p.z) < o.r + MB.ROAD_HW + .4));
  const blvdHits = MB.roadHits([plan.B0, plan.Jq], MB.HALF, marks);
  B.hits = { ring: ringHits, blvd: blvdHits };
  B.ring = ringBuild ? ring : null;
  const grp = new THREE.Group(); grp.name = 'market-boulevard'; S.add(grp);
  const u = plan.dir, rt = { x: -u.z, z: u.x }, d = plan.d, B0 = plan.B0, Jq = plan.Jq;
  const at = (m, lat) => ({ x: B0.x + u.x * m + rt.x * lat, z: B0.z + u.z * m + rt.z * lat });

  // ---- boulevard surface + junction pads: one mesh, one ShaderMaterial (median, curbs, two carriageways, sidewalks, zebras)
  const P = [], UV = [], K = [], IX = [];
  { const m0 = PAD_B0, m1 = d - PAD_Q, n = Math.max(2, Math.ceil((m1 - m0) / 6)), W = MB.HALF, v0 = P.length / 3;
    for (let i = 0; i <= n; i++) { const m = m0 + (m1 - m0) * i / n, a = at(m, W), b = at(m, -W); P.push(a.x, .1, a.z, b.x, .1, b.z); UV.push(W, m - m0, -W, m - m0); K.push(0, m1 - m0, 0, m1 - m0); if (i < n) { const q = v0 + i * 2, r = q + 2; IX.push(q, q + 1, r, q + 1, r + 1, r); } } }
  // pads: a junction box (asphalt) inside a curb + sidewalk ring that opens wherever a road comes in (mouths: pad, direction, asphalt / outer half width)
  const pads = [[B0, PAD_B0], [Jq, PAD_Q]], mouths = [];
  { const L0 = plan.link, A = L0.W || L0.P, dl = Math.hypot(A.x - B0.x, A.z - B0.z); mouths.push([0, Math.atan2(u.z, u.x), MB.CW + CARR / 2, MB.HALF], [0, Math.atan2((A.z - B0.z) / dl, (A.x - B0.x) / dl), 2.5, 4.8]); }
  { const thq = Math.atan2(Jq.z - cen.z, Jq.x - cen.x); mouths.push([1, Math.atan2(-u.z, -u.x), MB.CW + CARR / 2, MB.HALF], [1, Math.atan2(mk.turn.z - Jq.z, mk.turn.x - Jq.x), 6, 6]);
    if (ringBuild) for (const sg of [1, -1]) mouths.push([1, Math.atan2(Math.cos(thq) * sg, -Math.sin(thq) * sg), 2.5, 4.8]); }
  pads.forEach(([p, rad], pi) => { const v0 = P.length / 3, N = 36; P.push(p.x, .098, p.z); UV.push(0, 0); K.push(1, pi); for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; P.push(p.x + Math.cos(a) * rad, .098, p.z + Math.sin(a) * rad); UV.push(Math.cos(a) * rad, Math.sin(a) * rad); K.push(1, pi); if (i < N) IX.push(v0, v0 + 2 + i, v0 + 1 + i); } });
  const MV = mouths.map(m => new THREE.Vector4(...m)); while (MV.length < 8) MV.push(new THREE.Vector4(-1, 0, 0, 0));
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); bg.setAttribute('aK', new THREE.Float32BufferAttribute(K, 2)); bg.setIndex(IX); bg.computeBoundingSphere();
  const f1 = n => n.toFixed(2);
  const blvdMat = new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { ...fogU(), t: U.t, day: U.day, wet: U.wet || { value: 0 }, mouth: { value: MV }, padR: { value: new THREE.Vector2(PAD_B0, PAD_Q) } },
    vertexShader: `attribute vec2 aK;varying vec2 vS;varying vec2 vK;${FOGV}\nvoid main(){vS=uv;vK=aK;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform float t,day,wet;uniform vec4 mouth[8];uniform vec2 padR;varying vec2 vS;varying vec2 vK;${FOGF}\n${NOISE}
vec3 asph(vec2 p,float lit){float n=vn(p*3.1)*.55+vn(p*13.)*.3+h21(floor(p*40.))*.15;return vec3(.036,.039,.046)*lit*(.82+.36*n);}
void main(){float lit=mix(1.,2.5,day);vec3 mkc=vec3(.86,.86,.82)*mix(.55,1.,day);vec3 c;float night=1.-smoothstep(.15,.6,day);
 if(vK.x>.5){float r=length(vS),pr=vK.y<.5?padR.x:padR.y,e=r-(pr-2.92);   // e<0 asphalt, then curb, then sidewalk (radial)
  for(int i=0;i<8;i++){vec4 m=mouth[i];if(m.x<-.5||abs(m.x-vK.y)>.5)continue;vec2 d=vec2(cos(m.y),sin(m.y));float al=dot(vS,d),lt=abs(vS.x*d.y-vS.y*d.x);if(al>0.&&lt<m.w)e=min(e,lt-m.z);}   // a road mouth: its own cross-section
  if(e<0.)c=asph(vS,lit);else if(e<.28){c=vec3(.11,.115,.13)*lit*(.65+.55*smoothstep(0.,.06,e));c+=vec3(1.,.36,.07)*exp(-(e-.14)*(e-.14)/.0009)*(1.-day*.85)*1.2;}
  else{float tl=max(step(.94,fract(vS.x/1.6)),step(.94,fract(vS.y/1.15)));c=vec3(.085,.087,.094)*lit*(.9+.18*vn(floor(vS/1.3)*3.7))*(1.-.28*tl);}}
 else{float sx=vS.x,a=abs(sx),v=vS.y,Lb=vK.y;
  if(a<${f1(MEDIAN)}){float n=vn(vS*.9);c=mix(vec3(.05,.07,.035),vec3(.13,.2,.08),day)*(.75+.5*n);float pit=fract((v+${f1(PAD_B0)})/${f1(MB.BLVD.TREE_STEP)});c=mix(c,vec3(.06,.045,.03)*lit,step(abs(pit-.5)*${f1(MB.BLVD.TREE_STEP)},.8)*step(a,.8));}
  else if(a<${f1(MEDIAN + CURB)}){float e=a-${f1(MEDIAN)};c=vec3(.11,.115,.13)*lit*(.65+.55*smoothstep(0.,.06,e));c+=vec3(1.,.36,.07)*exp(-(e-.14)*(e-.14)/.0009)*(1.-day*.85)*1.2;}
  else if(a<${f1(MEDIAN + CURB + CARR)}){float q=a-${f1(MEDIAN + CURB)};c=asph(vS,lit);
   c=mix(c,vec3(.95,.72,.2)*mix(.55,1.,day),step(abs(q-.2),.06)*.85);c=mix(c,mkc,step(abs(q-${f1(CARR - .2)}),.06)*.8);
   float toJ=sx>0.?Lb-v:v,frJ=sx>0.?v:Lb-v;   // metres to the junction ahead / behind on this carriageway (right-hand: +x drives toward the quarter)
   c=mix(c,mkc,step(abs(q-${f1(CARR / 2)}),.06)*step(.5,fract(v/6.))*.8*step(5.,toJ)*step(1.,frJ));   // lane divider (dashed), solid-free near the junction
   float zb=step(.3,toJ)*step(toJ,2.1)*step(.5,fract(sx*.9+.25))*step(.3,q)*step(q,${f1(CARR - .3)})*step(.5,Lb);c=mix(c,mkc,zb*.85);
   float zb2=step(.3,frJ)*step(frJ,2.1)*step(.5,fract(sx*.9+.25))*step(.3,q)*step(q,${f1(CARR - .3)});c=mix(c,mkc,zb2*.85*step(0.,-sx));
   c=mix(c,c*.65+vec3(.02,.03,.05),wet*.5);}
  else if(a<${f1(MEDIAN + CURB + CARR + CURB)}){float e=a-${f1(MEDIAN + CURB + CARR)};c=vec3(.11,.115,.13)*lit*(.65+.55*smoothstep(0.,.06,e));c+=vec3(1.,.36,.07)*exp(-(e-.14)*(e-.14)/.0009)*(1.-day*.85)*1.2;}
  else{float uu=a-${f1(MEDIAN + CURB + CARR + CURB)},tl=max(step(.94,fract(v/1.6)),step(.94,fract(uu/1.15)));c=vec3(.085,.087,.094)*lit*(.9+.18*vn(vec2(floor(v/1.6),floor(uu/1.15))*3.7))*(1.-.28*tl);
   c+=vec3(1.,.5,.18)*exp(-(a-${f1(MB.HALF - .22)})*(a-${f1(MB.HALF - .22)})/.0016)*.35*night;}
 }
 gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
  const blvdMesh = new THREE.Mesh(bg, blvdMat); blvdMesh.name = 'market-boulevard-road'; blvdMesh.renderOrder = 0; grp.add(blvdMesh);

  // ---- the quarter ring road, in the City's own street material (asphalt, amber centre line, curbs, sidewalks); open at the pad
  let ringMesh = null;
  if (ringBuild && window.__streets) {
    const thq = Math.atan2(Jq.z - ring.c.z, Jq.x - ring.c.x), gap = (PAD_Q - .2) / ring.r, n = Math.max(160, Math.round(ring.r * 1.4)), SW = 9.6, shift = PAD_Q - 2.8;
    const P2 = [], UV2 = [], AJ2 = [], IX2 = []; let along = 0, prev = null;
    for (let i = 0; i <= n; i++) {
      const th = thq + gap + (2 * Math.PI - 2 * gap) * i / n, x = ring.c.x + Math.cos(th) * ring.r, z = ring.c.z + Math.sin(th) * ring.r, nx = Math.cos(th), nz = Math.sin(th);   // right of the ccw tangent = outward
      if (prev) along += Math.hypot(x - prev.x, z - prev.z); prev = { x, z };
      P2.push(x + nx * SW / 2, .095, z + nz * SW / 2, x - nx * SW / 2, .095, z - nz * SW / 2); UV2.push(SW / 2, along, -SW / 2, along);
      let bd = ((th - thq) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); if (bd > Math.PI) bd -= 2 * Math.PI; bd *= ring.r;   // signed arc metres from the junction
      const j = Math.abs(bd) < 40 ? [Math.sign(bd) * (Math.abs(bd) - shift), 0, 1, 0] : [99, 0, 1, 0]; AJ2.push(...j, ...j);
      if (i < n) { const q = i * 2, r = q + 2; IX2.push(q, q + 1, r, q + 1, r + 1, r); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV2, 2)); g.setAttribute('aj', new THREE.Float32BufferAttribute(AJ2, 4)); g.setIndex(IX2); g.computeBoundingSphere();
    ringMesh = new THREE.Mesh(g, window.__streets.material); ringMesh.name = 'quarter-ring-road'; ringMesh.renderOrder = 0; grp.add(ringMesh);
  }

  // ---- median trees (one instanced draw) + double-arm lamps on the median and single-arm lamps along the ring (one draw) + glow (one Points draw)
  const tree = mergeGeometries([colored(new THREE.CylinderGeometry(.16, .22, 2.6, 6).translate(0, 1.3, 0), 0x5a4030), colored(new THREE.IcosahedronGeometry(1.7, 0).scale(1, 1.25, 1).translate(0, 3.8, 0), 0x3f7a35), colored(new THREE.IcosahedronGeometry(1.1, 0).translate(.5, 4.9, .3), 0x56923f)]);
  const tpts = MB.stations(at(PAD_B0 + 10, 0), at(d - PAD_Q - 8, 0), MB.BLVD.TREE_STEP).pts;
  const trees = new THREE.InstancedMesh(tree, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 }), Math.max(1, tpts.length)); trees.name = 'market-boulevard-trees';   // standard (env-lit like the City's street props): Lambert read near-black here
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), v3 = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const colls = [], pushC = o => { o.blvd = true; colls.push(o); c.colliders.push(o); };
  tpts.forEach((p, i) => { qq.setFromAxisAngle(UP, i * 1.7); const s = .9 + ((i * 37) % 10) / 40; m4.compose(v3.set(p.x, 0, p.z), qq, sc.set(s, s, s)); trees.setMatrixAt(i, m4); pushC({ x: p.x, z: p.z, r: .3, h: 2.4 }); });
  trees.count = tpts.length; grp.add(trees);
  const lampG = (dbl) => { const parts = [colored(new THREE.CylinderGeometry(.09, .13, 8, 6).translate(0, 4, 0), 0x2a2d33)]; for (const s of dbl ? [-1, 1] : [1]) { parts.push(colored(new THREE.BoxGeometry(2.0, .1, .1).translate(s * 1.0, 7.9, 0), 0x2a2d33), colored(new THREE.BoxGeometry(.55, .14, .3).translate(s * 2.0, 7.82, 0), 0xfff1c8)); } return mergeGeometries(parts); };
  const lamps = [];
  for (const p of MB.stations(at(PAD_B0 + 4, 0), at(d - PAD_Q - 4, 0), MB.BLVD.LAMP_STEP).pts) lamps.push({ x: p.x, z: p.z, yaw: Math.atan2(rt.x, rt.z) + Math.PI / 2, dbl: 1 });
  if (ringBuild) { const thq = Math.atan2(Jq.z - ring.c.z, Jq.x - ring.c.x), rr = ring.r + 4.1, n = Math.round(2 * Math.PI * rr / 30); for (let i = 0; i < n; i++) { const th = thq + (i + .5) / n * 2 * Math.PI; const da = ((th - thq + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; if (Math.abs(da) * rr < PAD_Q + 8) continue; lamps.push({ x: ring.c.x + Math.cos(th) * rr, z: ring.c.z + Math.sin(th) * rr, yaw: -th + Math.PI, dbl: 0 }); } }
  const lampD = new THREE.InstancedMesh(lampG(1), new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, lamps.filter(l => l.dbl).length)), lampS = new THREE.InstancedMesh(lampG(0), lampD.material, Math.max(1, lamps.filter(l => !l.dbl).length));
  let kd = 0, ks = 0; const glowP = [];
  for (const l of lamps) { qq.setFromAxisAngle(UP, l.yaw); m4.compose(v3.set(l.x, 0, l.z), qq, sc.set(1, 1, 1)); if (l.dbl) lampD.setMatrixAt(kd++, m4); else lampS.setMatrixAt(ks++, m4); pushC({ x: l.x, z: l.z, r: .2, h: 8 });
    const cs = Math.cos(l.yaw), sn = Math.sin(l.yaw); for (const s of l.dbl ? [-1, 1] : [1]) glowP.push(l.x + s * 2 * cs, 7.6, l.z - s * 2 * sn); }
  lampD.count = kd; lampS.count = ks; lampD.name = 'market-boulevard-lamps'; lampS.name = 'quarter-ring-lamps'; grp.add(lampD); if (ks) grp.add(lampS);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowP, 3)); gg.computeBoundingSphere();
  const glowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(.3, 'rgba(255,200,120,.55)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
  const glow = new THREE.Points(gg, new THREE.PointsMaterial({ size: 3.2, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 })); glow.name = 'market-boulevard-glow'; grp.add(glow);

  // ---- the arch at the downtown end: "CIRCLE OF MEMES" over the boulevard (frame: one draw, sign faces: one draw)
  const archM = PAD_B0 + 7, archW = 2 * MB.HALF - 1.2, cen0 = at(archM, 0);
  const gatewayArt = gatewayArtEnabled(Q);
  const signTex = (() => { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const g = cv.getContext('2d'); if(gatewayArt)paintGatewaySign(g);else { g.fillStyle = '#0b0c12'; g.fillRect(0, 0, 1024, 160);
    const gr = g.createLinearGradient(0, 0, 1024, 0); gr.addColorStop(0, '#ffc44d'); gr.addColorStop(.33, '#3be27a'); gr.addColorStop(.66, '#c86bff'); gr.addColorStop(1, '#ff4d4d'); g.strokeStyle = gr; g.lineWidth = 8; g.strokeRect(6, 6, 1012, 148);
    g.fillStyle = '#ffe6a8'; g.textAlign = 'center'; g.font = '800 78px system-ui, sans-serif'; g.fillText('CIRCLE OF MEMES', 512, 92, 980);
    g.fillStyle = '#c9c3b0'; g.font = '600 26px system-ui, sans-serif'; g.fillText('MARKET STREET  ·  KINGS ROW  ·  GRINDER YARDS  ·  DEGEN STRIP  ·  THE WATCHLINE', 512, 136, 980); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  const arch = new THREE.Group(), archMat = new THREE.MeshStandardMaterial(gatewayArt?GATEWAY_STONE_MATERIAL:{ color: 0x737a88, roughness: .5, metalness: .35 }), fr = [];
  if(!gatewayArt){
    for (const lat of [-(archW / 2), 0, archW / 2]) fr.push(new THREE.BoxGeometry(.8, 10.2, .8).translate(lat, 5.1, 0));
    fr.push(new THREE.BoxGeometry(archW + 1.2, 3.4, 1.0).translate(0, 11.5, 0));
  }
  const frame = new THREE.Mesh(gatewayArt?makeGatewayStoneGeometry(THREE,archW):mergeGeometries(fr), archMat);
  frame.name='market-gateway-frame';arch.add(frame);
  for(const g of fr)g.dispose();
  const faces = []; for (const s of [-1, 1]) { const f = new THREE.PlaneGeometry(archW - .4, 3.0); if (s < 0) f.rotateY(Math.PI); f.translate(0, 11.5, s * .52); faces.push(f); }
  const sign=new THREE.Mesh(mergeGeometries(faces), new THREE.MeshBasicMaterial({ map: signTex, fog: true, toneMapped: false }));sign.name='market-gateway-sign';arch.add(sign);for(const g of faces)g.dispose();
  arch.position.set(cen0.x, 0, cen0.z); arch.rotation.y = Math.atan2(rt.x, rt.z) - Math.PI / 2; arch.name = 'circle-of-memes-arch'; grp.add(arch);
  for (const lat of [-(archW / 2), 0, archW / 2]) { const p = at(archM, lat); pushC({ x: p.x, z: p.z, r: .7, h: 10.2 }); }

  // ---- the old 12 m approach plane under the boulevard is replaced (kept, hidden; ?boulevard=0 shows it again)
  if (mk.road) mk.road.visible = false;

  // ---- street furniture / nature standing where the new roads now run: hide those instances, drop their small colliders
  const inside = (x, z) => {
    const dx = x - B0.x, dz = z - B0.z, al = dx * u.x + dz * u.z, lat = Math.abs(dx * rt.x + dz * rt.z);
    if (al > -1 && al < d + 1 && lat < MB.HALF + .3) return true;
    if (Math.hypot(x - B0.x, z - B0.z) < PAD_B0 + 1 || Math.hypot(x - Jq.x, z - Jq.z) < PAD_Q + 1) return true;
    if (ringBuild && Math.abs(Math.hypot(x - ring.c.x, z - ring.c.z) - ring.r) < MB.ROAD_HW + .3) return true;
    return false; };
  let cleared = 0; const mm = new THREE.Matrix4(), p = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  S.traverse(o => {
    if (o === grp || o.parent === grp || o === window.__streets || o.userData?.traffic || o.name === 'traffic' || o.parent?.name === 'traffic' || o.name === 'memes-circle' || o.parent?.name === 'memes-circle') return;
    if (o.isInstancedMesh) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius > 9) return; let hit = 0; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mm); p.setFromMatrixPosition(mm).applyMatrix4(o.matrixWorld); if (p.y < 30 && inside(p.x, p.z)) { o.setMatrixAt(i, Z); hit++; } } if (hit) { o.instanceMatrix.needsUpdate = true; cleared += hit; } }
    else if (o.isPoints && o.geometry?.attributes?.position && !o.userData.traffic) { const a = o.geometry.attributes.position; let hit = 0; o.updateWorldMatrix(true, false); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); if (p.y < 12 && inside(p.x, p.z)) { a.setY(i, -1000); hit++; } } if (hit) { a.needsUpdate = true; cleared += hit; } }
    else if (o.isMesh && o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere; if (!bs || bs.radius > 4) return; o.getWorldPosition(p); if (p.y < 20 && inside(p.x, p.z)) { o.visible = false; cleared++; } }
  });
  let collOut = 0; for (let i = c.colliders.length - 1; i >= 0; i--) { const o = c.colliders[i]; if (o && !o.blvd && !o.memes && !o.node && o.r < 1 && inside(o.x, o.z)) { c.colliders.splice(i, 1); collOut++; } }

  // ---- minimap: link road, boulevard (wide, gold edge), quarter ring
  const paths = MB.minimapPaths(plan, ringBuild ? ring : null);
  (window.__mmHooks = window.__mmHooks || []).push((g, scl) => { g.save(); g.lineCap = 'round';
    for (const pth of paths) { if (pth.kind === 'ring') { if (!pth.ring) continue; g.strokeStyle = 'rgba(205,210,220,.8)'; g.lineWidth = 1.6; g.beginPath(); g.arc(pth.ring.c.x * scl, pth.ring.c.z * scl, pth.ring.r * scl, 0, Math.PI * 2); g.stroke(); continue; }
      g.strokeStyle = pth.kind === 'blvd' ? 'rgba(255,214,140,.95)' : 'rgba(205,210,220,.85)'; g.lineWidth = pth.kind === 'blvd' ? 3 : 1.6; g.beginPath(); pth.pts.forEach((q, i) => i ? g.lineTo(q.x * scl, q.z * scl) : g.moveTo(q.x * scl, q.z * scl)); g.stroke(); }
    g.restore(); });

  // ---- per frame: night glow, distance culling of the dressing (whole group past 900 m; trees/lamps/arch past 420 m on low tier)
  const mid = { x: (B0.x + Jq.x) / 2, z: (B0.z + Jq.z) / 2 };
  const dress = [trees, lampD, lampS, glow, arch];
  B.tick = () => { const cp = c.C.position, dc = Math.hypot(cp.x - mid.x, cp.z - mid.z), dq = Math.hypot(cp.x - cen.x, cp.z - cen.z) - (ringBuild ? ring.r : 0);
    grp.visible = Math.min(dc, Math.max(0, dq)) < 900; const far = dc > (LOW ? 420 : 650); trees.visible = arch.visible = lampD.visible = !far; lampS.visible = !LOW || Math.max(0, dq) < 300; glow.visible = lampD.visible || lampS.visible;
    const day = U.day.value; glow.material.opacity = (1 - Math.min(1, Math.max(0, (day - .15) / .45))) * .95; void dress; };
  (function loop() { try { B.tick(); } catch (e) {} setTimeout(loop, 250); })();

  // ---- traffic graph (traffic.mjs asks for it with the index its own streets end at)
  B.graph = i0 => MB.graphFor(plan, { base, ring: ringBuild ? ring : null, turn: mk.turn, i0 });
  B.grp = grp; B.colliders = colls; B.cleared = cleared; B.collOut = collOut;
  B.roads = () => ({ blvd: { a: B0, b: Jq, hw: MB.HALF }, pads: [{ ...B0, r: PAD_B0 }, { ...Jq, r: PAD_Q }], ring: ringBuild ? { ...ring, hw: MB.ROAD_HW } : null, link: plan.link });
  B.stats = () => ({ enabled: true, ready: true, len: Math.round(d), B0: { x: Math.round(B0.x), z: Math.round(B0.z) }, Jq: { x: Math.round(Jq.x), z: Math.round(Jq.z) }, ring: ringBuild ? { r: +ring.r.toFixed(1), c: { x: Math.round(ring.c.x), z: Math.round(ring.c.z) } } : null, ringHits, blvdHits,
    trees: tpts.length, lamps: lamps.length, cleared, collOut, link: { si: plan.link.si, len: Math.round(plan.link.len), bend: !!plan.link.W }, tried: plan.tried.length, draws: (() => { let k = 0; grp.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible) k++; }); return k; })() });
  // warm the new programs now (same target as app.js / memes-circle: the composer's read buffer), so turning toward them does not hitch
  (async () => { const Rr = c.R; if (!Rr || !c.comp) return; const rt0 = Rr.getRenderTarget(); try { Rr.setRenderTarget(c.comp.readBuffer); const pr = Rr.compileAsync ? Rr.compileAsync(grp, c.C, S) : Rr.compile(grp, c.C, S); Rr.setRenderTarget(rt0); await pr; } catch (e) { Rr.setRenderTarget(rt0); } })();
  B.ready = true;
}

(function wait() {
  if (OFF) { B.ready = true; return; }
  const c = window.__city, L = window.__cityLife, M = window.__memesCircle;
  if (M && M.ready === true && M.enabled === false) { B.ready = true; return; }
  if (window.__ready && c && c.streets && L && L.ready && L.signals && M && M.ready && M.market && !document.documentElement.classList.contains('hz-pre')) {
    try { build(); } catch (e) { console.warn('market boulevard', e); B.error = String(e && e.stack || e); B.plan = null; B.ready = true; }
  } else setTimeout(wait, 500);
})();
