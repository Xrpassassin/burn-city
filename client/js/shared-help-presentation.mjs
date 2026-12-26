// A small visual-only bridge for the real shared helper's return. A slow
// browser may consume several WebSocket snapshots before one citizen tick:
// the authoritative endpoint is already idle while the visible body is
// still walking home. Keep that genuine return activity until this existing
// bounded movement reaches the actual endpoint. No pose/goal/authority is
// changed, and no historical row is substituted for the current room row.
import {sharedSocialPair,sharedResidentRow} from './citizens-core.mjs';
const MAX_AGE_MS=1800;
const EPS=.04;
export function makeSharedHelpPresentation(){
  let lastRevision=0,lastKey=null,check=null,returning=null,endpoint=null,seenSeq=0;
  function clear(){check=returning=endpoint=null;seenSeq=0;}
  function reset(){clear();lastRevision=0;lastKey=null;}
  function offer(rows,now,{enabled=false,welcome=false}={}){
    if(welcome)reset();
    const pair=enabled&&sharedSocialPair(rows),h=pair?.[0],d=sharedResidentRow(rows,'dex');
    if(!h||!d||!Number.isSafeInteger(h[6])||!Number.isFinite(now)||d[1]!==4||d[2]!==0||d[3]<54||d[3]>57.5){reset();return;}
    const revision=h[6],phase=h[9],key=JSON.stringify(h);
    if(revision<lastRevision||(revision===lastRevision&&lastKey!==key)){clear();return;}
    lastRevision=revision;lastKey=key;
    if(phase==='help-check'){
      if(check?.seq!==h[10]){clear();check={seq:h[10],revision,stage:h[8]};}
      return;
    }
    if(phase==='help-return'){
      if(!check||h[10]!==check.seq||h[8]!==check.stage||revision<=check.revision||endpoint||h[1]<5.8||h[1]>8.5){clear();return;}
      if(d[7]!=='normal'){if(d[7]!=='reassured'||d[8]!==check.seq)clear();return;}
      if(h[5]!==1)return;
      if(!returning||revision>returning.row[6])returning={row:h.slice(),receivedAt:now};
      return;
    }
    if(phase==='help-approach'||phase==='meeting'||phase==='defer'||phase==='approach'){clear();return;}
    if(!returning||d[7]!=='normal'||h[8]!==check?.stage||h[1]<returning.row[1]||h[1]>8.5||
       revision<=returning.row[6]||(now<returning.receivedAt||now-returning.receivedAt>MAX_AGE_MS)){clear();return;}
    // First genuine ordinary endpoint receipt after returning; no fabricated
    // route or endpoint, and no continuation if a new incident supersedes it.
    if(!endpoint)endpoint=h.slice();
    if(h[1]<endpoint[1]-EPS)clear();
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
  return {offer,activity,reset};
}
export const sharedHelpPresentation=makeSharedHelpPresentation();
