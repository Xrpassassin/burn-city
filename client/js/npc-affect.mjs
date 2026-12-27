// Cosmetic individual affect from accepted shared AION memories. Never learns,
// navigates, speaks, alters authority or creates an episode. Only near rigs
// sample at most 16 stored memories, once per second or on a changed revision.
const MIN=60_000, MAX=16, WINDOW=20*MIN;
const weights=Object.freeze({danger:34,blocked:14,help:-14,social:-9,music:-7,greeting:-3,visit:-2,work:0});
const unit=(x,f=.5)=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):f;
const neutral=Object.freeze({stress:0,affect:'calm'});
export function deriveNpcAffect(mind,now){
 if(!mind?._shared||!mind.profile||!Array.isArray(mind.episodes)||!Number.isSafeInteger(now)||now<0)return neutral;
 const courage=unit(mind.profile.courage),patience=unit(mind.profile.patience);
 let stress=0,positive=0;
 for(let i=Math.max(0,mind.episodes.length-MAX);i<mind.episodes.length;i++){
  const e=mind.episodes[i];
  if(!e||!Object.hasOwn(weights,e.kind)||!Number.isSafeInteger(e.at)||e.at<0||e.at>now||now-e.at>WINDOW)continue;
  const decay=Math.pow(.5,(now-e.at)/(5*MIN)),w=weights[e.kind];
  stress+=w*decay*(w>0?1.25-.5*(e.kind==='danger'?courage:patience):1);
  if(w<0&&['help','social','music','greeting'].includes(e.kind))positive+=-w*decay;
 }
 stress=Math.max(0,Math.min(100,Math.round(stress)));
 const affect=stress>=60?(courage>.65?(patience<.35?'angry':'focused'):'frightened'):stress>=25?'uneasy':positive>=8&&stress<15?'content':'calm';
 return {stress,affect};
}
// Chest and head pitch, scanning, free upper/forearm. No hips or leg
// rotations; modest amplitudes even on unusually rolled scanned rigs.
const poses=Object.freeze({
 calm:[0,0,0,0,0,0], content:[.04,-.035,.025,.08,.10,1],
 uneasy:[-.045,.065,.11,.115,.19,1], frightened:[.09,.14,.03,.25,.41,1],
 focused:[0,-.09,.055,.035,.07,1], angry:[-.08,-.09,.015,.075,.18,1]
});
export function resetNpcAffect(actor){delete actor.affectVisual;}
export function stepNpcAffect(actor,now,dt,eligible){
 const shared=Number.isSafeInteger(now)&&now>=0&&actor.mind?._shared===true;
 if(!shared&&!actor.affectVisual)return null;
 let v=actor.affectVisual;
 if(!v){v=actor.affectVisual={sample:neutral,next:0,mind:null,revision:-1,values:[0,0,0,0,0,0]};}
 if(!shared){v.sample=neutral;v.mind=null;v.next=0;}
 else if(v.mind!==actor.mind||v.revision!==actor.mind.revision||now>=v.next||now<v.next-1000){
  v.sample=deriveNpcAffect(actor.mind,now);v.next=now+1000;v.revision=actor.mind.revision;v.mind=actor.mind;
 }
 const goal=poses[eligible&&shared?v.sample.affect:'calm'];
 const k=1-Math.exp(-4*Math.min(.2,Math.max(0,Number.isFinite(dt)?dt:0)));
 for(let i=0;i<v.values.length;i++){
  const n=v.values[i]+(goal[i]-v.values[i])*k;v.values[i]=!goal[i]&&Math.abs(n)<.0005?0:n;
 }
 if(!shared&&v.values.every(x=>x===0)){resetNpcAffect(actor);return null;}
 return v;
}

// Chat pose owns the rig during a conversation. Surface only a current,
// accepted shared affect sample of that same visible actor; no new inference,
// timers, conversations, events or exposure of numeric stress.
const chatAffectLabels=Object.freeze({uneasy:'Mood: Uneasy',frightened:'Mood: Frightened',focused:'Mood: Focused',angry:'Mood: Angry',content:'Mood: Content'});
export function npcAffectChatLabel(actor){
 const m=actor?.mind,v=actor?.affectVisual,a=v?.sample?.affect;
 if(actor?.authorityBound!==true||actor.hidden||actor.slot?.root?.visible!==true||m?._shared!==true||v?.mind!==m||v.revision!==m.revision||!Object.hasOwn(chatAffectLabels,a))return '';
 return chatAffectLabels[a];
}
