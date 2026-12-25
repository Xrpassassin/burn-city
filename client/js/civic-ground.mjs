// Default XRPL civic ground material; explicit civicground=0 rolls back. Existing city geometry and district
// effects remain authoritative; no objects, nav surfaces or textures added.
export function civicGroundEnabled(query,planet){return !planet&&query.get('civicground')!=='0';}
export const CIVIC_GROUND_PROFILE=Object.freeze({slabWidth:1.2,slabLength:.65,fadeStart:320,fadeEnd:480});
// Staggered stone slabs, matte mineral color and small tone variation. Derivative
// fade suppresses fine joints/contrast before the slabs become subpixel. The
// existing ground's coarse weathering and terrain/zone overlays remain shared.
export const CIVIC_GROUND_GLSL=`
#ifdef CIVIC_GROUND
 float civicMix=1.-smoothstep(320.,480.,d);
 vec2 slab=p/vec2(1.2,.65);
 float detail=1.-smoothstep(.13,.55,max(fwidth(p.x),fwidth(p.y)));
 slab.x+=.5*mod(floor(slab.y),2.);
 vec2 sf=fract(slab);vec2 ed=min(sf,1.-sf);
 float edge=min(ed.x,ed.y);
 float joint=(1.-smoothstep(.012,.04,edge))*detail;
 float bevel=(smoothstep(.018,.04,edge)-smoothstep(.04,.075,edge))*detail;
 float tone=(h21(floor(slab))-.5)*detail;
 float stoneShade=(1.+.21*tone)*(1.-.18*joint+.04*bevel)*(.92+.16*vn(p*.7));
 vec3 serviceStone=mix(vec3(.014,.018,.025),vec3(.092,.098,.105),day)*stoneShade;
 vec3 courtStone=mix(vec3(.018,.02,.025),vec3(.135,.129,.117),day)*stoneShade;
 c=mix(c,serviceStone,civicMix);
 float civicCourt=0.,groundTransmission=1.;
#endif
`;
