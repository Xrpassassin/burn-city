// Original cast-iron road access cover, using the existing instanced street
// utility draw. Same footprint, vertical envelope and street anchors, no
// texture, new light, physical opening or colliders.
export const manholeArtEnabled = (query, scene) => scene === 'xrpl' && query.get('manholeart') !== '0';
export const MANHOLE_ENVELOPE = Object.freeze({ radius: .45, low: -.0175, high: .0175 });
const SECTORS = 16;
const IRON = Object.freeze({ side:0x3b3a38, edge:0x6b665d, gasket:0x25272a, lip:0x514d46, lid:0x393b3b,
  tread:0x67625a, hub:0x4c4b47 });
export function buildStreetManhole(T) {
  const {radius,low,high}=MANHOLE_ENVELOPE,positions=[],normals=[],colors=[];
  const color=new T.Color();
  const p=(r,y,k)=>[r*Math.sin(k*2*Math.PI/SECTORS),y,r*Math.cos(k*2*Math.PI/SECTORS)];
  function triangle(a,b,c,hex){
    const u=new T.Vector3(...b).sub(new T.Vector3(...a)),v=new T.Vector3(...c).sub(new T.Vector3(...a));
    const n=u.cross(v).normalize();
    color.setHex(hex);
    for(const vertex of [a,b,c]){
      positions.push(...vertex);normals.push(n.x,n.y,n.z);colors.push(color.r,color.g,color.b);
    }
  }
  const quad=(a,b,c,d,hex)=>{triangle(a,b,c,hex);triangle(a,c,d,hex);};
  const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
  function annulus(r0,y0,r1,y1,hex){
    for(let i=0;i<SECTORS;i++)quad(p(r0,y0,i),p(r0,y0,i+1),p(r1,y1,i+1),p(r1,y1,i),hex);
  }
  // A bevel catches ordinary daylight; the shallow dark gasket is recessed,
  // and the inner cover returns to the old maximum height. No overpainted
  // floating detail or coplanar duplicate surface.
  annulus(radius,low,radius,.006,IRON.side);
  annulus(radius,.006,.430,.014,IRON.edge);
  annulus(.430,.014,.407,.008,IRON.gasket);
  annulus(.407,.008,.385,high,IRON.lip);
  // Radial cast-in anti-slip tread: two bands partition each actual lid face.
  // Muted warm iron and worn gray read without a texture or luminance boost.
  for(let i=0;i<SECTORS;i++){
    const a=p(.385,high,i),b=p(.385,high,i+1),c=p(.135,high,i+1),d=p(.135,high,i);
    const t=i%2?.72:.28;
    const e=lerp(a,b,t),f=lerp(d,c,t);
    quad(a,e,f,d,i%2?IRON.lid:IRON.tread);
    quad(e,b,c,f,i%2?IRON.tread:IRON.lid);
    // The center is a single circular, worn casting boss.
    triangle([0,high,0],d,c,IRON.hub);
    triangle([0,low,0],p(radius,low,i+1),p(radius,low,i),IRON.side);
  }
  const g=new T.BufferGeometry();
  for(const [key,values] of [['position',positions],['normal',normals],['color',colors]])g.setAttribute(key,new T.Float32BufferAttribute(values,3));
  g.computeBoundingBox();g.computeBoundingSphere();return g;
}
