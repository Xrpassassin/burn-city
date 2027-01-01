// Only this same-origin city route and finite on-foot pose may be returned to.
// Never copy wallet/session credentials or server authority into practice.
export const RETURN_KEY='bc_golf_return_v1';
export const CITY_RETURN_KEY='bc_golf_city_return_v2';
export const HISTORY_KEY='bcGolfOriginV2';
const TRIP_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validTrip=t=>typeof t==='string'&&TRIP_RE.test(t);
const v3=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
const validPose=p=>p?.m==='explore'&&v3(p.p)&&v3(p.c)&&Number.isFinite(p.yaw)&&
  (p.pitch===undefined||Number.isFinite(p.pitch)&&Math.abs(p.pitch)<=Math.PI/2)&&
  (p.zoom===undefined||Number.isFinite(p.zoom)&&p.zoom>=2.5&&p.zoom<=14);
const poseCopy=p=>({m:'explore',p:[...p.p],c:[...p.c],yaw:p.yaw,
  ...(p.pitch===undefined?{}:{pitch:p.pitch}),...(p.zoom===undefined?{}:{zoom:p.zoom})});
const read=(storage,key)=>{try{return JSON.parse(storage?.getItem(key)||'null')}catch{return null}};
const remove=(storage,key)=>{try{storage?.removeItem(key)}catch{}};
const stateObject=s=>s&&typeof s==='object'&&!Array.isArray(s);
const safeCityUrl=(url,base)=>url.origin===base.origin&&!url.username&&!url.password&&(url.pathname===base.pathname||url.pathname===base.pathname+'index.html');
function matchingGolfUrl(golfHref,cityBase,trip){
  if(!validTrip(trip))return false;
  try{
    const game=new URL(golfHref),expected=new URL('golf/',cityBase);
    return game.origin===expected.origin&&!game.username&&!game.password&&game.pathname===expected.pathname&&game.searchParams.get('golfTrip')===trip;
  }catch{return false}
}
// The active city is supplied by the actual loaded scene, never by a query
// claiming to be an enabled planet. Unknown and disabled routes fail closed.
export function golfCityEnabled(query,activeCity){
  const q=new URLSearchParams(query);
  if(q.get('golf')!=='1')return false;
  if(activeCity==='xrpl')return q.get('planetary')!=='1'&&(!q.has('city')||q.get('city')==='xrpl');
  return ['solana','sui'].includes(activeCity)&&q.get('city')===activeCity;
}
export function golfLaunchUrl(cityHref,trip){
  const from=new URL(cityHref),target=new URL('golf/',from);
  // Explicit preview flags only; never carry unrelated city/session params
  // into the standalone practice build.
  for(const k of ['round','swing','courseart','compact','cypressgrove']){
    const value=from.searchParams.get(k);
    if(value==='1'||(k==='round'&&['4','5','6','7','8','9'].includes(value))||(value==='0'&&['courseart','compact','cypressgrove'].includes(k)))target.searchParams.set(k,value);
  }
  if(from.searchParams.has('debug'))target.searchParams.set('debug','1');
  if(validTrip(trip))target.searchParams.set('golfTrip',trip);
  return target.href;
}
function cleanOrigin(url,modern){
  // The city bootstrap must not reapply the original spawn/camera or
  // auto-arrival/game deep-link when restoring the actual street position.
  for(const k of ['mode','pos','view','from','cam'])url.searchParams.delete(k);
  if(modern)for(const k of ['arrival','game','golfReturn','mineReturn'])url.searchParams.delete(k);
  url.hash='';url.searchParams.set('golf','1');
  return url;
}
// A random per-launch id belongs to exactly one original history entry and
// one golf URL. Regular independent tabs have separate sessionStorage.
export function prepareGolfLaunch(cityHref,pose,city,historyState,trip){
  try{
    const origin=new URL(cityHref),target=golfLaunchUrl(cityHref,trip);
    if(!validTrip(trip)||!validPose(pose)||!golfCityEnabled(origin.searchParams,city)||
      !['http:','https:'].includes(origin.protocol)||origin.username||origin.password||
      (historyState!==null&&!stateObject(historyState)))return null;
    cleanOrigin(origin,true);
    const marker={trip,wasNull:historyState===null};
    return {originHref:origin.href,target,record:{href:origin.href,pose:poseCopy(pose),city,trip},
      historyState:{...(historyState||{}),[HISTORY_KEY]:marker}};
  }catch{return null}
}
export function hasGolfHistoryMarker(state){return stateObject(state)&&Object.hasOwn(state,HISTORY_KEY)}
export function clearGolfHistoryMarker(state){
  if(!hasGolfHistoryMarker(state))return state;
  const { [HISTORY_KEY]:marker,...rest}=state;
  return marker?.wasNull&&Object.keys(rest).length===0?null:rest;
}
export function cityReturnFrom(storage,cityBase,golfHref){
  const base=new URL(cityBase),record=read(storage,RETURN_KEY);
  try{
    const url=new URL(record.href),city=record.city===undefined?'xrpl':record.city;
    if(!safeCityUrl(url,base)||!validPose(record.pose)||!golfCityEnabled(url.searchParams,city))throw Error('invalid return');
    if(record.trip!==undefined){
      if(!matchingGolfUrl(golfHref,base,record.trip))throw Error('different trip');
    }
    cleanOrigin(url,record.city!==undefined);
    if(record.city!==undefined){
      // City-bound one-use return; a different trip URL cannot replay it.
      url.searchParams.set('golfReturn',record.trip??'1');
      return {href:url.href,pose:poseCopy(record.pose),city,...(record.trip===undefined?{}:{trip:record.trip})};
    }
    // A pre-update BURN-only practice can still return via its legacy ticket.
    return {href:url.href,pose:poseCopy(record.pose)};
  }catch{base.searchParams.set('golf','1');return {href:base.href,pose:null}}
}
export function commitCityReturn(storage,cityBase,golfHref){
  const record=read(storage,RETURN_KEY),ret=cityReturnFrom(storage,cityBase,golfHref);
  try{
    if(ret.pose&&ret.city)storage.setItem(CITY_RETURN_KEY,JSON.stringify({city:ret.city,pose:ret.pose,...(ret.trip===undefined?{}:{trip:ret.trip})}));
    else if(ret.pose)storage.setItem('bc_ret',JSON.stringify(ret.pose));
    // A different direct golf URL must neither borrow nor destroy another
    // pending bound trip in the same tab.
    if(ret.pose||record?.trip===undefined||matchingGolfUrl(golfHref,cityBase,record.trip))storage.removeItem(RETURN_KEY);
  }catch{}
  return ret.href;
}
// Consume even a rejected ticket so a disabled planet cannot leave a stale
// foreign pose behind for the next city load.
export function takeGolfCityReturn(storage,query,activeCity){
  const record=read(storage,CITY_RETURN_KEY);remove(storage,CITY_RETURN_KEY);
  const q=new URLSearchParams(query),trip=record?.trip;
  if(q.get('golfReturn')!==(trip??'1')||(trip!==undefined&&!validTrip(trip))||
    record?.city!==activeCity||!golfCityEnabled(q,activeCity)||!validPose(record.pose))return null;
  return poseCopy(record.pose);
}
// Browser Back may use a fresh document or BFCache. In both cases only the
// marked original entry can consume its own ticket; a marker from another
// trip never destroys the currently pending one.
export function takeGolfHistoryReturn(storage,href,state,activeCity,isBack){
  const marker=state?.[HISTORY_KEY],record=read(storage,RETURN_KEY);
  if(!validTrip(marker?.trip)||marker.trip!==record?.trip)return null;
  remove(storage,RETURN_KEY);
  try{
    const here=new URL(href);
    if(!isBack||!['http:','https:'].includes(here.protocol)||here.username||here.password||here.href!==record.href||record.city!==activeCity||!golfCityEnabled(here.searchParams,activeCity)||!validPose(record.pose))return null;
    return {city:record.city,pose:poseCopy(record.pose),trip:record.trip};
  }catch{return null}
}
// A BFCache-restored city might no longer be enabled. Replace only this
// matching history entry with the ordinary explicit return route, so the
// fresh city bootstrap rechecks the current landing catalog.
export function resumeCachedGolfOrigin(storage,href,state,activeCity){
  const record=takeGolfHistoryReturn(storage,href,state,activeCity,true);
  if(!record)return null;
  try{
    storage.setItem(CITY_RETURN_KEY,JSON.stringify(record));
    const url=new URL(href);cleanOrigin(url,true);url.searchParams.set('golfReturn',record.trip);return url.href;
  }catch{return null}
}
