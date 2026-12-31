import * as THREE from '../vendor/three/build/three.module.min.js';

// Original mining-tool viewmodel. This is presentation only: tier and
// progress are read from Mine, never inferred from the mesh or animation.
// Cross-sections are [lengthwise position, centre height, half thickness,
// half blade-face width]. A forged point narrows in both dimensions; the
// opposite chisel flares in width but thins for a useful cutting edge.
const PROFILES=[
 {steel:0x596368,edge:0xa7b5b9,wood:0x95663e,grip:0x3b3028,trim:0x535b5a,sections:[[-.38,.275,.004,.008],[-.28,.32,.019,.024],[-.17,.355,.034,.036],[0,.36,.053,.048],[.15,.338,.031,.039],[.25,.302,.019,.055],[.30,.278,.006,.066]],inlay:[]},
 {steel:0x4d5b61,edge:0xb6c7cc,wood:0x735036,grip:0x302d2a,trim:0x86989a,sections:[[-.40,.265,.003,.007],[-.30,.328,.020,.026],[-.17,.375,.037,.043],[0,.37,.055,.055],[.15,.348,.037,.044],[.26,.310,.019,.066],[.33,.272,.006,.075]],inlay:[]},
 {steel:0x4e585d,edge:0xc0cdd1,wood:0x725035,grip:0x342d29,trim:0xd6a145,sections:[[-.405,.25,.004,.009],[-.30,.321,.021,.028],[-.17,.376,.040,.047],[0,.375,.055,.058],[.17,.35,.036,.045],[.29,.300,.021,.069],[.34,.269,.006,.079]],inlay:[[-.18,.377,.035,.026],[.16,.354,.033,.025]]},
 {steel:0x405458,edge:0xb0d2d0,wood:0x544a36,grip:0x263b32,trim:0x50b98a,sections:[[-.415,.252,.004,.008],[-.31,.333,.023,.031],[-.16,.385,.041,.050],[0,.382,.056,.060],[.17,.350,.038,.050],[.30,.304,.021,.071],[.355,.265,.006,.080]],inlay:[[-.18,.384,.036,.028],[.16,.356,.035,.027]]},
 {steel:0x637684,edge:0xd0e9f0,wood:0x485157,grip:0x283640,trim:0x7dcfe8,sections:[[-.43,.25,.004,.009],[-.32,.337,.023,.030],[-.17,.392,.041,.051],[0,.39,.058,.060],[.18,.352,.039,.051],[.32,.300,.019,.075],[.37,.263,.005,.083]],inlay:[[-.19,.391,.040,.029],[.17,.359,.039,.028]]}
];
const light=new THREE.Vector3(.3,.7,.63).normalize(),metalHighlight=new THREE.Color(0xd2e2e6),gemHighlight=new THREE.Color(0xe2fcff);
// Eight vertices around each beveled section: broad faces, chamfers, and
// distinct tip faces. The final stations actually converge at the steel ends
// rather than extruding a flat silhouette at constant thickness.
function forgedHead(sections){
 const corners=[[-.55,-1],[.55,-1],[1,-.55],[1,.55],[.55,1],[-.55,1],[-1,.55],[-1,-.55]];
 const verts=[],idx=[];
 for(const [x,y,h,w] of sections)for(const [cy,cz] of corners)verts.push(x,y+cy*h,cz*w);
 const last=sections.length-1;
 for(let j=0;j<last;j++)for(let i=0;i<8;i++){
  const k=j*8+i,n=j*8+(i+1)%8;
  idx.push(k,n,k+8,n,n+8,k+8);
 }
 for(let i=1;i<7;i++){idx.push(0,i+1,i);idx.push(last*8,last*8+i,last*8+i+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);
 const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}
function inset(x,y,r,h,z){
 return new THREE.OctahedronGeometry(1,0).scale(r,h,.011).translate(x,y,z);
}
function ring(r1,r2,h,y,n=10){return new THREE.CylinderGeometry(r1,r2,h,n,1,false).translate(0,y,0);}
// Small ellipsoids form the worn work glove at the grip, rather than a floating tool.
function glovePart(x,y,z,rx,ry,rz){return new THREE.SphereGeometry(1,10,6).scale(rx,ry,rz).translate(x,y,z);}
function makeGeometry(tier){
 const p=PROFILES[tier];if(!p)throw new RangeError('unknown mine pickaxe tier');
 const positions=[],colors=[],normal=new THREE.Vector3(),base=new THREE.Color(),edge=new THREE.Color(),c=new THREE.Color();
 function add(raw,hex,finish,edgeHex=hex){
  const g=raw.index?raw.toNonIndexed():raw;
  if(g!==raw)raw.dispose();
  const xyz=g.getAttribute('position'),norm=g.getAttribute('normal');base.setHex(hex);edge.setHex(edgeHex);
  for(let i=0;i<xyz.count;i++){
   const x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i);
   normal.fromBufferAttribute(norm,i).normalize();
   const facing=Math.max(0,normal.dot(light)),rim=Math.max(0,normal.z);
   const variation=finish==='wood'?.93+.07*Math.cos(x*190+z*72+Math.sin(y*41)*.7):finish==='leather'?.92+.08*Math.cos(x*90+y*53+z*39):1;
   c.copy(base).multiplyScalar((.52+.40*facing+.10*rim)*variation);
   if(finish==='metal'){
    const polished=clamp((Math.abs(x)-.17)/.17,0,1);
    c.lerp(edge,polished*.37);
    c.lerp(metalHighlight,(.05+.26*Math.max(0,normal.y))*(.18+.82*facing));
   }
   if(finish==='gem')c.lerp(gemHighlight,.35*facing);
   positions.push(x,y,z);colors.push(c.r,c.g,c.b);
  }
  g.dispose();
 }
 // Tapered oval hickory shaft, smooth ferrule and a slender bound grip.
 const shaft=new THREE.LatheGeometry([[-.39,.025],[-.35,.032],[-.12,.029],[.04,.024],[.17,.026],[.33,.033],[.365,.030]].map(([y,r])=>new THREE.Vector2(r,y)),10).scale(1,1,.86);
 add(shaft,p.wood,'wood');
 add(ring(.035,.038,.22,-.26,10).scale(1,1,.89),p.grip,'leather');
 for(let i=0;i<6;i++)add(ring(.037,.037,.007,-.35+i*.036,8).scale(1,1,.89),0x3f3731,'leather');
 add(ring(.043,.035,.074,.285),p.trim,'metal',p.edge);
 add(ring(.039,.039,.012,-.145),p.trim,'metal');
 // Palm, curled fingers and a visibly connected work sleeve. Keep the
 // proportions slim and the fingers close to the actual shaft.
 add(glovePart(.020,-.271,.043,.048,.067,.030),0x393631,'leather');
 for(let i=0;i<4;i++)add(glovePart(-.018,-.233-i*.026,.036,.038,.012,.020),0x584b40,'leather');
 add(glovePart(.038,-.221,.039,.021,.036,.019),0x4a4138,'leather');
 add(glovePart(.014,-.345,.025,.039,.042,.030),0x383733,'leather');
 // Tapered wrist cuff below the grip. Not a disconnected hand or floating
 // sphere: the forearm joins the palm, glove flare and sleeve continuously.
 add(ring(.040,.053,.09,-.393,8).rotateZ(.18).translate(-.031,-.004,.020),0x292e30,'leather');
 add(ring(.048,.051,.012,-.408,8).rotateZ(.18).translate(-.031,-.004,.020),0x4a4b46,'leather');
 add(forgedHead(p.sections),p.steel,'metal',p.edge);
 // Material tiers use restrained fitted metal and faceted mineral inlays,
 // not emissive plastic. Both faces are finished, no lighting draw needed.
 for(const [x,y,r,h] of p.inlay)for(const z of [-.05,.05])add(inset(x,y,r,h,z),p.trim,tier>=3?'gem':'metal',p.edge);
 if(tier>=1)add(ring(.043,.043,.018,.339,10),p.trim,'metal',p.edge);
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}
export function buildPickaxeGeometry(tier){return makeGeometry(tier);}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
// The mining engine supplies normalized progress. No timers, target or state
// changes here; cancelling returns the viewmodel to rest immediately.
export function pickaxePose(progress,active,reduced=false,direct=false){
 const p=active&&!reduced?clamp(Number.isFinite(progress)?progress:0,0,1):0;
 // A loading arc followed by a smooth downward working stroke.
 const stroke=p<.38?Math.sin(p/.38*Math.PI/2):Math.cos((p-.38)/.62*Math.PI);
 if(direct){
  // A deliberate loading arc, then a brisk strike aimed toward the rock.
  // The arc is tied to accepted mining progress, never an independent timer.
  const live=active&&!reduced,load=live&&p<.38?Math.sin(p/.38*Math.PI/2):live?Math.cos((p-.38)/.62*Math.PI/2):0;
  const reach=live?Math.sin(Math.max(0,(p-.28)/.72)*Math.PI/2):0;
  return {x:-.22+.45*load-.36*reach,y:.24+.15*reach,z:-.25+.45*load-.40*reach,lift:.11*load-.025*reach,reach,direct};
 }
 return {x:-.22+(active&&!reduced?.42*stroke:0),y:.24+.13*p,z:-.25+(active&&!reduced?.48*stroke:0),lift:active&&!reduced?.09*stroke:0,reach:0,direct};
}
const v=new THREE.Vector3(),box=new THREE.Box3(),center=new THREE.Vector3(),size=new THREE.Vector3(),rotation=new THREE.Matrix4();
// Fit the whole rotated object beside the reticle, in camera coordinates. A
// shallow depth and conservative near-side margin keep it inside the view.
export function fitPickaxe(mesh,aspect,fov,pose){
 const depth=pose.direct?.43:.28,halfH=depth*Math.tan(fov*Math.PI/360),halfW=halfH*Math.max(.1,aspect);
 mesh.rotation.set(pose.x,pose.y,pose.z);rotation.makeRotationFromEuler(mesh.rotation);
 box.copy(mesh.geometry.boundingBox).applyMatrix4(rotation);
 box.getCenter(center);box.getSize(size);
 const scale=pose.direct?Math.min(.75*halfW/size.x,1.17*halfH/size.y,.13/size.z):Math.min(.50*halfW/size.x,.82*halfH/size.y,.045/size.z);
 mesh.scale.setScalar(scale);
 mesh.position.set((.60-.42*(pose.reach||0))*halfW-center.x*scale,((pose.direct?-.38+.12*clamp((.85-aspect)/.4,0,1):-.12)+pose.lift+.12*(pose.reach||0))*halfH-center.y*scale,-depth-center.z*scale);
 return scale;
}
export function createMinePickaxe(scene,camera,{reduced=false}={}){
 const geometry=PROFILES.map((_,i)=>makeGeometry(i));
 const material=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false});
 const mesh=new THREE.Mesh(geometry[0],material);
 mesh.name='mine-pickaxe-viewmodel';mesh.frustumCulled=false;camera.add(mesh);scene.add(camera);
 let currentTier=0,pose=pickaxePose(0,false,reduced);
 function update(tier,progress,active,direct=false){
  if(Number.isInteger(tier)&&tier>=0&&tier<geometry.length&&tier!==currentTier){currentTier=tier;mesh.geometry=geometry[tier];}
  pose=pickaxePose(progress,active,reduced,direct);
  fitPickaxe(mesh,camera.aspect,camera.fov,pose);
 }
 function read(){
  camera.updateMatrixWorld();mesh.updateMatrixWorld();
  const b=mesh.geometry.boundingBox,min=[Infinity,Infinity],max=[-Infinity,-Infinity];
  for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
   v.set(x,y,z).applyMatrix4(mesh.matrixWorld).project(camera);
   min[0]=Math.min(min[0],v.x);min[1]=Math.min(min[1],v.y);max[0]=Math.max(max[0],v.x);max[1]=Math.max(max[1],v.y);
  }
  return {tier:currentTier,pose:{...pose},bounds:[...min,...max],triangles:mesh.geometry.getAttribute('position').count/3};
 }
 return {update,read};
}
