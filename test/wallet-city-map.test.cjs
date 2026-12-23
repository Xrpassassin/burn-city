'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {syntheticReport,W,MARKER}=require('./wallet-city-synthetic.cjs');
// The real BURN City layout data (client/data.js), positioned like the City places towers: the test
// gives each node a position from its index, since the map only needs "the same x/z as the tower".
function cityAnchors(){
  const window={};new Function('window',fs.readFileSync(path.join(__dirname,'../client/data.js'),'utf8'))(window);
  return window.ECO.nodes.filter(n=>n.key&&n.key.includes('-')).map((n,i)=>({key:n.key,name:n.name,x:100+i*37.5,z:-60+i*11.25,w:5,r:30,h:40}));
}
test('districts anchor at the exact tower coordinates for the same issuer+currency, never by symbol',async()=>{
  const {cityGraph,anchorFor}=await import('../client/js/wallet-city-core.mjs');
  const anchors=cityAnchors(),report=syntheticReport();
  const g=cityGraph(report,{anchors});
  const burn=anchors.find(a=>a.name==='BURN'),imm=anchors.find(a=>a.name==='IMM'),img=anchors.find(a=>a.name==='IMG');
  const d=Object.fromEntries(g.districts.map(x=>[x.market,x]));
  assert.equal(d.BURN.anchored,true);assert.equal(d.BURN.x,burn.x);assert.equal(d.BURN.z,burn.z);
  assert.equal(d.IMM.x,imm.x);assert.equal(d.IMM.z,imm.z);
  assert.ok(img,'IMG tower exists in the city data');
  assert.equal(d.IMG.anchored,false,'a market called IMG without issuer pins is not placed at the IMG tower');
  assert.ok(Math.hypot(d.IMG.x-img.x,d.IMG.z-img.z)>100);
  // Issuer-role leader + same name is enough; the name alone is not.
  const only={markets:{IMG:{leaders:[{key:img.key.split('-')[0],role:'Issuer'}]}},edges:[]};
  assert.equal(anchorFor(only,'IMG',anchors),img);
  assert.equal(anchorFor({markets:{IMG:{leaders:[{key:W(9),role:'Issuer'}]}}},'IMG',anchors),null);
});
test('buildings avoid blocked land, each wallet is one address with one building per district',async()=>{
  const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
  const anchors=cityAnchors(),report=syntheticReport();
  const blocked=(x,z)=>Math.abs(x-Math.round(x/20)*20)<4;   // fake roads every 20 m
  const g=cityGraph(report,{anchors,isFree:(x,z,r)=>!blocked(x,z)&&Math.abs(x-Math.round(x/20)*20)>=r+1});
  assert.ok(g.sites.length>=6);
  for(const s of g.sites){assert.ok(Math.abs(s.x-Math.round(s.x/20)*20)>=s.size+1,'off the fake road');}
  for(let i=0;i<g.sites.length;i++)for(let j=i+1;j<g.sites.length;j++){const a=g.sites[i],b=g.sites[j];assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>a.size+b.size,'no overlap');}
  const bravo=g.sites.filter(s=>s.key===W(2));
  assert.deepEqual(bravo.map(s=>s.market).sort(),['BURN','IMM']);
  assert.ok(bravo.every(s=>s.shared));assert.equal(g.wallets.get(W(2)).markets.length,2);
  assert.equal(g.sites.find(s=>s.key===W(1)).shared,false);
  // The routes of one district start and end at that district's buildings.
  const r=g.routes.find(x=>x.market==='IMM');assert.equal(r.fromSite,W(2)+'@IMM');
  // Nothing free anywhere: wallets are listed, never drawn on a road.
  assert.equal(cityGraph(report,{anchors,isFree:()=>false}).sites.length,0);
});
test('routes: direction, kinds, per-asset width, time, receipts, freshness and honest notes',async()=>{
  const {cityGraph,traceWallet,routeNote,marketFreshness,ROUTE_KINDS}=await import('../client/js/wallet-city-core.mjs');
  const report=syntheticReport(),g=cityGraph(report,{anchors:cityAnchors()});
  const xrp=g.routes.filter(r=>r.kind==='xrp'),tok=g.routes.find(r=>r.kind==='token'&&r.market==='BURN'),act=g.routes.find(r=>r.kind==='activation'&&r.market==='BURN');
  assert.equal(xrp.length,2);assert.equal(xrp[0].from,W(1));assert.equal(xrp[0].to,W(2));
  assert.ok(xrp[0].width>xrp[1].width,'250.5 XRP is wider than 12 XRP');
  assert.equal(tok.unit,'BURN');assert.equal(tok.width,.54,'largest of its own asset, not compared with XRP');
  assert.equal(g.routes.find(r=>r.market==='IMM').width,.54);
  assert.equal(act.width,.1);assert.equal(act.label,'Activation (first funding)');
  assert.equal(xrp[0].time,'2026-12-05T17:10:00.000Z');assert.match(xrp[0].receipt,/^https:\/\/xrpscan\.com\/tx\/[0-9A-F]{64}$/);
  assert.equal(marketFreshness(report,'BURN').state,'refreshed');assert.equal(marketFreshness(report,'IMM').state,'retained');
  assert.equal(marketFreshness(report,'IMG').state,'historical');
  assert.equal(xrp[0].fresh,'refreshed');assert.equal(g.routes.find(r=>r.market==='IMG').fresh,'historical');
  assert.match(routeNote('activation'),/not prove/);
  for(const k of ['xrp','token','activation','liquidity'])assert.doesNotMatch(ROUTE_KINDS[k].name+' '+routeNote(k).replace(/Not (verified as )?(a trade, )?sale proceeds, profit or a cash-out\.|Not a trade, sale or profit\./,''),/\b(sale|profit|cash-?out)\b/i);
  const t=traceWallet(g,W(1));
  assert.ok(t.wallets.has(W(7)),'follows outgoing money downstream (1→3→7)');assert.ok(!t.wallets.has(W(6))||t.routes.size>3);
  const f=cityGraph(report,{anchors:cityAnchors(),focus:'IMM'});
  assert.ok(f.routes.every(r=>r.market==='IMM'));assert.ok(f.sites.every(s=>s.market==='IMM'));
  assert.equal(f.wallets.get(W(2)).markets.length,2,'still marked shared under a token filter');
  assert.ok(!JSON.stringify(f.districts).includes(MARKER));
});
test('client modules carry no report data or allowlist, and the world never touches presence',async()=>{
  const dir=path.join(__dirname,'../client/js');
  for(const f of ['wallet-city-core.mjs','wallet-city-world.mjs','wallet-city-view.mjs','wallet-city-entry.mjs']){
    const src=fs.readFileSync(path.join(dir,f),'utf8');
    assert.doesNotMatch(src,/r[1-9A-HJ-NP-Za-km-z]{24,34}/,f+' has no hard-coded address');
    assert.doesNotMatch(src,/localStorage\.setItem|sessionStorage|NET\.|me\.set|__cityMsg|WebSocket/,f+' never persists or broadcasts');
  }
  const world=fs.readFileSync(path.join(dir,'wallet-city-world.mjs'),'utf8');
  assert.match(world,/compileAsync/);assert.match(world,/InstancedMesh/);assert.doesNotMatch(world,/PointLight|SpotLight|new THREE\.\w*Light/);
  assert.match(world,/restoreAmm\(\)/);
});
test('one low XRP-hub portal serves both directions across districts; tracing stops at the exchange',async()=>{
  const {cityGraph,exchangeFlows,traceWallet}=await import('../client/js/wallet-city-core.mjs');
  const report=syntheticReport(),x=W(9);
  report.exchanges={[x]:'Verified Exchange'};
  const edge=(market,source,destination,h)=>({market,source,destination,kind:'XRP transfer',amount:'5',unit:'XRP',receipt:'https://xrpscan.com/tx/'+h.repeat(64)});
  report.edges.push(edge('BURN',W(1),x,'E'),edge('IMM',W(1),x,'E'),edge('IMM',x,W(6),'F'));
  const hub={x:45,z:93,w:8};
  const g=cityGraph(report,{anchors:cityAnchors(),exchangeHub:hub});
  const portals=g.sites.filter(s=>s.key===x);
  assert.equal(portals.length,1);assert.equal(portals[0].h,17);assert.equal(portals[0].market,'Exchanges');
  assert.ok(Math.hypot(portals[0].x-hub.x,portals[0].z-hub.z)<65);
  assert.equal(g.routes.filter(r=>r.toSite===portals[0].id).length,2);
  const {inbound,outbound}=exchangeFlows(g.routes,x);
  assert.equal(inbound.length,1);assert.equal(outbound.length,1);
  assert.ok(!traceWallet(g,W(1)).routes.has(outbound[0].id));
  assert.ok(traceWallet(g,x).routes.has(outbound[0].id));
});
test('verified burn records place wallets at their existing token district with distinct crown tiers',async()=>{
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const r=syntheticReport();r.ledger_index=220;r.markets.BURN.burn_scope={quote:{ledger:220,xrp_per_token:'1'},burners:[{wallet:W(8),amount:'100'},{wallet:W(1),amount:'40'},{wallet:W(2),amount:'1'}]};
 r.markets.BURN.graveyard={ledger:220,wallets:[{wallet:W(9)}]};
 const g=cityGraph(r,{anchors:cityAnchors(),focus:'BURN'});
 const site=k=>g.sites.find(s=>s.key===k&&s.market==='BURN');
 assert.ok(site(W(8)).h>site(W(1)).h&&site(W(1)).h>site(W(2)).h);
 assert.ok(site(W(9)).soldOut&&site(W(9)).h<site(W(2)).h);
 assert.equal(site(W(8)).soldOut,false);
 const tier=k=>g.sites.find(s=>s.key===k&&s.market==='BURN')?.burnTier;
 assert.equal(tier(W(8)),3);assert.equal(tier(W(1)),2);assert.equal(tier(W(2)),1);
 assert.ok(g.districts.find(s=>s.market==='BURN').anchored);
});
test('known XRPL pool gets one floating machine across its two token districts',async()=>{
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const r=syntheticReport(),p=W(26);
 r.markets.BURN.pair_scope={pool:p,quote_name:'IMM'};
 r.markets.IMM.pair_scope={pool:p,quote_name:'BURN'};
 const g=cityGraph(r,{anchors:cityAnchors()});
 const machines=g.sites.filter(s=>s.role==='pool');
 assert.equal(machines.length,1);assert.equal(machines[0].key,p);assert.equal(machines[0].h,16);
 assert.deepEqual(g.wallets.get(p).markets,['BURN','IMM']);
 assert.equal(g.routes.some(t=>t.from===p||t.to===p),false,'a machine does not imply a trade');
});

