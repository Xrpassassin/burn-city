// Exact visual site identity. No NPC/shared route or storage/purchase authority.
import {layoutVersion} from './city-layout-core.mjs';
const VERSION=1773016600,L=Object.freeze({x:27.19407020470121,z:62.65279359854421,yaw:.4095060042142514}),
 W=Object.freeze({x:-35.669748779298104,z:69.65169791198029,yaw:-1.963495408493621});
export const COFFEE_PIN=Object.freeze({layoutV:VERSION,legacy:L,canonical:W});
const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-6;
export const sameCoffeePose=(a,b)=>!!a&&!!b&&close(a.x,b.x)&&close(a.z,b.z)&&close(a.yaw,b.yaw);
export function coffeePinSite({scene,tier,eco,legacy,spots,free,surface}={}){
 if(scene!=='xrpl'||tier!=='low'||!Array.isArray(eco?.nodes)||!Array.isArray(eco?.pools)||layoutVersion(eco.nodes,eco.pools)!==VERSION||
 !sameCoffeePose(legacy,L)||!Array.isArray(spots)||typeof free!=='function'||typeof surface!=='function')return null;
 const exact=spots.filter(o=>sameCoffeePose({x:o.p.x+o.rx*6.3,z:o.p.z+o.rz*6.3,yaw:Math.atan2(o.rx,o.rz)},W));
 if(exact.length!==1)return null;
 const o=exact[0],claim={x:o.p.x+o.rx*10.8,z:o.p.z+o.rz*10.8,r:6.4};
 if(!free(claim.x,claim.z,claim.r)||!surface(W))return null;
 return {site:o,pose:W,claim};
}
