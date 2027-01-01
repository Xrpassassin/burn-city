// Original classical landmarks. Match the complete issued-currency identity,
// never a ticker alone. Proven memorial profiles are adopted independently;
// future profiles stay opt-in until their own release gates pass.
export const MAUSOLEUM_KEYS=Object.freeze({
 BURN:'rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd-4255524E00000000000000000000000000000000',
 IMM:'rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP-IMM',
 PYRO:'rHqQ84DqPBbd5dRmhGAHrQ7eW3DCkbR9va-58525079726F0000000000000000000000000000',
 IMG:'rsJJMwweNS6GveA12RV7xmGNG1HdgAuiNd-IMG',
 RACC:'ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu-5241434300000000000000000000000000000000',
 FUSE:'rwVxHQwjSsETPdXPzqCzMgipUqZxH2mNXt-4655534500000000000000000000000000000000',
 KYC3:'rhg8YpYRibamrPBmFGotQyfA6YpNbH96Mn-4B59433300000000000000000000000000000000',
});
export const MAUSOLEUM_PROFILES=Object.freeze({
 [MAUSOLEUM_KEYS.BURN]:Object.freeze({name:'BURN',title:'PYRETHEUM',accent:0xff8a35,stone:0xd2c0a5,shadow:0x786759,flag:'mausoleum',order:'burn',enabled:true,entryDetail:true}),
 [MAUSOLEUM_KEYS.IMM]:Object.freeze({name:'IMM',title:'MARBLE MEMORIAL',accent:0x74bfff,stone:0xe0e6e9,shadow:0x9daebd,flag:'immmausoleum',order:'ionic',enabled:true,defaultOn:true}),
 [MAUSOLEUM_KEYS.PYRO]:Object.freeze({name:'XRPyro',title:'VOLCANIC MEMORIAL',accent:0xff471d,stone:0x705753,shadow:0x382b2b,flag:'pyromausoleum',order:'doric',enabled:true,defaultOn:true}),
 [MAUSOLEUM_KEYS.IMG]:Object.freeze({name:'IMG',title:'ASTRAL OBSERVATORY',accent:0x8a6bff,stone:0xd5c7ae,shadow:0x253746,flag:'imgmausoleum',order:'observatory',enabled:true,defaultOn:true}),
 [MAUSOLEUM_KEYS.RACC]:Object.freeze({name:'RACC',title:'VERDANT KEEP',accent:0x00ffa8,stone:0x938e7f,shadow:0x34483e,flag:'raccmausoleum',order:'keep',enabled:true,defaultOn:true}),
 [MAUSOLEUM_KEYS.FUSE]:Object.freeze({name:'FUSE',title:'COPPER CRUCIBLE',accent:0xf39a55,stone:0x906a52,shadow:0x3a2e27,flag:'fusemausoleum',order:'crucible',enabled:true,defaultOn:true}),
 [MAUSOLEUM_KEYS.KYC3]:Object.freeze({name:'KYC3',title:'AVIARY COURT',accent:0xdcb66d,stone:0xdbbe96,shadow:0x875d42,flag:'kyc3mausoleum',order:'aviary',enabled:true,defaultOn:true}),
});
// The adopted BURN ashlar finish is independently reversible, not a new tower
// model. Other memorials and the rollback retain their original material.
const BURN_ASHLAR_PROFILE=Object.freeze({...MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.BURN],ashlar:true});
const BURN_PLAIN_DOOR=Object.freeze({...MAUSOLEUM_PROFILES[MAUSOLEUM_KEYS.BURN],entryDetail:false});
const BURN_ASHLAR_PLAIN_DOOR=Object.freeze({...BURN_ASHLAR_PROFILE,entryDetail:false});
// Only an absent flag adopts the default. Explicit 0 or any malformed flag
// fails closed, and exact issuer/currency identity remains mandatory.
const flagEnabled=(query,flag,defaultOn=false)=>{
 const value=query.get(flag);return value===null?defaultOn:value==='1';
};
export function mausoleumProfile(node,query,planet){
 const p=MAUSOLEUM_PROFILES[node?.key],burn=node?.key===MAUSOLEUM_KEYS.BURN;
 if(planet||!p?.enabled||!flagEnabled(query,p.flag,burn||p.defaultOn===true)||node.name!==p.name)return null;
 if(!burn)return p;
 const ashlar=flagEnabled(query,'burnashlar',true),entry=flagEnabled(query,'burndoor',true);
 return ashlar?(entry?BURN_ASHLAR_PROFILE:BURN_ASHLAR_PLAIN_DOOR):(entry?p:BURN_PLAIN_DOOR);
}

