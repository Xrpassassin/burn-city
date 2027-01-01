// Fictional city equipment art only. No simulation, power or ownership rules.
export function createCityJetpackVisual(THREE) {
 const pack=new THREE.Group();pack.name='city-jetpack';pack.visible=false;
 const shell=new THREE.Group();shell.name='city-jetpack-shell';pack.add(shell);
 const graphite=new THREE.MeshStandardMaterial({color:0x262f39,metalness:.6,roughness:.48});
 const alloy=new THREE.MeshStandardMaterial({color:0x9daab4,metalness:.72,roughness:.38});
 const bronze=new THREE.MeshStandardMaterial({color:0x9b6340,metalness:.48,roughness:.43});
 const cavity=new THREE.MeshStandardMaterial({color:0x141c25,metalness:.25,roughness:.84});
 function part(geo,mat,x,y,z){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);shell.add(m);return m}
 // All casing pieces share the existing four opaque materials, so the avatar
 // static batcher still emits at most four shell draws. Rear panels are shaped
 // in the avatar's XY plane rather than rounded backpack-like volumes.
 function plate(points,depth,mat,x,y,z){
  const shape=new THREE.Shape();points.forEach(([px,py],i)=>i?shape.lineTo(px,py):shape.moveTo(px,py));shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1});g.translate(0,0,-depth/2);
  // The static batcher requires identical attribute order alongside the boxes/cylinders.
  const uv=g.getAttribute('uv');g.deleteAttribute('uv');g.setAttribute('uv',uv);
  return part(g,mat,x,y,z)
 }
 const spine=[[-.075,-.176],[.075,-.176],[.11,-.105],[.11,.12],[.064,.18],[-.064,.18],[-.11,.12],[-.11,-.105]];
 plate(spine,.048,graphite,0,1.31,.238);
 plate([[-.045,-.14],[.045,-.14],[.063,-.09],[.062,.13],[-.062,.13],[-.063,-.09]],.025,alloy,0,1.31,.279);
 plate([[-.027,-.13],[.027,-.13],[.038,-.08],[.03,.117],[-.03,.117],[-.038,-.08]],.026,cavity,0,1.31,.305);
 // A small bronze spine and graphite corner panels give the shell a machined,
 // fitted silhouette. No lights, texture files, or new animated components.
 part(new THREE.BoxGeometry(.016,.178,.012),bronze,0,1.335,.327);

 const jetFlames=[];
 // A small tapered surface uses axial UV for soft luminous falloff.
 function plumeGeometry(r,length) {
  const rings=[.67,1,.89,.67,.39,.16,.001],n=10,p=[],uv=[],idx=[];
  for(let j=0;j<rings.length;j++) for(let i=0;i<=n;i++){
   const a=i/n*Math.PI*2,t=j/(rings.length-1),rad=r*rings[j];
   p.push(Math.cos(a)*rad,-t*length,Math.sin(a)*rad);uv.push(i/n,t);
   if(j<rings.length-1&&i<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeBoundingSphere();return g;
 }
 function plumeMaterial(core) {return new THREE.ShaderMaterial({
  uniforms:{clock:{value:0},phase:{value:core?0:1.1},core:{value:core?1:0}},
  vertexShader:`varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`uniform float clock;uniform float phase;uniform float core;varying vec2 vUV;
  void main(){
   float t=vUV.y;
   float pulse=.85+.15*sin(t*17.0-clock*24.0+phase);
   float fade=(1.0-smoothstep(.10,1.0,t))*pulse;
   vec3 blue=mix(vec3(.22,.64,1.),vec3(.83,.97,1.),core);
   vec3 amber=mix(vec3(1.,.27,.055),vec3(1.,.76,.32),core);
   vec3 tint=mix(blue,amber,smoothstep(.12,.76,t));
   gl_FragColor=vec4(tint,fade*mix(.42,.93,core));
  }`,side:THREE.DoubleSide,forceSinglePass:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false
 })}
 const outerGeo=plumeGeometry(.075,.70),coreGeo=plumeGeometry(.040,.47);
 const outerMat=plumeMaterial(false),coreMat=plumeMaterial(true);
 for(const s of [-1,1]){
  const x=s*.125,z=.31;
  // Flat-sided shrouds hug the back. The contour narrows towards the top
  // and bottom and the shoulder corners are chamfered, not inflated.
  const casing=[[-.05,-.168],[.045,-.168],[.082,-.102],[.082,.087],[.045,.16],[-.048,.16],[-.077,.093],[-.077,-.10]];
  plate(casing,.127,graphite,x,1.306,z);
  const rear=[[-.035,-.129],[.034,-.129],[.065,-.075],[.065,.065],[.032,.133],[-.033,.133],[-.059,.076],[-.059,-.077]];
  plate(rear,.013,alloy,x,1.306,z+.067);
  plate([[-.039,-.11],[.039,-.11],[.044,.08],[.025,.11],[-.025,.11],[-.044,.08]],.012,graphite,x,1.306,z+.079);
  // Small etched vent strips and recessed side bands in the same batches.
  for(let i=0;i<3;i++)part(new THREE.BoxGeometry(.061,.010,.009),cavity,x,1.285+i*.027,z+.088);
  const band=part(new THREE.BoxGeometry(.018,.191,.083),bronze,x+s*.070,1.31,z);band.rotation.z=-s*.055;
  part(new THREE.CylinderGeometry(.064,.075,.048,8),alloy,x,1.484,z);
  part(new THREE.CylinderGeometry(.075,.064,.065,10),alloy,x,1.115,z);
  part(new THREE.CylinderGeometry(.072,.081,.065,10),bronze,x,1.05,z);
  part(new THREE.CylinderGeometry(.064,.064,.018,10),cavity,x,1.01,z);
  const f=new THREE.Group();f.name='city-jetpack-plume';f.position.set(x,.999,z);f.visible=false;
  for(const [name,geo,mat] of [['jet-envelope',outerGeo,outerMat],['jet-core',coreGeo,coreMat]]){const m=new THREE.Mesh(geo,mat);m.name=name;f.add(m)}
  pack.add(f);jetFlames.push(f)
 }
 let clock=0;
 function update(active,ascending,dt=0){
  clock=(clock+Math.max(0,Math.min(.1,dt)))%4096;
  outerMat.uniforms.clock.value=coreMat.uniforms.clock.value=clock;
  jetFlames.forEach((f,i)=>{f.visible=!!active;f.scale.y=active?(ascending?1.24:.88)+.095*Math.sin(clock*26+i*2.1):1});
 }
 return {pack,jetFlames,update};
}

// Reuse the existing 40-point exhaust pool; remove hard square sprite edges.
export function createJetSmokeMaterial(THREE){
 const size=16,pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1),a=Math.round(255*Math.max(0,1-r)**2),i=(y*size+x)*4;
  pixels[i]=pixels[i+1]=pixels[i+2]=255;pixels[i+3]=a;
 }
 const map=new THREE.DataTexture(pixels,size,size);map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
 return new THREE.PointsMaterial({color:0xb0a8a0,map,size:.29,transparent:true,opacity:.32,depthWrite:false});
}
