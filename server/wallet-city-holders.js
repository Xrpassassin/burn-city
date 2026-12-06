'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {isValidClassicAddress}=require('xrpl');
const {MARKET_ASSETS:CATALOG,rpc,safeTip,HOSTS,enabled}=require('./wallet-city-refresh');
const PAGE=40, INTERVAL=6*3600000, MAX_PAGES=100, EPOCH=946684800;
const decimal=/^\d{1,96}(?:\.\d{1,96})?(?:e[+-]?\d{1,3})?$/i;
const validBalance=v=>typeof v==='string'&&decimal.test(v)&&+v>0&&Number.isFinite(+v);
// Exact ordering for adjacent XRPL decimals that round to the same JS Number.
function decimalKey(s){
 const [m,e]=s.toLowerCase().split('e'),[a,b='']=m.split('.');
 const d=(a+b).replace(/^0+/,'');
 return [Number(e||0)+d.length-b.length,d.replace(/0+$/,'')];
}
function ranked(entries){
 const rows=Array.from(entries,([address,balance])=>({address,balance,key:decimalKey(balance)}));
 rows.sort((a,b)=>b.key[0]-a.key[0]||(a.key[1]===b.key[1]?a.address.localeCompare(b.address):a.key[1]>b.key[1]?-1:1));
 return rows.map(({address,balance},i)=>({address,balance,rank:i+1}));
}
async function scanHolders(asset,tip,host,signal,{query=rpc,maxPages=MAX_PAGES}={}){
 const [issuer,currency]=asset;
 const p={account:issuer,ledger_hash:tip.hash,limit:400};
 const accounts=new Map(),markers=new Set();
 for(let i=0;i<maxPages;i++){
  signal.throwIfAborted();
  const r=await query('account_lines',p,host,signal);
  if(r.validated!==true||r.ledger_index!==tip.index||r.ledger_hash?.toUpperCase()!==tip.hash||r.account!==issuer||!Array.isArray(r.lines)||r.lines.length>400)throw Error('holder_page');
  for(const line of r.lines){
   if(line?.currency!==currency)continue;
   const balance=typeof line.balance==='string'&&line.balance.startsWith('-')?line.balance.slice(1):'';
   if(!validBalance(balance))continue;
   if(!isValidClassicAddress(line.account)||accounts.has(line.account))throw Error('holder_line');
   accounts.set(line.account,balance);
  }
  if(r.marker===undefined||r.marker===null)return {ledger:tip.index,hash:tip.hash,as_of:new Date((tip.time+EPOCH)*1000).toISOString(),rows:ranked(accounts)};
  const marker=JSON.stringify(r.marker);
  if(!marker||marker.length>1024||markers.has(marker))throw Error('holder_marker');
  markers.add(marker);p.marker=r.marker;
 }
 throw Error('holder_page_limit');
}
async function load(file,asset){
 try{
  const handle=await fs.open(file,require('node:fs').constants.O_RDONLY|require('node:fs').constants.O_NOFOLLOW|require('node:fs').constants.O_NONBLOCK);
  let v;
  try{const stat=await handle.stat();if(!stat.isFile()||stat.size>6*1024*1024)return null;v=JSON.parse(await handle.readFile('utf8'));}
  finally{await handle.close();}
  if(v.issuer!==asset[0]||v.currency!==asset[1]||!Number.isSafeInteger(v.ledger)||v.ledger<1||!(/^[A-F0-9]{64}$/).test(v.hash)||
    !Number.isFinite(Date.parse(v.as_of))||Date.parse(v.as_of)>Date.now()+60000||!Array.isArray(v.rows)||v.rows.length>MAX_PAGES*400||
    !v.rows.every((r,i)=>r?.rank===i+1&&isValidClassicAddress(r.address)&&validBalance(r.balance)))return null;
  return v;
 }catch{return null;}
}
async function publish(file,value){
 const dir=path.dirname(file);
 await fs.mkdir(dir,{recursive:true,mode:0o700});
 if(!(await fs.lstat(dir)).isDirectory())throw Error('holder_dir');
 const temporary=path.join(dir,'.holder-'+randomUUID());
 try{await fs.writeFile(temporary,JSON.stringify(value),{mode:0o600,flag:'wx'});await fs.rename(temporary,file);}
 finally{await fs.unlink(temporary).catch(()=>{});}
}
function createHolders({env,dir,catalog=CATALOG,query=rpc,logger=console}){
 const snapshots=new Map();
 const active=()=>enabled(env)&&env.WALLET_CITY_HOLDERS!=='0';
 let stopped=false,timer,ongoing;
 const file=name=>path.join(dir,'private','holders',name+'.json');
 function read(params){
  const market=params.get('market'),rawPage=params.get('page')??'0',q=params.get('q')??'';
  if(!Object.hasOwn(catalog,market)||!/^(?:0|[1-9]\d{0,3})$/.test(rawPage)||!(/^[a-z0-9]{0,35}$/i).test(q))return [400,{error:'invalid_holder_query'}];
  const v=snapshots.get(market);
  if(!active()||!v)return [503,{error:'holder_snapshot_unavailable'}];
  // A page from a newer snapshot can shift rows; tell the client to begin again.
  const pin=params.get('ledger');
  if(pin!==null&&pin!==String(v.ledger))return [409,{error:'holder_snapshot_changed'}];
  const offset=Number(rawPage)*PAGE;
  const matches=q?v.rows.filter(r=>r.address.toLowerCase().includes(q.toLowerCase())):v.rows;
  return [200,{market,issuer:v.issuer,currency:v.currency,ledger:v.ledger,hash:v.hash,as_of:v.as_of,total:v.rows.length,matches:matches.length,
   page:Number(rawPage),next:offset+PAGE<matches.length,rows:matches.slice(offset,offset+PAGE)}];
 }
 async function run(){
  const names=Object.keys(catalog);
  for(const name of names){
   if(snapshots.has(name))continue;
   const saved=await load(file(name),catalog[name]);if(saved&&!stopped)snapshots.set(name,saved);
  }
  const due=names.filter(n=>Date.now()-Date.parse(snapshots.get(n)?.as_of||0)>INTERVAL*.9||!snapshots.has(n));
  if(!due.length||stopped)return;
  const deadline=AbortSignal.timeout(360000);
  let tip;
  for(const host of HOSTS){try{tip=safeTip(await query('ledger',{ledger_index:'validated'},host,deadline));break;}catch{}}
  if(!tip)return;
  for(const name of due){
   if(stopped||deadline.aborted||!active())break;
   const asset=catalog[name];
   let saved=false;
   for(const host of HOSTS){
    try{
     const result=await scanHolders(asset,tip,host,AbortSignal.any([deadline,AbortSignal.timeout(35000)]),{query});
     if(stopped||!active()||result.ledger<=(snapshots.get(name)?.ledger||0))break;
     const value={issuer:asset[0],currency:asset[1],...result};
     await publish(file(name),value);
     snapshots.set(name,value);saved=true;break;
    }catch{}
   }
   if(saved)logger.info('[wallet-city] holder index '+name+' at ledger '+tip.index+' ('+snapshots.get(name).rows.length+')');
   else logger.warn('[wallet-city] holder index not updated for '+name+'; keeping last complete snapshot');
  }
 }
 function refresh(){
  if(stopped||!active())return Promise.resolve();
  return ongoing??=run().finally(()=>{ongoing=null;});
 }
 function schedule(delay){
  timer=setTimeout(async()=>{try{await refresh();}catch{logger.warn('[wallet-city] holder refresh unavailable');}finally{if(!stopped&&active())schedule(INTERVAL);}},delay);
  timer.unref?.();
 }
 if(active())schedule(75_000);
 return {read,refresh,markets:()=>active()?Object.keys(catalog):[],stop(){stopped=true;clearTimeout(timer);}};
}
module.exports={CATALOG,scanHolders,createHolders};