// BURN-only upper-shaft treatment, independent of ashlar, door and pediment.
export function burnLancetsEnabled(node,query,planet){
 return !!mausoleumProfile(node,query,planet)&&node.key===MAUSOLEUM_KEYS.BURN&&flagEnabled(query,'burnlancets',true);
}
// Curved sides taper to a pointed apex. The two recesses fit inside the
// old rectangular register's width/height; no volume or crown changes.
export function burnLancetWidth(y,inner=false){
 const spring=inner?.595:.60,tip=inner?.86:.90,width=inner?.235:.29;
 const t=Math.max(0,Math.min(1,(y-spring)/(tip-spring)));
 return width*(1-t*(.55+.45*t));
}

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
// Generated local bronze relief mask in normalized diameter/height units.
// A tiny mipmapped linear-RGBA texture, no downloaded model or material.
// Each of the two inset panels has independently dressed bevels rather than
// a flat horizontal line. Colors are linear and pick up the real day/fog.
export function burnDoorReliefPixels(){
 const width=128,height=256,pixels=new Uint8Array(width*height*4);
 const smooth=(a,b,x)=>{const f=Math.max(0,Math.min(1,(x-a)/(b-a)));return f*f*(3-2*f);};
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const u=(i+.5)/width*2-1,y=(j+.5)/height*3.2,x=Math.abs(u);
  let rgba=[0,0,0,0];
  const paint=(color,alpha)=>{
   const a=alpha+rgba[3]*(1-alpha);if(a<=0)return;
   rgba=[...color.map((c,k)=>(c*alpha+rgba[k]*rgba[3]*(1-alpha))/a),a];
  };
  const rail=Math.max(Math.abs(x-.50)-.455,Math.abs(y-1.23)-.985);
  paint([.121,.069,.030],(1-smooth(.012,.027,Math.abs(rail)))*.57);
  const center=y<1.22?.75:1.69,dx=x-.50,dy=y-center;
  const sx=Math.abs(dx)-.31,sy=Math.abs(dy)-.34,d=Math.max(sx,sy);
  paint([.035,.018,.009],(1-smooth(-.04,.012,d))*.53);
  const edge=smooth(-.066,-.045,d)-smooth(-.013,.009,d);
  // Edge normal fixes the former abrupt split across each side moulding.
  const facing=sy>sx?(dy>0?1:0):(Math.sign(u)*dx<0?.68:.22);
  paint([.036+.115*facing,.022+.064*facing,.010+.028*facing],edge*.92);
  const line=Math.max(sx,sy)+.075;
  paint([.018,.012,.007],(1-smooth(.004,.017,Math.abs(line)))*.37);
  const handle=Math.hypot(x-.115,Math.max(0,Math.abs(y-.96)-.062))-.018;
  paint([.25,.145,.056],(1-smooth(-.008,.012,handle))*.88);
  for(let k=0;k<4;k++)pixels[(j*width+i)*4+k]=Math.round(Math.max(0,Math.min(1,rgba[k]))*255);
 }
 return {width,height,pixels};
}
function burnDoorReliefTexture(THREE){
 const {width,height,pixels}=burnDoorReliefPixels(),t=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
 t.generateMipmaps=true;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.needsUpdate=true;return t;
}
export async function loadMausoleumArt(THREE,doc,renderer,shared=null){
 const {white,dark,loaded}=shared??await loadMausoleumTextures(THREE,renderer);
 const canvas=doc.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');
 ctx.fillStyle='#211a17';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#af8551';ctx.lineWidth=4;ctx.strokeRect(7,7,498,114);ctx.lineWidth=1;ctx.strokeRect(15,15,482,98);ctx.fillStyle='#e1c18a';ctx.textAlign='center';ctx.font='bold 61px Georgia,serif';ctx.fillText('BURN',256,69);ctx.font='bold 19px Georgia,serif';ctx.fillText('P Y R E T H E U M',256,99);
 const plaque=new THREE.CanvasTexture(canvas);plaque.colorSpace=THREE.SRGBColorSpace;plaque.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const entryRelief=burnDoorReliefTexture(THREE),view=doc.defaultView;
 // The single BURN art owns this one local texture for the page. Retain it
 // for back-forward cache restores and release on actual page teardown.
 if(view){const release=e=>{if(!e.persisted){entryRelief.dispose();view.removeEventListener('pagehide',release);}};view.addEventListener('pagehide',release);}
 return {white,dark,plaque,entryRelief,loaded,stone:new THREE.MeshStandardMaterial({color:0xe2d1b9,map:white,metalness:.04,roughness:.7,emissive:0xe2caaa,emissiveMap:white,emissiveIntensity:.55}),darkStone:new THREE.MeshStandardMaterial({color:0x99918d,map:dark,metalness:.08,roughness:.58}),cornice:new THREE.MeshStandardMaterial({color:0xd8c7ab,map:white,metalness:.1,roughness:.56,emissive:0xe4c29a,emissiveMap:white,emissiveIntensity:.42})};
}
export function mausoleumBodyMaterial(THREE,{art,node,profile,sides,silhouette,U,fogU,FOGV,TAIL}){
 return new THREE.ShaderMaterial({fog:true,defines:profile.ashlar?{BURN_ASHLAR:''}:{},uniforms:{...fogU(),whiteStone:{value:art.white},darkStone:{value:art.dark},plaque:{value:art.plaque},origin:{value:node.pos.clone()},radius:{value:node.w},baseH:{value:node.h*.42},height:{value:node.h},facets:{value:sides},silhouette:{value:silhouette},entranceDir:{value:new THREE.Vector2(...mausoleumEntranceDirection(sides))},artScale:{value:new THREE.Vector2(1,1)},accent:{value:new THREE.Color(profile.accent)},day:U.day,flash:U.flash,entryDetail:{value:profile.entryDetail?1:0},entryRelief:{value:art.entryRelief},upperLancets:{value:profile.order==='burn'&&burnLancetsEnabled(node,new URLSearchParams(globalThis.location?.search??''),null)?1:0}},
 vertexShader:`uniform vec3 origin;uniform vec2 artScale,entranceDir;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n${FOGV}\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;vec3 n=normalize(transpose(inverse(mat3(modelMatrix)))*normal);vec3 p=(wp-origin)/vec3(max(.01,artScale.x),max(.01,artScale.y),max(.01,artScale.x));vec2 face=n.xz/max(.0001,length(n.xz));vStone=vec2(dot(p.xz,vec2(face.y,-face.x)),max(0.,p.y));vEntrance=step(.98,dot(face,entranceDir));vKey=.56+.44*max(0.,dot(n,vec3(-.3665,.733,.576)));vCap=step(.6,abs(n.y));vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform sampler2D whiteStone,darkStone,plaque,entryRelief;uniform vec3 origin,accent;uniform vec2 artScale;uniform float radius,baseH,day,flash,entryDetail,upperLancets;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n#include <fog_pars_fragment>\n#ifdef BURN_ASHLAR
// World-metre ashlar coordinates, consistent horizontal courses from the
// plinth upward; regular half-bond seams with softly dressed stone edges.
// Derivative and distance fades avoid glimmer or crawling seams on phones.
float stoneEdge(float d,float aa){return 1.-smoothstep(.014-aa,.030+aa,d);}
vec3 dressAshlar(vec3 slab,vec2 p,float fade,float aa,float lower){
 vec2 size=vec2(1.62,.76);vec2 b=p/size;float row=floor(b.y);b.x+=.5*mod(row,2.);
 vec2 f=fract(b)*size;vec2 ed=min(f,size-f);
 float joint=stoneEdge(min(ed.x,ed.y),aa)*fade;
 // A gentle upper/left bevel and a darker lower/right reveal. This shading
 // follows the same level courses on every planar facet; no extra texture.
 float bevelUp=(1.-smoothstep(.030+aa,.073+aa,min(f.x,size.y-f.y)))*(1.-joint)*fade;
 float bevelDown=(1.-smoothstep(.030+aa,.073+aa,min(size.x-f.x,f.y)))*(1.-joint)*fade;
 float tone=(mod(floor(b.x)*7.+row*3.,9.)-4.)*.019*fade;
 slab*=1.+tone+.12*bevelUp-.16*bevelDown;
 vec3 grout=mix(vec3(.044,.042,.041),vec3(.040,.035,.032),lower);
 return mix(slab,grout,joint*.72);
}
float archJoint(float u,float y,float top,float r,float aa){
 // Eleven symmetric wedge stones over the rounded arch; aligned block
 // jambs below. The bronze entry itself and memorial plaque remain intact.
 float dy=y-top;
 float a=atan(max(.0001,dy),u);
 float f=fract(a*(11./3.14159265359));float arc=min(f,1.-f)*3.14159265359/11.*max(.01,r);
 float b=fract(dy/.76);float jamb=min(b,1.-b)*.76;
 return stoneEdge(dy>0.?arc:jamb,aa);
}
#endif
void main(){float u=vStone.x,y=vStone.y,entrance=step(.5,vEntrance);vec2 uv=vStone/3.4;if(vCap>.5)uv=(wp-origin).xz/(max(.01,artScale.x)*3.4);
 vec3 white=texture2D(whiteStone,uv).rgb*vec3(.92,.86,.76),dark=texture2D(darkStone,uv*.86).rgb*1.08+vec3(.043,.036,.030);
 float lower=1.-smoothstep(baseH-.15,baseH+.15,y);float course=1.-smoothstep(.025,.065,abs(fract(y/1.55)-.5));float dist=length(cameraPosition-wp),detail=1.-smoothstep(80.,180.,dist);vec3 stone=mix(white*.82,dark,lower);
#ifdef BURN_ASHLAR
 float footprint=max(fwidth(u),fwidth(y));float ashlarFade=(1.-smoothstep(.08,.32,footprint))*detail*(1.-vCap);
 float aa=min(.026,footprint*.45);stone=dressAshlar(stone,vStone,ashlarFade,aa,lower);
#else
 stone*=1.-course*.10*detail;
#endif
 // Giant-order base: black marble cella, pale arched surrounds, bronze doors,
 // upright grain and an entablature at the original first-segment shoulder.
 float doorR=radius*.225,doorTop=doorR*2.2,sd=length(vec2(u,max(0.,y-doorTop)))-doorR;
 float door=(1.-smoothstep(-.055,.065,sd))*smoothstep(.35,.48,y)*lower;
 float surround=smoothstep(-.09,.015,sd)*(1.-smoothstep(.23,.34,sd))*smoothstep(.28,.4,y)*lower;
 vec3 doorCol=vec3(.025,.018,.013)+accent*.10*(1.-day*.55);float seam=1.-smoothstep(.015,.036,abs(u));doorCol=mix(doorCol,vec3(.010,.008,.007),seam);
 vec3 originalDoor=doorCol;float panel=1.-smoothstep(.018,.045,abs(fract(y/.86)-.5));originalDoor*=1.-panel*.25;
 float entryFootprint=max(fwidth(u),fwidth(y));
 // Only the city-facing bronze door gets dressed; all other arches remain stone.
 if(entryDetail>.5&&entrance>.5&&door>.01&&entryFootprint<.22&&detail>.001){
  vec4 relief=texture2D(entryRelief,vec2(u/(2.*doorR)+.5,y/(3.2*doorR)));
  vec3 dressed=mix(doorCol,relief.rgb,relief.a);
  doorCol=mix(originalDoor,dressed,detail*(1.-smoothstep(.07,.22,entryFootprint)));
 }else doorCol=originalDoor;
 // The single city-facing ceremonial entrance is accented; the other faces
 // have blind stone arches, not eight repeated entry doors or billboards.
 vec3 niche=dark*.65+vec3(.012,.009,.007);
 stone=mix(stone,mix(niche,doorCol,entrance),door);
#ifdef BURN_ASHLAR
 // Shallow wedge/jamb reveals on the genuine pale stone arch surround.
 // Keep both the plaque and frieze after this layer, so inscription and
 // entablature never pick up seams or spurious light.
 float joints=archJoint(u,y,doorTop,doorR+.12,aa)*ashlarFade;
 float reveal=(smoothstep(.015,.078,sd)-smoothstep(.205,.265,sd))*ashlarFade;
 vec3 dressedArch=white*(.88+.11*reveal);
 dressedArch=mix(dressedArch,white*.32,joints*.78);
 stone=mix(stone,dressedArch,surround);
#else
 stone=mix(stone,white*.94,surround);
#endif
 float dado=(1.-smoothstep(.48,.65,y))*lower;stone=mix(stone,white*.72,dado);
 float frieze=smoothstep(baseH*.78,baseH*.79,y)*(1.-smoothstep(baseH*.94,baseH*.95,y));stone=mix(stone,white*.78,frieze);
 float triglyph=(1.-smoothstep(.14,.20,abs(fract(u/.72)-.5)))*frieze;stone=mix(stone,white*.46,triglyph);
 float bronzeBand=(1.-smoothstep(.06,.15,abs(y-baseH*.79)))*lower;
 // Upper memorial shaft: pale marble with recessed dark vertical registers,
 // original volume/height and token-colored crown remain untouched.
 float panelX=fract(u/2.3+.5)-.5,panelV=fract((y-baseH)/4.8),panelU=abs(panelX),panelY=abs(panelV-.5);
 float inset=(1.-smoothstep(.23,.29,panelU))*(1.-smoothstep(.34,.42,panelY))*(1.-lower);
 float amber=1.-smoothstep(.016,.043,panelU);
 vec3 registerBase=stone;
 // Legacy rectangular register, retained bit-for-bit with burnlancets=0.
 stone=mix(stone,dark*.85,inset*.92);stone+=accent*amber*inset*(.12+.15*(1.-day));
 if(upperLancets>.5){
  // Pointed Gothic recess above the classical base, using the existing tile
  // phase and same dark stone, pale marble and warm token accent.
  float upperAA=clamp(max(fwidth(u)/2.3,fwidth(y)/4.8)*.6,.006,.05);
  float upperFootprint=max(fwidth(u),fwidth(y));
  float lancetFade=(1.-smoothstep(.14,.55,upperFootprint))*(1.-vCap)*(1.-lower);
  float outerT=clamp((panelV-.60)/.30,0.,1.);
  float innerT=clamp((panelV-.595)/.265,0.,1.);
  float outerW=.29*(1.-outerT*(.55+.45*outerT));
  float innerW=.235*(1.-innerT*(.55+.45*innerT));
  float outer=(1.-smoothstep(outerW-upperAA,outerW+upperAA,panelU))*smoothstep(.09-upperAA,.09+upperAA,panelV)*(1.-smoothstep(.89-upperAA,.90+upperAA,panelV));
  float inner=(1.-smoothstep(innerW-upperAA,innerW+upperAA,panelU))*smoothstep(.135-upperAA,.135+upperAA,panelV)*(1.-smoothstep(.85-upperAA,.86+upperAA,panelV));
  inner=min(inner,outer);
  float reveal=(.70+.13*smoothstep(-.08,.08,-panelX)+.09*smoothstep(.42,.84,panelV));
  vec3 lancet=mix(registerBase,white*reveal,outer*.94);
  vec3 recess=dark*(.58+.13*smoothstep(.13,.82,panelV));
  lancet=mix(lancet,recess,inner*.96);
  float sill=(1.-smoothstep(.011,.028+upperAA,abs(panelV-.115)))*(1.-smoothstep(.24,.29+upperAA,panelU));
  lancet=mix(lancet,white*.69,sill*.76);
  lancet+=accent*amber*inner*(.12+.15*(1.-day));
  stone=mix(stone,lancet,lancetFade);
 }
 // Inscription is a texture projected onto existing facade, not a new surface.
 // Single centered readable memorial plaque on the city-facing entrance.
 vec2 signUV=vec2(u/(radius*.62)+.5,(y-(doorTop+doorR+.75))/(radius*.15)+.5);float signIn=step(0.,signUV.x)*step(signUV.x,1.)*step(0.,signUV.y)*step(signUV.y,1.)*lower*entrance;
 if(signIn>.5)stone=texture2D(plaque,signUV).rgb*.9;
 float light=mix(.35,1.05,day)*vKey;float ao=.80+.20*smoothstep(0.,1.5,y);
 vec3 o=stone*light*ao+accent*bronzeBand*(.20+.15*(1.-day));o+=accent*surround*.035*(1.-day)+vec3(.6,.65,1.)*flash*.16;
 gl_FragColor=vec4(max(o,0.),1.);\n${TAIL}\n}`});
}

