'use strict';
// Read-only off-server job. Each completed window is an atomic private checkpoint.
const fs=require('node:fs'),path=require('node:path');
const {capture}=require('./backfill-window.cjs');
const {MARKET_ASSETS,rpc,HOSTS,safeTip}=require('../../server/wallet-city-refresh');
const {asUnits,textUnits}=require('../../server/wallet-city-expansion');
const name=/^wc-(\d+)-(\d+)\.json$/;
const receipt=/^[a-f0-9]{64}$/i;
const MAX_WINDOWS=32, LIMIT=30, MAX_FILE=1024*1024;
function read(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{const s=fs.fstatSync(fd);if(!s.isFile()||s.size>MAX_FILE)throw Error('Invalid checkpoint');return JSON.parse(fs.readFileSync(fd,'utf8'));}
 finally{fs.closeSync(fd);}
}
function checkpoint(file,data){
 const bytes=JSON.stringify(data)+'\n';
 if(Buffer.byteLength(bytes)>MAX_FILE)throw Error('Checkpoint too large');
 const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
 try{const fd=fs.openSync(tmp,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.linkSync(tmp,file);}
 finally{fs.unlinkSync(tmp);}
}
function windows(dir,token,asset){
 const found=fs.readdirSync(dir).filter(f=>name.test(f));
 if(found.length>MAX_WINDOWS)throw Error('Checkpoint limit reached');
 return found.map(file=>{
  const [,a,b]=file.match(name),d=read(path.join(dir,file));
  if(d.token!==token||d.issuer!==asset[0]||d.currency!==asset[1]||d.first!==Number(a)||d.last!==Number(b)||
   !receipt.test(d.ledger_hash)||d.first<1||d.last<d.first||!Array.isArray(d.burns)||!Array.isArray(d.swaps)||
   d.pool_history_complete!==true||d.issuer_history_complete!==true&&d.issuer_status!=='not_blackholed')throw Error('Invalid or partial checkpoint');
  return d;
 }).sort((a,b)=>a.first-b.first).map((d,i,all)=>{
  if(i&&d.first!==all[i-1].last+1)throw Error('Checkpoint gap or overlap');
  return d;
 });
}
const drops=s=>{
 const m=typeof s==='string'&&/^(\d{1,18})(?:\.(\d{1,6}))?$/.exec(s);
 return m?BigInt(m[1])*1000000n+BigInt((m[2]||'').padEnd(6,'0')):null;
};
const xrp=n=>{
 const a=n<0n?-n:n,tail=String(a%1000000n).padStart(6,'0').replace(/0+$/,'');
 return (n<0n?'-':'')+String(a/1000000n)+(tail?'.'+tail:'');
};
function summarize(token,frames){
 const sellers=new Map(),burners=new Map(),seen=new Set(),used=new Set();
 for(const f of frames){
  for(const r of f.swaps){
   const q=drops(r.xrp);
   if(!receipt.test(r.hash)||seen.has(r.hash.toUpperCase())||q===null||!['Buy','Sell'].includes(r.side))continue;
   seen.add(r.hash.toUpperCase());
   const row=sellers.get(r.wallet)||{wallet:r.wallet,bought:0n,sold:0n,count:0};
   if(r.side==='Buy'){row.bought+=q;}
   else{row.sold+=q;row.count++;row.receipt=r.hash;row.ledger=r.ledger;}
   sellers.set(r.wallet,row);
  }
  for(const r of f.burns){
   const n=asUnits(r.amount);
   if(!receipt.test(r.receipt)||used.has(r.receipt.toUpperCase())||!n||n<0n)continue;
   used.add(r.receipt.toUpperCase());
   const v=burners.get(r.wallet)||{wallet:r.wallet,amount:0n,count:0};
   v.amount+=n;v.count++;v.receipt=r.receipt;v.ledger=r.ledger;burners.set(r.wallet,v);
  }
 }
 const order=(a,b)=>a.val===b.val?a.wallet.localeCompare(b.wallet):a.val>b.val?-1:1;
 const b=[...burners.values()].map(r=>({...r,val:r.amount})).sort(order);
 const s=[...sellers.values()].filter(r=>r.count>0).map(r=>({...r,val:r.sold-r.bought})).sort(order);
 const first=frames[0],last=frames.at(-1);
 return {kind:'wallet-city-history-v1',token,issuer:first.issuer,currency:first.currency,first:first.first,last:last.last,
  windows:frames.length,issuer_windows:frames.filter(f=>f.issuer_history_complete).length,
  pool_accounts:[...new Set(frames.map(f=>f.pool))],swaps:seen.size,burn_receipts:used.size,
  observed_sellers:s.length,observed_burners:b.length,
  sellers:s.slice(0,LIMIT).map(({val,bought,sold,...v})=>({...v,net_xrp:xrp(val),bought_xrp:xrp(bought),sold_xrp:xrp(sold)})),
  burners:b.slice(0,LIMIT).map(({val,amount,...v})=>({...v,amount:textUnits(amount)}))};
}
async function advance({token,dir,lower,upper,step=400,get,captureWindow=capture}){
 const asset=Object.hasOwn(MARKET_ASSETS,token)?MARKET_ASSETS[token]:null;
 if(!asset||!Number.isSafeInteger(lower)||!Number.isSafeInteger(upper)||lower<1||upper<lower||upper-lower>=12000||
   !Number.isSafeInteger(step)||step<1||step>1200)throw Error('Invalid bounded range or token');
 const dest=path.join(dir,token);fs.mkdirSync(dest,{recursive:true,mode:0o700});
 if(!fs.lstatSync(dest).isDirectory())throw Error('Private directory required');
 const old=windows(dest,token,asset);
 if(old.length&&old[0].first!==lower)throw Error('Checkpoint belongs to a different range');
 const first=old.length?old.at(-1).last+1:lower;
 if(first>upper)return {done:true,summary:summarize(token,old)};
 if(old.length===MAX_WINDOWS)throw Error('Checkpoint limit reached');
 let last=Math.min(upper,first+step-1);
 // A provider page cap never silently advances the cursor. Retry smaller windows.
 for(let i=0;i<3;i++){
  const f=await captureWindow(token,first,last,{get});
  if(f.pool_history_complete&&(f.issuer_history_complete||f.issuer_status==='not_blackholed')){
   checkpoint(path.join(dest,'wc-'+first+'-'+last+'.json'),f);
   return {done:last===upper,summary:summarize(token,[...old,f])};
  }
  if(last===first)break;
  last=first+Math.floor((last-first)/2);
 }
 return {done:false,blocked_at:first,summary:old.length?summarize(token,old):null};
}
async function run(){
 const [token,lower,upper,dir,step]=process.argv.slice(2);
 if(!dir||!path.isAbsolute(dir)||dir===process.cwd())throw Error('Usage: node scripts/wallet-city/backfill-batch.cjs TOKEN FIRST LAST ABS_PRIVATE_DIR [STEP]');
 const signal=AbortSignal.timeout(75000),host=HOSTS[0],get=(m,p)=>rpc(m,p,host,signal);
 const tip=safeTip(await get('ledger',{ledger_index:'validated'}));
 if(Number(upper)>tip.index)throw Error('Window exceeds validated head');
 const r=await advance({token,dir,lower:Number(lower),upper:Number(upper),step:step?Number(step):400,get});
 if(r.summary){
  const file=path.join(dir,token,'history-summary.json'),tmp=file+'.'+process.pid+'.tmp';
  checkpoint(tmp,r.summary);
  try{fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 }
 console.log(JSON.stringify({token,done:r.done,blocked_at:r.blocked_at??null,first:r.summary?.first,last:r.summary?.last,
  swaps:r.summary?.swaps,burn_receipts:r.summary?.burn_receipts,issuer_windows:r.summary?.issuer_windows,
  observed_sellers:r.summary?.observed_sellers,observed_burners:r.summary?.observed_burners}));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={advance,summarize};
