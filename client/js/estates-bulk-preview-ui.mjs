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
 form.append(modeLabel,tierLabel,districtLabel,quantityLabel,button,hint);
 function sync(){
  const isQuantity=mode.value==='quantity';
  tier.disabled=quantity.disabled=!isQuantity;tierLabel.hidden=quantityLabel.hidden=!isQuantity;
  district.required=mode.value==='all-district';
 }
 mode.addEventListener('change',sync);sync();
 form.addEventListener('submit',e=>{
  e.preventDefault();list.replaceChildren();
  const selection=selectEstateLots(lots,{mode:mode.value,tier:tier.value,district:district.value||null,quantity:quantity.valueAsNumber},unavailable);
  if(!selection.ok){
   summary.textContent=selection.error==='insufficient_available'?selection.available+' released lots available. Nothing was reserved.':
    selection.error==='selection_too_large'?'This selection exceeds '+BULK_MAX+' lots. Narrow the selection.':'This selection couldn’t be reviewed.';return;
  }
  const estimate=estimateEstateCart(lots,tiers,selection.ids);
  if(!estimate.ok){summary.textContent='This estimate could not be verified. Nothing was reserved.';return;}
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
