import {DEV_MIN_XRP,readEstateDevSpend,reviewEstateProjectFunding} from './estates-bulk-project-funding.mjs';
import { BULK_MAX, selectEstateLots, estimateEstateCart } from './estates-bulk-cart.mjs';

// Read-only bulk cart prototype. Embedders supply a local, versioned catalog
// fixture; there are no network requests or wallet actions from this view.
export function mountEstateBulkPreview(host,{lots=[],tiers=[],unavailable=[]}={}){
 const d=host.ownerDocument;
 const node=(tag,text)=>{const e=d.createElement(tag);if(text!=null)e.textContent=text;return e;};
 const form=node('form'),out=node('section'),summary=node('p'),list=node('ul');
 const mode=node('select'),tier=node('select'),district=node('select'),quantity=node('input');
 const title=node('h2','Estates bulk cart preview');
 const subtitle=node('p','Planning only. No lots are reserved, and nothing is sent to Xaman.');
 summary.setAttribute('aria-live','polite');list.setAttribute('aria-label','Tier totals');out.append(summary,list);
 const mkOption=(el,value,label)=>{const o=node('option',label);o.value=value;el.append(o);};
 const field=(label,el)=>{const l=node('label',label+' ');l.append(el);return l;};
 for(const [k,label] of [['quantity','Quantity by property type'],['all-homes','All available houses and mansions'],['all-district','All available in a district']])mkOption(mode,k,label);
 for(const t of tiers)mkOption(tier,t.id,t.label||t.id);
 mkOption(district,'','All districts');
 for(const id of [...new Set(lots.map(p=>p.district).filter(Boolean))])mkOption(district,id,id);
 quantity.type='number';quantity.min='1';quantity.max=String(BULK_MAX);quantity.step='1';quantity.value='1';
 const modeLabel=field('Selection',mode),tierLabel=field('Property type',tier),districtLabel=field('District',district),quantityLabel=field('Quantity',quantity);
 const button=node('button','Review estimate');button.type='submit';
 const hint=node('p','The selection is checked again at checkout. A conflict will require a fresh review.');
 const funding=node('select');mkOption(funding,'xrp','XRP (default)');mkOption(funding,'request_project_token','Request a project-token payment route');
 mkOption(funding,'request_payout_token','Request a custom payout token');
 const history=node('select');mkOption(history,'0','No past purchases');mkOption(history,'75','One verified 75 XRP purchase (sample)');
 const buyer='rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
 const sampleReceipt={buyer,hash:'A'.repeat(64),kind:'primary',state:'settled',currency:'XRP',amountDrops:'75000000',validated:true};
 const asset=node('fieldset'),issuer=node('input'),currency=node('input'),ack=node('input');
 issuer.maxLength=35;issuer.autocomplete='off';issuer.spellcheck=false;issuer.required=true;currency.maxLength=40;currency.required=true;ack.type='checkbox';
 const fundingLabel=field('Option to review',funding),historyLabel=field('Example purchase history',history);
 const risk=node('p','Optional and subject to review. A trustline requires XRP reserve; issuer restrictions can freeze or prevent token use. Thin liquidity, conversion fees and price movement can make the route unavailable. Pool positions can lose value. No funds, roles, or approvals are created here.');
 asset.append(node('legend','Optional XRPL project token'),field('Issuer address',issuer),field('Currency code',currency),risk,
  field('I understand this requests a review only',ack));
 const fundingNote=node('p');out.append(fundingNote);
 form.append(modeLabel,tierLabel,districtLabel,quantityLabel,fundingLabel,historyLabel,asset,button,hint);
 function fundingSync(){
  const alt=funding.value!=='xrp';
  asset.hidden=!alt;asset.disabled=!alt;
  ack.checked=false;sync();
 }
 funding.addEventListener('change',fundingSync);
 form.addEventListener('input',()=>{summary.textContent='';fundingNote.textContent='';list.replaceChildren();});
 form.addEventListener('change',()=>{summary.textContent='';fundingNote.textContent='';list.replaceChildren();});
 function sync(){
  const payoutOnly=funding.value==='request_payout_token',isQuantity=mode.value==='quantity'&&!payoutOnly;
  mode.disabled=district.disabled=payoutOnly;modeLabel.hidden=districtLabel.hidden=payoutOnly;
  tier.disabled=quantity.disabled=!isQuantity;tierLabel.hidden=quantityLabel.hidden=!isQuantity;
  district.required=!payoutOnly&&mode.value==='all-district';
  button.textContent=payoutOnly?'Review payout preference':'Review estimate';
 }
 mode.addEventListener('change',sync);fundingSync();
 form.addEventListener('submit',e=>{
  e.preventDefault();list.replaceChildren();fundingNote.textContent='';
  const settledPrimaryDrops=readEstateDevSpend(buyer,history.value==='75'?[sampleReceipt]:[]);
  const options={settledPrimaryDrops,route:funding.value,issuer:issuer.value,currency:currency.value,acknowledged:ack.checked};
  const issue=review=>review.error==='minimum_not_met'?'This request requires '+DEV_MIN_XRP+' XRP in qualifying primary purchases.':
    review.error==='review_required'?'Read and acknowledge the project-token implications to preview a request.':
    'Enter both a classic issuer address and a valid issued-token currency code.';
  if(funding.value==='request_payout_token'){
   const review=reviewEstateProjectFunding({count:0,...options});
   summary.textContent=review.ok?'Payout preference review: '+review.asset.currency+' issued by '+review.asset.issuer+'. Nothing has been changed.':issue(review);
   fundingNote.textContent='Example settled primary purchases: '+(history.value==='75'?'75':'0')+' XRP. An approved token and trustline are required. A preference neither creates rewards nor changes eligibility; payouts can be zero.';
   return;
  }
  const selection=selectEstateLots(lots,{mode:mode.value,tier:tier.value,district:district.value||null,quantity:quantity.valueAsNumber},unavailable);
  if(!selection.ok){
   summary.textContent=selection.error==='insufficient_available'?selection.available+' released lots available. Nothing was reserved.':
    selection.error==='selection_too_large'?'This selection exceeds '+BULK_MAX+' lots. Narrow the selection.':'This selection couldn’t be reviewed.';return;
  }
  const estimate=estimateEstateCart(lots,tiers,selection.ids);
  if(!estimate.ok){summary.textContent='This estimate could not be verified. Nothing was reserved.';return;}
  const review=reviewEstateProjectFunding({count:estimate.count,plannedDrops:estimate.totalDrops,...options});
  if(!review.ok){summary.textContent=issue(review);return;}
  fundingNote.textContent=(review.meetsDevMinimum?'Example history meets the 75 XRP DEV threshold, no repurchase needed. ':
   review.wouldMeetDevMinimum?'Would reach the proposed 75 XRP DEV threshold if the purchase settles. ':
   'The proposed DEV minimum is 75 XRP in verified primary purchases, including earlier purchases. ')+
   (review.route==='xrp'?'XRP is the selected route.':
   'Review only for '+review.asset.currency+' issued by '+review.asset.issuer+'. Proposed split after applicable costs: 50% project token/PLX, 45% IMG/PLX, 2.5% IMG/XRP, 2.5% IMG/RLUSD. No project-token quote or pool approval.');
  const number=new Intl.NumberFormat('en-US'),fmt=x=>number.format(BigInt(x));
  summary.textContent=fmt(estimate.count)+(estimate.count===1?' lot · ':' lots · ')+fmt(estimate.totalXrp)+' XRP estimate before network fees.';
  for(const part of estimate.groups){
   const label=tiers.find(t=>t.id===part.tier)?.label||part.tier;
   list.append(node('li',label+': '+fmt(part.count)+' at '+fmt(part.unitPriceXrp)+' XRP each'));
  }
 });
 host.replaceChildren(title,subtitle,form,out);
 return {form,summary,dispose:()=>host.replaceChildren()};
}
