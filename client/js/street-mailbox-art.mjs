// Existing curbside collection box. The former "domed lid" was a cuboid;
// this shallow rolled crown stays inside exactly the same authored envelope.
// Geometry only, no new material, texture, placement, collider or draw.
export function mailboxCapEnabled(q,city){
 return city==='xrpl'&&q.get('mailcap')!=='0';
}
export const MAILBOX_CAP=Object.freeze({width:.56,depth:.48,baseY:.955,height:.11,segments:8});
export function mailboxRolledCap(THREE){
 const {width,depth,baseY,height,segments}=MAILBOX_CAP,x=width/2,z=depth/2;
 const positions=[],normals=[],pts=[];
 for(let i=0;i<=segments;i++){
  const a=-Math.PI/2+i*Math.PI/segments,ny=Math.cos(a)/height,nz=Math.sin(a)/z,len=Math.hypot(ny,nz);
  pts.push({y:baseY+height*Math.cos(a),z:z*Math.sin(a),normal:[0,ny/len,nz/len]});
 }
 const p=(side,v)=>[side*x,v.y,v.z];
 const one=(point,normal)=>{positions.push(...point);normals.push(...normal);};
 const tri=(a,b,c,na,nb=na,nc=na)=>{one(a,na);one(b,nb);one(c,nc);};
 // Rolled top, continuous smooth normal across profile segments. Flat metal
 // end caps preserve the same side edges and lower overlap with the body.
 for(let i=0;i<segments;i++){
  const a=pts[i],b=pts[i+1],l0=p(-1,a),r0=p(1,a),l1=p(-1,b),r1=p(1,b);
  tri(l0,l1,r1,a.normal,b.normal,b.normal);
  tri(l0,r1,r0,a.normal,b.normal,a.normal);
  tri([-x,baseY,0],l1,l0,[-1,0,0]);
  tri([x,baseY,0],r0,r1,[1,0,0]);
 }
 const a=[-x,baseY,-z],b=[x,baseY,-z],c=[x,baseY,z],d=[-x,baseY,z];
 tri(a,b,c,[0,-1,0]);tri(a,c,d,[0,-1,0]);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 geometry.computeBoundingBox();geometry.computeBoundingSphere();
 return geometry;
}
function colored(THREE,geometry,hex){
 let g=geometry;
 if(g.index){g=geometry.toNonIndexed();geometry.dispose();}
 const c=new THREE.Color(hex),colors=new Float32Array(g.attributes.position.count*3);
 for(let i=0;i<colors.length;i+=3){colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;}
 g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.deleteAttribute('uv');return g;
}
export function buildStreetMailbox(THREE,merge,rolled){
 const box=(w,h,d,x,y,z,hex)=>colored(THREE,new THREE.BoxGeometry(w,h,d).translate(x,y,z),hex);
 const parts=[
  box(.54,.79,.45,0,.576,0,0x354b5a),
  rolled?colored(THREE,mailboxRolledCap(THREE),0x405967):box(.56,.11,.48,0,1.01,0,0x405967),
  box(.36,.046,.022,0,.89,-.237,0x151d22),
  box(.24,.075,.024,0,.735,-.237,0xc6c8b8),
  ...[-.16,.16].map(x=>box(.105,.21,.28,x,.11,0,0x3d4243))
 ];
 try{return merge(parts);}finally{for(const p of parts)p.dispose();}
}
