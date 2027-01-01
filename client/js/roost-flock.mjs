import { ROOST_ACCESSORIES } from './chicken-arena-core.mjs';
import { BUY_TAB, loadoutTabs, previewLook, wardrobePatch, finishChoices, finishAllowed, buyStep, cleanSku, FINISH_SWATCH } from './roost-shop-core.mjs';
import { cyberTierForLevels } from './roost-bird-visual.mjs';
import { birdLaser, cleanLookValue, LOOK_FIELDS } from './roost-shop-core.mjs';

const API='/api/roost-flock';
const ORD=/^RC[0-9A-F]{24}$/;
const SKILL_ORDER=/^RS[0-9A-F]{24}$/;
const tokenCount=n=>n.toLocaleString('en-US');
const labels=Object.freeze({speed:'Running',swimming:'Swimming',flying:'Flying',climbing:'Climbing'});
const session=()=>{try{return localStorage.getItem('bcToken')||'';}catch{return '';}};
const pickKey=account=>'bc.roost.owned.selected.'+account;
const getPick=account=>{try{return localStorage.getItem(pickKey(account))||'';}catch{return '';}};
const putPick=(account,id)=>{try{localStorage.setItem(pickKey(account),id);}catch{}};
function safeLink(s){
 try{const u=new URL(s);return u.protocol==='https:'&&['xumm.app','xaman.app'].includes(u.host)&&!u.username&&!u.password?u.href:null;}
 catch{return null;}
}
export function mountRoostFlock({host,onSelect,getXp=()=>({})}){
 host.innerHTML=`<summary>My flock · Own and race</summary>
 <p data-flock-note role="status"></p>
 <div class="roost-loadouts" data-roost-loadouts role="tablist" aria-label="Chicken loadouts"></div>
 <div class="roost-shop-grid">
  <div class="roost-stage" data-roost-stage>
    <div class="roost-stage-caption"><strong data-stage-name>Practice chicken</strong><span data-stage-detail></span></div>
    <div class="roost-stage-badges" data-stage-badges></div>
    <small class="roost-stage-hint">Drag to rotate</small>
  </div>
  <div class="roost-shop-controls">
 <label class="roost-sr-select">Race and train <select data-flock-select tabindex="-1" aria-hidden="true"><option value="">Practice chicken · free</option></select></label>
 <section class="roost-buy-panel" data-buy-panel hidden>
  <ol class="roost-steps" data-buy-steps aria-label="Buying steps"><li data-step="1">Choose</li><li data-step="2">Sign in Xaman</li><li data-step="3">Check payment</li></ol>
  <div class="roost-sku-cards" data-sku-cards role="radiogroup" aria-label="Chicken type">
   <button type="button" class="roost-sku-card" role="radio" aria-checked="true" data-sku-card="starter"><i style="--swatch:#e9c68d"></i><strong>Starter</strong><span>1 BLACK · Natural feathers</span></button>
   <button type="button" class="roost-sku-card" role="radio" aria-checked="false" data-sku-card="deluxe"><i style="--swatch:#293048"></i><strong>Deluxe</strong><span>5 BLACK · Midnight feathers</span></button>
  </div>
 </section>
 <div class="actions roost-buy-actions" data-flock-buy hidden>
   <button type="button" data-buy="starter">Starter · 1 BLACK</button>
   <button type="button" data-buy="deluxe">Deluxe · 5 BLACK</button>
 </div>
 <div class="actions" data-flock-progress hidden>
   <a data-flock-link hidden target="_blank" rel="noopener noreferrer">Review in Xaman</a>
   <button type="button" data-flock-check>Check payment</button>
 </div>
 <fieldset class="roost-skill-upgrade" data-skill-upgrade hidden>
   <legend>KYC3 skill upgrades</legend>
   <p>One tick adds one level. Pick any mix and pay once. Free drills still work.</p>
   <div class="roost-skill-sliders" data-skill-sliders></div>
   <div class="roost-skill-total"><button type="button" data-skill-max>Max all</button><output data-skill-total aria-live="polite">Total: 0 KYC3</output>
   <button type="button" data-skill-buy disabled>Review upgrades</button></div>
 </fieldset>
 <div class="actions" data-skill-progress hidden>
   <p data-skill-order-summary></p>
   <a data-skill-link hidden target="_blank" rel="noopener noreferrer">Review KYC3 upgrades in Xaman</a>
   <button type="button" data-skill-check>Check skill payment</button>
 </div>
 <div class="actions" data-flock-rename hidden>
   <label>Name <input data-flock-name maxlength="44" autocomplete="off"></label>
   <button type="button" data-flock-save>Save name</button>
 </div>
 <section class="roost-look-editor" data-look-editor hidden>
   <div class="roost-chip-row" data-chip-row="finish"><span class="roost-chip-label">Feathers</span></div>
   <div class="roost-chip-row" data-chip-row="face"><span class="roost-chip-label">Eyewear</span></div>
   <div class="roost-chip-row" data-chip-row="neck"><span class="roost-chip-label">Neckwear</span></div>
   <fieldset class="roost-style roost-look-style" data-look-style>
    <legend>Character look · saved for this chicken</legend>
    <label><span>Evil ↔ Good</span><input type="range" min="-100" max="100" step="1" value="0" data-look-slider="look_alignment"><output>Neutral</output></label>
    <label><span>Angry ↔ Nice</span><input type="range" min="-100" max="100" step="1" value="0" data-look-slider="look_temperament"><output>Neutral</output></label>
    <label><span>Not scary ↔ Scary</span><input type="range" min="-100" max="100" step="1" value="0" data-look-slider="look_fear"><output>Neutral</output></label>
    <label><span>Style intensity</span><input type="range" min="0" max="100" step="1" value="60" data-look-slider="look_intensity"><output>60%</output></label>
   </fieldset>
   <div class="actions"><button type="button" data-look-save disabled>Save look</button><button type="button" data-look-reset disabled>Undo changes</button></div>
   <p class="roost-look-note" data-look-note>Tap or hover a chip to preview it live. Looks are cosmetic only.</p>
 </section>
 <section class="roost-attach" data-attach hidden>
   <label class="roost-toggle"><input type="checkbox" data-laser-toggle><span><strong>INFAMOUS micro-laser</strong> · head-mounted tactical attachment. Powers up and fires visual beams only while you are INFAMOUS; passive players are never targeted.</span></label>
   <p class="roost-cyber-note" data-cyber-note></p>
 </section>
  </div>
 </div>`;
 const q=sel=>host.querySelector(sel),msg=q('[data-flock-note]'),selector=q('[data-flock-select]');
 const buy=q('[data-flock-buy]'),progress=q('[data-flock-progress]'),link=q('[data-flock-link]');
 const rename=q('[data-flock-rename]'),name=q('[data-flock-name]'),save=q('[data-flock-save]');
 const skillArea=q('[data-skill-upgrade]'),skillBuy=q('[data-skill-buy]'),skillTotal=q('[data-skill-total]'),skillMax=q('[data-skill-max]');
 const skillProgress=q('[data-skill-progress]'),skillLink=q('[data-skill-link]'),skillCheck=q('[data-skill-check]');
 const pendingText=q('[data-skill-order-summary]');
 const rows=Object.entries(labels).map(([key,label])=>{
  const row=document.createElement('label'),title=document.createElement('span'),input=document.createElement('input'),ticks=document.createElement('span'),out=document.createElement('output'),track=document.createElement('span');
  row.className='roost-skill-row';title.textContent=label;input.type='range';input.min='0';input.max='3';input.step='1';input.value='0';input.dataset.skill=key;
  input.setAttribute('aria-label',label+' levels to add');ticks.className='roost-skill-ticks';ticks.setAttribute('aria-hidden','true');track.append(input,ticks);row.append(title,track,out);q('[data-skill-sliders]').append(row);
  input.addEventListener('input',()=>{paintTotal();paintShop();});return {key,input,ticks,out,xp:0};
 });
 let presentedBird=null,unitPrice=0;
 const acctNow=()=>{try{return localStorage.bcAcct||'';}catch{return '';}};
 let buyMode=false,buySku='starter',draft={},hover=null,justBought=false,stage=null,stageLoading=false;
 const tabsHost=q('[data-roost-loadouts]'),stageHost=q('[data-roost-stage]'),buyPanel=q('[data-buy-panel]');
 const lookEditor=q('[data-look-editor]'),lookSave=q('[data-look-save]'),lookReset=q('[data-look-reset]'),lookNote=q('[data-look-note]');
 const attach=q('[data-attach]'),laserToggle=q('[data-laser-toggle]'),cyberNote=q('[data-cyber-note]');
 host.open=true;
 function selectedLevels(){return Object.fromEntries(rows.flatMap(({key,input})=>Number(input.value)>0?[[key,Number(input.value)]]:[]));}
 function paintTotal(){
  const n=Object.values(selectedLevels()).reduce((a,b)=>a+b,0);
  for(const {input,out,xp} of rows){
   const added=Number(input.value),start=Math.floor(xp/8),target=Math.floor(Math.min(24,xp+added*8)/8);
   out.textContent=added?`Lv ${start} → ${target}`:start===3?'Lv 3 · max':'Lv '+start;
   input.setAttribute('aria-valuetext',added?`Add ${added}; level ${start} to ${target}`:`Add none; level ${start}`);
  }
  skillTotal.textContent=`Total: ${tokenCount(unitPrice*n)} KYC3`;
  skillBuy.disabled=!n||!unitPrice||busy;
  skillMax.disabled=busy||!rows.some(({input})=>!input.disabled&&Number(input.value)<Number(input.max));
 }
 function showSkillOrder(r,href){
  skillProgress.hidden=!r;
  const parts=Object.entries(r?.levels??(labels[r?.sku]?{[r.sku]:1}:{})).flatMap(([key,n])=>labels[key]&&Number.isInteger(n)&&n>0?[labels[key]+' +'+n]:[]);
  pendingText.textContent=r?`${parts.join(' · ')}${parts.length?' | ':''}${tokenCount(Number(r.price)||0)} KYC3 · one payment`:'';
  skillLink.hidden=!href;
  if(href)skillLink.href=href;else skillLink.removeAttribute('href');
 }
 let auth='',account='',birds=[],order=null,skills={},skillOrder=null,enabled=false,busy=false,current=null,stamp=0,pendingRefresh=null;
 const publish=()=>{
  current=birds.find(b=>b.id===selector.value)??null;
  rename.hidden=!current;name.value=current?.name||'';
  onSelect(current);
  skillArea.hidden=!current||skills.enabled!==true||!!skillOrder||!!order;
  const xp=getXp(),next=current?.id??null;
  try{const a=acctNow();if(a&&birds.length){const k='bc.roost.preview.training.1:'+a+':';const snap=birds.map(b=>{let earned={};try{earned=JSON.parse(localStorage.getItem(k+b.id))||{};}catch{}
   const lv={};for(const key of ['speed','swimming','flying','climbing']){const n=Math.max(0,Math.min(24,(Number(earned?.[key])||0)+(Number(b.skillXp?.[key])||0)));lv[key]=Math.floor(n/8);}
   return {id:b.id,finish:b.finish||'natural',face:b.face||'none',neck:b.neck||'none',levels:lv,look_alignment:b.look_alignment??0,look_temperament:b.look_temperament??0,look_fear:b.look_fear??0,look_intensity:b.look_intensity??60,laser:b.laser?1:0};});
   localStorage.setItem('bc.roost.visual.'+a,JSON.stringify(snap));dispatchEvent(new Event('bc-roost-visual'));}}catch{}
  unitPrice=Number.isSafeInteger(Number(skills.price))&&Number(skills.price)>0&&Number(skills.price)<=Math.floor(Number.MAX_SAFE_INTEGER/12)?Number(skills.price):0;
  for(const row of rows){
   const {input,key,ticks}=row;
   row.xp=Math.max(0,Math.min(24,Number(xp?.[key])||0));
   const max=Math.ceil((24-row.xp)/8),pick=presentedBird===next?Math.min(max,Number(input.value)):0;
   input.max=String(max);input.value=String(pick);input.disabled=!max||!current;
   ticks.replaceChildren(...Array.from({length:max+1},(_,j)=>{const dot=document.createElement('span');dot.textContent=String(j);return dot;}));
  }
  presentedBird=next;paintTotal();
  paintShop();
 };
 function applyState(r){
  enabled=r.enabled===true;
  if(typeof r.account!=='string'){account='';birds=[];}
  else{account=r.account;birds=Array.isArray(r.birds)?r.birds.filter(b=>ORD.test(b.id)&&b.owner===account):[];}
  order=r.order&&ORD.test(r.order.id)?r.order:null;
  skills=r.skills&&typeof r.skills==='object'?r.skills:{};
  skillOrder=skills.order&&SKILL_ORDER.test(skills.order.id)?skills.order:null;
  selector.replaceChildren(new Option('Practice chicken · free',''));
  for(const b of birds)selector.add(new Option(`${b.name} · ${b.sku}`,b.id));
  const remembered=getPick(account),chosen=birds.some(b=>b.id===remembered);
  selector.value=chosen?remembered:birds.length&&remembered!=='practice'?birds[0].id:'';
  buy.hidden=!enabled||!auth||!!order||!!skillOrder;progress.hidden=!order;
  const href=order?safeLink(r.link):null;link.hidden=!href;if(href)link.href=href;else link.removeAttribute('href');
  const trainHref=skillOrder?safeLink(skills.link):null;
  showSkillOrder(skillOrder,trainHref);
  msg.textContent=skillOrder?'After signing in Xaman, return here and tap Check skill payment. Don’t pay twice.':
   order?'After signing in Xaman, return here and tap Check payment to finish. Don’t pay twice.':
   enabled?(auth?'Choose a bird to train and race.':'Connect your wallet in BURN City to buy a bird.'):
   'BLACK checkout is not available. You can still train and race a practice chicken.';
  publish();
 }
 async function get(path='',body,token=auth){
  const resp=await fetch(API+path,{method:body?'POST':'GET',cache:'no-store',
   headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},
   body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(7000)});
  return {ok:resp.ok,data:await resp.json()};
 }
 async function refresh(){
  if(pendingRefresh&&auth===session())return pendingRefresh;
  const token=session(),n=++stamp;
  if(token!==auth){auth=token;applyState({});}
  const promise=(async()=>{
   try{
    const r=await get('',undefined,token);
    if(n===stamp&&token===session())applyState(r.ok?r.data:{});
   }catch{if(n===stamp&&token===session()){applyState({});msg.textContent='The shop couldn’t load. Free practice still works.';}}
  })();
  pendingRefresh=promise;
  try{await promise;}finally{if(pendingRefresh===promise)pendingRefresh=null;}
 }
 async function act(action,data){
  if(busy)return;
  const token=session();if(!token||token!==auth){await refresh();return;}
  busy=true;paintTotal();const n=++stamp;
  try{
   const r=await get('/'+action,data,token);
   if(n!==stamp||token!==session())return;
   if(!r.ok){
    msg.textContent=r.data.error==='black_balance_required'?'You need the matching BLACK trustline and enough BLACK.':
      r.data.error==='kyc3_balance_required'?'You need the matching KYC3 trustline and enough KYC3.':
      r.data.error==='kyc3_receive_unavailable'?'The Estates wallet cannot receive this KYC3 payment right now. Nothing was sent.':
      r.data.error==='maxed'?'One of these skills is already at its cap. Refresh your flock before trying again.':
      r.data.error==='roost_checkout_disabled'?'This checkout is not available.':'The request wasn’t verified. Don’t send another payment.';
    return;
   }
   if(r.data.status==='paid'&&action.startsWith('train/')){
    const gained=Object.values(r.data.levels??{}).reduce((sum,n)=>sum+n,0);
    for(const {input} of rows)input.value='0';
    await refresh();msg.textContent=gained?`KYC3 confirmed. Applied ${gained} skill ${gained===1?'level':'levels'} to that chicken.`:'KYC3 payment confirmed. Your skill upgrades are saved.';return;
   }
   if(r.data.order&&SKILL_ORDER.test(r.data.order.id)){
    skillOrder=r.data.order;skillArea.hidden=true;buy.hidden=true;
    const href=safeLink(r.data.link);showSkillOrder(skillOrder,href);
    msg.textContent=href?'Review and sign in Xaman, then return here and tap Check skill payment. The signing link lasts five minutes.':'Skill payment pending. Don’t pay twice.';
    return;
   }
   if(r.data.status==='paid'&&r.data.bird?.id){putPick(account,r.data.bird.id);await refresh();buyMode=false;justBought=true;paintShop();msg.textContent='Payment confirmed. Your chicken is ready to race.';return;}
   if(r.data.status==='saved'){await refresh();msg.textContent='Name saved.';return;}
   if(r.data.status==='expired'){await refresh();msg.textContent='The original order expired without a confirmed payment. You can choose a chicken again.';return;}
   if(r.data.order&&ORD.test(r.data.order.id)){
    order=r.data.order;progress.hidden=false;buy.hidden=true;
    const href=safeLink(r.data.link);link.hidden=!href;if(href)link.href=href;
    msg.textContent=href?'Review and sign in Xaman, then return here and tap Check payment to finish. The signing link lasts five minutes.':
      'The original order is still pending. Check again after ledger confirmation.';
   }else if(r.data.status==='declined_wait_for_ledger')msg.textContent='You declined. Wait for the ledger window to close before starting again.';
   else msg.textContent='No validated payment yet. Check again; don’t pay twice.';
  }catch{if(n===stamp&&token===session())msg.textContent='Wallet service unavailable. Nothing new was verified; do not pay again.';}
  finally{busy=false;paintTotal();}
 }
 selector.addEventListener('change',()=>{if(account)putPick(account,selector.value||'practice');publish();});
 for(const b of buy.querySelectorAll('button'))b.addEventListener('click',()=>void act('quote',{sku:b.dataset.buy}));
 q('[data-flock-check]').addEventListener('click',()=>{if(order)void act('check',{id:order.id});});
 skillMax.addEventListener('click',()=>{for(const {input} of rows)input.value=input.max;paintTotal();});
 skillBuy.addEventListener('click',()=>{const levels=selectedLevels();if(current&&skills.enabled&&!skillOrder&&Object.keys(levels).length)void act('train/quote',{bird:current.id,sku:'bundle',levels});});
 skillCheck.addEventListener('click',()=>{if(skillOrder)void act('train/check',{id:skillOrder.id});});
 save.addEventListener('click',()=>{if(current)void act('wardrobe',{id:current.id,revision:current.wardrobe_revision,patch:{name:name.value}});});

 // ---- loadout tabs, buy cards, look editor and live 3D stage --------------------------------
 const chipSets={
  finish:()=>finishChoices(current?.sku).map(c=>({id:c.id,label:c.name,swatch:c.swatch,locked:c.locked})),
  face:()=>Object.entries(ROOST_ACCESSORIES.face).map(([id,label])=>({id,label})),
  neck:()=>Object.entries(ROOST_ACCESSORIES.neck).map(([id,label])=>({id,label})),
 };
 const styleLabels={look_alignment:['Evil','Good'],look_temperament:['Angry','Nice'],look_fear:['Not scary','Scary']};
 function paintLookSliders(){
  for(const input of host.querySelectorAll('[data-look-slider]')){
   const key=input.dataset.lookSlider;
   const saved=cleanLookValue(key,current?.[key]??LOOK_FIELDS[key][2]);
   const n=cleanLookValue(key,draft[key]??saved);
   if(document.activeElement!==input)input.value=String(n);
   input.disabled=!current||buyMode;
   input.nextElementSibling.textContent=key==='look_intensity'?`${n}%`:n===0?'Neutral':`${styleLabels[key][Number(n>0)]} ${Math.abs(n)}%`;
  }
 }
 function syncLookSave(){
  const patch=wardrobePatch(current,draft);
  lookSave.disabled=!patch||busy;lookReset.disabled=!patch;
 }
 function paintChips(){
  for(const slot of ['finish','face','neck']){
   const row=q('[data-chip-row="'+slot+'"]');
   row.querySelectorAll('button').forEach(b=>b.remove());
   const saved=slot==='finish'?(current?.finish||'natural'):(current?.[slot]||'none');
   const chosen=draft[slot]??saved;
   for(const c of chipSets[slot]()){
    const b=document.createElement('button');b.type='button';b.className='roost-chip';b.dataset.chip=c.id;b.dataset.slot=slot;
    if(c.swatch){const i=document.createElement('i');i.style.setProperty('--swatch',c.swatch);b.append(i);}
    b.append(document.createTextNode(c.label+(c.locked?' · Deluxe':'')));
    b.disabled=!!c.locked;b.setAttribute('aria-pressed',String(chosen===c.id));
    b.addEventListener('click',()=>{if(!current||c.locked)return;draft={...draft,[slot]:c.id};hover=null;paintShop();});
    b.addEventListener('pointerenter',()=>{if(c.locked)return;hover={[slot]:c.id};paintStage();});
    b.addEventListener('focus',()=>{if(c.locked)return;hover={[slot]:c.id};paintStage();});
    b.addEventListener('blur',()=>{hover=null;paintStage();});
    row.append(b);
   }
  }
 }
 function selectTab(id){
  justBought=false;
  if(id===BUY_TAB){buyMode=true;paintShop();return;}
  buyMode=false;draft={};hover=null;
  if(selector.value!==id){selector.value=id;if(account)putPick(account,id||'practice');publish();}
  else paintShop();
 }
 function paintTabs(){
  const tabs=loadoutTabs(birds,selector.value,{buyMode});
  tabsHost.replaceChildren(...tabs.map(t=>{
   const b=document.createElement('button');b.type='button';b.className='roost-loadout-tab';b.setAttribute('role','tab');
   b.dataset.tab=t.kind==='buy'?BUY_TAB:t.id;b.dataset.kind=t.kind;b.setAttribute('aria-selected',String(t.selected));
   if(t.kind!=='buy'){const i=document.createElement('i');i.className='roost-swatch';i.style.setProperty('--swatch',FINISH_SWATCH[t.finish]||FINISH_SWATCH.natural);b.append(i);}
   const text=document.createElement('span'),top=document.createElement('small'),name=document.createElement('strong');
   top.textContent=t.label;name.textContent=t.name;text.append(top,name);b.append(text);
   if(t.kind==='owned'){const badge=document.createElement('em');badge.textContent=t.sku==='deluxe'?'Deluxe':'Starter';badge.dataset.sku=t.sku;b.append(badge);}
   b.addEventListener('click',()=>selectTab(b.dataset.tab));
   return b;
  }));
 }
 function ensureStage(){
  if(stage||stageLoading)return;
  stageLoading=true;
  import('./roost-preview.mjs').then(m=>{stage=m.mountRoostPreview(stageHost);paintStage();syncStageRun();})
   .catch(()=>{stageHost.dataset.stageError='1';});
 }
 function syncStageRun(){
  if(!stage)return;
  const dialog=host.closest('dialog');
  if(host.open&&(!dialog||dialog.open)&&!host.hidden)stage.start();else stage.stop();
 }
 function currentLook(){
  const mode=buyMode?'buy':current?'owned':'practice';
  const pending={};
  for(const {key,input} of rows)pending[key]=Number(input.value)||0;
  const xp=current?getXp():null;
  const look=previewLook({mode,bird:current,draft,buySku,xp,pending:current&&!buyMode?pending:null,hover});
  look.cyber=cyberTierForLevels(look.levels);
  look.laser=mode==='owned'&&!!look.birdLaser;
  look.laserPowered=look.laser&&!!window.__cityWanted?.active;
  if(hover?.laser)look.laser=true;
  if(hover?.cyber)look.cyber=hover.cyber;
  return look;
 }
 function paintStage(){
  const look=currentLook();
  q('[data-stage-name]').textContent=look.name+(look.previewing?' · preview':'');
  const finishName={natural:'Natural',midnight:'Midnight',ember:'Ember Red',copper:'Old Copper'}[look.finish]||'Natural';
  q('[data-stage-detail]').textContent=[finishName+' feathers',look.face!=='none'?ROOST_ACCESSORIES.face[look.face]:null,look.neck!=='none'?ROOST_ACCESSORIES.neck[look.neck]:null].filter(Boolean).join(' · ');
  const items=[];const lv=look.levels||{};
  if(lv.speed)items.push('Runner Lv '+lv.speed);
  if(lv.swimming)items.push('Swimmer Lv '+lv.swimming);
  if(lv.flying)items.push('Flyer Lv '+lv.flying);
  if(lv.climbing)items.push('Climber Lv '+lv.climbing);
  if(look.cyber)items.push('Cyber tier '+look.cyber);
  if(look.laser)items.push(look.laserPowered?'Laser · powered':'Laser attached');
  q('[data-stage-badges]').replaceChildren(...items.map(t=>{const s=document.createElement('span');s.textContent=t;return s;}));
  stage?.setLook(look);
 }
 function paintShop(){
  paintTabs();
  buyPanel.hidden=!buyMode;
  const step=buyStep({order,justBought});
  for(const li of buyPanel.querySelectorAll('[data-step]'))li.dataset.active=String(Number(li.dataset.step)===step);
  for(const card of buyPanel.querySelectorAll('[data-sku-card]'))card.setAttribute('aria-checked',String(card.dataset.skuCard===buySku));
  buy.classList.toggle('roost-buy-hidden-by-tab',!buyMode&&!order);
  progress.classList.toggle('roost-buy-hidden-by-tab',!buyMode&&!order);
  const editing=!!current&&!buyMode;
  lookEditor.hidden=!editing;
  attach.hidden=buyMode||!birds.length;
  laserToggle.checked=birdLaser(current,draft);
  laserToggle.disabled=!editing;
  paintLookSliders();
  if(editing){
   paintChips();
   const patch=wardrobePatch(current,draft);
   lookSave.disabled=!patch||busy;lookReset.disabled=!patch;
  }
  const tier=cyberTierForLevels(currentLook().levels);
  cyberNote.textContent=tier?'Cybernetic tier '+tier+': '+['','optic visor','optic visor + titanium armor plates','full cyber rig with leg servos and glow trim'][tier]+'. Cyber gear grows as skill levels rise.':'Cybernetic gear appears as this chicken’s skill levels rise.';
  paintStage();
  ensureStage();syncStageRun();
 }
 for(const card of buyPanel.querySelectorAll('[data-sku-card]')){
  card.addEventListener('click',()=>{buySku=cleanSku(card.dataset.skuCard);hover=null;paintShop();});
  card.addEventListener('pointerenter',()=>{hover={sku:card.dataset.skuCard};paintStage();});
  card.addEventListener('pointerleave',()=>{hover=null;paintStage();});
 }
 for(const b of buy.querySelectorAll('button')){
  b.addEventListener('click',e=>{
   buySku=cleanSku(b.dataset.buy);
  },true);
 }
 lookReset.addEventListener('click',()=>{draft={};hover=null;paintShop();});
 lookSave.addEventListener('click',()=>{
  const patch=wardrobePatch(current,draft);
  if(!current||!patch)return;
  if(patch.finish&&!finishAllowed(patch.finish,current.sku)){lookNote.textContent='Midnight feathers are a Deluxe finish.';return;}
  void act('wardrobe',{id:current.id,revision:current.wardrobe_revision,patch}).then(()=>{draft={};paintShop();});
 });
 laserToggle.addEventListener('change',()=>{if(!current||buyMode)return;draft={...draft,laser:laserToggle.checked?1:0};paintShop();});
 for(const input of host.querySelectorAll('[data-look-slider]')){
  input.addEventListener('input',()=>{if(!current||buyMode)return;draft={...draft,[input.dataset.lookSlider]:Number(input.value)};paintLookSliders();paintStage();syncLookSave();});
  input.addEventListener('change',()=>{if(!current||buyMode)return;draft={...draft,[input.dataset.lookSlider]:Number(input.value)};paintShop();});
 }
 host.addEventListener('toggle',syncStageRun);
 return {refresh,browse(intent){if(intent==='buy')selectTab(BUY_TAB);else if(intent==='upgrade'){buyMode=false;paintShop();}},snapshot:()=>auth===session()?current:null};
}
