import test from 'node:test';
import A from 'node:assert/strict';
import {makeCurbConfirmation,CURB_CONFIRM_MS,makeCurbClaimBudget,submitCurbClaim,queuedCurbClaimStatus,CURB_LOCAL_QUEUE_MS} from './city-curb-confirm.mjs';
const here={id:'curb-27',session:17,room:'xrpl',x:0,y:0,z:1};
test('first actual prompt starts the 3.9s window, not the initial native action or getter',()=>{
 const c=makeCurbConfirmation();
 c.begin(here);
 A.equal(c.expects(here,1000),true);
 A.equal(c.confirm(here,2000),false,'a second press before visible confirmation is never consent');
 A.equal(c.present(here,4100),true,'render delay does not spend the player window');
 A.equal(c.present(here,5000),true,'ordinary prompt refresh cannot extend the window');
 A.equal(c.confirm(here,4100+CURB_CONFIRM_MS-1),true);
 A.equal(c.confirm(here,4100+CURB_CONFIRM_MS-1),false,'consent is single-use');
});
test('original visible duration is unchanged, with no refresh extension',()=>{
 const c=makeCurbConfirmation();
 c.begin(here);c.present(here,2300);
 c.present(here,6199);
 A.equal(c.confirm(here,6200),false);
 A.equal(c.pending,false);
});
test('different target/session/room, movement, lost prompt or modal/background clear consent',()=>{
 for(const ctx of [{...here,id:'curb-28'},{...here,session:18},{...here,room:'sui'},{...here,x:.2},null]){
  const c=makeCurbConfirmation();
  c.begin(here);c.present(here,100);
  A.equal(c.expects(ctx,200),false);
  A.equal(c.confirm(here,300),false,'returning to same curb cannot restore stale consent');
 }
 const c=makeCurbConfirmation();
 c.begin(here);c.clear();
 A.equal(c.present(here,100),false,'explicit visibility/mode cancellation also invalidates pre-render arm');
});


test('exact native active curb trace waits for two slots, preserving one untouched pair and not resending',()=>{
 const b=makeCurbClaimBudget();for(const t of [0,351.950,366.278,366.335,800.172])b.note(t);
 const wire=[],pending={op:'claim-active',car:{publicId:'curb-21'},submitted:null};
 const attempt=now=>submitCurbClaim(pending,(op,id)=>{if(!b.allows(2,now))return false;b.note(now);wire.push({t:'p',md:'w'});b.note(now);wire.push({t:'cv',op,id});return true},now);
 A.equal(attempt(809.848),false);A.equal(pending.submitted,null);A.deepEqual(wire,[]);
 A.equal(b.allows(3,809.848),false,'noncritical pose cannot take reserved pair');
 A.equal(attempt(1101),true);A.equal(pending.submitted,1101);A.deepEqual(wire,[{t:'p',md:'w'},{t:'cv',op:'claim-active',id:'curb-21'}]);
 A.equal(attempt(2000),false,'submitted intent never repeats');
});
test('single unsent intent cancels on any stale mode, socket, target, ground, movement or leave',()=>{
 const socket={},pending={socket,session:7,room:'xrpl',layoutV:1773016600,requested:100,submitted:null};
 const ctx={socket,session:7,room:'xrpl',layoutV:1773016600,visible:true,online:true,accessible:true,ground:true,target:true,wanted:true,movement:false};
 A.equal(queuedCurbClaimStatus(pending,ctx,110), 'ready');
 for(const [k,v] of Object.entries({socket:{},session:8,room:'solana',layoutV:1773016601,visible:false,online:false,accessible:false,ground:false,target:false,wanted:false,movement:true}))A.equal(queuedCurbClaimStatus(pending,{...ctx,[k]:v},110),'cancel',k);
 A.equal(queuedCurbClaimStatus({...pending,leaving:true},ctx,110),'cancel');
 A.equal(queuedCurbClaimStatus({...pending,submitted:100},ctx,110),'cancel');
 A.equal(queuedCurbClaimStatus(pending,ctx,100+CURB_LOCAL_QUEUE_MS+1),'expired');
 let calls=0;A.equal(submitCurbClaim({...pending,leaving:true},()=>{calls++;return true},2000),false);A.equal(calls,0,'no delayed auto-claim after cancel');
 const b=makeCurbClaimBudget();for(const t of [10,20,30,40,50,60])b.note(t);A.equal(b.allows(2,70),false);b.reset();A.equal(b.allows(2,70),true,'new connection does not inherit old accounting');
});

test('foreground public pose heartbeat needs real current owner, live socket, budget and recent truthful pose',async()=>{
 const {curbDriveHeartbeatReady}=await import('./city-curb-confirm.mjs');
 const ctx={visible:true,online:true,socketReady:true,accessible:true,wanted:true,room:'xrpl',budget:true,self:14,id:'curb-21',pose:[217.47,10.89,-.25],lastSend:32016,
 snapshot:{enabled:true,seatReady:true,seatAwaitWelcome:false,self:14,receivedAt:32021,rows:[['curb-21',14,217.47,10.89,-.25,1]]}};
 A.equal(curbDriveHeartbeatReady(ctx,33016),true,'one ordinary stationary pose due while lease still owned');
 A.equal(curbDriveHeartbeatReady(ctx,33015),false,'normal heartbeat cadence unchanged');
 A.equal(curbDriveHeartbeatReady(ctx,35516),false,'never renew a locally expired gap');
 for(const [k,v] of Object.entries({visible:false,online:false,socketReady:false,accessible:false,wanted:false,room:'solana',budget:false,self:0,id:null,pose:[NaN,0,0],lastSend:0}))A.equal(curbDriveHeartbeatReady({...ctx,[k]:v},33016),false,k);
 for(const [k,v] of Object.entries({enabled:false,seatReady:false,seatAwaitWelcome:true,self:15,receivedAt:30000,rows:[['curb-21',0,217.47,10.89,-.25,1]]}))A.equal(curbDriveHeartbeatReady({...ctx,snapshot:{...ctx.snapshot,[k]:v}},33016),false,k);
 A.equal(curbDriveHeartbeatReady({...ctx,snapshot:{...ctx.snapshot,rows:[['curb-27',14,217.47,10.89,-.25,1]]}},33016),false,'different occupied identity is not renewal');
 A.equal(curbDriveHeartbeatReady({...ctx,snapshot:{...ctx.snapshot,rows:[['curb-21',14,NaN,10.89,-.25,1]]}},33016),false,'invalid shared pose fails closed');
 A.equal(curbDriveHeartbeatReady({...ctx,snapshot:{...ctx.snapshot,rows:[...ctx.snapshot.rows,...ctx.snapshot.rows]}},33016),false,'ambiguous duplicate lease fails closed');
});
