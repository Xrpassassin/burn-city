// Local navigation checkpoint only. No wallet, payments or server state.
// Session-scoped ticket binds the return to the same tab and exact city launch.
// A bare /mine/ visit has no ticket and never consumes a city's checkpoint.
import {copyMineVisualFlags} from './visual-settings.mjs';
export const MINE_TRIP='bc_mine_trip_v1';
const MAX_AGE=12*60*60*1000, ticketOk=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
// Public XRPL practice is default-on. Keep the legacy explicit opt-in links,
// independent portal rollback, and fail closed on non-XRPL/invalid selectors.
export function mineCityEnabled(search){
 const q=search instanceof URLSearchParams?search:new URLSearchParams(search);
 return (!q.has('mine')||q.get('mine')==='1')&&q.get('planetary')!=='1'&&(!q.has('city')||q.get('city')==='xrpl');
}
export function minePortalEnabled(search){
 const q=search instanceof URLSearchParams?search:new URLSearchParams(search);
 return mineCityEnabled(q)&&(!q.has('mineportal')||q.get('mineportal')==='1');
}
export function validPose(p){
 return !!p&&Array.isArray(p.pos)&&p.pos.length===3&&finite(p.pos[0],-900,900)&&finite(p.pos[1],0,400)&&finite(p.pos[2],-900,900)&&
 finite(p.yaw,-Math.PI,Math.PI)&&finite(p.pitch,-1.6,1.6)&&finite(p.zoom,2.5,14)&&typeof p.fp==='boolean';
}
export function canLaunchMine(s){
 return s?.preview===true&&s.ready===true&&s.xrpl===true&&s.mode==='explore'&&s.grounded===true&&s.passive===true&&s.blocked===false&&s.safeGround===true&&validPose(s.pose);
}
export function tripFor(href,pose,ticket,now=Date.now()){
 const city=new URL(href);
 if(!/^https?:$/.test(city.protocol)||!mineCityEnabled(city.searchParams)||!validPose(pose)||!ticketOk(ticket)||!Number.isFinite(now))return null;
 for(const name of ['mode','pos','cam','view','replay','game','estate','walletcity','from','mineReturn','city'])city.searchParams.delete(name);
 city.searchParams.set('city','xrpl');city.searchParams.set('mineReturn',ticket);city.hash='';
 // Only the query is saved. Return resolves to the directory hosting /mine/.
 return {ticket,at:now,query:city.search,pose};
}
export function readTrip(storage,ticket,now=Date.now()){
 if(!ticketOk(ticket))return null;
 try{
  const v=JSON.parse(storage.getItem(MINE_TRIP)||'null');
  if(!v||v.ticket!==ticket||!finite(v.at,now-MAX_AGE,now)||!validPose(v.pose)||typeof v.query!=='string'||v.query.length>4096||!v.query.startsWith('?'))return null;
  const q=new URLSearchParams(v.query);
  if(!mineCityEnabled(q)||q.get('mineReturn')!==ticket||q.get('city')!=='xrpl'||['mode','pos','cam','view','replay','game','estate','walletcity','from'].some(k=>q.has(k)))return null;
  return v;
 }catch{return null;}
}
export function mineReturnURL(href,storage,now=Date.now()){
 const mine=new URL(href),v=readTrip(storage,mine.searchParams.get('trip'),now),city=new URL('../',mine);
 city.search=v?v.query:'?mode=explore';
 if(!v)copyMineVisualFlags(mine.searchParams,city.searchParams);
 return city.href;
}
export function takeCityTrip(storage,search,now=Date.now()){
 const q=new URLSearchParams(search),ticket=q.get('mineReturn');
 if(!ticketOk(ticket))return null;
 const v=readTrip(storage,ticket,now);
 if(!v||!mineCityEnabled(q)||q.get('city')!=='xrpl'||['mode','pos','cam','view','replay','game','estate','walletcity','from'].some(k=>q.has(k)))return null;
 try{storage.removeItem(MINE_TRIP);}catch{return null;}
 return v.pose;
}
