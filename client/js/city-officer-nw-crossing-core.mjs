// One exact, all-tier certified sidewalk prefix from Rowan's existing plaza
// beat to the NW ring62 zebra. No shop visit, household or economic action.
export const NW_LAYOUT_V=1773016600;
export const NW_OFFICER_PATH=Object.freeze([
 [-3,59],[-3.25,57.75],[-31,46.75],
 [-38.15074745820553,43.420737768723185],
 [-43.695146742789035,49.73101799808781]
].map(Object.freeze));
const lengths=NW_OFFICER_PATH.slice(1).map((p,i)=>Math.hypot(p[0]-NW_OFFICER_PATH[i][0],p[1]-NW_OFFICER_PATH[i][1]));
const cum=lengths.reduce((a,v)=>[...a,a.at(-1)+v],[0]);
export const NW_CURB=cum.at(-2),NW_FAR=cum.at(-1),NW_PACE=1.15;
export const NW_CROSS_ZONE=Object.freeze({x:-40.92294710049728,z:46.5758778834055,yaw:-0.720882034365189,len:9.24,width:1.5});
export const NW_JUNCTION=Object.freeze({x:-43.840620433565945,z:43.84062043356595});
// Entire actual road topology proven on low/medium/high; the server's
// canonical graph separately has fewer rendered-only radial definitions.
const RENDERED=[["r",175,0,25.3022],["r",175,0,39.9938],["r",0.0,-175,26.4182],["r",0.0,-175,41.7578],["r",0,0,40],["r",0,0,62],["r",123.743687,-123.743687,24.428],["r",123.743687,-123.743687,38.612],["r",0.0,175,20.535754],["r",0.0,175,32.459741],["r",-123.743687,123.743687,23.08012],["r",-123.743687,123.743687,36.48148],["r",123.743687,123.743687,22.196],["r",123.743687,123.743687,35.084],["r",-175,0.0,22.4192],["r",-175,0.0,35.4368],["r",-123.743687,-123.743687,22.4006],["r",-123.743687,-123.743687,35.4074],["r",-46.687379,112.713303,30.003472],["l",0.0,-62,0.0,-133.2422],["l",43.84062,-43.84062,96.44088,-96.44088],["l",62,0,135.0062,0],["l",43.84062,43.84062,98.935552,98.935552],["l",0.0,62,0.0,142.540259],["l",-43.84062,43.84062,-97.947385,97.947385],["l",-62,0.0,-139.5632,0.0],["l",-43.84062,-43.84062,-98.706874,-98.706874],["l",-23.726373,57.280531,-35.205547,84.993709],["l",159.695035,-36.949453,138.519859,-88.07085],["l",159.695035,36.949453,137.169752,91.330297],["l",38.579177,-159.019982,88.07085,-138.519859],["l",-38.579177,-159.019982,-91.031515,-137.293512],["l",-19.468466,149.026675,-28.692116,136.721194],["l",29.98889,162.578195,91.330297,137.169752],["l",-87.630331,118.574166,-76.388094,116.964873],["l",-137.704545,90.039194,-161.438924,32.739334],["l",-161.438924,-32.739334,-137.293512,-91.031515]];
export function nwRenderedGeometry(graph){
 if(!Array.isArray(graph?.streets)||graph.streets.length!==RENDERED.length)return false;
 const r=n=>Math.round(n*1e6)/1e6;
 return graph.streets.every((s,i)=>{const v=s?.type==='ring'?['r',r(s.c?.x),r(s.c?.z),r(s.r)]:s?.type==='line'?['l',r(s.a?.x),r(s.a?.z),r(s.b?.x),r(s.b?.z)]:[];
  return v.length===RENDERED[i].length&&v.every((x,j)=>x===RENDERED[i][j]);});
}
export function nwCrosswalk(graph){
 if(!Array.isArray(graph?.juncs)||!Array.isArray(graph?.streets))return null;
 const js=graph.juncs.filter(j=>j.signal===true&&Math.hypot(j.x-NW_JUNCTION.x,j.z-NW_JUNCTION.z)<.2);
 if(js.length!==1)return null;
 const j=js[0],m=(j.xw||[]).map((x,k)=>({x,k})).filter(({x})=>{
  const s=graph.streets[x.street];return s?.type==='ring'&&s.r===62&&Math.hypot(s.c.x,s.c.z)<.1&&x.side===-1&&Math.hypot(x.x-NW_CROSS_ZONE.x,x.z-NW_CROSS_ZONE.z)<.15;
 });
 return m.length===1?{junction:j,index:m[0].k}:null;
}
export function nwPoint(distance,dir=1){
 const d=Math.max(0,Math.min(NW_FAR,distance));let i=0;while(i<lengths.length-1&&(dir>0?d>=cum[i+1]:d>cum[i+1]))i++;
 const a=NW_OFFICER_PATH[i],b=NW_OFFICER_PATH[i+1],f=(d-cum[i])/lengths[i];
 return {x:a[0]+(b[0]-a[0])*f,z:a[1]+(b[1]-a[1])*f,yaw:Math.atan2((b[0]-a[0])*dir,(b[1]-a[1])*dir)};
}
export function nwCrossingRow(row){
 const EPS=.006;
 if(!Array.isArray(row)||row.length!==13||row[0]!=='rowan-hale'||row[7]!=='normal'||row[8]!=='aion-nw-crossing'||row[12]!==NW_LAYOUT_V||
  !['walk','wait','cross','far-rest','home'].includes(row[9])||![-1,1].includes(row[11])||!Number.isFinite(row[10])||row[10]<0||row[10]>NW_FAR+EPS||row[2]!==0||!Number.isSafeInteger(row[6])||row[6]<1)return null;
 const d=row[10],p=nwPoint(d,row[11]),phase=row[9],edge=row[11]>0?NW_CURB:NW_FAR;
 if(![row[1],row[3],row[4]].every(Number.isFinite)||Math.hypot(row[1]-p.x,row[3]-p.z)>.08||Math.abs(Math.atan2(Math.sin(row[4]-p.yaw),Math.cos(row[4]-p.yaw)))>.03||row[5]!==Number(phase==='walk'||phase==='cross'))return null;
 if(phase==='walk'&&d>NW_CURB+EPS||phase==='wait'&&Math.abs(d-edge)>EPS||phase==='cross'&&(d<NW_CURB-EPS||d>NW_FAR+EPS)||phase==='far-rest'&&(row[11]!==1||Math.abs(d-NW_FAR)>EPS)||phase==='home'&&(row[11]!==-1||d!==0))return null;
 return row;
}
export function nwCrossingActivity(row){
 return ({walk:row[11]>0?'Walking the northwest safety beat':'Returning to plaza beat',wait:'Waiting at the northwest crossing',cross:'Crossing the northwest ring road','far-rest':'Checking the northwest sidewalk',home:'Back on plaza beat'})[row[9]]||'';
}
export function canFinishNWVisual(previous,current,distance,receivedAt,startedAt,now){
 return !!nwCrossingRow(previous)&&previous[11]===-1&&['walk','home'].includes(previous[9])&&previous[10]<=2.8&&Array.isArray(current)&&current[0]===previous[0]&&current[6]>previous[6]&&current[7]==='normal'&&(current.length===8||current[8]==='aion-duty')&&current[1]>=-3&&current[1]<=1&&current[2]===0&&current[3]===59&&[distance,receivedAt,startedAt,now].every(Number.isFinite)&&distance>0&&distance<=2.8&&distance>=previous[10]-.01&&now>=receivedAt&&now-receivedAt<=3000&&now>=startedAt&&now-startedAt<=1800;
}