test('ghost towers scale with XRP value, not sale proceeds; no quote for a stale or mismatched ledger',async()=>{
 const {exitAppearance}=await import('../client/js/wallet-city-core.mjs');
 const at=Date.parse('2026-12-07T08:00:00Z'), time=new Date(at).toISOString();
 const quote={ledger:20,xrp_per_token:'1.25'};
 const smaller=exitAppearance({token:'20',xrp:'5000'},quote,20,time,at);
 const bigger=exitAppearance({token:'200',xrp:'1'},quote,20,time,at);
 assert.equal(smaller.xrp,25);
 assert.equal(bigger.xrp,250);
 assert.ok(bigger.height>smaller.height);
 assert.equal(exitAppearance({token:'200'},quote,21,time,at).height,0);
 assert.equal(exitAppearance({token:'200'},quote,20,time,at+86400001).height,0);
 assert.equal(exitAppearance({ghost_xrp:'4.1'},null,99,time,at).xrp,4.1);
});

test('verified burn monuments remain solid even when the same wallet also has a verified sell-out',async()=>{
 const {cityGraph}=await import('../client/js/wallet-city-core.mjs');
 const report=syntheticReport(),market=report.markets.BURN;
 const now=new Date().toISOString();
 report.ledger_index=220;
 const quote={ledger:220,xrp_per_token:'1'};
 market.burn_scope={quote,burners:[{wallet:W(1),amount:'1'},{wallet:W(2),amount:'100'}]};
 market.graveyard={ledger:220,as_of:now,quote,wallets:[1,2,3].map(n=>({wallet:W(n),token:'45'}))};
 const g=cityGraph(report,{anchors:cityAnchors(),focus:'BURN'});
 const site=n=>g.sites.find(s=>s.market==='BURN'&&s.key===W(n));
 for(const n of [1,2]){assert.equal(site(n).soldOut,true);assert.equal(site(n).sinkhole,false);assert.ok(site(n).ghostHeight>0);}
 assert.equal(site(3).sinkhole,true);
 assert.ok(site(2).h>site(1).h&&site(1).h>site(3).h);
});

