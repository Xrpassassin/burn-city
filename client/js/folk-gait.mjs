// Select the authored human gait using measured movement, not the input label.
// The movement/controller still owns position and speed. A small hysteresis band
// avoids repeatedly restarting a crossfade while speed hovers at a gait boundary.
const STRIDE = Object.freeze({Walking_A:2.6,Running_A:4.4,Sprint_Loop:7});
const locomotion=state=>state==='Walk'||state==='Run'||state==='Sprint';
export function folkClip(state,speed,seated,previous='Idle'){
  if(seated||state==='Sit')return ['2H_Melee_Idle',0];
  if(state==='Climb')return ['Walking_A',3];
  if(!locomotion(state)||(Number.isFinite(speed)&&speed<.18))return ['Idle',0];
  let clip;
  if(!Number.isFinite(speed)){
    clip=state==='Walk'?'Walking_A':state==='Sprint'?'Sprint_Loop':'Running_A';
  }else if(speed>=(previous==='Sprint_Loop'?6.5:7)){
    clip='Sprint_Loop';
  }else if(speed>=(previous==='Running_A'||previous==='Sprint_Loop'?2.2:2.5)){
    clip='Running_A';
  }else{
    clip='Walking_A';
  }
  return [clip,STRIDE[clip]];
}
export const isFolkLocomotion=locomotion;
