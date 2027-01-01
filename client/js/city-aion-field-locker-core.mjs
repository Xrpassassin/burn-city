// Fixed optional field-supply locker beside Rowan's existing certified plaza
// beat. Not a dwelling, station interior, player property or purchase action.
import {isMapped,segmentBlocked,layoutVersion} from './city-layout-core.mjs';
import {distToStreet} from './traffic-core.mjs';
import {shopOccludes} from './walk-in-shop-core.mjs';
import {MART_LOCATION,canonicalMartForLayout} from './city-aion-mart-core.mjs';
import {readPublicMartStock,AION_MART_SKU} from './city-npc-economy-core.mjs';
const point=(x,z)=>Object.freeze({x,y:0,z});
export const FIELD_LOCKER=Object.freeze({id:'precinct-1-field-locker',scene:'xrpl',layoutV:MART_LOCATION.layoutV,endpoint:MART_LOCATION.route[0],center:point(-3.85,58.5),yaw:Math.atan2(.85,.5),width:.38,depth:.34,height:.72,footprint:.27,capacity:1,authority:false});
export const LOCKER_SCHEMA='burn-city-aion-mart-locker/1';
const g=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),segmentDist=(p,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,k=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));return g(p,{x:a.x+k*dx,z:a.z+k*dz});};
const sample=()=>[-.27,0,.27].flatMap(dx=>[-.27,0,.27].map(dz=>point(FIELD_LOCKER.center.x+dx,FIELD_LOCKER.center.z+dz)));
// The little locker is deliberately outside every existing route segment;
// no path, collision table or crossing zone is expanded or modified.
export function canonicalFieldLockerForLayout(full,scene){
 if(scene!=='xrpl'||canonicalMartForLayout(full,scene)!==MART_LOCATION||full.v!==FIELD_LOCKER.layoutV||g(FIELD_LOCKER.center,FIELD_LOCKER.endpoint)>1.1)return null;
 if(MART_LOCATION.route.slice(1).some((b,i)=>segmentDist(FIELD_LOCKER.center,MART_LOCATION.route[i],b)<FIELD_LOCKER.footprint+.42))return null;
 if(sample().some(p=>!isMapped(full,p)||segmentBlocked(full.index,p,p)||full.streets.some(s=>distToStreet(s,p.x,p.z)<2.85)))return null;
 return FIELD_LOCKER;
}
export function bindVisibleFieldLocker({scene,eco,shops,streets,colliders,taken,props,lights,groundAt,wet}={}){
 if(scene!=='xrpl'||!Array.isArray(eco?.nodes)||!Array.isArray(eco?.pools)||layoutVersion(eco.nodes,eco.pools)!==FIELD_LOCKER.layoutV||![shops,streets,colliders,taken,props,lights].every(Array.isArray)||typeof groundAt!=='function'||typeof wet!=='function'||shops.some(s=>!s.layout||!Array.isArray(s.layout.solids)))return null;
 const circles=[...colliders,...taken,...props.map(([x,z,r])=>({x,z,r})),...lights.map(([x,z])=>({x,z,r:.4}))];
 // A conservative square covers the rotated locker, while the circle test
 // accounts for all actual mounted tier objects. No new player collider.
 if(circles.some(q=>Number.isFinite(q.r)&&q.r>0&&g(q,FIELD_LOCKER.center)<q.r+Math.SQRT2*FIELD_LOCKER.footprint))return null;
 if(sample().some(p=>{const y=groundAt(p.x,p.z,3);return !Number.isFinite(y)||Math.abs(y)>.1||wet(p.x,p.z)||streets.some(s=>distToStreet(s,p.x,p.z)<2.85)||shops.some(s=>[.15,.4,.72].some(y=>shopOccludes(s.layout,{...p,y},{...p,y})));}))return null;
 return FIELD_LOCKER;
}
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const positive=x=>Number.isSafeInteger(x)&&x>0;
export function readPublicMartLocker(raw,stock,economy){
 const s=readPublicMartStock(stock,economy),last=economy?.state?.accounts?.['rowan-hale']?.lastVisit;
 if(!s||!exact(raw,['schema','npc','sku','location','layoutV','owned','carried','stored','revision','lastVisitSeq','lastArrivedAt','lastReturnedAt','automaticStorage','publicStorageAuthority'])||raw.schema!==LOCKER_SCHEMA||raw.npc!=='rowan-hale'||raw.sku!==AION_MART_SKU||raw.location!==FIELD_LOCKER.id||raw.layoutV!==FIELD_LOCKER.layoutV||raw.owned!==s.owned||!Number.isSafeInteger(raw.carried)||raw.carried<0||![0,1].includes(raw.stored)||raw.revision!==raw.stored||raw.carried+raw.stored!==raw.owned||typeof raw.automaticStorage!=='boolean'||raw.publicStorageAuthority!==false)return null;
 if(raw.stored===0){if(raw.lastVisitSeq!==0||raw.lastArrivedAt!==0||raw.lastReturnedAt!==0)return null;}
 else if(!last||!positive(raw.lastVisitSeq)||!positive(raw.lastArrivedAt)||!positive(raw.lastReturnedAt)||raw.lastReturnedAt<=raw.lastArrivedAt||raw.lastVisitSeq>last.visitSeq||raw.lastArrivedAt>last.arrivedAt||(raw.lastVisitSeq===last.visitSeq&&(raw.lastArrivedAt!==last.arrivedAt||raw.carried!==0)))return null;
 return Object.freeze({...raw});
}
// A placement-only receipt can legitimately arrive at the same credit
// revision. No different balance, stock or stale locker row may replace it.
export function lockerAdvance(prior,next,priorEconomy,nextEconomy,priorStock,nextStock){
 return !!prior&&!!next&&prior.revision===0&&next.revision===1&&prior.stored===0&&next.stored===1&&prior.carried===1&&next.carried===0&&prior.owned===next.owned&&prior.automaticStorage&&next.automaticStorage&&JSON.stringify(priorEconomy)===JSON.stringify(nextEconomy)&&JSON.stringify(priorStock)===JSON.stringify(nextStock);
}
