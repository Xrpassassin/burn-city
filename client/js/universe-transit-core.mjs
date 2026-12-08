// One pod per rider. Travel is presentation only: no commerce, room or account changes.
export const POD_SECONDS=4.4, STATION=Object.freeze({x:-610,z:650});
export function railPoint(t){
 const u=Math.min(1,Math.max(0,t));
 return {x:STATION.x+58*Math.sin(2*Math.PI*u),y:3+29*Math.sin(Math.PI*u)**2,z:STATION.z-92*Math.sin(Math.PI*u)};
}
export function canBoard({mode,player,blocked,riding}){
 return !blocked&&!riding&&mode==='explore'&&player&&Math.hypot(player.x-STATION.x,player.z-STATION.z)<14;
}
