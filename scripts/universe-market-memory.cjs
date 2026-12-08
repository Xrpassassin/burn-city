'use strict';
// Isolated heap regression for both warm catalogs under sustained preview reads.
const assert=require('node:assert/strict');
const { createUniverseMarket }=require('../server/universe-market');
if(!global.gc)throw Error('Run with node --expose-gc');
const cfg={sui:{network:'sui-network',gas:'0x2::sui::SUI'},solana:{network:'solana',gas:'So11111111111111111111111111111111111111112'}};
const fixtures=Object.fromEntries(Object.entries(cfg).map(([chain,{network,gas}])=>{
 const rows=Array.from({length:60},(_,i)=>({id:chain+'-project-'+i,name:chain+' project '+i,symbol:'MC'+i,market_cap:40000000-i*10000,circulating_supply:1000000,current_price:40-i*.01}));rows.push({id:chain,name:chain,symbol:chain,market_cap:8e9,circulating_supply:2e9,current_price:4});
 const tokens=rows.map((r,i)=>{const a=i===60?gas:chain==='sui'?'0x'+(i+100).toString(16)+'::demo::COIN':String.fromCharCode(65+i%24)+String.fromCharCode(65+Math.floor(i/24))+'1'.repeat(30);
  return {id:network+'_'+a,type:'token',attributes:{address:a,coingecko_coin_id:r.id}};});
 const data=rows.slice(0,60).map((_,i)=>({attributes:{address:'fixture-'+i,reserve_in_usd:1e6-i*1500,volume_usd:{h24:80000+i*105}},
  relationships:{base_token:{data:{id:tokens[i].id}},quote_token:{data:{id:tokens[60].id}}}}));
 return [chain,{rows,page:{data,included:tokens}}];
}));
const sample=()=>{global.gc();return process.memoryUsage();};
let now=1000;
const fetcher=async u=>{
 const x=new URL(u), chain=x.pathname.includes('sui-network')||x.searchParams.get('ids')?.startsWith('sui')?'sui':'solana', f=fixtures[chain];
 return Response.json(x.pathname.startsWith('/api/v2')?f.page:f.rows);
};
(async()=>{
 // Warm up Node's lazy fetch/Response globals before taking the baseline.
 await Response.json({}).arrayBuffer();
 const reader=createUniverseMarket({now:()=>now,fetcher,poolPages:1});
 const baseline=sample();
 let serializedBytes=0;
 for(let round=0;round<30;round++){
  const reads=await Promise.all(Array.from({length:200},(_,i)=>reader(i%2?'solana':'sui')));
  for(const [status,body] of reads) {assert.equal(status,200);assert.equal(body.projects.length,50);}
  serializedBytes=Buffer.byteLength(JSON.stringify(reads[0][1]))+Buffer.byteLength(JSON.stringify(reads[1][1]));
  now+=6*60_000;
 }
 const after=sample(), retained=after.heapUsed-baseline.heapUsed;
 assert.ok(serializedBytes<=256*1024);
 assert.ok(retained<4*1024*1024,'refreshes retained more than 4 MiB of heap');
 console.log(JSON.stringify({reads:6000,cachedJsonBytes:serializedBytes,heapBeforeBytes:baseline.heapUsed,heapAfterBytes:after.heapUsed,rssBeforeBytes:baseline.rss,rssAfterBytes:after.rss}));
})().catch(e=>{console.error(e);process.exitCode=1;});
