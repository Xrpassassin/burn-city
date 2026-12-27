// Distinct original companion memorial treatments. No extra collision or
// navigable meshes. All original BURN shader/column profiles remain separate.
export function companionFrontDirection(node,sides){const step=Math.PI*2/sides,offset=sides===4?Math.PI/4:0,a=Math.atan2(-node.pos.x,-node.pos.z),k=Math.round((a-offset)/step-.5),face=(k+.5)*step+offset;return [Math.sin(face),Math.cos(face)];}
// Low graphics keeps the distinct profiles and true ledger geometry but
// avoids physically based material work on the decorative trim. An explicit
// rollback restores the original preview render path, including full columns.
export function companionLowCost(tier,query){const flag=query.get('companionlite');return tier==='low'&&(flag===null||flag==='1');}
export function companionColumnPlan(profile,width,height,sides,low=false){const ionic=profile.order==='ionic';return {order:profile.order,radius:Math.min(width*(ionic?.10:.125),ionic?.78:.86),center:width*(ionic?.92:.89),height:height*(ionic?.94:.91),foot:height*.025,sides,radialSegments:ionic?16:12,low};}
function lathe(THREE,points,sides){const g=new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r,y)),sides);const uv=g.attributes.uv;g.deleteAttribute('uv');g.setAttribute('uv',uv);return g;}
export function makeCompanionColumn(THREE,plan){const {radius:r,height:h,radialSegments:seg,order}=plan,ionic=order==='ionic';
 // Ionic-inspired: slender entasis, nested torus/neck mouldings, opposed
 // capital lobes. Doric-inspired: broader faceted piers, simple heavy abacus.
 let rings=ionic?[[0,0],[1,0],[1,.025],[.83,.035],[.94,.048],[.76,.06],[.66,.09],[.68,.30],[.62,.72],[.60,.865],[.72,.895],[.85,.92],[.96,.94],[.96,.97],[1,.98],[1,1],[0,1]]:[[0,0],[1,0],[1,.05],[.84,.06],[.82,.11],[.82,.30],[.73,.79],[.69,.875],[.83,.90],[.93,.94],[1,.955],[1,1],[0,1]];
 // Preserve all broad plinth/capital mouldings and alternating radial
 // profiles; eliminate only subpixel shaft control bands on low graphics.
 if(plan.low)rings=rings.filter((_,i)=>!(ionic?[3,7,13]:[4,5,9]).includes(i));
 const g=lathe(THREE,rings.map(([a,y])=>[a*r,(y-.5)*h]),seg),p=g.attributes.position,uv=g.attributes.uv;
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),y=p.getY(i),t=y/h+.5,q=Math.hypot(x,z);if(q>1e-6){const a=Math.atan2(x,z);let f=1;if(ionic){if(t>.08&&t<.88)f-=.085*(.5+.5*Math.cos(a*8));if(t>=.915&&t<.98)f=.85+.15*Math.cos(a*2);}else if(t>.10&&t<.89)f=.93+.07*Math.cos(a*6);p.setXYZ(i,x*f,y,z*f);}uv.setXY(i,uv.getX(i)*Math.max(1,Math.PI*2*r/2.1),uv.getY(i)*h/2.7);}p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();return g;}
export function makeCompanionCornice(THREE,profile,r,sides){const q=profile.order==='ionic'?[[0,-.3],[1.18,-.3],[1.18,-.24],[1.08,-.19],[1.13,-.13],[1.10,-.06],[1.15,.01],[1.16,.10],[1.12,.19],[1.14,.3],[0,.3]]:[[0,-.3],[1.18,-.3],[1.18,-.17],[1.07,-.17],[1.07,.06],[1.16,.06],[1.16,.21],[1.14,.3],[0,.3]];return lathe(THREE,q.map(([a,y])=>[a*r,y]),sides);}
export function makeCompanionPlinth(THREE,profile,w){const q=profile.order==='ionic'?[[0,-.25],[2.05,-.25],[2.05,-.15],[2,-.15],[2,-.05],[1.95,-.05],[1.95,.05],[1.90,.05],[1.90,.15],[1.85,.15],[1.85,.25],[0,.25]]:[[0,-.25],[2.05,-.25],[2.05,-.06],[1.93,-.06],[1.93,.10],[1.85,.10],[1.85,.25],[0,.25]];return lathe(THREE,q.map(([a,y])=>[a*w,y]),40);}
// Original temple pediment and architrave relief. Embedded into the existing
// tapered octagonal face; total radius stays inside the unchanged collider.
// It shares the cornice material and static batch, never a navigable new mesh.
export function makeCompanionPediment(THREE,profile,seg0,sides,front){
 const w=seg0.cw,h=seg0.sh,ionic=profile.order==='ionic',half=w*(ionic?.32:.34),baseY=Math.min(h*.52,ionic?5.1+w*.15:4.65+w*.40),peakY=Math.min(h*.79,baseY+w*(ionic?.14:.17)),beamH=Math.min(h*.08,w*(ionic?.048:.068)),apothem=Math.cos(Math.PI/sides),surface=y=>(w+(seg0.top-w)*y/h)*apothem;
 const backR=surface(peakY)-.04,frontR=Math.min(surface(baseY-beamH)+w*.055,Math.sqrt((w*1.04)**2-half**2)-.04),depth=Math.max(.06,frontR-backR);
 const tri=new THREE.Shape();tri.moveTo(-half,baseY);tri.lineTo(0,peakY);tri.lineTo(half,baseY);tri.closePath();const beam=new THREE.Shape();beam.moveTo(-half,baseY-beamH);beam.lineTo(-half,baseY);beam.lineTo(half,baseY);beam.lineTo(half,baseY-beamH);beam.closePath();
 const g=new THREE.ExtrudeGeometry([tri,beam],{depth,bevelEnabled:true,bevelThickness:.025,bevelSize:.025,bevelSegments:1,steps:1,curveSegments:1}),p=g.attributes.position,uv=g.attributes.uv,tx=front[1],tz=-front[0];
 for(let i=0;i<p.count;i++){const u=p.getX(i),y=p.getY(i),r=backR+p.getZ(i)+(y<baseY-.02?Math.min(.045,w*.005):0);p.setXYZ(i,tx*u+front[0]*r,y,tz*u+front[1]*r);uv.setXY(i,u/2.7,y/2.7);}p.needsUpdate=true;uv.needsUpdate=true;g.computeVertexNormals();g.clearGroups();g.deleteAttribute('uv');g.setAttribute('uv',uv);return g;
}
export function companionFill(profile,day){return profile.order==='ionic'?{stone:.16+.40*day,cornice:.11+.31*day}:{stone:.24+.43*day,cornice:.12+.27*day};}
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
export function makeCompanionArt(THREE,doc,renderer,profile,textures,low=false){const {white,dark,loaded}=textures,ionic=profile.order==='ionic';const canvas=doc.createElement('canvas');canvas.width=512;canvas.height=128;const x=canvas.getContext('2d');x.fillStyle=ionic?'#152b3b':'#2a1713';x.fillRect(0,0,512,128);x.strokeStyle=ionic?'#a5c9dd':'#a66b44';x.lineWidth=4;x.strokeRect(7,7,498,114);x.lineWidth=1;x.strokeRect(15,15,482,98);x.fillStyle=ionic?'#e3edf2':'#e1a66e';x.textAlign='center';x.font='bold 60px Georgia,serif';x.fillText(ionic?'IMM':'XRPYRO',256,70);x.font='bold 19px Georgia,serif';x.fillText(profile.title,256,100);const plaque=new THREE.CanvasTexture(canvas);plaque.colorSpace=THREE.SRGBColorSpace;plaque.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const stone=ionic?decorationMaterial(THREE,{color:0xd3e0e5,map:white,metalness:.03,roughness:.67,emissive:0xc5d7e4,emissiveMap:white,emissiveIntensity:.5},low):decorationMaterial(THREE,{color:0xd2ab91,map:dark,metalness:.06,roughness:.69,emissive:0xffb185,emissiveMap:dark,emissiveIntensity:.67},low);
 const cornice=ionic?decorationMaterial(THREE,{color:0xdbe6e9,map:white,metalness:.05,roughness:.56,emissive:0xd4e4f3,emissiveMap:white,emissiveIntensity:.42},low):decorationMaterial(THREE,{color:0x9b7254,map:white,metalness:.12,roughness:.61,emissive:0xa47754,emissiveMap:white,emissiveIntensity:.39},low);
 const darkStone=ionic?decorationMaterial(THREE,{color:0x9aafc1,map:dark,metalness:.07,roughness:.66,emissive:0x0b1420,emissiveIntensity:.05},low):decorationMaterial(THREE,{color:0xb09886,map:dark,metalness:.11,roughness:.65,emissive:0x68351c,emissiveIntensity:.09},low);return {white,dark,plaque,loaded,stone,cornice,darkStone};}
