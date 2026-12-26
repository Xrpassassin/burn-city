'use strict';
const {isValidClassicAddress:address}=require('xrpl');
const P=require('./estate-monthly-config');
const ESTATES=require('./config').ESTATE_TREASURY;
const IMG=[P.IMG_ISSUER,'IMG'],RLUSD=[P.RLUSD_ISSUER,P.RLUSD_HEX],XRP={currency:'XRP'};
const {PROJECT_ASSETS:PROJECTS,PROJECT_QUOTES,COMMUNITY_ASSETS,BOP}=require('./wallet-city-roster');
const BACKING={
 BURN:['rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd','4255524E00000000000000000000000000000000'],
 IMM:['rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM'],
 XRPyro:['rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va','58525079726F0000000000000000000000000000'],
};
const SHA=/^[a-f\d]{64}$/i, EPOCH=946684800;
const selector=([issuer,currency])=>({issuer,currency});
const label=a=>a.slice(0,7)+'…'+a.slice(-5);
function snapshotLine(market,kind,unit,from,to,amount,raw){
 const t=raw.tx_json||raw.tx,hash=(raw.hash||t.hash).toUpperCase();
 return {market,kind,unit,source:from,destination:to,source_name:label(from),destination_name:label(to),amount,
  receipt:'https://xrpscan.com/tx/'+hash,detail:'Validated '+new Date((t.date+EPOCH)*1000).toISOString()+' · '+(kind.startsWith('LP ')?'Treasury liquidity movement, not profit':'Observed ledger movement, not proof of ownership or payout purpose')};
}
function validated(row,cutoff,close){
 const t=row?.tx_json||row?.tx,m=row?.meta;
 return row?.validated===true&&t&&m?.TransactionResult==='tesSUCCESS'&&
  typeof (row.hash||t.hash)==='string'&&SHA.test(row.hash||t.hash)&&Number.isSafeInteger(t.date)&&t.date>=cutoff&&t.date<=close;
}
function asUnits(s){
 const m=/^(-?)(\d{1,24})(?:\.(\d{1,24}))?(?:e([+-]?\d{1,3}))?$/i.exec(String(s??''));
 if(!m)return null;const pow=120+Number(m[4]||0)-(m[3]?.length||0);
 if(pow<0||pow>230)return null;
 return (m[1]?-1n:1n)*BigInt(m[2]+(m[3]||''))*10n**BigInt(pow);
}
function textUnits(n){
 n=n<0n?-n:n;const p=String(n).padStart(121,'0'),b=p.slice(-120).replace(/0+$/,'');
 return p.slice(0,-120)+(b?'.'+b:'');
}
// A genuine positive-to-zero balance change on this wallet's exact issuer line.
function exhausted(meta,who,[issuer,currency],amount){
 if(typeof amount!=='bigint'||amount<=0n)return false;
 const matches=[];
 for(const w of meta?.AffectedNodes||[]){
  const n=w?.ModifiedNode||w?.DeletedNode,f=n?.FinalFields;
  if(n?.LedgerEntryType!=='RippleState'||f?.Balance?.currency!==currency)continue;
  const low=f.LowLimit?.issuer,high=f.HighLimit?.issuer,sign=low===who&&high===issuer?1n:high===who&&low===issuer?-1n:null;
  if(sign===null)continue;
  matches.push([asUnits(n.PreviousFields?.Balance?.value),asUnits(f.Balance.value),sign]);
 }
 return matches.length===1&&matches[0][1]===0n&&matches[0][0]!==null&&matches[0][0]*matches[0][2]===amount;
}
function flowDelta(meta,who,[issuer,currency]){
 let delta=0n;
 for(const w of meta.AffectedNodes||[]){
  const n=w?.ModifiedNode||w?.CreatedNode||w?.DeletedNode;
  if(n?.LedgerEntryType!=='RippleState')continue;
  const f=n.FinalFields||n.NewFields||{},p=n.PreviousFields||{};
  const low=f.LowLimit?.issuer,high=f.HighLimit?.issuer;
  if(f.Balance?.currency!==currency||!((low===who&&high===issuer)||(low===issuer&&high===who)))continue;
  const a=w.DeletedNode?0n:asUnits(f.Balance.value),b=w.CreatedNode?0n:asUnits(p.Balance?.value??f.Balance.value);
  if(a!=null&&b!=null)delta+=(a-b)*(low===who?1n:-1n);
 }
 return delta;
}
function estateEvents({rows,treasury,pool,cutoff,close,payment}){
 const results=new Map();
 for(const row of rows){
  if(!validated(row,cutoff,close))continue;
  const t=row.tx_json||row.tx;
  const key=(row.hash||t.hash).toUpperCase();
  const add=(m,k,u,s,d,amount)=>results.set(m+':'+key,snapshotLine(m,k,u,s,d,amount,row));
  for(const [market,asset] of [['IMG',IMG],['RLUSD',RLUSD]]){
   const e=payment(row,asset);
   if(e&&(e.from===treasury||e.to===treasury)&&(e.unit==='TOKEN'||market==='IMG')){
    add(market,e.kind,e.unit==='TOKEN'?market:'XRP',e.from,e.to,e.amount);continue;
   }
   if(t.Account!==treasury||!pool||!['AMMDeposit','AMMWithdraw'].includes(t.TransactionType))continue;
   const a=t.Asset,b=t.Asset2;
   if(![a,b].some(x=>x?.issuer===IMG[0]&&x.currency===IMG[1])||![a,b].some(x=>x?.issuer===RLUSD[0]&&x.currency===RLUSD[1]))continue;
   const delta=flowDelta(row.meta,treasury,asset),deposit=t.TransactionType==='AMMDeposit';
   if(deposit?delta>=0:delta<=0)continue;
   add(market,deposit?'LP deposit':'LP withdrawal',market,deposit?treasury:pool,deposit?pool:treasury,textUnits(delta));
  }
 }
 return [...results.values()];
}
function pick(edges){
 const buckets=new Map();
 for(const e of edges){const k=e.kind+':'+e.unit;if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(e);}
 return [...buckets.values()].flatMap(x=>x.sort((a,b)=>+b.amount- +a.amount||a.receipt.localeCompare(b.receipt)).slice(0,7)).slice(0,24);
}
async function collectExpanded({get,holdings,wallet,mapBounded,tip,cutoff,first,payment,env=process.env,treasury=ESTATES,extra={},onPayment=()=>{}}){
 const entries=[];
 const poolFor=async(a,b)=>{
  const r=await get('amm_info',{asset:a,asset2:b,ledger_index:tip.index});
  return r?.validated===true&&r.ledger_index===tip.index&&address(r.amm?.account)?r.amm.account:null;
 };
 // No RLUSD issuer-wide holders, LP-holder scans, or recursive counterparties.
 try{
  if(!address(treasury))throw Error('estate_treasury');
  const pool=await poolFor(selector(IMG),selector(RLUSD));
  if(!pool||pool!==P.IMG_RLUSD_POOL)throw Error('estate_pool_unverified');
  const r=await get('account_lines',{account:treasury,ledger_index:tip.index,limit:400});
  if(r.validated!==true||r.ledger_index!==tip.index||!Array.isArray(r.lines))throw Error('estate_balance');
  const history=await wallet(treasury);
  if(!history.ok)throw Error('estate_history');
  const recap=estateEvents({rows:history.rows,treasury,pool,cutoff,close:tip.time,payment});
  for(const [name,[issuer,currency]] of [['IMG',IMG],['RLUSD',RLUSD]]){
   const found=r.lines.find(x=>x.account===issuer&&x.currency===currency);
   const edges=recap.filter(e=>e.market===name);
   entries.push([name,{issuer,currency,pool,movement_only:true,scope_label:'Estates treasury and its IMG/RLUSD pool only',
    first_ledger:first,last_ledger:tip.index,wallets_scanned:1,wallet_histories_complete:Number(history.complete),observed_transfers:edges.length,
    leaders:[{key:treasury,label:'Estates treasury',balance:found?.balance},{key:pool,label:'Estates IMG/RLUSD pool'}]},pick(edges)]);
  }
 }catch{/* The previously verified snapshot, if any, remains on independent provider failures. */}
 for(const [name,asset] of Object.entries({...COMMUNITY_ASSETS,...PROJECTS,BOP,...extra})){
  try{
   const [issuer,currency]=asset, {map,complete}=await holdings(issuer,currency);
   let pool=null,quoteName=null;
   try{pool=await poolFor(XRP,selector(asset));}catch{}
   const quote=PROJECT_QUOTES[name],paired=PROJECTS[quote]||BACKING[quote];
   if(!pool&&paired)try{pool=await poolFor(selector(paired),selector(asset));if(pool)quoteName=quote;}catch{}
   const holders=[...map].filter(([a])=>a!==pool).sort((a,b)=>+b[1]- +a[1]||a[0].localeCompare(b[0])).slice(0,12).map(x=>x[0]);
   const configured=name==='DRGN'?String(env.WALLET_CITY_DRGN_RESERVES||'').split(',').map(x=>x.trim()).filter(Boolean):[];
   const reserve=configured.length<=4&&configured.every(address)?[...new Set(configured)]:[];
   const track=[...new Set([...holders,...reserve,issuer])],s=new Set(track);
   const histories=await mapBounded(track,4,wallet);
   if(histories.filter(x=>x.ok).length<Math.ceil(track.length*.75))continue;
   const rows=new Map();
   const remember=(e,u,row)=>{const edge=snapshotLine(name,e.kind,u,e.from,e.to,e.amount,row);rows.set(edge.receipt+':'+u,edge);};
   for(const v of histories)for(const row of v.rows){
    if(!validated(row,cutoff,tip.time))continue;
    const e=payment(row,asset);
    if(e)onPayment(name,e);
    if(e&&e.from!==pool&&e.to!==pool&&(s.has(e.from)||s.has(e.to)))remember(e,e.unit==='TOKEN'?name:'XRP',row);
    if(!reserve.length)continue;
    for(const [unit,token] of Object.entries(BACKING)){
     const f=payment(row,token);
     if(f?.unit==='TOKEN'&&(reserve.includes(f.from)||reserve.includes(f.to)))remember(f,unit,row);
    }
   }
   entries.push([name,{issuer,currency,pool,movement_only:true,...(Object.hasOwn(extra,name)&&{configured_extra:true}),...(quoteName&&{quote_name:quoteName}),scope_label:name==='DRGN'?
     (reserve.length?'DRGN holders and configured reserve-wallet movements; no backing valuation.':'DRGN holders only; reserve wallets are not yet confirmed.'):name+' observed wallet activity; matching addresses link to other districts.',
    observed_holders:map.size,holders_complete:complete,wallets_scanned:track.length,wallet_histories_complete:histories.filter(h=>h.complete).length,
    first_ledger:first,last_ledger:tip.index,observed_transfers:rows.size,
    leaders:track.map(key=>({key,label:reserve.includes(key)?'DRGN reserve '+(reserve.indexOf(key)+1):label(key),role:key===issuer?'Issuer':'Wallet',balance:map.get(key)}))},pick([...rows.values()])]);
  }catch{/* One failed new scope is not allowed to erase existing or unrelated markets. */}
 }
 return entries;
}
module.exports={PROJECTS,IMG,textUnits,asUnits,collectExpanded,estateEvents,flowDelta,exhausted};
