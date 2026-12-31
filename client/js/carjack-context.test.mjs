// Local interaction presentation: do not change server authority, timing, car eligibility or animation.
import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
let listeners=new Map(),nodes=new Map(),classes=new Set();
globalThis.location={search:'?carjacktest=1'};
globalThis.addEventListener=(k,fn)=>listeners.set(k,fn);
let root=new EventTarget(), doc=new EventTarget();
Object.assign(doc,{hidden:false,body:{classList:{contains:k=>classes.has(k)},append(n){nodes.set(n.id,n);}},head:{append(){}},querySelector(){return null;},createElement(){return Object.assign(new EventTarget(),{hidden:false,setAttribute(){},style:{}});}});
globalThis.document=doc;globalThis.window=root;
const {createCarjack}=await import('./carjack.mjs');
const {doorPoint,JACK_ANIM}=await import('./carjack-core.mjs');
const pos={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z});return this;},clone(){return {...this}}};
const c={P:{pos,onGround:true,vel:{set(){}}},avatar:{position:{copy(){}},rotation:{},visible:true},C:{position:pos},getMode:()=> 'explore',isTour:()=>false,TIER:'low'};
const car={on:true,x:0,z:0,yaw:0,w:1.8,len:4.3,v:0,lane:{kind:'road'},type:1,col:0};
const L={active:false,activeCar:null,addCar(){},dropCar(){}};
const S={cars:[car],hold:()=>({x:0,z:0,yaw:0}),unhold(){},remove(){}};
const keys=[],send=[];
Object.assign(root,{__cityCarjack:{enabled:true},__cityCurbCars:{self:1},__cityNet:{ws:{readyState:1}},__citySend:m=>send.push(m)});
let api;
beforeEach(()=>{doc=new EventTarget(); Object.assign(doc,{hidden:false,body:document.body,head:document.head,querySelector:document.querySelector,createElement:document.createElement});globalThis.document=doc; nodes.clear(); classes.clear(); listeners.clear(); send.length=keys.length=0; doc.hidden=false; pos.set(0,0,0); for(const k of ['__bcMenu','__exploreLock','__wildsTravelLocked','__burnTowerOpen'])delete root[k]; root.__cityCarjack={enabled:true}; root.__preRender=[]; api=createCarjack(c,{sim:()=>S,loaners:()=>L});});
const draw=()=>root.__preRender.forEach(fn=>fn()), on=()=>{api.frame();draw()}, button=()=>nodes.get('carjackBtn'), inRange=()=>{const d=doorPoint(car);pos.set(d.x,0,d.z);}, key=()=>listeners.get('keydown')({code:'KeyJ',target:null,preventDefault(){keys.push('handled')}});
test('button reflects exact current target immediately',()=>{inRange();on();assert.equal(button().hidden,false);pos.set(30,0,30);on();assert.equal(button().hidden,true);key();assert.equal(send.length,0);});
test('navigation hides mounted prompt even when frames suspended; all modal paths block key input',()=>{inRange();on();assert.equal(button().hidden,false);root.__bcMenu={isOpen:()=>true};listeners.get('bc:navigation-open')?.();assert.equal(button().hidden,true);key();on();assert.equal(send.length,0);assert.equal(button().hidden,true);delete root.__bcMenu;on();assert.equal(button().hidden,false);
 for(const k of ['bcMenuOpen','moreOpen']){classes.add(k);key();on();assert.equal(button().hidden,true);classes.delete(k);on();assert.equal(button().hidden,false);}
 for(const k of ['__exploreLock','__wildsTravelLocked']){root[k]=()=>true;key();on();assert.equal(button().hidden,true);delete root[k];on();assert.equal(button().hidden,false);}
 root.__burnTowerOpen=true;key();on();assert.equal(button().hidden,true);delete root.__burnTowerOpen;
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(button().hidden,true);key();assert.equal(send.length,0);doc.hidden=false;on();assert.equal(button().hidden,false);
});
test('pending request hides immediately, denial restores normal contextual retry',()=>{inRange();on();key();assert.equal(send.length,1);assert.equal(button().hidden,true);key();assert.equal(send.length,1);api.event({t:'cj',op:'denied',rq:send[0].rq,why:'taken'});on();assert.equal(button().hidden,false);});
test('mine-only exit lock prevents another request until existing exit finishes',()=>{api.rows([['j1',0,0,0,0,1,0,1]]);const parked=api.cars.get('j1');assert.ok(parked);inRange();on();assert.equal(button().hidden,false);assert.equal(api.exited(parked,{x:2.1,y:0,z:0}),true);assert.equal(button().hidden,true);
 on();key();assert.equal(api.nearest(),null);assert.equal(send.length,0);assert.equal(button().hidden,true);
 api.freeze(JACK_ANIM.exit+.1);on();api.freeze(null);assert.equal(api.state().exits,0);assert.equal(button().hidden,false);assert.ok(api.nearest());});
