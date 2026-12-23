// Cosmetic Kenney CC0 yard dressing in each lot's front setback: a walk to the
// door, a tier-specific low fence with a gate gap and layered planting. No new
// colliders, so public paths and owned upgrades (reinforced floor, hatches,
// ponds) in the side and rear yards stay clear.
import {createEstateKitCache,ESTATE_KIT_YARD,estatesLowGraphics} from './estates-kit-models.mjs';

const LOT_W=20,LOT_D=18;
function doorOffset(lot){
 const f=lot.buildingFootprint;if(!f)return {x:0,z:2.5};
 const W=f.width-.6,D=f.depth-.6,doorX=lot.tier==='apartment'?0:-W*.24;
 return {x:doorX,z:D/2};
}
const CURB=Object.freeze({
 trailer:{path:'path-stone',fence:'fence-low',flower:'flower-yellow',width:.53,scale:.78},
 apartment:{path:'path-tile',fence:'fence-simple',flower:'flower-purple',width:.65,scale:.85},
 starter:{path:'path-stone',fence:'fence-simple',flower:'flower-red',width:.61,scale:.92},
 family:{path:'path-tile',fence:'fence-planks',flower:'flower-yellow',width:.66,scale:1},
 mansion:{path:'path-straight',fence:'fence-planks',flower:'flower-purple',width:.74,scale:1.14},
 cabin:{path:'path-wood',fence:'fence-low',flower:'flower-red',width:.6,scale:.9}
});
const FLOWERS=['flower-red','flower-yellow','flower-purple'];
const stageOf=v=>Number.isInteger(v)&&v>=0&&v<=5?v:0;
const lotSeed=id=>[...String(id)].reduce((sum,c)=>(Math.imul(sum,31)+c.charCodeAt(0))>>>0,0);

export function planEstateLotDressing(lot,{low=false,owned=false,upgradeIds=[],level=0}={}){
 const f=lot?.buildingFootprint;if(!f)return [];
 const upgrades=new Set(owned&&Array.isArray(upgradeIds)?upgradeIds:[]);
 const stage=owned?stageOf(level):0;
 const theme=CURB[lot.tier]||CURB.starter;
 const {x:doorX,z:front}=doorOffset(lot);
 const {x:ox,z:oz}=lot.position;
 const edgeX=(lot.dimensions?.width||LOT_W)/2-.45,edgeZ=(lot.dimensions?.depth||LOT_D)/2-.45;
 const props=[];
 const add=(id,x,z,s=1,ry=0,step=0,y=0)=>props.push({id,x:ox+x,y,z:oz+z,s,ry,step});
 const seed=lotSeed(lot.propertyId||lot.id||'lot');
 // Keep a straight, obvious route from the road to the door. The dedicated
 // porch upgrade supplies its own paving; never double-stack it.
 if(!upgrades.has('porch-lights')){
  const id=low?'path-stone':theme.path, full=id==='path-straight'||id==='path-tile';
  const from=front+.8,to=edgeZ-.45,n=Math.max(1,Math.floor((to-from)/(full?1.16:.86)));
  for(let i=0;i<=n;i++) add(id,doorX,from+(to-from)*i/n,1.1,0,0,.02);
 }
 if(!upgrades.has('privacy-fence')){
  const span=2.04,gate=1.95,kind=low?'fence-low':theme.fence;
  for(let x=-edgeX+span/2;x<edgeX;x+=span){
   if(Math.abs(x-doorX)<gate)continue;
   add(kind,x,edgeZ,2.04);
  }
  for(const side of [-1,1]){
   for(let z=edgeZ-span;z>front+.58;z-=span)add(kind,side*edgeX,z,2.04,Math.PI/2);
   add('fence-corner',side*edgeX,edgeZ,2.04,side>0?0:-Math.PI/2);
  }
 }
 // Two narrow planting wings instead of loose props scattered in the walk.
 // Stable frontage composition; small palette/angle changes by address.
 const depth=Math.max(1,edgeZ-front);
 const z0=front+depth*.24,z1=front+depth*.43,z2=front+depth*.65,z3=front+depth*.79;
 const color=FLOWERS[(FLOWERS.indexOf(theme.flower)+(seed%3===0?1:0))%3];
 for(const side of [-1,1]){
  const available=side>0?edgeX-doorX:edgeX+doorX;
  const wing=doorX+side*Math.min(available-.7,Math.max(2.8,available*theme.width));
  const inner=doorX+side*2.03;
  const outer=doorX+side*Math.min(available-.72,Math.abs(wing-doorX)+1.22);
  const angle=side*(.24+.07*(seed%5));
  add(low?'bush-small':'bush',wing,z1,2.78*theme.scale,angle);
  if(stage>=1)add('pot',inner,z0,2.45*theme.scale,angle,1);
  if(stage>=2){
   if(upgrades.has('flower-garden'))add('grass',wing,z2,2.24*theme.scale,angle,2);
   else {
    add(color,wing,z2,2.55*theme.scale,angle,2);
    if(!low)add(color,wing+side*.55,z2+.09,2.25*theme.scale,-angle,2);
   }
  }
  if(stage>=3)add('rock-flat',wing,z3,2.15*theme.scale,angle,3);
  if(stage>=4)add(low?'bush-small':'bush-detailed',outer,z2,3.12*theme.scale,angle,4);
  if(stage>=5){
   const landmark=lot.tier==='mansion'||lot.tier==='family'?'bush-detailed':lot.tier==='cabin'?'rock-flat':'pot';
   // A readable pair at the gate: formal topiaries, cabin stones, or courtyard pots.
   add(landmark,inner,z3,3.25*theme.scale,-angle,5);
   if(!low&&!upgrades.has('flower-garden'))add(theme.flower,outer,z3,2.32*theme.scale,-angle,5);
  }
 }
 return props;
}

