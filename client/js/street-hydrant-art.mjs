// Low-poly cast-iron city hydrant. Replaces only the original instanced mesh
// geometry; same shader, collision, placement, draw count and density.
export const streetHydrantEnabled=(q,city)=>city==='xrpl'&&q.get('streethydrant')!=='0';
export const HYDRANT_ENVELOPE=Object.freeze({radius:.22,height:.82});
export function buildStreetHydrant(THREE){
 const positions=[],normals=[],colors=[];
 const enamel=0xb24737,bonnet=0xc75d42,base=0x44403d,seam=0x5c3430,iron=0xb3a699;
 const tint=new THREE.Color();
 const tri=(a,b,c,hex)=>{
  const n=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).cross(new THREE.Vector3(...c).sub(new THREE.Vector3(...a))).normalize();
  tint.setHex(hex);
  for(const p of [a,b,c]){positions.push(...p);normals.push(n.x,n.y,n.z);colors.push(tint.r,tint.g,tint.b);}
 };
 // Continuous faceted lathe skins: no intersecting face caps or coplanar bands.
 // Each row gives radius, axis distance, and color to the next row.
 function profile(rows,n,transform){
  const pt=([r,h],i)=>transform(r*Math.sin(i*2*Math.PI/n),h,r*Math.cos(i*2*Math.PI/n));
  for(let j=0;j<rows.length-1;j++){
   const a=rows[j],b=rows[j+1];
   for(let i=0;i<n;i++){
    if(a[0]>0)tri(pt(a,i),pt(a,i+1),pt(b,i+1),a[2]);
    if(b[0]>0)tri(pt(a,i),pt(b,i+1),pt(b,i),a[2]);
   }
  }
 }
 profile([
  [0,.025,base],[.21,.025,base],[.19,.08,base],[.17,.08,enamel],
  [.15,.13,enamel],[.144,.563,enamel],[.166,.605,seam],[.166,.635,bonnet],
  [.142,.68,bonnet],[.085,.741,bonnet],[.060,.765,iron],
  [.041,.765,iron],[.041,.82,iron],[0,.82,iron]
 ],10,(x,y,z)=>[x,y,z]);
 // Opposed cast outlets and a front-facing pumper port, gasket seams, slightly
 // smaller raised cap faces; all ends contained in the existing .22m radius.
 const sideRows=[
  [.071,.10,enamel],[.078,.178,seam],[.078,.192,bonnet],
  [.067,.207,bonnet],[.037,.207,iron],[.033,.216,iron],[0,.216,iron]
 ];
 // Rotations are orientation-preserving so the outward winding survives.
 profile(sideRows,8,(x,y,z)=>[y,.408-x,z]);
 profile(sideRows,8,(x,y,z)=>[-y,.408+x,z]);
 profile([
  [.078,.105,enamel],[.085,.177,seam],[.085,.192,bonnet],
  [.065,.207,bonnet],[.030,.207,iron],[.029,.217,iron],[0,.217,iron]
 ],8,(x,y,z)=>[x,.347-z,y]);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