export function companionBodyMaterial(THREE,{art,node,profile,sides,silhouette,U,fogU,FOGV,TAIL}){return new THREE.ShaderMaterial({fog:true,defines:profile.order==='ionic'?{IMM_IONIC:''}:{PYRO_DORIC:''},uniforms:{...fogU(),whiteStone:{value:art.white},darkStone:{value:art.dark},plaque:{value:art.plaque},origin:{value:node.pos.clone()},radius:{value:node.w},baseH:{value:node.h*.42},height:{value:node.h},facets:{value:sides},silhouette:{value:silhouette},entranceDir:{value:new THREE.Vector2(...companionFrontDirection(node,sides))},artScale:{value:new THREE.Vector2(1,1)},accent:{value:new THREE.Color(profile.accent)},day:U.day,flash:U.flash},
 vertexShader:`uniform vec3 origin;uniform vec2 artScale,entranceDir;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n${FOGV}\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;vec3 n=normalize(transpose(inverse(mat3(modelMatrix)))*normal);vec3 p=(wp-origin)/vec3(max(.01,artScale.x),max(.01,artScale.y),max(.01,artScale.x));vec2 face=n.xz/max(.0001,length(n.xz));vStone=vec2(dot(p.xz,vec2(face.y,-face.x)),max(0.,p.y));vEntrance=step(.98,dot(face,entranceDir));vKey=.58+.42*max(0.,dot(n,vec3(-.3665,.733,.576)));vCap=step(.6,abs(n.y));vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
 fragmentShader:`uniform sampler2D whiteStone,darkStone,plaque;uniform vec3 origin,accent;uniform vec2 artScale;uniform float radius,baseH,day,flash;varying vec3 wp;varying vec2 vStone;varying float vEntrance,vKey,vCap;\n#include <fog_pars_fragment>\nfloat interval(float v,float a,float b){return smoothstep(a,a+.06,v)*(1.-smoothstep(b-.06,b,v));}
void main(){float u=vStone.x,y=vStone.y,entrance=step(.5,vEntrance);vec2 uv=vStone/3.4;if(vCap>.5)uv=(wp-origin).xz/(max(.01,artScale.x)*3.4);float lower=1.-smoothstep(baseH-.15,baseH+.15,y);float d=length(cameraPosition-wp),detail=1.-smoothstep(75.,150.,d);float courseH;float blockW;
#ifdef IMM_IONIC
 courseH=.68;blockW=1.60;
#else
 courseH=.86;blockW=1.84;
#endif
 vec2 block=vec2(u/blockW,y/courseH);float row=floor(block.y);
#ifdef PYRO_DORIC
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
#else
 float light=mix(.38,1.0,day)*vKey;
#endif
 vec3 o=stone*light*(.80+.20*smoothstep(0.,1.5,y))+accent*glow*(.7+.35*(1.-day))+vec3(.6,.65,1.)*flash*.16;gl_FragColor=vec4(max(o,0.),1.);\n${TAIL}\n}`});}
