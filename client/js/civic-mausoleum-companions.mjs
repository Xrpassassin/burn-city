// Distinct original companion memorial treatments. No extra collision or
// navigable meshes. All original BURN shader/column profiles remain separate.
export function companionFrontDirection(node,sides){const step=Math.PI*2/sides,offset=sides===4?Math.PI/4:0,a=Math.atan2(-node.pos.x,-node.pos.z),k=Math.round((a-offset)/step-.5),face=(k+.5)*step+offset;return [Math.sin(face),Math.cos(face)];}
// Low graphics keeps the distinct profiles and true ledger geometry but
// avoids physically based material work on the decorative trim. An explicit
// rollback restores the original preview render path, including full columns.
export function companionLowCost(tier,query){const flag=query.get('companionlite');return tier==='low'&&(flag===null||flag==='1');}
export function companionColumnPlan(profile,width,height,sides,low=false){const ionic=profile.order==='ionic',observatory=profile.order==='observatory',keep=profile.order==='keep';return {order:profile.order,radius:Math.min(width*(ionic?.10:observatory?.09:keep?.10:.125),ionic?.78:observatory?.70:keep?.70:.86),center:width*(ionic?.92:observatory?.94:keep?.949:.89),height:height*(ionic?.94:observatory?.92:keep?.88:.91),foot:height*.025,sides,radialSegments:ionic?16:keep?8:12,low,...(keep?{phase:sides===4?Math.PI/4:Math.PI/2}:{} )};}
function lathe(THREE,points,sides){const g=new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r,y)),sides);const uv=g.attributes.uv;g.deleteAttribute('uv');g.setAttribute('uv',uv);return g;}
export function makeCompanionColumn(THREE,plan){const {radius:r,height:h,radialSegments:seg,order}=plan,ionic=order==='ionic',observatory=order==='observatory',keep=order==='keep';
 // Ionic-inspired: slender entasis, nested torus/neck mouldings, opposed
 // capital lobes. Doric-inspired: broader faceted piers, simple heavy abacus.
 let rings=ionic?[[0,0],[1,0],[1,.025],[.83,.035],[.94,.048],[.76,.06],[.66,.09],[.68,.30],[.62,.72],[.60,.865],[.72,.895],[.85,.92],[.96,.94],[.96,.97],[1,.98],[1,1],[0,1]]:observatory?[[0,0],[1,0],[1,.045],[.84,.055],[.95,.07],[.72,.095],[.68,.31],[.67,.78],[.62,.87],[.77,.89],[.89,.93],[1,.945],[1,.98],[.94,1],[0,1]]:keep?[[0,0],[1,0],[1,.055],[.92,.075],[.92,.14],[.80,.19],[.80,.33],[.80,.78],[.84,.86],[1,.90],[1,.96],[.92,.97],[.92,1],[0,1]]:[[0,0],[1,0],[1,.05],[.84,.06],[.82,.11],[.82,.30],[.73,.79],[.69,.875],[.83,.90],[.93,.94],[1,.955],[1,1],[0,1]];
 // Preserve all broad plinth/capital mouldings and alternating radial
 // profiles; eliminate only subpixel shaft control bands on low graphics.
 if(plan.low)rings=rings.filter((_,i)=>!(ionic?[3,7,13]:observatory?[4,6,12]:keep?[3,6,11]:[4,5,9]).includes(i));
 const g=lathe(THREE,rings.map(([a,y])=>[a*r,(y-.5)*h]),seg),p=g.attributes.position,uv=g.attributes.uv;
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),y=p.getY(i),t=y/h+.5,q=Math.hypot(x,z);if(q>1e-6){const a=Math.atan2(x,z);let f=1;if(ionic){if(t>.08&&t<.88)f-=.085*(.5+.5*Math.cos(a*8));if(t>=.915&&t<.98)f=.85+.15*Math.cos(a*2);}else if(observatory){if(t>.10&&t<.87)f=.96+.04*Math.cos(a*4);}else if(keep){if(t>.14&&t<.86)f=.92+.08*Math.cos(a*4);}else if(t>.10&&t<.89)f=.93+.07*Math.cos(a*6);p.setXYZ(i,x*f,y,z*f);}uv.setXY(i,uv.getX(i)*Math.max(1,Math.PI*2*r/2.1),uv.getY(i)*h/2.7);}p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();return g;}
export function makeCompanionCornice(THREE,profile,r,sides){const q=profile.order==='ionic'?[[0,-.3],[1.18,-.3],[1.18,-.24],[1.08,-.19],[1.13,-.13],[1.10,-.06],[1.15,.01],[1.16,.10],[1.12,.19],[1.14,.3],[0,.3]]:profile.order==='crucible'?[[0,-.3],[1.18,-.3],[1.18,-.24],[1.10,-.21],[1.06,-.13],[1.08,-.08],[1.17,-.02],[1.17,.055],[1.10,.11],[1.10,.18],[1.14,.3],[0,.3]]:profile.order==='aviary'?[[0,-.3],[1.18,-.3],[1.18,-.24],[1.12,-.18],[1.15,-.11],[1.09,-.05],[1.09,.05],[1.17,.12],[1.12,.19],[1.14,.3],[0,.3]]:profile.order==='keep'?[[0,-.3],[1.18,-.3],[1.18,-.20],[1.08,-.20],[1.08,-.12],[1.15,-.12],[1.15,.015],[1.07,.015],[1.07,.16],[1.14,.16],[1.14,.3],[0,.3]]:profile.order==='observatory'?[[0,-.3],[1.18,-.3],[1.18,-.25],[1.08,-.18],[1.12,-.08],[1.12,.015],[1.08,.05],[1.16,.12],[1.16,.22],[1.13,.3],[0,.3]]:[[0,-.3],[1.18,-.3],[1.18,-.17],[1.07,-.17],[1.07,.06],[1.16,.06],[1.16,.21],[1.14,.3],[0,.3]];return lathe(THREE,q.map(([a,y])=>[a*r,y]),sides);}
export function makeCompanionPlinth(THREE,profile,w){const q=profile.order==='ionic'?[[0,-.25],[2.05,-.25],[2.05,-.15],[2,-.15],[2,-.05],[1.95,-.05],[1.95,.05],[1.90,.05],[1.90,.15],[1.85,.15],[1.85,.25],[0,.25]]:profile.order==='crucible'?[[0,-.25],[2.05,-.25],[2.05,-.15],[1.99,-.11],[1.97,-.025],[1.90,.02],[1.90,.13],[1.85,.20],[1.85,.25],[0,.25]]:profile.order==='aviary'?[[0,-.25],[2.05,-.25],[2.05,-.18],[1.99,-.15],[1.99,-.045],[1.91,-.02],[1.91,.10],[1.85,.15],[1.85,.25],[0,.25]]:profile.order==='keep'?[[0,-.25],[2.05,-.25],[2.05,-.17],[1.95,-.17],[1.95,-.04],[1.90,-.04],[1.90,.10],[1.85,.10],[1.85,.25],[0,.25]]:profile.order==='observatory'?[[0,-.25],[2.05,-.25],[2.05,-.17],[1.99,-.15],[1.99,-.06],[1.94,-.03],[1.94,.045],[1.88,.07],[1.88,.17],[1.85,.20],[1.85,.25],[0,.25]]:[[0,-.25],[2.05,-.25],[2.05,-.06],[1.93,-.06],[1.93,.10],[1.85,.10],[1.85,.25],[0,.25]];return lathe(THREE,q.map(([a,y])=>[a*w,y]),40);}
// Original temple pediment and architrave relief. Embedded into the existing
// tapered octagonal face; total radius stays inside the unchanged collider.
// It shares the cornice material and static batch, never a navigable new mesh.
export function makeCompanionPediment(THREE,profile,seg0,sides,front){
 const w=seg0.cw,h=seg0.sh,ionic=profile.order==='ionic',observatory=profile.order==='observatory',keep=profile.order==='keep',half=w*(ionic?.32:observatory?.30:keep?.30:.34),baseY=Math.min(h*.52,ionic?5.1+w*.15:observatory?h*.48:keep?h*.40:4.65+w*.40),peakY=Math.min(h*.79,baseY+w*(ionic?.14:observatory?.19:keep?.12:.17)),beamH=Math.min(h*.08,w*(ionic?.048:observatory?.055:keep?.060:.068)),apothem=Math.cos(Math.PI/sides),surface=y=>(w+(seg0.top-w)*y/h)*apothem;
 const backR=surface(peakY)-.04,frontR=Math.min(surface(baseY-beamH)+w*.055,Math.sqrt((w*1.04)**2-half**2)-.04),depth=Math.max(.06,frontR-backR);
 const tri=new THREE.Shape();tri.moveTo(-half,baseY);if(observatory){tri.quadraticCurveTo(-half,peakY,0,peakY);tri.quadraticCurveTo(half,peakY,half,baseY);}else if(keep){const mid=(baseY+peakY)*.5;tri.lineTo(-half,mid);tri.lineTo(-half*.60,mid);tri.lineTo(-half*.60,peakY);tri.lineTo(half*.60,peakY);tri.lineTo(half*.60,mid);tri.lineTo(half,mid);tri.lineTo(half,baseY);}else{tri.lineTo(0,peakY);tri.lineTo(half,baseY);}tri.closePath();const beam=new THREE.Shape();beam.moveTo(-half,baseY-beamH);beam.lineTo(-half,baseY);beam.lineTo(half,baseY);beam.lineTo(half,baseY-beamH);beam.closePath();
 const g=new THREE.ExtrudeGeometry([tri,beam],{depth,bevelEnabled:true,bevelThickness:.025,bevelSize:.025,bevelSegments:1,steps:1,curveSegments:observatory?6:1}),p=g.attributes.position,uv=g.attributes.uv,tx=front[1],tz=-front[0];
 for(let i=0;i<p.count;i++){const u=p.getX(i),y=p.getY(i),r=backR+p.getZ(i)+(y<baseY-.02?Math.min(.045,w*.005):0);p.setXYZ(i,tx*u+front[0]*r,y,tz*u+front[1]*r);uv.setXY(i,u/2.7,y/2.7);}p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();g.clearGroups();g.deleteAttribute('uv');g.setAttribute('uv',uv);return g;
}
export function companionFill(profile,day){return profile.order==='ionic'?{stone:.16+.40*day,cornice:.11+.31*day}:profile.order==='crucible'?{stone:.28+.31*day,cornice:.22+.24*day}:profile.order==='aviary'?{stone:.18+.35*day,cornice:.15+.30*day}:profile.order==='keep'?{stone:.23+.35*day,cornice:.15+.26*day}:profile.order==='observatory'?{stone:.21+.32*day,cornice:.15+.24*day}:{stone:.24+.43*day,cornice:.12+.27*day};}
function decorationMaterial(THREE,options,low){
 if(!low)return new THREE.MeshStandardMaterial(options);
 const {metalness,roughness,...common}=options;
 // Both albedo and emissive use the same identity and UV transform. Reuse
 // the sampled texel in low Lambert trim rather than issue a second fetch.
 const m=new THREE.MeshLambertMaterial(common);
 if(m.map&&m.emissiveMap===m.map){
  m.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= sampledDiffuseColor.rgb;');
  };
  m.customProgramCacheKey=()=> 'companion-low-lambert-same-map-v1';
 }
 return m;
}
export function makeCompanionArt(THREE,doc,renderer,profile,textures,low=false){const {white,dark,loaded}=textures,ionic=profile.order==='ionic',observatory=profile.order==='observatory',keep=profile.order==='keep',crucible=profile.order==='crucible',aviary=profile.order==='aviary';const canvas=doc.createElement('canvas');canvas.width=512;canvas.height=128;const x=canvas.getContext('2d');x.fillStyle=ionic?'#152b3b':observatory?'#202c36':keep?'#1d2924':crucible?'#332822':aviary?'#4e3828':'#2a1713';x.fillRect(0,0,512,128);x.strokeStyle=ionic?'#a5c9dd':observatory?'#bb9d72':keep?'#91ae98':crucible?'#d9a269':aviary?'#e5c49a':'#a66b44';x.lineWidth=4;x.strokeRect(7,7,498,114);x.lineWidth=1;x.strokeRect(15,15,482,98);x.fillStyle=ionic?'#e3edf2':observatory?'#ead4a5':keep?'#dce6cf':crucible?'#f5cc8f':aviary?'#f6e6cb':'#e1a66e';x.textAlign='center';x.font='bold 60px Georgia,serif';x.fillText(ionic?'IMM':observatory?'IMG':keep?'RACC':crucible?'FUSE':aviary?'KYC3':'XRPYRO',256,70);x.font='bold 19px Georgia,serif';x.fillText(profile.title,256,100);if(observatory){x.strokeStyle='#bb9d72';x.lineWidth=2;for(const cx of [53,459]){x.beginPath();x.arc(cx,59,20,0,Math.PI*2);x.stroke();x.beginPath();x.ellipse(cx,59,19,8,Math.PI/3,0,Math.PI*2);x.stroke();x.beginPath();x.moveTo(cx,33);x.lineTo(cx,85);x.stroke();}}if(keep){for(const cx of [52,460]){x.fillStyle='#91ae98';x.beginPath();x.moveTo(cx-20,44);x.lineTo(cx-29,33);x.lineTo(cx-29,62);x.lineTo(cx-20,78);x.lineTo(cx,91);x.lineTo(cx+20,78);x.lineTo(cx+29,62);x.lineTo(cx+29,33);x.lineTo(cx+20,44);x.closePath();x.fill();x.fillStyle='#1d2924';x.beginPath();x.ellipse(cx-12,59,12,6,.30,0,Math.PI*2);x.ellipse(cx+12,59,12,6,-.30,0,Math.PI*2);x.fill();x.beginPath();x.arc(cx,75,4,0,Math.PI*2);x.fill();}}if(crucible){x.strokeStyle='#d9a269';x.lineWidth=3;for(const cx of [53,459]){x.beginPath();x.moveTo(cx-19,76);x.lineTo(cx,42);x.lineTo(cx+19,76);x.lineTo(cx-19,76);x.stroke();x.beginPath();x.moveTo(cx-12,64);x.lineTo(cx+12,64);x.moveTo(cx,36);x.lineTo(cx,81);x.stroke();}}if(aviary){x.strokeStyle='#e5c49a';x.lineWidth=3;for(const cx of [53,459]){x.beginPath();x.moveTo(cx-12,84);x.lineTo(cx+13,35);x.stroke();for(let i=0;i<4;i++){x.beginPath();x.moveTo(cx-8+i*5,77-i*9);x.lineTo(cx-21+i*5,62-i*9);x.moveTo(cx-8+i*5,77-i*9);x.lineTo(cx+11+i*4,72-i*9);x.stroke();}}}const plaque=new THREE.CanvasTexture(canvas);plaque.colorSpace=THREE.SRGBColorSpace;plaque.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const stone=ionic?decorationMaterial(THREE,{color:0xd3e0e5,map:white,metalness:.03,roughness:.67,emissive:0xc5d7e4,emissiveMap:white,emissiveIntensity:.5},low):crucible?decorationMaterial(THREE,{color:0xa87b5b,map:dark,metalness:.17,roughness:.66,emissive:0xc8885b,emissiveMap:dark,emissiveIntensity:.53},low):aviary?decorationMaterial(THREE,{color:0xd3b890,map:white,metalness:.02,roughness:.74,emissive:0xe0bb8c,emissiveMap:white,emissiveIntensity:.43},low):keep?decorationMaterial(THREE,{color:0xa5b1a4,map:white,metalness:.02,roughness:.83,emissive:0xa9baaa,emissiveMap:white,emissiveIntensity:.42},low):observatory?decorationMaterial(THREE,{color:0xbfae91,map:white,metalness:.04,roughness:.69,emissive:0xd5b994,emissiveMap:white,emissiveIntensity:.44},low):decorationMaterial(THREE,{color:0xd2ab91,map:dark,metalness:.06,roughness:.69,emissive:0xffb185,emissiveMap:dark,emissiveIntensity:.67},low);
 const cornice=ionic?decorationMaterial(THREE,{color:0xdbe6e9,map:white,metalness:.05,roughness:.56,emissive:0xd4e4f3,emissiveMap:white,emissiveIntensity:.42},low):crucible?decorationMaterial(THREE,{color:0xb8784b,map:white,metalness:.23,roughness:.58,emissive:0xc78c5c,emissiveMap:white,emissiveIntensity:.46},low):aviary?decorationMaterial(THREE,{color:0xb68c65,map:white,metalness:.03,roughness:.67,emissive:0xd6aa79,emissiveMap:white,emissiveIntensity:.37},low):keep?decorationMaterial(THREE,{color:0x6b7666,map:white,metalness:.04,roughness:.77,emissive:0x99ae91,emissiveMap:white,emissiveIntensity:.31},low):observatory?decorationMaterial(THREE,{color:0x9c825b,map:white,metalness:.11,roughness:.59,emissive:0xb89a64,emissiveMap:white,emissiveIntensity:.38},low):decorationMaterial(THREE,{color:0x9b7254,map:white,metalness:.12,roughness:.61,emissive:0xa47754,emissiveMap:white,emissiveIntensity:.39},low);
 const darkStone=ionic?decorationMaterial(THREE,{color:0x9aafc1,map:dark,metalness:.07,roughness:.66,emissive:0x0b1420,emissiveIntensity:.05},low):crucible?decorationMaterial(THREE,{color:0x967554,map:dark,metalness:.18,roughness:.69,emissive:0x3b2a17,emissiveIntensity:.09},low):aviary?decorationMaterial(THREE,{color:0xb39b85,map:dark,metalness:.05,roughness:.71,emissive:0x493222,emissiveIntensity:.07},low):keep?decorationMaterial(THREE,{color:0x81917d,map:dark,metalness:.04,roughness:.77,emissive:0x16261d,emissiveIntensity:.05},low):observatory?decorationMaterial(THREE,{color:0x8393a4,map:dark,metalness:.10,roughness:.64,emissive:0x22303a,emissiveIntensity:.06},low):decorationMaterial(THREE,{color:0xb09886,map:dark,metalness:.11,roughness:.65,emissive:0x68351c,emissiveIntensity:.09},low);return {white,dark,plaque,loaded,stone,cornice,darkStone};}
