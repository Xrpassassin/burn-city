// A lightweight authored golf landscape. Shared metre-based elevation and lies from course.mjs.
import * as THREE from 'three';
import {createFlightTrace} from './flight-trace.mjs';
import {COURSE,CYPRESS_HOLLOW,modelFor,BALL_RADIUS} from './course.mjs';
import {courseGroundArt,artTreeProfile,crownRadius,cypressTreeProfile,cypressCrownVertex,valleyTerrainAxes,duneTussocks,alderTerrainAxes} from './course-art.mjs';
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const mat=(color,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness});
const colors={tee:0x739452,fairway:0x528c47,green:0x77a95d,rough:0x536747,sand:0xc8b38a,water:0x356f81};
function seeded(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}}
function terrain(art,model,rand){
  const {course,heightAt,surfaceAt}=model;
  const {minX,maxX,minZ,maxZ}=course.bounds;
  const pts=[],cols=[],uvs=[];
  const tri=(a,b,c)=>{
    const x=(a[0]+b[0]+c[0])/3,z=(a[1]+b[1]+c[1])/3,lie=surfaceAt(x,z);
    const light=1+(Math.sin(z*.46)*.024+Math.cos(x*.29+z*.14)*.018)+(rand()-.5)*.045;
    const color=new THREE.Color(colors[lie]).multiplyScalar(light);
    for(const p of [a,b,c]){pts.push(p[0],heightAt(...p),p[1]);color.toArray(cols,cols.length);if(art)uvs.push((p[0]-minX)/(maxX-minX),(p[1]-minZ)/(maxZ-minZ))}
  };
  if(course.valley||course.alder){
    const {x:xs,z:zs}=course.alder?alderTerrainAxes(course):valleyTerrainAxes(course);
    for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
      const x=xs[i],X=xs[i+1],z=zs[j],Z=zs[j+1];
      tri([x,z],[x,Z],[X,z]);tri([X,z],[x,Z],[X,Z]);
    }
  }else for(let x=minX;x<maxX;x+=.8)for(let z=minZ;z<maxZ;z+=.8){
    const X=Math.min(x+.8,maxX),Z=Math.min(z+.8,maxZ);
    tri([x,z],[x,Z],[X,z]);tri([X,z],[x,Z],[X,Z]);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));geo.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95});
  if(art){
    // Same 3D terrain positions/normals and single draw. One mipmapped original
    // 512 KiB surface texture replaces centroid-classified flat triangles.
    const {pixels,width,height}=courseGroundArt(course),map=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
    map.colorSpace=THREE.SRGBColorSpace;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));material.map=map;material.vertexColors=false;
  }
  const mesh=new THREE.Mesh(geo,material);mesh.name='golf-terrain';return mesh;
}
function crownGeometry(detail,art,secondary=false,cypress=false){
  const geo=new THREE.IcosahedronGeometry(1,detail);
  if(cypress){
    const p=geo.attributes.position,n=geo.attributes.normal,colors=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const v=cypressCrownVertex(p.getX(i),p.getY(i),p.getZ(i),secondary);
      p.setXYZ(i,...v.position);n.setXYZ(i,...v.normal);colors.fill(v.shade,i*3,i*3+3);
    }
    p.needsUpdate=true;n.needsUpdate=true;geo.setAttribute('color',new THREE.BufferAttribute(colors,3));geo.computeBoundingSphere();
  }else if(art){
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=crownRadius(x,y,z,secondary);p.setXYZ(i,x*r,y*r,z*r);}
    p.needsUpdate=true;geo.computeBoundingSphere();
  }
  return geo;
}
function trees(scene,art,model,rand,cypress=false){
  const {course,heightAt,surfaceAt}=model;
  const trunks=[],canopies=[];
  const bounds=course.bounds,legacy=course===COURSE;
  for(let i=0;i<(course.dunes?22:course.valley?106:course.alder?92:84);i++){let sign=i%2===0?1:-1,x=sign*(27+rand()*15),z=-7+rand()*160,h=3.3+rand()*5;
    if(!legacy){x=sign>0?bounds.maxX-3-(x-27):bounds.minX+3-(x+27);z=bounds.minZ+5+(z+7)/160*(bounds.maxZ-bounds.minZ-10);}
    if(i>72){x=-34+rand()*68;z=151+rand()*5;if(!legacy){x=(bounds.minX+bounds.maxX)/2+x/68*(bounds.maxX-bounds.minX-10);z=bounds.maxZ-7+z-151;}}
    if(course.valley&&i>=84){
      // Low shelterbelts in outer rough, away from the two playable routes.
      x=i%2?bounds.maxX-11-rand()*5:bounds.minX+10+rand()*6;
      z=175+(i-84)*6.8;
    }
    if(course.drop&&i>=64&&i<73){x=(i%2===0?-1:1)*(28+rand()*5);z=113+(i-64)*4.2;}
    if(course.alder&&i===0){x=course.guide.x;z=course.guide.z;h=9.5;}
    if(surfaceAt(x,z)!=='rough')continue;
    if(course.alder&&![-2.4,0,2.4].every(dx=>[-2.4,0,2.4].every(dz=>surfaceAt(x+dx,z+dz)==='rough')))continue;
    if(course.dunes)h=1.5+rand()*2.7;
    const y=heightAt(x,z),s=.85+rand()*.6;
    trunks.push({x,y:y+h*.35,z,s,h});
    canopies.push({x,y:y+h*.74,z,h,s,color:new THREE.Color().setHSL(.22+rand()*.065,.30+rand()*.17,.23+rand()*.10)});
  }
  const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.25,1,7),mat(0x5a4931),trunks.length);
  const leafMaterial=mat(0xffffff),upperMaterial=mat(art?0xb7c3a8:0x839374);
  if(cypress){leafMaterial.vertexColors=true;upperMaterial.vertexColors=true;}
  const leaf=new THREE.InstancedMesh(crownGeometry(2,art,false,cypress),leafMaterial,canopies.length);
  const leaf2=new THREE.InstancedMesh(crownGeometry(1,art,true,cypress),upperMaterial,canopies.length);
  const d=new THREE.Object3D();
  trunk.name='golf-trunks';leaf.name='golf-foliage';leaf2.name='golf-foliage-upper';
  trunks.forEach((p,i)=>{d.position.set(p.x,p.y,p.z);d.scale.set(p.s,p.h*.7,p.s);d.rotation.set(0,0,0);d.updateMatrix();trunk.setMatrixAt(i,d.matrix)});
  canopies.forEach((p,i)=>{
    const yaw=rand()*6.28; // preserve the original seeded sequence and hills.
    const a=art?(cypress?cypressTreeProfile(i):artTreeProfile(i)):null;if(!cypress&&course.drop&&a&&i>=54){a.width*=.73;a.depth*=.73;a.height*=1.25;}if(course.dunes&&a){a.width*=1.4;a.depth*=1.25;a.height*=.55;a.lean=.19;a.secondScale*=.8;a.crownOffset=.67;a.hue=.19;a.lightness=.26;}
    const color=art?new THREE.Color().setHSL(a.hue,a.saturation,a.lightness):p.color;
    d.position.set(p.x,art?p.y+p.h*(a.crownOffset-.74):p.y,p.z);
    d.scale.set(p.h*(a?.width??.32),p.h*(a?.height??.43),p.h*(a?.depth??.28));d.rotation.set(0,yaw,a?.lean??.1);d.updateMatrix();leaf.setMatrixAt(i,d.matrix);leaf.setColorAt(i,color);
    if(art){d.position.x+=p.h*a.secondX*Math.cos(yaw);d.position.z+=p.h*a.secondX*Math.sin(yaw);d.position.y+=p.h*a.secondY;d.scale.multiplyScalar(a.secondScale);d.rotation.y+=.83}
    else {d.position.x+=p.h*.11;d.position.y+=p.h*.23;d.scale.multiplyScalar(.56);}
    d.updateMatrix();leaf2.setMatrixAt(i,d.matrix);leaf2.setColorAt(i,color);
  });
  for(const m of [trunk,leaf,leaf2]){m.instanceMatrix.needsUpdate=true;scene.add(m)}
  return {trunk,leaf,leaf2};
}
// One small instanced, original dune-grass mesh. Tapered curved blades
// overlap at ground level and lean consistently downwind.
function duneGrass(scene,course){
 const sites=duneTussocks(course),pts=[],colors=[],tone=new THREE.Color();
 for(let i=0;i<9;i++){
  const a=i*2.399,dx=Math.cos(a)*.13,dz=Math.sin(a)*.13,w=.023+(i%3)*.007,h=.29+(i%4)*.082;
  const root=[dx,0,dz],mid=[dx*1.4+.12,h*.57,dz*1.4],tip=[dx*1.9+.26,h,dz*1.8+.015];
  const side=[Math.sin(a)*w,0,Math.cos(a)*w],v=(c,t)=>[c[0]+side[0]*t,c[1],c[2]+side[2]*t];
  for(const [p,k] of [[v(root,-1),0],[v(root,1),0],[v(mid,.65),1],[v(root,-1),0],[v(mid,.65),1],[v(mid,-.65),1],[v(mid,-.65),1],[v(mid,.65),1],[tip,2]]){
   pts.push(...p);tone.setHex([0x696839,0x98884b,0xc4b678][k]);tone.toArray(colors,colors.length);
  }
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
 const grass=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}),sites.length),d=new THREE.Object3D();
 sites.forEach((p,i)=>{d.position.set(p.x,p.y-.03,p.z);d.rotation.y=p.yaw;d.scale.setScalar(p.scale);d.updateMatrix();grass.setMatrixAt(i,d.matrix)});
 grass.name='golf-dune-marram';grass.instanceMatrix.needsUpdate=true;scene.add(grass);
}
function addMesh(scene,g,m,p){const o=new THREE.Mesh(g,m);o.position.set(...p);scene.add(o);return o}
export function makeScene({art=false,course=COURSE,cypressGrove=true}={}){
  const model=modelFor(course),{heightAt}=model,rand=seeded(course.seed??8301);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0xabc5cc);scene.fog=new THREE.Fog(0xabc5cc,120,410);
  scene.add(new THREE.HemisphereLight(0xe4f0ff,0xa99c7d,2.35));const sun=new THREE.DirectionalLight(0xffe1b6,2.4);sun.position.set(-40,55,-26);scene.add(sun);
  const base=new THREE.Mesh(new THREE.PlaneGeometry(640,650),mat(course.dunes?0x8b8054:0x516b4b));base.rotation.x=-Math.PI/2;base.position.set(0,course.baseY??-.9,course===COURSE?70:(course.bounds.minZ+course.bounds.maxZ)/2);scene.add(base);
  const ground=terrain(art,model,rand);scene.add(ground);const foliage=trees(scene,art,model,rand,art&&(course.alder||course===CYPRESS_HOLLOW&&cypressGrove));
  if(course.dunes){
    duneGrass(scene,course);
    // Links-course aiming stake on the rough saddle, not a second flag/cup.
    // The contrasting stripe is visible from the tee even when the actual
    // low cup is hidden behind the ridge. All fairways remain untouched.
    const g=course.guide,gy=heightAt(g.x,g.z),stake=new THREE.InstancedMesh(new THREE.CylinderGeometry(.095,.11,.27,7),mat(0xffffff),6),o=new THREE.Object3D();
    for(let i=0;i<6;i++){o.position.set(g.x,gy+.135+i*.27,g.z);o.updateMatrix();stake.setMatrixAt(i,o.matrix);stake.setColorAt(i,new THREE.Color(i%2?0x25251e:0xf5e5b0));}
    stake.name='golf-dune-aiming-stake';stake.instanceMatrix.needsUpdate=true;scene.add(stake);
  }
  const hills=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),mat(course.dunes?0x998d72:course.valley?0x697f86:course.alder?0x546e66:0x687c77),17),d=new THREE.Object3D();
  for(let i=0;i<17;i++){const angle=(i/17)*Math.PI*2;d.position.set(Math.cos(angle)*190,-12,(course===COURSE?70:(course.bounds.minZ+course.bounds.maxZ)/2)+Math.sin(angle)*(course.valley?310:190));d.scale.set(42+rand()*42,23+rand()*27,38+rand()*22);d.rotation.y=rand()*Math.PI;d.updateMatrix();hills.setMatrixAt(i,d.matrix)}scene.add(hills);
  const pin=course.pin,py=heightAt(pin.x,pin.z);
  const cup=addMesh(scene,new THREE.CircleGeometry(.105,32),new THREE.MeshBasicMaterial({color:0x131c18}),[pin.x,py+.013,pin.z]);cup.rotation.x=-Math.PI/2;
  const pole=addMesh(scene,new THREE.CylinderGeometry(.018,.018,2.1,8),mat(0xedebda),[pin.x,py+1.05,pin.z]);
  const flagShape=new THREE.Shape();flagShape.moveTo(0,0);flagShape.lineTo(.58,.14);flagShape.lineTo(0,.38);flagShape.closePath();
  addMesh(scene,new THREE.ShapeGeometry(flagShape),new THREE.MeshStandardMaterial({color:0xf4bd67,side:THREE.DoubleSide}),[pin.x,py+1.73,pin.z]);
  const markers=new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.18,.22,10),mat(0xede6cf),2);
  [-2.5,2.5].forEach((offset,i)=>{
    const a=course===COURSE?0:Math.atan2(pin.x-course.tee.x,pin.z-course.tee.z);
    const x=course.tee.x+offset*Math.cos(a)-.8*Math.sin(a),z=course.tee.z-offset*Math.sin(a)-.8*Math.cos(a);
    d.position.set(x,heightAt(x,z)+.11,z);d.scale.set(1,1,1);d.rotation.set(0,0,0);d.updateMatrix();markers.setMatrixAt(i,d.matrix);
  });scene.add(markers);
  const ball=addMesh(scene,new THREE.SphereGeometry(.047,16,12),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.45}),[course.tee.x,heightAt(course.tee.x,course.tee.z)+BALL_RADIUS,course.tee.z]); // slightly enlarged visual for small screens; collision radius real
  const shadow=addMesh(scene,new THREE.CircleGeometry(.14,16),new THREE.MeshBasicMaterial({color:0x233821,transparent:true,opacity:.36,depthWrite:false}),[0,.015,0]);shadow.rotation.x=-Math.PI/2;
  const aimGeo=new THREE.BufferGeometry();aimGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(2*3),3));
  const aim=new THREE.Line(aimGeo,new THREE.LineDashedMaterial({color:0xffedb4,dashSize:.7,gapSize:.5,transparent:true,opacity:.85}));scene.add(aim);
  const reticle=addMesh(scene,new THREE.RingGeometry(.23,.26,24),new THREE.MeshBasicMaterial({color:0xeacb8e,transparent:true,opacity:.85,side:THREE.DoubleSide}),[0,.02,0]);reticle.rotation.x=-Math.PI/2;
  const flightTrace=createFlightTrace();scene.add(flightTrace.mesh);
  function updateBall(b,ready,angle){
    ball.position.set(b.x,b.y+.015,b.z);shadow.position.set(b.x,heightAt(b.x,b.z)+.018,b.z);
    shadow.material.opacity=.36/(1+Math.max(0,b.y-heightAt(b.x,b.z))*.45);reticle.visible=ready;aim.visible=ready;
    if(ready){const a=angle*Math.PI/180,x=b.x+Math.sin(a)*8,z=b.z+Math.cos(a)*8;reticle.position.set(x,heightAt(x,z)+.035,z);
      aimGeo.attributes.position.setXYZ(0,b.x,b.y+.025,b.z);aimGeo.attributes.position.setXYZ(1,x,heightAt(x,z)+.04,z);aimGeo.attributes.position.needsUpdate=true;aim.computeLineDistances();aimGeo.computeBoundingSphere();}
  }
  // Read-only actual renderer signature for debug-only native comparisons.
  function artSignature(){
    const digest=a=>{const bits=new Uint32Array(a.buffer,a.byteOffset,a.byteLength/4);let h=2166136261;for(const b of bits)h=Math.imul(h^b,16777619);return h>>>0};
    const geometry=ground.geometry.attributes.position.array;
    return {enabled:art,courseId:course.id,terrain:digest(geometry),terrainVertices:geometry.length/3,trunks:digest(foliage.trunk.instanceMatrix.array),
      foliageCounts:[foliage.leaf.count,foliage.leaf2.count],foliageShape:digest(foliage.leaf.geometry.attributes.position.array),
      textureBytes:ground.material.map?.image?.data?.byteLength??0};
  }
  // A round retains the live golfer/club separately and detaches them before
  // disposing this previous hole. Only the authored environment is destroyed.
  function dispose(){
    const geometries=new Set(),materials=new Set(),textures=new Set();
    scene.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.geometry)geometries.add(o.geometry);
      for(const m of (Array.isArray(o.material)?o.material:[o.material])){
        if(!m)continue;materials.add(m);if(m.map)textures.add(m.map);
      }
    });
    for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
    scene.clear();
  }
  return {scene,ball,updateBall,flightTrace,artSignature,dispose};
}
