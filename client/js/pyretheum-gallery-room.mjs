// Local accents and one compact title atlas. The active wing owns and releases all its GPU resources.
import * as THREE from 'three';
const THEME = {
 protocol: { tint:0xe1bb7a, dark:0x372b1e, title:'THE VAULT', subtitle:'589 PROTOCOL · ARCHIVE' },
 firekeepers:{ tint:0xff7337, dark:0x4d2013, title:'THE FURNACE', subtitle:'FIREKEEPERS · ORIGINAL FLAMES' },
 racc:{ tint:0x47e2db, dark:0x371449, title:'AFTER HOURS', subtitle:'RACC · NEON ALLEY' },
};
export function createGalleryAtmosphere(scene, galleries, exhibits) {
 let current=null, group=null, disposables=[], sparks=null, seed=null;
 const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
 function select(key) {
  if(key===current)return;
  if(group)scene.remove(group);
  for(const r of disposables)r.dispose();
  disposables=[]; sparks=null; seed=null; group=null; current=key;
  const g=galleries[key], t=THEME[key]; if(!g||!t)return;
  group=new THREE.Group();group.name='gallery-atmosphere-'+key;scene.add(group);
  const keep=r=>(disposables.push(r),r), y=g.level, side=g.side, rows=exhibits[key];
  const cube=keep(new THREE.BoxGeometry(1,1,1));
  const material=keep(new THREE.MeshBasicMaterial({color:t.tint,toneMapped:false}));
  const caseMat=keep(new THREE.MeshBasicMaterial({color:t.dark}));
  const trim=[], backing=[];
  for(let i=0;i<rows.length;i++){
   const x=side*(19.5+(i%4)*2.2), a=i<4, z=a?.19:7.81;
   const height=1.85*Math.min(1,rows[i].height/rows[i].width), width=1.85*Math.min(1,rows[i].width/rows[i].height);
   trim.push([x,y+2.09+height/2,z,width+.25,.025,.035]);
   backing.push([x,y+.71,z,1.83,.33,.045]);
  }
  for(const z of [3.09,4.95])trim.push([side*22.96,y+.025,z,9.6,.018,.022]);
  if(key==='protocol')for(const z of [1.4,6.6])for(let i=0;i<4;i++)backing.push([side*27.73,y+.38+i*.48,z,.1,.29,2.25]);
  if(key==='firekeepers')for(const z of [1.05,6.95])for(let i=0;i<5;i++)trim.push([side*27.66,y+.4+i*.4,z,.12,.08,1.53]);
  if(key==='racc')for(const z of [.75,7.25])for(let i=0;i<4;i++)trim.push([side*(19.5+i*2.2),y+3.87,z,1.78,.029,.05]);
  const addInstances=(items,mat)=>{
   const mesh=keep(new THREE.InstancedMesh(cube,mat,items.length)), o=new THREE.Object3D();
   items.forEach(([x,h,z,w,v,d],i)=>{o.position.set(x,h,z);o.scale.set(w,v,d);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);});
   group.add(mesh);
  };
  addInstances(trim,material);addInstances(backing,caseMat);
  const c=document.createElement('canvas'); c.width=512;c.height=512;
  const cx=c.getContext('2d'), band=512/(rows.length+1);
  cx.fillStyle='#120e15';cx.fillRect(0,0,512,512);
  cx.textAlign='center';cx.textBaseline='middle';
  cx.fillStyle=g.accent;cx.font='bold 25px Georgia';cx.fillText(t.title,256,15,488);
  cx.fillStyle='#eee4d9';cx.font='15px system-ui';cx.fillText(t.subtitle,256,38,488);
  rows.forEach((row,i)=>{
   const top=(i+1)*band;cx.fillStyle='#eadfd1';cx.font='bold 22px system-ui';
   cx.fillText(row.name,256,top+band*.45,488);
   cx.font='12px system-ui';cx.fillStyle=g.accent;cx.fillText('XRP.CAFE  ·  EDITION '+String(i+1).padStart(2,'0'),256,top+band*.79,488);
  });
  const tex=keep(new THREE.CanvasTexture(c));tex.colorSpace=THREE.SRGBColorSpace;tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;
  const labels=keep(new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
  function plaque(index,x,h,z,w,height,angle) {
   const geo=keep(new THREE.PlaneGeometry(w,height)), uv=geo.attributes.uv;
   for(let j=0;j<uv.count;j++)uv.setY(j,1-(index+1-uv.getY(j))/(rows.length+1));
   const m=new THREE.Mesh(geo,labels);m.position.set(x,h,z);m.rotation.y=angle;group.add(m);
  }
  plaque(0,side*27.76,y+2.55,4,4,.43,-side*Math.PI/2);
  rows.forEach((_,i)=>plaque(i+1,side*(19.5+i%4*2.2),y+.71,i<4?.222:7.778,1.78,.27,i<4?0:Math.PI));
  if(key==='firekeepers'){
   seed=Array.from({length:32},(_,i)=>[side*(19.3+(i*7.139)%7.7),y+.4+(i*.71)%2.8,i%2?.55:7.45,i*.37]);
   const geo=keep(new THREE.BufferGeometry());geo.setAttribute('position',new THREE.Float32BufferAttribute(seed.flatMap(a=>a.slice(0,3)),3));geo.computeBoundingSphere();
   const mat=keep(new THREE.PointsMaterial({color:0xff8d38,size:.042,opacity:.72,transparent:true,depthWrite:false}));
   sparks=new THREE.Points(geo,mat);group.add(sparks);
  }
 }
 function update(key,t) {
  select(key);
  if(!motion||!sparks)return;
  const pos=sparks.geometry.attributes.position;
  seed.forEach(([x,y,z,p],i)=>pos.setXYZ(i,x+.06*Math.sin(p+t),y+.27*Math.sin(p+.8*t),z+.064*Math.cos(p+t)));
  pos.needsUpdate=true;
 }
 return {select,update,stats:()=>({room:current,resources:disposables.length})};
}
