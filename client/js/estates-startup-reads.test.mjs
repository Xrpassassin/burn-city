// Execute the actual small startup/read control-flow slices with deterministic
// deferred HTTP responses and clock values. These are isolated unit fixtures,
// never a server/wallet/ownership mock for the live browser. Native entry and
// request counts are checked separately against the real local preview server.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
const island=await readFile(new URL('./estates-island-live.mjs',import.meta.url),'utf8');
const builder=await readFile(new URL('./estates-settlement-builder.mjs',import.meta.url),'utf8');
const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i,'fixture anchors must still delimit real production logic');return s.slice(i,j);};
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise};};
const flush=()=>new Promise(r=>setImmediate(r));
const response=(body,ok=true)=>({ok,status:ok?200:503,json:async()=>body});
const owner='r'+'A'.repeat(29),propertyId='starter-04';
const makeOwnership=()=>{
 const refresh=slice(island,'  async function refreshOwnership(','  function islandControls(');
 const startup=slice(island,"  onStatus({state:'ready',catalogProperties:",'  return api;');
 const showHome=slice(island,'  const showHomeAllowed=','  function changeHomeFloor(');
 const requests=[],applied=[],teleports=[];
 const h=new Function('requests','applied','teleports','defer','propertyId',`
 let now=100000;const Date={now:()=>now};
 const apiBase='';let disposed=false,ownershipKnown=false,ownedPropertyIds=new Set(),lastOwnershipFetch=0,ownershipFetching=false,ownershipRefreshQueued=false;
 const renderer={setOwnership:p=>applied.push(p)};
 const fetch=(path,opts)=>{const d=defer();requests.push({path,opts,d});return d.promise;};
 let approach=true;
 async function teleportToProperty(id){teleports.push(id);if(!approach)return false;void refreshOwnership(true);return true;}
 const onStatus=()=>{},catalog={properties:[]},manifest={lots:[]};
 ${refresh}
 ${showHome}
 async function start(requestedLot){${startup}}
 return {start,refresh:refreshOwnership,showHomeAllowed,setNow:v=>now=v,noApproach:()=>approach=false,dispose:()=>disposed=true,state:()=>({ownershipKnown,ownershipFetching,ownershipRefreshQueued})};
 `)(requests,applied,teleports,defer,propertyId);
 return{...h,requests,applied,teleports};
};
for(const [label,requested,noApproach] of [['ordinary',null,false],['deep-link',{propertyId},false],['unavailable approach',{propertyId},true]]){
 test('ownership '+label,async()=>{
 const h=makeOwnership();if(noApproach)h.noApproach();await h.start(requested);
 assert.equal(h.requests.length,1,label+' one initial public ownership GET');
 assert.equal(h.requests[0].path,'/api/estates/ownership');
 assert.equal(h.requests[0].opts.cache,'no-store');
 assert.deepEqual(h.teleports,requested?[propertyId]:[],label+' retains exact requested property');
 assert.equal(h.showHomeAllowed(propertyId),false,'unknown ownership is fail-closed');
 h.requests[0].d.resolve(response({properties:[{propertyId,owner}]}));await flush();
 assert.equal(h.requests.length,1,label+' no queued redundant public read');
 assert.equal(h.showHomeAllowed(propertyId),false,'real owned record does not allow show-home tour');
 assert.equal(h.showHomeAllowed('starter-03'),true,'ordinary public unowned tour is still available after authoritative response');
 assert.deepEqual(h.applied,[[{propertyId,owner}]]);
 });
}
test('failed initial ownership read recovers on ordinary cadence and late disposed response is ignored',async()=>{
 const h=makeOwnership();await h.start({propertyId});h.requests[0].d.resolve(response({},false));await flush();
 assert.equal(h.showHomeAllowed(propertyId),false);assert.equal(h.state().ownershipKnown,false);assert.equal(h.state().ownershipFetching,false);
 assert.equal(h.requests.length,1,'no immediate queued retry after failed initial deep-link read');
 h.setNow(129999);await h.refresh();assert.equal(h.requests.length,1,'no per-frame failed-read retry');
 h.setNow(130000);const retry=h.refresh();assert.equal(h.requests.length,2,'normal 30s cadence retries failed public read');
 h.requests[1].d.resolve(response({properties:[{propertyId,owner}]}));await retry;
 assert.equal(h.state().ownershipKnown,true);assert.equal(h.showHomeAllowed(propertyId),false);assert.equal(h.showHomeAllowed('starter-03'),true);
 h.setNow(160000);const late=h.refresh();h.dispose();h.requests[2].d.resolve(response({properties:[]}));await late;
 assert.equal(h.showHomeAllowed(propertyId),false,'disposed late response cannot erase verified owner');
});
const makeSettlement=()=>{
 const logic=slice(builder,'  function parentFor(','  // ---- live sync');
 const startup=slice(builder,'    if (!started) {','    ensureListener(');
 const requests=[],rendered=[];let zoneLoads=0;
 const Group=class{constructor(){this.children=[];this.position={set:(...p)=>this.origin=p};}add(o){this.children.push(o);}};
 const h=new Function('requests','rendered','defer','Group','onZones',`
 let now=100000;const Date={now:()=>now};const apiBase='';let catalog=null,started=false,lastWorld=0;
 const data=new Map(),groups=new Map(),layouts=new Map();
 const THREE={Group},factory={build:piece=>({piece,position:{set(){}},rotation:{},userData:{}}),disposeGroup(){}},isBillboardPiece=()=>false,applyBillboardGraphic=()=>{},disposeBillboardGraphics=()=>{};
 const islandRoot={add:g=>rendered.push(g)},interiorRoot=islandRoot;
 const key=(p,z)=>p+'|'+z,pieceById=id=>catalog?.pieces.find(p=>p.id===id)||null;
 const fetch=(path,opts)=>{const d=defer();requests.push({path,opts,d});return d.promise;};
 const refreshOwners=()=>{},loadZoneOrigins=onZones;
 ${logic}
 function tick(){${startup}}
 return {tick,loadCatalog,setNow:v=>now=v,groups,data};
 `)(requests,rendered,defer,Group,()=>++zoneLoads);
 return{...h,requests,rendered,get zoneLoads(){return zoneLoads;}};
};
const catalog={pieces:[{id:'bench'}]};
const world={lots:[{propertyId,origin:[3,6],revision:1,items:[{id:'yard-1',pieceId:'bench',x:1,y:0,z:2}]}]};
for(const order of ['catalog-first','world-first']){
 test('settlement startup '+order,async()=>{
 const h=makeSettlement();h.tick();const c=h.requests.find(r=>r.path.endsWith('/catalog')),w=h.requests.find(r=>r.path.endsWith('/world'));
 assert(c&&w);assert.equal(h.requests.length,2);
 if(order==='catalog-first'){c.d.resolve(response(catalog));await flush();assert.equal(h.rendered.length,0);w.d.resolve(response(world));}
 else{w.d.resolve(response(world));await flush();assert.equal(h.rendered.length,0,'world is retained until actual catalog resolves');assert.equal(h.data.size,1);c.d.resolve(response(catalog));}
 await flush();assert.equal(h.requests.length,2,order+' one catalog and one world startup GET');assert.equal(h.zoneLoads,1);
 assert.equal(h.rendered.length,1);assert.equal(h.groups.get(propertyId+'|yard').children[0].userData.itemId,'yard-1');
 assert.deepEqual(h.groups.get(propertyId+'|yard').origin,[3,.02,6]);
 });
}
test('failed initial settlement world read preserves normal retry',async()=>{
 const h=makeSettlement();h.tick();const c=h.requests.find(r=>r.path.endsWith('/catalog')),w=h.requests.find(r=>r.path.endsWith('/world'));
 c.d.resolve(response(catalog));w.d.resolve(response({},false));await flush();
 assert.equal(h.requests.length,2,'failed initial world read does not reissue immediately');assert.equal(h.rendered.length,0);
 h.setNow(160000);h.tick();assert.equal(h.requests.length,2,'existing strict 60s cadence retained');
 h.setNow(160001);h.tick();assert.equal(h.requests.length,3);assert(h.requests[2].path.endsWith('/world'));
 h.requests[2].d.resolve(response(world));await flush();assert.equal(h.rendered.length,1,'ordinary retry recovers actual zone');
});
test('unavailable catalog cannot render unknown pieces',async()=>{
 const h=makeSettlement();h.tick();h.requests.find(r=>r.path.endsWith('/catalog')).d.resolve(response({},false));h.requests.find(r=>r.path.endsWith('/world')).d.resolve(response(world));await flush();
 assert.equal(h.requests.length,2,'failed catalog does not trigger duplicate world fetch');assert.equal(h.rendered.length,0,'missing catalog cannot render unknown pieces');assert.equal(h.data.size,1,'world snapshot remains available');assert.equal(h.zoneLoads,1);
 // The pre-existing owner-gated Build Mode invokes loadCatalog again. Test
 // that actual read method here, without fabricating an owner or granting access.
 const retry=h.loadCatalog();assert.equal(h.requests.length,3);assert(h.requests[2].path.endsWith('/catalog'));
 h.requests[2].d.resolve(response(catalog));await retry;assert.equal(h.rendered.length,1,'stored world renders when catalog read later succeeds');
});
