// tower-shape-core tests (Derrik, Nov 28, 2026): wider base = more AMM liquidity, taller = more market cap,
// thin liquidity + high cap = a pencil, thick liquidity + good cap = a grand building. Run: node client/js/tower-shape-core.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as TS from './tower-shape-core.mjs';
import * as THREE from '../vendor/three/build/three.module.min.js';
import { streetFxChunks } from './street-fx.mjs';

const near = (a, b, e = .02) => Math.abs(a - b) <= e;

// ---- clamps
assert.equal(TS.shapeW(0), TS.W_MIN); assert.equal(TS.shapeW(-5), TS.W_MIN); assert.equal(TS.shapeW(null), TS.W_MIN); assert.equal(TS.shapeW(TS.TVL_MIN), TS.W_MIN);
assert.equal(TS.shapeW(1e9), TS.W_MAX); assert.equal(TS.shapeW(400000), TS.W_MAX, '~316K XRP and up = widest base');
assert.ok(TS.shapeW(310000) < TS.W_MAX && TS.shapeW(310000) > 9.4);
assert.equal(TS.shapeH(0), TS.H_MIN); assert.equal(TS.shapeH(1), TS.H_MIN); assert.equal(TS.shapeH(1e30), TS.H_MAX);
assert.ok(near(TS.shapeH(1e6), 12 + 15.4 * 4), 'height = the City mcap ruler (100 XRP -> 12, +15.4 per 10x)');
// absolute ruler: a whale does not rescale anyone else, and the ruler is monotone
let prev = 0; for (const v of [83, 500, 2e3, 1e4, 5e4, 2.32e5]) { const w = TS.shapeW(v); assert.ok(w > prev, 'wider with more liquidity'); prev = w; }
prev = 0; for (const v of [98, 1e3, 1e5, 1e7, 1e9]) { const h = TS.shapeH(v); assert.ok(h > prev, 'taller with more mcap'); prev = h; }
assert.ok(near(TS.shapeW(2000), TS.W_MIN + (TS.W_MAX - TS.W_MIN) / TS.TVL_DECADES), '+1 decade of liquidity = one step of the ruler');

// ---- the pencil: thin liquidity, high market cap (live examples: OURO ~153 XRP TVL / ~1B mcap, BITx ~1.2K / ~146M)
const ouro = TS.towerShape(153, 1.03e9);
assert.equal(ouro.w, TS.W_MIN); assert.ok(ouro.h >= 119); assert.equal(ouro.pencil, true); assert.equal(ouro.grade, 'plain');
const bitx = TS.towerShape(1201, 1.46e8, { maxW: 2.42 });
assert.equal(bitx.pencil, true, 'thin pool + 146M cap on its plot = pencil'); assert.equal(bitx.grade, 'plain');
assert.ok(bitx.h / (2 * bitx.w) >= TS.PENCIL_ASPECT);

// loosened pencil rule (Nov 28, 2026): base <= 4 with the same 7x aspect, so the live thin-and-tall tokens count
const bitxLive = TS.towerShape(1340.85, 1.4668e8), clubLive = TS.towerShape(805.13, 7.77e6);
assert.ok(near(bitxLive.w, 3.62, .03), 'BITx base ' + bitxLive.w); assert.equal(bitxLive.pencil, true, 'BITx (TVL ~1.3K, base 3.62) = pencil');
assert.ok(near(clubLive.w, 3.09, .03), 'CLUB base ' + clubLive.w); assert.equal(clubLive.pencil, true, 'CLUB (TVL ~804, base 3.09) = pencil');
assert.equal(TS.PENCIL_W, 4); assert.equal(TS.towerShape(2600, 1e9).pencil, false, 'base > 4 is never a new pencil');
assert.equal(TS.towerShape(1500, 3000).pencil, false, 'thin but short is not a pencil');

