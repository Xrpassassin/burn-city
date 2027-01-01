// Native WebGL presentation fixture for the real cruiser runtime. Synthetic
// presentation inputs only; ordinary city/authority interaction tests are separate.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.CRUISER_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const HTML=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#111;color:white}button{position:absolute;top:10px;left:10px;min-width:120px;min-height:48px;z-index:2}</style>
<button id="step">Advance fixture</button>
<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.min.js"}}</script>
<script type="module">
import * as T from 'three';
import {makeInfamousPolice} from '/js/infamous-police.mjs';
import {createSim} from '/js/traffic-core.mjs';
const S=new T.Scene();S.background=new T.Color(0x334355);
const C=new T.PerspectiveCamera(90,innerWidth/innerHeight,.1,500);
const R=new T.WebGLRenderer({antialias:false});R.setSize(innerWidth,innerHeight);document.body.append(R.domElement);
const grp=new T.Group();S.add(grp);
const geo=new T.BoxGeometry(1.85,1.1,4.6);
const mat=new T.MeshBasicMaterial({color:0xf0f2fa}),blue=new T.MeshBasicMaterial({color:0x0088ff}),red=new T.MeshBasicMaterial({color:0xff2222});
const floor=new T.Mesh(new T.PlaneGeometry(400,400),new T.MeshBasicMaterial({color:0x233039}));floor.rotation.x=-Math.PI/2;floor.position.y=-.6;S.add(floor);
const kit={grp,geo,mat,blue,red,lightbar:[.95,1.42,-.2,1.3],nodes:[-60,-40,-20,0,20,40,60].flatMap(x=>[{x,z:-95},{x,z:95}]).concat([{x:0,z:-190}]),route:(x,z,tx,tz)=>[{x:tx,z:tz}]};
window.__cityEvents={policeKit:kit};
let clock=1000;Object.defineProperty(performance,'now',{value:()=>clock,configurable:true});
let seed=123;Math.random=()=> (seed=seed*16807%2147483647)/2147483647;
const rt=makeInfamousPolice(),w={C,TIER:'low'};
const local={id:'local',local:true,heat:3,ev:0,pos:{x:0,z:0}};
const split=[{...local,id:'other',local:false},{...local,heat:1}];
const ticks=[],results=[];
const check=(ok,label)=>{if(!ok)throw Error(label);};
const tick=(p)=>{clock+=50;rt.frame(w,p,.05,clock);const ids=grp.children.map(g=>g.uuid);check(ids.length===rt.stats.cars,'scene count');ticks.push(ids.length);return ids;};
function capture(label){
 let rendered=0;const prev=grp.children.map(g=>g.children[0].onAfterRender);
 grp.children.forEach(g=>g.children[0].onAfterRender=()=>rendered++);
 R.render(S,C);grp.children.forEach((g,i)=>g.children[0].onAfterRender=prev[i]);
 const r={label,stats:rt.stats,visible:rt.cars().filter(g=>g.visible).length,rendered,draws:R.info.render.calls,ids:grp.children.map(g=>g.uuid),pos:grp.children.map(g=>g.position.toArray()),extra:kit.extraUnits.length,sirens:kit.extraUnits.filter(u=>u.siren).length,clearance:kit.extraUnits.map(u=>({x:u.x,z:u.z,siren:u.siren})),max:Math.max(...ticks)};
 results.push(r);return r;
}
let stage=0;window.__budget={results,ticks,stage,errors:[]};
function approach(point,units){
 const {x,z}=point,street={type:'line',a:{x:x-100,z:z-1.25},b:{x:x+100,z:z-1.25}};
 const sim=createSim({streets:[street],junctions:[],cap:1}),car=sim.cars[0];
 sim.adopt({cars:[{...car,on:true,lane:sim.G.road[0],x:x-13,z,v:4}]});
 sim.step(0,{t:0,units});check(car.on&&car.hx>.99&&Math.abs(car.z-z)<.01,'initialized real lane');
 let closest=Infinity;
 for(let i=1;i<=100;i++){sim.step(.05,{t:i*.05,units});closest=Math.min(closest,Math.hypot(car.x-x,car.z-z));}
 check(sim.st.pullovers===0&&car.on,'ordinary geometry clearance, no siren pullover');
 return closest;
}

