'use strict';
const {isValidClassicAddress}=require('xrpl');
const MAX_MARKETS=20;
const PRIORITY=Object.freeze(['BURN','RACC','IMM','IMG','XRPyro','FUSE','DRGN','OURO','FIRE']);
const PROJECT_QUOTES=Object.freeze({DRGN:'BURN',FIRE:'DRGN'});
const ARCHIVE=Object.freeze(['BOP','RLUSD']);
const BOP=Object.freeze(['rGF1o7dsC776Hov8qKkPCN1wkVh18sz5bf','BOP']);
const FIREKEEPER_COMMUNITY_ASSETS=Object.freeze({
 CHICKEN:['rHiyGzWBVv9D6PgQhw3LZBV8Ef91pV4ux4','434849434B454E00000000000000000000000000'],
 KYC:['rsEftKAxbr4WcGhARxos3prt6QHv41SE4p','KYC'],
 KYC3:['rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn','4B59433300000000000000000000000000000000'],
 'RED ROOSTER':['r9YQQHSo8iBonosLT8CTVpVcB1MF3Qz92C','RED'],
});
const FIREKEEPER_COMMUNITY=Object.freeze(Object.keys(FIREKEEPER_COMMUNITY_ASSETS));
// Added to the invite-only tracker, not to the separate Firekeeper edition.
const COMMUNITY_ASSETS=Object.freeze({...FIREKEEPER_COMMUNITY_ASSETS,
 BLACK:['rsTpWqoecj7SvakE7N1H82zWEKyCxRx1wW','424C41434B000000000000000000000000000000'],
 OPULENCE:['rs5wxrBTSErywDDfPs5NY4Zorrca5QMGVd','4F70756C656E6365000000000000000000000000'],
});
const COMMUNITY=Object.freeze(Object.keys(COMMUNITY_ASSETS));
const PROJECT_ASSETS=Object.freeze({
 DRGN:['rCV6yeR2BUc5V29GNPbB5NDwh82UEczgD','4452474E00000000000000000000000000000000'],
 RACC:['ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu','5241434300000000000000000000000000000000'],
 OURO:['rnoptkBS83KEP1r4LRUmMB7ZmiJYMr6aNG','4F55524F00000000000000000000000000000000'],
 FIRE:['rPqDSeMcdnL7gc9p864juV8gvPjQbturcb','4649524500000000000000000000000000000000'],
});
function approvedExtras(env,fixed={}){
 const raw=String(env?.WALLET_CITY_ECOSYSTEM_ASSETS||'');
 if(!raw||raw.length>2048)return {};
 let list;
 try{list=JSON.parse(raw);}catch{return {};}
 if(!Array.isArray(list)||list.length>MAX_MARKETS-PRIORITY.length-COMMUNITY.length-ARCHIVE.length)return {};
 const names=new Set([...PRIORITY,...COMMUNITY,...ARCHIVE,'PYRO','XRP','ALL','ALL MARKETS','ECOSYSTEM'].map(x=>x.toUpperCase()));
 const ids=new Set(Object.values(fixed).map(a=>a.join(':')));
 const rows=[];
 for(const row of list){
  const [name,issuer,currency]=Array.isArray(row)&&row.length===3?row:[];
  if(typeof name!=='string'||!/^[A-Z0-9][A-Z0-9 _.-]{1,17}$/.test(name)||names.has(name)||
     typeof issuer!=='string'||!isValidClassicAddress(issuer)||typeof currency!=='string'||
     !/^(?:[A-Z0-9]{3}|[A-F0-9]{40})$/.test(currency)||currency==='XRP'||/^0+$/.test(currency)||
     ids.has(issuer+':'+currency))return {};
  names.add(name);ids.add(issuer+':'+currency);rows.push([name,[issuer,currency]]);
 }
 return Object.fromEntries(rows);
}
const priorityKeys=(extra={})=>[...PRIORITY,...Object.keys(extra)];
module.exports={MAX_MARKETS,PRIORITY,ARCHIVE,BOP,COMMUNITY,FIREKEEPER_COMMUNITY,COMMUNITY_ASSETS,PROJECT_ASSETS,PROJECT_QUOTES,approvedExtras,priorityKeys};
