// Flat merged triangles: one draw call per surface layer, not per driveway or lot.
export function renderCedarStreets(THREE,group,streets){
 const V={curb:[],sidewalk:[],asphalt:[],concrete:[],marking:[]};
 const push=(arr,p,y)=>arr.push(p.x,y,p.z);
 const tri=(arr,y,a,b,c)=>{push(arr,a,y);push(arr,b,y);push(arr,c,y);};
 const quad=(arr,y,a,b,c,d)=>{tri(arr,y,a,b,c);tri(arr,y,a,c,d);};
 function ribbon(arr,y,{points,width},extra=0){
  const r=(width+extra)/2;
  const edges=points.map((p,i)=>{
   const a=points[Math.max(i-1,0)],b=points[Math.min(i+1,points.length-1)];
   const dx=b.x-a.x,dz=b.z-a.z,m=Math.hypot(dx,dz)||1,nx=-dz*r/m,nz=dx*r/m;
   return [{x:p.x+nx,z:p.z+nz},{x:p.x-nx,z:p.z-nz}];
  });
  for(let i=1;i<edges.length;i++)quad(arr,y,...edges[i-1],edges[i][1],edges[i][0]);
 }
 function disk(arr,y,{x,z,radius},extra=0){
  const r=radius+extra,p=i=>({x:x+Math.cos(i*Math.PI/16)*r,z:z+Math.sin(i*Math.PI/16)*r});
  for(let i=0;i<32;i++)tri(arr,y,{x,z},p(i),p(i+1));
 }
 function strip(arr,y,{x1,x2,z,width}){
  const lo=Math.min(x1,x2),hi=Math.max(x1,x2),a=z-width/2,b=z+width/2;
  quad(arr,y,{x:lo,z:a},{x:hi,z:a},{x:hi,z:b},{x:lo,z:b});
 }
 for(const street of streets.roads){ribbon(V.curb,.025,street,1);ribbon(V.asphalt,.044,street);}
 for(const bulb of streets.turnarounds){disk(V.curb,.025,bulb,.55);disk(V.asphalt,.044,bulb);}
 for(const s of (streets.sidewalks||[]))strip(V.sidewalk,.034,s);
 for(const d of streets.driveways)strip(V.concrete,.032,d);
 for(const m of streets.markings)strip(V.marking,.05,m);
 const colors={curb:0xa5a59b,sidewalk:0xbcb9ad,asphalt:0x414447,concrete:0x908d80,marking:0xcaaa59};
 let layers=0;
 for(const [layer,vertices] of Object.entries(V)){
  if(!vertices.length)continue;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({color:colors[layer],roughness:.95,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geo,material);
  mesh.name='cedar-'+layer;
  group.add(mesh);
  layers++;
 }
 return layers;
}
