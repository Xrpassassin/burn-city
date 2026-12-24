// Surface-only pedestrian wayfinding on the existing dry, four-metre path.
// No collisions, extra scene lighting, network assets or route changes.
export function beachWayfindingEnabled(query,city,parkingPreview){
 return city==='xrpl'&&parkingPreview&&query.get('emberwayfinding')==='1';
}
export function beachWayfindingMarks(walkEnd){
 // Separate signs face their respective direction of approach.
 const marks=[{label:'WATERFRONT',z:14,reverse:false},{label:'PARKING',z:22,reverse:true}];
 return marks.filter(m=>m.z+1<walkEnd).map(m=>({...m,width:3.2,depth:1.5}));
}
export function makeBeachWayfinding(THREE,walkEnd){
 const marks=beachWayfindingMarks(walkEnd);
 if(!marks.length)return null;
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
 const ctx=canvas.getContext('2d');if(!ctx)return null;
 for(const [i,m] of marks.entries()){
   ctx.save();ctx.translate(0,i*256);
   ctx.fillStyle='#bab8a1';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.font='700 59px sans-serif';ctx.fillText(m.label,256,168,438);
   ctx.beginPath();ctx.moveTo(256,22);ctx.lineTo(199,79);ctx.lineTo(238,79);ctx.lineTo(238,118);ctx.lineTo(274,118);ctx.lineTo(274,79);ctx.lineTo(313,79);ctx.closePath();ctx.fill();
   ctx.restore();
 }
 const tex=new THREE.CanvasTexture(canvas);
 tex.colorSpace=THREE.SRGBColorSpace;
 const vertices=[],uv=[],indices=[];
 for(const [i,m] of marks.entries()){
   const k=vertices.length/3,hx=m.width/2,hz=m.depth/2,sgn=m.reverse?-1:1;
   // Top of each atlas panel faces the travel direction (+Z or -Z).
   for(const [x,z] of [[-hx,hz],[hx,hz],[-hx,-hz],[hx,-hz]])vertices.push(-x*sgn,.18,m.z+z*sgn);
   const top=1-i/2,bottom=top-.5;
   uv.push(0,top,1,top,0,bottom,1,bottom);
   indices.push(k,k+2,k+1,k+1,k+2,k+3);
 }
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 geo.setIndex(indices);
 const mat=new THREE.MeshBasicMaterial({map:tex,alphaTest:.45,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-10,polygonOffsetUnits:-10});
 const mesh=new THREE.Mesh(geo,mat);mesh.name='beach-wayfinding-preview';return mesh;
}
