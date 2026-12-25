// Original classical landmark preview. Match the complete issued-currency
// identity, never a ticker alone. Separate opt-in flags for each landmark.
export const MAUSOLEUM_KEYS=Object.freeze({
 BURN:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
 IMM:'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP-IMM',
 PYRO:'rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va-58525079726F0000000000000000000000000000',
});
export const MAUSOLEUM_PROFILES=Object.freeze({
 [MAUSOLEUM_KEYS.BURN]:Object.freeze({name:'BURN',title:'PYRETHEUM',accent:0xff8a35,stone:0xd2c0a5,shadow:0x786759,flag:'mausoleum',order:'burn',enabled:true}),
 [MAUSOLEUM_KEYS.IMM]:Object.freeze({name:'IMM',title:'MARBLE MEMORIAL',accent:0x74bfff,stone:0xe0e6e9,shadow:0x9daebd,flag:'immmausoleum',order:'ionic',enabled:true}),
 [MAUSOLEUM_KEYS.PYRO]:Object.freeze({name:'XRPyro',title:'VOLCANIC MEMORIAL',accent:0xff471d,stone:0x705753,shadow:0x382b2b,flag:'pyromausoleum',order:'doric',enabled:true}),
});
export function mausoleumProfile(node,query,planet){const p=MAUSOLEUM_PROFILES[node?.key];return !planet&&p?.enabled&&query.get(p.flag)==='1'&&node.name===p.name?p:null;}
// Retain original rib count. Each original base rib becomes a classical
// giant-order pilaster/column, bounded INSIDE the original tower collider.
export function columnPlan(width,height,sides){const radius=Math.min(width*.105,.82),center=width*.91;return {radius,center,height:height*.94,foot:height*.025,sides,radialSegments:16};}
export function makeClassicalColumn(THREE,plan){
 const {radius:r,height:h,radialSegments:seg}=plan;
 // A broad plinth, stepped torus, shaft with shallow entasis, and ordered
 // necking/abacus. Low-poly original mesh: no imported column rig or material.
 const rings=[[0,0],[1,0],[1,.025],[.90,.035],[.84,.055],[.75,.075],[.72,.11],[.75,.30],[.68,.67],[.62,.875],[.70,.90],[.73,.925],[.90,.95],[1,.965],[1,1],[0,1]];
 const geo=new THREE.LatheGeometry(rings.map(([rr,y])=>new THREE.Vector2(rr*r,(y-.5)*h)),seg);
 const pos=geo.attributes.position,uv=geo.attributes.uv;
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i),t=y/h+.5,rr=Math.hypot(x,z);if(t>.105&&t<.88&&rr>1e-5){const a=Math.atan2(x,z);const flute=1-.075*(.5+.5*Math.cos(a*8));pos.setXYZ(i,x*flute,y,z*flute);}uv.setXY(i,uv.getX(i)*Math.max(1,Math.PI*2*r/2.1),uv.getY(i)*h/2.7);}
 pos.needsUpdate=true;uv.needsUpdate=true;geo.computeVertexNormals();
 // Match standard CylinderGeometry attribute ordering for existing batching.
 geo.deleteAttribute('uv');geo.setAttribute('uv',uv);return geo;
}
// Reuse the exact original ledge envelope (.6 m, 1.18r maximum) and
// plinth envelope (.5 m, 2.05w maximum). Original bounded mouldings, not extra
// climbable or collidable objects; the existing walk/entry remains unchanged.
function latheTrim(THREE,points,sides){const g=new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r,y)),sides);const uv=g.attributes.uv;g.deleteAttribute('uv');g.setAttribute('uv',uv);return g;}
export function makeClassicalCornice(THREE,r,sides){return latheTrim(THREE,[[0,-.3],[r*1.18,-.3],[r*1.18,-.21],[r*1.10,-.17],[r*1.10,-.06],[r*1.16,-.01],[r*1.16,.16],[r*1.14,.3],[0,.3]],sides);}
export function makeClassicalPlinth(THREE,w){return latheTrim(THREE,[[0,-.25],[w*2.05,-.25],[w*2.05,-.11],[w*1.99,-.11],[w*1.99,.01],[w*1.92,.01],[w*1.92,.13],[w*1.85,.13],[w*1.85,.25],[0,.25]],40);}
export function flatMausoleumShaft(geometry){const flat=geometry.index?geometry.toNonIndexed():geometry.clone();flat.computeVertexNormals();return flat;}
export function mausoleumEntranceDirection(sides){const a=Math.PI/sides+(sides===4?Math.PI/4:0);return [Math.sin(a),Math.cos(a)];}
export function scaleStoneUV(geo,sx,sy=sx){const uv=geo.attributes.uv;if(uv){for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*sx,uv.getY(i)*sy);uv.needsUpdate=true;}return geo;}
export async function loadMausoleumTextures(THREE,renderer){
 const loader=new THREE.TextureLoader();let loaded=true;
 const fallback=(color)=>{const c=new THREE.Color(color),t=new THREE.DataTexture(new Uint8Array([Math.round(c.r*255),Math.round(c.g*255),Math.round(c.b*255),255]),1,1,THREE.RGBAFormat);t.needsUpdate=true;return t;};
 const tex=async(url,color)=>{let t;try{t=await loader.loadAsync(url);t.colorSpace=THREE.SRGBColorSpace;}catch{loaded=false;t=fallback(color);}t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return t;};
 const [white,dark]=await Promise.all([tex('/assets/mausoleum/marble003-color.webp',0xbcb6ad),tex('/assets/mausoleum/marble006-color.webp',0x323030)]);
 return {white,dark,loaded};
}
export async function loadMausoleumArt(THREE,doc,renderer,shared=null){
 const {white,dark,loaded}=shared??await loadMausoleumTextures(THREE,renderer);
 const canvas=doc.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');
 ctx.fillStyle='#211a17';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#af8551';ctx.lineWidth=4;ctx.strokeRect(7,7,498,114);ctx.lineWidth=1;ctx.strokeRect(15,15,482,98);ctx.fillStyle='#e1c18a';ctx.textAlign='center';ctx.font='bold 61px Georgia,serif';ctx.fillText('BURN',256,69);ctx.font='bold 19px Georgia,serif';ctx.fillText('P Y R E T H E U M',256,99);
 const plaque=new THREE.CanvasTexture(canvas);plaque.colorSpace=THREE.SRGBColorSpace;plaque.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 return {white,dark,plaque,loaded,stone:new THREE.MeshStandardMaterial({color:0xe2d1b9,map:white,metalness:.04,roughness:.7,emissive:0xe2caaa,emissiveMap:white,emissiveIntensity:.55}),darkStone:new THREE.MeshStandardMaterial({color:0x99918d,map:dark,metalness:.08,roughness:.58}),cornice:new THREE.MeshStandardMaterial({color:0xd8c7ab,map:white,metalness:.1,roughness:.56,emissive:0xe4c29a,emissiveMap:white,emissiveIntensity:.42})};
}
export function mausoleumBodyMaterial(THREE,{art,node,profile,sides,silhouette,U,fogU,FOGV,TAIL}){
 return new THREE.ShaderMaterial({fog:true,uniforms:{...fogU(),whiteStone:{value:art.white},darkStone:{value:art.dark},plaque:{value:art.plaque},origin:{value:node.pos.clone()},radius:{value:node.w},baseH:{value:node.h*.42},height:{value:node.h},facets:{value:sides},silhouette:{value:silhouette},entranceDir:{value:new THREE.Vector2(...mausoleumEntranceDirection(sides))},artScale:{value:new THREE.Vector2(1,1)},accent:{value:new THREE.Color(profile.accent)},day:U.day,flash:U.flash},
 vertexShader:`uniform vec3 origin;uniform vec2 artScale,entranceDir;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n${FOGV}\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;vec3 n=normalize(transpose(inverse(mat3(modelMatrix)))*normal);vec3 p=(wp-origin)/vec3(max(.01,artScale.x),max(.01,artScale.y),max(.01,artScale.x));vec2 face=n.xz/max(.0001,length(n.xz));vStone=vec2(dot(p.xz,vec2(face.y,-face.x)),max(0.,p.y));vEntrance=step(.98,dot(face,entranceDir));vKey=.56+.44*max(0.,dot(n,vec3(-.3665,.733,.576)));vCap=step(.6,abs(n.y));vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform sampler2D whiteStone,darkStone,plaque;uniform vec3 origin,accent;uniform vec2 artScale;uniform float radius,baseH,day,flash;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n#include <fog_pars_fragment>\nvoid main(){float u=vStone.x,y=vStone.y,entrance=step(.5,vEntrance);vec2 uv=vStone/3.4;if(vCap>.5)uv=(wp-origin).xz/(max(.01,artScale.x)*3.4);
 vec3 white=texture2D(whiteStone,uv).rgb*vec3(.92,.86,.76),dark=texture2D(darkStone,uv*.86).rgb*1.08+vec3(.043,.036,.030);
 float lower=1.-smoothstep(baseH-.15,baseH+.15,y);float course=1.-smoothstep(.025,.065,abs(fract(y/1.55)-.5));float dist=length(cameraPosition-wp),detail=1.-smoothstep(80.,180.,dist);vec3 stone=mix(white*.82,dark,lower)*(1.-course*.10*detail);
 // Giant-order base: black marble cella, pale arched surrounds, bronze doors,
 // upright grain and an entablature at the original first-segment shoulder.
 float doorR=radius*.225,doorTop=doorR*2.2,sd=length(vec2(u,max(0.,y-doorTop)))-doorR;
 float door=(1.-smoothstep(-.055,.065,sd))*smoothstep(.35,.48,y)*lower;
 float surround=smoothstep(-.09,.015,sd)*(1.-smoothstep(.23,.34,sd))*smoothstep(.28,.4,y)*lower;
 vec3 doorCol=vec3(.025,.018,.013)+accent*.10*(1.-day*.55);float seam=1.-smoothstep(.015,.036,abs(u));doorCol=mix(doorCol,vec3(.010,.008,.007),seam);
 float panel=1.-smoothstep(.018,.045,abs(fract(y/.86)-.5));doorCol*=1.-panel*.25;
 // The single city-facing ceremonial entrance is accented; the other faces
 // have blind stone arches, not eight repeated entry doors or billboards.
 vec3 niche=dark*.65+vec3(.012,.009,.007);
 stone=mix(stone,mix(niche,doorCol,entrance),door);stone=mix(stone,white*.94,surround);
 float dado=(1.-smoothstep(.48,.65,y))*lower;stone=mix(stone,white*.72,dado);
 float frieze=smoothstep(baseH*.78,baseH*.79,y)*(1.-smoothstep(baseH*.94,baseH*.95,y));stone=mix(stone,white*.78,frieze);
 float triglyph=(1.-smoothstep(.14,.20,abs(fract(u/.72)-.5)))*frieze;stone=mix(stone,white*.46,triglyph);
 float bronzeBand=(1.-smoothstep(.06,.15,abs(y-baseH*.79)))*lower;
 // Upper memorial shaft: pale marble with recessed dark vertical registers,
 // original volume/height and token-colored crown remain untouched.
 float panelU=abs(fract(u/2.3+.5)-.5),panelY=abs(fract((y-baseH)/4.8)-.5);float inset=(1.-smoothstep(.23,.29,panelU))*(1.-smoothstep(.34,.42,panelY))*(1.-lower);
 stone=mix(stone,dark*.85,inset*.92);float amber=1.-smoothstep(.016,.043,abs(fract(u/2.3+.5)-.5));stone+=accent*amber*inset*(.12+.15*(1.-day));
 // Inscription is a texture projected onto existing facade, not a new surface.
 // Single centered readable memorial plaque on the city-facing entrance.
 vec2 signUV=vec2(u/(radius*.62)+.5,(y-(doorTop+doorR+.75))/(radius*.15)+.5);float signIn=step(0.,signUV.x)*step(signUV.x,1.)*step(0.,signUV.y)*step(signUV.y,1.)*lower*entrance;
 if(signIn>.5)stone=texture2D(plaque,signUV).rgb*.9;
 float light=mix(.35,1.05,day)*vKey;float ao=.80+.20*smoothstep(0.,1.5,y);
 vec3 o=stone*light*ao+accent*bronzeBand*(.20+.15*(1.-day));o+=accent*surround*.035*(1.-day)+vec3(.6,.65,1.)*flash*.16;
 gl_FragColor=vec4(max(o,0.),1.);\n${TAIL}\n}`});
}
