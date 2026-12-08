const API='/api/roost-flock';
const ORD=/^RC[0-9A-F]{24}$/;
const SKILL_ORDER=/^RS[0-9A-F]{24}$/;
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
 <div class="actions" data-flock-buy hidden>
   <button type="button" data-buy="starter">Starter · 1 BLACK</button>
   <button type="button" data-buy="deluxe">Deluxe · 5 BLACK</button>
 </div>
 <div class="actions" data-flock-progress hidden>
   <a data-flock-link hidden target="_blank" rel="noopener noreferrer">Review in Xaman</a>
   <button type="button" data-flock-check>Check payment</button>
 </div>
 <div class="actions" data-skill-upgrade hidden>
   <label>Skill <select data-skill-select></select></label>
   <button type="button" data-skill-buy>Add a skill level</button>
 </div>
 <div class="actions" data-skill-progress hidden>
   <a data-skill-link hidden target="_blank" rel="noopener noreferrer">Review KYC3 upgrade in Xaman</a>
   <button type="button" data-skill-check>Check skill payment</button>
 </div>
 <div class="actions" data-flock-rename hidden>
   <label>Name <input data-flock-name maxlength="44" autocomplete="off"></label>
   <button type="button" data-flock-save>Save name</button>
 </div>`;
 const q=sel=>host.querySelector(sel),msg=q('[data-flock-note]'),selector=q('[data-flock-select]');
 const buy=q('[data-flock-buy]'),progress=q('[data-flock-progress]'),link=q('[data-flock-link]');
 const rename=q('[data-flock-rename]'),name=q('[data-flock-name]'),save=q('[data-flock-save]');
 const skillArea=q('[data-skill-upgrade]'),skillSelect=q('[data-skill-select]'),skillBuy=q('[data-skill-buy]');
 const skillProgress=q('[data-skill-progress]'),skillLink=q('[data-skill-link]'),skillCheck=q('[data-skill-check]');
 let auth='',account='',birds=[],order=null,skills={},skillOrder=null,enabled=false,busy=false,current=null,stamp=0,pendingRefresh=null;
 const publish=()=>{
  current=birds.find(b=>b.id===selector.value)??null;
  rename.hidden=!current;name.value=current?.name||'';
  onSelect(current);
  skillArea.hidden=!current||skills.enabled!==true||!!skillOrder||!!order;
  const xp=getXp();
  skillSelect.replaceChildren(...Object.entries(labels).filter(([k])=>(xp?.[k]??0)<24).map(([k,v])=>new Option(v,k)));
  skillBuy.textContent=`Add one level · ${skills.price??''} KYC3`;
  skillBuy.disabled=!skillSelect.options.length;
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
  const trainHref=skillOrder?safeLink(skills.link):null;skillLink.hidden=!trainHref;
  if(trainHref)skillLink.href=trainHref;else skillLink.removeAttribute('href');
  skillProgress.hidden=!skillOrder;
  msg.textContent=order||skillOrder?'After signing in Xaman, return here and tap Check payment to finish. Don’t pay twice.':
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
  busy=true;const n=++stamp;
  try{
   const r=await get('/'+action,data,token);
   if(n!==stamp||token!==session())return;
   if(!r.ok){
    msg.textContent=r.data.error==='black_balance_required'?'You need the matching BLACK trustline and enough BLACK.':
      r.data.error==='kyc3_balance_required'?'You need the matching KYC3 trustline and enough KYC3.':
      r.data.error==='kyc3_receive_unavailable'?'The Estates wallet cannot receive this KYC3 payment right now. Nothing was sent.':
      r.data.error==='roost_checkout_disabled'?'This checkout is not available.':'The request wasn’t verified. Don’t send another payment.';
    return;
   }
   if(r.data.status==='paid'&&action==='train/check'){
    await refresh();msg.textContent='KYC3 payment confirmed. That bird gained one skill level.';return;
   }
   if(r.data.order&&SKILL_ORDER.test(r.data.order.id)){
    skillOrder=r.data.order;skillProgress.hidden=false;skillArea.hidden=true;buy.hidden=true;
    const href=safeLink(r.data.link);skillLink.hidden=!href;if(href)skillLink.href=href;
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
  finally{busy=false;}
 }
 selector.addEventListener('change',()=>{if(account)putPick(account,selector.value||'practice');publish();});
 for(const b of buy.querySelectorAll('button'))b.addEventListener('click',()=>void act('quote',{sku:b.dataset.buy}));
 q('[data-flock-check]').addEventListener('click',()=>{if(order)void act('check',{id:order.id});});
 skillBuy.addEventListener('click',()=>{if(current&&skillSelect.value&&skills.enabled)void act('train/quote',{bird:current.id,sku:skillSelect.value});});
 skillCheck.addEventListener('click',()=>{if(skillOrder)void act('train/check',{id:skillOrder.id});});
 save.addEventListener('click',()=>{if(current)void act('wardrobe',{id:current.id,revision:current.wardrobe_revision,patch:{name:name.value}});});
 return {refresh,snapshot:()=>auth===session()?current:null};
}