export function createEstateLotDressing({THREE,parent,lots=[],kitCache=null,low=estatesLowGraphics()}={}){
 if(!THREE?.Group||!THREE?.Mesh||!parent?.add)throw TypeError('lot_dressing_dependencies_required');
 const root=new THREE.Group();root.name='estates-lot-dressing';parent.add(root);
 const cache=kitCache||createEstateKitCache(THREE);
 let disposed=false,generation=0,ready=Promise.resolve(),ownedIds=new Set(),upgradeMap=new Map(),levelMap=new Map(),presentationKey="";
 function planAll(){
  return lots.flatMap(lot=>planEstateLotDressing(lot,{
   low,owned:ownedIds.has(lot.propertyId||lot.id),
   upgradeIds:upgradeMap.get(lot.propertyId||lot.id)||[],
   level:levelMap.get(lot.propertyId||lot.id)||0
  }));
 }
 function clearMeshes(){
  const geos=new Set(),mats=new Set();
  root.traverse?.(n=>{
   if(!n.userData?.sharedModel){
    if(n.geometry)geos.add(n.geometry);
    for(const m of Array.isArray(n.material)?n.material:[n.material])if(m)mats.add(m);
   }
  });
  for(const child of [...root.children])root.remove(child);
  for(const g of geos)g.dispose?.();
  for(const m of mats)m.dispose?.();
 }
 function mount(planned,gen){
  if(disposed||gen!==generation)return;
  const ids=[...new Set(planned.map(p=>p.id))].filter(id=>ESTATE_KIT_YARD.includes(id));
  ready=(ids.length?cache.load(ids):Promise.resolve(new Map())).then(found=>{
   if(disposed||gen!==generation)return;
   clearMeshes();
   if(!found)return;
   const buckets=new Map();
   for(const prop of planned){
    const rec=found.get(prop.id);if(!rec)continue;
    rec.parts.forEach((part,i)=>{
     const key=prop.id+'|'+i;
     if(!buckets.has(key))buckets.set(key,{part,items:[]});
     buckets.get(key).items.push(prop);
    });
   }
   const tmp=THREE.Object3D?new THREE.Object3D():null;
   for(const {part,items} of buckets.values()){
    if(THREE.InstancedMesh&&tmp&&items.length>1){
     const mesh=new THREE.InstancedMesh(part.geometry,part.material,items.length);
     mesh.name='estates-yard-'+items[0].id;mesh.frustumCulled=true;mesh.userData.sharedModel=true;
     items.forEach((p,i)=>{
      tmp.position.set(p.x,p.y,p.z);tmp.rotation.set(0,p.ry||0,0);tmp.scale.set(p.s,p.s,p.s);tmp.updateMatrix();
      mesh.setMatrixAt(i,tmp.matrix);
     });
     mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere?.();root.add(mesh);
    }else for(const p of items){
     const m=new THREE.Mesh(part.geometry,part.material);m.userData.sharedModel=true;
     m.position.set(p.x,p.y,p.z);m.rotation.y=p.ry||0;m.scale.setScalar(p.s);root.add(m);
    }
   }
  }).catch(()=>{});
 }
 function setPresentation({owned=null,upgrades=null,levels=null}={}){
  if(disposed)return false;
  if(owned)ownedIds=owned instanceof Set?owned:new Set(owned);
  if(upgrades)upgradeMap=upgrades instanceof Map?upgrades:new Map(Object.entries(upgrades||{}));
  if(levels)levelMap=levels instanceof Map?levels:new Map(Object.entries(levels));
  const key=[...ownedIds].sort().join(',')+'||'+[...upgradeMap.entries()].map(([id,ids])=>id+':'+(ids||[]).join('+')).sort().join(';')+'||'+[...levelMap.entries()].filter(([id,v])=>ownedIds.has(id)&&stageOf(v)>0).map(([id,v])=>id+':'+v).sort().join(';');
  if(key===presentationKey)return false;
  presentationKey=key;
  const planned=planAll();
  generation++;mount(planned,generation);
  return true;
 }
 const planned=planAll();
 mount(planned,generation);
 function dispose(){
  disposed=true;clearMeshes();root.removeFromParent?.();
  if(!kitCache)cache.dispose();
 }
 return Object.freeze({root,plannedCount:planned.length,get ready(){return ready;},setPresentation,dispose,get low(){return low;}});
}
