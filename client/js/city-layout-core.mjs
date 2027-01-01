// Pure city fight layout. The room and the client both import this so a graphics
// tier cannot change which buildings block a shot. Visual density stays in the
// renderer; this reference density is fixed.
import { placeDistrictBuildings, placeStreetInfill } from './city-building-placement.mjs';
import { COVER, segmentHitsBox } from './city-wanted-rules.mjs';
import { plotMaxW, towerShape } from './tower-shape-core.mjs';
import { HOME, placePromoted, quarterA0 } from './memes-promote-core.mjs';
import { neutralizeEcoNames } from './safe-html.mjs';

export const RING = 175;
export const CORE = Object.freeze(['BURN', 'XRPyro', 'IMM', 'IMG', 'RLUSD', '666', 'VEGAS', 'RACC']);
export const REFERENCE_DENSITY = 1;
export const REFERENCE_INFILL = 1000;
export const CITY_LIMIT = 900;
export const LAYOUT_ALGO = 'city-fight-ref-1';
const CELL = 24;
const LAKE_D = 130, LAKE_W = 330;

const segD = (x, z, p, q) => {
  const dx = q.x - p.x, dz = q.z - p.z, l = dx * dx + dz * dz || 1;
  const u = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l));
  return Math.hypot(p.x + u * dx - x, p.z + u * dz - z);
};

function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

// Quote ticks must not slide a wall. Each placement input is the next lower power
// of two, and the version hashes those buckets. A doubled figure or a new district
// rebuilds the layout and stale clients spectate. A smaller tick does not.
function bucket(value) {
  const n = +value;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return 2 ** Math.floor(Math.log2(n));
}

export function placementInputs(nodes, pools) {
  const placed = (nodes || []).filter(n => n && n.name).map(n => ({
    name: n.name,
    tvl: bucket(n.tvl),
    mcap: n.mcap == null ? null : bucket(n.mcap),
    mcap_amm: n.mcap_amm == null ? null : bucket(n.mcap_amm),
    mcap_xrp: n.mcap_xrp == null ? null : bucket(n.mcap_xrp),
    promoted: n.promoted && n.promoted.q != null ? { q: n.promoted.q, rank: n.promoted.rank } : null,
  }));
  const names = new Set(placed.map(n => n.name));
  const links = (pools || []).filter(p => p && names.has(p.a) && names.has(p.b)).map(p => ({
    a: p.a, b: p.b, tvl_xrp: bucket(p.tvl_xrp),
  }));
  return { nodes: placed, pools: links };
}

export function layoutVersion(nodes, pools) {
  const { nodes: placed, pools: links } = placementInputs(nodes, pools);
  const body = placed.map(n => [
    n.name, n.tvl, n.mcap ?? '', n.mcap_amm ?? '', n.mcap_xrp ?? '',
    n.promoted ? n.promoted.q + ':' + n.promoted.rank : '',
  ].join(',')).sort().join('\n');
  const roads = links.map(p => [p.a, p.b, p.tvl_xrp].join(',')).sort().join('\n');
  return hash32(LAYOUT_ALGO + '\n' + body + '\n' + roads);
}

