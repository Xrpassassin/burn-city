import {mountMap} from './hole-map.mjs';
import * as THREE from 'three';
import {COURSE,CLUBS,createPractice,WINDS,readBest,saveBest,recommend,bearing,distance,clamp,SWING_DURATION,shotFeedback,greenRead,greenReadText} from './physics.mjs';
import {HOLES,FOUR_HOLES,FIVE_HOLES,SIX_HOLES,SEVEN_HOLES,EIGHT_HOLES,NINE_HOLES,modelFor} from './course.mjs';
import {createRound,readRoundBest,saveRoundBest} from './round.mjs';
import {makeScene} from './scene.mjs';
import {makeGolfer} from './avatar.mjs';
import {commitCityReturn} from './return.mjs';
import {createSwingGesture,createTrackball} from './swing.mjs';
import {createFrameViewport} from './frame-viewport.mjs';
import {windReadout} from './wind-readout.mjs';
// The Lounge hosts free Earth practice in a scoped DOM. Standalone entry and
// street tickets keep their existing navigation path.
if(document.getElementById('roundFormat'))mountGolf(document);
export function mountGolf(root,leave){
const life=new AbortController(),{signal}=life;
try{
  startGolf(root,leave,signal);
  return ()=>life.abort();
}catch(error){
  life.abort();
  throw error;
}
}
function startGolf(root,leave,signal){
const on=(node,type,fn)=>node.addEventListener(type,fn,{signal});
const cleanup=fn=>signal.addEventListener('abort',fn,{once:true});
let raf,world,golfer;
cleanup(()=>{
  cancelAnimationFrame(raf);
  golfer?.dispose();
  world?.dispose();
});
const $=id=>root.getElementById(id), cityBase=new URL('../',location.href);
if(leave){
  $('return').textContent='← Lounge';
  $('return').href='#';
  on($('return'),'click',e=>{e.preventDefault();leave()});
  // Retain a full thumb target next to the longer return label.
  $('roundFormat').style.width='80px';
  for(const opt of $('roundFormat').options)opt.textContent=opt.textContent.replace(' (free)','');
}else{
$('return').href=cityBase.href;
on($('return'),'click',e=>{e.preventDefault();let url=cityBase.href;try{url=commitCityReturn(sessionStorage,cityBase.href,location.href)}catch{}location.assign(url)});
}
const canvas=$('course'), field=$('field');
let renderer;
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'low-power'});
  cleanup(()=>{renderer.dispose();renderer.forceContextLoss()});
  if(leave)on(canvas,'webglcontextlost',leave);
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
}catch{
  $('message').textContent='Golf needs WebGL. Your city position is saved; use City to return.';$('controls').querySelectorAll('input,button,select').forEach(e=>e.disabled=true);$('roundFormat').disabled=true;throw new Error('Golf WebGL unavailable');
}
const params=new URLSearchParams(leave?'swing=1&compact=1&courseart=1':location.search),debug=params.has('debug');
let round4=params.get('round')==='4',round5=params.get('round')==='5',round6=params.get('round')==='6',round7=params.get('round')==='7',round8=params.get('round')==='8',round9=params.get('round')==='9',roundPreview=params.get('round')==='1'||round4||round5||round6||round7||round8||round9;
const gesturePreview=params.get('swing')==='1'||roundPreview,greenReadEnabled=params.get('greenread')!=='0';
const compactPreview=gesturePreview&&(params.get('compact')==='1'||roundPreview&&params.get('compact')!=='0');
const artPreview=params.get('courseart')==='1'||roundPreview&&params.get('courseart')!=='0';
const cypressGrove=!params.has('cypressgrove')||params.get('cypressgrove')==='1';
let roundHoles=round9?NINE_HOLES:round8?EIGHT_HOLES:round7?SEVEN_HOLES:round6?SIX_HOLES:round5?FIVE_HOLES:round4?FOUR_HOLES:HOLES,roundOpts={extended:round4,five:round5,six:round6,seven:round7,eight:round8,nine:round9};
let round=0,activeRound=roundPreview?createRound(roundOpts):null;
const newPractice=()=>createPractice(gesturePreview?{wind:WINDS[round%WINDS.length]}:{});
let course=activeRound?.course??COURSE,model=modelFor(course),game=activeRound?.game??newPractice();
const format=$('roundFormat');
let currentFormat=round9?'9':round8?'8':round7?'7':round6?'6':round5?'5':round4?'4':roundPreview?'1':'0';
format.value=currentFormat;
function canChangeFormat(){
 const state=game.state,score=activeRound?.snapshot();
 return state.phase==='holed'&&(!score||score.complete)||state.phase==='ready'&&state.strokes===0&&(!score||score.holes.length===0);
}
on(format,'change',()=>{
 const choice=format.value;
 if(!canChangeFormat()||!['0','1','4','5','6','7','8','9'].includes(choice)||choice===currentFormat){format.value=currentFormat;return}
 if(leave){
   // Reset in place. Keep the canvas, rig, map and input bindings across formats.
   releaseGesture();
   currentFormat=choice;
   round4=choice==='4';round5=choice==='5';round6=choice==='6';round7=choice==='7';round8=choice==='8';round9=choice==='9';roundPreview=choice!=='0';
   roundHoles=round9?NINE_HOLES:round8?EIGHT_HOLES:round7?SEVEN_HOLES:round6?SIX_HOLES:round5?FIVE_HOLES:round4?FOUR_HOLES:HOLES;
   roundOpts={extended:round4,five:round5,six:round6,seven:round7,eight:round8,nine:round9};
   round=0;lastRoundAction=-Infinity;
   activeRound=roundPreview?createRound(roundOpts):null;
   setFormatLabels();
   switchRoundHole();
   return;
 }
 // Replace this golf history entry; retain the exact city-bound trip marker.
 // The owner's original City history entry and return ticket are never edited.
 const next=new URL(location.href);
 if(choice==='0')next.searchParams.delete('round');else next.searchParams.set('round',choice);
 location.replace(next.href);
});
world=makeScene({art:artPreview,course,cypressGrove});
golfer=makeGolfer(world.scene);
const camera=new THREE.PerspectiveCamera(58,1,.04,500);
let courseArt=debug?world.artSignature():null,cameraReset=false,lastRoundAction=-Infinity;
let lastPhase='',lastStrokes=-1,previousReady=false,last=performance.now(),renderCount=0,shotOrigin=null;
// Reuse the existing Best tile instead of adding a permanent course overlay.
const bestTile=$('best').parentElement,cardToggle=document.createElement('button');
cardToggle.type='button';cardToggle.id='roundCardToggle';cardToggle.textContent='Scorecard';
cardToggle.setAttribute('aria-controls','result');cardToggle.setAttribute('aria-expanded','false');
let scorecardOpen=false;
const cardHeader=root.querySelector('header'),cardStats=$('stats');
const cardLandscape=window.matchMedia('(max-height:500px) and (min-width:500px)');
function placeRoundCard(){
  if(!roundPreview||!cardToggle.parentNode)return;
  const next=compactPreview&&cardLandscape.matches?cardHeader:cardStats;
  if(cardToggle.parentNode===next)return;
  const focused=root.activeElement===cardToggle;
  next.append(cardToggle);
  if(focused)cardToggle.focus({preventScroll:true});
}
on(cardLandscape,'change',placeRoundCard);
on(cardToggle,'click',()=>{
  if(!roundPreview||game.state.phase!=='ready')return;
  scorecardOpen=!scorecardOpen;updateUI(true);
});
function setFormatLabels(){
  const classes=root.querySelector('body').classList;
  classes.toggle('golf-round',roundPreview);
  classes.toggle('golf-round-four',round4);
  classes.toggle('golf-round-five',round5);
  classes.toggle('golf-round-six',round6);
  classes.toggle('golf-round-seven',round7);
  classes.toggle('golf-round-eight',round8);
  classes.toggle('golf-round-nine',round9);
  scorecardOpen=false;
  if(roundPreview){
    if(!cardToggle.parentNode){bestTile.replaceWith(cardToggle);cardToggle.append(bestTile);}
    placeRoundCard();
    bestTile.firstChild.textContent='Best ';
  }else{
    if(cardToggle.parentNode){cardStats.append(bestTile);cardToggle.remove();}
    bestTile.firstChild.textContent='Best';
  }
  $('result').replaceChildren();
  $('result').setAttribute('role','status');
  if(!roundPreview){
    root.querySelector('header h1 span').textContent='Hole 1 · Par 3';
    $('course-label').textContent='EMBER LINKS · ORIGINAL COURSE';
    $('restart').textContent='Restart';
    $('restart').removeAttribute('aria-label');
  }
}
if(roundPreview||leave)setFormatLabels();
const $club=$('club'), $aim=$('aim'),$power=$('power'),$fineAim=$('fineAim'),$finePower=$('finePower');
let pad=null,ballControl=null,spinChoice=null,gesture=null,pointer=null,gestureMode=false,trackball=null,lastPoint=null;
function renderTrackball(){
  const ctx=ballControl?.getContext('2d');if(!ctx)return;
  const size=ballControl.width,c=size/2,r=c-3;
  ctx.clearRect(0,0,size,size);
  const shade=ctx.createRadialGradient(c-r*.36,c-r*.42,r*.06,c,c,r);
  shade.addColorStop(0,'#fffdf0');shade.addColorStop(.62,'#e4ebda');shade.addColorStop(1,'#778b83');
  ctx.beginPath();ctx.arc(c,c,r,0,Math.PI*2);ctx.fillStyle=shade;ctx.fill();
  for(const dot of trackball.visibleDots()){
    const x=c+dot.x*r,y=c+dot.y*r,q=1.4+dot.z*2;
    ctx.beginPath();ctx.ellipse(x,y,q,Math.max(.65,q*dot.z),0,0,Math.PI*2);
    ctx.fillStyle=dot.mark?'#b68035':'rgba(58,79,69,'+(.15+dot.z*.20)+')';ctx.fill();
  }
  ctx.beginPath();ctx.arc(c,c,r,0,Math.PI*2);ctx.strokeStyle='#d8dfcc';ctx.lineWidth=2;ctx.stroke();
}
function releaseGesture(){
  const activePointer=pointer;pointer=null;if(activePointer!==null&&ballControl?.hasPointerCapture(activePointer))ballControl.releasePointerCapture(activePointer);
  gesture?.reset();gesture=null;lastPoint=null;
  if(pad){pad.dataset.loaded='false';$('gestureHint').textContent=compactPreview?'Pull back, then flick.':'Pull back, then flick forward.';$('gesturePower').style.width='0%';}
}
function takeShot(aim,power,shape=0){
  const b=game.state.ball;
  if(game.start($club.value,bearing(b,course.pin)+aim,power,{spin:spinChoice?.value||'neutral',shape})){
    shotOrigin={x:b.x,z:b.z};updateUI(true);return true;
  }return false;
}
const windCue=document.createElement('div');windCue.id='windCue';windCue.setAttribute('role','img');windCue.hidden=!gesturePreview;
windCue.innerHTML='<span id="windLabel">Wind</span> <b id="windArrow" aria-hidden="true">↑</b> <strong id="windSpeed"></strong><strong id="greenRead" hidden></strong>';if(gesturePreview||greenReadEnabled)field.append(windCue);
if(gesturePreview){
  const form=$('controls'),row=document.createElement('div');row.className='swing-mode-row';
  row.innerHTML='<button type="button" id="swingMode" aria-pressed="true">Gesture swing</button><label>Landing spin<select id="spinMode" aria-label="Landing spin"><option value="neutral">Natural</option><option value="check">Check</option><option value="backspin">Backspin</option><option value="roll">Forward roll</option></select></label>';
  form.querySelector('.club').after(row);spinChoice=$('spinMode');
  pad=document.createElement('div');pad.id='swingPad';pad.dataset.loaded='false';
  pad.innerHTML='<div class="trackball-well"><canvas id="trackball" width="192" height="192" role="img" aria-label="Swing trackball. Drag back, then flick toward the target."></canvas></div><div class="trackball-feedback"><b class="trackball-title">↑ Follow through</b><p id="gestureHint">Pull back, then flick forward.</p><div class="swing-meter" aria-hidden="true"><b id="gesturePower"></b></div></div>';
  ballControl=pad.querySelector('#trackball');trackball=createTrackball();renderTrackball();
  form.querySelector('.precision').after(pad);gestureMode=true;form.classList.add('gesture-mode');
  const toggle=$('swingMode');
  function syncModeControl(){
    toggle.textContent=compactPreview?(gestureMode?'More':'Trackball'):(gestureMode?'Gesture swing':'Accessible controls');
    toggle.setAttribute('aria-pressed',String(gestureMode));
    if(compactPreview){toggle.setAttribute('aria-expanded',String(!gestureMode));toggle.setAttribute('aria-label',gestureMode?'More: accessible fine controls':'Return to trackball swing');}
  }
  if(compactPreview){
    // One compact dock, not an additional overlay. Reuse every original input
    // and native listener; the More button reveals the exact keyboard controls.
    root.querySelector('body').classList.add('golf-compact');
    form.classList.add('compact-controls');
    form.querySelector('.actions').prepend(toggle);
    row.querySelector('label').firstChild.textContent='Spin';
    // Keep feedback below aim on the other side of the dock; the trackball
    // itself needs no extra row of instructions on a short phone.
    form.querySelector('.adjust').append(pad.querySelector('.trackball-feedback'));
    $('gestureHint').textContent='Pull back, then flick.';
    syncModeControl();
  }
  on(toggle,'click',()=>{releaseGesture();gestureMode=!gestureMode;form.classList.toggle('gesture-mode',gestureMode);syncModeControl();updateUI(true);});
  const point=e=>{const r=ballControl.getBoundingClientRect();return {x:(e.clientX-r.left)/Math.max(1,r.width),y:(e.clientY-r.top)/Math.max(1,r.height),t:e.timeStamp};};
  on(ballControl,'pointerdown',e=>{
    if(!gestureMode||pointer!==null||game.state.phase!=='ready'||!e.isPrimary||e.button!==0)return;
    e.preventDefault();pointer=e.pointerId;gesture=createSwingGesture({putter:$club.value==='putter'});lastPoint=point(e);gesture.begin(lastPoint);ballControl.setPointerCapture(pointer);
  });
  on(ballControl,'pointermove',e=>{
    if(e.pointerId!==pointer||!gesture)return;
    for(const event of [...(e.getCoalescedEvents?.()||[]),e]){
      const p=point(event);if(!gesture.feed(p))continue;
      trackball.drag(p.x-lastPoint.x,p.y-lastPoint.y);lastPoint=p;
    }
    renderTrackball();
    const s=gesture.status();pad.dataset.loaded=String(s.loaded);$('gesturePower').style.width=(s.depth*100)+'%';$('gestureHint').textContent=compactPreview?(s.loaded?'Flick forward.':'Pull back to load.'):(s.loaded?'Drive forward through the line.':'Pull back to load the swing.');
  });
  on(ballControl,'pointerup',e=>{
    if(e.pointerId!==pointer||!gesture)return;
    const result=gesture.finish(point(e));releaseGesture();if(!result)return;
    const aim=clamp(Number($aim.value)+result.direction,-180,180);setAim(aim);setPower(result.power);if(takeShot(aim,result.power,result.shape))$('gestureHint').textContent=result.power+(compactPreview?'% · ':'% power · ')+(Math.abs(result.shape)<.07?'straight':result.shape<0?'curve left':'curve right');
  });
  on(ballControl,'pointercancel',e=>{if(e.pointerId===pointer)releaseGesture()});
  on(ballControl,'lostpointercapture',e=>{if(e.pointerId===pointer)releaseGesture()});
  window.addEventListener('blur',releaseGesture,{signal});
  // A captured point from the old viewport cannot be compared with the new pad.
  on(window,'resize',()=>{if(pointer!==null)releaseGesture()});
  cleanup(releaseGesture);
}

