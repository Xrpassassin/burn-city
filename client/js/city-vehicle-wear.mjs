// Arcade-only component damage, intentionally separate from traffic and shared player state.
export function strikeVehicleWear(car,{normal,relRight,along}){
 const wear=car.wear;
 if(!wear||normal<6||![normal,relRight,along].every(Number.isFinite))return;
 wear.glass=Math.max(wear.glass,normal>=10?2:1);
 if(normal>=10&&Math.abs(relRight)>=.52&&Math.abs(along)>=car.spec.len*.15){
  // (front +X, front -X, rear +X, rear -X) in the local chassis basis.
  const index=(along<0?2:0)+(relRight<0?1:0);
  wear.flats[index]=1;
 }
}
export function tirePerformance(wear){
 const [frontRight,frontLeft,rearRight,rearLeft]=wear?.flats??[0,0,0,0];
 const count=frontRight+frontLeft+rearRight+rearLeft;
 return {speed:1-.15*count,turn:1-.08*count,pull:(frontRight+rearRight-frontLeft-rearLeft)*.055};
}
// street-fleet.bin's baked glass RGB (26,39,52) and tire RGB (20,20,22)
// are encoded as linear eight-bit colors by bake-rgs.py. Other body parts are not marked.
export function fleetWearSurface(r,g,b,paint){
 if(paint!==0)return 0;
 if(r===3&&g===5&&b===9)return 1;
 if(r===2&&g===2&&b===2)return 2;
 return 0;
}
export function vehicleWearLabel(wear){
 if(!wear)return '';
 const flats=wear.flats.reduce((a,b)=>a+b,0);
 return (wear.glass===2?' · Glass broken':wear.glass===1?' · Glass cracked':'')+
  (flats?' · '+flats+(flats===1?' flat tire':' flat tires'):'');
}
