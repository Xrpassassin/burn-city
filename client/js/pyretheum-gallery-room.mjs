// Local accents and one compact title atlas. The active wing owns and releases all its GPU resources.
import * as THREE from 'three';
import {galleryFrame,galleryOwnerLine} from './pyretheum-gallery.mjs';
const THEME = {
 protocol: { tint:0xe1bb7a, dark:0x372b1e, title:'THE VAULT', subtitle:'589 PROTOCOL · ARCHIVE' },
 firekeepers:{ tint:0xff7337, dark:0x4d2013, title:'THE FURNACE', subtitle:'FIREKEEPERS · ORIGINAL FLAMES' },
 racc:{ tint:0x47e2db, dark:0x371449, title:'AFTER HOURS', subtitle:'RACC · NEON ALLEY' },
};
export function createGalleryAtmosphere(scene, galleries, exhibits, server, frameMaterial) {
 let current=null, group=null, disposables=[], sparks=null, seed=null, owners=null, generation=0, feature=null, featuredIndex=-1;
 const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
 function select(key) {
  if(key===current)return;
  const token=++generation; owners=null;
  if(group)scene.remove(group);
  for(const r of disposables)r.dispose();
  disposables=[]; sparks=null; seed=null; group=null; feature=null; featuredIndex=-1; current=key;
  const g=galleries[key], t=THEME[key]; if(!g||!t)return;
  group=new THREE.Group();group.name='gallery-atmosphere-'+key;scene.add(group);
  const keep=r=>(disposables.push(r),r), y=g.level, side=g.side, rows=exhibits[key];
  const cube=keep(new THREE.BoxGeometry(1,1,1));
  const material=keep(new THREE.MeshBasicMaterial({color:t.tint,toneMapped:false}));
  const caseMat=keep(new THREE.MeshBasicMaterial({color:t.dark}));
  const trim=[], backing=[];
  for(let i=0;i<rows.length;i++){
   const {x,north:a,span}=galleryFrame(side,i), z=a?.19:7.81;
   const height=span*Math.min(1,rows[i].height/rows[i].width), width=span*Math.min(1,rows[i].width/rows[i].height);
   trim.push([x,y+2.09+height/2,z,width+.25,.025,.035]);
   backing.push([x,y+1.10,z,span+.06,.32,.045]);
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
  const c=document.createElement('canvas'); c.width=512;c.height=1024;
  const cx=c.getContext('2d'), band=c.height/(rows.length+2);
  cx.fillStyle='#120e15';cx.fillRect(0,0,c.width,c.height);
  cx.textAlign='center';cx.textBaseline='middle';
  cx.fillStyle=g.accent;cx.font='bold 25px Georgia';cx.fillText(t.title,256,15,488);
  cx.fillStyle='#eee4d9';cx.font='15px system-ui';cx.fillText(t.subtitle,256,38,488);
  // Painted chrome: warm dark edges, a thin reflection, and an engraved face.
  function gold(top) {
   const bronze=cx.createLinearGradient(0,top,0,top+band);
   for(const [stop,color] of [[0,'#654017'],[.08,'#ebc975'],[.18,'#ffedac'],[.32,'#dfb965'],[.46,'#ffdc80'],[.49,'#a97b32'],[.58,'#c69a49'],[.76,'#e8c875'],[.93,'#b28338'],[1,'#633c1b']])bronze.addColorStop(stop,color);
   cx.fillStyle=bronze;cx.fillRect(0,top,512,band);
   const sheen=cx.createLinearGradient(0,top,512,top+band);
   for(const [stop,color] of [[0,'#47200788'],[.24,'#ffffff00'],[.46,'#fff4c935'],[.62,'#f9d08200'],[1,'#552c1288']])sheen.addColorStop(stop,color);
   cx.fillStyle=sheen;cx.fillRect(0,top,512,band);
   cx.strokeStyle='#fff1ad';cx.lineWidth=2;cx.strokeRect(5,top+4,502,band-8);
   cx.strokeStyle='#602f12';cx.lineWidth=1;cx.strokeRect(9,top+7,494,band-14);
   for(const x of [18,494]){
    cx.beginPath();cx.arc(x,top+band/2,3,0,2*Math.PI);cx.fillStyle='#855623';cx.fill();
   }
  }
  function engraving(value,y,size){
   cx.fillStyle='#2c190c';cx.font='bold '+size+'px system-ui';cx.shadowColor='#ffefad';cx.shadowOffsetY=1;
   cx.fillText(value,256,y,456);cx.shadowOffsetY=0;
  }
  const end=band*(rows.length+1);gold(end);engraving('FROM THE COLLECTION',end+band/2,31);
  function paint(list){
   rows.forEach((row,i)=>{
    const top=(i+1)*band;gold(top);
    engraving(row.name,top+band*.31,29);
    engraving(list?galleryOwnerLine(list[row.id]):'Checking ledger…',top+band*.72,24);
   });
  }
  paint(null);
  const tex=keep(new THREE.CanvasTexture(c));tex.colorSpace=THREE.SRGBColorSpace;tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;
  const labels=keep(new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
  function plaque(index,x,h,z,w,height,angle) {
   const geo=keep(new THREE.PlaneGeometry(w,height)), uv=geo.attributes.uv;
   for(let j=0;j<uv.count;j++)uv.setY(j,1-(index+1-uv.getY(j))/(rows.length+2));
   const m=new THREE.Mesh(geo,labels);m.position.set(x,h,z);m.rotation.y=angle;group.add(m);
  }
  plaque(0,side*27.76,y+2.55,4,4,.43,-side*Math.PI/2);
  rows.forEach((_,i)=>{const {x,north,span}=galleryFrame(side,i);plaque(i+1,x,y+1.10,north?.222:7.778,span,.28,north?0:Math.PI);});
  // The entry display shares the active frames' image materials. One soft light pool
  // is baked into a tiny texture rather than adding live lights or shadow passes.
  const panelX=side*18.92, panelZ=2.92, angle=-side*Math.PI/2;
  const plate=new THREE.Mesh(cube,caseMat);plate.scale.set(.08,1.70,1.48);plate.position.set(panelX+side*.037,y+2.12,panelZ);group.add(plate);
  const glow=document.createElement('canvas');glow.width=glow.height=64;
  const gc=glow.getContext('2d'), falloff=gc.createRadialGradient(32,28,0,32,32,32);
  falloff.addColorStop(0,'rgba(255,225,166,0.62)');falloff.addColorStop(.55,'rgba(250,195,112,0.20)');falloff.addColorStop(1,'rgba(249,179,87,0)');
  gc.fillStyle=falloff;gc.fillRect(0,0,64,64);
  const washMap=keep(new THREE.CanvasTexture(glow)), featurePlane=keep(new THREE.PlaneGeometry(1,1));
  const washMat=keep(new THREE.MeshBasicMaterial({map:washMap,transparent:true,depthWrite:false,toneMapped:false}));
  const wash=new THREE.Mesh(featurePlane,washMat);wash.position.set(panelX-side*.014,y+2.28,panelZ);wash.rotation.y=angle;wash.scale.set(1.46,1.55,1);group.add(wash);
  feature=new THREE.Mesh(featurePlane,frameMaterial(key,0));feature.position.set(panelX-side*.030,y+2.19,panelZ);feature.rotation.y=angle;group.add(feature);
  plaque(rows.length+1,panelX-side*.04,y+1.49,panelZ,1.28,.19,angle);
  updateFeature();
  // Read the active room once; never poll and never reuse a previous room's response.
  fetch(server.replace(/\/$/,'')+'/api/tower/gallery-owners/'+key,{credentials:'omit',signal:AbortSignal.timeout(14000)})
   .then(r=>r.ok?r.json():null).catch(()=>null).then(d=>{
    if(generation!==token)return;
    owners=d&&Number.isSafeInteger(d.ledger)&&d.owners&&typeof d.owners==='object'?d:{owners:{}};
    paint(owners.owners);tex.needsUpdate=true;
   });
  if(key==='firekeepers'){
   seed=Array.from({length:32},(_,i)=>[side*(19.3+(i*7.139)%7.7),y+.4+(i*.71)%2.8,i%2?.55:7.45,i*.37]);
   const geo=keep(new THREE.BufferGeometry());geo.setAttribute('position',new THREE.Float32BufferAttribute(seed.flatMap(a=>a.slice(0,3)),3));geo.computeBoundingSphere();
   const mat=keep(new THREE.PointsMaterial({color:0xff8d38,size:.042,opacity:.72,transparent:true,depthWrite:false}));
   sparks=new THREE.Points(geo,mat);group.add(sparks);
  }
 }
 function updateFeature() {
  if(!feature)return;
  const rows=exhibits[current];
  const i=Math.floor(Date.now()/120000)%rows.length;
  if(i===featuredIndex)return;
  featuredIndex=i;
  feature.material=frameMaterial(current,i);
  feature.scale.set(1.12*Math.min(1,rows[i].width/rows[i].height),1.12*Math.min(1,rows[i].height/rows[i].width),1);
 }
 function update(key,t) {
  select(key);updateFeature();
  if(!motion||!sparks)return;
  const pos=sparks.geometry.attributes.position;
  seed.forEach(([x,y,z,p],i)=>pos.setXYZ(i,x+.06*Math.sin(p+t),y+.27*Math.sin(p+.8*t),z+.064*Math.cos(p+t)));
  pos.needsUpdate=true;
 }
 return {select,update,getOwners:()=>owners,featuredId:()=>exhibits[current]?.[featuredIndex]?.id,stats:()=>({room:current,resources:disposables.length,ownerLedger:owners?.ledger??null,featured:exhibits[current]?.[featuredIndex]?.id??null})};
}
