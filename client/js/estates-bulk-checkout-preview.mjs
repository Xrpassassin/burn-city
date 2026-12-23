// Draft preview UI for the Estates bulk DEV checkout. Talks only to the localhost preview server.
const $=id=>document.getElementById(id);
const api=async(route,body)=>{const r=await fetch('./preview-api/'+route,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{});
 const j=await r.json();if(!r.ok)throw Error(j.error||'request_failed');return j;};
const short=w=>w.slice(0,6)+'…'+w.slice(-4);
const xrp=d=>(Number(d)/1e6).toLocaleString('en-US')+' XRP';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let state=null,current=null;
const status=(text,bad=false)=>{$('bulk-status').textContent=text;$('bulk-status').classList.toggle('bulk-error',bad);};
function modeChanged(){const m=$('bulk-mode').value;$('bulk-top-label').hidden=m!=='top';$('bulk-selected-label').hidden=m!=='selected';}
function planTable(view){
 const byLot=new Map();
 for(const a of view.distribution.assignments)for(const id of a.propertyIds)byLot.set(id,a.wallet);
 const owners=new Map(view.titles.map(t=>[t.property_id,t.owner]));
 return '<table><thead><tr><th>Permanent lot ID</th><th>'+(view.titles.length?'Owner':'Goes to')+'</th><th>DEV area</th></tr></thead><tbody>'+
  view.lots.map(id=>'<tr><td>'+esc(id)+'</td><td>'+esc(short(owners.get(id)??byLot.get(id)??view.dev))+'</td><td>'+esc(view.batchId.slice(0,11))+'</td></tr>').join('')+
  '</tbody></table>';
}
function renderReview(view){
 current=view;
 const gifted=view.distribution.assignments.reduce((n,a)=>n+a.propertyIds.length,0);
 $('bulk-result').innerHTML='<h2>2 · Review</h2><p class="caption">'+view.lots.length+' connected Cedar lots · '+xrp(view.totalDrops)+
  ' · '+gifted+' planned for '+view.distribution.assignments.length+' recipients · '+(view.lots.length-gifted)+' kept by the DEV. Nobody owns anything until the ledger payment is validated.</p>'+
  planTable(view)+'<p><button type="button" id="bulk-settle">Simulate signed payment and settle</button></p>';
 $('bulk-settle').onclick=settle;
}
async function settle(){
 $('bulk-settle').disabled=true;
 try{
  const s=await api('settle',{batchId:current.batchId,dev:$('bulk-dev').value});
  const owners=new Set(s.titles.map(t=>t.owner));
  $('bulk-result').innerHTML='<h2>3 · Settled</h2><p class="caption" id="bulk-settled">'+s.titleCount+' permanent titles issued from one validated receipt '+esc(s.paymentTx.slice(0,10))+
   '… · '+owners.size+' owner wallet(s) · replaying the same receipt issued '+ (s.replayRejectedAsDuplicate?'nothing new (duplicate rejected)':'unexpected titles')+'.</p>'+planTable(s);
  status('Settled. Recipients are owners automatically.');
 }catch(e){status('Settlement refused: '+e.message,true);$('bulk-settle').disabled=false;}
}
$('bulk-mode').onchange=modeChanged;
$('bulk-form').onsubmit=async e=>{
 e.preventDefault();$('bulk-result').innerHTML='';status('Reserving connected lots…');
 const mode=$('bulk-mode').value;
 try{
  const view=await api('checkout',{dev:$('bulk-dev').value,quantity:Number($('bulk-quantity').value),mode,
   top:Number($('bulk-top').value),selected:[...$('bulk-selected').selectedOptions].map(o=>o.value)});
  renderReview(view);status('Lots held. Review the plan before paying.');
 }catch(err){
  const msg={dev_qualification_required:'Distributing to holders needs 75 XRP of settled primary purchases. Choose “Keep all lots myself” or a qualified DEV.',
   invalid_bulk_checkout:'Choose between 1 and 150 lots.',invalid_selection:'Pick at least one wallet.',not_enough_holders:'Not enough eligible holders.'}[err.message]||err.message;
  status(msg,true);
 }
};
try{
 state=await api('state');
 $('bulk-selected').replaceChildren(...state.holders.map((w,i)=>new Option('#'+(i+1)+' · '+short(w),w)));
 modeChanged();
}catch{status('Open this page from the local preview server.',true);}