document.querySelector('#step').addEventListener('click',e=>{
 try{
  check(e.isTrusted,'native fixture input');
  if(stage===0){C.rotation.y=Math.PI;for(let i=0;i<3;i++)tick([local]);capture('full');}
  else if(stage===1){C.rotation.y=0;tick([]);const old=[...grp.children],before=old.map(g=>g.position.clone());capture('departing');for(let i=0;i<3;i++)tick(split);check(old.every(g=>g.parent===grp),'no premature removal');check(old.some((g,i)=>g.position.distanceTo(before[i])>.01),'smooth movement');capture('renewed');}
  else if(stage===2){C.rotation.y=Math.PI;tick(split);for(let i=0;i<3;i++)tick(split);capture('refilled');}
  else if(stage===3){kit.nodes=[-60,0,60].flatMap(x=>[{x,z:-170},{x,z:95}]);C.rotation.y=0;tick([]);const old=[...grp.children];const spawned=rt.stats.spawned;const route=kit.route;let attempts=0;kit.route=()=>{attempts++;return null;};for(let i=1;i<=800;i++){if(i===401){const point=old[0].position;const control=approach(point,[]),actual=approach(point,kit.extraUnits);window.__budget.approach={control,actual};check(control<.5&&actual>4.6,'real ambient clearance for departing visible cruiser');kit.route=route;}tick([local]);check(old.every(g=>g.parent===grp),'no visible pop');}check(attempts>0&&attempts<=24,'route retry budget');check(rt.stats.spawned===spawned,'reuse not spawn');capture('reused');}
  stage++;window.__budget.stage=stage;
 }catch(err){window.__budget.errors.push(String(err));}
});
R.render(S,C);window.__budget.ready=true;
</script>`;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const phone of [false,true]){
  const view=phone?'phone':'desktop';
  const context=await browser.newContext({viewport:phone?{width:390,height:844}:{width:960,height:640},isMobile:phone,hasTouch:phone,serviceWorkers:'block'});
  try{
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname==='/__cruiser-budget.html')return r.fulfill({contentType:'text/html',body:HTML});return r.continue();});
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));
   await p.goto(origin+'/__cruiser-budget.html',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__budget?.ready);
   for(let stage=1;stage<=4;stage++){
    const b=p.locator('#step');const rect=await b.boundingBox();assert(rect.width>=44&&rect.height>=44);if(phone)await b.tap();else await b.click();
    await p.waitForFunction(stage=>window.__budget.stage===stage||window.__budget.errors.length>0,stage);
    assert.deepEqual(await p.evaluate(()=>window.__budget.errors),[]);
    if(shots)await p.screenshot({path:shots+'/'+view+'-'+stage+'.png'});
   }
   const r=await p.evaluate(()=>window.__budget);
   assert.deepEqual(errors,[]);assert.equal(Math.max(...r.ticks),3);
   assert.deepEqual(r.results.map(x=>x.stats.cars),[3,3,3,3,3]);
   assert.deepEqual(r.results[1].ids,r.results[2].ids,'visible exiting groups remain same objects');
   assert.ok(r.results[2].rendered>0&&r.results[2].visible===3,'actual WebGL draws visible departing vehicle bodies');
   assert.equal(r.results[2].extra,3);assert.equal(r.results[2].sirens,0);
   assert.deepEqual(r.results[2].clearance,r.results[2].pos.map(([x,,z])=>({x,z,siren:false})));
   assert.equal(r.results[3].extra,3);assert.equal(r.results[3].sirens,3);assert.equal(r.results[4].extra,3);assert.equal(r.results[4].sirens,3);
   assert(r.approach.control<.5&&r.approach.actual>4.6);console.log('real ambient clearance',view,r.approach);
   assert.deepEqual(r.results[3].ids,r.results[4].ids,'visible stopped groups reused in place');
   console.log('Native WebGL isolated presentation input',view,JSON.stringify(r.results));
  }finally{await context.close();}
 }
}finally{await browser.close();}
