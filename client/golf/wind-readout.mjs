// Advisory wind direction in the player's actual aim frame: +z is forward,
// +x is right when angle is zero. Same vector and heading as the shot.
export function windReadout(wind,angle){
  if(![wind?.x,wind?.z,angle].every(Number.isFinite))return null;
  const speed=Math.hypot(wind.x,wind.z);
  if(speed<.05)return {short:'Calm',long:'calm',speed:speed.toFixed(1),degrees:0};
  const degrees=Math.atan2(wind.x,wind.z)*180/Math.PI-angle;
  const a=angle*Math.PI/180;
  const forward=wind.x*Math.sin(a)+wind.z*Math.cos(a);
  const right=wind.x*Math.cos(a)-wind.z*Math.sin(a);
  const cutoff=Math.sin(Math.PI/8)*speed;
  const length=Math.abs(forward)>=cutoff?(forward>0?'Tail':'Head'):'';
  const side=Math.abs(right)>=cutoff?(right>0?'right':'left'):'';
  const short=length&&side?length+'/'+side:(length?length+'wind':'Cross '+side);
  const long=[length?length.toLowerCase()+'wind':'',side?(side==='right'?'left-to-right':'right-to-left')+' crosswind':''].filter(Boolean).join(' and ');
  return {short,long,speed:speed.toFixed(1),degrees};
}
