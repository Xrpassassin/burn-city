import assert from 'node:assert/strict';
import {MINE_TRIP,mineCityEnabled,minePortalEnabled,validPose,canLaunchMine,tripFor,readTrip,mineReturnURL,takeCityTrip} from './city-return.mjs';
const pose={pos:[104,0,5],yaw:.4,pitch:-.12,zoom:6.5,fp:false},ticket='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',now=1780000000000;
const state={preview:true,ready:true,xrpl:true,mode:'explore',grounded:true,passive:true,blocked:false,safeGround:true,pose};
assert.ok(validPose(pose));assert.ok(canLaunchMine(state));
for(const [k,v] of Object.entries({preview:false,ready:false,xrpl:false,mode:'fly',grounded:false,passive:false,blocked:true,safeGround:false,pose:null}))assert.equal(canLaunchMine({...state,[k]:v}),false,k);
for(const pos of [[Infinity,0,0],['104',0,5],[0,-1,0],[901,0,0],[0,401,0],[0,0,0,0]])assert.ok(!validPose({...pose,pos}));
assert.ok(!validPose({...pose,pitch:8}));assert.ok(!validPose({...pose,zoom:0}));assert.ok(!validPose({...pose,fp:'true'}));
const href='https://city.test/game/?mine=1&mode=explore&pos=4,5,0&view=preview&from=starline&railglow=1';
const entry=tripFor(href,pose,ticket,now);
assert.ok(entry);assert.ok(!tripFor(href.replace('mine=1','mine=0'),pose,ticket,now));
const data=new Map([[MINE_TRIP,JSON.stringify(entry)]]);
const store={getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
assert.deepEqual(readTrip(store,ticket,now),entry);
const direct=mineReturnURL('https://city.test/game/mine/',store,now);
assert.equal(direct,'https://city.test/game/?mode=explore');assert.ok(data.has(MINE_TRIP));
const ret=mineReturnURL('https://city.test/game/mine/?trip='+ticket,store,now);
const u=new URL(ret);assert.equal(u.origin,'https://city.test');assert.equal(u.pathname,'/game/');assert.equal(u.searchParams.get('railglow'),'1');assert.equal(u.searchParams.get('city'),'xrpl');assert.equal(u.searchParams.get('mineReturn'),ticket);
for(const k of ['mode','pos','view','from'])assert.equal(u.searchParams.has(k),false);
assert.equal(readTrip(store,ticket,now+12*3600000+1),null);assert.equal(readTrip(store,ticket,now-1),null);
assert.equal(takeCityTrip(store,'?mine=1&city=xrpl&mineReturn='+ticket+'&pos=0,0,0',now),null);assert.ok(data.has(MINE_TRIP));
assert.deepEqual(takeCityTrip(store,u.search,now),pose);assert.equal(takeCityTrip(store,u.search,now),null);
for(const bad of [{...entry,query:'//evil.test/?mine=1&mineReturn='+ticket},{...entry,query:'?mine=1&city=sol&mineReturn='+ticket},{...entry,query:'?mine=1&city=xrpl&from=starline&mineReturn='+ticket},{...entry,pose:{...pose,pos:[1e10,0,0]}}]){
 data.set(MINE_TRIP,JSON.stringify(bad));assert.equal(readTrip(store,ticket,now),null);
}
assert.equal(readTrip({getItem(){throw Error('storage blocked')}},ticket,now),null);
console.log('Mine launcher: guarded local pose, same-origin route, direct practice, finite one-use return and invalid storage passed.');
const {createBurnCityExperienceRegistry}=await import('../js/experience-registry.mjs');
assert.equal(createBurnCityExperienceRegistry().get('ember-mine'),null);
const reg=createBurnCityExperienceRegistry({launchers:{'ember-mine':()=>({navigating:true})}});
assert.equal(reg.get('ember-mine').available,true);
assert.equal((await reg.enter('ember-mine')).result.navigating,true);

for(const query of ['', '?city=xrpl', '?mine=1&mineportal=1']){assert.ok(mineCityEnabled(query));assert.ok(minePortalEnabled(query));}
for(const query of ['?mine=0','?mine=0&mineportal=1','?mine=unknown','?city=solana','?city=sui&mine=1&mineportal=1','?planetary=1','?city=base&mine=1']){assert.equal(mineCityEnabled(query),false,query);assert.equal(minePortalEnabled(query),false,query);}
assert.ok(mineCityEnabled('?mineportal=0'));assert.equal(minePortalEnabled('?mineportal=0'),false);
for(const flag of ['', '&mineportal=0']){
 const normal=tripFor('https://city.test/game/?q=low'+flag,pose,ticket,now);assert.ok(normal);
 data.set(MINE_TRIP,JSON.stringify(normal));const returnURL=new URL(mineReturnURL('https://city.test/game/mine/?trip='+ticket,store,now));
 assert.equal(returnURL.searchParams.has('mine'),false);assert.equal(returnURL.searchParams.get('mineportal'),flag?'0':null);
 assert.deepEqual(takeCityTrip(store,returnURL.search,now),pose);assert.equal(takeCityTrip(store,returnURL.search,now),null);
}
for(const q of ['mine=0','city=solana','city=sui&mine=1','planetary=1'])assert.equal(tripFor('https://city.test/?'+q,pose,ticket,now),null);

// An explicit visual rollback binds to the origin trip; a forged mine URL
// cannot override the stored city query or consume its checkpoint.
const visualTrip=tripFor('https://city.test/game/?stone=0&pickaxe=1&hubfit=0&mode=explore',pose,ticket,now);
data.set(MINE_TRIP,JSON.stringify(visualTrip));
const visualReturn=new URL(mineReturnURL('https://city.test/game/mine/?trip='+ticket+'&stone=1&pickaxe=0',store,now));
assert.equal(visualReturn.searchParams.get('stone'),'0');assert.equal(visualReturn.searchParams.get('pickaxe'),'1');assert.equal(visualReturn.searchParams.get('hubfit'),'0');
assert.deepEqual(takeCityTrip(store,visualReturn.search,now),pose);assert.equal(takeCityTrip(store,visualReturn.search,now),null);
data.set(MINE_TRIP,JSON.stringify(visualTrip));
const standaloneRollback=new URL(mineReturnURL('https://city.test/game/mine/?stone=0&pickaxe=0&hubfit=0&city=sui&mode=fly&wallet=fake',store,now));
assert.equal(standaloneRollback.href,'https://city.test/game/?mode=explore&stone=0&pickaxe=0&hubfit=0');assert.ok(data.has(MINE_TRIP));
