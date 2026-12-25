// Only this same-origin city route and finite on-foot pose may be returned to.
// Never copy wallet/session credentials or server authority into practice.
export const RETURN_KEY='bc_golf_return_v1';
const v3=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
export function cityReturnFrom(storage,cityBase){
  const base=new URL(cityBase);
  let record;
  try{record=JSON.parse(storage?.getItem(RETURN_KEY)||'null')}catch{}
  try{
    const url=new URL(record.href);
    if(url.origin!==base.origin||!(url.pathname===base.pathname||url.pathname===base.pathname+'index.html')||
      record.pose?.m!=='explore'||!v3(record.pose.p)||!v3(record.pose.c)||!Number.isFinite(record.pose.yaw))throw new Error('invalid return');
    // The original city bootstrap consumes bc_ret only when not overridden by URL camera/mode.
    for(const k of ['mode','pos','view','from','cam'])url.searchParams.delete(k);
    url.hash='';url.searchParams.set('golf','1');
    return {href:url.href,pose:{m:'explore',p:record.pose.p,c:record.pose.c,yaw:record.pose.yaw}};
  }catch{base.searchParams.set('golf','1');return {href:base.href,pose:null}}
}
export function commitCityReturn(storage,cityBase){
  const ret=cityReturnFrom(storage,cityBase);
  try{
    if(ret.pose)storage.setItem('bc_ret',JSON.stringify(ret.pose));
    storage.removeItem(RETURN_KEY);
  }catch{}
  return ret.href;
}