function frameDistricts(rawNodes, rawPools) {
  const nodes = (rawNodes || []).filter(n => n && n.name).map(n => ({
    name: n.name, tvl: +n.tvl || 0,
    mcap: n.mcap != null ? +n.mcap : null,
    mcap_amm: n.mcap_amm != null ? +n.mcap_amm : null,
    holders: n.holders, active: n.active,
    top: Array.isArray(n.top) ? n.top : [],
    promoted: n.promoted ? { q: n.promoted.q, rank: n.promoted.rank } : null,
    minor: false, core: false, landmark: false,
  }));
  const by = new Map(nodes.map(n => [n.name, n]));
  const pools = (rawPools || []).filter(p => by.has(p.a) && by.has(p.b));
  const core = CORE.filter(name => by.has(name));
  core.forEach((name, i, arr) => {
    const a = i / arr.length * Math.PI * 2 - Math.PI / 2;
    const n = by.get(name);
    n.core = true; n.ang = a; n.x = Math.cos(a) * RING; n.z = Math.sin(a) * RING;
  });
  const xrp = by.get('XRP');
  if (xrp) { xrp.core = true; xrp.ang = 0; xrp.x = 0; xrp.z = 0; }
  const champ = by.get('BCHAMP');
  if (champ) {
    const a = Math.PI / 2 + Math.PI / CORE.length;
    champ.core = true; champ.landmark = true; champ.ang = a;
    champ.x = Math.cos(a) * 122; champ.z = Math.sin(a) * 122;
  }
  const kids = {};
  for (const n of nodes) {
    if (n.x != null || n.promoted) continue;
    const ps = pools.filter(p => p.a === n.name || p.b === n.name).sort((a, b) => (b.tvl_xrp || 0) - (a.tvl_xrp || 0));
    const par = ps.map(p => p.a === n.name ? p.b : p.a).find(name => by.get(name)?.core && name !== 'XRP') || 'BURN';
    n.parent = par;
    (kids[par] = kids[par] || []).push(n);
  }
  for (const [par, list] of Object.entries(kids)) {
    const origin = by.get(par);
    if (!origin || origin.ang == null) continue;
    list.sort((a, b) => b.tvl - a.tvl).forEach((n, i) => {
      const a = origin.ang + (i - (list.length - 1) / 2) * 0.1;
      const r = RING + 92 + (i % 2) * 38;
      n.minor = true; n.ang = a; n.x = Math.cos(a) * r; n.z = Math.sin(a) * r;
    });
  }
  const maxT = Math.max(1, ...nodes.filter(n => n.name !== 'XRP' && !n.promoted).map(n => n.tvl || 0));
  const mcOf = n => n.name === 'XRP' ? null : n.mcap != null ? n.mcap : n.mcap_amm != null ? n.mcap_amm : null;
  const towerH = n => n.name === 'XRP' ? 125 : Math.min(122, Math.max(12, 12 + 15.4 * (Math.log10(Math.max(100, (n.mc != null ? n.mc : n.tvl) || 0)) - 2)));
  for (const n of nodes) {
    if (n.promoted) n.minor = true;
    n.mc = mcOf(n);
    n.h = towerH(n);
    const classic = n.name === 'XRP' ? 11 : +(2 + 7.5 * Math.sqrt(Math.min(1, Math.max(0, n.tvl || 0) / maxT))).toFixed(2);
    n.distR = n.name === 'XRP' ? 66 : n.minor ? classic * 3.4 + 5 : n.landmark ? classic * 2.4 + 14 : classic * 3 + 28;
    if (n.name === 'XRP') n.w = 11;
    else {
      n.wMax = +plotMaxW(n.distR, n.minor).toFixed(2);
      const shape = towerShape(n.tvl, n.mc, { maxW: n.wMax });
      n.w = shape.w; n.h = shape.h;
    }
    if (n.x != null) n.pos = { x: n.x, z: n.z };
  }
  const promoted = nodes.filter(n => n.promoted);
  if (promoted.length) {
    const taken = nodes.filter(n => !n.promoted && n.pos).map(n => ({ x: n.x, z: n.z, r: n.distR }));
    const placed = placePromoted(promoted.map(n => ({ name: n.name, q: n.promoted.q, r: n.distR })), { cen: HOME, a0: quarterA0(HOME), taken });
    const at = new Map(placed.map(p => [p.name, p]));
    for (const n of promoted) {
      const p = at.get(n.name);
      if (!p) continue;
      n.x = p.x; n.z = p.z; n.ang = Math.atan2(p.z, p.x); n.pos = { x: p.x, z: p.z };
    }
  }
  return { nodes: nodes.filter(n => n.pos), pools };
}

function streetsFor(nodes) {
  const streets = [];
  const hubs = nodes.filter(n => !n.minor && n.pos);
  const DR = new Map();
  for (const n of hubs) {
    let R = n.distR;
    if (n.name !== 'XRP') {
      for (const m of hubs) {
        if (m === n) continue;
        const d = Math.hypot(n.x - m.x, n.z - m.z), sum = n.distR + m.distR;
        if (d < sum + 10) R = Math.min(R, d * n.distR / sum - 5);
      }
      R = Math.max(R, n.w * 2.05 + 7);
    }
    DR.set(n, R);
  }
  for (const n of nodes) {
    if (n.minor || !n.pos) continue;
    const R = DR.get(n) || n.distR, pr = n.w * 2.05;
    if (n.name === 'XRP') { streets.push({ type: 'ring', c: n.pos, r: 40 }, { type: 'ring', c: n.pos, r: 62 }); continue; }
    if (R * 0.62 > pr + 3.5) streets.push({ type: 'ring', c: n.pos, r: R * 0.62 });
    streets.push({ type: 'ring', c: n.pos, r: R * 0.98 });
  }
  for (const name of CORE) {
    const n = nodes.find(item => item.name === name);
    if (!n) continue;
    const R = DR.get(n) || n.distR;
    const end = RING - R * 0.98;
    streets.push({ type: 'line', a: { x: Math.cos(n.ang) * 62, z: Math.sin(n.ang) * 62 }, b: { x: Math.cos(n.ang) * end, z: Math.sin(n.ang) * end } });
  }
  return { streets, DR };
}

