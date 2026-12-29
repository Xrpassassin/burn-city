import test from 'node:test';
import assert from 'node:assert/strict';
import {RETURN_KEY,CITY_RETURN_KEY,HISTORY_KEY,golfCityEnabled,golfLaunchUrl,cityReturnFrom,commitCityReturn,takeGolfCityReturn,prepareGolfLaunch,hasGolfHistoryMarker,clearGolfHistoryMarker,takeGolfHistoryReturn,resumeCachedGolfOrigin} from './return.mjs';
const base='https://site.test/burn-city/',geo={m:'explore',p:[12,0,59],c:[14,4,66],yaw:.7,pitch:-.3,zoom:8.2};
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('menu eligibility follows actual enabled scene, not an unavailable or unknown request',()=>{
 assert.equal(golfCityEnabled('?golf=1','xrpl'),true);
 assert.equal(golfCityEnabled('?golf=1&city=xrpl','xrpl'),true);
 assert.equal(golfCityEnabled('?golf=1&city=solana','solana'),true);
 assert.equal(golfCityEnabled('?golf=1&city=sui&planetary=1','sui'),true);
 for(const [q,actual] of [['?golf=1&city=solana','xrpl'],['?golf=1&city=sui','solana'],['?golf=1&city=unknown','unknown'],['?golf=1&planetary=1','xrpl'],['?round=1&city=sui','sui']])
  assert.equal(golfCityEnabled(q,actual),false);
});
test('city menu forwards only explicit supported practice previews; bare remains one hole',()=>{
 assert.equal(golfLaunchUrl(base+'?golf=1&city=solana'),base+'golf/');
 assert.equal(golfLaunchUrl(base+'index.html?golf=1&round=1&debug=1&city=sui&citysrv=other&wallet=secret&mode=explore'),base+'golf/?round=1&debug=1');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=0&courseart=0&compact=0&swing=1&debug'),base+'golf/?swing=1&courseart=0&compact=0&debug=1');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=4&city=xrpl'),base+'golf/?round=4');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=3'),base+'golf/');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=yes&swing=noise&compact=abc'),base+'golf/');
});
test('new city-specific tickets preserve same city and preview through a one-use return',()=>{
 for(const city of ['xrpl','solana','sui']){
  const storage=memory();
  storage.setItem(RETURN_KEY,JSON.stringify({href:base+'?golf=1&round=1&city='+city+'&q=low&mode=explore&pos=0%2C0%2C0&arrival=starline&from=starline&game=chicken-run#old',pose:geo,city}));
  const target=commitCityReturn(storage,base),url=new URL(target);
  assert.equal(url.searchParams.get('city'),city);assert.equal(url.searchParams.get('round'),'1');assert.equal(url.searchParams.get('golfReturn'),'1');assert.equal(url.searchParams.get('q'),'low');
  for(const k of ['mode','pos','arrival','from','game'])assert.equal(url.searchParams.has(k),false);
  assert.equal(url.hash,'');assert.equal(storage.getItem(RETURN_KEY),null);assert.equal(storage.getItem('bc_ret'),null);
  assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,city),geo);assert.equal(storage.getItem(CITY_RETURN_KEY),null);assert.equal(takeGolfCityReturn(storage,url.searchParams,city),null);
 }
});
test('disabled/mismatched planet, forged route, malformed pose and stale marker discard safely',()=>{
 const storage=memory(),href=base+'?golf=1&city=solana&round=1';
 storage.setItem(RETURN_KEY,JSON.stringify({href,pose:geo,city:'solana'}));
 const target=commitCityReturn(storage,base);
 assert.equal(takeGolfCityReturn(storage,new URL(target).searchParams,'xrpl'),null);assert.equal(storage.getItem(CITY_RETURN_KEY),null);
 for(const record of [{href,pose:geo}, {href,pose:geo,city:'sui'},{href:'https://elsewhere.test/?golf=1',pose:geo,city:'xrpl'},{href:'https://site.test/other/?golf=1',pose:geo,city:'xrpl'},{href,pose:{...geo,p:[1,'0',3]},city:'solana'}]){
  storage.setItem(RETURN_KEY,JSON.stringify(record));assert.deepEqual(cityReturnFrom(storage,base),{href:base+'?golf=1',pose:null});
 }
 storage.setItem(CITY_RETURN_KEY,JSON.stringify({city:'solana',pose:geo}));assert.equal(takeGolfCityReturn(storage,'?golf=1&city=solana','solana'),null);assert.equal(storage.getItem(CITY_RETURN_KEY),null);
});

