import {mountEstateGiftPreview} from './estate-gift-preview.mjs';
import {estateFundingRoute,estatePayoutRoute} from './estate-funding-route.mjs';
import {mountEstatePurchase,mountEstateImgTrustline} from './estate-purchase-ui.mjs';
import {mountEstateTycoon} from './estate-tycoon-ui.mjs';
import {mountEstateHangarLogbook} from './estates-hangar-ui.mjs';
import {formatRewardUnits,sharePercent} from './estate-reward-scenario.mjs';

export function mountEstatePortfolio({doc=document,fetcher=fetch,storage=localStorage,api}={}){
 api??=(/localhost|127\.0\.0\.1|fly\.dev$/.test(location.hostname)?location.origin:'https://burn-city-game.fly.dev');
 const $=id=>doc.getElementById(id),make=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 let catalog=null,current=null,publicOwners=new Map(),salesState='checking',generation=0,lastToken=null,disposed=false,trustlineDispose=null;
 const token=()=>{try{return storage.getItem('bcToken')||'';}catch{return '';}};
 const field=(label,value)=>make('p',label+': '+value);
 const validUnit=v=>typeof v==='string'&&/^\d+$/.test(v);
 function cityLink(propertyId,label='Locate in 3D city'){
  const a=make('a',label,'action-link');a.href='./?estateProperty='+encodeURIComponent(propertyId);return a;
 }
 function action(label,fn){const b=make('button',label);b.type='button';b.addEventListener('click',fn);return b;}
 async function request(path,auth='',body){
  const r=await fetcher(api+'/api/estates'+path,{method:body?'POST':'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{...(auth?{authorization:'Bearer '+auth}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json();if(!r.ok)throw Error(r.status===401?'Sign in again with Xaman in BURN City.':'Live data could not be loaded. Please refresh.');return data;
 }
 function renderSales(s){
  salesState=s?.salesEnabled===true?'open':
   s?.salesEnabled===false&&s.salesStatus==='treasury_paused'?'paused':
   s?.salesEnabled===false?'disabled':'unknown';
  $('live-status').textContent={
   open:'Property sales are open.',paused:'Property purchases are temporarily paused.',
   disabled:'Property purchases are currently unavailable.',unknown:'Live sales status unavailable. Please refresh.'
  }[salesState];
 }
 function renderStatus(s){
  $('reward-status').textContent=estatePayoutRoute(s);
  $('allocation-status').textContent=estateFundingRoute(s);
  $('pool-status').textContent='Owner resales are different: the buyer pays the current owner directly.';
 }
 function renderCatalog(){
  if(!catalog)return;const tiers=new Map(catalog.tiers.map(t=>[t.id,t])),owned=new Set((current?.owned||[]).map(p=>p.propertyId));
  $('properties').replaceChildren();
  const selectedTier=$('estate-tier-filter')?.value||'all',
    unownedOnly=$('estate-unowned-filter')?.checked===true;
  let shown=0,unowned=0;
  for(const p of catalog.properties){
   const t=tiers.get(p.tier);if(!t||selectedTier!=='all'&&p.tier!==selectedTier)continue;
   const verifiedOwner=publicOwners.get(p.id),mine=owned.has(p.id);
   if(unownedOnly&&verifiedOwner)continue;
   shown++;if(!verifiedOwner)unowned++;
   const card=make('article');card.dataset.propertyId=p.id;
   const config={
    open:['available','Unowned · check availability','Check availability / buy'],
    paused:['sales-paused','Sales paused · view only','View details (sales paused)'],
    disabled:['sales-unavailable','Purchases unavailable','View details'],
    checking:['sales-checking','Checking live availability…','View details'],
    unknown:['sales-unknown','Live availability could not be verified','Check availability']
   }[salesState];
   card.dataset.propertyStatus=mine?'owned-by-you':verifiedOwner?'owned':config[0];
   card.append(make('h3',p.address||p.id),field(t.label,t.price+' XRP'),field('Allocation weight',t.shareUnits+' share units'),cityLink(p.id));
   card.append(make('p',mine?'Owned by you':verifiedOwner?'Owned · unavailable for purchase':config[1],'muted'));
   const target=make('div');target.dataset.purchaseDetail=p.id;
   const button=action(mine?'Manage & upgrade property':verifiedOwner?'View owned property':config[2],()=>{
    // Keep at most one expanded detail panel across the directory.
    for(const other of $('properties').querySelectorAll('[data-purchase-detail]'))if(other!==target)other.replaceChildren();
    if(target.childElementCount){target.replaceChildren();button.setAttribute('aria-expanded','false');return;}
    mountEstatePurchase(target,p.id,{api,fetcher,storage,onSettled:()=>void refresh()});
    if(mine){const shop=mountEstateTycoon(target,p.id,{api,fetcher,storage,onConfirmed:()=>void refresh()});if(shop)shop.open=true;}
    button.setAttribute('aria-expanded','true');
   });button.setAttribute('aria-expanded','false');card.append(button,target);$('properties').append(card);
  }
  const count=$('estate-catalog-count');
  if(count)count.textContent=shown+' properties shown · '+unowned+
    ' unowned (subject to live reservation and availability checks).';
  if(!shown)$('properties').append(make('p','No properties match those filters. Try another home type or turn off “Unowned only”.','muted'));
 }
 function clearPrivate(message){
  trustlineDispose?.();trustlineDispose=null;current=null;$('payout-currency').value='';$('preference-status').textContent='';$('history-through').textContent='';$('owned-properties').replaceChildren(make('p',message));$('portfolio-summary').textContent='';
  $('estate-reward-preference-preview')?.remove();$('pollux-credits')?.replaceChildren();$('wallet-history').replaceChildren();$('wallet-pending').replaceChildren();$('wallet-received').textContent='';$('wallet-reward-route').textContent='';$('wallet-controls').hidden=true;
  renderCatalog();
 }
 function renderHistory(s){
  const list=$('wallet-history'),pending=$('wallet-pending');list.replaceChildren();pending.replaceChildren();
  const receipts=s.portfolio?.walletReceived;
  $('wallet-received').textContent=receipts?.complete&&validUnit(receipts.imgUnits)&&validUnit(receipts.xrpDrops)
   ?(typeof receipts.imgAmount==='string'&&/^\d+(?:\.\d+)?$/.test(receipts.imgAmount)?receipts.imgAmount:formatRewardUnits(receipts.imgUnits))+' IMG · '+formatRewardUnits(receipts.xrpDrops)+' XRP'+
    (typeof receipts.rlusdAmount==='string'&&/^\d+(?:\.\d+)?$/.test(receipts.rlusdAmount)?' · '+receipts.rlusdAmount+' RLUSD':'')
   :'Confirmed wallet totals are unavailable. Review the individual confirmed records below.';
  $('wallet-reward-route').textContent=estatePayoutRoute(s);
  const labels={queued:'Awaiting payment',preparing:'Preparing payment',submitted:'Awaiting ledger validation',confirmed:'Delivery not verified',held:'Held for review'};
  const add=(text,hash,paid=false)=>{const p=make('p',text),proved=/^[A-Fa-f0-9]{64}$/.test(hash||'');if(proved){const a=make('a',' View transaction');a.href='https://livenet.xrpl.org/transactions/'+hash;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}if(!proved&&paid)p.textContent=text.replace('Payment confirmed','Delivery not verified');(paid&&proved?list:pending).append(p);};
  const pollux=s.polluxRewards;
  if(pollux){
   const credits=$('pollux-credits');
   if(credits){
    credits.replaceChildren(
     field('IMG carried forward',formatRewardUnits(pollux.imgCreditUnits)+' IMG'),
     field(pollux.xrp.payoutAsset==='img'?'XRP rewards awaiting conversion to IMG':'XRP awaiting payment',formatRewardUnits(pollux.xrp.pendingDrops)+' XRP'),
     make('p',pollux.xrp.payoutAsset==='img'
      ?'Eligible XRP rewards can be converted to IMG for payment once your balance reaches '+formatRewardUnits(pollux.xrp.minPayoutDrops)+' XRP; smaller amounts carry forward.'
      :'XRP payouts start at '+formatRewardUnits(pollux.xrp.minPayoutDrops)+' XRP per wallet, before the network fee.','muted'));
   }
   const recent=[
    ...pollux.imgPayments.map(r=>({at:r.epoch_start_ms,asset:'IMG',amount:r.amount_units,state:r.state,hash:r.tx_hash})),
    ...pollux.xrp.payments.map(r=>({at:r.created_ms,asset:'XRP',amount:r.amount_drops,state:r.state,hash:r.tx_hash})),
    ...(pollux.xrp.imgPayments||[]).map(r=>({at:r.created_ms,asset:'IMG',amount:r.img_units,state:r.state,hash:r.tx_hash}))
   ].sort((a,b)=>b.at-a.at).slice(0,20);
   const states={paid:'Payment confirmed',pending:'Awaiting payment',carried:'Carried forward',held:'Held for review'};
   for(const r of recent){if(!validUnit(String(r.amount))||BigInt(r.amount)===0n)continue;add('PLX/IMG pool · '+new Date(r.at).toLocaleString()+' · '+formatRewardUnits(r.amount)+' '+r.asset+' · '+states[r.state],r.hash,r.state==='paid');}
  }
  for(const r of (s.payouts||[]).slice(0,20)){
   let amount='Amount pending settlement';
   if(r.state==='confirmed'&&r.delivered){try{const d=JSON.parse(r.delivered);if(typeof d==='string'&&/^\d+$/.test(d))amount=formatRewardUnits(d)+' XRP';else if(d?.currency==='IMG'&&typeof d.value==='string')amount=d.value+' IMG';}catch{}}
   const reason=({recipient_img_trustline_unavailable:'An IMG trustline is needed in the receiving wallet.',owner_currency_selection_required:'Choose IMG or XRP above.',daily_payment_budget_limit:'Waiting for the next payment budget.',unfunded_img_liabilities:'Awaiting verified funding.',below_net_reward_minimum_carried:'Accrued toward a future payout after fees.',funding_reward_network_fees:'Funding fees from earned IMG.',awaiting_net_reward_payment:'Preparing reward after fees.',reward_transaction_review_required:'Held for review; no automatic replacement.'})[r.note];
   add('Reward hour '+new Date(r.epoch_start_ms).toLocaleString()+' · IMG earnings · '+(r.note==='below_net_reward_minimum_carried'?'Accrued for a future payout':r.state==='confirmed'&&amount!=='Amount pending settlement'?'Payment confirmed':labels[r.state]||'Pending')+' · '+amount+(reason?' · '+reason:''),r.tx_hash,r.state==='confirmed'&&amount!=='Amount pending settlement');
  }
  for(const r of (s.xrpProfitPayouts||[]).slice(0,20)){
   let amount=formatRewardUnits(r.amount_drops)+' XRP equivalent allocated';
   if(r.state==='confirmed'&&r.delivered){try{const d=JSON.parse(r.delivered);amount=typeof d==='string'?formatRewardUnits(d)+' XRP delivered':d.value+' IMG delivered';}catch{amount='Delivery requires review';}}
   else if(r.state==='confirmed'&&r.payout_policy!==2&&validUnit(String(r.amount_drops)))amount=formatRewardUnits(r.amount_drops)+' XRP delivered';
   add('Eligible after '+new Date(r.available_after_ms).toLocaleString()+' · '+(r.payout_policy===2?'IMG/RLUSD realized profit':'Legacy XRP pool profit')+' · '+amount+' · '+(r.carried?'Accrued for a future payout':r.note==='reward_transaction_review_required'?'Held for review':r.state==='confirmed'&&amount.endsWith(' delivered')?'Payment confirmed':labels[r.state]||'Pending')+(r.note==='owner_currency_selection_required'?' · Choose IMG or XRP above.':r.note==='recipient_img_trustline_unavailable'?' · An IMG trustline is needed.':r.note==='quote_expired_review_required'?' · Conversion quote needs review.':''),r.tx_hash,r.state==='confirmed'&&amount.endsWith(' delivered'));
  }
  for(const r of s.portfolio?.monthlyPayments||[]){
   if(typeof r.amount!=='string'||!/^\d+(?:\.\d+)?$/.test(r.amount)||!['IMG','RLUSD'].includes(r.currency))continue;
   add('IMG/RLUSD pool · '+r.period+' · '+r.amount+' '+r.currency+' · '+(r.state==='paid'?'Payment confirmed':r.state==='carried'?'Carried forward':r.state==='unverified'?'Receipt unavailable':'Awaiting payment'),r.hash,r.state==='paid');
  }
  for(const [key,asset] of [['rewardXrpCreditDrops','XRP'],['rewardImgCreditUnits','IMG']])if(BigInt(s[key]||'0')>0n)add('Retained '+asset+' reward credit: '+formatRewardUnits(s[key])+' '+asset+'. Included in a future eligible payout.');
  if(BigInt(s.xrpProfitCreditDrops||'0')>0n)add('Unpaid XRP reward credit: '+formatRewardUnits(s.xrpProfitCreditDrops)+' XRP. Included with a future eligible payment.');
  if(!list.childElementCount)list.append(make('p','No confirmed payment records are available to display.'));
  if(!pending.childElementCount)pending.append(make('p','No pending payment records are available to display.'));
 }
 function renderPortfolio(s){
  current=s;const report=s.portfolio,records=new Map(report.properties.map(p=>[p.propertyId,p]));
  const recorded=s.tycoon,tycoonRows=new Map((recorded?.properties||[]).map(p=>[p.propertyId,p]));
  $('portfolio-summary').textContent=report.portfolioShareUnits+' / '+report.totalShareUnits+' current eligible reward share units · '+sharePercent(report.portfolioShareUnits,report.totalShareUnits)+'% of current eligible weight. '+(recorded?'Estates Tycoon development ledger: '+recorded.recordedShareUnits+' total recorded units, including '+recorded.upgradeShareUnits+' upgrade units, and '+formatRewardUnits(recorded.recordedValueDrops)+' XRP recorded development spending. '+(recorded.sharePolicy==='active_for_distributions'?'Upgrade shares count toward hourly payout weight (1 share per 3 XRP). ':'Upgrade units are not counted in payout weight while upgrade payouts are switched off. '):'')+'No payout is guaranteed; recorded property spend is not market value.';
  $('owned-properties').replaceChildren();
  if(!s.owned.length)$('owned-properties').append(make('p','No verified properties in this wallet yet.'));
  for(const p of s.owned){
   const r=records.get(p.propertyId),tycoon=tycoonRows.get(p.propertyId),card=make('article');card.dataset.ownedProperty=p.propertyId;
   card.append(make('h3',p.property?.address||p.propertyId),make('p',p.tier?.label||p.property?.tier||''),
    field('Current reward share',sharePercent(p.shareUnits,report.totalShareUnits)+'% ('+p.shareUnits+' units)'));
   const allocation=s.capitalAllocations?.find(a=>a.property_id===p.propertyId),funding=allocation?.fundingState;
   const legs=(allocation?.fundingLegs||[]).filter(x=>['IMG/PLX','IMG/XRP','IMG/RLUSD'].includes(x.pair)&&validUnit(x.drops));
   card.append(field('Funding route',legs.length?legs.map(x=>formatRewardUnits(x.drops)+' XRP set aside for '+x.pair).join(' · '):allocation?.pool||'No funding record available'));
   card.append(field('Pool funding',({awaiting_pool:'Awaiting IMG/RLUSD pool activation',invested:'Invested',in_progress:'In progress',pending:'Awaiting execution',review_needed:'Awaiting review',held:'Held for review',legacy_retired_review:'Legacy route retired · prior funding under review'})[funding]||'Status unavailable'));
   if(tycoon)card.append(field('Tycoon development value',formatRewardUnits(tycoon.recordedValueDrops)+' XRP (verified spending, not market appraisal)'),field('Recorded property share balance',tycoon.recordedShareUnits+' units ('+tycoon.upgradeShareUnits+(tycoon.sharePolicy==='active_for_distributions'?' from upgrades; counted in hourly payout weight)':' from upgrades; not counted while upgrade payouts are off)')));
   // Upgrade straight from the Estates tab: the same tycoon shop and Xaman flow as in the
   // 3D city (server-priced items, validated-ledger settlement), no travel needed.
   const installed=make('p','','installed-upgrades');installed.dataset.installedUpgrades=p.propertyId;
   const showInstalled=state=>{const ids=state?.unlockedItemIds||[],names=new Map((state?.items||[]).map(i=>[i.id,i.name]));
    installed.textContent='Installed upgrades: '+(ids.length?ids.map(id=>names.get(id)||id).join(', '):'none yet');};
   showInstalled(tycoon);
   const upgradePanel=make('div');upgradePanel.dataset.ownedUpgradePanel=p.propertyId;
   let upgradedWhileOpen=false;
   const upgrade=action('Upgrade this property',()=>{
    if(upgradePanel.childElementCount){upgradePanel.replaceChildren();upgrade.setAttribute('aria-expanded','false');upgrade.textContent='Upgrade this property';
     if(upgradedWhileOpen){upgradedWhileOpen=false;void refresh();}return;}
    for(const other of $('owned-properties').querySelectorAll('[data-owned-upgrade-panel]'))if(other!==upgradePanel&&other.childElementCount)other.parentElement?.querySelector('[data-owned-upgrade]')?.click();
    const shop=mountEstateTycoon(upgradePanel,p.propertyId,{api,fetcher,storage,onConfirmed:state=>{upgradedWhileOpen=true;showInstalled(state);}});
    if(shop)shop.open=true;
    upgrade.setAttribute('aria-expanded','true');upgrade.textContent='Close upgrades';
   });
   upgrade.dataset.ownedUpgrade=p.propertyId;upgrade.className='primary';upgrade.setAttribute('aria-expanded','false');
   upgrade.setAttribute('aria-label','Upgrade '+(p.property?.address||p.propertyId)+' without travelling to it');
   card.append(installed,upgrade,upgradePanel);

   const img=report.imgHistoryAvailable&&r,xrp=report.xrpHistoryAvailable&&r;
   card.append(field('IMG allocated · last 24h',img?formatRewardUnits(r.imgAllocated24hUnits)+' IMG':'History unavailable'),
    field('Approx. historical hourly average',img?formatRewardUnits(r.imgAverageHourlyUnits)+' IMG/h':'Unavailable'),
    field('XRP profit allocated · last 24h',xrp?formatRewardUnits(r.xrpAllocated24hDrops)+' XRP':'History unavailable'),
    field('Approx. historical hourly average',xrp?formatRewardUnits(r.xrpAverageHourlyDrops)+' XRP/h':'Unavailable'),
    make('p','24-hour averages include zero-reward hours. Allocations are before delivery costs and may still be awaiting payment; they do not predict future earnings.','muted'),cityLink(p.propertyId));
   if(tycoon?.unlockedItemIds?.includes('estate-helicopter')){
    const hangarPanel=make('div');hangarPanel.dataset.estateHangarPanel=p.propertyId;
    const openHangar=action('Open private Hangar Logbook',()=>{
     if(hangarPanel.childElementCount){hangarPanel.replaceChildren();openHangar.setAttribute('aria-expanded','false');return;}
     mountEstateHangarLogbook(hangarPanel,p.propertyId,{api,fetcher,storage});
     openHangar.setAttribute('aria-expanded','true');
    });
    openHangar.setAttribute('aria-expanded','false');card.append(openHangar,hangarPanel);
   }
   // Explicit localhost-only UX rehearsal; no transfer endpoint or state changes.
   if(/^(localhost|127\.0\.0\.1)$/.test(doc.location?.hostname??'')&&
      new URLSearchParams(doc.location.search).get('estateGiftPreview')==='1'){
    const wallet=()=>{try{return storage.getItem('bcAcct')||'';}catch{return '';}};
    const owner=wallet(),auth=token();
    if(auth&&auth===lastToken)mountEstateGiftPreview(card,{propertyId:p.propertyId,
      address:p.property?.address||p.propertyId,owner,onCurrentWallet:()=>token()===auth?wallet():null});
   }
   $('owned-properties').append(card);
  }
  $('history-through').textContent=report.dataThroughMs?'IMG ledger coverage through '+new Date(report.dataThroughMs).toLocaleString()+(report.scannerCurrent?'':'. Coverage is delayed; recent allocations may be missing.'):'Verified ledger coverage is not available yet.';
  $('wallet-controls').hidden=false;$('payout-currency').value=s.payoutPreference?.currency||'';
  renderRewardPreferencePreview(s);
  trustlineDispose?.();const auth=token();trustlineDispose=mountEstateImgTrustline($('wallet-controls'),$('payout-currency'),{doc,alwaysVisible:true,request:async(path,body)=>{if(token()!==auth)throw Error('Your wallet changed. Refresh the portfolio.');const r=await request(path,auth,body);if(token()!==auth)throw Error('Your wallet changed. Refresh the portfolio.');return r;}});

  renderHistory(s);renderCatalog();
 }
 // Local review only. No request, form submission, or preference persistence.
 function renderRewardPreferencePreview(s){
  if(!/^(localhost|127\.0\.0\.1)$/.test(doc.location?.hostname??'')||
     new URLSearchParams(doc.location.search).get('estateRewardPreferencesPreview')!=='1')return;
  const legacy=$('payout-currency')?.closest('details');
  if(!legacy)return;
  legacy.hidden=true;
  const preview=make('details');preview.id='estate-reward-preference-preview';
  const previous=$('estate-reward-preference-preview');
  preview.open=previous?.open??false;
  preview.append(make('summary','Payout preferences · preview'));
  function slot(id,title,assets){
   const label=make('label',title), select=make('select');select.id=id;label.htmlFor=id;
   const blank=make('option','Choose payout currency');blank.value='';select.append(blank);
   for(const asset of assets){const option=make('option',asset);option.value=asset;select.append(option);}
   label.append(select);return label;
  }
  preview.append(make('p','The base choice covers allocated payouts from IMG/RLUSD, IMG/XRP, and IMG/PLX.'),
   slot('base-pools-payout-preview','Combined pools',['IMG','XRP']));
  // Review fixtures may provide one verified project route. Do not infer it from a wallet balance or an issuer alone.
  const project=s.rewardPreferencePreview?.project;
  const owned=Array.isArray(s.owned)&&s.owned.some(lot=>lot.propertyId===project?.propertyId);
  if(owned&&project.connected===true&&typeof project.name==='string'&&project.name.trim()&&
     typeof project.asset==='string'&&project.asset.trim()&&project.asset.trim().toUpperCase()!=='XRP'){
   preview.append(make('p','Separate allocation from '+project.name.trim()+'.'),
    slot('project-pools-payout-preview','Connected project',[project.asset.trim(),'XRP']));
  }
  preview.append(make('p','Preview only. Choices aren’t saved and do not change payout routing. Rewards are not guaranteed.','muted'));
  previous?.remove();
  legacy.after(preview);
 }
 async function refresh(){
  const seq=++generation,auth=token();lastToken=auth;
  salesState='checking';$('live-status').textContent='Checking live sales status…';$('reward-status').textContent='Checking reward processing…';
  clearPrivate(auth?'Loading verified ownership…':'Sign in with Xaman in BURN City, then refresh this page to view your properties.');
  $('session-status').textContent=auth?'Loading your wallet portfolio…':'No Xaman wallet session on this page.';
  const results=await Promise.allSettled([request('/status'),auth?request('/portfolio',auth):Promise.resolve(null),request('/ownership')]);
  if(disposed||seq!==generation)return;if(token()!==auth){void refresh();return;}
  const pub=results[0].status==='fulfilled'?results[0].value:null,
    privateStatus=results[1].status==='fulfilled'?results[1].value:null;
  renderSales(typeof pub?.salesEnabled==='boolean'?pub:privateStatus);
  if(pub)renderStatus(pub);else {$('reward-status').textContent='Reward status unavailable.';$('allocation-status').textContent=estateFundingRoute(null);$('pool-status').textContent='';}
  publicOwners=new Map(results[2].status==='fulfilled'&&Array.isArray(results[2].value.properties)?results[2].value.properties.filter(p=>typeof p.propertyId==='string'&&typeof p.owner==='string').map(p=>[p.propertyId,p.owner]):[]);
  if(results[1].status==='fulfilled'&&results[1].value){renderPortfolio(results[1].value);$('session-status').textContent='Verified wallet portfolio loaded.';}
  else if(auth){clearPrivate('Portfolio unavailable. '+(results[1].reason?.message||'Please refresh.'));$('session-status').textContent=results[1].reason?.message||'Portfolio unavailable.';}
  renderCatalog();
 }
 const onStorage=e=>{if(e.key==='bcToken'||e.key===null)void refresh();};
 const onFocus=()=>{if(token()!==lastToken)void refresh();};
 $('refresh-portfolio').addEventListener('click',()=>void refresh());
 $('estate-tier-filter')?.addEventListener('change',renderCatalog);
 $('estate-unowned-filter')?.addEventListener('change',renderCatalog);
 $('save-preference').addEventListener('click',async()=>{
  const auth=token(),currency=$('payout-currency').value;if(!auth||!currency){$('preference-status').textContent='Choose IMG or XRP while signed in.';return;}
  $('save-preference').disabled=true;
  try{await request('/payout-preference',auth,{currency});if(token()===auth)$('preference-status').textContent='Wallet payout preference saved. Existing payout requests may retain their original currency. New IMG/RLUSD profits follow your selection. PLX/IMG rewards follow the asset the pool pays.';}
  catch(e){$('preference-status').textContent=e.message;}finally{$('save-preference').disabled=false;}
 });
 doc.defaultView?.addEventListener('storage',onStorage);doc.defaultView?.addEventListener('focus',onFocus);
 const ready=(async()=>{try{const r=await fetcher('./data/estate-catalog.json',{cache:'no-store'});if(!r.ok)throw Error('catalog');catalog=await r.json();if(!Array.isArray(catalog.properties)||!Array.isArray(catalog.tiers))throw Error('catalog');renderCatalog();}catch{$('properties').textContent='The property catalog could not be loaded. Please refresh.';}await refresh();})();
 return {ready,refresh,dispose(){trustlineDispose?.();disposed=true;generation++;doc.defaultView?.removeEventListener('storage',onStorage);doc.defaultView?.removeEventListener('focus',onFocus);}};
}
