// Presentation only: BURN's exact issuer/currency selects its single landmark.
// Other tokens keep their independently verified figures and lock cards.
import {blackHoleRadius} from './blackhole-radius.mjs';
import {blackHoleAltitude} from './blackhole-altitude.mjs';
export const BURN_KEY='rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000';
export const JOURNEY_RADIUS_SCALE=1.28;
export const JOURNEY_RISE_METRES=215.62;
export const JOURNEY_HORIZON_SECONDS=6.2;
export const isJourney=(q,planet=null)=>!planet&&q.get('burnjourney')==='1';
export const targetAllowed=(preview,token,key)=>!preview||(token==='BURN'&&key===BURN_KEY);
export function landmark({preview,token,key,rooftop,fraction,status}){
 if(!targetAllowed(preview,token,key)||!(fraction>0))return null;
 const originalR=blackHoleRadius({fraction,status,token});
 const verified=['verified','estimated','manual'].includes(status);
 const originalY=blackHoleAltitude({rooftop,radius:originalR,fraction,verified});
 if(!preview)return {R:originalR,y:originalY};
 const R=originalR*JOURNEY_RADIUS_SCALE;
 return {R,y:Math.max(originalY+JOURNEY_RISE_METRES,blackHoleAltitude({rooftop,radius:R,fraction,verified}))};
}
