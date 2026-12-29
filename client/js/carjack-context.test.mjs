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
beforeEach(()=>{nodes.clear(); classes.clear(); listeners.clear(); send.length=keys.length=0; doc.hidden=false; pos.set(0,0,0); for(const k of ['__bcMenu','__exploreLock','__wildsTravelLocked','__burnTowerOpen'])delete root[k]; root.__cityCarjack={enabled:true}; root.__preRender=[]; api=createCarjack(c,{sim:()=>S,loaners:()=>L});});
const on=()=>api.frame(), button=()=>nodes.get('carjackBtn'), inRange=()=>{const d=doorPoint(car);pos.set(d.x,0,d.z);}, key=()=>listeners.get('keydown')({code:'KeyJ',target:null,preventDefault(){keys.push('handled')}});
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
