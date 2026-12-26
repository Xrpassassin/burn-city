import { TRACKS, trainingStats, combinedTraining, trainingLevel, newRun, tickTraining, jumpRun, jumpHeight, awardTraining } from './roost-training-core.mjs';
const STORAGE='bc.roost.preview.training.1';
const load=key=>{try{return trainingStats(JSON.parse(localStorage.getItem(key)));}catch{return trainingStats(null);}};
const save=(key,xp)=>{try{localStorage.setItem(key,JSON.stringify(xp));}catch{}};

export function mountRoostTraining(dialog, onAdvance, onSampleFeed, onYard) {
  const panel=dialog.querySelector('[data-roost-training]');
  panel.hidden=false;
  panel.innerHTML=`<summary>Chicken training yard · Free</summary>
    <p>Run over crates, time quick strokes through current gates, flap through air hoops, and scramble up cargo-net rungs. Use Space, ↑, or the action button.</p>
    <button type="button" data-open-yard>Play the 3D Training Grounds</button>
    <label>Quick drill <select data-course></select></label>
    <p data-training-bird>Practice chicken</p><p data-skill-ranks></p>
    <div class="roost-run-actions"><button type="button" data-start-run>Start run</button><button type="button" data-jump-run disabled>Jump</button></div>
    <div class="roost-run-lane" aria-hidden="true"><div class="roost-run-ground"></div><span data-run-bird>🐔</span></div>
    <p role="status" data-run-result>No wallet required. Running, swimming, flying, and climbing carry over to Chicken Run.</p>
    <p>Training is saved in this browser. No ranked results or token rewards.</p>
    <button type="button" data-kyc3-feed>Try KYC3-themed grain</button>
    <p role="status" data-kyc3-note>Free sample for the holding row. No token use or skill boost.</p>`;
  panel.querySelector('[data-open-yard]').addEventListener('click',()=>onYard?.());
  const course=panel.querySelector('[data-course]'), start=panel.querySelector('[data-start-run]');
  const jump=panel.querySelector('[data-jump-run]'), stats=panel.querySelector('[data-skill-ranks]');
  const bird=panel.querySelector('[data-run-bird]'), lane=panel.querySelector('.roost-run-lane');
  const result=panel.querySelector('[data-run-result]'), sample=panel.querySelector('[data-kyc3-feed]');
  const feedStatus=panel.querySelector('[data-kyc3-note]');
  sample.addEventListener('click',()=>{
    const fed=onSampleFeed();
    feedStatus.textContent=fed?'The reserve bird pecks at the sample. No change to XP or stats.':'The reserve bird isn’t ready yet. Try again in a moment.';
  });
  const rows=Object.entries(TRACKS);
  for(const [id,t] of rows)course.add(new Option(`${t.name} · ${t.skill}`,id));
  let key=STORAGE, xp=load(key), paid=null, run=null, crates=[], frame=null, prev=0, locked=false;
  const ranks=()=>{const effective=combinedTraining(xp,paid);stats.textContent=rows.map(([k,t])=>`${t.skill} Lv ${trainingLevel(effective,k)}/3 (${effective[k]} XP)`).join(' · ');};
  const instructions={
    swimming:['Stroke','Stroke just before each current gate.'],
    flying:['Flap','Flap early to rise through each hoop.'],
    climbing:['Climb','Time a scramble just before the next cargo-net rung.'],
    default:['Jump','Jump as each crate approaches.']
  };
  function showCourse(){
    const [label]=instructions[course.value]||instructions.default;
    lane.dataset.terrain=course.value;
    jump.textContent=label;
    if(!run)result.textContent=(instructions[course.value]||instructions.default)[1];
  }
  course.addEventListener('change',showCourse);
  ranks();showCourse();
  const stop=()=>{
    if(frame!==null)cancelAnimationFrame(frame);
    frame=null;run=null;jump.disabled=true;course.disabled=start.disabled=locked;
    for(const crate of crates)crate.remove();
    crates=[];bird.style.bottom='';
  };
  function draw(){
    const heights=TRACKS[run.id].beats;
    bird.style.bottom=`${11+jumpHeight(run)*(run.id==='swimming'?14:run.id==='flying'?66:run.id==='climbing'?54:43)}px`;
    for(let j=0;j<crates.length;j++){
      const x=23+(heights[j]-run.time)*52;
      const crate=crates[j];crate.style.left=`${x}%`;crate.hidden=x< -5||x>103;
    }
  }
  function update(at){
    if(!run||!dialog.open||!panel.open){stop();return;}
    run=tickTraining(run,(at-prev)/1000);prev=at;draw();
    if(run.done){
      const completed=run;
      xp=awardTraining(xp,completed);save(key,xp);ranks();stop();
      result.textContent=`${completed.cleared} clean · ${completed.hits} bumps · +${completed.cleared} ${TRACKS[completed.id].skill} XP before cap`;
      onAdvance(combinedTraining(xp,paid));
    } else frame=requestAnimationFrame(update);
  }
  const hop=()=>{if(run)run=jumpRun(run);};
  start.addEventListener('click',()=>{
    if(locked||run)return;
    run=newRun(course.value);
    crates=TRACKS[run.id].beats.map(()=>{
      const crate=document.createElement('span');
      crate.className='roost-run-crate';lane.append(crate);return crate;
    });
    start.disabled=course.disabled=true;jump.disabled=false;jump.focus();
    result.textContent=(instructions[run.id]||instructions.default)[1];
    draw();prev=performance.now();frame=requestAnimationFrame(update);
  });
  jump.addEventListener('click',hop);
  panel.addEventListener('keydown',e=>{
    if(run&&(e.code==='Space'||e.code==='ArrowUp')){
      e.preventDefault();
      if(!e.repeat)hop();
    }
  });
  panel.addEventListener('toggle',()=>{if(!panel.open&&run){stop();result.textContent='Run stopped. No XP awarded.';}});
  dialog.addEventListener('close',()=>{if(run){stop();result.textContent='Run stopped. No XP awarded.';}});
  return {awardYard(id, cleared){
    if(!['swimming','flying','climbing'].includes(id))return 0;
    const before=combinedTraining(xp,paid)[id];
    const award=Number.isInteger(cleared)?Math.min(3,Math.max(0,cleared)):0;
    xp=awardTraining(xp,{id,done:true,cleared:Math.min(award,24-before)});
    save(key,xp);ranks();onAdvance(combinedTraining(xp,paid));
    return combinedTraining(xp,paid)[id]-before;
  },xp:()=>combinedTraining(xp,paid), selectBird(owned){
    const next=owned?.owner&&owned?.id?`${STORAGE}:${owned.owner}:${owned.id}`:STORAGE;
    panel.querySelector('[data-training-bird]').textContent=owned?.name||'Practice chicken';
    paid=owned?.skillXp??null;
    if(next!==key){stop();key=next;xp=load(key);showCourse();}
    ranks();return combinedTraining(xp,paid);
  }, lock(v){locked=v;if(v&&run){stop();result.textContent='Run stopped for the exhibition.';}course.disabled=start.disabled=sample.disabled=v;}};
}
