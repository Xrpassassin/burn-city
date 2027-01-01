import { readFileSync, writeFileSync } from 'node:fs';
import { buildEstatesIslandScene } from '../client/js/estates-island-scene.mjs';
import { planEstateYards } from '../client/js/estates-yard-grid.mjs';
import { planEstateLotDressing } from '../client/js/estates-lot-dressing.mjs';
import { estateUpgradeExteriorParts, ESTATE_EXTERIOR_ITEM_IDS } from '../client/js/estates-tycoon-architecture.mjs';
const source=new URL('../client/data/estate-catalog.json', import.meta.url);
const scene=buildEstatesIslandScene({catalog:JSON.parse(readFileSync(source)),seed:20261024});
const yards=planEstateYards(scene);
const box=(x,z,w,d)=>[x-w/2,z-d/2,x+w/2,z+d/2];
const blocked=scene.lots.flatMap(lot=>{
  if(!lot.propertyId)return [];
  const {x,z}=lot.position;
  const props=[false,true].flatMap(low=>planEstateLotDressing(lot,{owned:true,level:5,low}));
  const fixtures=ESTATE_EXTERIOR_ITEM_IDS.flatMap(id=>estateUpgradeExteriorParts(lot,[id]));
  return [...props.map(p=>box(p.x,p.z,2.8,2.8)),
    ...fixtures.filter(p=>p.placement==='yard').map(p=>box(x+p.x,z+p.z,Math.max(p.w,.8)+1,Math.max(p.d,.8)+1))];
});
const plots={};
for(const [id,{origin,cells}] of yards){
  const safe=[...cells.values()].filter(c=>{
    const x=c.x+origin.x,z=c.z+origin.z;
    return !blocked.some(([a,b,d,e])=>x<d&&x+1>a&&z<e&&z+1>b);
  });
  // Flood from surviving base cells. Where the house and fixtures use the
  // entire base, reserve the first contiguous side yard at the initial tier.
  const pool=new Map(safe.map(c=>[c.x+':'+c.z,c]));
  const components=[];
  for(const start of safe){
    if(!pool.delete(start.x+':'+start.z))continue;
    const group=[start];
    for(const c of group)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const k=(c.x+dx)+':'+(c.z+dz), next=pool.get(k);
      if(next){pool.delete(k);group.push(next);}
    }
    components.push(group);
  }
  components.sort((a,b)=>b.length-a.length);
  const largest=components[0];
  if(!largest||largest.length<12)throw Error('Insufficient safe yard for '+id);
  const base=Math.min(largest.length-5,Math.max(12,largest.filter(c=>c.level===0).length));
  const valid=largest.map((c,i)=>({...c,level:i<base?0:1+Math.floor((i-base)*5/(largest.length-base))}));
  plots[id]=[origin.x,origin.z,valid.flatMap(c=>[c.x,c.z,c.level])];
}
const out=JSON.stringify({version:1,plots})+'\n';
const dest=new URL('../client/data/estates-yard-zones-v1.json',import.meta.url);
if(process.argv.includes('--check')){
  if(readFileSync(dest,'utf8')!==out)throw Error('Yard zones drifted; preserve v1 placements, never silently regenerate.');
}else writeFileSync(dest,out,{flag:'wx'});
