// Original monumental gateway art for the existing Circle of Memes arch.
// Keep the canonical roadway and pier collision coordinates in the caller.
// New stonework is wholly within its old three supports and lintel envelope.
export const gatewayArtEnabled=query=>query.get('marketgateway')!=='0';
export const GATEWAY_STONE_MATERIAL=Object.freeze({vertexColors:true,roughness:.86,metalness:.06,envMapIntensity:1});
const STONE=Object.freeze({base:0x887a66,edge:0xc6b89d,mid:0xa99d86,core:0x8e826d,frieze:0x655c50});
const BLOCKS=Object.freeze([0xb6aa93,0xbcb19b,0xada18b,0xc0b29b,0xb8a993]);
const BRONZE=0x887252;
/** Dimensions in the same local coordinates as the existing renderer. */
export function gatewayStonePlan(span){
 if(!Number.isFinite(span)||span<=4)throw Error('invalid gateway span');
 const boxes=[],box=(w,h,d,x,y,z,color)=>boxes.push({w,h,d,x,y,z,color});
 for(const x of [-span/2,0,span/2]){
  // Three full-height solid piers with inset reveals and eight ashlar courses.
  box(.8,.22,.8,x,.11,0,STONE.base);
  box(.74,.48,.74,x,.46,0,STONE.mid);
  box(.8,.16,.8,x,.78,0,STONE.edge);
  box(.69,.18,.69,x,.95,0,STONE.base);
  box(.56,8.07,.56,x,5.075,0,STONE.core);
  const rowHeight=8.07/8;
  for(let i=0;i<8;i++)box(.66,rowHeight-.045,.66,x,1.04+(i+.5)*rowHeight,0,BLOCKS[i%BLOCKS.length]);
  // Two fine classical recessed vertical borders, capped by stepped capital.
  // No ribs or plinth protrude beyond the original .80m footprint.
  for(const side of [-1,1])for(const u of [-1,1])box(.09,8.00,.035,x+u*.25,5.075,side*.345,STONE.edge);
  box(.69,.18,.69,x,9.20,0,STONE.base);
  box(.75,.10,.75,x,9.34,0,STONE.edge);
  box(.72,.24,.72,x,9.51,0,STONE.mid);
  box(.80,.20,.80,x,9.73,0,STONE.edge);
  box(.80,.37,.80,x,10.015,0,STONE.core);
 }
 // The old horizontal lintel runs from y=9.8 to 13.2m, extends 0.6m
 // beyond the outside piers, and has a 1.0m depth. No change in clearance.
 const w=span+1.2;
 box(w,.14,1,0,9.87,0,STONE.edge);
 box(w-.12,.18,.88,0,10.03,0,STONE.base);
 box(w-.16,2.77,.90,0,11.505,0,STONE.frieze);
 box(w-.08,.08,.96,0,10.16,0,BRONZE);
 box(w-.08,.10,.96,0,12.84,0,BRONZE);
 box(w-.12,.12,.92,0,12.95,0,STONE.base);
 box(w,.16,1,0,13.09,0,STONE.edge);
 box(w-.16,.03,.88,0,13.185,0,STONE.mid);
 return boxes;
}
export function makeGatewayStoneGeometry(T,span){
 const positions=[],normals=[],colors=[],indices=[];
 for(const p of gatewayStonePlan(span)){
  const g=new T.BoxGeometry(p.w,p.h,p.d).translate(p.x,p.y,p.z),n=g.attributes.normal,a=g.attributes.position,col=new T.Color(p.color),base=positions.length/3;
  for(let i=0;i<a.count;i++){
   positions.push(a.getX(i),a.getY(i),a.getZ(i));normals.push(n.getX(i),n.getY(i),n.getZ(i));
   const shade=n.getY(i)<-.5?.73:n.getY(i)>.5?1:.95;colors.push(col.r*shade,col.g*shade,col.b*shade);
  }
  for(const i of g.index.array)indices.push(base+i);g.dispose();
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeBoundingBox();g.computeBoundingSphere();return g;
}
/** Lettering retains the existing names; no logos or external assets. */
export function paintGatewaySign(g){
 g.fillStyle='#171d21';g.fillRect(0,0,1024,160);
 g.strokeStyle='#a99269';g.lineWidth=2;g.strokeRect(8,8,1008,144);
 g.strokeStyle='#64543c';g.lineWidth=1;g.strokeRect(12,12,1000,136);
 g.fillStyle='#e6d6b6';g.textAlign='center';g.font='700 72px Georgia, serif';g.fillText('CIRCLE OF MEMES',512,88,920);
 g.fillStyle='#bca783';g.fillRect(100,106,824,1);
 g.fillStyle='#ddd3bc';g.font='600 24px system-ui, sans-serif';g.fillText('MARKET STREET  ·  KINGS ROW  ·  GRINDER YARDS  ·  DEGEN STRIP  ·  THE WATCHLINE',512,137,960);
 // A little geometric lozenge rather than a logo or glare.
 for(const x of [76,948]){g.fillStyle='#a99269';g.beginPath();g.moveTo(x,47);g.lineTo(x+7,57);g.lineTo(x,67);g.lineTo(x-7,57);g.closePath();g.fill();}
}
