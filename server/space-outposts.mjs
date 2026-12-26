import * as G from '../client/space/gof-core.mjs';
import * as W from '../client/space/war-core.mjs';

const MINE_COST=[0,0,240,520], POST_COST=[0,0,180,420];
const STOCK_CAP=[0,12,24,48], PER_TICK=[0,1,3,6], TICK_MS=5*60_000;
const GOODS=[[],['rations','water'],['alloys','rations','water'],['alloys','circuits','meds','rations','water']];
const integer=(n,lo,hi,fallback=lo)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi?n:fallback;
export function cleanOutposts(raw,t){
 const out={};
 for(const sec of W.SECTORS.filter(s=>!s.home)){
  const r=raw&&Object.hasOwn(raw,sec.id)?raw[sec.id]:null;
  if(!r||!Object.hasOwn(W.POWERS,r.faction)||!W.POWERS[r.faction].joinable)continue;
  const mine=integer(r.mine,1,3);
  out[sec.id]={faction:r.faction,mine,post:integer(r.post,1,3),ore:integer(r.ore,0,STOCK_CAP[mine]),at:integer(r.at,0,t,t)};
 }
 return out;
}
export function secureOutpost(prior,faction,now){
 return prior?.faction===faction?prior:{faction,mine:1,post:1,ore:0,at:now};
}
function available(site,now){
 const ticks=Math.max(0,Math.floor((now-site.at)/TICK_MS));
 return {...site,at:site.at+ticks*TICK_MS,ore:Math.min(STOCK_CAP[site.mine],site.ore+ticks*PER_TICK[site.mine])};
}
function cost(site,good){
 return GOODS[site.post].includes(good)?Math.ceil(G.GOODS[good].base*(site.post===3?.94:site.post===2?1:1.06)):null;
}
export function outpostView(stored,s,t){
 const site=available(stored,t);
 return {faction:site.faction,post:site.post,mine:site.mine,ore:site.ore,oreCap:STOCK_CAP[site.mine],orePerCycle:PER_TICK[site.mine],cycleMinutes:TICK_MS/60_000,
  credits:s.credits,cargoFree:G.cargoFree(s),postCost:POST_COST[site.post+1]??null,mineCost:MINE_COST[site.mine+1]??null,
  goods:GOODS[site.post].map(id=>({id,name:G.GOODS[id].name,unit:cost(site,id)}))};
}
export function outpostOp(stored,s,body,now){
 const site=available(stored,now),fail=reason=>({ok:false,reason});
 if(body.op==='outpost-upgrade'){
  const lane=body.facility;
  if(lane!=='post'&&lane!=='mine')return fail('bad_facility');
  const level=integer(body.level,1,3,0);
  if(level!==site[lane])return fail('outpost_changed'); // stale click / double submission
  const price=(lane==='post'?POST_COST:MINE_COST)[level+1];
  if(!price)return fail('maxed');
  const paid=G.spend(s,price); if(!paid.ok)return paid;
  site[lane]++;
  return {ok:true,state:paid.state,site,total:price};
 }
 if(body.op==='outpost-load'){
  const have=Math.min(site.ore,8);
  if(have<1)return fail('mine_empty');
  const mined=G.loadOutpostOre(s,have,now);
  if(!mined.ok)return mined;
  site.ore-=mined.ore;
  return {...mined,site};
 }
 if(body.op==='outpost-buy'){
  const good=typeof body.good==='string'?body.good:'',price=cost(site,good);
  if(!price)return fail('not_sold_here');
  if(body.unit!==price)return fail('outpost_changed');
  const n=integer(body.qty,1,12,0);
  if(!n)return fail('bad_qty');
  if(G.cargoFree(s)<n*G.GOODS[good].vol)return fail('hold_full');
  const paid=G.spend(s,price*n); if(!paid.ok)return paid;
  const cargo=paid.state.cargo,basis=paid.state.basis,held=cargo[good]||0;
  cargo[good]=held+n; basis[good]=((basis[good]||0)*held+price*n)/(held+n);
  return {ok:true,state:paid.state,site,total:price*n};
 }
 return fail('bad_op');
}