test('disconnect clears prompt, and permit normal contextual action after welcome',()=>{inRange();on();assert.equal(button().hidden,false);api.close();assert.equal(button().hidden,true);root.__cityCarjack=null;on();assert.equal(button().hidden,true);root.__cityCarjack={enabled:true};on();assert.equal(button().hidden,false);});

test('observer-side door animation does not disable own nearby target',()=>{api.rows([['j2',0,20,20,0,1,0,1]]);inRange();on();api.event({t:'cj',op:'exit',id:'j2',by:2});assert.equal(api.state().exits,1);on();assert.ok(api.nearest());assert.equal(button().hidden,false);});

test('empty parked re-entry uses the existing visual seat transition, without spawning occupants',()=>{
 api.rows([['j1',0,0,0,0,1,0,1]]);
 pos.set(1.9,0,.2); on();
 api.event({t:'cj',op:'jack',id:'j1',by:1,x:0,z:0,yaw:0,ty:1,col:0,mode:'empty',pa:0});
 api.freeze(.22); on();
 assert.ok(pos.x>0&&pos.x<1.5,'player moves smoothly toward the original vehicle before being seated');
 assert.equal(api.state().runners,0,'empty car has no driver or passengers to scatter');
 assert.equal(api.state().scenes[0].done,false);
 assert.equal(api.nearest(),null);
 api.freeze(null);
});

function startEmpty(by=1){
 api.rows([['j1',0,0,0,0,1,0,1]]);pos.set(1.9,0,.2);on();
 api.event({t:'cj',op:'jack',id:'j1',by,x:0,z:0,yaw:0,ty:1,col:0,mode:'empty',pa:0});
 api.freeze(.22);on();
}
test('empty reentry disappears from authoritative snapshot: immediate local pose recovery and no seat',()=>{
 startEmpty();assert.ok(pos.x<1.5);api.rows([]);
 assert.equal(api.state().scenes[0].done,true);assert.deepEqual([pos.x,pos.y,pos.z],[1.9,0,.2]);assert.equal(c.avatar.visible,true);
 assert.equal(api.state().cars.length,0);on();assert.ok(api.nearest());api.freeze(null);
});
test('empty reentry reallocated by real snapshot: original action does not finish seat',()=>{
 startEmpty();api.rows([['j1',2,0,0,0,1,0,0]]);
 assert.equal(api.state().scenes[0].done,true);assert.equal(api.cars.get('j1').driver,2);assert.deepEqual([pos.x,pos.z],[1.9,.2]);api.freeze(null);
});
test('disconnect during empty reentry releases presentation before next welcome',()=>{
 startEmpty();assert.ok(pos.x<1.5);api.close();root.__cityCarjack=null;on();
 assert.equal(api.state().scenes[0].done,true);assert.deepEqual([pos.x,pos.z],[1.9,.2]);assert.equal(c.avatar.visible,true);
 root.__cityCarjack={enabled:true};on();assert.ok(api.nearest());api.freeze(null);
});
test('observer empty reentry stays at own pose, spawns no fictitious occupants, clears when row disappears',()=>{
 startEmpty(2);assert.deepEqual([pos.x,pos.z],[1.9,.2]);assert.equal(api.state().runners,0);assert.equal(api.cars.get('j1').driver,2);
 api.rows([]);assert.equal(api.state().scenes[0].done,true);assert.equal(api.state().runners,0);assert.deepEqual([pos.x,pos.z],[1.9,.2]);api.freeze(null);
});

test('new real grant supersedes stale empty local scene before next frame',()=>{
 startEmpty();api.event({t:'cj',op:'jack',id:'j1',by:2,x:0,z:0,yaw:0,ty:1,col:0,mode:'empty',pa:0});
 assert.equal(api.state().scenes[0].done,true);assert.equal(api.state().scenes[1].mine,false);assert.deepEqual([pos.x,pos.z],[1.9,.2]);api.freeze(null);
});

test('prompt follows the final road position on both edges of reach',()=>{
  inRange();
  try {
    on();
    assert.equal(button().hidden,false);
    api.frame();
    car.z += 3;
    draw();
    assert.equal(button().hidden,true);
    key();
    assert.equal(send.length,0);
    api.frame();
    car.z = 0;
    draw();
    assert.equal(button().hidden,false);
    assert.equal(send.length,0);
  } finally { car.z = 0; }
});

