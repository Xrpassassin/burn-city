// Optional XRPL art-direction preview. A bounded grade at twilight, not a time or weather override.
const clamp=v=>Math.min(1,Math.max(0,v));
const smooth=(a,b,v)=>{const x=clamp((v-a)/(b-a));return x*x*(3-2*x);};
export function emberVistaEnabled(query,planet){return !planet&&query.get('embervista')==='1';}
export function emberVistaStrength(day,storm){
 // Day slider: 0 night, 1 full daylight. Peak near the existing low sunset sun.
 if(!Number.isFinite(day)||!Number.isFinite(storm))return 0;
 return smooth(.08,.28,day)*(1-smooth(.34,.68,day))*(1-.94*clamp(storm));
}
// The warm façade core is an accent only on the existing named fire landmarks.
export function emberVistaCore(name){return name==='BURN'||name==='XRPyro';}
