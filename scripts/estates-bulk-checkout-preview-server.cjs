'use strict';
// Localhost-only draft preview of the Estates bulk DEV checkout + holder distribution.
// Uses an isolated in-memory SQLite database and a SIMULATED ledger (no XRPL connection,
// no Xaman, no funds). Real signed Testnet settlement is proven separately by
// scripts/estates-bulk-dev-testnet.cjs. Never mount this on the live server.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {createEstateBulkDevCheckout}=require('../server/estate-bulk-dev-checkout');
const ROOT=path.join(__dirname,'..','client');
const treasury='rBURNXbJZ5g1g2F3yUTsYdHZJzzdjLp8kV',issuer='rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';
const terms={version:'bulk-dev-preview-v1',digest:'A'.repeat(64)};
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=i=>'r'+'Z'.repeat(23)+alphabet[Math.floor(i/58)%58]+alphabet[i%58];
const DEVS={qualified:addr(1),new:addr(4)};
const holders=Array.from({length:160},(_,i)=>({kind:'wallet',wallet:addr(100+i),issuer,currency:'DEV',balance:String(10000-i*7)+'.5'}));
const snapshot={issuer,currency:'DEV',ledgerIndex:9000,complete:true,rows:[
 {kind:'amm',wallet:addr(900),issuer,currency:'DEV',balance:'999999999'},
 {kind:'exchange',wallet:addr(901),issuer,currency:'DEV',balance:'500000'},...holders]};
const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE estate_property_ownership(property_id TEXT PRIMARY KEY,acct TEXT NOT NULL,purchase_tx TEXT NOT NULL UNIQUE,
 purchase_amount_drops INTEGER NOT NULL,share_units INTEGER NOT NULL,purchased_at INTEGER NOT NULL);`);
const txs=new Map();let seq=10,hashN=1;
const ledger={async request(q){
 if(q.command==='account_info')return {result:{validated:true,ledger_index:9000,account_data:{Account:q.account,Sequence:seq++}}};
 if(q.command==='tx'){const t=txs.get(String(q.transaction).toUpperCase());if(!t)throw Error('txnNotFound');return {result:t};}
 throw Error('preview ledger: unexpected '+q.command);
}};
const co=createEstateBulkDevCheckout(db,{network:'testnet',testnetRehearsal:true,treasury,requiredTerms:terms,client:ledger,
 maxPerTier:1000,holderSnapshot:async()=>snapshot,
 devReceipts:dev=>dev===DEVS.qualified?[{buyer:dev,kind:'primary',state:'settled',currency:'XRP',validated:true,hash:'D'.repeat(64),amountDrops:'75000000'}]:[]});
const devOf=k=>DEVS[k]||null;
const json=(res,code,body)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
const read=req=>new Promise((ok,bad)=>{let s='';req.on('data',c=>{s+=c;if(s.length>20000)req.destroy();});req.on('end',()=>{try{ok(s?JSON.parse(s):{});}catch(e){bad(e);}});});
const routes={
 async state(){return {devs:DEVS,holders:holders.slice(0,40).map(h=>h.wallet),amm:snapshot.rows[0].wallet,simulatedLedger:true};},
 async checkout(b){
  const dev=devOf(b.dev);if(!dev)throw Error('unknown_preview_dev');
  let distribution=null;
  if(b.mode==='top')distribution={mode:'top',top:Number(b.top)};
  if(b.mode==='selected')distribution={mode:'selected',selected:Array.isArray(b.selected)?b.selected:[]};
  const cart=await co.checkout({dev,key:'preview-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),quantity:Number(b.quantity),distribution,terms});
  const p=await co.prepare({id:cart.batchId,dev});
  return {...co.view(cart.batchId,dev),txjson:p.txjson};
 },
 async settle(b){
  const dev=devOf(b.dev);if(!dev)throw Error('unknown_preview_dev');
  const txjson=co.intent({id:b.batchId,dev});
  const hash=(hashN++).toString(16).toUpperCase().padStart(64,'E');
  txs.set(hash,{hash,ledger_index:9020,validated:true,tx_json:{...txjson,date:Math.floor(Date.now()/1000)-946684800,hash},
   meta:{TransactionResult:'tesSUCCESS',delivered_amount:txjson.Amount}});
  const s=await co.settle({id:b.batchId,dev,hash});
  const replay=await co.settle({id:b.batchId,dev,hash});
  return {...s,replayRejectedAsDuplicate:replay.replay===true&&replay.created===false,titleCount:s.titles.length};
 },
};
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json'};
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/preview-api/')){
  const fn=routes[url.pathname.slice(13)];if(!fn)return json(res,404,{error:'not_found'});
  try{return json(res,200,await fn(req.method==='POST'?await read(req):{}));}catch(e){return json(res,400,{error:e.message});}
 }
 const rel=url.pathname==='/'?'/estates-bulk-checkout-preview.html':url.pathname;
 const file=path.join(ROOT,path.normalize(rel));
 if(!file.startsWith(ROOT)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);return res.end('not found');}
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
}).listen(Number(process.env.PORT)||8097,'127.0.0.1',function(){console.log('bulk checkout preview on http://127.0.0.1:'+this.address().port);});
