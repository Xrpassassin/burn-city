// Passive first-theft consent belongs to the exact street target and a visible
// contextual prompt, not to the time spent waiting for a city render.
export const CURB_CONFIRM_LABEL='Confirm take · enters INFAMOUS';
export const CURB_CONFIRM_MS=3900;
const MOVE_TOLERANCE=.15;
export function makeCurbConfirmation(){
 let arm=null;
 const clear=()=>{arm=null;};
 function matches(ctx,now){
  if(!arm)return false;
  if(!ctx||ctx.id!==arm.id||ctx.session!==arm.session||ctx.room!==arm.room||
    Math.hypot(ctx.x-arm.x,ctx.y-arm.y,ctx.z-arm.z)>MOVE_TOLERANCE||
    (arm.presentedAt!==null&&now-arm.presentedAt>=CURB_CONFIRM_MS)){
   clear();return false;
  }
  return true;
 }
 return {
  get pending(){return !!arm;},
  get presented(){return arm?.presentedAt!=null;},
  clear,
  expects:matches,
  begin(ctx){arm=ctx?{...ctx,presentedAt:null}:null;},
  present(ctx,now){
   if(!matches(ctx,now))return false;
   if(arm.presentedAt===null)arm.presentedAt=now;
   return true;
  },
  confirm(ctx,now){
   if(!matches(ctx,now)||arm.presentedAt===null)return false;
   clear();return true;
  }
 };
}
