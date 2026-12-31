import * as THREE from '../vendor/three/build/three.module.min.js';

// Original mining-tool viewmodel. This is presentation only: tier and
// progress are read from Mine, never inferred from the mesh or animation.
const PROFILES=[
 {steel:0x697479,wood:0x895e37,grip:0x403128,trim:0x51595a,head:[[-.31,.31],[-.20,.38],[-.06,.40],[.08,.39],[.23,.35],[.27,.30],[.25,.26],[.10,.29],[-.05,.30],[-.18,.27]],insert:[]},
 {steel:0x8b9ba0,wood:0x664631,grip:0x312d2a,trim:0x9caaa9,head:[[-.34,.29],[-.22,.39],[-.08,.42],[.07,.42],[.23,.39],[.33,.33],[.31,.27],[.18,.29],[.05,.30],[-.12,.30],[-.24,.26]],insert:[]},
 {steel:0x4b575b,wood:0x62432e,grip:0x342d29,trim:0xe1ab4b,head:[[-.34,.30],[-.24,.38],[-.10,.42],[.10,.42],[.24,.36],[.32,.32],[.30,.26],[.18,.29],[.03,.32],[-.17,.30]],insert:[[[-.18,.34],[-.08,.39],[.08,.39],[.18,.34],[.06,.34],[-.08,.33]]]},
 {steel:0x485d60,wood:0x4b4432,grip:0x203a30,trim:0x58c59a,head:[[-.36,.28],[-.23,.40],[-.10,.43],[.10,.43],[.27,.38],[.34,.27],[.24,.29],[.11,.32],[-.06,.32],[-.22,.29]],insert:[[[-.26,.355],[-.13,.405],[-.06,.375],[-.16,.345]],[ [.06,.38],[.16,.405],[.24,.355],[.13,.345]]]},
 {steel:0x8c9eaa,wood:0x3f4346,grip:0x283640,trim:0x8ad9f4,head:[[-.37,.29],[-.21,.41],[-.08,.435],[.08,.435],[.21,.41],[.37,.29],[.24,.31],[.09,.335],[-.09,.335],[-.24,.31]],insert:[[[-.28,.339],[-.15,.409],[-.04,.405],[-.12,.361]],[ [.04,.405],[.15,.409],[.28,.339],[.12,.361]]]}
];
const light=new THREE.Vector3(.3,.7,.63).normalize(),metalHighlight=new THREE.Color(0xd2e2e6),gemHighlight=new THREE.Color(0xe2fcff);
function plate(points,depth,bevel,z=0){
 const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
 const g=new THREE.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,curveSegments:1});
 g.translate(0,0,z-depth/2);return g;
}
function ring(r1,r2,h,y,n=10){return new THREE.CylinderGeometry(r1,r2,h,n,1,false).translate(0,y,0);}
// Small ellipsoids form the worn work glove at the grip, rather than a floating tool.
function glovePart(x,y,z,rx,ry,rz){return new THREE.SphereGeometry(1,10,6).scale(rx,ry,rz).translate(x,y,z);}
function makeGeometry(tier){
 const p=PROFILES[tier];if(!p)throw new RangeError('unknown mine pickaxe tier');
 const positions=[],colors=[],normal=new THREE.Vector3(),base=new THREE.Color(),c=new THREE.Color();
 function add(raw,hex,finish){
  const g=raw.index?raw.toNonIndexed():raw;
  if(g!==raw)raw.dispose();
  const xyz=g.getAttribute('position'),norm=g.getAttribute('normal');base.setHex(hex);
  for(let i=0;i<xyz.count;i++){
   const x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i);
   normal.fromBufferAttribute(norm,i).normalize();
   const facing=Math.max(0,normal.dot(light)),rim=Math.max(0,normal.z);
   const variation=finish==='wood'?.95+.05*Math.cos(y*56+x*84+z*49):1;
   c.copy(base).multiplyScalar((.52+.40*facing+.10*rim)*variation);
   if(finish==='metal')c.lerp(metalHighlight,.07*facing+.11*(1-Math.abs(normal.z))*facing);
   if(finish==='gem')c.lerp(gemHighlight,.22*facing);
   positions.push(x,y,z);colors.push(c.r,c.g,c.b);
  }
  g.dispose();
 }
 const shaft=new THREE.LatheGeometry([[-.39,.027],[-.35,.033],[-.12,.031],[.04,.026],[.17,.028],[.33,.036],[.365,.032]].map(([y,r])=>new THREE.Vector2(r,y)),10);
 add(shaft,p.wood,'wood');
 add(ring(.039,.042,.22,-.26),p.grip,'leather');
 for(let i=0;i<7;i++)add(ring(.042,.042,.012,-.36+i*.031),p.grip,'leather');
 add(ring(.050,.041,.075,.275),p.trim,'metal');
 add(ring(.045,.045,.018,-.142),p.trim,'metal');
 // Gloved palm and curled fingers wrap the lower grip. Rounded silhouettes,
 // muted leather and a cuff all share the same one-draw viewmodel geometry.
 add(glovePart(.025,-.277,.041,.058,.074,.037),0x3e3934,'leather');
 for(let i=0;i<4;i++)add(glovePart(-.022,-.235-i*.026,.053,.046,.015,.020),0x68564a,'leather');
 add(glovePart(.045,-.226,.048,.028,.040,.021),0x51463d,'leather');
 add(glovePart(.042,-.354,.027,.048,.050,.038),0x292b2a,'leather');
 add(plate(p.head,.064,.009),p.steel,'metal');
 // Brass binding and mineral inlays are decorative, not mechanical bonuses.
 for(const poly of p.insert)for(const z of [-.037,.037])add(plate(poly,.008,.002,z),p.trim,tier>=3?'gem':'metal');
 if(tier>=1)add(ring(.047,.047,.028,.36),p.trim,'metal');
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
 return {x:-.22+(active&&!reduced?.42*stroke:0),y:.24+.13*p,z:-.25+(active&&!reduced?.48*stroke:0),lift:active&&!reduced?.09*stroke:0,reach:direct&&!reduced&&active?Math.sin(Math.max(0,(p-.28)/.72)*Math.PI/2):0,direct};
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
 mesh.position.set((.60-.42*(pose.reach||0))*halfW-center.x*scale,((pose.direct?-.38:-.12)+pose.lift+.12*(pose.reach||0))*halfH-center.y*scale,-depth-center.z*scale);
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