test('version-matched prompt uses the selected stop, rounded like the wire request',async()=>{
  const {readFileSync}=await import('node:fs');
  const {buildFightLayout,fightStreets}=await import('./city-layout-core.mjs');
  const text=readFileSync(new URL('../data.js',import.meta.url),'utf8');
  const eco=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1));
  const full=buildFightLayout(eco);
  assert.deepEqual(fightStreets(eco),full.streets);
  root.ECO=eco;root.__cityScene='xrpl';root.__cityWanted={layoutV:full.v};
  try {
    inRange();
    for(const [x,z,shown] of [[-157.30,39.47,false],[45.994,0,true],[45.996,0,false],[46,0,false],[40,0,true]]){
      S.holdPlan=()=>({x,z});
      on();assert.equal(button()?.hidden??true,!shown);
      if(!shown)key();
      assert.equal(send.length,0);
    }
    S.holdPlan=()=>({x:46,z:0});
    root.__cityWanted.layoutV++;
    on();assert.equal(button().hidden,false);
    root.__cityWanted.layoutV=full.v;
    on();assert.equal(button().hidden,true);
    pos.x+=.2; api.rows([['j1',0,pos.x,pos.z,0,1,0,1]]);
    assert.equal(api.nearest()?.kind,'parked');
  } finally {
    delete S.holdPlan;delete root.ECO;delete root.__cityScene;delete root.__cityWanted;
  }
});

test('unsupported nearest traffic does not mask a reachable supported car or parked car',async()=>{
  const {readFileSync}=await import('node:fs');
  const {buildFightLayout}=await import('./city-layout-core.mjs');
  const text=readFileSync(new URL('../data.js',import.meta.url),'utf8');
  const eco=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1));
  const full=buildFightLayout(eco);
  root.ECO=eco;root.__cityScene='xrpl';root.__cityWanted={layoutV:full.v};
  // Two stopped parallel cars along the actual committed street edge:
  // their predicted stop is the current pose, not an artificial teleport.
  const unsupported={...car,x:46.1};
  const valid={...car,x:43.5,z:.25};
  const far={...car,x:43.5,z:30};
  let probes=[];
  try {
    S.cars=[unsupported,valid,far];
    S.holdPlan=a=>{probes.push(a);return {x:a.x,z:a.z,yaw:a.yaw};};
    pos.set(47.1,0,.25);
    assert.equal(api.nearest()?.kind,'traffic','a supported runner-up remains reachable');
    assert.deepEqual(probes,[unsupported,valid],'road projection is bounded to potentially selected in-reach cars');
    on();
    assert.equal(button().hidden,false);
    const priorHold=S.hold;
    try {
      S.hold=a=>{assert.equal(a,valid);return {...S.holdPlan(a),yaw:0};};
      key();assert.equal(send.length,1);assert.equal(send[0].x,valid.x);
      api.event({t:'cj',op:'denied',rq:send[0].rq,why:'taken'});
      send.length=0;
    } finally { S.hold=priorHold; }
    S.cars=[unsupported,far];
    api.rows([['j9',0,44.5,pos.z,0,1,0,1]]);
    assert.equal(api.nearest()?.kind,'parked','a supported parked car remains reachable');
    on();
    assert.equal(button().hidden,false);
    key();
    assert.deepEqual(send.map(m=>[m.op,m.id]),[['jack','j9']]);
  } finally {
    S.cars=[car];delete S.holdPlan;
    delete root.ECO;delete root.__cityScene;delete root.__cityWanted;
  }
});

test('occupied initial entry cancels on real close, without a stale seat transition or additional runner',()=>{
 for(const mode of ['flee','yank','fight']){
  pos.set(1.9,0,.2);
  const id='j'+(['flee','yank','fight'].indexOf(mode)+1);
  api.event({t:'cj',op:'jack',id,by:1,x:0,z:0,yaw:0,ty:1,col:0,mode,pa:0});
  api.freeze(mode==='fight'?2.6:1.1);on();
  const first=api.state().scenes.find(s=>s.id===id);assert.ok(first&&!first.done);
  const runners=api.state().runners;
  api.close();assert.equal(api.state().scenes.find(s=>s.id===id).done,true);
  assert.deepEqual([pos.x,pos.y,pos.z],[1.9,0,.2]);assert.equal(c.avatar.visible,true);assert.equal(api.state().cars.length,0);
  api.freeze(null);on();assert.equal(api.state().runners,runners);
 }
});

test('occupied owner loss via parked or reassigned snapshot cancels the old presentation before fresh claim',()=>{
 pos.set(1.9,0,.2);
 api.event({t:'cj',op:'jack',id:'j1',by:1,x:0,z:0,yaw:0,ty:1,col:0,mode:'flee',pa:0});
 api.freeze(1.1);on();assert.ok(pos.x<1.9);
 api.rows([['j1',0,0,0,0,1,0,1]]);
 assert.ok(api.state().scenes[0].done);assert.deepEqual([pos.x,pos.z],[1.9,.2]);assert.equal(api.state().runners,0);
 api.event({t:'cj',op:'jack',id:'j1',by:2,x:0,z:0,yaw:0,ty:1,col:0,mode:'empty',pa:0});
 assert.ok(!api.state().scenes[1].done&&!api.state().scenes[1].mine);assert.equal(api.cars.get('j1').driver,2);
 api.freeze(null);
});
