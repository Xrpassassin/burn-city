import test from 'node:test';
import A from 'node:assert/strict';
import {makeCurbConfirmation,CURB_CONFIRM_MS} from './city-curb-confirm.mjs';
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