// The public XRPL renderer uses raw published data, unlike the bucketed fight
// reference. Keep the two policies separate: this exports the default raw
// geography without changing the combat layout or any renderer behavior.
export function rawCityGeography(eco) {
  if(!Array.isArray(eco?.nodes)||!Array.isArray(eco?.pools)||!eco.nodes.length||eco.nodes.some(n=>!n||typeof n.name!=='string'||['tvl','mcap','mcap_amm','active','holders'].some(k=>n[k]!=null&&!Number.isFinite(n[k]))||!Number.isFinite(n.tvl)||n.top!=null&&(!Array.isArray(n.top)||n.top.some(r=>!Array.isArray(r)||!Number.isFinite(r[0])))||n.pos!=null||n.ang!=null||n.distR!=null||n.w!=null)||eco.pools.some(p=>!p||typeof p.a!=='string'||typeof p.b!=='string'||p.tvl_xrp!=null&&!Number.isFinite(p.tvl_xrp)))return null;
  const clean=neutralizeEcoNames({nodes:eco.nodes.map(n=>({...n})),pools:eco.pools.map(p=>({...p}))});
  const names=new Set(clean.nodes.map(n=>n.name));
  if(names.size!==clean.nodes.length||names.has('')||!names.has('BURN')||!names.has('XRP'))return null;
  const ordered=[...clean.nodes.filter(n=>!n.promoted),...clean.nodes.filter(n=>n.promoted)];
  const frame=frameDistricts(ordered,clean.pools),placed=new Set(frame.nodes.map(n=>n.name));
  if(frame.nodes.some(n=>!Number.isFinite(n.x)||!Number.isFinite(n.z)||!Number.isFinite(n.distR)||!Number.isFinite(n.w)))return null;
  frame.pools=frame.pools.filter(p=>placed.has(p.a)&&placed.has(p.b));
  const {streets,DR}=streetsFor(frame.nodes);
  // Same default avenues as app.js; opt-in street-link previews are deliberately
  // not canonical. Existing bucketed streetsFor callers remain unchanged.
  for(const n of [...DR.keys()].filter(n=>n.name!=='XRP'&&!CORE.includes(n.name)&&n.pos)){
    const d=Math.hypot(n.pos.x,n.pos.z),R=DR.get(n);if(d-R*.98<80)continue;
    const ux=n.pos.x/d,uz=n.pos.z/d,a={x:ux*62,z:uz*62},b={x:ux*(d-R*.98),z:uz*(d-R*.98)};
    if([...DR].every(([m,r])=>m===n||m.name==='XRP'||segD(m.pos.x,m.pos.z,a,b)>r+3))streets.push({type:'line',a,b,ave:1});
  }
  const hs=[...DR.keys()].filter(n=>n.name!=='XRP'&&n.pos),seen=new Set();
  for(const n of hs)for(const [m,d] of hs.filter(m=>m!==n).map(m=>[m,Math.hypot(m.pos.x-n.pos.x,m.pos.z-n.pos.z)]).sort((x,y)=>x[1]-y[1]).slice(0,2)){
    const k=[n.name,m.name].sort().join('|');if(seen.has(k))continue;seen.add(k);
    const R1=DR.get(n)*.98,R2=DR.get(m)*.98,gap=d-R1-R2;if(gap<6||gap>110)continue;
    const ux=(m.pos.x-n.pos.x)/d,uz=(m.pos.z-n.pos.z)/d,a={x:n.pos.x+ux*R1,z:n.pos.z+uz*R1},b={x:m.pos.x-ux*R2,z:m.pos.z-uz*R2};
    if(Math.min(Math.hypot(a.x,a.z),Math.hypot(b.x,b.z),segD(0,0,a,b))<90)continue;
    if([...DR].every(([o,r])=>o===n||o===m||o.name==='XRP'||segD(o.pos.x,o.pos.z,a,b)>r+3))streets.push({type:'line',a,b,ave:2});
  }
  return {...frame,streets,DR};
}

