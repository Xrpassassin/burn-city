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

// Reserve room for the same-socket walking pose + curb claim. The server's
// existing ingress limit remains unchanged (6 messages per second). Use a
// conservative client receipt window to avoid an ordinary heartbeat crowding
// out either half of the pair after a busy frame. This is not authority.
export const CURB_SEND_WINDOW_MS=1100;
export const CURB_LOCAL_QUEUE_MS=1800;
export function makeCurbClaimBudget(){
 let recent=[];
 const prune=now=>{recent=recent.filter(t=>now-t<CURB_SEND_WINDOW_MS);};
 return {
  reset(){recent=[];},
  allows(count,now){prune(now);return recent.length+count<=6;},
  note(now){prune(now);recent.push(now);if(recent.length>6)recent.shift();}
 };
}

// A rejected local admission has not touched the wire. Retain the single
// native Use action until the budget permits it, then submit exactly once.
export function submitCurbClaim(pending,send,now){
 if(!pending||pending.leaving||pending.submitted!==null)return false;
 if(send(pending.op,pending.car.publicId)!==true)return false;
 pending.submitted=now;return true;
}

// Only an entirely unsent claim can await local transport capacity. The
// visible game controller supplies its current actual ground/target/mode
// checks; identity of the socket, session, room and intent cannot drift.
export function queuedCurbClaimStatus(pending,ctx,now){
 if(!pending||pending.submitted!==null||pending.leaving||!ctx||!pending.socket||pending.socket!==ctx.socket||pending.session!==ctx.session||pending.room!==ctx.room||ctx.room!=='xrpl'||!Number.isInteger(pending.layoutV)||pending.layoutV!==ctx.layoutV||
   ctx.visible!==true||ctx.online!==true||ctx.accessible!==true||ctx.ground!==true||ctx.target!==true||ctx.wanted!==true||ctx.movement!==false||!Number.isFinite(now)||!Number.isFinite(pending.requested)||now<pending.requested)return 'cancel';
 return now-pending.requested>CURB_LOCAL_QUEUE_MS?'expired':'ready';
}

// A render pause must not by itself drop a legitimately occupied, foreground
// public curb seat. This permits only a normal truthful pose heartbeat; it
// never grants/extends a server lease or retries a claim. The existing
// server inactivity expiry remains authoritative.
export function curbDriveHeartbeatReady(ctx,now){
 if(!ctx||ctx.visible!==true||ctx.online!==true||ctx.socketReady!==true||
   ctx.accessible!==true||ctx.wanted!==true||ctx.room!=='xrpl'||ctx.budget!==true||
   !Number.isSafeInteger(ctx.self)||ctx.self<=0||typeof ctx.id!=='string'||!ctx.id||
   !Array.isArray(ctx.pose)||ctx.pose.length!==3||!ctx.pose.every(Number.isFinite)||
   !Number.isFinite(now)||!Number.isFinite(ctx.lastSend)||ctx.lastSend<=0||
   now-ctx.lastSend<1000||now-ctx.lastSend>=3500)return false;
 const s=ctx.snapshot;
 if(!s||s.enabled!==true||s.seatReady!==true||s.seatAwaitWelcome===true||s.self!==ctx.self||
   !Number.isFinite(s.receivedAt)||now<s.receivedAt||now-s.receivedAt>2500||
   !Array.isArray(s.rows))return false;
 // Exact public car and existing accepted owner, not mere local prediction.
 const rows=s.rows.filter(row=>Array.isArray(row)&&row[0]===ctx.id);
 const row=rows[0];return rows.length===1&&[6,7].includes(row.length)&&row[1]===ctx.self&&row[5]===1&&row.slice(2,5).every(Number.isFinite);
}
