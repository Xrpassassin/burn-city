import {HOLDER_COUNTS,makeHolderDistribution} from './estate-holder-distribution.mjs';
if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
 const $=id=>document.getElementById(id),form=document.querySelector('form'),group=$('group'),manual=$('manual'),filter=$('wallet-filter');
 const list=$('wallet-list'),summary=$('summary'),result=$('result'),assignments=$('assignments');
 const chars='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
 const addr=i=>'r'+('Z'.repeat(23))+chars[Math.floor(i/58)]+chars[i%58];
 const owner=addr(190),issuer=addr(191),currency='DEV';
 const rows=Array.from({length:160},(_,i)=>({wallet:addr(i),kind:'wallet',balance:String(1000-i),issuer,currency}));
 const snapshot={issuer,currency,complete:true,ledgerIndex:1,rows};
 const lots=Array.from({length:150},(_,i)=>({id:'CEDAR-'+String(i+1).padStart(4,'0'),owner,available:true}));
 const selected=new Set();
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text??'';return n;};
 for(const size of HOLDER_COUNTS)group.add(new Option('Top '+size+' holders',String(size)));
 summary.textContent=lots.length+' example lots available.';
 function invalidate(){result.hidden=true;assignments.replaceChildren();summary.textContent='Review the updated plan to see assignments.';}
 function count(){ $('selected-count').textContent=selected.size+' wallets selected.'; }
 function showWallets(){
  list.replaceChildren();const term=filter.value.trim().toLowerCase();
  for(const [i,{wallet}] of rows.entries()){
   const title='Holder '+(i+1)+' · '+wallet;
   if(!title.toLowerCase().includes(term))continue;
   const l=el('label'),c=el('input');c.type='checkbox';c.checked=selected.has(wallet);
   c.onchange=()=>{if(c.checked)selected.add(wallet);else selected.delete(wallet);count();invalidate();};
   l.append(c,el('span',title));list.append(l);
  }
  if(!list.childElementCount)list.append(el('p','No sample wallets match.'));
  count();
 }
 group.onchange=()=>{manual.hidden=group.value!=='selected';invalidate();};
 filter.oninput=showWallets;
 $('quantity').oninput=invalidate;
 const copy={
  plan_limit:'A plan can assign at most 150 lots. Choose fewer holders or fewer lots per holder.',
  insufficient_lots:'There aren’t enough eligible lots for this plan.',
  invalid_selection:'Select at least one and no more than 150 sample wallets.',
  not_enough_holders:'There aren’t enough eligible wallets to fill that ranked group.'
 };
 form.addEventListener('submit',event=>{
  event.preventDefault();result.hidden=true;assignments.replaceChildren();
  const isManual=group.value==='selected';
  const plan=makeHolderDistribution({owner,snapshot,lots,mode:isManual?'selected':'top',top:Number(group.value),selected:[...selected],perHolder:$('quantity').valueAsNumber});
  if(!plan.ok){summary.textContent=copy[plan.error]??'The sample plan could not be reviewed.';return;}
  summary.textContent=plan.assignedCount+' lots · '+plan.assignments.length+' holders · '+plan.remaining+' lots unassigned. Nothing sent.';
  for(const row of plan.assignments)assignments.append(el('li',row.wallet+' → '+row.propertyIds.join(', ')));
  result.hidden=false;
 });
 form.hidden=false;showWallets();
}
