import {estateFundingRoute} from './estate-funding-route.mjs';
// The server owns price, reservations, signing identity and settlement status.
export function mountEstatePurchase(container,propertyId,{api='https://burn-city-game.fly.dev',fetcher=fetch,storage=localStorage,onSettled=()=>{},onAuthenticated=()=>{}}={}){
 const section=document.createElement('section');section.style.cssText='padding:12px;border:1px solid #ffb45b66;border-radius:10px;margin-top:12px';
 const title=document.createElement('h3');title.textContent='Virtual Estate details · '+propertyId;
 const note=document.createElement('p');note.setAttribute('role','status');note.setAttribute('aria-live','polite');
 const extraIncome=document.createElement('p');extraIncome.textContent='Purchasing provides virtual, in-game property access only. It is not real estate, ownership of treasury funds, or an AMM liquidity position. Check access terms and service availability before purchasing.';
 const funding=document.createElement('p');funding.dataset.estateFundingRoute='';funding.textContent='Checking current funding route…';
 const actions=document.createElement('div');actions.style.cssText='display:grid;gap:8px';const terms=document.createElement('p');terms.textContent='No financial return, yield, APY, or reward is promised with a property purchase. Any separately authorized discretionary bonus may be zero, delayed, suspended, or never offered; rewards are never guaranteed. Buying property does not itself create a claim on future profits, treasury reserves or pooled assets. Existing verified payment obligations, if any, are accounted for separately.';section.append(title,funding,terms,extraIncome,note,actions);container.append(section);
 let distributionsActive=false,xrpProfitActive=false;const payoutNote=()=>distributionsActive?'Separate bonus processing is active, but no reward amount or timing is guaranteed.':'Separate discretionary bonuses are currently unavailable; purchases do not create bonus entitlements.';
 const sessionToken=storage.getItem('bcToken');
 let wallet='signed-in';try{wallet=JSON.parse(atob((storage.getItem('bcToken')||'').split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))).acct||wallet;}catch{}
 const key='bcEstatePurchase:'+propertyId+':'+wallet;let reservationId=storage.getItem(key)||'',busy=false;
 async function request(path,body){const token=storage.getItem('bcToken');if(!token||token!==sessionToken)throw Error('Your wallet changed. Reopen this property to continue.');
  const response=await fetcher(api+'/api/estates'+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(storage.getItem('bcToken')!==sessionToken)throw Error('Your wallet changed. Reopen this property to continue.');if(!response.ok&&response.status!==202){const messages={img_trustline_unavailable:'The IMG trustline check is temporarily unavailable. Try again shortly.',img_trustline_frozen:'Your IMG trustline is frozen. Choose XRP rewards or contact the issuer.',trustline_limit_review_required:'Your IMG trust limit needs review in Xaman.',trustline_request_pending:'An IMG trustline request is being prepared. Check again shortly.',estate_treasury_cannot_purchase:'Choose a purchasing wallet different from the Estates treasury.',estate_sales_disabled:'Property purchases are not enabled yet.',estate_treasury_paused:'Purchases are paused while treasury activity is reviewed.',property_already_owned:'This property already has an owner.',property_reserved:'This property is currently reserved.',property_pending_payment_review:'This property is waiting for review of an earlier payment.',payment_not_signed_or_submitted:'Approve the payment in Xaman, then check again.',sign_in_with_xaman:'Sign in again with Xaman to continue.',slow_down:'Please wait before checking again.',reservation_not_active:'Your reservation expired. Reopen this property to check its payment status.'};const failure=Error(messages[data.error]||'Could not complete this request. Reopen the property to check its current status.');failure.code=data.error;throw failure;}return data;
 }
 function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='padding:12px;border-radius:8px;border:1px solid #ffb45b;background:#332014;color:#ffe0b1;font:700 14px system-ui';b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;try{await fn();}catch(e){note.textContent=e.message;}finally{busy=false;if(b.isConnected)b.disabled=false;}};actions.append(b);return b;}
 function link(label,url){try{const parsed=new URL(url);if(parsed.protocol!=='https:')return;const a=document.createElement('a');a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label;a.style.cssText='display:block;padding:12px;color:#ffd28c';actions.append(a);}catch{}}
 function receipt(data){actions.replaceChildren();note.textContent='Your XRP payment was verified on the ledger and the virtual property was assigned to your wallet. Your access right is shown in your portfolio. '+payoutNote();if(data.txHash||data.paymentTx)link('View verified payment','https://livenet.xrpl.org/transactions/'+(data.txHash||data.paymentTx));storage.removeItem(key);preferences();onSettled();}
 function preferences(){const label=document.createElement('label');label.textContent='IMG/RLUSD profit payout preference ';const select=document.createElement('select');select.style.cssText='font-size:16px;padding:8px;background:#17100d;color:#ffe0b1';for(const [value,text] of [['','Choose a currency'],['IMG','IMG'],['XRP','XRP']]){const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);}label.append(select);actions.append(label);const explanation=document.createElement('p');explanation.textContent='Selecting IMG or XRP does not create any reward entitlement. If a separate bonus is authorized, funded, allocated and paid, delivery requires the applicable trustline and network/conversion costs; verified existing credits remain subject to their recorded settlement status.';actions.append(explanation);mountEstateImgTrustline(actions,select,{request});button('Save payout preference',async()=>{if(!select.value)throw Error('Choose IMG or XRP first.');await request('/payout-preference',{currency:select.value});note.textContent='Payout preference saved. '+payoutNote();});button('Refresh hourly payouts',async()=>{const state=await request('/payouts');distributionsActive=state.distributionsEnabled===true;xrpProfitActive=state.imgXrpProfitDistributionsEnabled===true;extraIncome.textContent='Virtual property is for gameplay access only; there is no financial claim on treasury funds or AMM liquidity. Any separate bonus processing is discretionary and never guaranteed.';let history=section.querySelector('[data-payout-history]');if(!history){history=document.createElement('div');history.dataset.payoutHistory='';section.append(history);}history.replaceChildren();for(const row of (state.payouts||[]).slice(0,10)){const p=document.createElement('p');p.textContent=new Date(row.epoch_start_ms).toLocaleString()+' · '+({queued:'Awaiting payment',preparing:'Preparing payment',submitted:'Awaiting ledger validation',confirmed:'Payment confirmed',held:row.note==='below_net_reward_minimum_carried'?'Accrued for a future payout':'Held for review'}[row.state]||'Pending')+({recipient_img_trustline_unavailable:' · An available IMG trustline is needed in your wallet.',owner_currency_selection_required:' · Choose IMG or XRP above.',unfunded_img_liabilities:' · Awaiting treasury funding.',daily_payment_budget_limit:' · Waiting for the next daily payment budget.',below_xrp_payment_minimum:' · Amount is below the XRP conversion minimum.',below_net_reward_minimum_carried:' · Accrued toward a future payout after fees.',funding_reward_network_fees:' · Funding network fees from earned IMG.',awaiting_net_reward_payment:' · Preparing reward after fees.',reward_transaction_review_required:' · Transaction held for review; no automatic replacement.'}[row.note]||'');history.append(p);}for(const row of (state.xrpProfitPayouts||[]).slice(0,10)){const p=document.createElement('p');const amount=BigInt(row.amount_drops);let label=(amount/1000000n)+'.'+String(amount%1000000n).padStart(6,'0')+' XRP equivalent allocated';if(row.state==='confirmed'&&row.delivered){try{const d=JSON.parse(row.delivered);label=typeof d==='string'?(BigInt(d)/1000000n)+'.'+String(BigInt(d)%1000000n).padStart(6,'0')+' XRP delivered':d.value+' IMG delivered';}catch{label='Delivery requires review';}}p.textContent=(row.payout_policy===2?'IMG/RLUSD profit':'Legacy XRP pool profit')+' · '+label+' · '+(row.carried?'Accrued for a future payout':row.state==='confirmed'?'Payment confirmed':'Awaiting hourly payment');history.append(p);}if(BigInt(state.xrpProfitCreditDrops||'0')>0n){const p=document.createElement('p'),credit=BigInt(state.xrpProfitCreditDrops);p.textContent='Unpaid XRP reward credit: '+(credit/1000000n)+'.'+String(credit%1000000n).padStart(6,'0')+' XRP. Included with a future eligible payout.';history.append(p);}for(const [field,name] of [['rewardXrpCreditDrops','XRP credit'],['rewardImgCreditUnits','IMG credit']])if(BigInt(state[field]||'0')>0n){const p=document.createElement('p'),n=BigInt(state[field]);p.textContent=name+': '+(n/1000000n)+'.'+String(n%1000000n).padStart(6,'0')+'. Retained for your future eligible payout.';history.append(p);}if(history.childElementCount===0)history.textContent='No hourly payouts recorded yet.';note.textContent=payoutNote();});void request('/payout-preference').then(p=>{select.value=p.currency||'';select.dispatchEvent(new Event('change'));}).catch(()=>{});}
 let settled=false,pollTimer=null,pollStarted=0,pollAttempt=0;
 async function check(){const r=await request('/purchase/payment/confirm',{reservationId});if(r.ok){settled=true;stopPolling();receipt(r);return r;}note.textContent=r.pending?'Payment is awaiting ledger validation. Checking automatically…':'Approve the payment in Xaman. This page checks automatically.';return r;}
 // Auto-confirm after signing: the server verifies the ledger payment (including late
 // confirmation of a payment made inside the reservation window). Backoff 3s→30s, stop after 20 min.
 const POLL_DELAYS=[3000,5000,8000,13000,20000,30000],POLL_LIMIT_MS=20*60*1000,RETRYABLE=new Set(['payment_not_signed_or_submitted','slow_down','payment_pending_validation',undefined]);
 function stopPolling(){if(pollTimer)clearTimeout(pollTimer);pollTimer=null;}
 function startPolling(){stopPolling();settled=false;pollStarted=Date.now();pollAttempt=0;schedule();}
 function schedule(){if(settled||!section.isConnected&&pollAttempt>0)return stopPolling();if(Date.now()-pollStarted>POLL_LIMIT_MS){note.textContent='Still waiting for your signed payment. Use “Check signed payment” after approving in Xaman.';return stopPolling();}const delay=POLL_DELAYS[Math.min(pollAttempt,POLL_DELAYS.length-1)];pollAttempt++;pollTimer=setTimeout(poll,delay);}
 async function poll(){pollTimer=null;if(settled)return;if(busy)return schedule();busy=true;try{await check();}catch(e){if(!RETRYABLE.has(e.code)){note.textContent=e.message;stopPolling();return;}}finally{busy=false;}if(!settled)schedule();}
 async function start(){const p=await request('/purchase/payment/start',{reservationId});actions.replaceChildren();note.textContent='Review the XRP amount and treasury destination in Xaman. Ownership is assigned only after ledger verification. This page checks automatically after you sign.';if(p.deeplink)link('Open Xaman to review payment',p.deeplink);button('Check signed payment',check);startPolling();}
 async function signInToBuy(){
  try{
   // Loaded on demand so the purchase panel has no static dependency on the dialog.
   const {openEstateXamanSignIn}=await import('./estates-xaman-signin.mjs');
   await openEstateXamanSignIn({api,storage,opener:document.activeElement,onAuthenticated:()=>{
    // Re-create this section with the newly verified session token. Existing
    // purchase/reservation request guards stay bound to one wallet identity.
    if(section.isConnected){
     const next=section.nextSibling;
     section.remove();
     const fresh=mountEstatePurchase(container,propertyId,{api,fetcher,storage,onSettled,onAuthenticated});
     if(next?.parentNode===container)container.insertBefore(fresh,next);
    }
    onAuthenticated();
   }});
  }catch(error){if(error?.code!=='sign_in_cancelled')throw error;}
 }
 async function signInWithJoey(){
  try{
   const {openEstateJoeySignIn}=await import('./estates-joey-wallet.mjs');
   const signed=await openEstateJoeySignIn({api,storage,opener:document.activeElement,onAuthenticated:()=>{
    if(section.isConnected){
     const next=section.nextSibling;
     section.remove();
     const fresh=mountEstatePurchase(container,propertyId,{api,fetcher,storage,onSettled,onAuthenticated});
     if(next?.parentNode===container)container.insertBefore(fresh,next);
    }
    onAuthenticated();
   }});
   return signed;
  }catch(error){if(error?.code!=='sign_in_cancelled')throw error;}
 }
 const routeReady=fetcher(api+'/api/estates/status',{method:'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)})
  .then(async r=>estateFundingRoute(r.ok?await r.json():null)).catch(()=>estateFundingRoute(null))
  .then(text=>{funding.textContent='Funding route: '+text;});
 async function load(){
  if(!storage.getItem('bcToken')){
   note.textContent='Connect your Xaman wallet to view the server-verified price and purchase availability. Signing in does not reserve a home or authorize a payment.';
   button('Sign in to purchase property',signInToBuy);
   button('Sign in with Joey Wallet',signInWithJoey);
   return;
  }
  const state=await request('');distributionsActive=state.distributionsEnabled===true;xrpProfitActive=state.imgXrpProfitDistributionsEnabled===true;extraIncome.textContent='Virtual property is for gameplay access only; there is no financial claim on treasury funds or AMM liquidity. Any separate bonus processing is discretionary and never guaranteed.';
  const joeyPay=()=>button('Pay with Joey Wallet',async()=>{const {openEstateJoeyPayment}=await import('./estates-joey-wallet.mjs');await openEstateJoeyPayment({api,reservationId,storage});});
  if(reservationId){const state=await request('/purchase/session?reservationId='+encodeURIComponent(reservationId));if(state.ok){if(state.status==='settled'){receipt(state);return;}if(state.status==='expired'){note.textContent='This reservation expired. If you paid before the deadline, your payment is verified and settled automatically; do not pay again.';const lateCheck=async()=>{try{const r=await check();if(r.ok)return;}catch(e){if(!['reservation_not_active','payment_payload_not_found'].includes(e.code))throw e;}const result=await request('/purchase/payment/review',{reservationId});note.textContent=result.status==='already_settled'?'Payment already settled.':result.status==='needs_review'?'Payment verified and held for review. No second payment is needed.':result.status;};button('Check expired payment',lateCheck);if(!busy){busy=true;lateCheck().catch(e=>{note.textContent=e.message;}).finally(()=>{busy=false;});}return;}if(state.status==='reserved'){note.textContent='You have a reserved property. Continue your existing payment; do not create a second one.';button('Continue in Xaman',start);joeyPay();button('Check signed payment',check);startPolling();return;}}}
  if(state.owned?.some(p=>p.propertyId===propertyId)){receipt({});return;}
  const quote=await request('/purchase/quote?propertyId='+encodeURIComponent(propertyId));
  if(!quote.ok){note.textContent=quote.error==='estate_treasury_cannot_purchase'?'Choose a purchasing wallet different from the Estates treasury.':quote.error;return;}
  note.textContent='Virtual property price: '+(BigInt(quote.priceDrops)/1000000n).toString()+' XRP. This purchases gameplay access, not an investment or a payout right. '+payoutNote();
  if(!quote.salesEnabled){note.textContent+=' Purchases are currently disabled; no Xaman payment request can be created.';return;}
  await routeReady;
  const approval=quote.purchaseTerms;
  let termsUrl;try{termsUrl=new URL(approval?.url||'');}catch{}
  if(!approval||!termsUrl||termsUrl.protocol!=='https:'||!approval.version||
     !/^[A-Fa-f0-9]{64}$/.test(approval.digest||'')){
   note.textContent+=' Purchase terms are not ready for review; no payment request is available.';return;
  }
  const acceptance=document.createElement('label');
  acceptance.style.cssText='display:flex;gap:10px;align-items:flex-start;padding:10px 0';
  const confirm=document.createElement('input');confirm.type='checkbox';confirm.style.cssText='margin-top:4px';
  const message=document.createElement('span');message.append('I have reviewed and accept the ');
  const termsLink=document.createElement('a');termsLink.textContent='virtual property purchase terms ('+approval.version+')';
  termsLink.href=termsUrl.href;termsLink.target='_blank';termsLink.rel='noopener noreferrer';
  message.append(termsLink,'. I understand there is no guaranteed reward or investment return.');
  acceptance.append(confirm,message);actions.append(acceptance);
  const reserveButton=button('Reserve and review in Xaman',async()=>{
   if(!confirm.checked)throw Error('Review and accept the purchase terms first.');
   const r=await request('/purchase/reserve',{propertyId,acceptedTerms:true,termsVersion:approval.version,termsDigest:approval.digest});
   reservationId=r.reservationId;storage.setItem(key,reservationId);await start();
  });
  reserveButton.disabled=true;confirm.addEventListener('change',()=>{reserveButton.disabled=!confirm.checked;});
 }
 void load().catch(e=>{
  note.textContent=e.message;
  if(e.code==='sign_in_with_xaman'){
   actions.replaceChildren();
   button('Reconnect Xaman wallet',signInToBuy);
   button('Sign in with Joey Wallet',signInWithJoey);
  }
 });return section;
}

export function mountEstateImgTrustline(container,select,{request,doc=document,alwaysVisible=false}={}){
 let busy=false,disposed=false;
  const box=doc.createElement('div'),status=doc.createElement('p');box.dataset.imgTrustline='';box.append(status);container.append(box);
  const add=(label,fn)=>{const b=doc.createElement('button');b.type='button';b.textContent=label;b.style.cssText='padding:12px;margin:4px 0;font-size:16px';b.onclick=async()=>{if(busy||disposed)return;busy=true;b.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;if(b.isConnected)b.disabled=false;}};box.append(b);return b;};
  const setup=add('Set up IMG trustline in Xaman',async()=>{const r=await request('/img-trustline/start',{});if(r.ready){status.textContent='IMG trustline verified on the ledger. Your wallet can receive IMG.';setup.hidden=true;return;}status.textContent='Review and sign the TrustSet in Xaman. Your wallet pays its network fee and may need additional XRP reserve. This is not a property payment.';let a=box.querySelector('a');if(!a){a=doc.createElement('a');a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open Xaman to enable IMG';box.append(a);}const url=new URL(r.deeplink);if(url.protocol!=='https:'||!['xaman.app','xumm.app'].includes(url.hostname))throw Error('Invalid Xaman link.');a.href=url.href;});
  const check=add('Check IMG trustline',async()=>{const r=await request('/img-trustline');status.textContent=r.ready?'IMG trustline verified on the ledger. Your wallet can receive IMG.':'IMG trustline is not ready. Approve the request in Xaman, then check again.';setup.hidden=r.ready;});
  const update=()=>{box.hidden=!alwaysVisible&&select.value!=='IMG';if(!box.hidden)status.textContent='IMG rewards require an IMG trustline. XRP rewards do not require one.';};select.addEventListener('change',update);update();
  return ()=>{disposed=true;select.removeEventListener('change',update);box.remove();};
 }