// ---- hysteresis: no flip-flop on a grade line
{ // q right on the plain/standard line: without prev it flips with every wobble; with prev it holds until q clears the band
  const hAt = q => TS.H_MIN + q * (TS.H_MAX - TS.H_MIN), w = 9;   // height is the weak side, base is wide
  assert.equal(TS.gradeOf(w, hAt(.205)).grade, 'standard'); assert.equal(TS.gradeOf(w, hAt(.195)).grade, 'plain');
  let look = { grade: 'plain', pencil: false }; const seq = [.195, .205, .21, .199, .235, .215, .19, .175, .165];
  const out = seq.map(q => (look = TS.gradeOf(w, hAt(q), look)).grade);
  assert.deepEqual(out, ['plain', 'plain', 'plain', 'plain', 'standard', 'standard', 'standard', 'standard', 'plain'], 'one change up, one change down');
  assert.equal(TS.gradeOf(w, hAt(.169), { grade: 'standard' }).grade, 'plain', 'drops once q < .2 - HYST');
  assert.equal(TS.gradeOf(w, hAt(.52), { grade: 'standard' }).grade, 'standard', 'grand needs q >= .5 + HYST');
  assert.equal(TS.gradeOf(w, hAt(.531), { grade: 'standard' }).grade, 'grand');
  assert.equal(TS.gradeOf(9.5, hAt(.48), { grade: 'grand' }).grade, 'grand', 'grand holds down to .47');
  assert.equal(TS.gradeOf(9.5, hAt(.469), { grade: 'grand' }).grade, 'standard');
  assert.equal(TS.gradeOf(w, hAt(.9), { grade: 'plain' }).grade, 'grand', 'a big jump can skip a step');
  // pencil: enters at base <= 4 / aspect 7, leaves only past base 4.3 or aspect 6.4
  assert.equal(TS.gradeOf(4.2, 100, null).pencil, false); assert.equal(TS.gradeOf(4.2, 100, { grade: 'plain', pencil: true }).pencil, true);
  assert.equal(TS.gradeOf(4.31, 100, { grade: 'plain', pencil: true }).pencil, false);
  assert.equal(TS.gradeOf(3, 40, { grade: 'plain', pencil: true }).pencil, true, 'aspect 6.67 >= 6.4 holds');
  assert.equal(TS.gradeOf(3, 38, { grade: 'plain', pencil: true }).pencil, false);
  assert.equal(TS.towerShape(1340.85, 1.4668e8, { prev: { grade: 'plain', pencil: true } }).pencil, true);
  assert.ok(TS.sameLook({ grade: 'plain', pencil: true }, { grade: 'plain', pencil: true }) && !TS.sameLook({ grade: 'plain', pencil: true }, { grade: 'plain', pencil: false }));
}

// ---- fat and tall: deep liquidity, good market cap (live: BCHAMP ~232K / ~3.7M, 666 ~84K / ~1.6M) = grand
const champ = TS.towerShape(231944, 3.65e6);
assert.equal(champ.grade, 'grand'); assert.equal(champ.pencil, false); assert.ok(champ.w > 9 && champ.h > 80);
const t666 = TS.towerShape(84413, 1.59e6);
assert.equal(t666.grade, 'grand'); assert.ok(t666.w > ouro.w * 4, 'deep pool = far wider base than the pencil');
assert.ok(champ.w / champ.h > 5 * (ouro.w / ouro.h), 'grand is stocky, pencil is needle-thin');

// ---- tiny token = small plain stub (not a pencil: it is short); mid = standard
const dnc = TS.towerShape(104, 98); assert.equal(dnc.w, TS.W_MIN); assert.equal(dnc.h, TS.H_MIN); assert.equal(dnc.pencil, false); assert.equal(dnc.grade, 'plain');
assert.equal(TS.towerShape(36091, 24373).grade, 'standard');
// deep liquidity but a tiny cap is NOT grand (height is the weak side)
assert.equal(TS.towerShape(2e5, 200).grade, 'plain');
// high cap + medium pool, wide enough = standard, not pencil
assert.equal(TS.towerShape(5698, 7.76e8).pencil, false);

// ---- mcap missing -> height from TVL (the fallback app.js always had)
assert.equal(TS.towerShape(5000, null).h, TS.shapeH(5000));

