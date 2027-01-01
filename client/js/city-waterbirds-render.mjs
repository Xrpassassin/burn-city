import * as THREE from '../vendor/three/build/three.module.min.js';
import {planWaterbirdFlocks,sampleWaterbird} from './city-waterbirds-plan.mjs';
// Original lightweight, feather-shaped 3D gull and mallard-like waterfowl.
// Two species = two instanced draws, even on mobile. No textures, models,
// shadows, dynamic lights or collision proxies. Per-instance wing folding and
// flapping modifies actual vertices and normals; body/heads/bills are solid.
const palette={
 gull:{body:0xe9e8df,back:0xb5b9bc,head:0xf5f1e7,eye:0x1e2326,bill:0xd8a243,feet:0xc98e51,wing:0xaeb7bd,underside:0xe4e5df,tip:0x303c45,tail:0xf1f1e9},
 duck:{body:0x928879,back:0x655f56,head:0x356940,eye:0x171c1d,bill:0xd6a43c,feet:0xc47c31,wing:0x776d5e,underside:0xc0b5a0,tip:0x3b3f44,tail:0x4d4c48,neck:0xe5ddd1,speculum:0x365c8a}
};
const color=(hex)=>new THREE.Color(hex);
const vec=(x,y,z)=>new THREE.Vector3(x,y,z);
export function makeWaterbirdGeometry(kind,low=false){
 if(!palette[kind])throw Error('unknown waterbird species');
 const P=palette[kind],pos=[],normal=[],col=[],wingSign=[];
 const add=(geometry,hex,sign=0,paint=null)=>{
  const g=geometry.index?geometry.toNonIndexed():geometry,p=g.attributes.position,n=g.attributes.normal,cc=color(hex);
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),c=paint?paint(x,y,z):cc;pos.push(x,y,z);normal.push(n.getX(i),n.getY(i),n.getZ(i));col.push(c.r,c.g,c.b);wingSign.push(sign);}
  if(g!==geometry)g.dispose();geometry.dispose();
 };
 const ell=(hex,x,y,z,a,b,c,segments=low?8:12,rows=low?5:7,paint=null)=>{const g=new THREE.SphereGeometry(1,segments,rows);g.scale(a,b,c);g.translate(x,y,z);add(g,hex,0,paint);};
 const triangle=(a,b,c,ca,cb,cc,sign=0)=>{const N=new THREE.Vector3().subVectors(vec(...b),vec(...a)).cross(new THREE.Vector3().subVectors(vec(...c),vec(...a))).normalize();
  for(const [v,hex] of [[a,ca],[b,cb],[c,cc]]){pos.push(...v);normal.push(N.x,N.y,N.z);const k=color(hex);col.push(k.r,k.g,k.b);wingSign.push(sign);}
 };
 const gull=kind==='gull',root={x:gull?.093:.098,y:.025,z:.005};
 // A shared painted body ellipsoid, instead of overlapping round toy balls:
 // darker dorsal feathers, light ventral feathers, narrow tapered rear.
 ell(P.body,0,0,-.035,gull?.105:.125,gull?.091:.111,gull?.255:.232,low?10:14,low?6:8,(x,y,z)=>{const t=THREE.MathUtils.smoothstep(y,.015,.077);return color(P.body).lerp(color(P.back),t);});
 // Distinct proportions: gull short white neck and narrow bill; mallard
 // compact rounded green neck/head with a short white feather band.
 if(gull){
  ell(P.head,0,.068,.174,.068,.076,.095);
  ell(P.head,0,.115,.213,.067,.066,.077);
 }else{
  ell(P.head,0,.067,.16,.060,.093,.073);
  ell(P.neck,0,.028,.145,.063,.025,.064,low?8:10,low?4:5);
  ell(P.head,0,.116,.216,.070,.068,.081);
 }
 // Eyes are tiny embedded opaque geometry, not billboard dots.
 for(const sign of [-1,1])ell(P.eye,sign*(gull?.055:.058),.132,.247,.012,.012,.010,6,4);
 // Solid wedge beak with tapered upper ridge and blunt duck bill.
 const z0=gull?.274:.278,z1=gull?.365:.385,wh=gull?.024:.031,h=.010;
 const B=[[-wh,.111,z0],[wh,.111,z0],[gull?.010:wh*.82,.103,z1],[-(gull?.010:wh*.82),.103,z1],[0,.135,z0],[0,.113,z1]];
 triangle(B[0],B[1],B[4],P.bill,P.bill,P.bill);triangle(B[0],B[4],B[5],P.bill,P.bill,P.bill);triangle(B[0],B[5],B[3],P.bill,P.bill,P.bill);triangle(B[1],B[2],B[5],P.bill,P.bill,P.bill);triangle(B[1],B[5],B[4],P.bill,P.bill,P.bill);triangle(B[0],B[3],B[2],P.bill,P.bill,P.bill);triangle(B[0],B[2],B[1],P.bill,P.bill,P.bill);triangle(B[2],B[3],B[5],P.bill,P.bill,P.bill);
 // Tapered tail feather fan, slightly cambered solid thickness.
 const tailZ=gull?-.397:-.329,tailW=gull?.095:.083;
 for(const sign of [-1,1]){
  const a=[sign*.030,.029,-.21],b=[sign*tailW,.016,tailZ+.025],c=[sign*.035,.012,tailZ],d=[0,.030,-.225];
  const lower=q=>[q[0],q[1]-.009,q[2]],A=lower(a),B=lower(b),C=lower(c),D=lower(d);
  triangle(a,b,c,P.tail,P.tail,P.tail);triangle(a,c,d,P.tail,P.tail,P.tail);triangle(A,C,B,P.underside,P.underside,P.underside);triangle(A,D,C,P.underside,P.underside,P.underside);
  for(const [p,q] of [[a,b],[b,c],[c,d],[d,a]]){const p0=lower(p),q0=lower(q);triangle(p,p0,q0,P.tail,P.underside,P.underside);triangle(p,q0,q,P.tail,P.underside,P.tail);}
 }
 // Feet tucked close below the body in flight, partially in water when
 // afloat. Tiny webbed solid silhouettes, no animated feet collision.
 for(const sign of [-1,1]){
  const x=sign*.038;ell(P.feet,x,-.082,-.025,.017,.040,.018,6,4);
  triangle([x-.025,-.116,.012],[x+.026,-.116,.012],[x,-.103,-.061],P.feet,P.feet,P.feet);
 }
 // Wing feather planforms: tapered leading edge, several feather tips,
 // darker primaries and off-white gull underside / blue duck speculum.
 const wing=gull?[[.093,.025,.115],[.246,.047,.151],[.425,.042,.112],[.565,.023,.044],[.660,.004,-.038],[.684,-.002,-.078],[.626,.001,-.164],[.553,.012,-.144],[.475,.018,-.176],[.391,.026,-.128],[.263,.036,-.106],[.093,.025,-.052]]:
 [[.098,.025,.102],[.221,.045,.136],[.354,.037,.081],[.462,.014,.003],[.502,.003,-.075],[.474,.003,-.119],[.408,.014,-.153],[.342,.024,-.122],[.268,.035,-.104],[.098,.025,-.058]];
 function featherHex(x,z,top){if(Math.abs(x)>(gull?.52:.42))return P.tip;if(!gull&&top&&Math.abs(x)>.25&&Math.abs(x)<.41&&z<-.015)return P.speculum;return top?P.wing:P.underside;}
 for(const sign of [-1,1]){
  const outline=(sign===1?wing:wing.slice().reverse()).map(([x,y,z])=>[sign*x,y,z]),center=[sign*(gull?.270:.225),.038,.012],under=center.map((n,i)=>i===1?n-.027:n);
  for(let k=0;k<outline.length;k++){
   const a=outline[k],b=outline[(k+1)%outline.length],A=[a[0],a[1]-.017,a[2]],B2=[b[0],b[1]-.017,b[2]];
   // The authored right-wing order yields up-facing top normals in xz.
   triangle(center,a,b,featherHex(center[0],center[2],true),featherHex(a[0],a[2],true),featherHex(b[0],b[2],true),sign);
   triangle(under,B2,A,P.underside,featherHex(B2[0],B2[2],false),featherHex(A[0],A[2],false),sign);
   triangle(a,A,B2,featherHex(a[0],a[2],true),featherHex(A[0],A[2],false),featherHex(B2[0],B2[2],false),sign);
   triangle(a,B2,b,featherHex(a[0],a[2],true),featherHex(B2[0],B2[2],false),featherHex(b[0],b[2],true),sign);
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setAttribute('bcWing',new THREE.Float32BufferAttribute(wingSign,1));g.computeBoundingBox();g.computeBoundingSphere();g.userData={kind,root,triangles:pos.length/9};return g;
}
export function makeWaterbirdMaterial(root,U){
 const m=new THREE.MeshStandardMaterial({name:'original-waterbird-feather-colors',vertexColors:true,roughness:.84,metalness:0,side:THREE.DoubleSide});
 m.customProgramCacheKey=()=> 'bc-waterbird-feather-wing-v1';
 m.onBeforeCompile=s=>{
  s.uniforms.bcBirdRoot={value:new THREE.Vector3(root.x,root.y,root.z)};s.uniforms.bcBirdDay=U?.day||{value:0};s.uniforms.bcBirdStorm=U?.storm||{value:0};
  const deform=`
  attribute float bcWing; attribute vec2 bcBirdPose; uniform vec3 bcBirdRoot;
  vec3 bcBirdRotate(vec3 p,float side){
    float sweep=side*bcBirdPose.x*1.36,flap=side*(bcBirdPose.y-.10*bcBirdPose.x);
    float c=cos(sweep),s=sin(sweep);p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
    c=cos(flap);s=sin(flap);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);
  }`;
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+deform)
    .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n if(abs(bcWing)>.5)objectNormal=bcBirdRotate(objectNormal,bcWing);')
    .replace('#include <begin_vertex>','#include <begin_vertex>\n if(abs(bcWing)>.5){vec3 pivot=vec3(bcBirdRoot.x*bcWing,bcBirdRoot.y,bcBirdRoot.z);transformed=pivot+bcBirdRotate(transformed-pivot,bcWing); }');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcBirdDay,bcBirdStorm;').replace('#include <opaque_fragment>',`
    float daylight=smoothstep(.15,.85,bcBirdDay);
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    float lambert=max(0.,dot(N,normalize(vec3(.35,.86,-.25))));
    vec3 featherDiffuse=diffuseColor.rgb*(.46+.28*lambert)*vec3(1.02,1.,.96);
    outgoingLight=mix(outgoingLight,featherDiffuse,daylight*(.72-.28*clamp(bcBirdStorm,0.,1.)));
    #include <opaque_fragment>`);
 };return m;
}
export function installCityWaterbirds({scene,frame,tier='medium',anim,isWater,isBlocked,ready=()=>true,U}){
 // Existing city props are async. Spawn only after actual shore services
 // have loaded so we never certify against a missing obstacle registry.
 const group=new THREE.Group();group.name='estates-waterfront-waterbirds';scene.add(group);
 let active=true,initialized=false,birds=[],batches=[],frames=0,origin=null,latestT=0;const q=new THREE.Quaternion(),euler=new THREE.Euler(0,0,0,'YXZ'),pos=new THREE.Vector3(),scale=new THREE.Vector3(),matrix=new THREE.Matrix4();
 function init(){
  if(initialized)return;initialized=true;birds=planWaterbirdFlocks({frame,tier,isWater,isBlocked});
  for(const kind of ['gull','duck']){
   const tracks=birds.filter(b=>b.kind===kind);if(!tracks.length)continue;
   const geometry=makeWaterbirdGeometry(kind,tier==='low'),pose=new THREE.InstancedBufferAttribute(new Float32Array(tracks.length*2),2);pose.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('bcBirdPose',pose);
   const material=makeWaterbirdMaterial(geometry.userData.root,U),mesh=new THREE.InstancedMesh(geometry,material,tracks.length);mesh.name='estates-waterbird-'+kind;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   // Conservative full-cycle swept bounds, computed once. Ordinary city
   // views away from the waterfront do not pay either instanced draw.
   const bounds=new THREE.Box3();for(const track of tracks){const r=.9*track.scale;for(const u of [track.u-track.ru,track.u+track.ru])for(const v of [track.v-track.rv,track.v+track.rv]){
    const x=frame.base.x+frame.side.x*u+frame.dir.x*v,z=frame.base.z+frame.side.z*u+frame.dir.z*v;
    bounds.expandByPoint(new THREE.Vector3(x-r,frame.waterY-r,z-r));bounds.expandByPoint(new THREE.Vector3(x+r,frame.waterY+track.draft*track.scale+track.height+.28+r,z+r));
   }}mesh.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());mesh.frustumCulled=true;mesh.castShadow=false;mesh.receiveShadow=false;group.add(mesh);batches.push({kind,tracks,mesh,pose,triangles:geometry.userData.triangles});
  }
 }
 function update(time){
  if(!active||!Number.isFinite(time))return;if(!initialized){if(!ready())return;init();origin=time;}if(origin==null)origin=time;
  // The shared world tick is seconds. Preserve phase across skipped frames,
  // update mobile on alternate frames, and never accumulate catch-up work.
  if(tier==='low'&&frames++%2)return;latestT=Math.max(0,time-origin);
  for(const b of batches){for(let i=0;i<b.tracks.length;i++){const f=sampleWaterbird(b.tracks[i],frame,latestT);if(!f)continue;pos.set(f.x,f.y,f.z);euler.set(f.pitch,f.yaw,f.roll,'YXZ');q.setFromEuler(euler);scale.setScalar(f.scale);matrix.compose(pos,q,scale);b.mesh.setMatrixAt(i,matrix);b.pose.setXY(i,f.fold,f.flap);}b.mesh.instanceMatrix.needsUpdate=true;b.pose.needsUpdate=true;}
 }
 // Populate all active instances before render, including initially low tier.
 update(0);if(Array.isArray(anim))anim.push(update);
 return {get count(){return birds.length;},get ready(){return initialized;},get triangles(){return batches.reduce((n,b)=>n+b.triangles*b.tracks.length,0);},get draws(){return batches.length;},get time(){return latestT;},get tracks(){return birds;},states:()=>birds.map(b=>({id:b.id,kind:b.kind,...sampleWaterbird(b,frame,latestT)})),dispose(){active=false;scene.remove(group);for(const b of batches){b.mesh.geometry.dispose();b.mesh.material.dispose();}if(Array.isArray(anim)){const i=anim.indexOf(update);if(i>=0)anim.splice(i,1);}}};
}
