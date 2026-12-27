// Firekeeper-specific presentation, not gameplay particles or simulation.
// The owner's approved Burned Knight GLB stays byte-identical. No dynamic
// light, bloom dependency, textures, or external provider. Optional and
// entirely disposable; far LOD adds zero geometry/draw calls.
export const EMBER_LIMITS=Object.freeze({
 desktop:Object.freeze({sparks:18,wisps:4,vertices:18+4*18,triangles:4*6,draws:2}),
 phone:Object.freeze({sparks:10,wisps:2,vertices:10+2*18,triangles:2*6,draws:2}),
 far:Object.freeze({sparks:0,wisps:0,vertices:0,triangles:0,draws:0})
});
export const emberBudget=(phone,lod)=>lod==='far'?EMBER_LIMITS.far:phone?EMBER_LIMITS.phone:EMBER_LIMITS.desktop;
const fract=x=>x-Math.floor(x),hash=(i,k=0)=>fract(Math.sin(i*127.1+k*311.7+13.7)*43758.5453);
export function emberFlicker(t){t=Number.isFinite(t)?Math.max(0,t):0;return 1+.095*Math.sin(t*7.3)+.055*Math.sin(t*11.9+.6)+.035*Math.sin(t*19.3+2);}
export function emberSeed(i){
 const side=i%2?1:-1;
 return {angle:side*(.68+hash(i,1)*1.55),life:.65+hash(i,2)*.75,offset:hash(i,3),rise:.095+hash(i,4)*.12,drift:(hash(i,5)-.5)*.045,size:1.15+hash(i,6)*1.5};
}
export function emberParticle(i,t){
 const s=emberSeed(i),clock=t/s.life+s.offset,cycle=Math.floor(clock),age=fract(clock),alpha=Math.sin(Math.PI*age)*(.22+.38*hash(i,cycle+7));
 return {...s,cycle,age,alpha,dx:s.drift*age+.012*Math.sin(age*2.9+i),dy:s.rise*age,dz:.018*age*Math.sin(i*1.4+age*3)};
}
function makeAttrs(THREE,n,withSize){
 const geom=new THREE.BufferGeometry(),position=new Float32Array(n*3),color=new Float32Array(n*3),alpha=new Float32Array(n);
 geom.setAttribute('position',new THREE.BufferAttribute(position,3).setUsage(THREE.DynamicDrawUsage));
 geom.setAttribute('color',new THREE.BufferAttribute(color,3).setUsage(THREE.DynamicDrawUsage));
 geom.setAttribute('emberAlpha',new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage));
 const size=withSize?new Float32Array(n):null;
 if(size)geom.setAttribute('emberSize',new THREE.BufferAttribute(size,1).setUsage(THREE.DynamicDrawUsage));
 return {geom,position,color,alpha,size};
}
const commonMaterial={transparent:true,depthWrite:false,depthTest:true};
export function createFirekeeperEmbers({THREE,scene,model,phone=false,lod='near'}){
 const budget=emberBudget(phone,lod);
 if(!budget.sparks||!model||!scene)return {budget:EMBER_LIMITS.far,update(){},dispose(){},measure(){return {enabled:false,draws:0,vertices:0,triangles:0};}};
 let mesh=null;model.traverse(o=>{if(!mesh&&o.isSkinnedMesh&&o.material?.emissiveMap)mesh=o;});
 const neckIndex=mesh?.skeleton.bones.findIndex(b=>b.name==='neck')??-1;
 if(!mesh||neckIndex<0)return {budget:EMBER_LIMITS.far,update(){},dispose(){},measure(){return {enabled:false,draws:0,vertices:0,triangles:0};}};
 const neck=mesh.skeleton.bones[neckIndex],ib=mesh.skeleton.boneInverses[neckIndex];
 const base=mesh.material,material=base.clone(),pulse={value:1};
 const previousHook=base.onBeforeCompile.bind(material),baseKey=base.customProgramCacheKey();
 material.onBeforeCompile=shader=>{
  previousHook(shader);shader.uniforms.uBurnedCollarFlicker=pulse;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n uniform float uBurnedCollarFlicker;')
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
// Only the orange ember atlas tile (.25-.50, .50-.75) fluctuates.
// The separate gold eye-slit tile and all other materials stay unchanged.
float collar = step(.251,vEmissiveMapUv.x)*step(vEmissiveMapUv.x,.499)*step(.501,vEmissiveMapUv.y)*step(vEmissiveMapUv.y,.749);
totalEmissiveRadiance *= mix(1.0,uBurnedCollarFlicker,collar);
#endif`);
 };
 material.customProgramCacheKey=()=> baseKey+'|burned-knight-collar-v1';material.needsUpdate=true;mesh.material=material;
 const p=makeAttrs(THREE,budget.sparks,true),w=makeAttrs(THREE,budget.wisps*18,false);
 const pointsMat=new THREE.ShaderMaterial({...commonMaterial,blending:THREE.AdditiveBlending,
  vertexShader:`attribute float emberAlpha;attribute float emberSize;attribute vec3 color;varying float a;varying vec3 c;
void main(){a=emberAlpha;c=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(emberSize*3.5/max(1.,-mv.z),1.,3.5);}`,
  fragmentShader:`varying float a;varying vec3 c;void main(){vec2 q=gl_PointCoord-.5;float r=length(q);float soft=1.-smoothstep(.06,.49,r);gl_FragColor=vec4(c,a*soft);}`});
 const wispMat=new THREE.ShaderMaterial({...commonMaterial,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
  vertexShader:`attribute float emberAlpha;attribute vec3 color;varying float a;varying vec3 c;void main(){a=emberAlpha;c=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying float a;varying vec3 c;void main(){gl_FragColor=vec4(c,a);}`});
 const points=new THREE.Points(p.geom,pointsMat);points.name='Firekeeper collar light pixels';points.frustumCulled=false;
 const wisps=new THREE.Mesh(w.geom,wispMat);wisps.name='Firekeeper localized flame wisps';wisps.frustumCulled=false;
 scene.add(points,wisps);
 const emitters=Array.from({length:budget.sparks},(_,i)=>{const a=emberSeed(i).angle;return new THREE.Vector3(.134*Math.sin(a),1.517,-.073-.111*Math.cos(a)).applyMatrix4(ib);});
 const births=Array.from({length:budget.sparks},()=>({cycle:NaN,pos:new THREE.Vector3()}));
 const wispAnchors=Array.from({length:budget.wisps},(_,i)=>{const a=(i%2?1:-1)*(1.15+Math.floor(i/2)*.7);return new THREE.Vector3(.133*Math.sin(a),1.515,-.073-.108*Math.cos(a)).applyMatrix4(ib);});
 const origin=new THREE.Vector3(),worldScale=new THREE.Vector3();let disposed=false,last=-1;
 const put=(at,xyz,rgb,a)=>{w.position.set(xyz,at*3);w.color.set(rgb,at*3);w.alpha[at]=a;};
 function update(t){
  if(disposed||!Number.isFinite(t)||t<0)return;
  // Frame time is supplied by caller; if it goes backwards (seek/reset),
  // discard old births instead of replaying a historical effect.
  if(t<last)for(const b of births)b.cycle=NaN;last=t;pulse.value=emberFlicker(t);
  model.updateMatrixWorld(true);model.getWorldScale(worldScale);const scale=Math.min(2,Math.max(.1,Math.abs(worldScale.y)));
  for(let i=0;i<births.length;i++){
   const q=emberParticle(i,t),b=births[i];if(b.cycle!==q.cycle){b.cycle=q.cycle;b.pos.copy(emitters[i]);neck.localToWorld(b.pos);}
   p.position.set([b.pos.x+q.dx*scale,b.pos.y+q.dy*scale,b.pos.z+q.dz*scale],i*3);
   p.color.set([1,.33+.30*(1-q.age),.035+.07*(1-q.age)],i*3);p.alpha[i]=q.alpha;p.size[i]=q.size;
  }
  let at=0;
  for(let i=0;i<wispAnchors.length;i++){
   origin.copy(wispAnchors[i]);neck.localToWorld(origin);
   const rad=.006*scale,h=(.041+.027*(.5+.5*Math.sin(t*9+i*2)))*scale,sway=.012*scale*Math.sin(t*8+i*1.6);
   const angle=i*1.7+1.1,ux=Math.cos(angle),uz=Math.sin(angle);
   for(let j=0;j<3;j++){
    const a=j/3,b=(j+1)/3;const ra=rad*(1-a),rb=rad*(1-b);
    const center=k=>[origin.x+sway*k*k,origin.y+h*k,origin.z+.006*scale*Math.sin(i+t*6)*k];
    const vertex=(k,r,sg)=>{const c=center(k);return [c[0]+sg*r*ux,c[1],c[2]+sg*r*uz];};
    const a1=vertex(a,ra,-1),a2=vertex(a,ra,1),b1=vertex(b,rb,-1),b2=vertex(b,rb,1);
    const col=k=>[1,.25+.42*(1-k),.025];const alpha=k=>(1-k)*.33*(.75+.25*Math.sin(t*10+i*3));
    for(const [v,k] of [[a1,a],[a2,a],[b2,b],[a1,a],[b2,b],[b1,b]])put(at++,v,col(k),alpha(k));
   }
  }
  for(const a of [p.geom,w.geom])for(const key of Object.keys(a.attributes))a.attributes[key].needsUpdate=true;
 }
 function dispose(){if(disposed)return;disposed=true;scene.remove(points,wisps);mesh.material=base;material.dispose();p.geom.dispose();w.geom.dispose();pointsMat.dispose();wispMat.dispose();}
 return {budget,update,dispose,measure(){return {enabled:!disposed,draws:disposed?0:2,vertices:disposed?0:budget.vertices,triangles:disposed?0:budget.triangles,sparks:budget.sparks,wisps:budget.wisps,pulse:pulse.value,firstSpark:p.position.slice(0,3).toArray?.()||Array.from(p.position.slice(0,3)),firstWisp:Array.from(w.position.slice(0,3)),neck:neck.getWorldPosition(new THREE.Vector3()).toArray(),sourceMaterialRestored:mesh.material===base};}};
}
