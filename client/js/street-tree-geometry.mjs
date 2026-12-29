// Original procedural street trees, no model downloads, no transparent leaf overdraw.
// Lean port of the PR #767 shade-tree design: branching trunk and limbs, layered irregular
// canopy lobes in muted greens, and small opaque leaf sprays that break up the silhouette.
// Budgets: desktop well under 750 triangles, mobile well under 350 (see street-tree-geometry.test.mjs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Y=new THREE.Vector3(0,1,0);
function generator(seed) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
const hash=(x,y,z)=>{
  const h=Math.sin(x*13.51+y*57.87+z*93.19)*43758.5453;
  return h-Math.floor(h);
};
function paint(g, palette, weight) {
  const flat=g.index?g.toNonIndexed():g; if(flat!==g)g.dispose(); g=flat;
  const p=g.attributes.position, c=new Float32Array(p.count*3), base=new THREE.Color(palette);
  for(let i=0;i<p.count;i++){
    const v=weight(p.getX(i),p.getY(i),p.getZ(i));
    c[i*3]=base.r*v;c[i*3+1]=base.g*v;c[i*3+2]=base.b*v;
  }
  g.setAttribute('color',new THREE.BufferAttribute(c,3));g.deleteAttribute('uv');
  return g;
}
export function buildCityTreeGeometry({kind='oak',low=false,site=false}={}) {
  const willow=kind==='willow', rand=generator(willow?1294:4991), bits=[];
  const bark=willow?0x82715b:0x705840, sides=low?4:5;
  const leafRand=generator(willow?5131:3311);
  const branch=(from,to,r0,r1,trunk=false)=>{
    const a=new THREE.Vector3(...from),b=new THREE.Vector3(...to),d=b.clone().sub(a);
    // Open-ended tapered limbs: no hidden caps, so each limb is only sides*2 triangles.
    let g=new THREE.CylinderGeometry(r1,r0,d.length(),site&&trunk?(low?6:7):sides,1,true);
    g=paint(g,bark,(x,y,z)=>.77+.21*hash(Math.round(x*100),Math.round(z*100),0)+.16*(y>0));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y,d.normalize()));
    g.translate(...a.add(b).multiplyScalar(.5).toArray());bits.push(g);
  };
  // Slightly leaning, tapering trunk that forks into the crown.
  branch([0,-.07,0],[.08,1.22,-.035],site?.17:.155,.12,true);
  branch([.08,1.18,-.035],[-.055,2.36,.05],.123,.07,true);
  branch([-.055,2.31,.05],[.02,3.9,.03],.077,.026,true);
  let crownIndex=0;
  const crown=(position,radii,color)=>{
    const index=crownIndex++;
    // detail 0 icosahedron (20 faces) pushed into an irregular lobe.
    const detail=site&&(low?[0,4].includes(index):[0,2,4,5].includes(index))?1:0;
    const g=new THREE.IcosahedronGeometry(1,detail),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const wobble=site?.85+.24*hash(Math.round(x*1e5),Math.round(y*1e5),Math.round(z*1e5)):.80+.30*hash(Math.round(x*1e5),Math.round(y*1e5),Math.round(z*1e5));
      p.setXYZ(i,x*wobble,y*wobble,z*wobble);
    }
    // Round lit surfaces on an irregular silhouette; backlit leaves aren't neon.
    const lobe=paint(g,color,(x,y,z)=>site?.70+.38*(y*.5+.5)+.22*hash(x,y,z):.73+.35*(y*.5+.5)+.26*hash(x,y,z));
    if(site){const positions=lobe.attributes.position,normals=lobe.attributes.normal,n=new THREE.Vector3();for(let v=0;v<positions.count;v++){n.fromBufferAttribute(positions,v).normalize();normals.setXYZ(v,n.x,n.y,n.z);}}
    lobe.scale(...radii);lobe.translate(...position);bits.push(lobe);
    // Small opaque leaf sprays outside the crown break up the edge from walking height.
    const leaves=[],sprays=site?(low?1:4):(low?3:6),anchor=new THREE.Vector3(),leaf=new THREE.Vector3();
    const axis=new THREE.Vector3(),wing=new THREE.Vector3(),n=new THREE.Vector3();
    const scatter=leafRand()*Math.PI*2;
    for(let i=0;i<sprays;i++){
      const v=1-2*(i+.4)/sprays,a=i*2.399963+scatter,r=Math.sqrt(1-v*v);
      n.set(Math.cos(a)*r,v,Math.sin(a)*r);
      anchor.set(position[0]+n.x*radii[0],position[1]+n.y*radii[1],position[2]+n.z*radii[2]);
      for(let j=0;j<(site?(low?1:2):(low?2:3));j++){
        const a2=a+j*2.1+(leafRand()-.5)*1.1;
        axis.set(Math.cos(a2),-.3+leafRand()*.95,Math.sin(a2)).addScaledVector(n,.9).normalize();
        wing.crossVectors(axis,Y).normalize();
        const size=site?.11+leafRand()*.10:.16+leafRand()*.16,width=size*(willow?.28:.42);
        leaf.copy(anchor).addScaledVector(n,.08*j).addScaledVector(axis,(j-1)*.13);
        const root=leaf.clone().addScaledVector(axis,-size*.5),tip=leaf.clone().addScaledVector(axis,size*.62);
        const left=leaf.clone().addScaledVector(wing,-width),right=leaf.clone().addScaledVector(wing,width),ridge=leaf.clone().addScaledVector(n,.04);
        for(const vtx of [root,left,ridge,left,tip,ridge,tip,right,ridge,right,root,ridge])leaves.push(vtx.x,vtx.y,vtx.z);
      }
    }
    const spray=new THREE.BufferGeometry();
    spray.setAttribute('position',new THREE.Float32BufferAttribute(leaves,3));spray.computeVertexNormals();
    bits.push(paint(spray,color,(x,y,z)=>1.1+.33*hash(x,y,z)));
  };
  const greens=willow?[0x768749,0x839352,0x647b41,0x8e9a57]:[0x546d40,0x607846,0x4b6538,0x75854a];
  const lobes=low?4:5;
  for(let i=0;i<lobes;i++){
    const a=i*2.3999632297+rand()*.35,r=(.78+rand()*.66)*(willow?.95:1.14);
    const x=Math.cos(a)*r,z=Math.sin(a)*r,y=2.95+rand()*1.25+(willow?.25:0);
    const anchor=[x*.48,y-.69,z*.43],end=[x*.95,y-.16,z*.96];
    branch([-.015,1.75+rand()*.75,.02],anchor,.055+rand()*.034,.04);
    branch(anchor,end,.041,.013);
    crown([x,y,z],[.95+rand()*.27,willow?1.12:.9,.86+rand()*.3],greens[i%greens.length]);
  }
  // Top crown layer closes the canopy above the limbs.
  crown([-.22,willow?4.38:4.08,.09],willow?[.9,1.2,.92]:[1.42,.98,1.2],greens[1]);
  const merged=mergeGeometries(bits);
  bits.forEach(g=>g.dispose());
  if(site){
    const original=buildCityTreeGeometry({kind,low,site:false});original.computeBoundingBox();
    const bounds=original.boundingBox,p=merged.attributes.position;
    for(let i=0;i<p.count;i++)p.setXYZ(i,THREE.MathUtils.clamp(p.getX(i),bounds.min.x,bounds.max.x),THREE.MathUtils.clamp(p.getY(i),bounds.min.y,bounds.max.y),THREE.MathUtils.clamp(p.getZ(i),bounds.min.z,bounds.max.z));
    original.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}

export function makeCityTreeMaterial(){
  const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  // Keep a little leaf scatter in shadow without adding any real light sources.
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance += vColor.rgb * .19;\n#endif');
  };
  return m;
}
