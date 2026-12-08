import { shapeH, shapeW } from './tower-shape-core.mjs';
export const MAX_PROJECTS = 50;
export const MAX_RAILS = 100;
const num = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export const towerDimensions = record => ({
 // Use the shared logarithmic architecture with a USD ruler; fixed survey
 // footprint for unknown liquidity, visibly distinguished on the tower card.
 w: num(record.liquidityUsd) ? shapeW(record.liquidityUsd / 35) * 1.35 : 2.1,
 h: num(record.marketCapUsd) ? shapeH(record.marketCapUsd / 5000) : 10,
});
export function layoutUniverse(snapshot, origin) {
 const native = {...snapshot.native, x:origin.x,z:origin.z,native:true,w:10,h:110};
 const projects = snapshot.projects.slice(0,MAX_PROJECTS).map((p,i)=>{
  const angle=i*Math.PI*(3-Math.sqrt(5)), radius=25*Math.sqrt(i+2);
  let x=radius*Math.cos(angle),z=radius*Math.sin(angle);
  if(z>18&&z<115&&Math.abs(x)<27)x=(x<0?-1:1)*27;
  return {...p,...towerDimensions(p),rank:i+1,x:origin.x+x,z:origin.z+z};
 });
 const towers=[native,...projects], byId=new Map(towers.map(t=>[t.id,t]));
 const rails=snapshot.pools.slice(0,MAX_RAILS).flatMap(p=>{
  const a=byId.get(p.a),b=byId.get(p.b);
  if(!a||!b||a===b||!num(p.liquidityUsd))return [];
  return [{...p,a,b,width:Math.min(2,.1+Math.log10(Math.max(1,p.liquidityUsd))*.14),
   heat:num(p.volume24hUsd)?Math.min(1,Math.log10(1+p.volume24hUsd)/7):null}];
 });
 return {towers,rails};
}
