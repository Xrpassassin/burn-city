// Exact shared storefront geography for the current XRPL layout. A quality
// setting must never choose a different arcade. No shared NPC authority here.
import { layoutVersion } from './city-layout-core.mjs';
import { layoutShops } from './cityprops-core.mjs';
import { arcadeApproach } from './arcade-cabinet-core.mjs';
const VERSION=1773016600;
const legacy=Object.freeze({x:6.300000000000005,z:86,yaw:Math.PI/2});
const canonical=Object.freeze({x:-32.90851660487889,z:93.42606529354671,yaw:-.6203272017987087});
const cabinet=Object.freeze(layoutShops([{...canonical,id:'arcade'}]).arcade.at(-1));
const approach=Object.freeze(arcadeApproach(cabinet));
export const ARCADE_PIN=Object.freeze({layoutV:VERSION,legacy,canonical,cabinet,approach});
const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-6;
export const sameArcadePose=(a,b)=>!!a&&!!b&&close(a.x,b.x)&&close(a.z,b.z)&&close(a.yaw,b.yaw);
export function arcadePinSite({scene,tier,eco,legacy,spots,free,surface}={}){
 if(scene!=='xrpl'||tier!=='low'||!Array.isArray(eco?.nodes)||!Array.isArray(eco?.pools)||layoutVersion(eco.nodes,eco.pools)!==VERSION||
 !sameArcadePose(legacy,ARCADE_PIN.legacy)||!Array.isArray(spots)||typeof free!=='function'||typeof surface!=='function')return null;
 const exact=spots.filter(o=>o?.p&&[o.p.x,o.p.z,o.rx,o.rz].every(Number.isFinite)&&sameArcadePose({x:o.p.x+o.rx*6.3,z:o.p.z+o.rz*6.3,yaw:Math.atan2(o.rx,o.rz)},canonical));
 if(exact.length!==1)return null;
 const o=exact[0],claim={x:o.p.x+o.rx*10.8,z:o.p.z+o.rz*10.8,r:6.4};
 if(!free(claim.x,claim.z,claim.r)||!surface(canonical,approach))return null;
 return {site:o,pose:canonical,claim};
}
