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

// A comparison switch within the XRPL art preview; never alters the default city.
export function emberRailEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberrails')!=='0';}
// Preserve the incoming activity hue, but make the rail look like a dark metal
// conduit with a coloured upper shoulder rather than a white additive tube.
// The translucent shell still reveals the independent verified LP gold core.
// Unit-length normal is in world space; u is the existing tube's path UV.
export const EMBER_RAIL_SURFACE_GLSL=`
vec4 emberRail(vec3 activity,float opacity,vec3 normal,float u,float sections){
 vec3 n=normalize(normal);
 float top=smoothstep(-.25,.55,n.y);
 float edge=pow(max(0.,dot(n,normalize(vec3(.42,.78,-.35)))),6.);
 float seam=1.-smoothstep(.015,.09,abs(fract(u*sections)-.5));
 vec3 metal=vec3(.035,.045,.066)*(1.-.32*seam);
 vec3 paint=activity*(.23+.47*top)*(1.-.16*seam);
 return vec4(metal+paint+activity*.12*edge,opacity*(.79+.12*(1.-top)));
}
`;
export const EMBER_RAIL_CORE_WHITE=.18;
export const EMBER_RAIL_CORE_GAIN=.64;

// Architectural readability is staged with the same XRPL preview. Separate
// comparison flag lets reviewers isolate the landmark treatment from rails.
export function emberArchitectureEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberarchitecture')!=='0';}
export const EMBER_LANDMARK_TRIM=Object.freeze({ledge:.22,fin:.10,spire:.24,crown:.38,edge:.16});
