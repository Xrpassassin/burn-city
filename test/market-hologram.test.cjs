'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketHologram,normalizeCandles}=require('../server/market-hologram');
const {MARKET_ASSETS}=require('../server/wallet-city-refresh');
const {W}=require('./wallet-city-synthetic.cjs');
const step=300000, t=1796618400000;
const raw={success:true,vs_currency:'XRP',interval_seconds:300,inverted:false,ohlc:[
 [t-2*step,2,4,1,3,5],[t-step,3,3,3,3,0],[t,3,6,2,4,10]
]};
test('shared price views aggregate genuine XRP OHLC, preserve zero-volume bars and leave missing buckets blank',()=>{
 const x=normalizeCandles(raw,t+8);
 assert.equal(x.last_close,4);assert.equal(x.latest_bucket,t);assert.equal(x.last_trade_bucket,t);
 assert.deepEqual(x.series.hour.bars.slice(-4),[null,...raw.ohlc]);assert.equal(x.series.hour.bars.length,12);
 assert.deepEqual(x.series.day.bars.at(-1),[t-11*step,2,6,1,4,15]);assert.equal(x.series.day.bars.length,24);
 assert.equal(x.series.week.bars.length,7);
 assert.throws(()=>normalizeCandles({...raw,vs_currency:'USD'},t),/chart_shape/);
 assert.throws(()=>normalizeCandles({...raw,ohlc:[...raw.ohlc,raw.ohlc[1]]},t),/chart_bar/);
 assert.throws(()=>normalizeCandles({...raw,ohlc:[[t,1,2,.1,3,3]]},t),/chart_bar/);
});
test('quotes allow only public city issues, coalesce fetches, refresh on schedule, and label cached fallback',async()=>{
 const [issuer,currency]=MARKET_ASSETS.BURN;let calls=0,now=t,fail=false;
 const read=createMarketHologram({env:{},now:()=>now,publicNodes:()=>[{key:W(1)+'-DEM',name:'Demo'}],request:async(u,op)=>{
  calls++;assert.equal(new URL(u).origin,'https://api.xrpl.to');assert.equal(op.prio,'nft');assert.equal(op.redirect,'error');
  assert.equal(new URL(u).searchParams.get('vs_currency'),'XRP');
  if(fail)throw Error('rate limited');return new Response(JSON.stringify(raw));
 }});
 assert.equal((await read(W(2),'NIL'))[0],404);assert.equal((await read('https://untrusted.example','BIN'))[0],400);assert.equal(calls,0);
 const [a,b]=await Promise.all([read(issuer,currency),read(issuer,currency)]);
 assert.equal(a[0],200);assert.deepEqual(a,b);assert.equal(a[1].issuer,issuer);assert.equal(a[1].stale,false);assert.equal(calls,1);
 now+=600001;fail=true;assert.equal((await read(issuer,currency))[1].stale,true);assert.equal(calls,2);
 assert.equal((await read(issuer,currency))[1].stale,true);assert.equal(calls,2);
 assert.equal((await read(W(1),'DEM'))[0],503);
 now+=86400000;assert.equal((await read(issuer,currency))[0],503);
});

const {createNativeMarketHologram,normalizeNativeCandles}=require('../server/native-market-hologram');
test('native USD windows preserve missing candles and normalize provider order',()=>{
 const at=Date.UTC(2026,11,9,20,10),t=at/1000;
 const window=normalizeNativeCandles([[t,2,4,3,4,1],[t-600,2,4,4,3,2]],300,12,at);
 assert.equal(window.bars.length,12);
 assert.deepEqual(window.bars.slice(-3),[[at-600000,4,4,2,3,2],null,[at,3,4,2,4,1]]);
 assert.throws(()=>normalizeNativeCandles([[t,2,4,3,4,1],[t,2,4,3,4,1]],300,12,at),/duplicate/);
 assert.throws(()=>normalizeNativeCandles([[t,4,4,3,4,1]],300,12,at),/chart_bar/);
});
test('native chart only requests allowed products, coalesces requests and falls back to stale data',async()=>{
 let at=Date.UTC(2026,11,9,20,10), down=false;
 const urls=[];
 const read=createNativeMarketHologram({env:{},now:()=>at,fetcher:async href=>{
  const u=new URL(href);urls.push(u);
  assert.equal(u.origin,'https://api.exchange.coinbase.com');
  if(down)return new Response('',{status:429});
  const step=Number(u.searchParams.get('granularity')), t=Math.floor(at/1000/step)*step;
  assert.ok(u.searchParams.get('start'));assert.ok(u.searchParams.get('end'));
  return Response.json([[t,2,4,3,4,1]]);
 }});
 assert.equal((await read('constructor'))[0],404);
 const checks=await Promise.all(Array.from({length:100},()=>read('solana')));
 assert.equal(urls.length,3);
 assert.ok(checks.every(([s,b])=>s===200&&b.quote==='USD'&&b.city==='solana'&&b.name==='SOL'&&b.series.week.bars.length===7));
 assert.ok(urls.every(u=>u.pathname==='/products/SOL-USD/candles'));
 assert.equal((await read('sui'))[1].name,'SUI');
 assert.equal((await read('xrpl'))[1].name,'XRP');
 down=true;at+=660000;
 const [status,stale]=await read('solana');
 assert.equal(status,200);assert.equal(stale.stale,true);assert.equal(stale.last_close,4);
 const off=createNativeMarketHologram({env:{MARKET_HOLOGRAM:'0'},fetcher:()=>assert.fail('disabled chart fetched')});
 assert.equal((await off('sui'))[0],404);
});
