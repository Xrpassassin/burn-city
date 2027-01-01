// Pure surface treatment for existing Estates asphalt and road-cap decks.
// No road graph, collision, access, or lot mutation. Use canonical city
// weather objects by reference; preserve the original material on box sides.
import {streetFxChunks} from './street-fx.mjs';
export function estatesRoadArtEnabled(query,city){
 return city==='xrpl'&&query.get('estateroadart')!=='0';
}
const NOISE='float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}';
const profiles=Object.freeze({
 'road-main-north-south':{axis:'z',width:8,length:180,gaps:[[8,4.8]]},
 'road-main-east-west':{axis:'x',width:7,length:150,gaps:[[-56,4.3],[0,5.3],[56,4.3]]},
 'road-east-loop':{axis:'z',width:6,length:94,gaps:[[0,4.8]]},
 'road-west-loop':{axis:'z',width:6,length:94,gaps:[[0,4.8]]},
 'primary-bridge':{axis:'z',width:12,length:52,gaps:[[23,6]]},
 'estates-city-bridge-deck':{axis:'x',width:10,length:210,gaps:[[102,8]]},
 'estates-island-connector-deck':{axis:'z',width:10,length:29,gaps:[[10,6],[-9,6]]}
});
export function estatesRoadProfile(id){return profiles[id]??null;}
// Same material groups and draw count whether boot batches the hidden island
// before admission or not. Shared modes derive immutable existing profile
// coordinates from world position, rather than the first source mesh's UVs.
const ISLAND_ROADS=Object.freeze({axis:'z',width:8,length:180,mode:1});
const PRIMARY=Object.freeze({axis:'z',width:12,length:52,mode:2});
export const ESTATES_SHARED_BRIDGE_ART=Object.freeze({axis:'x',width:10,length:210,mode:3});
export function estatesRoadArtProfile(id){
 if(id==='primary-bridge')return PRIMARY;
 if(id==='estates-city-bridge-deck'||id==='estates-island-connector-deck')return ESTATES_SHARED_BRIDGE_ART;
 if(profiles[id]&&id.startsWith('road-'))return ISLAND_ROADS;
 return null;
}
export function installEstatesRoadArt(material,U,profile,{low=false,query=new URLSearchParams(),originX=0}={}){
 if(!profile||!U?.day||!U?.wet||!U?.t||!U?.storm||!U?.flash||!U?.sunD)return false;
 const {axis,width,length,gaps=[],deckTop=-999,mode=0}=profile;
 if(!['x','z'].includes(axis)||!Number.isFinite(width)||!Number.isFinite(length)||width<5||length<2)return false;
 const fx=streetFxChunks(low?'low':'medium',query.toString());
 const gap=i=>{const [at,half]=gaps[i]??[0,-1];return {value:{x:at,y:half}};};
 material.userData??={};material.userData.estatesRoadArtMode=mode;
 material.customProgramCacheKey=()=>`bc-estates-road-v1-${fx.cfg.low}-${fx.cfg.wet}-${fx.cfg.wear}-${fx.cfg.fade}`;
 material.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{bcEstateDay:U.day,bcEstateWet:U.wet,bcEstateT:U.t,storm:U.storm,flash:U.flash,sunD:U.sunD,bcEstAxis:{value:axis==='x'?0:1},bcEstWidth:{value:width},bcEstLength:{value:length},bcEstDeckTop:{value:deckTop},bcEstMode:{value:mode},bcEstOriginX:{value:originX},bcEstGap0:gap(0),bcEstGap1:gap(1),bcEstGap2:gap(2)});
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 bcEstP,bcEstWorld; varying float bcEstTop;\n'+fx.road.vpars)
   .replace('#include <begin_vertex>','#include <begin_vertex>\nbcEstP=position; bcEstTop=normal.y; bcEstWorld=(modelMatrix*vec4(position,1.)).xyz;\n'+fx.road.vmain);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 bcEstP,bcEstWorld; varying float bcEstTop;