// ---- plot fit: never wider than the plot, never below 1.2, height untouched; grade judged on the fitted base
assert.equal(TS.fitW(9, 4), 4); assert.equal(TS.fitW(2, 4), 2); assert.equal(TS.fitW(.5, 4), 1.2);
const fitted = TS.towerShape(84413, 1.59e6, { maxW: 3 }); assert.equal(fitted.w, 3); assert.equal(fitted.h, t666.h); assert.notEqual(fitted.grade, 'grand');
// hub plot: pad (2.05 w) stays inside the inner ring (62% of the radius) with 3.5 m; minor plot keeps a 2 m satellite band
for (const cw of [2, 4, 6, 9.5]) { const R = cw * 3 + 28, m = TS.plotMaxW(R); assert.ok(m * 2.05 + 3.5 <= R * .62 + 1e-9 || m === TS.W_MIN); }
for (const cw of [2, 3, 5, 9.5]) { const R = cw * 3.4 + 5, m = TS.plotMaxW(R, true); assert.ok(R - m * 2.5 - 2 >= 2 - 1e-9); assert.ok(m >= cw, 'a minor plot always fits its classic width'); }

// ---- kill switch
assert.equal(TS.shapeMode('?shape=classic'), 'classic'); assert.equal(TS.shapeMode('?debug=1'), 'shaped'); assert.equal(TS.shapeMode(''), 'shaped'); assert.equal(TS.shapeMode(undefined), 'shaped');

// ---- wiring (app.js + memes-circle): shaped districts keep their classic plot radius; quarter uses the same ruler; no xrpl.to
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8'), mcs = readFileSync(new URL('./memes-circle.mjs', import.meta.url), 'utf8'), mcc = readFileSync(new URL('./memes-circle-core.mjs', import.meta.url), 'utf8');
assert.match(app, /from '\.\/tower-shape-core\.mjs'/); assert.match(app, /n\.w=towerWClassic\(n\);\s*\n\s*n\.distR=/, 'district radius from the classic width (positions never move)');
assert.match(app, /n\.wMax=\+plotMaxW\(n\.distR,n\.minor\)/);
// The facade contract concerns program identity, not the order/number of
// uniforms in a GLSL declaration. Exercise the actual material factories
// with the bundled Three.js, without importing app.js (which starts the city).
function sourceRange(start,end){
  const a=app.indexOf(start), b=app.indexOf(end,a);
  assert.ok(a>=0&&b>a, 'facade source boundaries must exist');
  return app.slice(a,b);
}
const vistaSource=sourceRange('const vistaDefines=', 'const E=');
const sharedShaderSource=sourceRange('const NOISE=', '// ---------- layout');
const materialSource=sourceRange('function bMat(', 'const stdCache=');
const factorySource=sourceRange('const TDENS=', '// shared tier part materials');
const makeFacadeFactories=new Function('THREE','TIER','EMBER_VISTA','EMBER_ARCHITECTURE','EMBER_STREET','U','SFX',
  vistaSource+sharedShaderSource+materialSource+factorySource+'return {tierMat,grandMat};');
