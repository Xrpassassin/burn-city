// Actual existing canonical mart path, shared officer receipt only. No
// purchase, stock, account, wallet or independent client action.
import {MART_LOCATION} from './city-aion-mart-core.mjs';
const P=MART_LOCATION.route, lengths=P.slice(1).map((q,i)=>Math.hypot(q.x-P[i].x,q.z-P[i].z)), cum=lengths.reduce((a,v)=>[...a,a.at(-1)+v],[0]);
export const MART_CURB=cum[1],MART_FAR=cum[2],MART_END=cum.at(-1),MART_PACE=1.15;
export const MART_CROSS_ZONE=Object.freeze({x:(P[1].x+P[2].x)/2,z:(P[1].z+P[2].z)/2,yaw:Math.atan2(P[2].x-P[1].x,P[2].z-P[1].z),len:lengths[1]+.6,width:1.5});
export function martPoint(distance,dir=1){
 const d=Math.max(0,Math.min(MART_END,distance));let i=0;
 while(i<lengths.length-1&&(dir>0?d>=cum[i+1]:d>cum[i+1]))i++;
 const a=P[i],b=P[i+1],f=(d-cum[i])/lengths[i];
 return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,yaw:Math.atan2((b.x-a.x)*dir,(b.z-a.z)*dir)};
}
export function martCrosswalk(graph){
 if(!Array.isArray(graph?.juncs)||!Array.isArray(graph?.streets))return null;
 const js=graph.juncs.filter(j=>j.signal===true&&Math.hypot(j.x,j.z-62)<.2);
 if(js.length!==1)return null;
 const j=js[0],z=MART_LOCATION.northCrossing.zebra,match=(j.xw||[]).map((x,k)=>({x,k})).filter(({x})=>{
  const s=graph.streets[x.street];return s?.type==='ring'&&s.r===62&&Math.hypot(s.c.x,s.c.z)<.1&&Math.hypot(x.x-z.x,x.z-z.z)<.15;
 });
 return match.length===1?{junction:j,index:match[0].k}:null;
}
const EPS=.006;
export function martVisitRow(row){
 if(!Array.isArray(row)||row.length!==12||row[0]!=='rowan-hale'||row[7]!=='normal'||row[8]!=='aion-north-mart'||!['walk','wait','cross','counter','home'].includes(row[9])||
 ![-1,1].includes(row[11])||!Number.isFinite(row[10])||row[10]<0||row[10]>MART_END+EPS||row[2]!==0||!Number.isSafeInteger(row[6])||row[6]<1)return null;
 const d=row[10],phase=row[9],dir=row[11],p=martPoint(d,dir),edge=dir>0?MART_CURB:MART_FAR;
 if(![row[1],row[3],row[4]].every(Number.isFinite)||Math.hypot(p.x-row[1],p.z-row[3])>.08||Math.abs(Math.atan2(Math.sin(row[4]-p.yaw),Math.cos(row[4]-p.yaw)))>.03)return null;
 if(row[5]!==Number(['walk','cross'].includes(phase)))return null;
 if(phase==='walk'&&d>MART_CURB+EPS&&d<MART_FAR-EPS||phase==='wait'&&Math.abs(d-edge)>EPS||
 phase==='cross'&&(d<MART_CURB-EPS||d>MART_FAR+EPS)||phase==='counter'&&(dir!==1||Math.abs(d-MART_END)>EPS)||phase==='home'&&(dir!==-1||d!==0))return null;
 return row;
}
export function martVisitActivity(row){
 return ({walk:row[11]>0?'Walking to the mart':'Returning to plaza beat',wait:'Waiting at the north crossing',cross:'Crossing the north ring road',counter:'At the mart counter',home:'Back on plaza beat'})[row[9]]||'';
}
export function canFinishMartVisual(previous,current,distance,receivedAt,startedAt,now){
 return !!martVisitRow(previous)&&previous[11]===-1&&['walk','home'].includes(previous[9])&&previous[10]<=2.8&&
 Array.isArray(current)&&current[0]===previous[0]&&current[6]>previous[6]&&current[7]==='normal'&&(current.length===8||current[8]==='aion-duty')&&current[1]>=-3&&current[1]<=1&&current[2]===0&&current[3]===59&&
 [distance,receivedAt,startedAt,now].every(Number.isFinite)&&distance>0&&distance<=2.8&&distance>=previous[10]-.01&&now>=receivedAt&&now-receivedAt<=3000&&now>=startedAt&&now-startedAt<=1800;
}
