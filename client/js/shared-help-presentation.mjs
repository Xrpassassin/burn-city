// Small visual-only bridges for the real shared helper's approach and return. A slow
// browser may consume several WebSocket snapshots before one citizen tick:
// the authoritative endpoint may already be checking or idle while the
// visible body is still walking toward Dex or home. Keep only the genuine
// received activity while bounded movement reaches its endpoint. No pose/goal/authority is
// changed, and no historical row is substituted for the current room row.
import {sharedSocialPair,sharedResidentRow} from './citizens-core.mjs';
const MAX_AGE_MS=1800;
const EPS=.04;
export function makeSharedHelpPresentation(){
  let lastRevision=0,lastKey=null,lastCheckedSeq=0,directSeq=0,approaching=null,check=null,returning=null,endpoint=null,seenSeq=0;
  function clear(){approaching=check=returning=endpoint=null;seenSeq=0;}
  function reset(){clear();lastRevision=lastCheckedSeq=directSeq=0;lastKey=null;}
  function sameHelpTarget(d,h,source){
    // The server publishes the arrival/check and the resulting reassurance
    // separately. The exact still-startled source target may accompany the
    // first accepted check; only a same-event reassurance may replace it.
    return (d[7]==='startled'&&source?.target===JSON.stringify(d))||
      (d[7]==='reassured'&&d[8]===h[10]&&d[9]==='npc-help'&&d[10]===h[0]);
  }
  function offer(rows,now,{enabled=false,welcome=false}={}){
    if(welcome)reset();
    const pair=enabled&&sharedSocialPair(rows),h=pair?.[0],d=sharedResidentRow(rows,'dex');
    if(!h||!d||!Number.isSafeInteger(h[6])||!Number.isFinite(now)||d[1]!==4||d[2]!==0||d[3]<54||d[3]>57.5){reset();return;}
    const revision=h[6],phase=h[9],key=JSON.stringify(h);
    if(revision<lastRevision||(revision===lastRevision&&lastKey!==key)){clear();return;}
    lastRevision=revision;lastKey=key;
    if(phase==='help-approach'){
      const prior=approaching;clear();
      // Only a genuine moving approach to the actually startled Dex may
      // survive a coalesced display frame. Repeated unchanged revisions
      // cannot refresh its age or re-arm a conflicting direction.
      if(h[10]<=lastCheckedSeq||d[7]!=='startled'||d[3]>55||h[5]!==1||Math.sin(h[4])>-.99||h[1]<=5.8||h[1]>8.5)return;
      if(prior?.row[10]===h[10]){
        if(h[8]!==prior.row[8]||h[12]!==prior.row[12]||h[1]>prior.row[1]||revision<prior.row[6])return;
        if(revision===prior.row[6]){approaching=prior;return;}
      }
      approaching={row:h.slice(),target:JSON.stringify(d),receivedAt:now};
      return;
    }
    if(phase==='help-check'){
      lastCheckedSeq=Math.max(lastCheckedSeq,h[10]);
      if(check?.seq!==h[10]){
        const prior=approaching;clear();check={seq:h[10],revision,stage:h[8]};
        if(prior&&prior.row[10]===h[10]&&prior.row[8]===h[8]&&prior.row[12]===h[12]&&
           revision>prior.row[6]&&sameHelpTarget(d,h,prior)&&
           now>=prior.receivedAt&&now-prior.receivedAt<=MAX_AGE_MS)approaching=prior;
      }
      // A later contradictory target receipt must not keep the label alive.
      if(!sameHelpTarget(d,h,approaching))approaching=null;
      return;
    }
    if(phase==='help-return'){
      approaching=null;
      if(!check||h[10]!==check.seq||h[8]!==check.stage||revision<=check.revision||endpoint||h[1]<5.8||h[1]>8.5){clear();return;}
      if(d[7]!=='normal'){if(d[7]!=='reassured'||d[8]!==check.seq)clear();return;}
      if(h[5]!==1)return;
      if(!returning||revision>returning.row[6])returning={row:h.slice(),receivedAt:now};
      return;
    }
    if(phase==='meeting'||phase==='defer'||phase==='approach'){clear();return;}
    if(!returning||d[7]!=='normal'||h[8]!==check?.stage||h[1]<returning.row[1]||h[1]>8.5||
       revision<=returning.row[6]||(now<returning.receivedAt||now-returning.receivedAt>MAX_AGE_MS)){clear();return;}
    // First genuine ordinary endpoint receipt after returning; no fabricated
    // route or endpoint, and no continuation if a new incident supersedes it.
    if(!endpoint)endpoint=h.slice();
    if(h[1]<endpoint[1]-EPS)clear();
  }
  function approachActivity(row,oldX,newX,now){
    if(!row||!Number.isFinite(now)||!Number.isFinite(oldX)||!Number.isFinite(newX)){reset();return null;}
    if(row[0]!=='resident-19'||row[6]!==lastRevision||JSON.stringify(row)!==lastKey)return null;
    if(row[9]==='help-approach'&&approaching?.row[10]===row[10]&&newX<oldX-.001){directSeq=row[10];return null;}
    if(directSeq===row[10]||row[9]!=='help-check'||!approaching||check?.seq!==row[10]||row[6]<=approaching.row[6]||
       row[8]!==approaching.row[8]||row[12]!==approaching.row[12]||
       now<approaching.receivedAt||now-approaching.receivedAt>MAX_AGE_MS||
       oldX<=row[1]+EPS||oldX>8.5||newX>=oldX-.001||newX<row[1]-.001)return null;
    // The latest check receipt remains authoritative. On the actual
    // inward gait frame, even if we just reached 5.8, show the real approach
    // activity that the body was completing. No historical pose replay.
    return {revision:approaching.row[6],seq:approaching.row[10]};
  }
  function activity(row,oldX,newX,now){
    if(!row||!Number.isFinite(now)||!Number.isFinite(oldX)||!Number.isFinite(newX)){reset();return null;}
    if(row[0]!=='resident-19'||row[6]!==lastRevision||JSON.stringify(row)!==lastKey)return null;
    if(row[9]==='help-check'&&check?.seq===row[10]&&Math.abs(newX-row[1])<.12){seenSeq=row[10];return null;}
    if(row[9]==='help-return')return {revision:row[6],seq:row[10]};
    if(!returning||!endpoint||seenSeq!==returning.row[10]||row[6]<endpoint[6]||
       !['idle','walking'].includes(row[9])||row[8]!==check?.stage||row[1]<endpoint[1]-EPS||
       (now<returning.receivedAt||now-returning.receivedAt>MAX_AGE_MS)||oldX>=endpoint[1]-EPS||newX<=oldX+.001){return null;}
    // Label the actual gait just completed; if this frame settles at the
    // endpoint, the next frame naturally falls back to ordinary activity.
    return {revision:returning.row[6],seq:returning.row[10]};
  }
  return {offer,activity,approachActivity,reset};
}
export const sharedHelpPresentation=makeSharedHelpPresentation();
