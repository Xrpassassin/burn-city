// The original BURN City gets the new fleet; other planets keep their defaults.
export function streetFleetEnabled(choice,scene){
 return choice==='1'||(choice==null&&scene==='xrpl');
}

// Static display geometry only. The traffic simulation still uses its original eight types.
const TYPES=10, STRIDE=14, HEADER=12+TYPES*24;
export function decodeStreetFleet(buffer){
 const v=new DataView(buffer);
 if(v.byteLength<HEADER||v.getUint32(0,true)!==0x31464342)throw Error('Bad street fleet header');
 const n=v.getUint32(4,true),m=v.getUint32(8,true);
 if(n<30||n>33500||m<30||m>69000||m%3||v.byteLength!==HEADER+n*STRIDE+m*2)throw Error('Bad street fleet size');
 const batches=Array.from({length:TYPES},(_,i)=>({
  positions:[],normals:[],color:[],paint:[],indices:[],
  lamps:Array.from({length:6},(_,k)=>v.getFloat32(12+i*24+k*4,true)),
 }));
 const map=new Uint16Array(n),type=new Uint8Array(n);
 for(let k=0;k<n;k++){
  const o=HEADER+k*STRIDE,t=v.getUint8(o+12),b=batches[t];
  if(!b)throw Error('Bad street fleet type');
  type[k]=t;map[k]=b.paint.length;
  for(let j=0;j<3;j++){
   b.positions.push(v.getInt16(o+j*2,true)/4096);
   b.normals.push(v.getInt8(o+6+j));
   b.color.push(v.getUint8(o+9+j));
  }
  b.paint.push(v.getUint8(o+13));
 }
 for(let k=0;k<m;k+=3){
  const o=HEADER+n*STRIDE+k*2,a=v.getUint16(o,true),b=v.getUint16(o+2,true),c=v.getUint16(o+4,true);
  if(a>=n||b>=n||c>=n||type[a]!==type[b]||type[a]!==type[c])throw Error('Bad street fleet triangle');
  batches[type[a]].indices.push(map[a],map[b],map[c]);
 }
 if(batches.some(b=>!b.indices.length||b.lamps.some(v=>!Number.isFinite(v)||Math.abs(v)>10)))throw Error('Bad street fleet part');
 return batches;
}
// Quiet electric trims on a few ambient sedans and vans, never a different physics type.
export function streetFleetStyle(car){
 if(car.spec||!Number.isInteger(car.i))return car.type;
 if(car.type===0&&car.i%7===1)return 8;
 if(car.type===4&&car.i%3===1)return 9;
 return car.type;
}
