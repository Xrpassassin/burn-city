'use strict';
const {isValidClassicAddress}=require('xrpl');
const MAX_MARKETS=16;
const PRIORITY=Object.freeze(['BURN','RACC','IMM','IMG','XRPyro','FUSE','DRGN','OURO','FIRE']);
const PROJECT_QUOTES=Object.freeze({DRGN:'BURN',FIRE:'DRGN'});
const ARCHIVE=Object.freeze(['CHICKEN','RED ROOSTER','BOP','RLUSD']);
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
 if(!Array.isArray(list)||list.length>MAX_MARKETS-PRIORITY.length-ARCHIVE.length)return {};
 const names=new Set([...PRIORITY,...ARCHIVE,'PYRO','XRP','ALL','ALL MARKETS','ECOSYSTEM'].map(x=>x.toUpperCase()));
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
module.exports={MAX_MARKETS,PRIORITY,ARCHIVE,PROJECT_ASSETS,PROJECT_QUOTES,approvedExtras,priorityKeys};