export function companionBodyMaterial(THREE,{art,node,profile,sides,silhouette,U,fogU,FOGV,TAIL}){return new THREE.ShaderMaterial({fog:true,defines:profile.order==='ionic'?{IMM_IONIC:''}:profile.order==='observatory'?{IMG_OBSERVATORY:''}:profile.order==='keep'?{RACC_KEEP:''}:profile.order==='crucible'?{FUSE_CRUCIBLE:''}:profile.order==='aviary'?{KYC3_AVIARY:''}:{PYRO_DORIC:''},uniforms:{...fogU(),whiteStone:{value:art.white},darkStone:{value:art.dark},plaque:{value:art.plaque},origin:{value:node.pos.clone()},radius:{value:node.w},baseH:{value:node.h*.42},height:{value:node.h},facets:{value:sides},silhouette:{value:silhouette},entranceDir:{value:new THREE.Vector2(...companionFrontDirection(node,sides))},artScale:{value:new THREE.Vector2(1,1)},accent:{value:new THREE.Color(profile.accent)},day:U.day,flash:U.flash},
 vertexShader:`uniform vec3 origin;uniform vec2 artScale,entranceDir;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n${FOGV}\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;vec3 n=normalize(transpose(inverse(mat3(modelMatrix)))*normal);vec3 p=(wp-origin)/vec3(max(.01,artScale.x),max(.01,artScale.y),max(.01,artScale.x));vec2 face=n.xz/max(.0001,length(n.xz));vStone=vec2(dot(p.xz,vec2(face.y,-face.x)),max(0.,p.y));vEntrance=step(.98,dot(face,entranceDir));vKey=.58+.42*max(0.,dot(n,vec3(-.3665,.733,.576)));vCap=step(.6,abs(n.y));vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform sampler2D whiteStone,darkStone,plaque;uniform vec3 origin,accent;uniform vec2 artScale;uniform float radius,baseH,day,flash;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n#include <fog_pars_fragment>\nfloat interval(float v,float a,float b){return smoothstep(a,a+.06,v)*(1.-smoothstep(b-.06,b,v));}
#if defined(IMG_OBSERVATORY) || defined(RACC_KEEP) || defined(KYC3_AVIARY)
// Analytic semicircular Roman arch relief in local metres, not a real doorway.
// Squared distance avoids per-fragment square roots and keeps edge width stable.
float archMask(float u,float y,float halfW,float bottom,float spring){float v=max(0.,y-spring),r2=u*u+v*v,w2=halfW*halfW,aa=max(.02,halfW*.075);return smoothstep(bottom-.04,bottom+.04,y)*(1.-smoothstep(w2-aa,w2+aa,r2));}
#endif
void main(){float u=vStone.x,y=vStone.y,entrance=step(.5,vEntrance);vec2 uv=vStone/3.4;if(vCap>.5)uv=(wp-origin).xz/(max(.01,artScale.x)*3.4);float lower=1.-smoothstep(baseH-.15,baseH+.15,y);float d=length(cameraPosition-wp),detail=1.-smoothstep(75.,150.,d);float courseH;float blockW;
#ifdef IMM_IONIC
 courseH=.68;blockW=1.60;
#elif defined(IMG_OBSERVATORY)
 courseH=clamp(radius*.13,.48,.66);blockW=courseH*2.25;
#elif defined(RACC_KEEP)
 courseH=clamp(radius*.14,.58,.84);blockW=courseH*2.0;
#elif defined(FUSE_CRUCIBLE)
 courseH=clamp(radius*.15,.44,.74);blockW=courseH*2.25;
#elif defined(KYC3_AVIARY)
 courseH=clamp(radius*.12,.46,.68);blockW=courseH*2.7;
#else
 courseH=.86;blockW=1.84;
#endif
 vec2 block=vec2(u/blockW,y/courseH);float row=floor(block.y);
#if defined(PYRO_DORIC) || defined(IMG_OBSERVATORY) || defined(RACC_KEEP) || defined(FUSE_CRUCIBLE)
 block.x+=.5*mod(row,2.);
#endif
 vec2 bf=fract(block),ed=min(bf,1.-bf);float detailFade=(1.-smoothstep(.12,.44,max(fwidth(u),fwidth(y))))*detail;float course=(1.-smoothstep(.012,.038,min(ed.x,ed.y)))*detailFade;float blockTone=(mod(floor(block.x)+row*3.,4.)-1.5)*.027*detailFade;vec3 stone;float glow=0.;
#ifdef IMM_IONIC
 // Pale cella, rectilinear recessed memorial tablets and horizontal lintels.
 // No false door: the original token-inspect interaction stays unchanged.
 float slab=(1.-smoothstep(radius*.23,radius*.25,abs(u)))*interval(y,.65,4.20)*lower;
 float frame=(1.-smoothstep(radius*.28,radius*.30,abs(u)))*interval(y,.49,4.42)*lower;
 float inset=(1.-smoothstep(.19,.25,abs(fract(u/2.2+.5)-.5)))*interval(fract((y-baseH)/4.6),.12,.88)*(1.-lower);
 float highNiche=(1.-smoothstep(radius*.19,radius*.21,abs(u)))*interval(y,baseH*.42,baseH*.72)*lower;
 float slate=max(slab,max(inset,highNiche));vec3 pale=texture2D(whiteStone,uv).rgb*vec3(.78,.84,.90);
 // Most fragments need only the pale map; the recessed slate uses a second
 // real albedo only inside a clearly defined stone panel.
 if(slate>.001){vec3 cool=texture2D(darkStone,uv*.86).rgb*vec3(.72,.92,1.25)+vec3(.027,.055,.082);stone=mix(pale,cool,slate);}else stone=pale;
 stone*=(1.-course*.16)*(1.+blockTone);stone=mix(stone,pale*.64,frame*(1.-slab));
 float lintel=interval(y,4.42,4.71)*lower;stone=mix(stone,pale*.66,lintel);
 float frieze=interval(y,baseH*.80,baseH*.93);float keyU=fract(u/.88),keyY=fract((y-baseH*.80)/.57);float keyLine=max((1.-smoothstep(.07,.12,abs(keyY-.20)))*interval(keyU,.04,.72),(1.-smoothstep(.075,.13,abs(keyU-.71)))*interval(keyY,.20,.80));keyLine=max(keyLine,(1.-smoothstep(.06,.10,abs(keyY-.80)))*interval(keyU,.37,.76));stone=mix(stone,pale*.73,frieze);stone=mix(stone,pale*.37,frieze*keyLine*detail*.75);
 glow=(1.-smoothstep(.035,.085,abs(y-baseH*.80)))*.10+inset*(1.-smoothstep(.025,.05,abs(fract(u/2.2+.5)-.5)))*.08;
 vec2 signUV=vec2(u/(radius*.63)+.5,(y-5.0)/(radius*.16)+.5);
#elif defined(IMG_OBSERVATORY)
 // Roman observatory: warm, staggered ashlar; dark lapis-like recessed
 // semicircular vaults, bronze carved archivolt and original armillary crest.
 // The current small plain grade keeps its exact silhouette and only carries
 // carved-looking in-surface relief, not giant new entrance or crown geometry.
 vec3 limestone=texture2D(whiteStone,uv*.93).rgb*vec3(.92,.80,.65)+vec3(.036,.029,.019);
 stone=limestone*(1.-course*.22)*(1.+blockTone);
 float archW=min(radius*.33,1.72),spring=baseH*.29,bottom=baseH*.045;
 float arch=archMask(u,y,archW,bottom,spring)*lower;
 float outerArch=archMask(u,y,archW*1.18,bottom-.08,spring)*lower;
 float bandH=max(3.3,radius*.93),rowY=mod(max(0.,y-baseH),bandH);
 float upperW=radius*.23,upper=archMask(u,rowY,upperW,bandH*.13,bandH*.50)*(1.-lower);
 float upperFrame=archMask(u,rowY,upperW*1.16,bandH*.10,bandH*.50)*(1.-lower);
 float inset=max(arch,upper),frame=max(outerArch*(1.-arch),upperFrame*(1.-upper));
 if(inset>.001){
  vec3 slate=texture2D(darkStone,uv*.82).rgb*vec3(.65,.87,1.13)+vec3(.026,.039,.060);
  stone=mix(stone,slate,inset);
 }
 vec3 bronze=limestone*vec3(.65,.48,.27)+vec3(.05,.033,.012);
 stone=mix(stone,bronze,frame);
 // Radial voussoir joints above spring and shallow paired vertical piers.
 if(frame>.01&&y>spring&&y<spring+archW*1.18){
  float sector=fract((atan(u,max(.001,y-spring))/3.141593+.5)*9.);
  float joint=(1.-smoothstep(.025,.075,min(sector,1.-sector)))*detailFade;
  stone=mix(stone,bronze*.45,joint*frame);
 }
 float pier=(1.-smoothstep(radius*.028,radius*.043,abs(abs(u)-archW*1.31)))*interval(y,bottom,baseH*.57)*lower;
 float plinthBand=interval(y,baseH*.025,baseH*.06)*lower;
 stone=mix(stone,limestone*.67,max(pier*.72,plinthBand*.5));
 // Original incised armillary medallion above the real inspect tablet.
 vec2 crest=vec2(u,y-baseH*.78);float cr=min(radius*.19,baseH*.083);
 float rr=length(crest),disk=1.-smoothstep(cr-.03,cr+.03,rr);
 float ring=(1.-smoothstep(.026,.065,abs(rr-cr*.82)))*disk;
 float ellipse=(1.-smoothstep(.024,.06,abs(length(crest*vec2(1.,2.4))-cr*.64)))*disk;
 float meridian=(1.-smoothstep(.025,.055,abs(crest.x)))*disk;
 float cross=max(ring,max(ellipse,meridian))*lower*entrance;
 stone=mix(stone,limestone*.59,disk*lower*entrance);stone=mix(stone,bronze*.58,cross);
 float stringCourse=interval(y,baseH*.89,baseH*.935)*lower;
 stone=mix(stone,limestone*.64,stringCourse);
 glow=upperFrame*(1.-upper)*.025;
 vec2 signUV=vec2(u/(radius*.72)+.5,(y-baseH*.59)/(radius*.18)+.5);
#elif defined(RACC_KEEP)
 // Romanesque keep: solid grey ashlar, deep twin round-headed windows
 // with narrow divided panes, incised heraldic mask and battlement frieze.
 // These are masonry reliefs, not actual openings or traversable space.
 vec3 granite=texture2D(whiteStone,uv*.79).rgb*vec3(.72,.76,.65)+vec3(.050,.057,.041);
 stone=granite*(1.-course*.36)*(1.+blockTone*.8);
 float archW=min(radius*.18,1.25),center=archW*1.23,lu=abs(u)-center;
 float spring=baseH*.27,bottom=baseH*.095;
 float a1=archMask(lu,y,archW,bottom,spring)*lower;
 float a2=archMask(lu,y,archW*1.20,bottom-.10,spring)*lower;
 float upperH=max(3.8,radius*.97),rowY=mod(max(0.,y-baseH),upperH);
 float upperW=radius*.12,uu=abs(u)-upperW*1.30;
 float upper=archMask(uu,rowY,upperW,upperH*.18,upperH*.56)*(1.-lower);
 float upperFrame=archMask(uu,rowY,upperW*1.30,upperH*.14,upperH*.56)*(1.-lower);
 float niche=max(a1,upper),frame=max(a2*(1.-a1),upperFrame*(1.-upper));
 vec3 forest=vec3(.043,.070,.053);
 if(niche>.001)forest+=texture2D(darkStone,uv*.8).rgb*vec3(.59,.94,.69);
 stone=mix(stone,forest,niche);
 vec3 dress=granite*vec3(.75,.78,.64)+vec3(.024,.032,.016);
 stone=mix(stone,dress,frame);
 float aboveSpring=interval(y,spring,spring+archW*1.20);
 if(frame>.01&&aboveSpring>.0){
  float sector=fract((atan(lu,max(.001,y-spring))/3.141593+.5)*7.);
  stone=mix(stone,dress*.48,(1.-smoothstep(.025,.075,min(sector,1.-sector)))*frame*detailFade*aboveSpring);
 }
 // Lower reveal is a narrow stone mullion and transom, not bright neon.
 float mullion=(1.-smoothstep(.035,.070,abs(lu)))*a1*interval(y,bottom,spring);
 float transom=(1.-smoothstep(.035,.075,abs(y-baseH*.17)))*a1;
 stone=mix(stone,dress*.76,max(mullion,transom));
 float corner=1.-smoothstep(radius*.045,radius*.065,abs(abs(u)-radius*.35));
 float buttress=corner*interval(y,baseH*.05,baseH*.60)*lower;
 float blockJoint=(1.-smoothstep(.035,.085,abs(fract(y/courseH)-.5)))*detailFade;
 stone=mix(stone,granite*.73*(1.-blockJoint*.44),buttress*.9);
 // Original heraldic raccoon-mask relief inside a stone shield.
 vec2 crest=vec2(u,y-baseH*.76)/max(.35,radius*.20);
 float shield=(1.-smoothstep(.77,.89,abs(crest.x)))*interval(crest.y,-.93,.76)*(1.-smoothstep(.58,.94,abs(crest.x)+max(0.,-.35-crest.y)*.9))*lower*entrance;
 float ears=(1.-smoothstep(.24,.33,length(vec2(abs(crest.x)-.51,crest.y-.39))))*shield;
 float head=(1.-smoothstep(.71,.83,length(crest*vec2(1.,1.26))))*shield;
 vec2 eyes=vec2(abs(crest.x)-.29,crest.y-.04+(abs(crest.x)-.29)*.30);
 float eyeMask=(1.-smoothstep(.23,.32,length(eyes*vec2(1.,2.2))))*head;
 float nose=(1.-smoothstep(.09,.14,length(crest-vec2(0.,-.40))))*head;
 stone=mix(stone,granite*.61,shield);stone=mix(stone,dress*1.14,max(ears,head));stone=mix(stone,forest*.7,max(eyeMask,nose));
 // Articulated masonry corbels under the belt courses, all in-surface.
 float frieze=interval(y,baseH*.88,baseH*.95)*lower+interval(rowY,upperH*.84,upperH*.94)*(1.-lower);
 float corbel=(1.-smoothstep(.24,.31,abs(fract(u/(courseH*.83)+.5)-.5)))*frieze;
 stone=mix(stone,granite*.71,frieze);stone=mix(stone,dress*.52,corbel*.92);
 glow=upper*.012;
 vec2 signUV=vec2(u/(radius*.72)+.5,(y-baseH*.54)/(radius*.18)+.5);
#elif defined(FUSE_CRUCIBLE)
 // Gothic copper crucible: warm dark sandstone, elongated ribbed / pointed
 // lancets, copper cladding and an original forged junction medallion.
 // No new lights, doors, or actual through openings.
 vec3 wall=texture2D(whiteStone,uv*.91).rgb*vec3(.60,.46,.35)+vec3(.049,.036,.023);
 stone=wall*(1.-course*.32)*(1.+blockTone);
 float bayW=min(radius*.33,1.65),spring=baseH*.32,bottom=baseH*.05;
 float localU=abs(u),peak=spring+bayW*1.34-localU*1.34;
 float lancet=(1.-smoothstep(bayW*.90,bayW,localU))*interval(y,bottom,peak)*lower;
 float outer=(1.-smoothstep(bayW*1.12,bayW*1.20,localU))*interval(y,bottom-.10,peak+.27)*lower;
 float bandH=max(3.2,radius*1.05),rowY=mod(max(0.,y-baseH),bandH);
 float upperW=radius*.23,upperTop=bandH*.81-abs(u)*1.08;
 float upper=(1.-smoothstep(upperW*.92,upperW,localU))*interval(rowY,bandH*.14,upperTop)*(1.-lower);
 float upperOuter=(1.-smoothstep(upperW*1.11,upperW*1.20,localU))*interval(rowY,bandH*.10,upperTop+.24)*(1.-lower);
 float niche=max(lancet,upper),frame=max(outer*(1.-lancet),upperOuter*(1.-upper));
 vec3 cavity=vec3(.043,.032,.027);
 if(niche>.001)cavity+=texture2D(darkStone,uv*.89).rgb*vec3(.69,.55,.48);
 stone=mix(stone,cavity,niche);
 vec3 copper=wall*vec3(1.01,.64,.35)+vec3(.105,.058,.024);
 stone=mix(stone,copper,frame);
 float rails=(1.-smoothstep(.035,.075,abs(localU-bayW*.23)))*lancet;
 float upperRails=(1.-smoothstep(.030,.066,abs(localU-upperW*.26)))*upper;
 float cross=(1.-smoothstep(.035,.080,abs(y-baseH*.17)))*lancet;
 stone=mix(stone,copper*.70,max(rails,max(upperRails,cross)));
 float axle=(1.-smoothstep(radius*.027,radius*.055,abs(localU-radius*.40)))*interval(y,bottom,baseH*.77)*lower;
 stone=mix(stone,copper*.61,axle);
 // Copper riveted junction crest, not a logo copied from another source.
 vec2 c=vec2(u,y-baseH*.80)/max(.34,radius*.17);
 float disk=(1.-smoothstep(.86,.95,length(c)))*lower*entrance;
 float ring=(1.-smoothstep(.035,.10,abs(length(c)-.76)))*disk;
 float triangle=(1.-smoothstep(.035,.10,abs(abs(c.x)-(.57-c.y*.57))))*interval(c.y,-.47,.69)*disk;
 float join=(1.-smoothstep(.035,.10,abs(c.y+.47)))*interval(c.x,-.80,.80)*disk;
 float spine=(1.-smoothstep(.035,.10,abs(c.x)))*interval(c.y,-.69,.81)*disk;
 stone=mix(stone,wall*.64,disk);stone=mix(stone,copper,max(ring,max(triangle,max(join,spine))));
 float courseBand=interval(y,baseH*.91,baseH*.968)*lower+interval(rowY,bandH*.86,bandH*.95)*(1.-lower);
 stone=mix(stone,copper*.67,courseBand);
 glow=frame*.027;
 vec2 signUV=vec2(u/(radius*.75)+.5,(y-baseH*.61)/(radius*.18)+.5);
#elif defined(KYC3_AVIARY)
 // Warm classical aviary court, with broad aligned buff ashlar, terracotta
 // entablature, tall recessed bays and an original feather medallion.
 vec3 pale=texture2D(whiteStone,uv*.88).rgb*vec3(.99,.82,.61)+vec3(.048,.037,.022);
 stone=pale*(1.-course*.25)*(1.+blockTone);
 float bayW=min(radius*.29,1.65),bottom=baseH*.08,spring=baseH*.31;
 float panel=archMask(u,y,bayW,bottom,spring)*lower;
 float border=archMask(u,y,bayW*1.17,bottom-.08,spring)*lower*(1.-panel);
 float bandH=max(3.4,radius*.98),rowY=mod(max(0.,y-baseH),bandH);
 float slit=(1.-smoothstep(radius*.115,radius*.145,abs(abs(u)-radius*.18)))*interval(rowY,bandH*.17,bandH*.74)*(1.-lower);
 float topSlit=(1.-smoothstep(radius*.145,radius*.17,abs(abs(u)-radius*.18)))*interval(rowY,bandH*.14,bandH*.78)*(1.-lower);
 float inset=max(panel,slit);
 vec3 bronzeShade=vec3(.071,.052,.034);
 if(inset>.001)bronzeShade+=texture2D(darkStone,uv*.87).rgb*vec3(.91,.73,.57);
 stone=mix(stone,bronzeShade,inset);
 vec3 clay=pale*vec3(.68,.49,.31)+vec3(.060,.037,.014);
 stone=mix(stone,clay,max(border,topSlit*(1.-slit)));
 float pilaster=(1.-smoothstep(radius*.06,radius*.085,abs(abs(u)-radius*.40)))*interval(y,bottom,baseH*.78)*lower;
 float flute=.5+.5*cos(u/max(.036,radius*.016)*6.283185);
 stone=mix(stone,pale*(.75+.17*flute*detailFade),pilaster);
 float baseMould=(1.-smoothstep(radius*.09,radius*.12,abs(abs(u)-radius*.40)))*interval(y,bottom-.05,bottom+.24)*lower;
 float capital=(1.-smoothstep(radius*.10,radius*.13,abs(abs(u)-radius*.40)))*interval(y,baseH*.76,baseH*.81)*lower;
 stone=mix(stone,clay*.85,max(baseMould,capital));
 // Cornice dentils sit beneath a warm terracotta belt. Pure optical relief.
 float frieze=interval(y,baseH*.89,baseH*.95)*lower+interval(rowY,bandH*.84,bandH*.92)*(1.-lower);
 float dentil=(1.-smoothstep(.30,.37,abs(fract(u/(courseH*.72)+.5)-.5)))*frieze;
 stone=mix(stone,clay,frieze);stone=mix(stone,pale*.52,dentil*detailFade);
 // Engraved feather, a small original heraldic geometric drawing.
 vec2 c=vec2(u,y-baseH*.76)/max(.32,radius*.17);
 float disk=(1.-smoothstep(.87,.96,length(c)))*lower*entrance;
 float stem=1.-smoothstep(.025,.068,abs(c.x-(c.y+.4)*.38));
 float leaf=(1.-smoothstep(.42,.56,length(vec2(c.x-(c.y+.4)*.36,c.y)*vec2(1.4,.78))))*disk;
 float vane=(1.-smoothstep(.025,.065,abs(fract((c.y+abs(c.x)*.73)*4.0)-.5)))*leaf;
 stone=mix(stone,pale*.71,disk);stone=mix(stone,clay*.68,max(leaf*.55,max(vane,stem*disk)));
 glow=slit*.014;
 vec2 signUV=vec2(u/(radius*.76)+.5,(y-baseH*.59)/(radius*.18)+.5);
#else
 // Volcanic Doric memorial: dark brecciated marble, heavy squared registers,
 // triangular pediments and restrained warm bronze, no pale BURN arches.
 vec3 basalt=texture2D(darkStone,uv*.83).rgb*vec3(1.20,.88,.72)+vec3(.040,.027,.020);stone=basalt*(1.+blockTone);stone=mix(stone,vec3(.062,.045,.032),course*.60);
 // Subtle pointed Gothic-inspired lancet recesses below the actual Doric
 // temple pediment. These are memorial stone panels, not additional doors.
 float lancetTop=4.25+radius*.17-abs(u)*.68;float rect=(1.-smoothstep(radius*.22,radius*.24,abs(u)))*interval(y,.60,lancetTop)*lower;
 float rectOuter=(1.-smoothstep(radius*.27,radius*.29,abs(u)))*interval(y,.42,lancetTop+.23)*lower;
 stone=mix(stone,basalt*.50,rect);stone=mix(stone,vec3(.115,.065,.037)+basalt*.25,rectOuter*(1.-rect));
 float frieze=interval(y,baseH*.77,baseH*.94);float triglyph=(1.-smoothstep(.12,.19,abs(fract(u/.83)-.5)))*frieze;stone=mix(stone,basalt*.73+vec3(.055,.027,.013),frieze);stone=mix(stone,basalt*.35,triglyph);
 float lancetU=abs(fract(u/2.5+.5)-.5),lancetY=fract((y-baseH)/5.4);float inset=(1.-smoothstep(.21,.27,lancetU))*interval(lancetY,.13,.91-lancetU*.75)*(1.-lower);stone=mix(stone,basalt*.48,inset);float bronze=(1.-smoothstep(.025,.06,abs(fract(u/2.5+.5)-.5)))*inset;glow=bronze*.11+(1.-smoothstep(.04,.11,abs(y-baseH*.77)))*.20;
 vec2 signUV=vec2(u/(radius*.63)+.5,(y-(4.65+radius*.26))/(radius*.15)+.5);
#endif
 float signIn=step(0.,signUV.x)*step(signUV.x,1.)*step(0.,signUV.y)*step(signUV.y,1.)*lower*entrance;if(signIn>.5)stone=texture2D(plaque,signUV).rgb*.9;
 // A low, steady architectural wash reveals the dark volcanic stone even
 // at the trough of the independent animated inferno. It never depends on
 // the sheath phase or changes the bright daylight/IMM marble treatment.
#ifdef PYRO_DORIC
 float light=mix(.62,1.0,day)*vKey;
#elif defined(IMG_OBSERVATORY)
 float light=mix(.53,1.0,day)*vKey;
#elif defined(RACC_KEEP)
 float light=mix(.57,1.0,day)*vKey;
#elif defined(FUSE_CRUCIBLE)
 float light=mix(.63,1.0,day)*vKey;
#elif defined(KYC3_AVIARY)
 float light=mix(.52,1.0,day)*vKey;
#else
 float light=mix(.38,1.0,day)*vKey;
#endif
 vec3 o=stone*light*(.80+.20*smoothstep(0.,1.5,y))+accent*glow*(.7+.35*(1.-day))+vec3(.6,.65,1.)*flash*.16;gl_FragColor=vec4(max(o,0.),1.);\n${TAIL}\n}`});}