// Original BURN-only ceremonial relief above the *existing* bronze entry
// and inscription. Separate review flag; no new door, ground or collider.
export function burnPedimentEnabled(node,query,planet){
 return !!mausoleumProfile(node,query,planet)&&node.key===MAUSOLEUM_KEYS.BURN&&flagEnabled(query,'burnpediment',true);
}
export function burnPedimentPlan(seg0,sides){
 const w=seg0?.cw,h=seg0?.sh,top=seg0?.top;
 if(![w,h,top].every(Number.isFinite)||w<=0||h<=0||top<=0||top>w||![4,6,8,12].includes(sides))return null;
 const half=w*.32,beamH=Math.min(w*.09,h*.055);
 // Shader's real bronze arch top and plaque centre/height in metres.
 const doorR=w*.225,doorApex=doorR*3.2,plaqueTop=doorApex+.75+w*.075;
 const beamBottom=plaqueTop+w*.055,baseY=beamBottom+beamH,peakY=baseY+w*.26;
 if(peakY>h*.78)return null; // never cover inscription or leave the base segment
 const surface=y=>(w+(top-w)*y/h)*Math.cos(Math.PI/sides);
 const maxR=Math.sqrt((w*1.035)**2-half**2)-w*.018;
 const frontR=Math.min(surface(beamBottom)+w*.065,maxR),backR=surface(peakY)-w*.018;
 const depth=frontR-backR;
 const innerBase=baseY+w*.039,innerPeak=peakY-w*.045,innerHalf=half*.77;
 const insetR=Math.max(surface(innerBase)+w*.012,frontR-w*.028);
 if(depth<w*.025||insetR>=frontR-w*.006)return null;
 return {w,h,half,beamH,doorApex,plaqueTop,beamBottom,baseY,peakY,innerBase,innerPeak,innerHalf,backR,frontR,insetR,depth,
   front:mausoleumEntranceDirection(sides),colliderR:w*1.05,reliefR:frontR+w*.012};
}
function pedimentShape(THREE,points){
 const shape=new THREE.Shape();shape.moveTo(...points[0]);for(const p of points.slice(1))shape.lineTo(...p);shape.closePath();return shape;
}
function pedimentPart(THREE,shape,plan,r0,r1){
 const g=new THREE.ExtrudeGeometry(shape,{depth:r1-r0,bevelEnabled:false,steps:1,curveSegments:1});
 const p=g.attributes.position,uv=g.attributes.uv,front=plan.front,tx=front[1],tz=-front[0];
 for(let i=0;i<p.count;i++){
   const u=p.getX(i),y=p.getY(i),r=r0+p.getZ(i);
   p.setXYZ(i,tx*u+front[0]*r,y,tz*u+front[1]*r);
   uv.setXY(i,u/2.7,y/2.7);
 }
 p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();g.clearGroups();g.deleteAttribute('uv');g.setAttribute('uv',uv);
 return g;
}
// A real inset tympanum with a raised triangular frame and stepped lintel.
// All pieces use existing marble material batches and no new draw group.
export function makeBurnPedimentParts(THREE,plan,merge){
 const {w,half,beamBottom,baseY,peakY,innerBase,innerPeak,innerHalf,backR,frontR,insetR,reliefR}=plan;
 const parts={frame:[],recess:[],flame:[]},rect=(x0,x1,y0,y1)=>pedimentShape(THREE,[[x0,y0],[x0,y1],[x1,y1],[x1,y0]]);
 const outer=pedimentShape(THREE,[[-half,baseY],[0,peakY],[half,baseY]]);
 const inner=[[-innerHalf,innerBase],[innerHalf,innerBase],[0,innerPeak]];
 // Opposite winding hole cut into the triangular frame. The stone insert is
 // separately recessed so the relief has genuine shadow-depth, not a decal.
 outer.holes.push(pedimentShape(THREE,inner));
 parts.frame.push(pedimentPart(THREE,outer,plan,backR,frontR));
 const insert=pedimentShape(THREE,[[-innerHalf-w*.006,innerBase-w*.008],[0,innerPeak+w*.008],[innerHalf+w*.006,innerBase-w*.008]]);
 parts.recess.push(pedimentPart(THREE,insert,plan,backR,insetR));
 parts.recess.push(pedimentPart(THREE,rect(-half,half,beamBottom,baseY),plan,backR,frontR-w*.010));
 parts.frame.push(pedimentPart(THREE,rect(-half,half,baseY-w*.025,baseY),plan,backR,frontR));
 // Seven restrained carved dentils beneath the upper beam, balanced either
 // side of the entry axis; all inside the unchanged radial envelope.
 for(let i=-3;i<=3;i++){
   const x=i*half*.24,hw=w*.024;
   parts.frame.push(pedimentPart(THREE,rect(x-hw,x+hw,beamBottom+w*.008,beamBottom+w*.045),plan,frontR-w*.018,reliefR));
 }
 // Original symmetrical stylised flame in shallow stone relief, not a
 // separate logo texture or emissive surface. Leaves existing plaque visible.
 const cy=baseY+w*.115;
 const flame=pedimentShape(THREE,[[0,cy-w*.045],[-w*.055,cy-w*.01],[-w*.058,cy+w*.055],[-w*.023,cy+w*.035],[0,cy+w*.093],[w*.023,cy+w*.035],[w*.058,cy+w*.055],[w*.055,cy-w*.01]]);
 parts.flame.push(pedimentPart(THREE,flame,plan,insetR-w*.009,insetR+w*.022));
 // Reuse three material batches already present on this tower: light
 // cornice frame/dentils, dark marble recess/lintel, pale column stone flame.
 // No new material programs, textures, emissive values or lights.
 try{return Object.fromEntries(Object.entries(parts).map(([role,gs])=>[role,merge(gs,false)]));}
 finally{for(const gs of Object.values(parts))for(const g of gs)g.dispose();}
}
export function makeBurnPediment(THREE,plan,merge){
 const parts=Object.values(makeBurnPedimentParts(THREE,plan,merge));
 try{return merge(parts,false);}finally{for(const g of parts)g.dispose();}
}