function lakeTest(nodes) {
  const best = 0.35;
  const dir = { x: Math.cos(best), z: Math.sin(best) };
  const side = { x: -dir.z, z: dir.x };
  const hub = nodes.filter(n => n.pos && !n.minor && n.distR).sort((a, b) => (b.x * dir.x + b.z * dir.z) - (a.x * dir.x + a.z * dir.z))[0];
  const cityEdge = hub
    ? { x: hub.x + dir.x * hub.distR * 0.98, z: hub.z + dir.z * hub.distR * 0.98 }
    : { x: 0, z: 0 };
  const rho = a => 1 + 0.12 * Math.sin(3 * a + 1.3) + 0.07 * Math.sin(5 * a + 0.4) + 0.035 * Math.sin(9 * a + 2.1);
  const loc = (x, z, c) => {
    const dx = x - c.x, dz = z - c.z;
    return [dx * side.x + dz * side.z, dx * dir.x + dz * dir.z];
  };
  const inside = (x, z, c, pad = 0) => {
    const [u, v] = loc(x, z, c), a = Math.atan2(v / LAKE_D, u / LAKE_W);
    return Math.hypot(u / (LAKE_W + pad), v / (LAKE_D + pad)) < rho(a);
  };
  const blockers = nodes.filter(n => n.pos).map(n => [n.x, n.z, (n.distR || n.w * 2 || 10) + 6]);
  let k0 = 6;
  for (; k0 < 400; k0 += 4) {
    const c = { x: cityEdge.x + dir.x * (k0 + LAKE_D), z: cityEdge.z + dir.z * (k0 + LAKE_D) };
    if (!blockers.some(([x, z, r]) => inside(x, z, c, r))) break;
  }
  k0 += 24;
  const lakeC = { x: cityEdge.x + dir.x * (k0 + LAKE_D), z: cityEdge.z + dir.z * (k0 + LAKE_D) };
  return (x, z, pad = 0) => inside(x, z, lakeC, pad);
}

function rotatedBox(district, x, z, w, rot) {
  const a = w * 1.02 / 2, c = Math.abs(Math.cos(rot || 0)), s = Math.abs(Math.sin(rot || 0));
  const half = a * (c + s);
  return { district, x, z, hx: half, hz: half };
}

export function indexBoxes(boxes, cell = CELL) {
  const cells = new Map();
  for (const box of boxes) {
    const i0 = Math.floor((box.x - box.hx) / cell), i1 = Math.floor((box.x + box.hx) / cell);
    const j0 = Math.floor((box.z - box.hz) / cell), j1 = Math.floor((box.z + box.hz) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = i + ',' + j;
      let list = cells.get(key);
      if (!list) cells.set(key, list = []);
      list.push(box);
    }
  }
  return { cell, cells };
}

export function segmentBlocked(index, a, b) {
  if (!index || !a || !b) return false;
  const cell = index.cell;
  let x0 = Math.floor(a.x / cell), z0 = Math.floor(a.z / cell);
  const x1 = Math.floor(b.x / cell), z1 = Math.floor(b.z / cell);
  const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
  let err = dx - dz;
  const seen = new Set();
  for (let guard = 0; guard < 4000; guard++) {
    const list = index.cells.get(x0 + ',' + z0);
    if (list) for (const box of list) {
      if (seen.has(box)) continue;
      seen.add(box);
      if (segmentHitsBox(a, b, box)) return true;
    }
    if (x0 === x1 && z0 === z1) return false;
    const e2 = 2 * err;
    if (e2 > -dz) { err -= dz; x0 += sx; }
    if (e2 < dx) { err += dx; z0 += sz; }
  }
  return false;
}

export function coversPoint(index, x, z) {
  if (!index) return false;
  const i = Math.floor(x / index.cell), j = Math.floor(z / index.cell);
  const list = index.cells.get(i + ',' + j);
  if (!list) return false;
  return list.some(box => Math.abs(x - box.x) <= box.hx && Math.abs(z - box.z) <= box.hz);
}

