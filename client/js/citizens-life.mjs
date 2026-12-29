// Near-LOD "life layer" for City citizens, applied after the Walk/Idle clips each frame:
//  * head (neck 40 %, head 60 %) turns toward a player within a few metres in front of them;
//  * idle habits once someone has stood still for a second: look around, read the phone, check the watch,
//    or shift their weight. Each person keeps one habit (a.habit), with their own timing.
// Rotations are about world axes (up, and the person's own right-hand axis), so they work on every scan's rig
// regardless of its bone rolls. The phone and watch use the left arm, which no scan holds anything in.
import { wrap } from './citizens-motion.mjs';
import { stepNpcAffect } from './npc-affect.mjs';

// Presentation only: one brief acknowledgement for each accepted shared
// witness sequence, without a replay when a server snapshot is repeated.
const smoothStep=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
export function stepSharedWitnessGesture(actor,state,seq,dt) {
  const elapsed=Number.isFinite(dt)?Math.max(0,Math.min(.8,dt)):0;
  const accepted=state==='observing'&&Number.isInteger(seq)&&seq>0;
  if(accepted&&actor.sharedWitnessSeq!==seq){actor.sharedWitnessSeq=seq;actor.sharedWitnessAge=0;}
  if(accepted)actor.sharedWitnessAge=Math.min(4,(actor.sharedWitnessAge||0)+elapsed);
  const age=actor.sharedWitnessAge||0;
  const goal=accepted?smoothStep(.05,.55,age)*(1-smoothStep(2.1,3.6,age)):0;
  actor.sharedWitnessW=(actor.sharedWitnessW||0)+(goal-(actor.sharedWitnessW||0))*(1-Math.exp(-7*elapsed));
  if(actor.sharedWitnessW<.001&&!goal)actor.sharedWitnessW=0;
  return actor.sharedWitnessW;
}
export function clearSharedWitnessGesture(actor) {
  // Hide/reset a detached rig; preserve event identity so a same-row
  // reconnect or LOD reassignment cannot replay the one-shot gesture.
  actor.sharedWitnessW=0;actor.sharedWitnessAge=4;
}

