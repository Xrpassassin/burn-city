// Read-only, version-pinned canonical location dependency. This registry
// neither creates a shop nor authorizes any visit, purchase, or NPC movement.
// Current actual Main Street mart is identical across audited XRPL tiers;
// coffee and arcade aren't. A different layout must be certified separately.
import {isMapped,segmentBlocked,layoutVersion} from './city-layout-core.mjs';
import {distToStreet,findJunctions,STOP,streetAt,mOn,streetLen} from './traffic-core.mjs';
import {MAIN_STREET_WALLS,MAIN_STREET_FIXTURES,makeWalkInShop,worldShopPoint,shopOccludes} from './walk-in-shop-core.mjs';

const VERSION=1773016600,ANCHOR=Object.freeze({x:14.635522046314144,y:0,z:66.71350308919367,yaw:.21595761711747735});
const BASE_SOLIDS=Object.freeze([...MAIN_STREET_WALLS,...MAIN_STREET_FIXTURES.mart]);
// Actual optional high profile imported refrigerator collision. The union is
// conservative; an unrecognized amended asset/shell fails closed.
const HIGH_SOLID=Object.freeze([1.0745589655989551,1.5,.7295352981883175,-3.8,.772,7.74]);
const shell=makeWalkInShop(ANCHOR,ANCHOR.yaw,{walls:MAIN_STREET_WALLS,furniture:[...MAIN_STREET_FIXTURES.mart,HIGH_SOLID]});
const point=(x,z)=>Object.freeze({x,y:0,z});
const local=(x,z)=>Object.freeze(worldShopPoint(shell,x,0,z));
const approach=local(2.6,-.8),door=local(2.6,-.2),inside=local(2.6,3.2),counter=local(2.6,6.2);
const route=Object.freeze([point(-3,59),point(4,58.8),point(4.2,66.5),point(10,65.1),approach,door,inside,counter]);
export const MART_LOCATION=Object.freeze({id:'mart',scene:'xrpl',layoutV:VERSION,anchor:ANCHOR,approach,door,inside,counter,route,
  northCrossing:Object.freeze({junction:point(0,62),zebra:point(3.99722569,61.87101249),curb:route[1],farCurb:route[2]}),
  solids:Object.freeze([...BASE_SOLIDS,HIGH_SOLID]),visitAuthority:false,shopAuthority:false});
const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-6;
const pose=(a,b)=>a&&close(a.x,b.x)&&close(a.z,b.z);
const sameBox=(a,b)=>Array.isArray(a)&&a.length===6&&a.every((v,i)=>close(v,b[i]));

function samples(visit){
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/.1);
  for(let k=0;k<=n;k++)if(!visit(point(a.x+(b.x-a.x)*k/n,a.z+(b.z-a.z)*k/n),i===2))return false;
 }
 return true;
}
function realNorthZebra(streets){
 if(!Array.isArray(streets))return false;
 const list=findJunctions(streets).filter(j=>Math.hypot(j.x,j.z-62)<.2&&j.s.length===2);
 if(list.length!==1)return false;
 const j=list[0],ring=j.s.filter(i=>streets[i].type==='ring'&&streets[i].r===62&&Math.hypot(streets[i].c.x,streets[i].c.z)<.1);
 if(ring.length!==1)return false;
 const s=streets[ring[0]],m=mOn(s,j.x,j.z),len=streetLen(s);
 return [1,-1].map(side=>streetAt(s,(m+side*(STOP-1.6)+len)%len)).some(p=>Math.hypot(p.x-MART_LOCATION.northCrossing.zebra.x,p.z-MART_LOCATION.northCrossing.zebra.z)<.02);
}
// The server accepts only its own current layout. No client coordinates or
// readiness claims can populate this registry. It is not added to fight shops[].
export function canonicalMartForLayout(full,scene){
 if(scene!=='xrpl'||full?.v!==VERSION||!full.index||!realNorthZebra(full.streets))return null;
 if(!samples((p,cross)=>isMapped(full,p)&&!segmentBlocked(full.index,p,p)&&(cross||full.streets.every(s=>distToStreet(s,p.x,p.z)>=2.85))))return null;
 return MART_LOCATION;
}
// Client-side observation only; does not send or decide authority. Require
// same version, exact actually mounted store and geometry, all route points
// are currently dry/flat and no physical obstacles inside the body margin.
export function bindVisibleMart({scene,eco,shops,streets,colliders,taken,props,lights,groundAt,wet}={}){
 if(scene!=='xrpl'||!Array.isArray(eco?.nodes)||!Array.isArray(eco?.pools)||layoutVersion(eco.nodes,eco.pools)!==VERSION||
  ![shops,streets,colliders,taken,props,lights].every(Array.isArray)||typeof groundAt!=='function'||typeof wet!=='function'||!realNorthZebra(streets))return null;
 const list=shops.filter(s=>s.id==='mart'),s=list[0],solids=s?.layout?.solids;
 if(list.length!==1||!pose(s,ANCHOR)||!close(s.yaw,ANCHOR.yaw)||!pose(s.door,door)||!Array.isArray(solids)||
  ![BASE_SOLIDS.length,BASE_SOLIDS.length+1].includes(solids.length)||!BASE_SOLIDS.every((b,i)=>sameBox(solids[i],b))||
  (solids.length>BASE_SOLIDS.length&&!sameBox(solids.at(-1),HIGH_SOLID)))return null;
 // Other storefronts also remain genuine local physical blockers. A malformed
 // shell never grants location readiness, even if the mart itself matches.
 if(shops.some(s=>!s.layout||!Array.isArray(s.layout.solids)))return null;
 const own={x:ANCHOR.x+Math.sin(ANCHOR.yaw)*4.5,z:ANCHOR.z+Math.cos(ANCHOR.yaw)*4.5,r:6.4};
 const circles=[...colliders,...taken.filter(q=>!(pose(q,own)&&close(q.r,own.r))),...props.map(([x,z,r])=>({x,z,r})),...lights.map(([x,z])=>({x,z,r:.4}))];
 if(!samples((p,cross)=>{
  if(!Number.isFinite(groundAt(p.x,p.z,3))||Math.abs(groundAt(p.x,p.z,3))>.1||wet(p.x,p.z)||
    (!cross&&streets.some(s=>distToStreet(s,p.x,p.z)<2.85)))return false;
  if(circles.some(q=>Number.isFinite(q.r)&&q.r>0&&Math.hypot(q.x-p.x,q.z-p.z)<q.r+.42))return false;
  return !shops.some(s=>[.25,1,1.65].some(y=>[-.39,0,.39].some(dx=>[-.39,0,.39].some(dz=>{
   const at={x:p.x+dx,y,z:p.z+dz};return shopOccludes(s.layout,at,at);
  }))));
 }))return null;
 return MART_LOCATION;
}