const tripA='a1111111-1111-4111-8111-111111111111',tripB='b2222222-2222-4222-8222-222222222222';
const prepare=(city,trip,state=null)=>prepareGolfLaunch(base+'?golf=1&round=1&city='+city+'&mode=explore&pos=0,0,0&arrival=starline&game=chicken-run',geo,city,state,trip);
test('trip-bound launch marks only its original history entry and preserves unrelated history state',()=>{
 const a=prepare('solana',tripA,{other:'keep'});
 assert.ok(a);assert.deepEqual(a.historyState.other,'keep');assert.equal(a.historyState[HISTORY_KEY].trip,tripA);
 assert.equal(new URL(a.target).searchParams.get('golfTrip'),tripA);assert.equal(new URL(a.target).searchParams.get('round'),'1');
 for(const k of ['mode','pos','arrival','game'])assert.equal(new URL(a.originHref).searchParams.has(k),false);
 assert.equal(a.record.href,a.originHref);assert.equal(hasGolfHistoryMarker(a.historyState),true);
 assert.deepEqual(clearGolfHistoryMarker(a.historyState),{other:'keep'});
 assert.equal(clearGolfHistoryMarker(prepare('sui',tripB).historyState),null);
 assert.equal(prepare('solana','bad'),null);
});
test('a reload of the bound golf URL can exit once; another standalone URL or tab cannot borrow its trip',()=>{
 const a=prepare('solana',tripA),b=prepare('sui',tripB),tabA=memory(),tabB=memory();
 tabA.setItem(RETURN_KEY,JSON.stringify(a.record));tabB.setItem(RETURN_KEY,JSON.stringify(b.record));
 // A legitimate reload uses exactly the same game URL and tab storage.
 assert.deepEqual(cityReturnFrom(tabA,base,a.target).pose,geo);
 assert.equal(cityReturnFrom(tabA,base,b.target).pose,null);
 for(const wrong of [base+'golf/?round=1',b.target,'https://elsewhere.test/golf/?golfTrip='+tripA,base+'other/?golfTrip='+tripA]){
  assert.equal(commitCityReturn(tabA,base,wrong),base+'?golf=1');assert.equal(JSON.parse(tabA.getItem(RETURN_KEY)).trip,tripA);
 }
 const target=commitCityReturn(tabA,base,a.target);assert.equal(new URL(target).searchParams.get('golfReturn'),tripA);
 assert.equal(tabA.getItem(RETURN_KEY),null);assert.deepEqual(takeGolfCityReturn(tabA,new URL(target).searchParams,'solana'),geo);
 assert.equal(takeGolfCityReturn(tabA,new URL(target).searchParams,'solana'),null);
 assert.equal(JSON.parse(tabB.getItem(RETURN_KEY)).trip,tripB);
 const wrongCity=commitCityReturn(tabB,base,b.target);assert.equal(takeGolfCityReturn(tabB,new URL(wrongCity).searchParams,'xrpl'),null);assert.equal(tabB.getItem(CITY_RETURN_KEY),null);
});
test('fresh Back consumes exactly the marked origin; stale, wrong-city, wrong marker and second use cannot replay',()=>{
 const a=prepare('solana',tripA),b=prepare('sui',tripB),store=memory(),put=()=>store.setItem(RETURN_KEY,JSON.stringify(a.record));
 put();assert.equal(takeGolfHistoryReturn(store,b.originHref,b.historyState,'sui',true),null);assert.equal(JSON.parse(store.getItem(RETURN_KEY)).trip,tripA);
 assert.deepEqual(takeGolfHistoryReturn(store,a.originHref,a.historyState,'solana',true),{city:'solana',pose:geo,trip:tripA});
 assert.equal(takeGolfHistoryReturn(store,a.originHref,a.historyState,'solana',true),null);
 put();assert.equal(takeGolfHistoryReturn(store,a.originHref,a.historyState,'xrpl',true),null);assert.equal(store.getItem(RETURN_KEY),null);
 put();assert.equal(takeGolfHistoryReturn(store,a.originHref+'&different=1',a.historyState,'solana',true),null);assert.equal(store.getItem(RETURN_KEY),null);
 put();assert.equal(takeGolfHistoryReturn(store,a.originHref,a.historyState,'solana',false),null);assert.equal(store.getItem(RETURN_KEY),null);
});
test('BFCache Back redirects only its original entry through fresh enabled-city validation',()=>{
 const a=prepare('sui',tripA),store=memory(),put=()=>store.setItem(RETURN_KEY,JSON.stringify(a.record));
 put();const target=resumeCachedGolfOrigin(store,a.originHref,a.historyState,'sui');assert.equal(new URL(target).searchParams.get('golfReturn'),tripA);
 assert.equal(resumeCachedGolfOrigin(store,a.originHref,a.historyState,'sui'),null);
 assert.equal(takeGolfCityReturn(store,new URL(target).searchParams,'xrpl'),null);assert.equal(store.getItem(CITY_RETURN_KEY),null);
 put();const valid=resumeCachedGolfOrigin(store,a.originHref,a.historyState,'sui');
 assert.deepEqual(takeGolfCityReturn(store,new URL(valid).searchParams,'sui'),geo);
 assert.equal(takeGolfCityReturn(store,new URL(valid).searchParams,'sui'),null);
});

