'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'beach-invariant-'));process.env.DATA_DIR=temp;process.env.ECO_NO_WS='1';process.env.MEMES_PROMOTE='0';
test.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
const Eco=require('./eco'),Launchpad=require('./launchpad');
const {publishedBeachInvariants}=require('./beach-city-invariants');
const {buildBeachCityInvariants,certifyPreEstateBeachPlacement,certifyContinuousStaticSegment}=require('../client/js/beach-city-invariants.mjs');
const {rawCityGeography,layoutVersion,buildFightLayout}=require('../client/js/city-layout-core.mjs');
const {XRPL_LAUNCHPAD_CENTER,XRPL_SKATEPARK}=require('../client/js/city-fixed-geography.mjs');
const {beachLakeFrame,buildBeachLayout,clearBeachPedestrianSegment}=require('../client/js/beach-layout-core.mjs');
const parse=name=>{const s=fs.readFileSync(path.join(__dirname,'../client',name),'utf8');return JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1));};
const eco=parse('data.js'),lp=parse('launchpad.js');
const id=c=>JSON.stringify([c.x,c.z,c.r,c.h]);
test('reads independent exact published server snapshots, no raw mutable live or client data',()=>{
 assert.deepEqual(Eco.publishedLayoutSnapshot(),eco);assert.deepEqual(Launchpad.publishedLayoutSnapshot(),lp);
 const first=Eco.publishedLayoutSnapshot();first.nodes[0].name='not authoritative';assert.notEqual(Eco.publishedLayoutSnapshot().nodes[0].name,first.nodes[0].name);
 const x=publishedBeachInvariants('xrpl');const {invariantDigest,...partial}=x;assert.match(invariantDigest,/^[0-9a-f]{64}$/);assert.deepEqual(partial,buildBeachCityInvariants(eco,lp));assert.equal(publishedBeachInvariants('xrpl').invariantDigest,invariantDigest);assert.equal(x.authority,false);assert.ok(x.missing.includes('current-server-vehicle-occupancy'));
 assert.equal(publishedBeachInvariants('sol'),null);assert.equal(publishedBeachInvariants('sui'),null);assert.equal(publishedBeachInvariants(undefined),null);
});
test('raw default district, avenues, lake, launchpad and mine geometry are derived independently of bucketed combat layout',()=>{
 const input=structuredClone(eco),frame=rawCityGeography(input),x=buildBeachCityInvariants(input,lp);
 assert.ok(frame&&x&&x.mine&&x.nodes.length===28&&x.roads.length===37);assert.ok(x.roads.some(s=>s.ave===2));
 assert.deepEqual(x.launchpadCenter,XRPL_LAUNCHPAD_CENTER);assert.deepEqual(x.park,{x:XRPL_SKATEPARK.x,z:XRPL_SKATEPARK.z,hx:XRPL_SKATEPARK.hx,hz:XRPL_SKATEPARK.hz});
 const lake=beachLakeFrame(frame.nodes.filter(n=>!n.promoted),[XRPL_LAUNCHPAD_CENTER],.35);assert.deepEqual(x.lake.lakeC,lake.lakeC);assert.equal(x.lake.k0,lake.k0);
 const fight=buildFightLayout(input);assert.notEqual(fight.nodes[0].distR,frame.nodes[0].distR);assert.notEqual(fight.streets.length,frame.streets.length);
 assert.deepEqual(input,eco,'derive from snapshot without mutating served data');
 const next=structuredClone(eco);const n=next.nodes.find(n=>n.name==='IMM');n.tvl=30000;assert.equal(layoutVersion(next.nodes,next.pools),layoutVersion(eco.nodes,eco.pools),'small same-bucket shift');assert.notDeepEqual(rawCityGeography(next).nodes.map(n=>n.w),frame.nodes.map(n=>n.w),'raw geography sees the exact published value');
});
test('independent tier blocker inventories include exact tower, launchpad, mine reservations and deterministic buildings; never grant authority',()=>{
 const x=buildBeachCityInvariants(eco,lp),union=new Set(x.knownUnion.map(id));
 for(const [tier,v] of Object.entries(x.tierKnown)){
  assert.ok(v.fixed.length>28&&v.mineReservations.length>0);assert.ok(v.known.length>=v.fixed.length);
  assert.deepEqual(v.known.slice(0,v.fixed.length),v.fixed);assert.ok(v.known.every(c=>union.has(id(c))));
  const known=new Set(v.known.map(id));assert.ok(x.common.every(c=>known.has(id(c))),tier);
 }
 assert.ok(x.tierKnown.high.known.length>x.tierKnown.low.known.length);assert.ok(x.tierKnown.highMobile.known.length>x.tierKnown.medium.known.length);assert.equal(x.authority,false);
 assert.deepEqual(x.missing,['post-estate-colliders','current-server-vehicle-occupancy']);
 const modified=structuredClone(lp);modified.lots=Array.from({length:6},(_,i)=>({ticker:'TEST'+i,key:'synthetic'+i}));modified.graduated=[];
 const lots=buildBeachCityInvariants(eco,modified);assert.equal(lots.tierKnown.low.lotCount,4);assert.equal(lots.tierKnown.low.launchpadRadius,24);assert.equal(lots.tierKnown.medium.lotCount,6);assert.equal(lots.tierKnown.high.launchpadRadius,28);assert.deepEqual(lots.mine,x.mine,'mine uses full fixed launchpad keepout, not tier-specific lot cap');assert.equal(lots.authority,false);
});
test('missing, malformed, duplicate and non-XRPL inputs fail closed; no client occupancy argument',()=>{
 for(const v of [null,{nodes:[],pools:[]},{nodes:eco.nodes,pools:null},{nodes:[...eco.nodes,{...eco.nodes[0]}],pools:eco.pools}])assert.equal(buildBeachCityInvariants(v,lp),null);
 const bad=structuredClone(eco);bad.nodes[0].tvl=NaN;assert.equal(buildBeachCityInvariants(bad,lp),null);
 const malformedTop=structuredClone(eco);malformedTop.nodes[0].top=[null];assert.equal(buildBeachCityInvariants(malformedTop,lp),null);
 assert.equal(buildBeachCityInvariants(eco,{lots:[null],graduated:[]}),null);assert.equal(buildBeachCityInvariants(eco,null),null);assert.equal(buildBeachCityInvariants(eco,{lots:null,graduated:[]}),null);assert.equal(buildBeachCityInvariants(eco,lp,{room:'sol'}),null);
 assert.equal(buildBeachCityInvariants(eco,lp,{room:'xrpl',colliders:[],occupancy:[]}).authority,false);
});

