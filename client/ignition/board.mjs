import { entryTotals, filterRows, ledgerTxUrl, normalizeFeed, STATUS_LABELS } from './feed-core.mjs';
const $=id=>document.getElementById(id);
const list=$('entries'),empty=$('empty'),summary=$('feed-message'),refresh=$('refresh');
const controls=document.querySelector('.filters');
const fmt=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});
let model,filter='all';

function el(tag,cls,value) {
  const o=document.createElement(tag);
  if(cls)o.className=cls;
  if(value!=null)o.textContent=value;
  return o;
}
function receipt(label,tx){
  const link=el('a',null,label+' ↗');
  link.href=ledgerTxUrl(tx);link.target='_blank';link.rel='noopener noreferrer';
  return link;
}
function rowCard(r){
  const item=el('li','entry'),head=el('div','entry-top'),tag=el('span','badge',STATUS_LABELS[r.status]);
  tag.dataset.status=r.status;
  head.append(el('strong','symbol',r.ticker),tag);
  const issuer=el('p',null,'Issuer: '+r.issuer);
  const foot=el('div','entry-foot');
  foot.append(receipt('Launch receipt',r.launchTx));
  if(r.poolTx)foot.append(receipt('Pool receipt',r.poolTx));
  item.append(head,issuer,foot);
  return item;
}
function render(){
  const connected=model?.state==='connected',rows=model?.rows??[],counts=entryTotals(rows);
  $('n-all').textContent=connected?String(counts.all):'—';
  $('n-wait').textContent=connected?String(counts.queue):'—';
  $('n-pools').textContent=connected?String(counts.pool):'—';
  $('ignite-tag').textContent=model?.igniteAsset?'Issuer listed':'Upcoming';
  if(model?.igniteAsset)$('ignite-tag').title=model.igniteAsset.issuer;
  else $('ignite-tag').removeAttribute('title');
  controls.hidden=!connected||rows.length===0;
  controls.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
  const visible=filterRows(rows,filter);
  list.replaceChildren(...visible.map(rowCard));empty.hidden=visible.length>0;
  if(model?.state==='not_connected'){
    summary.textContent='Waiting for the verified Bitx feed.';
    empty.textContent='The live queue will appear once the Bitx feed is connected. No pool activity is being claimed.';
  }else if(connected){
    summary.textContent=(model.stale?'Feed is stale. Last published ':'Last published ')+fmt.format(model.asOf)+' UTC.';
    empty.textContent=rows.length?'No launches match this filter.':'No verified launches have been published yet.';
  }else{
    summary.textContent='Launch status is unavailable.';
    empty.textContent='The board could not verify its feed format or reach the feed. Try refreshing.';
  }
}
async function load(){
  refresh.disabled=true;
  try{
    const res=await fetch('./feed.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!res.ok)throw Error('Feed unavailable');
    model=normalizeFeed(await res.json());
  }catch{model=null;}
  finally{render();refresh.disabled=false;}
}
controls.addEventListener('click',event=>{
  const button=event.target.closest('button[data-filter]');
  if(button){filter=button.dataset.filter;render();}
});
refresh.addEventListener('click',load);
load();
