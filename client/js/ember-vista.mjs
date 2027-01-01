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

// Optical polish only: retain the existing fire grades, geometry, particle
// population, spread, sizes, hues and timing. Reduce additive saturation so
// the crown and mullions remain visible through the hot plumes.
export function emberFireEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberfire')!=='0';}
const EMBER_FIRE_LEGACY=Object.freeze({plume:1,embers:1,light:1,sheath:1});
const EMBER_FIRE_VISTA=Object.freeze({plume:.60,embers:.52,light:.68,sheath:.36});
export function emberFireStyle(enabled,name){return enabled&&emberVistaCore(name)?EMBER_FIRE_VISTA:EMBER_FIRE_LEGACY;}

// Waterfront palette only. Share the existing twilight grade; no new reflection pass.
export function emberWaterEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberwater')!=='0';}

// A material-only treatment for the existing XRPL singularities: the radius,
// altitude, orientation, count and picking remain governed by amm-lock data.
export function emberBlackHoleEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberblackhole')!=='0';}

// Landscape preview uses existing placement, instance counts, tint-independent
// RNG consumption and colliders. A separate switch supports exact A/B tests.
export function emberLandscapeEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberlandscape')!=='0';}
export const EMBER_FOLIAGE=Object.freeze([0x527447,0x63834d,0x456546,0x71874e,0x3e684e]);

// Existing street-facing procedural facade only: no layout or collision changes.
export function emberStreetEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberstreet')!=='0';}

// The XRP civic tower gets load-bearing-looking tapered ribs in place of its
// existing floating-looking neon fins, safely inside the same cylinder collider.
export function emberHubEnabled(query,planet){return emberVistaEnabled(query,planet)&&query.get('emberhub')!=='0';}
export function emberHubRibVertex(x,y,z,w,height){
 const t=y+.5; // unit BoxGeometry coordinates
 return [w*(x>0?1.035-.13*t:.80-.11*t),.5+t*(height*.90-.5),z*w*.10];
}

// Experimental roof massing, isolated from the released civic preview. Keep
// the old base radius and maximum height, and only treat built-out fire
// landmarks: plain / pencil or under-construction silhouettes are untouched.
export function emberCrownEnabled(query,planet){return emberArchitectureEnabled(query,planet)&&query.get('embercrown')==='1';}
export function emberCrownEligible(name,tier,plain,pencil,minor){
 return emberVistaCore(name)&&tier>=2&&!plain&&!pencil&&!minor;
}
// Radius and elevation fractions for a faceted roof service core. Tall walls,
// chamfered shoulders and a small antenna transition replace the giant cone.
// No radial profile exceeds the original base or extends beyond the spire top.
const CROWN_PROFILE=Object.freeze([[0,0],[1,0],[1,.08],[.88,.13],[.88,.40],[.68,.45],[.68,.64],[.45,.70],[.45,.85],[.24,.90],[.10,.98],[0,1]].map(Object.freeze));
export function emberCrownProfile(radius,height){
 return CROWN_PROFILE.map(([r,y])=>[radius*r,height*(y-.5)]);
}
