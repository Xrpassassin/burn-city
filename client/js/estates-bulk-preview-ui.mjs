import {DEV_BATCH_MIN,reviewEstateProjectFunding} from './estates-bulk-project-funding.mjs';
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
 const funding=node('select');mkOption(funding,'xrp','XRP (default)');mkOption(funding,'request_project_token','Request a project-token route');
 const asset=node('fieldset'),issuer=node('input'),currency=node('input'),ack=node('input');
 issuer.maxLength=35;issuer.autocomplete='off';issuer.spellcheck=false;issuer.required=true;currency.maxLength=40;currency.required=true;ack.type='checkbox';
 const fundingLabel=field('Payment route preview',funding);
 const risk=node('p','Optional and subject to review. A trustline requires XRP reserve; issuer restrictions can freeze or prevent token use. Thin liquidity, conversion fees and price movement can make the route unavailable. Pool positions can lose value. No funds, roles, or approvals are created here.');
 asset.append(node('legend','Optional XRPL project token'),field('Issuer address',issuer),field('Currency code',currency),risk,
  field('I understand this requests a review only',ack));
 const fundingNote=node('p');out.append(fundingNote);
 form.append(modeLabel,tierLabel,districtLabel,quantityLabel,fundingLabel,asset,button,hint);
 function fundingSync(){
  const alt=funding.value==='request_project_token';
  asset.hidden=!alt;asset.disabled=!alt;
  if(!alt)ack.checked=false;
 }
 funding.addEventListener('change',fundingSync);fundingSync();
 form.addEventListener('input',()=>{summary.textContent='';fundingNote.textContent='';list.replaceChildren();});
 form.addEventListener('change',()=>{summary.textContent='';fundingNote.textContent='';list.replaceChildren();});
 function sync(){
  const isQuantity=mode.value==='quantity';
  tier.disabled=quantity.disabled=!isQuantity;tierLabel.hidden=quantityLabel.hidden=!isQuantity;
  district.required=mode.value==='all-district';
 }
 mode.addEventListener('change',sync);sync();
 form.addEventListener('submit',e=>{
  e.preventDefault();list.replaceChildren();fundingNote.textContent='';
  const selection=selectEstateLots(lots,{mode:mode.value,tier:tier.value,district:district.value||null,quantity:quantity.valueAsNumber},unavailable);
  if(!selection.ok){
   summary.textContent=selection.error==='insufficient_available'?selection.available+' released lots available. Nothing was reserved.':
    selection.error==='selection_too_large'?'This selection exceeds '+BULK_MAX+' lots. Narrow the selection.':'This selection couldn’t be reviewed.';return;
  }
  const estimate=estimateEstateCart(lots,tiers,selection.ids);
  if(!estimate.ok){summary.textContent='This estimate could not be verified. Nothing was reserved.';return;}
  const review=reviewEstateProjectFunding({count:estimate.count,route:funding.value,issuer:issuer.value,currency:currency.value,acknowledged:ack.checked});
  if(!review.ok){
   summary.textContent=review.error==='minimum_not_met'?'Project-token review needs at least '+DEV_BATCH_MIN+' properties in this draft. XRP remains available.':
    review.error==='review_required'?'Read and acknowledge the project-token implications to preview a request.':
    'Enter both a classic issuer address and a valid issued-token currency code.';
   return;
  }
  fundingNote.textContent=(review.meetsDevMinimum?'Meets the proposed '+DEV_BATCH_MIN+'-property DEV minimum if the purchase settles and the project is approved. ':
   'The proposed DEV minimum is '+DEV_BATCH_MIN+' completed purchases in one batch. ')+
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