export function makeLifeLayer(THREE) {
  const qa = new THREE.Quaternion(), qp = new THREE.Quaternion(), qi = new THREE.Quaternion(), right = new THREE.Vector3(), fwd = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const ease = (cur, to, k, dt) => (cur || 0) + (to - (cur || 0)) * (1 - Math.exp(-k * dt));
  // three's mixer skips re-writing a bone whose clip value did not change (a static idle pose), so every bone we
  // touch is restored to its clip value before the next mixer.update; otherwise the offsets would accumulate.
  let saved = null;
  function turn(b, axis, ang) {
    if (!b || !b.parent || Math.abs(ang) < 1e-4) return;
    if (!saved.has(b)) saved.set(b, b.quaternion.clone());
    b.parent.getWorldQuaternion(qp); qa.setFromAxisAngle(axis, ang);
    // local delta = parent⁻¹ · worldRotation · parent
    b.quaternion.premultiply(qi.copy(qp).invert().multiply(qa).multiply(qp));
  }
  function restore(s) {
    if (s.saved) for (const [b, q] of s.saved) b.quaternion.copy(q);
    if (s.saved) s.saved.clear();
  }
  function lifeLayer(s, a, dt, now, P, affectNow = null) {
    saved = s.saved || (s.saved = new Map());
    const B = s.bones, t = now / 1000 + a.pace * 37;
    a.idleW = ease(a.idleW, a.still > 1 ? 1 : 0, 2.5, dt);
    const yaw = a.chatYaw ?? a.yaw;
    // Shared reaction/meeting and native chat poses own the rig first. Blend
    // background affect away while they are active; no double arm gestures.
    const crowdPose=a.crowdPanicPose;
    const crowdReact=(crowdPose?.hurry||0)+(crowdPose?.flinch||0)>.01;
    const primary=crowdReact||a.sharedSocialMeeting||a.scuffling||(a.chatW||0)>.01||(a.sharedReactionW||0)>.01||(a.sharedDutyW||0)>.01||(a.sharedIncidentW||0)>.01||(a.sharedObserveW||0)>.01||(a.sharedSupportW||0)>.01||(a.sharedWitnessW||0)>.01;
    const affect=stepNpcAffect(a,affectNow,dt,!primary)?.values;
    if(a.sharedSocialMeeting){
      // The two server-owned residents face each other at the checked
      // meeting spots. Subtle local cosmetic nods, not client-side dialogue
      // or a fabricated memory event; preserve the authored idle rig/feet.
      s.root.updateMatrixWorld(true);
      right.set(-Math.cos(yaw),0,Math.sin(yaw));
      const nod=.10*Math.pow(Math.max(0,Math.sin(t*1.1+(a.sharedSocialId==='resident-19'?0:Math.PI))),4);
      turn(B.neck,right,-nod*.4);turn(B.head,right,-nod*.6);
      return;
    }
    let look = 0, pitch = 0;
    const attention = P || (a.socialFocus && now < a.socialUntil ? a.socialFocus : null);
    if (attention) {
      const dx = attention.x - a.x, dz = attention.z - a.z, d = Math.hypot(dx, dz), rel = wrap(Math.atan2(dx, dz) - yaw);
      if (d < 7 * a.curious + 1.5 && Math.abs(rel) < 1.9) look = Math.max(-1.05, Math.min(1.05, rel));
    }
    const duty=Math.max(0,Math.min(1,a.sharedDutyW||0));
    if(duty>.01){
      // A noncombat check-in: officer faces the citizen on the server's
      // accepted row, hand to chest and a small concerned head dip. Existing
      // scanned rig; no extra model, armature, audio or movement inference.
      s.root.updateMatrixWorld(true);
      right.set(-Math.cos(a.yaw),0,Math.sin(a.yaw));
      turn(B.neck,right,-.12*duty);turn(B.head,right,-.10*duty);
      if(s.protectedArm!=='L'){turn(B.upperarmL,right,.55*duty);turn(B.forearmL,right,1.05*duty);}
      return;
    }
    const incident=Math.max(0,Math.min(1,a.sharedIncidentW||0));
    if(incident>.01){
      // A short relaxed scene check / nod. Keep both hands in authored idle;
      // no equipment, pursuit, or additional gesture event is introduced.
      s.root.updateMatrixWorld(true);right.set(-Math.cos(a.yaw),0,Math.sin(a.yaw));
      turn(B.neck,right,-.12*incident);turn(B.head,right,-.075*incident);return;
    }
    const recoil=Math.max(0,Math.min(1,a.sharedReactionW||0));
    if(recoil>.01){
      // Shared event poses blend in and out over the authored idle rig. Keep
      // feet on the authoritative route and never move the citizen for effect.
      s.root.updateMatrixWorld(true);
      right.set(-Math.cos(a.yaw),0,Math.sin(a.yaw));
      turn(B.neck,right,.16*recoil);turn(B.head,right,.1*recoil);
      if(s.protectedArm!=='L'){turn(B.upperarmL,right,.65*recoil);turn(B.forearmL,right,.95*recoil);}
      if(s.protectedArm!=='R'){turn(B.upperarmR,right,.65*recoil);turn(B.forearmR,right,.95*recoil);}
      return;
    }
    const support=Math.max(0,Math.min(1,a.sharedSupportW||0));
    if(support>.01){
      // Small appreciative bow toward the server-verified visitor's actual
      // position. Existing rig and route, no new dialogue or invented actor.
      s.root.updateMatrixWorld(true);right.set(-Math.cos(a.yaw),0,Math.sin(a.yaw));
      turn(B.neck,right,-.16*support);turn(B.head,right,-.09*support);return;
    }
    const observing=Math.max(0,Math.min(1,a.sharedObserveW||0));
    const witnessGesture=Math.max(0,Math.min(1,a.sharedWitnessW||0));
    if(observing>.01||witnessGesture>.01){
      // The accepted witness faces the checked disturbance, briefly raises
      // the free forearm as a concerned acknowledgement, then settles while
      // continuing to watch. Never point at the local viewer or create an
      // event. No pose changes to legs, root, or occupied hands.
      s.root.updateMatrixWorld(true);
      right.set(-Math.cos(a.yaw),0,Math.sin(a.yaw));
      turn(B.neck,right,.12*observing);turn(B.head,right,.07*observing);
      if(s.protectedArm!=='L'&&!s.handsBusy){
        turn(B.upperarmL,right,.38*witnessGesture);
        turn(B.forearmL,right,.63*witnessGesture);
      }
      return;
    }
    if (a.scuffling) {
      s.root.updateMatrixWorld(true);
      right.set(-Math.cos(yaw), 0, Math.sin(yaw));
      const sway = Math.sin(t * 7) * .22;
      if (s.protectedArm !== 'L') { turn(B.upperarmL, right, .65 + sway); turn(B.forearmL, right, .7); }
      if (s.protectedArm !== 'R') { turn(B.upperarmR, right, .65 - sway); turn(B.forearmR, right, .7); }
      return;
    }
    const crowdChatFade=(1-Math.max(0,Math.min(1,a.chatW||0)))**2;
    if(crowdReact&&crowdChatFade>.001){
      // Existing rig only; brief protective forearms on a real burst,
      // then an ordinary hurried gait. Keep keys/occupied hands intact.
      s.root.updateMatrixWorld(true);right.set(-Math.cos(yaw),0,Math.sin(yaw));
      const flinch=crowdPose.flinch*crowdChatFade,hurry=crowdPose.hurry*crowdChatFade;
      a.look=ease(a.look,0,8,dt);a.pitch=ease(a.pitch,0,8,dt);
      turn(B.neck,right,.09*flinch-.06*hurry);turn(B.head,right,.08*flinch-.045*hurry);
      if(!s.handsBusy){
        if(s.protectedArm!=='L'){turn(B.upperarmL,right,.43*flinch);turn(B.forearmL,right,.76*flinch+.12*hurry);}
        if(s.protectedArm!=='R'){turn(B.upperarmR,right,.43*flinch);turn(B.forearmR,right,.76*flinch+.12*hurry);}
      }
      return;
    }
    const w = a.idleW * (1 - (a.chatW || 0))*(1-(affect?.[5]||0)), h = a.habit;
    const glance = h === 2 ? w * Math.max(0, Math.min(1, (Math.sin(t * .6) - .45) * 6)) : 0;
    if (!look && w > .01) {
      if (h === 0) look = .6 * Math.sin(t * .45) * Math.min(1, Math.max(0, Math.sin(t * .17) * 1.6)) * w;   // looking around
      if (h === 1) pitch = .45 * w;                                                                         // reading the phone
      if (h === 2) pitch = .32 * glance;                                                                    // watch glance
    }
    a.look = ease(a.look, look, 3, dt); a.pitch = ease(a.pitch, pitch, 3, dt);
    s.root.updateMatrixWorld(true);
    right.set(-Math.cos(yaw), 0, Math.sin(yaw)); fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    turn(B.neck, Y, a.look * .4); turn(B.head, Y, a.look * .6);
    // about the right-hand axis: a negative angle tips the head down, a positive one swings a hanging arm forward
    // Keep the short conversational nod on the head/neck only, after the
    // authored clip and ordinary attention. The life-layer restore prevents
    // accumulation and protects reused model slots.
    const nodPitch = a.pitch + (a.chatNod || 0);
    if (nodPitch > 1e-3) { turn(B.neck, right, -nodPitch * .4); turn(B.head, right, -nodPitch * .6); }
    if(!primary&&affect&&affect[5]>.001){
      const [chest,head,scan,upper,fore]=affect;
      const phase=t*.9+a.habit;
      // Chest is an ancestor of both arms. Preserve pocket/keys anchors
      // by skipping its rotation on the protected rigs.
      if(!s.handsBusy&&!s.protectedArm)turn(B.chest,right,chest);
      turn(B.neck,right,head*.4);turn(B.head,right,head*.6);
      const glance=scan*Math.sin(phase);turn(B.neck,Y,glance*.4);turn(B.head,Y,glance*.6);
      if(!s.handsBusy&&s.protectedArm!=='L'){
        const rest=1-Math.min(.8,a.walkWeight||0);
        turn(B.upperarmL,right,upper*rest);turn(B.forearmL,right,fore*rest);
      }
    }
    if (w > .01) {
      const arm = h === 1 ? w : glance;
      if (arm > .01 && !s.handsBusy && s.protectedArm !== 'L') { turn(B.upperarmL, right, .4 * arm); turn(B.forearmL, right, 1.3 * arm); }
      if (h === 3) turn(B.hips, fwd, .045 * Math.sin(t * .35) * w);                                       // weight shift
    }
  }
  lifeLayer.restore = restore;
  return lifeLayer;
}