// The existing immutable rating only guides selection; never recompute it
// from aim, power, wind or lie. A putter rolls, so its rating is not carry.
// A narrow nonbreaking separator and conventional D abbreviation keep the
// full carry readable beside the native select arrow on short phones.
const shortClubLabels={driver:'D',pw:'PW',sw:'SW',lw:'LW',putter:'Putter'};
const shortClubScreen=matchMedia('(max-width:480px), (max-height:500px) and (min-width:500px)');
for(const c of CLUBS){const opt=document.createElement('option');opt.value=c.id;opt.textContent=c.label;$club.append(opt)}
function updateClubLabels(){
  if(!compactPreview)return;
  const short=shortClubScreen.matches;
  for(const [i,c] of CLUBS.entries()){
    const opt=$club.options[i],putter=c.id==='putter';
    const label=short?(shortClubLabels[c.id]??c.id):c.label;
    opt.textContent=putter?label:short?label+'\u202f'+c.carry+'m':label+' · '+c.carry+' m';
    opt.setAttribute('aria-label',putter?'Putter (rolls, no carry)':c.label+', rated carry '+c.carry+' metres');
  }
}
if(compactPreview){
  $('clubRated').hidden=false;
  $club.title='Rated carry in metres (reference only). Actual shots vary with power, lie, spin and wind. Putter rolls.';
  $club.setAttribute('aria-label','Club, rated carry in metres (reference only)');
  shortClubScreen.addEventListener('change',updateClubLabels,{signal});
  updateClubLabels();
}
const getStorage=()=>{try{return localStorage}catch{return null}};
function setAim(n,editing=false){n=clamp(Number(n)||0,-180,180);$aim.value=n;if(!editing)$fineAim.value=$aim.value;$('aimOut').textContent=$aim.value+'°'}
function setPower(n,editing=false){n=clamp(Math.round(Number(n)||1),1,100);$power.value=n;if(!editing)$finePower.value=n;$('powerOut').textContent=n+'%'}
function resetInputs(){
  const b=game.state.ball;const c=recommend(b,course);
  $club.value=c;if(spinChoice){spinChoice.disabled=c==='putter';if(c==='putter')spinChoice.value='neutral';}setAim(0);setPower(c==='putter'?Math.max(12,Math.min(100,Math.round(Math.sqrt(distance(b,course.pin)/14)*100))):95);
}
on($aim,'input',()=>setAim($aim.value));on($power,'input',()=>setPower($power.value));
// Feed the range and coalesced map preview before blur. Leave the number
// field alone while editing so typing a decimal or a minus sign still works.
for(const [field,set] of [[$fineAim,setAim],[$finePower,setPower]]){
  on(field,'input',()=>{
    if(field.validity.valid&&Number.isFinite(field.valueAsNumber))set(field.valueAsNumber,true);
  });
}
on($fineAim,'change',()=>setAim($fineAim.value));on($finePower,'change',()=>setPower($finePower.value));
on($club,'change',()=>{releaseGesture();if($club.value==='putter')setPower(Math.max(8,Math.min(100,Math.round(Math.sqrt(distance(game.state.ball,course.pin)/14)*100))));if(spinChoice){spinChoice.disabled=$club.value==='putter';if($club.value==='putter')spinChoice.value='neutral';}});
on($('controls'),'submit',e=>{e.preventDefault();if(gestureMode)return;setAim($fineAim.value);setPower($finePower.value);takeShot(Number($aim.value),Number($power.value));});
on($('cancel'),'click',()=>{releaseGesture();if(game.cancel()){shotOrigin=null;updateUI(true)}});
function switchRoundHole(){
  const next=activeRound?.course??COURSE;
  if(next!==course){
    // Create one new local hole, carry the existing real rig and club across,
    // then dispose the old terrain, materials and texture. No growing scenes.
    const replacement=makeScene({art:artPreview,course:next,cypressGrove});
    world.scene.remove(golfer.holder,golfer.club);replacement.scene.add(golfer.holder,golfer.club);
    world.dispose();world=replacement;course=next;model=modelFor(course);
    if(debug)courseArt=world.artSignature();
  }
  game=activeRound?.game??newPractice();cameraReset=true;scorecardOpen=false;
  if(spinChoice)spinChoice.value='neutral';
  shotOrigin=null;previousReady=false;lastPhase='';lastStrokes=-1;resetInputs();updateUI(true);
}
on($('restart'),'click',()=>{
  if(!['ready','holed'].includes(game.state.phase))return;
  releaseGesture();
  if(roundPreview){
    // A queued double tap on Next must not turn the newly ready Restart into
    // an accidental replacement of the already completed holes.
    if(performance.now()-lastRoundAction<500)return;
    if(game.state.phase==='holed'&&!activeRound.snapshot().complete){if(activeRound.next()){switchRoundHole();lastRoundAction=performance.now()}return}
    round++;activeRound=createRound({...roundOpts,windOffset:round});switchRoundHole();lastRoundAction=performance.now();return;
  }
  round++;game=newPractice();shotOrigin=null;previousReady=false;resetInputs();updateUI(true);
});
const scoreName=d=>d===-1?'Birdie':d===0?'Par':d===-2?'Eagle':d>0?'+'+d:String(d);
const signedScore=d=>d===0?'E':d>0?'+'+d:String(d);
function roundHUD(s){
  // Record exactly once from an actual holed state; never store a partial round.
  if(s.phase==='holed')activeRound.capture();
  const score=activeRound.snapshot();
  if(score.complete)saveRoundBest(getStorage(),score,roundOpts);
  root.querySelector('header h1 span').textContent='Hole '+course.hole+'/'+roundHoles.length+' · Par '+course.par+' · Total '+score.total;
  $('course-label').textContent='EMBER LINKS · '+(course===COURSE?'CINDER GREEN':course.name.toUpperCase());
  $('best').textContent=readRoundBest(getStorage(),roundOpts)??'—';
  const viewing=s.phase==='ready'&&scorecardOpen;
  cardToggle.disabled=s.phase!=='ready';
  cardToggle.firstChild.textContent=viewing?'Close card':'Scorecard';
  cardToggle.setAttribute('aria-expanded',String(viewing||s.phase==='holed'));
  cardToggle.setAttribute('aria-label',(viewing?'Close':'View')+' round scorecard; round best '+$('best').textContent);
  $('restart').textContent=s.phase==='holed'?(score.complete?'New round':'Next hole'):'Restart';
  $('restart').setAttribute('aria-label',s.phase==='holed'?(score.complete?'Start new '+(round9?'nine':round8?'eight':round7?'seven':round6?'six':round5?'five':round4?'four':'three')+'-hole round':'Continue to hole '+(course.hole+1)):'Restart '+(round9?'nine':round8?'eight':round7?'seven':round6?'six':round5?'five':round4?'four':'three')+'-hole round');
  if(s.phase!=='holed'&&!viewing)return;
  const result=$('result'),title=document.createElement('strong'),summary=document.createElement('small'),card=document.createElement('div');
  title.textContent=viewing?'Round scorecard · Hole '+course.hole:score.complete?'Round complete · '+score.total+' strokes':'Hole '+course.hole+' · '+s.strokes+' strokes · '+scoreName(s.strokes-course.par);
  summary.textContent=(score.complete?'Par '+score.par:'Total '+score.total+' · through par '+score.playedPar)+' · '+signedScore(score.finishedTotal-score.playedPar);
  card.className='round-scorecard';card.setAttribute('aria-label','Hole scorecard');
  for(const h of roundHoles){
    const row=score.holes.find(x=>x.id===h.id),cell=document.createElement('span'),current=viewing&&h.id===course.id;
    cell.dataset.hole=String(h.hole);cell.textContent='H'+h.hole+' · '+(row?row.strokes:current?s.strokes:'—');
    if(current)cell.setAttribute('aria-current','step');
    cell.setAttribute('aria-label','Hole '+h.hole+', par '+h.par+', '+(row?row.strokes+' strokes':current?'current hole, '+s.strokes+' strokes':'not played'));card.append(cell);
  }
  result.replaceChildren(title,summary,card);
  if(score.complete){const best=document.createElement('small');best.textContent='Round best '+(readRoundBest(getStorage(),roundOpts)??'—')+(leave?' · Return to Lounge or play again':' · Return to City or play again');result.append(best)}
}
const updateMap=mountMap($("holeMap"),()=>({course,state:game.state,gesture:gestureMode,
  shot:{club:$club.value,aim:Number($aim.value),power:Number($power.value),spin:spinChoice?.value||"neutral"}}),signal);
