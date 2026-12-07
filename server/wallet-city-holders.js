'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {isValidClassicAddress}=require('xrpl');
const {MARKET_ASSETS:CATALOG,rpc,safeTip,HOSTS,enabled}=require('./wallet-city-refresh');
const {ARCHIVE,COMMUNITY,approvedExtras,priorityKeys}=require('./wallet-city-roster');
const {asUnits}=require('./wallet-city-expansion');
const DAY=86400000, ARRIVAL_WINDOW=7*DAY;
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
function captureArrivals(value,previous){
 if(!previous?.rows||!Number.isSafeInteger(previous.ledger)||previous.ledger>=value.ledger)return value;
 const old=new Map(previous.rows.map(r=>[r.address,r]));
 const now=Date.parse(value.as_of),cut=now-ARRIVAL_WINDOW;
 const rows=value.rows.map(row=>{
  const last=old.get(row.address);
  if(!last)return {...row,appeared_at:value.as_of,appeared_ledger:value.ledger};
  const when=Date.parse(last.appeared_at);
  return Number.isFinite(when)&&when>=cut&&when<=now&&Number.isSafeInteger(last.appeared_ledger)&&last.appeared_ledger<=previous.ledger?
   {...row,appeared_at:last.appeared_at,appeared_ledger:last.appeared_ledger}:row;
 });
 return {...value,rows,compared_ledger:previous.ledger};
}
function createHolders({env,dir,catalog,query=rpc,logger=console,history=true}){
 const extra=approvedExtras(env,CATALOG);
 catalog=catalog||{...CATALOG,...extra};
 const order=[...new Set([...[...priorityKeys(extra),...COMMUNITY].filter(n=>Object.hasOwn(catalog,n)),...Object.keys(catalog)])];
 const snapshots=new Map(),older=new Map();
 const active=()=>enabled(env)&&env.WALLET_CITY_HOLDERS!=='0';
 let stopped=false,timer,ongoing;
 const file=(name,archive=false)=>path.join(dir,'private','holders',...(archive?['history']:[]),name+'.json');
 function read(params){
  const market=params.get('market'),rawPage=params.get('page')??'0',q=params.get('q')??'',view=params.get('view')??'all';
  if(view==='coverage'){
   if(!active())return [503,{error:'holder_snapshot_unavailable'}];
   return [200,{markets:order.map(market=>{
    const s=snapshots.get(market);
    return {market,holders:s?.rows.length??null,ledger:s?.ledger??null,as_of:s?.as_of??null};
   })}];
  }
  if(view==='wallet'){
   const address=params.get('address');
   if(typeof address!=='string'||!isValidClassicAddress(address))return [400,{error:'invalid_holder_query'}];
   if(!active()||!snapshots.size)return [503,{error:'holder_snapshot_unavailable'}];
   const positions=[];
   for(const [market,snapshot] of snapshots){
    const row=snapshot.rows.find(r=>r.address===address);
    if(row)positions.push({market,balance:row.balance,ledger:snapshot.ledger,as_of:snapshot.as_of});
   }
   return [200,{address,positions,indexed:snapshots.size,tracked:order.length}];
  }
  if(view==='coholdings'){
   if(market!=='CHICKEN'||!Object.hasOwn(catalog,market))return [400,{error:'invalid_holder_query'}];
   const root=snapshots.get(market);
   if(!active()||!root)return [503,{error:'holder_snapshot_unavailable'}];
   const addresses=new Set(root.rows.map(r=>r.address)), overlaps=[];
   const otherName=params.get('other');
   if(otherName!==null){
    if(otherName===market||!Object.hasOwn(catalog,otherName)||!/^(?:0|[1-9]\d{0,3})$/.test(rawPage))return [400,{error:'invalid_holder_query'}];
    const other=snapshots.get(otherName);
    if(!other)return [503,{error:'holder_snapshot_unavailable'}];
    const ledger=params.get('ledger'),baseline=params.get('baseline');
    if(ledger!==null&&ledger!==String(other.ledger)||baseline!==null&&baseline!==String(root.ledger))return [409,{error:'holder_snapshot_changed'}];
    const rows=other.rows.filter(r=>addresses.has(r.address)),offset=Number(rawPage)*PAGE;
    return [200,{market:otherName,issuer:other.issuer,currency:other.currency,ledger:other.ledger,chicken_ledger:root.ledger,
     total:rows.length,page:Number(rawPage),next:offset+PAGE<rows.length,rows:rows.slice(offset,offset+PAGE)}];
   }
   for(const [name,other] of snapshots){
    if(name===market)continue;
    const count=other.rows.reduce((n,r)=>n+Number(addresses.has(r.address)),0);
    if(count)overlaps.push({market:name,holders:count,issuer:other.issuer,currency:other.currency,ledger:other.ledger,as_of:other.as_of});
   }
   overlaps.sort((a,b)=>b.holders-a.holders||a.market.localeCompare(b.market));
   return [200,{market,total:addresses.size,ledger:root.ledger,as_of:root.as_of,indexed:snapshots.size-1,rows:overlaps.slice(0,12)}];
  }
  if(!Object.hasOwn(catalog,market)||!/^(?:0|[1-9]\d{0,3})$/.test(rawPage)||!(/^[a-z0-9]{0,35}$/i).test(q)||!['all','diamond','arrivals'].includes(view))return [400,{error:'invalid_holder_query'}];
  const v=snapshots.get(market);
  if(!active()||!v)return [503,{error:'holder_snapshot_unavailable'}];
  // A page from a newer snapshot can shift rows; tell the client to begin again.
  const pin=params.get('ledger');
  if(pin!==null&&pin!==String(v.ledger))return [409,{error:'holder_snapshot_changed'}];
  const offset=Number(rawPage)*PAGE;
  let rows=v.rows,baselineMeta={};
  if(view==='diamond'){
   const b=older.get(market);
   const age=b?(Date.parse(v.as_of)-Date.parse(b.as_of))/DAY:0;
   if(age<30||age>45)return [503,{error:'holder_history_unavailable'}];
   const archivePin=params.get('baseline');
   if(archivePin!==null&&archivePin!==String(b.ledger))return [409,{error:'holder_snapshot_changed'}];
   const prev=new Map(b.rows.map(r=>[r.address,r.balance]));
   rows=rows.flatMap(r=>{
    const previous=prev.get(r.address),a=asUnits(r.balance),b=previous&&asUnits(previous);
    return a&&b&&a*10n>=b*9n?[{...r,previous}]:[];
   });
   baselineMeta={baseline_ledger:b.ledger,baseline_as_of:b.as_of,days:Math.floor(age)};
  }
  if(view==='arrivals'){
   if(!Number.isSafeInteger(v.compared_ledger))return [503,{error:'comparison_pending'}];
   rows=rows.filter(r=>r.appeared_at).sort((a,b)=>b.appeared_ledger-a.appeared_ledger||a.rank-b.rank);
   baselineMeta={compared_ledger:v.compared_ledger,days:7};
  }
  const matches=q?rows.filter(r=>r.address.toLowerCase().includes(q.toLowerCase())):rows;
  return [200,{market,issuer:v.issuer,currency:v.currency,ledger:v.ledger,hash:v.hash,as_of:v.as_of,total:rows.length,matches:matches.length,...baselineMeta,
   page:Number(rawPage),next:offset+PAGE<matches.length,rows:matches.slice(offset,offset+PAGE)}];
 }
 async function run(){
  const names=order;
  for(const name of names){
   if(snapshots.has(name))continue;
   const saved=await load(file(name),catalog[name]);if(saved&&!stopped)snapshots.set(name,saved);
  }
  const due=names.filter(n=>Date.now()-Date.parse(snapshots.get(n)?.as_of||0)>(ARCHIVE.includes(n)?DAY:INTERVAL)*.9||!snapshots.has(n));
  if(stopped)return;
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
     const value=captureArrivals({issuer:asset[0],currency:asset[1],...result},snapshots.get(name));
     await publish(file(name),value);
     snapshots.set(name,value);saved=true;break;
    }catch{}
   }
   if(saved)logger.info('[wallet-city] holder index '+name+' at ledger '+tip.index+' ('+snapshots.get(name).rows.length+')');
   else logger.warn('[wallet-city] holder index not updated for '+name+'; keeping last complete snapshot');
  }
  if(!history||stopped||!active())return;
  for(const name of names){
   if(older.has(name))continue;
   const saved=await load(file(name,true),catalog[name]);if(saved&&!stopped)older.set(name,saved);
  }
  const oldDue=names.filter(n=>snapshots.has(n)&&(!older.has(n)||
   (Date.parse(snapshots.get(n).as_of)-Date.parse(older.get(n).as_of))/DAY>37));
  if(!oldDue.length)return;
  const ancientDeadline=AbortSignal.timeout(270000);
  let baseline;
  for(const gap of [675000,775000,575000]){
   if(stopped||ancientDeadline.aborted||tip.index<=gap)break;
   for(const host of HOSTS){
    try{
     const past=safeTip(await query('ledger',{ledger_index:tip.index-gap},host,ancientDeadline));
     const age=(tip.time-past.time)/86400;
     if(past.index===tip.index-gap&&age>=30&&age<=37){baseline=past;break;}
    }catch{}
   }
   if(baseline)break;
  }
  if(!baseline)return;
  for(const name of oldDue){
   if(stopped||ancientDeadline.aborted||!active())break;
   const asset=catalog[name];
   for(const host of HOSTS){
    try{
     const next=await scanHolders(asset,baseline,host,AbortSignal.any([ancientDeadline,AbortSignal.timeout(22000)]),{query});
     if(stopped||!active()||next.ledger<=(older.get(name)?.ledger||0))break;
     const value={issuer:asset[0],currency:asset[1],...next};
     await publish(file(name,true),value);older.set(name,value);break;
    }catch{}
   }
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
 function top(market){
  const s=active()&&snapshots.get(market);
  if(!s)return null;
  return {issuer:s.issuer,currency:s.currency,ledger:s.ledger,as_of:s.as_of,total:s.rows.length,
   rows:s.rows.slice(0,50).map(({address,balance,rank})=>({address,balance,rank}))};
 }
 return {read,refresh,top,markets:()=>active()?order:[],stop(){stopped=true;clearTimeout(timer);}};
}
module.exports={CATALOG,scanHolders,createHolders,captureArrivals};
