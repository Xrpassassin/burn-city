// One verified existing west-ring crosswalk, continuing an existing officer's
// plaza beat. No new road, avatar, or destination purchase is introduced.
export const WEST_OFFICER_PATH=Object.freeze([[-3,59],[-3,58.5],[-15,50.5],[-50.5,15],[-50.5,13],[-58,4.5],[-58,4],[-66.5,4.2]].map(Object.freeze));
const lengths=Object.freeze(WEST_OFFICER_PATH.slice(1).map((p,i)=>Math.hypot(p[0]-WEST_OFFICER_PATH[i][0],p[1]-WEST_OFFICER_PATH[i][1])));
const cumulative=Object.freeze(lengths.reduce((a,v)=>[...a,a.at(-1)+v],[0]));
export const WEST_CURB=cumulative.at(-2),WEST_FAR=cumulative.at(-1),WEST_PACE=1.15;
export const WEST_CROSS_ZONE=Object.freeze({x:-62.25,z:4.1,yaw:Math.atan2(-8.5,.2),len:WEST_FAR-WEST_CURB+.6,width:1.5});
// Project the actual same canonical road's crosswalk from either room/client
// graph; a different graph must not acquire a fictitious reservation.
export function westCrosswalk(graph){
  if(!graph||!Array.isArray(graph.juncs)||!Array.isArray(graph.streets))return null;
  const list=graph.juncs.filter(j=>j.signal===true&&Math.hypot(j.x+62,j.z)<.2);
  if(list.length!==1)return null;
  const j=list[0],matches=j.xw.map((x,k)=>({x,k})).filter(({x})=>{
    const s=graph.streets[x.street];return s?.type==='ring'&&Math.hypot(s.c.x,s.c.z)<.1&&Math.abs(s.r-62)<.1&&Math.hypot(x.x+61.87101249,x.z-3.99722569)<.15;
  });
  return matches.length===1?{junction:j,index:matches[0].k}:null;
}
export function westPoint(distance,dir=1){
  const d=Math.max(0,Math.min(WEST_FAR,distance));
  let i=0;while(i<lengths.length-1&&(dir>0?d>=cumulative[i+1]:d>cumulative[i+1]))i++;
  const a=WEST_OFFICER_PATH[i],b=WEST_OFFICER_PATH[i+1],f=(d-cumulative[i])/lengths[i];
  return {x:a[0]+(b[0]-a[0])*f,z:a[1]+(b[1]-a[1])*f,yaw:Math.atan2((b[0]-a[0])*dir,(b[1]-a[1])*dir)};
}
export function westCrossingRow(row){
  if(!Array.isArray(row)||row.length!==12||row[0]!=='rowan-hale'||row[7]!=='normal'||row[8]!=='aion-west-crossing'||!['walk','wait','cross','far-rest','home'].includes(row[9])||![-1,1].includes(row[11])||!Number.isFinite(row[10])||row[10]<0||row[10]>WEST_FAR+.006||row[2]!==0||!Number.isSafeInteger(row[6])||row[6]<1)return null;
  const d=row[10],point=westPoint(d,row[11]),phase=row[9],edge=row[11]>0?WEST_CURB:WEST_FAR;
  if(![row[1],row[3],row[4]].every(Number.isFinite)||Math.hypot(row[1]-point.x,row[3]-point.z)>.08||Math.abs(Math.atan2(Math.sin(row[4]-point.yaw),Math.cos(row[4]-point.yaw)))>.03)return null;
  if(row[5]!==Number(phase==='walk'||phase==='cross'))return null;
  if(phase==='walk'&&d>WEST_CURB+.006||phase==='wait'&&Math.abs(d-edge)>.006||phase==='cross'&&(d<WEST_CURB-.006||d>WEST_FAR+.006)||phase==='far-rest'&&Math.abs(d-WEST_FAR)>.006||phase==='home'&&d!==0)return null;
  return row;
}
export function westCrossingActivity(row){
  return ({walk:'Walking the west civic beat',wait:'Waiting at the west crossing',cross:'Crossing the ring road','far-rest':'Checking the west sidewalk',home:'Back on plaza beat'})[row[9]]||'';
}
// Advance the visible path only along certified segments, never a straight
// interpolation through buildings after a skipped frame.
export function stepWestVisual(prior,target,dt){
  const step=Math.max(0,Math.min(.8,dt||0))*1.6,delta=target-prior;
  return Math.abs(delta)<=step?target:prior+Math.sign(delta)*step;
}
// Presentation-only completion of the exact last short return segment after
// its ordinary plaza row arrives. No historical movement replay on reconnect,
// a changed route, a long stall or a later unrelated duty receipt.
export function canFinishWestVisual(previous,current,distance,receivedAt,startedAt,now){
  return !!westCrossingRow(previous)&&previous[11]===-1&&['walk','home'].includes(previous[9])&&previous[10]<=2.8&&
    Array.isArray(current)&&current[0]===previous[0]&&current[6]>previous[6]&&current[7]==='normal'&&
    (current.length===8||current[8]==='aion-duty')&&current[1]>=-3&&current[1]<=1&&current[2]===0&&current[3]===59&&
    [distance,receivedAt,startedAt,now].every(Number.isFinite)&&distance>0&&distance<=2.8&&distance>=previous[10]-.01&&
    now>=receivedAt&&now-receivedAt<=3000&&now>=startedAt&&now-startedAt<=1800;
}
