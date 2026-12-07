export const DRILLS=Object.freeze({
 swimming:{name:'Swimming',action:'Stroke',finish:28,gates:[{x:-1,z:8,y:.4},{x:1,z:16,y:.4},{x:0,z:24,y:.4}]},
 flying:{name:'Flying',action:'Flap',finish:35,gates:[{x:0,z:9,y:3.4},{x:0,z:18,y:4.9},{x:0,z:27,y:3.8}]},
 climbing:{name:'Climbing',action:'Climb',finish:9,gates:[{x:0,z:0,y:2.5},{x:0,z:0,y:5},{x:0,z:0,y:7.5}]},
});
const clip=(n,min,max)=>Math.min(max,Math.max(min,n));
export function newYardRun(skill){
 if(!Object.hasOwn(DRILLS,skill))throw new RangeError('Unknown waterfront drill');
 return {skill,x:0,y:skill==='swimming'?.4:0,z:0,vy:0,thrust:0,next:0,cleared:0,done:false};
}
export function stepYard(s,input={},seconds=1/60){
 if(s.done)return s;
 const dt=clip(Number.isFinite(seconds)?seconds:0,0,.05), d=DRILLS[s.skill];
 const n={...s}, axis=(a,b)=>clip(Number.isFinite(a)?a+b:b,-1,1);
 const side=axis(input.steer,Number(!!input.right)-Number(!!input.left));
 const drive=axis(input.throttle,Number(!!input.up)-Number(!!input.down));
 n.x=clip(n.x+side*3.4*dt,-3.3,3.3);
 if(s.skill==='climbing'){
   if(input.action)n.y=Math.min(d.finish,n.y+.78);
   else if(drive<0)n.y=Math.max(0,n.y+1.6*dt*drive);
 } else if(s.skill==='swimming'){
   if(input.action)n.thrust=5.6;
   n.thrust=Math.max(0,n.thrust-4.9*dt);
   n.z=Math.max(0,n.z+(n.thrust+drive*(drive>=0?.8:1.6))*dt);
 } else {
   if(input.action)n.vy=5.4;
   n.vy-=7.2*dt;
   n.y=clip(n.y+n.vy*dt,0,8);
   if(n.y===0||n.y===8)n.vy=0;
   n.z+=dt*(4.7+drive*(drive>=0?1.7:1.4));
 }
 const climb=s.skill==='climbing', p=climb?n.y:n.z, prev=climb?s.y:s.z;
 while(n.next<d.gates.length&&d.gates[n.next][climb?'y':'z']<=p){
   const g=d.gates[n.next++], sample=g[climb?'y':'z'];
   const a=clip((sample-prev)/Math.max(.000001,p-prev),0,1);
   const x=s.x+(n.x-s.x)*a,y=s.y+(n.y-s.y)*a;
   if(Math.abs(x-g.x)<1.45&&(s.skill!=='flying'||Math.abs(y-g.y)<1.4))n.cleared++;
 }
 n.done=p>=d.finish;
 return n;
}