on($("controls"),"input",updateMap);
on($("controls"),"change",updateMap);
function updateUI(force=false){
  const s=game.state,ready=s.phase==='ready',canCancel=s.phase==='swing';
  if(!force&&s.phase===lastPhase&&s.strokes===lastStrokes)return;
  lastPhase=s.phase;lastStrokes=s.strokes;
  $('strokes').textContent=s.strokes;$('lie').textContent=model.surfaceAt(s.ball.x,s.ball.z).replace(/^./,x=>x.toUpperCase());
  if(!roundPreview)$('best').textContent=readBest(getStorage())??'—';$('message').textContent=shotFeedback(s,course)??(ready&&s.strokes===0&&!s.shot&&!s.message.includes('cancelled')?(course.valley?'Wide fairway or lake carry. Water: +1 stroke, re-hit.':course.river?'Lay up or carry river. Water: +1 stroke, re-hit.':course.split?'Broad left fairway · narrow right crosses sand.':course.drop?'Elevated tee · 4.8 m downhill · bunkers flank approach.':s.message):s.message);
  for(const e of [$club,$aim,$power,$fineAim,$finePower,$('swing')])e.disabled=!ready;
  if(pad){pad.setAttribute('aria-disabled',String(!ready));ballControl.setAttribute('aria-disabled',String(!ready));$('swingMode').disabled=!ready;spinChoice.disabled=!ready||$club.value==='putter';if($club.value==='putter')spinChoice.value='neutral';}
  $('cancel').disabled=!canCancel;$('restart').disabled=!['ready','holed'].includes(s.phase);
  $('swing').textContent=s.phase==='holed'?'Complete':s.phase==='swing'?'Swinging…':s.phase==='moving'?'Ball in play':'Swing';
  if(!ready)scorecardOpen=false;
  $('result').hidden=s.phase!=='holed'&&!(roundPreview&&scorecardOpen&&ready);
  if(roundPreview)roundHUD(s);
  else if(s.phase==='holed'){
    saveBest(getStorage(),s.strokes);$('best').textContent=readBest(getStorage())??'—';
    const d=s.strokes-course.par;$('result').textContent=s.strokes+' strokes · '+scoreName(d);
  }
  if(ready&&!previousReady&&s.strokes>0&&!force){resetInputs();shotOrigin=null}
  format.disabled=!canChangeFormat();
  previousReady=ready;
  updateMap();
}
const viewport=createFrameViewport(renderer,camera);
function resize(){const {width,height}=field.getBoundingClientRect();viewport.queue(width,height)}
const observer=new ResizeObserver(resize);cleanup(()=>observer.disconnect());observer.observe(field);resize();
const target=new THREE.Vector3(),pos=new THREE.Vector3();
function updateWind(angle){
  if(!gesturePreview&&!greenReadEnabled)return;
  const cue=$('windCue'),green=$('greenRead'),read=greenReadEnabled?greenReadText(greenRead(game.state,$club.value,angle,course)):null;
  const hidden=!read&&!gesturePreview;if(cue.hidden!==hidden)cue.hidden=hidden;
  for(const id of ['windLabel','windArrow','windSpeed'])if($(id).hidden!==!!read)$(id).hidden=!!read;
  if(green.hidden!==!read)green.hidden=!read;
  if(read){
    if(green.textContent!==read)green.textContent=read;
    const label='Green near ball, relative to aim: '+read;
    if(cue.getAttribute('aria-label')!==label)cue.setAttribute('aria-label',label);
    return;
  }
  if(!gesturePreview)return;
  const wind=windReadout(game.state.wind,angle);
  if(!wind)return;
  const arrow=$('windArrow'),speed=$('windSpeed'),direction=$('windLabel');
  arrow.style.transform='rotate('+wind.degrees+'deg)';
  if(direction.textContent!==wind.short)direction.textContent=wind.short;
  const text=wind.speed+' m/s'+($club.value==='putter'?' · no effect on putts':'');
  if(speed.textContent!==text)speed.textContent=text;
  const label='Wind '+text+'; '+wind.long+' relative to aim';if(cue.getAttribute('aria-label')!==label)cue.setAttribute('aria-label',label);
}
function frame(now){
  if(leave&&!canvas.isConnected){leave();return}
  raf=requestAnimationFrame(frame);
  const dt=Math.min(.12,Math.max(0,(now-last)/1000));last=now;
  if(!document.hidden)game.advance(dt);
  const s=game.state,b=s.ball,angle=bearing(b,course.pin)+Number($aim.value),ready=s.phase==='ready';
  updateUI();updateWind(s.phase==='ready'?angle:s.shot?.angle??angle);$('distance').textContent=(distance(b,course.pin)<10?distance(b,course.pin).toFixed(1):Math.round(distance(b,course.pin)))+' m';
  const animating=s.phase==='swing'||(s.phase==='moving'&&s.swing<SWING_DURATION);
  const origin=animating&&shotOrigin?shotOrigin:b;
  golfer.pose(origin,animating?s.shot.angle:angle,animating?s.swing:0,animating?s.shot.id:$club.value,ready||animating,model.heightAt);
  world.updateBall(b,ready,angle);
  // Apply pending layout only in the same frame as its replacement draw.
  // A controls toggle must never expose an undrawn, reallocated canvas.
  viewport.apply();
  const tracked=animating&&shotOrigin?shotOrigin:b, y=model.heightAt(tracked.x,tracked.z);
  const flight=s.phase==='moving'&&!animating;
  if(flight){
    const a=(s.shot?.angle||angle)*Math.PI/180;
    pos.set(b.x-Math.sin(a)*16,Math.max(b.y+8,y+8),b.z-Math.cos(a)*16);target.set(b.x,b.y+.5,b.z);
  }else{
    // Field canvas lives between the top status and bottom controls, not under them.
    const a=(animating?s.shot.angle:angle)*Math.PI/180,compact=camera.aspect<1.4;
    const back=compact?5.6:4.6,side=compact?2.4:2.0;
    pos.set(tracked.x-Math.sin(a)*back-Math.cos(a)*side,y+(compact?2.8:2.5),tracked.z-Math.cos(a)*back+Math.sin(a)*side);
    target.set(tracked.x-Math.cos(a)*.35,y+.76,tracked.z+Math.sin(a)*.35);
  }
  if(!renderCount||cameraReset){camera.position.copy(pos);cameraReset=false}else camera.position.lerp(pos,Math.min(1,dt*10+.12));
  camera.lookAt(target);camera.updateMatrixWorld();
  world.flightTrace.update(s,camera);renderer.render(world.scene,camera);renderCount++;
}
resetInputs();updateUI(true);raf=requestAnimationFrame(frame);
// Test-only readback, no state mutation or score bypass.
if(debug){window.__golfDebug=()=>{
  const s=game.state, view=p=>{const w=p.clone().project(camera),r=canvas.getBoundingClientRect();return {x:r.x+(w.x+1)*r.width/2,y:r.y+(1-w.y)*r.height/2,z:w.z}};
  let head=null,feet=[];if(golfer.rig?.bones?.Head){
    const p=new THREE.Vector3();golfer.rig.bones.Head.getWorldPosition(p);head=view(p);
    feet=['foot_l','foot_r'].map(name=>{golfer.rig.bones[name].getWorldPosition(p);return view(p)});
  }
  return {flightTrace:world.flightTrace.snapshot(),courseArt,course:{id:course.id,hole:course.hole,par:course.par,tee:{...course.tee},pin:{...course.pin}},round:activeRound?.snapshot()??null,gpuMemory:{...renderer.info.memory},state:JSON.parse(JSON.stringify(s)),rig:golfer.status,grip:golfer.gripError,renderCount,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,ball:view(world.ball.position),head,feet,renderedViewport:viewport.size,cameraError:camera.position.distanceTo(pos),golferVisible:golfer.holder.visible,ballVisible:world.ball.visible};
};}

}
