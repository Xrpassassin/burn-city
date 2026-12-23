'use strict';
// Operator-only, read-only historical evidence collector. Nothing is imported into production.
const fs=require('node:fs'),path=require('node:path');
const {MARKET_ASSETS,discoverPool,rpc,HOSTS,safeTip}=require('../../server/wallet-city-refresh');
const {scan}=require('../../server/wallet-city-lifecycle');
const {burnReceipts,poolQuote}=require('../../server/wallet-city-burns');
const {isBlackholedInfo}=require('../../client/js/goldlock.js');

async function capture(token,first,last,{get=(method,params)=>rpc(method,params,HOSTS[0],AbortSignal.timeout(12000))}={}){
 const asset=Object.hasOwn(MARKET_ASSETS,token)?MARKET_ASSETS[token]:null;
 if(!asset||!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<1||last<first||last-first>=12000)throw Error('Use a tracked token and a bounded range of up to 12,000 ledgers.');
 const [issuer,currency]=asset;
 const tip=safeTip(await get('ledger',{ledger_index:last}));
 if(tip.index!==last)throw Error('Unexpected validated ledger.');
 const [info,amm]=await Promise.all([
  get('account_info',{account:issuer,signer_lists:true,ledger_index:last}).catch(()=>null),
  get('amm_info',{asset:{currency:'XRP'},asset2:{issuer,currency},ledger_index:last}).catch(()=>null),
 ]);
 const quote=poolQuote(amm,tip,asset),pool=quote?.pool||null;
 const knownIssuer=info?.validated===true&&info.ledger_index===last&&info.account_data?.Account===issuer&&!info.account_data.AMMID;
 const blackholed=knownIssuer&&isBlackholedInfo(info);
 const empty=()=>({rows:[],complete:false});
 const [issuerHistory,poolHistory]=await Promise.all([
  blackholed?scan(get,issuer,first,last,10).catch(empty):empty(),
  pool?scan(get,pool,first,last,10).catch(empty):empty(),
 ]);
 const burnResult=burnReceipts(issuerHistory.rows,asset,first,last);
 const swaps=pool?discoverPool(poolHistory.rows,pool,asset,0,tip.time,undefined,true).clean_swaps:[];
 return {token,issuer,currency,first,last,ledger_hash:tip.hash,pool,
  issuer_blackholed_at_end:!!blackholed,issuer_status:knownIssuer?(blackholed?'blackholed':'not_blackholed'):'unavailable',issuer_history_complete:issuerHistory.complete,pool_history_complete:poolHistory.complete,
  burns:burnResult,swaps};
}
async function run(){
 const [token,lower,upper,file]=process.argv.slice(2);
 if(!file||path.extname(file)!=='.json')throw Error('Usage: node scripts/wallet-city/backfill-window.cjs TOKEN FIRST LAST OUTPUT.json');
 const data=await capture(token,Number(lower),Number(upper));
 const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
 try{fs.linkSync(tmp,file);}finally{fs.unlinkSync(tmp);}
 console.log(JSON.stringify({token,first:data.first,last:data.last,pool_history_complete:data.pool_history_complete,
  issuer_history_complete:data.issuer_history_complete,swaps:data.swaps.length,burns:data.burns.length}));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={capture};
