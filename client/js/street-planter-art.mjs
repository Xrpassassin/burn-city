// Original compact civic planter site. Existing street slot, skate rim and
// trunk collision are authoritative; art stays within that authored footprint.
export function streetPlanterEnabled(query,city){
 // Preserve the legacy explicit furniture palette A/B preview. Users can
 // request this whole site alongside that preview via emberplanter=1.
 return city==='xrpl'&&query.get('emberplanter')!=='0'&&(!query.has('emberfurniture')||query.get('emberplanter')==='1');
}
const hash=(x,z)=>{const n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n);};
// Octagonal clipped rectangle profile: charcoal plinth, warm limestone body,
// restrained bronze shadow-band and clean, continuous stone coping. The
// ledge remains at .55m and the apron never exceeds the old 2.42x1.23m mesh.
export const PLANTER_PROFILE=Object.freeze([
 [1.17,.57,0,.065,0x6e665a],
 [1.20,.60,.028,.065,0x897a65],
 [1.20,.60,.073,.065,0x958470],
 [1.135,.535,.105,.065,0xaea08a],
 [1.12,.52,.367,.065,0xbeb09a],
 [1.135,.535,.412,.065,0xb8a58a],
 [1.135,.535,.441,.065,0x8a6f50],
 [1.20,.60,.49,.065,0xc4b399],
 [1.20,.60,.54,.065,0xc9bba5],
 [1.165,.565,.55,.065,0xd4c7b2],
 [1.025,.425,.55,.045,0xcebea5],
 [1.015,.415,.477,.045,0x998268]
].map(Object.freeze));
function ring([x,z,y,c]){
 return [[-x+c,y,-z],[x-c,y,-z],[x,y,-z+c],[x,y,z-c],[x-c,y,z],[-x+c,y,z],[-x,y,z-c],[-x,y,-z+c]];
}
// Real heterogeneous soil across the entire tray. A shallow raised root
// zone meets the unchanged tree's bottom; perimeter stays below the coping.
export function planterSoilHeight(x,z){
 const r=Math.hypot(x,z),edge=Math.max(Math.abs(x)/1.015,Math.abs(z)/.415);
 return .477+.045*Math.exp(-r*r/.20)+.013*(1-Math.min(1,edge))*Math.sin(x*12+z*8)*Math.cos(z*11-x*4);
}
export function buildStreetPlanter(THREE,low=false){
 const pos=[],col=[],colors=new Map();
 const color=h=>{if(!colors.has(h))colors.set(h,new THREE.Color(h));return colors.get(h);};
 function tri(a,b,c,ca,cb=ca,cc=ca){
  for(const [v,h] of [[a,ca],[b,cb],[c,cc]]){pos.push(...v);const q=typeof h==='number'?color(h):h;col.push(q.r,q.g,q.b);}
 }
 const stone=(h,i,j)=>color(h).clone().multiplyScalar(.91+.14*hash(i+1,j+7));
 const rings=PLANTER_PROFILE.map(ring);
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<8;i++){
  const n=(i+1)%8,lo=rings[j],hi=rings[j+1],a=stone(PLANTER_PROFILE[j][4],i,j),b=stone(PLANTER_PROFILE[j+1][4],i,j);
  // Correct outward normals: the copied same closed winding is used for
  // coping and its descending inner return.
  tri(lo[i],hi[i],hi[n],a,b,b);tri(lo[i],hi[n],lo[n],a,b,a);
 }
 // Bottom cap, no see-through underside.
 for(let i=1;i<7;i++)tri(rings[0][0],rings[0][i],rings[0][i+1],0x62584c);
 const soil=[0x66503a,0x816447,0xa1855e,0x73573f].map(color);
 const soilPoint=(i,j,nx,nz)=>{
  let x=-1.015+2.03*i/nx,z=-.415+.83*j/nz;
  if((i===0||i===nx)&&(j===0||j===nz)){x-=Math.sign(x)*.0225;z-=Math.sign(z)*.0225;}
  else{
   if(i!==0&&i!==nx)x+=(hash(i,j)-.5)*.05;
   if(j!==0&&j!==nz)z+=(hash(j+20,i)-.5)*.033;
  }
  const d=Math.hypot(x,z),moist=Math.max(0,Math.min(1,.55+.45*Math.sin(x*5+z*7)*Math.cos(z*6-x*2)));
  const c=soil[0].clone().lerp(soil[2],moist*(.38+.58*Math.min(1,d)));
  c.lerp(soil[3],hash(i+13,j+3)*.21);
  return {p:[x,planterSoilHeight(x,z),z],c};
 };
 const soilTriangles=[],nx=low?7:10,nz=low?4:5,grid=Array.from({length:nx+1},(_,i)=>Array.from({length:nz+1},(_,j)=>soilPoint(i,j,nx,nz)));
 for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
  const a=grid[i][j],b=grid[i+1][j],c=grid[i+1][j+1],d=grid[i][j+1];
  tri(a.p,d.p,c.p,a.c,d.c,c.c);tri(a.p,c.p,b.p,a.c,c.c,b.c);
  soilTriangles.push([a.p,d.p,c.p],[a.p,c.p,b.p]);
 }
 // Ground every accent on the actual rendered soil triangles, rather
 // than on the analytic height field between tessellated vertices.
 const ground=(x,z)=>{
  for(const [a,b,c] of soilTriangles){
   const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
   const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/det;
   const v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/det;
   if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)return u*a[1]+v*b[1]+(1-u-v)*c[1];
  }
  throw Error('decorative accent escaped actual planter soil');
 };
 // Grouped small groundcover lobes, mainly at the two ends. Shallow and
 // fully inside the coping, with each base embedded in the soil. Never
 // create collision or an overhanging leaf on the skate rim.
 const greens=[0x49603c,0x657b47,0x81925a,0x546d41];
 const clusters=[[-.76,-.12,.18,.12,.12],[-.66,.11,.20,.15,.115],[-.83,.10,.13,.12,.09],[-.44,-.20,.13,.10,.085],
                 [.68,.12,.20,.14,.12],[.83,-.10,.14,.13,.09],[.75,-.21,.12,.10,.105],[.47,.19,.14,.10,.08]];
 if(!low)clusters.push([-.53,.21,.11,.09,.075],[.52,-.22,.12,.085,.078]);
 for(const [i,[x,z,rx,rz,h]] of clusters.entries()){
  const base=ground(x,z)-.013,n=low?6:8,mid=[],outer=[];
  for(let k=0;k<n;k++){
   const a=k*2*Math.PI/n+.17*i,v=.84+.16*hash(k,i);
   const px=x+Math.cos(a)*rx*v,pz=z+Math.sin(a)*rz*v;
   outer.push([px,ground(px,pz)-.006,pz]);
   mid.push([x+Math.cos(a)*rx*.57,base+h*(.57+.10*hash(i+3,k)),z+Math.sin(a)*rz*.57]);
  }
  const top=[x+.019*Math.sin(i),base+h,z+.021*Math.cos(i)];
  for(let k=0;k<n;k++){
   const j=(k+1)%n,shade=greens[(i+k)%greens.length],light=greens[(i+1)%greens.length];
   tri(top,mid[j],mid[k],greens[2],light,shade);tri(mid[k],mid[j],outer[j],shade,light,greens[0]);tri(mid[k],outer[j],outer[k],shade,greens[0],greens[0]);
  }
 }
 // Tight rooted grass fans between larger groundcover groups. Faces are
 // doubled for this opaque foliage (no transparency, no new material).
 const tufts=[[-.91,-.25],[-.34,.27],[-.37,-.31],[.30,-.26],[.39,.29],[.94,.20]];
 if(!low)tufts.push([-.60,-.30],[.61,.30]);
 for(const [i,[x,z]] of tufts.entries())for(let j=0;j<(low?4:5);j++){
  const a=i*2.1+j*2.4,dx=Math.cos(a),dz=Math.sin(a),bx=x+Math.cos(a)*.012,bz=z+Math.sin(a)*.012;
  const y=ground(bx,bz)-.002,len=.055+.052*hash(i,j),h=.085+.045*hash(j,i+7);
  const l=[bx-dz*.014,y,bz+dx*.014],r=[bx+dz*.013,y,bz-dx*.013],t=[bx+dx*len,y+h,bz+dz*len];
  // Keep blades wholly inside the clear inner coping footprint.
  if(Math.abs(t[0])>.986||Math.abs(t[2])>.400)continue;
  l[1]=ground(l[0],l[2])-.004;r[1]=ground(r[0],r[2])-.004;
  tri(l,r,t,greens[0],greens[1],greens[2]);tri(r,l,t,greens[1],greens[0],greens[2]);
 }
 // Small flat bark and stones in irregular clusters, not a raised rock ring.
 for(let i=0;i<(low?7:12);i++){
  const x=(hash(i,12)-.5)*1.56,z=(hash(4,i)-.5)*.61;
  if(Math.hypot(x,z)<.22)continue;
  const y=ground(x,z),a=hash(i,21)*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a),r=.021+.018*hash(i,99);
  const p=[x+dx*r,y,z+dz*r],q=[x-dx*r,y,z-dz*r],k=[x-dz*r*.64,y,z+dx*r*.64],m=[x+dz*r*.64,y,z-dx*r*.64],t=[x,y+.015,z];
  for(const v of [p,q,k,m])v[1]=ground(v[0],v[2])-.002;
  const stone=[0x8d7964,0xa18d74,0x947651][i%3];
  tri(t,p,m,stone,stone,0x82715b);tri(t,m,q,stone,0x82715b,stone);tri(t,q,k,stone,stone,0x82715b);tri(t,k,p,stone,0x82715b,stone);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}
