import { MAX_FOLLOWERS } from './roost-city-flock-core.mjs';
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
 <label>Race and train <select data-flock-select><option value="">Practice chicken · free</option></select></label>
 <label data-flock-follow-row hidden>City followers <select data-flock-follow>
   <option value="off">Stay at the Roost</option>
   <option value="one">Walk selected chicken</option>
   <option value="flock">Walk the flock</option>
 </select><small>Other players nearby can see your followers. Use Toss feed on foot. No tokens or stats change.</small></label>
 <div class="actions" data-flock-buy hidden>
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
 </div>`;
 const q=sel=>host.querySelector(sel),msg=q('[data-flock-note]'),selector=q('[data-flock-select]');
 const follow=q('[data-flock-follow]'),followRow=q('[data-flock-follow-row]');
 const buy=q('[data-flock-buy]'),progress=q('[data-flock-progress]'),link=q('[data-flock-link]');
 const rename=q('[data-flock-rename]'),name=q('[data-flock-name]'),save=q('[data-flock-save]');
 const skillArea=q('[data-skill-upgrade]'),skillBuy=q('[data-skill-buy]'),skillTotal=q('[data-skill-total]'),skillMax=q('[data-skill-max]');
 const skillProgress=q('[data-skill-progress]'),skillLink=q('[data-skill-link]'),skillCheck=q('[data-skill-check]');
 const pendingText=q('[data-skill-order-summary]');
 const rows=Object.entries(labels).map(([key,label])=>{
  const row=document.createElement('label'),title=document.createElement('span'),input=document.createElement('input'),ticks=document.createElement('span'),out=document.createElement('output'),track=document.createElement('span');
  row.className='roost-skill-row';title.textContent=label;input.type='range';input.min='0';input.max='3';input.step='1';input.value='0';input.dataset.skill=key;
  input.setAttribute('aria-label',label+' levels to add');ticks.className='roost-skill-ticks';ticks.setAttribute('aria-hidden','true');track.append(input,ticks);row.append(title,track,out);q('[data-skill-sliders]').append(row);
  input.addEventListener('input',paintTotal);return {key,input,ticks,out,xp:0};
 });
 let presentedBird=null,unitPrice=0;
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
  followRow.hidden=!birds.length;
  follow.options[1].disabled=!current;
  follow.options[2].disabled=birds.length<2;
  follow.options[2].textContent='Walk the flock · up to '+MAX_FOLLOWERS;
  try{
    const mode=localStorage.getItem('bc.roost.follow.'+account);
    follow.value=['one','flock'].includes(mode)?mode:'off';
    if(follow.selectedOptions[0]?.disabled)follow.value='off';
  }catch{follow.value='off';}
  skillArea.hidden=!current||skills.enabled!==true||!!skillOrder||!!order;
  const xp=getXp(),next=current?.id??null;
  unitPrice=Number.isSafeInteger(Number(skills.price))&&Number(skills.price)>0&&Number(skills.price)<=Math.floor(Number.MAX_SAFE_INTEGER/12)?Number(skills.price):0;
  for(const row of rows){
   const {input,key,ticks}=row;
   row.xp=Math.max(0,Math.min(24,Number(xp?.[key])||0));
   const max=Math.ceil((24-row.xp)/8),pick=presentedBird===next?Math.min(max,Number(input.value)):0;
   input.max=String(max);input.value=String(pick);input.disabled=!max||!current;
   ticks.replaceChildren(...Array.from({length:max+1},(_,j)=>{const dot=document.createElement('span');dot.textContent=String(j);return dot;}));
  }
  presentedBird=next;paintTotal();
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
   if(r.data.status==='paid'&&r.data.bird?.id){putPick(account,r.data.bird.id);await refresh();msg.textContent='Payment confirmed. Your chicken is ready to race.';return;}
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
 follow.addEventListener('change',()=>{
   if(!account || follow.selectedOptions[0]?.disabled)return;
   if(current)putPick(account,current.id);
   try{localStorage.setItem('bc.roost.follow.'+account,follow.value);}catch{}
   msg.textContent=follow.value==='off'?'Your owned chickens will stay at the Roost.':
    'Your followers will join you on foot. Other players nearby can see them.';
 });
 selector.addEventListener('change',()=>{if(account)putPick(account,selector.value||'practice');publish();});
 for(const b of buy.querySelectorAll('button'))b.addEventListener('click',()=>void act('quote',{sku:b.dataset.buy}));
 q('[data-flock-check]').addEventListener('click',()=>{if(order)void act('check',{id:order.id});});
 skillMax.addEventListener('click',()=>{for(const {input} of rows)input.value=input.max;paintTotal();});
 skillBuy.addEventListener('click',()=>{const levels=selectedLevels();if(current&&skills.enabled&&!skillOrder&&Object.keys(levels).length)void act('train/quote',{bird:current.id,sku:'bundle',levels});});
 skillCheck.addEventListener('click',()=>{if(skillOrder)void act('train/check',{id:skillOrder.id});});
 save.addEventListener('click',()=>{if(current)void act('wardrobe',{id:current.id,revision:current.wardrobe_revision,patch:{name:name.value}});});
 return {refresh,snapshot:()=>auth===session()?current:null};
}
