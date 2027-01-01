// Original architectural exterior for the existing fictional airport tower.
// No new interaction, navigation, technology or flight control. All parts
// stay in the existing mast/crown envelope, sharing the airport's two batches.
export const airportTowerEnabled=(query,city)=>city==='xrpl'&&(query.get('atctower')===null||query.get('atctower')==='1');
export function airportTowerParts(THREE,{low=false}={}){
 const solid=[],glass=[],sides=low?16:24;
 const palette={stone:0x77838c,shaft:0x929da4,base:0x515e67,trim:0x46525e,edge:0xa9b3b9,frame:0x26343f,amber:0xb27d49,glass:0x82b5cf,cab:0x263844};
 function colour(g,hex){
  if(g.index){const indexed=g;g=g.toNonIndexed();indexed.dispose();}
  const c=new THREE.Color(hex),a=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
  g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');g.clearGroups();return g;
 }
 const lathe=(rings,col,n=sides)=>solid.push(colour(new THREE.LatheGeometry(rings.map(([r,y])=>new THREE.Vector2(r,y)),n),col));
 const cyl=(rt,rb,y0,y1,col,n=sides,open=false,arr=solid)=>arr.push(colour(new THREE.CylinderGeometry(rt,rb,y1-y0,n,1,open).translate(0,(y0+y1)*.5,0),col));
 // Tapered radial facade strips: same plane as the mast/window frame,
 // not extra supports, colliders, cables or accessible spaces.
 function strip(angle,w,y0,y1,r0,r1,depth,col){
  const g=new THREE.BoxGeometry(w,y1-y0,depth),p=g.attributes.position;
  const sn=Math.sin(angle),cs=Math.cos(angle);
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),v=p.getY(i)/(y1-y0)+.5;
   const z=p.getZ(i)+r0+(r1-r0)*v;
   p.setXYZ(i,x*cs+z*sn,y0+(y1-y0)*v,-x*sn+z*cs);
  }
  p.needsUpdate=true;g.computeVertexNormals();solid.push(colour(g,col));
 }
 // Low stepped slate/concrete plinth, inside r4.4 original mast collider.
 lathe([[0,0],[4.18,0],[4.18,.24],[4.10,.34],[4.10,1.5],[4.02,1.75],[0,1.75]],palette.base);
 lathe([[0,1.5],[3.97,1.5],[4.05,2.1],[3.12,41.9],[0,41.9]],palette.shaft);
 // Cast-in shadow lines and subtle vertical ribs carry the mast upward.
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4;
  strip(a,.30,2.12,41.45,4.025,3.105,.08,palette.trim);
  if(!low)strip(a+.065,.055,2.3,41.3,4.025,3.11,.04,palette.edge);
 }
 // Closed maintenance panel reads as utility architecture, not an entry
 // affordance. All casing vertices stay within the same base collider.
 strip(0,1.54,.28,1.53,4.07,4.07,.12,palette.trim);
 strip(0,1.30,.38,1.43,4.13,4.13,.045,palette.frame);
 strip(0,.035,.40,1.42,4.16,4.16,.035,palette.edge);
 // Restrained original amber material band around the mast; no new light.
 cyl(3.45,3.46,29.86,30.08,palette.trim);
 cyl(3.47,3.47,29.94,30.00,palette.amber);
 // Characteristic flared disc, layered metal fascia, no expanded footprint.
 lathe([[0,41.8],[3.12,41.8],[3.4,42.25],[4.65,43.14],[6.70,44.38],[6.94,44.72],[6.94,44.95],[0,44.95]],palette.trim);
 lathe([[0,44.62],[6.99,44.62],[7.12,44.77],[7.12,45.05],[6.95,45.17],[0,45.17]],palette.edge);
 cyl(7.10,7.10,44.88,44.96,palette.amber);
 // Dark interior core behind the faceted tapered glazing. No navigable deck.
 cyl(4.3,4.3,45.15,50.20,palette.cab);
 cyl(6.78,6.44,45.12,50.18,palette.glass,sides,true,glass);
 for(let i=0;i<sides;i++){
  const a=i*Math.PI*2/sides;
  strip(a,.13,45.12,50.18,6.45,6.79,.10,palette.frame);
 }
 // Slim stepped roof and continuation into the original rotating beacon.
 lathe([[0,50.12],[6.88,50.12],[7.16,50.27],[7.16,50.62],[7.04,50.78],[6.60,50.9],[0,50.9]],palette.trim);
 cyl(7.17,7.17,50.42,50.52,palette.edge);
 cyl(1.6,1.6,50.9,51.4,palette.base,12);
 cyl(.48,1.35,51.4,51.95,palette.edge,12);
 cyl(.22,.32,51.95,55.5,palette.trim,10);
 cyl(.42,.42,55.32,55.5,palette.edge,10);
 return {solid,glass};
}

// Candidate tower vertices only. The terminal, hangar, fuel farm and
// unchanged glass jetways retain their exact old colours and lighting.
// Use existing diffuse daylight approach, no emissive/scene light or AO
// change. At night the blend is exactly zero; rain/storm attenuate it.
export function airportTowerDaylightMix(day,storm){
 const d=Math.max(0,Math.min(1,(day-.12)/(.90-.12)));
 return d*d*(3-2*d)*(1-.65*Math.max(0,Math.min(1,storm)))*.78;
}
export function airportTowerMask(THREE,parts,towerParts){
 const selected=new Set(towerParts);
 for(const g of parts){
  const a=new Float32Array(g.attributes.position.count);
  if(selected.has(g))a.fill(1);
  g.setAttribute('bcAtcGrade',new THREE.BufferAttribute(a,1));
 }
 return parts;
}
export function airportTowerMaterial(material,U){
 const m=material.clone();
 m.customProgramCacheKey=()=> 'bc-airport-tower-daylight-v1';
 m.onBeforeCompile=shader=>{
  shader.uniforms.bcAtcDay=U.day;shader.uniforms.bcAtcStorm=U.storm;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float bcAtcGrade;\nvarying float vBcAtcGrade;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvBcAtcGrade=bcAtcGrade;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vBcAtcGrade;\nuniform float bcAtcDay;\nuniform float bcAtcStorm;')
   .replace('#include <opaque_fragment>',`
    if(vBcAtcGrade>.5){
     float bcDay=smoothstep(.12,.9,bcAtcDay);
     float bcMix=bcDay*(1.-.65*clamp(bcAtcStorm,0.,1.))*.78;
     vec3 bcN=inverseTransformDirection(normal,viewMatrix);
     float bcLambert=max(0.,dot(bcN,normalize(vec3(.35,.86,-.25))));
     vec3 bcDiffuse=diffuseColor.rgb*(.49+.32*bcLambert)*vec3(1.02,.99,.94);
     outgoingLight=mix(outgoingLight,bcDiffuse,bcMix);
    }
    #include <opaque_fragment>`);
 };
 return m;
}
