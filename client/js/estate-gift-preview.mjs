import {giftDemoRows,giftDemoToken,selectableGiftHolders} from './estate-gift-holders.mjs';

const ACCOUNT=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

// Preview checks format only. Production must validate the checksum server-side
// and require the exact recipient wallet to accept after signing in.
export function giftPreviewRecipient(raw,owner){
 const destination=String(raw??'').trim();
 if(!ACCOUNT.test(destination))return {error:'Enter a classic XRPL wallet address beginning with r.'};
 if(destination===owner)return {error:'Choose a wallet other than the current owner.'};
 return {destination};
}

export function mountEstateGiftPreview(card,{propertyId,address,owner,onCurrentWallet}){
 if(!ACCOUNT.test(owner??''))return;
 const doc=card.ownerDocument;
 const element=(tag,value)=>{const node=doc.createElement(tag);if(value)node.textContent=value;return node;};
 const button=(label,fn)=>{const node=element('button',label);node.type='button';node.addEventListener('click',fn);return node;};
 const details=element('details'),status=element('p'),summary=element('summary','Send Estate · preview');
 status.setAttribute('role','status');
 details.append(summary,element('p','Rehearsal only. Nothing is sent, no XRP is charged, and ownership and rewards won’t change.'));
 const form=element('form'),label=element('label','Recipient XRPL wallet'),input=element('input');
 input.type='text';input.required=true;input.maxLength=64;input.autocomplete='off';input.spellcheck=false;
 input.setAttribute('autocapitalize','none');input.style.cssText='display:block;width:100%;max-width:100%;box-sizing:border-box;min-height:44px';
 label.append(input);form.append(label,element('p','Use a wallet the recipient controls, not an exchange deposit address.'));
 const submit=element('button','Review gift');submit.type='submit';form.append(submit);
 const picker=element('details'),items=element('div'),searchStatus=element('p');
 picker.append(element('summary','Pick a token holder · sample data'));
 const project=element('form');
 function textField(title){
  const label=element('label',title),field=element('input');
  field.type='text';field.autocomplete='off';field.spellcheck=false;field.required=true;
  field.style.cssText='display:block;width:100%;box-sizing:border-box;min-height:44px';
  label.append(field);project.append(label);
  return field;
 }
 const issuer=textField('XRPL token issuer (CA)'),currency=textField('Currency code');
 issuer.value=giftDemoToken.issuer;currency.value=giftDemoToken.currency;
 issuer.maxLength=35;currency.maxLength=40;
 const lookup=element('button','Show sample holders');lookup.type='submit';project.append(lookup);
 searchStatus.setAttribute('role','status');
 picker.append(element('p','Example balances only. This preview doesn’t fetch actual holders. Pools, exchange accounts and unverified accounts are excluded.'),project,searchStatus,items);
 function clearHolders(){items.replaceChildren();searchStatus.textContent='';}
 issuer.addEventListener('input',clearHolders);currency.addEventListener('input',clearHolders);
 project.addEventListener('submit',e=>{
  e.preventDefault();clearHolders();
  if(!current()){searchStatus.textContent='Wallet changed. Refresh Estates before continuing.';return;}
  const asset={issuer:issuer.value.trim(),currency:currency.value.trim().toUpperCase()};
  if(asset.issuer!==giftDemoToken.issuer||asset.currency!==giftDemoToken.currency){
   searchStatus.textContent='Only the displayed demo token is available in this rehearsal.';return;
  }
  const candidates=selectableGiftHolders(giftDemoRows,{...asset,owner});
  searchStatus.textContent=candidates.length+' selectable sample wallets. Choose one for this Estate.';
  for(const row of candidates){
   const pick=button(row.address+' · '+row.balance+' '+row.currency,()=>{
    if(!current())return;
    input.value=row.address;picker.open=false;input.focus();
   });
   pick.style.overflowWrap='anywhere';items.append(pick);
  }
 });
 const review=element('section');review.hidden=true;review.style.overflowWrap='anywhere';
 details.append(picker,form,review,status);
 const current=()=>onCurrentWallet()===owner;
 function reset(){review.replaceChildren();review.hidden=true;form.hidden=false;picker.hidden=false;input.focus();}
 form.addEventListener('submit',e=>{
  e.preventDefault();
  if(!current()){status.textContent='Wallet changed. Refresh Estates before continuing.';return;}
  const result=giftPreviewRecipient(input.value,owner);
  if(result.error){status.textContent=result.error;return;}
  status.textContent='';form.hidden=true;picker.hidden=true;review.hidden=false;
  review.replaceChildren(
   element('h4','Review one Estate'),
   element('p',address+' · '+propertyId),
   element('p','From: '+owner),
   element('p','To: '+result.destination),
   element('p','Gift price: 0 XRP. In a live flow the destination wallet would sign in and accept before ownership moves.'),
   element('p','Unpaid rewards and future payout rights need separate rules before gifting can go live.'),
   button('Back',reset),
   button('Finish rehearsal',()=>{
    if(!current()){status.textContent='Wallet changed. Refresh Estates before continuing.';return;}
    review.replaceChildren();review.hidden=true;form.hidden=false;picker.hidden=false;input.value='';
    status.textContent='Rehearsal complete. No invite was sent and no ownership or rewards changed.';
   })
  );
  review.querySelector('button')?.focus();
 });
 card.append(details);
 return details;
}