for(const tier of ['low','high'])for(const [vista,architecture,street] of [[false,false,false],[true,false,false],[true,true,false],[true,true,true]]){
  const U={t:{value:0},day:{value:0},flash:{value:0},emberVista:{value:0}};
  const {tierMat,grandMat}=makeFacadeFactories(THREE,tier,vista,architecture,street,U,streetFxChunks(tier,''));   // street-fx building-base chunk: one string per tier
  const standard=tierMat(0xff5a1a,2,0), grand=grandMat(0xff5a1a,2,0);
  const coreStandard=tierMat(0xff5a1a,2,1), coreGrand=grandMat(0xff5a1a,2,1);
  // These are separate material instances, but the same shader program
  // inputs per quality/preview. No per-tower source/define variant.
  const signature=m=>({type:m.type,vertex:m.vertexShader,fragment:m.fragmentShader,defines:m.defines,
    fog:m.fog,lights:m.lights,glslVersion:m.glslVersion,customKey:m.customProgramCacheKey()});
  for(const m of [grand,coreStandard,coreGrand]){
    assert.notEqual(m,standard);
    assert.deepEqual(signature(m),signature(standard),'grand/landmark facade uses the same program inputs');
  }
  const declaredFloats=[...standard.fragmentShader.matchAll(/uniform\s+float\s+([^;]+);/g)]
    .flatMap(m=>m[1].split(',').map(v=>v.trim()));
  for(const name of ['d','t','day','flash','uLit','emberVista','uEmberCore'])
    assert.equal(declaredFloats.filter(v=>v===name).length,1,'declared float uniform '+name);
  assert.match(standard.fragmentShader,/mix\(\.42,\.78,day\)-uLit/,'uLit controls lit-window threshold in the shader');
  assert.deepEqual([standard,grand,coreStandard,coreGrand].map(m=>m.uniforms.uLit.value),[0,.2,0,.2]);
  assert.deepEqual([standard,grand,coreStandard,coreGrand].map(m=>m.uniforms.uEmberCore.value),[0,0,1,1]);
  assert.equal(tierMat(0xff5a1a,2,0),standard,'the regular facade material is cached');
  assert.equal(grandMat(0xff5a1a,2,1),coreGrand,'the landmark grand material is cached');
  for(const m of [standard,grand,coreStandard,coreGrand])m.dispose();
}
assert.match(mcs, /shapeMode\(location\.search\)/); assert.match(mcc, /shapeW\(t\.tvl\)/);
assert.ok(!/xrpl\.to/.test(readFileSync(new URL('./tower-shape-core.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), 'no data calls in the shape core');
assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /'js\/tower-shape-core\.mjs'/, 'precached');
// ---- live restyle wiring (app.js + memes-circle.mjs): hysteresis + hold, rebuild with existing materials, no new light, same batching
assert.match(app, /towerShape\(n\.tvl,n\.mc,\{maxW:n\.wMax,prev:\{grade:n\.grade,pencil:n\.pencil\}\}\)/, 'live grade uses the hysteresis');
assert.match(app, /GRADE_HOLD=[^;]*10\*60e3/, 'a tower changes look at most every 10 min');
assert.match(app, /if\(rb\)\{const i=pick\.indexOf\(n\.hit\)[^\n]*return g\}/, 'rebuild returns before the label / PointLight / collider push');
const rbIdx = app.indexOf('if(rb){const i=pick.indexOf(n.hit)'), plIdx = app.indexOf("new THREE.PointLight(col,n.name==='XRP'?700:260");
assert.ok(rbIdx > 0 && plIdx > rbIdx, 'no PointLight can be created by a live rebuild (tip 25: light count is baked into shaders)');
assert.match(app, /if\(!HT_RB\)for\(let k=0;k<\(n\.minor\?1:2\);k\+\+\)WARN/, 'rebuild never pushes instanced warn lights');
assert.match(app, /function heroTower\(n,rb\)\{rb=rb===true;/, 'rebuild flag is strict'); assert.ok(!/forEach\(heroTower\)/.test(app), 'never forEach(heroTower) (index would be read as rb)');
assert.match(app, /function batchGroup\(root\)/); assert.match(app, /HT_RB=true;let tg;try\{tg=heroTower\(n,true\)\}finally\{HT_RB=false\}batchGroup\(tg\)/, 'rebuilt parts are merged like batchStatic');
assert.match(app, /n\.group\.scale\.set\(n\.sxz,n\.sy\*\(n\.gk\|\|1\),n\.sxz\)/, 'size easing and the swap dip compose');
assert.match(mcs, /layoutTowers\(list, cen, a0, R, \{ shape: shapeMode\(location\.search\), prev: was \}\)/, 'quarter refresh keeps grade hysteresis');
assert.match(mcs, /if \(tw\) tweenStep\(dt\);/, 'quarter towers ease to the new layout');
console.log('tower-shape core tests ok');