test('exchange receipts are exact, independent of drawn arrows, and exclude conflicting or inferred movements',async()=>{
 const {exchangeReceipts}=await import('../client/js/wallet-city-core.mjs');
 const key=W(7),ex={[key]:'Exchange'};
 const movement=(h,source,destination,amount,more={})=>({market:'BURN',source,destination,amount,kind:'XRP transfer',
  unit:'XRP',receipt:'https://xrpscan.com/tx/'+h.repeat(64),...more});
 const incoming=movement('a',W(1),key,'0.100001',{detail:'Validated 2026-12-08T00:00:00Z · destination tag 0'});
 const index=exchangeReceipts([incoming,{...incoming,market:'IMM',receipt:incoming.receipt.slice(0,-64)+'A'.repeat(64)},
  movement('b',W(2),key,'0.2'),movement('c',key,W(3),'1.000001'),
  movement('d',W(3),key,'90',{kind:'Proceeds traced'}),
  movement('e',W(3),key,'9'),movement('E',W(3),key,'8'),
  movement('f',W(4),key,'1',{receipt:'https://other.test/tx/f'}),
  movement('1',W(4),key,'2',{unit:'IMM'})],ex);
 const group=index.groups.get(key);
 assert.equal(index.conflicts,1);assert.equal(group.into,'0.300001');assert.equal(group.out,'1.000001');
 assert.deepEqual(group.inbound.map(r=>r.hash),['A'.repeat(64),'B'.repeat(64)]);
 assert.deepEqual([...group.inbound[0].markets],['BURN','IMM']);assert.equal(group.inbound[0].tag,0);
 assert.equal(group.outbound[0].to,W(3));
});