test('four-hole launch and one-use City return preserve explicit preview and real pose',()=>{
 const storage=memory(),a=prepareGolfLaunch(base+'?golf=1&round=4&q=low',geo,'xrpl',null,tripA);
 assert.ok(a);assert.equal(new URL(a.target).searchParams.get('round'),'4');assert.equal(new URL(a.target).searchParams.get('golfTrip'),tripA);
 storage.setItem(RETURN_KEY,JSON.stringify(a.record));
 const target=commitCityReturn(storage,base,a.target),url=new URL(target);assert.equal(url.searchParams.get('round'),'4');
 assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,'xrpl'),geo);assert.equal(takeGolfCityReturn(storage,url.searchParams,'xrpl'),null);
});

test('five-hole launch and one-use City return preserve explicit preview and real pose',()=>{
 const storage=memory(),a=prepareGolfLaunch(base+'?golf=1&round=5&q=low',geo,'xrpl',null,tripA);
 assert.ok(a);assert.equal(new URL(a.target).searchParams.get('round'),'5');assert.equal(new URL(a.target).searchParams.get('golfTrip'),tripA);
 storage.setItem(RETURN_KEY,JSON.stringify(a.record));
 const target=commitCityReturn(storage,base,a.target),url=new URL(target);assert.equal(url.searchParams.get('round'),'5');
 assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,'xrpl'),geo);assert.equal(takeGolfCityReturn(storage,url.searchParams,'xrpl'),null);
});

test('Cypress visual rollback is independently preserved without carrying other city parameters',()=>{
 assert.equal(golfLaunchUrl(base+'?golf=1&round=5&cypressgrove=0&mode=explore'),base+'golf/?round=5&cypressgrove=0');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=5&cypressgrove=invalid'),base+'golf/?round=5');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=6'),base+'golf/?round=6');
});


test('seven-hole launch and one-use City return preserve explicit preview and real pose',()=>{
 const storage=memory(),a=prepareGolfLaunch(base+'?golf=1&round=7&q=low',geo,'xrpl',null,tripA);
 assert.ok(a);assert.equal(new URL(a.target).searchParams.get('round'),'7');assert.equal(new URL(a.target).searchParams.get('golfTrip'),tripA);
 storage.setItem(RETURN_KEY,JSON.stringify(a.record));
 const target=commitCityReturn(storage,base,a.target),url=new URL(target);assert.equal(url.searchParams.get('round'),'7');
 assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,'xrpl'),geo);assert.equal(takeGolfCityReturn(storage,url.searchParams,'xrpl'),null);
 assert.equal(golfLaunchUrl(base+'?golf=1&round=8'),base+'golf/?round=8');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=9'),base+'golf/?round=9');
 assert.equal(golfLaunchUrl(base+'?golf=1&round=10'),base+'golf/');
});

test('eight-hole City launch and format replacement retain one-use real pose without copying city flags',()=>{
 const storage=memory(),a=prepareGolfLaunch(base+'?golf=1&round=8&q=low&unrelated=1',geo,'xrpl',null,tripA);
 assert.ok(a);const game=new URL(a.target);assert.equal(game.searchParams.get('round'),'8');assert.equal(game.searchParams.get('golfTrip'),tripA);assert.equal(game.searchParams.has('q'),false);assert.equal(game.searchParams.has('unrelated'),false);
 storage.setItem(RETURN_KEY,JSON.stringify(a.record));
 const target=commitCityReturn(storage,base,game.href),url=new URL(target);assert.equal(url.searchParams.get('round'),'8');
 assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,'xrpl'),geo);assert.equal(takeGolfCityReturn(storage,url.searchParams,'xrpl'),null);
});

test('nine-hole City launch and format replacement retain one-use real pose without copying city flags',()=>{
 const storage=memory(),a=prepareGolfLaunch(base+'?golf=1&round=9&q=low&unrelated=1',geo,'xrpl',null,tripA);
 assert.ok(a);const game=new URL(a.target);assert.equal(game.searchParams.get('round'),'9');assert.equal(game.searchParams.get('golfTrip'),tripA);assert.equal(game.searchParams.has('q'),false);assert.equal(game.searchParams.has('unrelated'),false);
 storage.setItem(RETURN_KEY,JSON.stringify(a.record));
 const target=commitCityReturn(storage,base,game.href),url=new URL(target);assert.equal(url.searchParams.get('round'),'9');
 assert.deepEqual(takeGolfCityReturn(storage,url.searchParams,'xrpl'),geo);assert.equal(takeGolfCityReturn(storage,url.searchParams,'xrpl'),null);
});