uniform float bcEstateDay,bcEstateWet,bcEstateT,bcEstAxis,bcEstWidth,bcEstLength,bcEstDeckTop,bcEstMode,bcEstOriginX;
uniform vec2 bcEstGap0,bcEstGap1,bcEstGap2;
float estateGap(float v,vec2 g){return g.y<0.?1.:smoothstep(g.y-.3,g.y+.25,abs(v-g.x));}
${NOISE}
${fx.road.fpars}`).replace('#include <opaque_fragment>',`
   float day=clamp(bcEstateDay,0.,1.),wet=clamp(bcEstateWet,0.,1.),t=bcEstateT;
   float sx=mix(bcEstP.z,bcEstP.x,bcEstAxis),v=mix(bcEstP.x,bcEstP.z,bcEstAxis),width=bcEstWidth,len=bcEstLength;
   float jGap=estateGap(v,bcEstGap0)*estateGap(v,bcEstGap1)*estateGap(v,bcEstGap2);
   float deckMask=bcEstDeckTop< -900.?1.:1.-step(.015,abs(bcEstP.y-bcEstDeckTop));
   vec3 q=bcEstWorld-vec3(bcEstOriginX,0.,0.);
   // Shared asphalt group: same original four box tops and existing
   // crossing levels (.18 cross-street, .16 north/south and loops).
   if(bcEstMode>.5&&bcEstMode<1.5){
    if(abs(q.y-.18)<.009&&abs(q.z-8.)<=3.5+.01&&abs(q.x)<=75.+.01){
     sx=q.z-8.;v=q.x;width=7.;len=150.;
     jGap=estateGap(v,vec2(-56.,4.3))*estateGap(v,vec2(0.,5.3))*estateGap(v,vec2(56.,4.3));deckMask=1.;
    }else{
     bool loop=abs(q.x)>28.;float cx=loop?sign(q.x)*56.:0.;
     sx=q.x-cx;v=q.z-(loop?8.:0.);width=loop?6.:8.;len=loop?94.:180.;
     jGap=estateGap(v,vec2(loop?0.:8.,4.8));
     deckMask=(abs(q.y-.16)<.009&&abs(sx)<=width*.5+.01&&abs(v)<=len*.5+.01)?1.:0.;
    }
   }else if(bcEstMode>1.5&&bcEstMode<2.5){
    sx=q.x;v=q.z-159.;width=12.;len=52.;
    jGap=estateGap(v,vec2(23.,6.));deckMask=(abs(q.y-.8)<.009&&abs(sx)<=6.+.01&&abs(v)<=26.+.01)?1.:0.;
   }else if(bcEstMode>2.5){
    // Same existing stone material also paints the gate sign. Exact
    // cap heights and footprint exclude its top and every side face.
    if(abs(q.y-.33)<.009&&abs(q.x)<=5.+.01&&abs(q.z-173.5)<=14.5+.01){
     sx=q.x;v=q.z-173.5;width=10.;len=29.;
     jGap=estateGap(v,vec2(10.,6.))*estateGap(v,vec2(-9.,6.));deckMask=1.;
    }else{
     sx=q.z-188.;v=q.x+105.;width=10.;len=210.;
     jGap=estateGap(v,vec2(102.,8.));deckMask=(abs(q.y-.29)<.009&&abs(sx)<=5.+.01&&abs(v)<=105.+.01)?1.:0.;
    }
   }
   float a=abs(sx),e=a-(width*.5-.45),lit=mix(1.,2.5,day);
   vec2 p=vec2(sx,v);float n=vn(p*3.1)*.55+vn(p*13.)*.3+h21(floor(p*40.))*.15;
   vec3 c=vec3(.036,.039,.046)*lit*(.82+.36*n);
   float wear=exp(-((abs(a-width*.24)-.5)*(abs(a-width*.24)-.5))/.0484);c*=1.-.12*wear;
   c+=vec3(.5,.55,.65)*step(.985,h21(floor(p*55.)))*.05*lit;
   float endGap=smoothstep(.18,.4,len*.5-abs(v));
   float aa=max(fwidth(sx),.014);
   float amber=(1.-smoothstep(.045-aa,.045+aa,abs(a-.13)))*endGap*jGap;
   float white=(1.-smoothstep(.045-aa,.045+aa,abs(a-(width*.5-.42))))*endGap*jGap;
   c=mix(c,vec3(.95,.62,.2)*mix(.55,1.,day),amber*.85);
   c=mix(c,vec3(.86,.86,.82)*mix(.55,1.,day),white*.8);
   c=mix(c,c*.65+vec3(.02,.03,.05),wet*.5);
   ${fx.road.fmain}
   outgoingLight=mix(outgoingLight,c,step(.99,bcEstTop)*deckMask);
   #include <opaque_fragment>`);
 };
 return true;
}
// Clone only the cross-city deck's shared structural material. All other
// meshes, walls, bridge rails and posts retain their previous material.
export function applyEstatesRoadArt(mesh,U,profile,options){
 if(!mesh?.material?.clone||!profile)return false;
 const art=mesh.material.clone();
 if(!installEstatesRoadArt(art,U,profile,options)){art.dispose?.();return false;}
 mesh.material=art;
 return true;
}