test('published readers match actual in-process served live/static buffers and reject unserved mutable warm data',()=>{
 const serve=(module)=>{let body='';const ok=module.serve({headers:{},method:'GET'},{writeHead(){},end(v){body=v;}});assert.ok(ok);return JSON.parse(body.slice(body.indexOf('{'),body.lastIndexOf('}')+1));};
 Eco._boot();const published=serve(Eco);assert.deepEqual(Eco.publishedLayoutSnapshot(),published);const held=Eco.data().nodes[0].tvl;Eco.data().nodes[0].tvl=held+12345;
 assert.notEqual(Eco.data().nodes[0].tvl,Eco.publishedLayoutSnapshot().nodes[0].tvl);assert.deepEqual(Eco.publishedLayoutSnapshot(),published);Eco.data().nodes[0].tvl=held;
 Launchpad._boot();assert.deepEqual(Launchpad.publishedLayoutSnapshot(),serve(Launchpad));
 process.env.LAUNCHPAD_LIVE='0';assert.deepEqual(Launchpad.publishedLayoutSnapshot(),lp);delete process.env.LAUNCHPAD_LIVE;
});

test('minimum common and maximum union with conservative authored late envelopes agree, otherwise no certified placement',()=>{
 const x=buildBeachCityInvariants(eco,lp),frame=rawCityGeography(eco),inputs={nodes:frame.nodes.filter(n=>!n.promoted),avoid:[XRPL_LAUNCHPAD_CENTER],lakePref:.35};
 const args={...inputs,common:x.common,knownUnion:x.knownUnion,envelopes:x.preEstateEnvelopes};
 const cert=certifyPreEstateBeachPlacement(args);assert.deepEqual(cert,x.preEstatePlacement);assert.equal(x.version,3);assert.equal(cert.authority,false);assert.equal(cert.scope,'pre-estate-static-placement');assert.ok(x.displayVehicles.parkedClear&&x.displayVehicles.arrivalClear);assert.equal(cert.geometry.hwJoin,'IMG');assert.equal(cert.geometry.route.length,37);assert.equal(cert.lanes.length,3);assert.ok(cert.lanes.every(l=>l.clearance.waterNormalizedSlack>0&&l.clearance.islandNormalizedSlack>0&&l.clearance.circleClearance>0));assert.equal(cert.upperCount,x.knownUnion.length+x.preEstateEnvelopes.length);assert.equal(cert.lowerCount,x.common.length);assert.equal(x.preEstateEnvelopes.length,15);
 for(const [name,t] of Object.entries(x.tierKnown)){
  const l=buildBeachLayout({...inputs,colliders:t.known});
  assert.deepEqual(l.origin,cert.geometry.origin,name);assert.deepEqual(l.junction,cert.geometry.junction,name);assert.deepEqual(l.roadO,cert.geometry.roadO,name);
 }
 // A possible new collider around the original lane can no longer certify the same search choice.
 const c={x:cert.geometry.origin.x,z:cert.geometry.origin.z,r:3,searchR:3};
 assert.equal(certifyPreEstateBeachPlacement({...args,envelopes:[...args.envelopes,c]}),null);
 assert.equal(certifyPreEstateBeachPlacement({...args,envelopes:[]}),null);
 assert.equal(certifyPreEstateBeachPlacement({...args,common:[...args.common,{x:0,z:0,r:99,h:1}]}),null);
 assert.equal(certifyPreEstateBeachPlacement({...args,envelopes:[{...c,searchR:2}]}),null);
 // Proven default static geometry does not authorize a segment with unknown
 // occupancy, a parked car in the lane, out-of-corridor/water or monorail.
 const upper=x.knownUnion.concat(x.preEstateEnvelopes.map(c=>({x:c.x,z:c.z,r:c.searchR})));
 const g=buildBeachLayout({...inputs,colliders:upper}),p=(u,v)=>({x:g.origin.x+u*g.side.x+v*g.dir.x,z:g.origin.z+u*g.side.z+v*g.dir.z});
 const a=p(0,10),b=p(0,24),car=p(0,16);
 assert.equal(clearBeachPedestrianSegment(g,upper,undefined,a,b),false);
 assert.equal(clearBeachPedestrianSegment(g,upper,[{...car,r:2}],a,b),false);
 assert.equal(clearBeachPedestrianSegment(g,upper,[],a,p(0,200)),false);
 assert.equal(clearBeachPedestrianSegment(g,upper,[],a,{x:0,z:0}),false);
 assert.equal(clearBeachPedestrianSegment(g,upper,[],a,b),true,'geometry-only test of known clear hypothetical occupancy');
 assert.ok(certifyContinuousStaticSegment(g,upper,a,b));
 const shortA=p(0,10),shortB=p(0,10.6),grazer=p(.429,10.15); // between samples, nearly tangent to .42m body + .01m collider
 assert.ok(clearBeachPedestrianSegment(g,[{...grazer,r:.01}],[],shortA,shortB),'legacy samples miss the grazing circle');
 assert.equal(certifyContinuousStaticSegment(g,[{...grazer,r:.01}],shortA,shortB),null,'continuous proof refuses the grazing circle');
 assert.equal(certifyContinuousStaticSegment(g,upper,a,p(0,200)),null);

 assert.equal(x.authority,false,'the caller cannot supply real occupancy to the audit');
});