export function pushOutOfLayout(index, p) {
  if (!index || !p) return p;
  for (let pass = 0; pass < 4; pass++) {
    const i = Math.floor(p.x / index.cell), j = Math.floor(p.z / index.cell);
    const seen = new Set();
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = index.cells.get((i + di) + ',' + (j + dj));
      if (!list) continue;
      for (const box of list) {
        if (seen.has(box)) continue;
        seen.add(box);
        const dx = p.x - box.x, dz = p.z - box.z;
        const mx = box.hx + 0.38, mz = box.hz + 0.38;
        if (Math.abs(dx) >= mx || Math.abs(dz) >= mz) continue;
        const px = mx - Math.abs(dx), pz = mz - Math.abs(dz);
        if (px < pz) p.x += Math.sign(dx || 1) * px;
        else p.z += Math.sign(dz || 1) * pz;
      }
    }
  }
  return p;
}

const streetY = p => p && [p.x, p.y, p.z].every(n => typeof n === 'number' && Number.isFinite(n)) && Math.abs(p.y) <= 1;

export function isMapped(layout, p) {
  if (!layout || !layout.bounds || !streetY(p)) return false;
  if (Math.abs(p.x) > layout.bounds.limit || Math.abs(p.z) > layout.bounds.limit) return false;
  return !coversPoint(layout.index, p.x, p.z);
}

// Read-only street subset of buildFightLayout, without building the collision
// index or adding the extra avenues used by the scenery renderer.
export function fightStreets(eco) {
  const inputs = placementInputs(eco.nodes, eco.pools);
  return streetsFor(frameDistricts(inputs.nodes, inputs.pools).nodes).streets;
}

export function buildFightLayout(eco) {
  const inputs = placementInputs(eco?.nodes, eco?.pools);
  const { nodes, pools } = frameDistricts(inputs.nodes, inputs.pools);
  const { streets, DR } = streetsFor(nodes);
  const onRoad = (x, z, pad = 0) => streets.some(s => (s.type === 'ring'
    ? Math.abs(Math.hypot(x - s.c.x, z - s.c.z) - s.r)
    : segD(x, z, s.a, s.b)) < 4.8 + pad);
  const poolSegs = pools.map(p => {
    const a = nodes.find(n => n.name === p.a), b = nodes.find(n => n.name === p.b);
    return a && b ? [a.pos, b.pos] : null;
  }).filter(Boolean);
  const colliders = nodes.map(n => ({ x: n.x, z: n.z, r: n.w * 1.05, h: n.h * 0.42 }));
  const boxes = [
    ...COVER.map(q => ({ district: 'hub', x: q.x, z: q.z, hx: q.hx, hz: q.hz })),
    ...nodes.map(n => ({ district: n.name, x: n.x, z: n.z, hx: n.w * 1.05, hz: n.w * 1.05 })),
  ];
  const base = nodes.filter(n => !n.promoted);
  for (const n of base) {
    placeDistrictBuildings(n, {
      colliders, poolSegs, segD, onRoad, park: null, densityScale: REFERENCE_DENSITY,
      emit: s => boxes.push(rotatedBox(n.name, s.x, s.z, s.w, s.rot)),
    });
  }
  const radii = [...DR].map(([n, r]) => Math.hypot(n.x, n.z) + r * 0.9);
  const maxRadius = radii.length ? Math.max(...radii) : RING;
  const wet = lakeTest(nodes);
  placeStreetInfill({
    colliders, streets, poolSegs, segD, hubs: nodes, districtRadius: n => DR.get(n) || n.distR,
    maxRadius, cap: REFERENCE_INFILL, park: null, inLake: wet,
    emit: s => boxes.push(rotatedBox('street', s.x, s.z, s.w, s.rot)),
  });
  for (const n of nodes.filter(item => item.promoted)) {
    placeDistrictBuildings(n, {
      colliders, poolSegs, segD, onRoad, park: null, densityScale: REFERENCE_DENSITY,
      emit: s => boxes.push(rotatedBox(n.name, s.x, s.z, s.w, s.rot)),
    });
  }
  const districts = nodes.map(n => ({ id: n.name, x: n.x, z: n.z, r: n.distR }));
  const index = indexBoxes(boxes);
  const bounds = { limit: CITY_LIMIT };
  return {
    v: layoutVersion(eco?.nodes, eco?.pools),
    bounds, districts, boxes, shops: [], index, nodes, streets,
  };
}

export function publicLayout(layout) {
  return {
    v: layout.v,
    bounds: layout.bounds,
    districts: layout.districts,
    boxes: layout.boxes,
    shops: layout.shops || [],
  };
}
