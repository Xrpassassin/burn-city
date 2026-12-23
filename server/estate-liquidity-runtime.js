'use strict';
const crypto=require('node:crypto');
const {rewardImgLiabilityUnits,rewardCashReserve}=require('./estate-reward-reserves');
const {N,value,token,drops,ceil,sameAmount,balanceDelta,boundedTokenDebit,verifiedTokenCredit,verifiedLpBurn,xrpMovement,inspectPool,buyQuote,liquidationQuote}=require('./estate-liquidity-ledger');
const {createEstateTreasuryTransactions}=require('./estate-treasury-transactions');
const {createEstateImgOwnershipSnapshots}=require('./estate-img-ownership-snapshots');
const {allocateProfit}=require('./estate-economy');
const {planEstateRlusdAcquisitionSplit}=require('./estate-rlusd-acquisition-ratio-preview');
const {planEstateNextAcquisitionStage}=require('./estate-rlusd-next-acquisition-stage');
const POOL='rPDJ5BQxKQboHmaPEzy8n7D3RD5N7AwMiJ';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const zero=()=>({cash:'0',img:'0',plx:'0',rlusd:'0',imgCost:'0',plxCost:'0',rlusdCost:'0',fees:'0',lp:'0',basis:'0',generation:0,carryBasis:null});
function integer(s){if(typeof s!=='string'||!/^\d+$/.test(s))throw Error('integer_drops_required');return BigInt(s);}
function validateData(d){
 for(const k of ['cash','imgCost','plxCost','fees','basis'])integer(d[k]);
 integer(d.rlusdCost||'0');
 for(const name of ['plannedImgBudgetDrops','plannedRlusdBudgetDrops','imgCommittedBudgetDrops','rlusdCommittedBudgetDrops'])
  if(d[name]!==undefined)integer(d[name]);
 for(const name of ['imgStageCount','rlusdStageCount'])
  if(d[name]!==undefined&&(!Number.isSafeInteger(d[name])||d[name]<0||d[name]>128))throw Error('invalid_acquisition_stage_count');
 for(const k of ['img','plx','lp','residualImg','residualPlx','rlusd','residualRlusd'])if(value(d[k]||'0').lt(0))throw Error('negative_position_inventory');
 if(!Number.isSafeInteger(d.generation)||d.generation<0||(value(d.lp).gt(0)&&integer(d.basis)<1n))throw Error('invalid_position_basis');
 for(const k of ['harvestXrp','harvestFees','harvestBasis'])if(d[k]!==undefined)integer(d[k]);
 return d;
}
function reserveExists(db,name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
// Also used by standalone guarded jobs. Does not create or mutate any schema.
function estateCashReserve(db){
 let n=db.prepare('SELECT * FROM estate_capital_allocations').all().reduce((n,r)=>n+integer(r.purchase_drops)-integer(r.operating_reserve_drops||'0'),0n);
 if(reserveExists(db,'estate_liquidity_jobs'))for(const r of db.prepare("SELECT initial_budget_drops,data_json FROM estate_liquidity_jobs WHERE state!='superseded_policy3'").all()){
  const d=validateData(JSON.parse(r.data_json));n-=integer(r.initial_budget_drops);n+=integer(d.cash);
  if(d.harvestXrp)n+=BigInt(N.maximum(0,value(d.harvestXrp).minus(d.harvestFees||'0')).toFixed(0));
 }
 if(reserveExists(db,'estate_xrp_profit_payouts'))for(const r of db.prepare("SELECT * FROM estate_xrp_profit_payouts WHERE state!='confirmed'").all()){
  const settlement=reserveExists(db,'estate_native_reward_settlements')?db.prepare('SELECT cash_drops FROM estate_native_reward_settlements WHERE payout_id=?').get(r.id):null;
  if(!r.carried)n+=integer(settlement?settlement.cash_drops:r.amount_drops);
 }
 if(reserveExists(db,'estate_xrp_profit_credits'))for(const r of db.prepare('SELECT amount_drops FROM estate_xrp_profit_credits').all())n+=integer(r.amount_drops);
 // Policy v3 (monthly IMG/RLUSD plan): XRP already swapped into the two-sided deposit is no longer cash.
 if(reserveExists(db,'estate_mp_deposits'))for(const r of db.prepare("SELECT xrp_drops,xrp_remaining_drops FROM estate_mp_deposits WHERE kind='purchase'").all())n-=integer(r.xrp_drops)-integer(r.xrp_remaining_drops);
 // Policy v4 (flag): XRP already swapped into IMG/PLX or IMG/XRP deposits is no longer cash.
 n-=require('./estate-v4-plan').v4SpentXrpDrops(db);
 n+=require('./estate-upgrade-payouts').routedPrincipalDrops(db); // routed upgrade XRP is estate cash until deposited
 n+=require('./estate-plx-migration').migrationHeldXrpDrops(db); // migration XRP mid-route is estate cash
 n+=require('./estate-pollux-xrp').xrpRewardReserve(db);
 n+=require('./xc-estates').xrpCashReserve(db); // cross-chain estates: fronted principal + carved income (0 when unused)
 n+=rewardCashReserve(db);if(n<0n)throw Error('capital_reserve_underflow');return n.toString();
}
function estateGuardReserve(db){
 if(reserveExists(db,'estate_hourly_payouts')&&db.prepare("SELECT 1 FROM estate_hourly_payouts WHERE state IN ('preparing','submitted')").get())throw Error('estate_payment_reconciliation_pending');
 if(reserveExists(db,'estate_treasury_transactions')&&db.prepare("SELECT 1 FROM estate_treasury_transactions WHERE state IN ('preparing','submitted','validated','held')").get())throw Error('estate_treasury_reconciliation_pending');
 return estateCashReserve(db);
}
function createEstateLiquidityRuntime({db,client,wallet,treasury,imgIssuer,plxIssuer,guard,imgPlxPoolAccount=POOL,rlusdIssuer='rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De',rlusdPoolAccount='',rlusdEnabled=false,legacyTradingEnabled=false,maxAcquisitionImpactBps=100,fundingEnabled=false,harvestEnabled=false,payoutsEnabled=false,maxFeeDrops=100,maxNativePayoutDrops='1000000',maxNativeDailyDrops='10000000',slippageBps=300,now=()=>Date.now()}={}){
 if(!Number.isSafeInteger(maxFeeDrops)||maxFeeDrops<1||maxFeeDrops>1000||!Number.isSafeInteger(slippageBps)||slippageBps<0||slippageBps>1000)throw Error('invalid_liquidity_limits');
 if(integer(maxNativePayoutDrops)<1n||integer(maxNativeDailyDrops)<1n)throw Error('invalid_native_profit_limits');
 if(!Number.isSafeInteger(maxAcquisitionImpactBps)||maxAcquisitionImpactBps<1||maxAcquisitionImpactBps>1000)throw Error('invalid_acquisition_impact_limit');
 const XRP={currency:'XRP'},IMG={currency:'IMG',issuer:imgIssuer},PLX={currency:'PLX',issuer:plxIssuer},RLUSD={currency:'524C555344000000000000000000000000000000',issuer:rlusdIssuer};
 const counter=row=>row.pair==='img-rlusd'?RLUSD:row.pair==='img-plx'?PLX:XRP;
 const counterKey=row=>row.pair==='img-rlusd'?'rlusd':row.pair==='img-plx'?'plx':'cash';
 db.exec(`CREATE TABLE IF NOT EXISTS estate_liquidity_jobs(
  id TEXT PRIMARY KEY,purchase_tx TEXT NOT NULL,pair TEXT NOT NULL CHECK(pair IN ('img-plx','img-xrp','img-rlusd')),
  initial_budget_drops TEXT NOT NULL,state TEXT NOT NULL,data_json TEXT NOT NULL,note TEXT,last_harvest_hour INTEGER,
  UNIQUE(purchase_tx,pair));
 CREATE TABLE IF NOT EXISTS estate_xrp_profit_receipts(
  source_id TEXT PRIMARY KEY,job_id TEXT NOT NULL,realized_at_ms INTEGER NOT NULL,available_after_ms INTEGER NOT NULL,
  gross_drops TEXT NOT NULL,basis_drops TEXT NOT NULL,cost_drops TEXT NOT NULL,distributable_drops TEXT NOT NULL,loss_carry_drops TEXT NOT NULL DEFAULT '0'
 );
 CREATE TABLE IF NOT EXISTS estate_xrp_realized_loss_carry(id INTEGER PRIMARY KEY CHECK(id=1),drops TEXT NOT NULL);
 INSERT OR IGNORE INTO estate_xrp_realized_loss_carry VALUES(1,'0');
 CREATE TABLE IF NOT EXISTS estate_xrp_profit_payouts(
  id TEXT PRIMARY KEY,source_id TEXT NOT NULL,owner TEXT NOT NULL,amount_drops TEXT NOT NULL,
  available_after_ms INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('queued','confirmed')),tx_hash TEXT,
  UNIQUE(source_id,owner));
 CREATE TABLE IF NOT EXISTS estate_xrp_profit_credits(owner TEXT PRIMARY KEY,amount_drops TEXT NOT NULL);`);
 require('./estate-schema-upgrade').extendCheck(db,'estate_liquidity_jobs',"CHECK(pair IN ('img-plx','img-xrp'))","CHECK(pair IN ('img-plx','img-xrp','img-rlusd'))");
 if(!db.prepare('PRAGMA table_info(estate_xrp_profit_receipts)').all().some(r=>r.name==='loss_carry_drops'))db.exec("ALTER TABLE estate_xrp_profit_receipts ADD COLUMN loss_carry_drops TEXT NOT NULL DEFAULT '0'");
 if(!db.prepare('PRAGMA table_info(estate_xrp_profit_payouts)').all().some(r=>r.name==='base_amount_drops')){db.exec('ALTER TABLE estate_xrp_profit_payouts ADD COLUMN base_amount_drops TEXT');db.exec('UPDATE estate_xrp_profit_payouts SET base_amount_drops=amount_drops WHERE base_amount_drops IS NULL');}
 for(const [name,type] of [['carried','INTEGER NOT NULL DEFAULT 0'],['payout_policy','INTEGER NOT NULL DEFAULT 1'],['currency','TEXT'],['delivered','TEXT'],['note','TEXT']])if(!db.prepare('PRAGMA table_info(estate_xrp_profit_payouts)').all().some(r=>r.name===name))db.exec(`ALTER TABLE estate_xrp_profit_payouts ADD COLUMN ${name} ${type}`);
 const nativeRewards=require('./estate-native-reward-executor').createEstateNativeRewardExecutor({db,client,wallet,treasury,imgIssuer,guard,enabled:payoutsEnabled,maxFeeDrops,slippageBps,maxNativePayoutDrops,maxNativeDailyDrops,now});
 const ownership=createEstateImgOwnershipSnapshots(db);
 const executor=createEstateTreasuryTransactions({db,client,wallet,treasury,guard,enabled:fundingEnabled||harvestEnabled||payoutsEnabled,maxFeeDrops,
  beforeSign:row=>{
   const ctx=JSON.parse(row.context_json);
   const j=ctx.jobId?db.prepare('SELECT pair FROM estate_liquidity_jobs WHERE id=?').get(ctx.jobId):null;
   // Legacy liquidity transactions already submitted remain reconcilable,
   // but neither PLX nor IMG/XRP trades can be newly signed by default.
   if(j&&j.pair!=='img-rlusd'&&!legacyTradingEnabled)return 'legacy_amm_execution_retired';
   return j?.pair==='img-rlusd'&&(!rlusdEnabled||!rlusdPoolAccount)?'img_rlusd_activation_required':null;
  },
  purposeEnabled:p=>p.startsWith('hourly_reward_')||p.startsWith('native_reward_')?false:p==='xrp_profit_payout'?payoutsEnabled:p.startsWith('profit_')?harvestEnabled:fundingEnabled});
 let busy=false,lastBlock=null,lastError=null;
 const jobs=()=>db.prepare('SELECT * FROM estate_liquidity_jobs ORDER BY id').all();
 const get=id=>db.prepare('SELECT * FROM estate_liquidity_jobs WHERE id=?').get(id);
 function save(row,d,state=row.state){validateData(d);db.prepare('UPDATE estate_liquidity_jobs SET data_json=?,state=?,note=NULL WHERE id=?').run(JSON.stringify(d),state,row.id);}
 function canPlan(){
  if(db.prepare("SELECT 1 FROM estate_treasury_transactions WHERE state!='applied'").get())return false;
  return !reserveExists(db,'estate_hourly_payouts')||!db.prepare("SELECT 1 FROM estate_hourly_payouts WHERE state IN ('preparing','submitted')").get();
 }
 function note(row,message){db.prepare('UPDATE estate_liquidity_jobs SET note=? WHERE id=?').run(message,row.id);lastBlock=message;}
 function seed(){
  for(const a of db.prepare('SELECT * FROM estate_capital_allocations ORDER BY created_at,purchase_tx').all())for(const [pair,budget] of (a.policy_version===3?[]:a.policy_version===2?[['img-rlusd',a.img_rlusd_drops]]:[['img-plx',a.img_plx_drops],['img-xrp',a.img_xrp_drops]])){
   // Historical policy-v1 customer allocations remain in the database,
   // but cannot spawn fresh PLX or IMG/XRP trading intents.
   if(!legacyTradingEnabled&&pair!=='img-rlusd')continue;
   if(integer(budget)<1n)continue;
   const id=hash(a.purchase_tx+':'+pair),d={...zero(),cash:budget};
   db.prepare("INSERT OR IGNORE INTO estate_liquidity_jobs(id,purchase_tx,pair,initial_budget_drops,state,data_json) VALUES(?,?,?,?,'buy_img',?)").run(id,a.purchase_tx,pair,budget,JSON.stringify(d));
   const prior=get(id);if(prior.initial_budget_drops!==budget||prior.purchase_tx!==a.purchase_tx||prior.pair!==pair)throw Error('liquidity_job_identity_conflict');
  }
 }
 async function head(){
  const r=(await client.request({command:'ledger',ledger_index:'validated'})).result;
  const index=Number(r?.ledger_index??r?.ledger?.ledger_index),ledgerHash=r?.ledger_hash||r?.ledger?.ledger_hash;
  if(r?.validated!==true||!Number.isSafeInteger(index)||!/^[A-Fa-f0-9]{64}$/.test(ledgerHash||''))throw Error('validated_quote_ledger_required');
  return {index,hash:ledgerHash};
 }
 async function pool(asset,other,h,poolAccount){
  const r=(await client.request({command:'amm_info',asset,asset2:other,ledger_hash:h.hash})).result;
  if(r?.ledger_hash!==h.hash)throw Error('pool_ledger_mismatch');return inspectPool(r,{asset,other,poolAccount});
 }
 async function lines(issue,h){
  const all=[];let marker;
  for(let i=0;i<10;i++){
   const r=(await client.request({command:'account_lines',account:treasury,peer:issue.issuer,ledger_hash:h.hash,limit:400,...(marker?{marker}:{})})).result;
   if(r?.validated!==true||r.ledger_hash!==h.hash||!Array.isArray(r.lines))throw Error('validated_inventory_required');
   all.push(...r.lines);marker=r.marker;if(!marker)return all;
  }throw Error('incomplete_inventory');
 }
 async function issuer(issue,h){
  const r=(await client.request({command:'account_info',account:issue.issuer,ledger_hash:h.hash})).result;
  if(r?.validated!==true||r.ledger_hash!==h.hash||r.account_data?.Account!==issue.issuer||(r.account_data.TransferRate||1000000000)!==1000000000||(r.account_data.Flags&0x00400000))throw Error('unsupported_issuer_state');
  return r.account_data.Flags||0;
 }
 function rewardImgLiabilities(){return new N(rewardImgLiabilityUnits(db).toString()).div(1000000);}
 async function inventory(issue,h,{increase='0',spend='0'}={}){
  const flags=await issuer(issue,h),ls=await lines(issue,h),l=ls.find(l=>l.account===issue.issuer&&l.currency===issue.currency);
  if(!l||l.freeze||l.freeze_peer||((flags&0x00040000)&&l.peer_authorized!==true))throw Error('treasury_asset_trustline_unavailable');
  if(value(increase).gt(0)&&value(l.limit).minus(value(l.balance)).lt(value(increase)))throw Error('treasury_asset_limit_insufficient');
  let reserved=issue.currency==='IMG'?rewardImgLiabilities():new N(0);
  for(const j of jobs()){const d=JSON.parse(j.data_json),k=issue.currency===RLUSD.currency?'rlusd':issue.currency.toLowerCase();reserved=reserved.plus(value(d[k]||'0')).plus(value(d['residual'+k[0].toUpperCase()+k.slice(1)]||'0'));}
  if(value(l.balance).lt(reserved)||value(l.balance).lt(value(spend)))throw Error('encumbered_token_inventory_missing');
 }
 async function lpInventory(identity,h){
  const l=(await lines(identity.lp,h)).find(l=>l.account===identity.account&&l.currency===identity.lp.currency);
  let total=new N(0);for(const j of jobs()){const d=JSON.parse(j.data_json);if(d.lpAccount===identity.account)total=total.plus(value(d.lp));}
  if(!l||l.freeze||l.freeze_peer||value(l.balance).lt(total))throw Error('tracked_lp_inventory_missing');
 }
 function id(row,d,step){return row.id+':'+d.generation+':'+step;}
 function buyStep(row,d,kind){
  const count=row.pair==='img-rlusd'?(kind==='img'?d.imgStageCount||0:kind==='rlusd'?d.rlusdStageCount||0:0):0;
  return 'buy_'+kind+(count>0?':stage'+count:'');
 }
 function pending(row,d,step){return executor.get(id(row,d,step));}
 function ensure(row,d,step,purpose,draft,ctx,h){return executor.ensure(id(row,d,step),purpose,{Account:treasury,...draft},{jobId:row.id,generation:d.generation,step,quoteLedger:h.index,...ctx});}
 function subtract(d,field,n){const next=value(d[field]).minus(n);if(next.lt(0))throw Error('liquidity_budget_underflow');d[field]=next.toFixed();}
 function assertPoolAssets(result,row,d,sign){
  const lp={currency:d.lpCurrency,issuer:d.lpAccount};const delta=balanceDelta(result,treasury,lp);
  if(sign==='mint'&&!delta.gt(0)||sign==='burn'&&!delta.lt(0))throw Error('unexpected_lp_movement');return delta;
 }
 function applyConfirmed(row,d,step,fn){
  const tx=pending(row,d,step);if(!tx)return false;
  if(tx.state==='validated')executor.apply(tx,(result,ctx,proof)=>{
   const current=get(row.id),data=JSON.parse(current.data_json);
   if(data.generation!==ctx.generation||ctx.jobId!==current.id)throw Error('liquidity_application_identity_mismatch');
   fn(result,ctx,proof,current,data);
  });
  if(tx.state==='held')note(row,'treasury_transaction_held_for_review');
  return true;
 }
 async function buy(row,d,kind){
  const step=buyStep(row,d,kind);
  if(applyConfirmed(row,d,step,(r,c,p,j,data)=>{
   const issue=kind==='img'?IMG:kind==='rlusd'?RLUSD:PLX,delivered=r.meta.delivered_amount;
   if(!sameAmount(delivered,{...issue,value:c.output}))throw Error('acquisition_delivery_proof_mismatch');
   const received=verifiedTokenCredit(r,treasury,issue,c.output);
   const spent=xrpMovement(r,treasury).negated();if(!spent.gt(0)||spent.gt(value(c.budget)))throw Error('acquisition_budget_mismatch');
   subtract(data,'cash',spent);data[kind]=value(data[kind]).plus(received).toFixed();data[kind+'Cost']=spent.toFixed();data.fees=value(data.fees).plus(p.fee_drops).toFixed();
   // Persist the pre-signing ratio-based RLUSD cap only AFTER the original
   // IMG acquisition validates. Earlier signed intents lacking this field
   // are recovered under their original accounting, never re-signed.
   if(j.pair==='img-rlusd'&&kind==='img'&&c.plannedRlusdBudgetDrops!==undefined){
    integer(c.plannedRlusdBudgetDrops);
    data.plannedRlusdBudgetDrops=c.plannedRlusdBudgetDrops;
   }
   if(j.pair==='img-rlusd'&&kind==='img'&&c.plannedImgBudgetDrops!==undefined){
    integer(c.plannedImgBudgetDrops);
    data.plannedImgBudgetDrops=c.plannedImgBudgetDrops;
   }
   let next=kind==='img'&&j.pair==='img-plx'?'buy_plx':
    kind==='img'&&j.pair==='img-rlusd'?'buy_rlusd':'deposit';
   // Stage counts advance ONLY inside the validated ledger application
   // transaction. Earlier signed, pre-staging intents remain one-shot.
   if(j.pair==='img-rlusd'&&data.plannedImgBudgetDrops!==undefined&&['img','rlusd'].includes(kind)){
    const field=kind==='img'?'imgCommittedBudgetDrops':'rlusdCommittedBudgetDrops';
    const count=kind==='img'?'imgStageCount':'rlusdStageCount';
    const planned=BigInt(kind==='img'?data.plannedImgBudgetDrops:data.plannedRlusdBudgetDrops);
    const committed=BigInt(data[field]||'0')+BigInt(c.budget);
    if(committed>planned||Number(c.stageNumber)!==Number(data[count]||0))
     throw Error('acquisition_stage_identity_or_budget_conflict');
    data[field]=committed.toString();data[count]=(data[count]||0)+1;
    next=committed<planned?'buy_'+kind:kind==='img'?'buy_rlusd':'deposit';
   }
   save(j,data,next);
  }))return;
  if(!canPlan())return;
  let budget=kind==='img'?drops(value(d.cash).div(2)):d.cash;
  const h=await head(),issue=kind==='img'?IMG:kind==='rlusd'?RLUSD:PLX,p=await pool(XRP,issue,h);
  let budgetPlan=null;
  if(row.pair==='img-rlusd'){
   if(!rlusdEnabled||!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(rlusdPoolAccount))throw Error('img_rlusd_activation_required');
   const target=await pool(IMG,RLUSD,h,rlusdPoolAccount),imgXrp=kind==='img'?p:await pool(XRP,IMG,h),stableXrp=kind==='rlusd'?p:await pool(XRP,RLUSD,h);
   const market=imgXrp.a.div(imgXrp.b).times(stableXrp.b).div(stableXrp.a),quoted=target.b.div(target.a);
   if(quoted.div(market).minus(1).abs().times(10000).gt(maxAcquisitionImpactBps))throw Error('img_rlusd_market_price_mismatch');
   if(kind==='img'&&d.plannedImgBudgetDrops===undefined){
    // Set the full per-asset budget once, in the immutable first signed
    // intent. Later tranches retain that commitment after validation.
    budgetPlan=planEstateRlusdAcquisitionSplit({
     earmarkedCapitalDrops:d.cash,
     poolImg:target.a.toFixed(),poolRlusd:target.b.toFixed(),
     referenceXrpPerImg:imgXrp.a.div(imgXrp.b).div(1000000).toFixed(18),
     referenceXrpPerRlusd:stableXrp.a.div(stableXrp.b).div(1000000).toFixed(18)
    });
    if(!budgetPlan.bothAcquisitionBudgetsNonzero)throw Error('two_sided_acquisition_budget_below_minimum');
   }
   // Amounts are the *maximum authorized XRP SendMax*, not actual costs.
   // Each new stage requires its own validated-ledger pool depth snapshot.
   if((kind==='img'&& (budgetPlan||d.plannedImgBudgetDrops!==undefined))||
      (kind==='rlusd'&&d.plannedImgBudgetDrops!==undefined)){
    const planned=kind==='img'?(budgetPlan?.indicativeImgAcquisitionBudgetDrops||d.plannedImgBudgetDrops):
     d.plannedRlusdBudgetDrops;
    const committed=kind==='img'?d.imgCommittedBudgetDrops||'0':d.rlusdCommittedBudgetDrops||'0';
    const stages=kind==='img'?d.imgStageCount||0:d.rlusdStageCount||0;
    const stage=planEstateNextAcquisitionStage({
     plannedBudgetDrops:planned,committedBudgetDrops:committed,
     poolXrpReserveDrops:p.a.toFixed(0),maxImpactBps:maxAcquisitionImpactBps,
     completedStages:stages
    });
    if(!stage.ready)throw Error(stage.blocker||'acquisition_stage_not_needed');
    budget=BigInt(stage.nextStageSendMaxDrops)<BigInt(d.cash)?stage.nextStageSendMaxDrops:d.cash;
    if(BigInt(budget)<1n)throw Error('acquisition_cash_below_stage_minimum');
   }else if(kind==='rlusd'&&d.plannedRlusdBudgetDrops!==undefined){
    // Older signed one-shot IMG intents must complete under original
    // immutable semantics, not silently receive a new budget policy.
    budget=(integer(d.plannedRlusdBudgetDrops)<integer(d.cash)?d.plannedRlusdBudgetDrops:d.cash);
   }
   if(value(budget).times(10000).div(p.a.plus(value(budget))).gt(maxAcquisitionImpactBps))throw Error('acquisition_price_impact_limit');
  }
  if(integer(budget)<1n)throw Error('capital_below_conversion_minimum');
  const output=buyQuote(p,budget,slippageBps);
  await inventory(issue,h,{increase:output});
  ensure(row,d,step,'capital_buy',{TransactionType:'Payment',Destination:treasury,Amount:{...issue,value:output},SendMax:budget,Flags:0},{budget,output,...(row.pair==='img-rlusd'&&kind==='img'&&budgetPlan?{
   plannedImgBudgetDrops:budgetPlan.indicativeImgAcquisitionBudgetDrops,
   plannedRlusdBudgetDrops:budgetPlan.indicativeRlusdAcquisitionBudgetDrops}:{}),
   ...(row.pair==='img-rlusd'&&d.plannedImgBudgetDrops!==undefined?{
    stageNumber:kind==='img'?d.imgStageCount||0:d.rlusdStageCount||0}:{}),
   ...(row.pair==='img-rlusd'&&kind==='img'&&budgetPlan?{stageNumber:0}:{})},h);
 }
 async function deposit(row,d){
  if(applyConfirmed(row,d,'deposit',(r,c,p,j,data)=>{
   const observedLp=balanceDelta(r,treasury,c.lp),lp=value(token(observedLp)),img=boundedTokenDebit(r,treasury,IMG,data.img),other=j.pair==='img-xrp'?xrpMovement(r,treasury).negated():boundedTokenDebit(r,treasury,counter(j),data[counterKey(j)]);
   if(!lp.gte(value(c.minimumLp))||!img.gt(0)||img.gt(value(data.img))||!other.gt(0)||other.gt(value(data[counterKey(j)])))throw Error('deposit_movement_proof_mismatch');
   const imgBasis=ceil(value(data.imgCost).times(img).div(value(data.img))),otherBasis=j.pair==='img-xrp'?other.toFixed():ceil(value(data[counterKey(j)+'Cost']).times(other).div(value(data[counterKey(j)])));
   data.basis=value(imgBasis).plus(otherBasis).plus(data.fees).plus(p.fee_drops).toFixed();
   subtract(data,'img',img);subtract(data,'imgCost',value(imgBasis));
   if(j.pair!=='img-xrp'){subtract(data,counterKey(j),other);subtract(data,counterKey(j)+'Cost',value(otherBasis));}else subtract(data,'cash',other);
   data.lp=lp.toFixed();data.lpAccount=c.lp.issuer;data.lpCurrency=c.lp.currency;data.fees='0';data.carryBasis=null;
   for(const [k,extra,cost] of [['img','residualImg','imgCost'],['plx','residualPlx','plxCost'],['rlusd','residualRlusd','rlusdCost']]){data[extra]=value(data[extra]||'0').plus(data[k]||'0').toFixed();data[extra+'Cost']=value(data[extra+'Cost']||'0').plus(data[cost]||'0').toFixed();data[k]='0';data[cost]='0';}
   db.prepare('UPDATE estate_liquidity_jobs SET last_harvest_hour=? WHERE id=?').run(Math.floor(p.close_ms/3600000)*3600000,j.id);
   save(j,data,'invested');
  }))return;
  if(!canPlan())return;
  const h=await head(),other=counter(row),p=await pool(IMG,other,h,row.pair==='img-plx'?imgPlxPoolAccount:row.pair==='img-rlusd'?rlusdPoolAccount:undefined),otherAmount=d[counterKey(row)];
  await inventory(IMG,h,{spend:d.img});if(row.pair!=='img-xrp')await inventory(other,h,{spend:otherAmount});
  const minimumLp=token(N.minimum(value(d.img).div(p.a),value(otherAmount).div(p.b)).times(p.supply).times(10000-slippageBps).div(10000));
  ensure(row,d,'deposit','capital_deposit',{TransactionType:'AMMDeposit',Asset:IMG,Asset2:other,Amount:{...IMG,value:token(d.img)},Amount2:row.pair==='img-xrp'?otherAmount:{...other,value:token(otherAmount)},LPTokenOut:{...p.lp,value:minimumLp},Flags:0x00100000},{lp:p.lp,minimumLp},h);
 }
 function sellQuote(p,amount){const n=value(amount),net=100000-p.fee;return drops(p.a.times(n).times(net).div(p.b.times(100000).plus(n.times(net))).times(10000-slippageBps).div(10000));}
 async function rlUsdExitQuote(p,lp,h){
  const share=value(lp).div(p.supply);if(!share.gt(0)||share.gt(1))throw Error('invalid_lp_share');
  const img=await pool(XRP,IMG,h),stable=await pool(XRP,RLUSD,h);
  return value(sellQuote(img,p.a.times(share).toFixed())).plus(sellQuote(stable,p.b.times(share).toFixed()));
 }
 async function convertRlusd(row,d){
  if(applyConfirmed(row,d,'convert_rlusd',(r,c,p,j,data)=>{
   const debit=boundedTokenDebit(r,treasury,RLUSD,data.harvestRlusd),xrp=xrpMovement(r,treasury);
   if(!xrp.eq(value(c.output))||r.meta.delivered_amount!==c.output)throw Error('rlusd_conversion_proof_mismatch');
   subtract(data,'rlusd',debit);const residual=value(data.harvestRlusd).minus(debit);
   data.residualRlusd=value(data.residualRlusd||'0').plus(residual).toFixed();subtract(data,'rlusd',residual);
   data.harvestXrp=value(data.harvestXrp).plus(xrp).toFixed();data.harvestFees=value(data.harvestFees).plus(p.fee_drops).toFixed();
   save(j,data,'convert_profit');
  }))return;
  if(!canPlan())return;const h=await head(),p=await pool(XRP,RLUSD,h),output=sellQuote(p,d.harvestRlusd);
  if(integer(output)<1n)throw Error('rlusd_conversion_below_one_drop');
  await inventory(RLUSD,h,{spend:d.harvestRlusd});
  ensure(row,d,'convert_rlusd','profit_convert',{TransactionType:'Payment',Destination:treasury,Amount:output,SendMax:{...RLUSD,value:token(d.harvestRlusd)},Flags:0},{output},h);
 }
 async function harvest(row,d){
  if(!canPlan()||!harvestEnabled||!['img-xrp','img-rlusd'].includes(row.pair)||!value(d.lp).gt(0))return;
  const hour=now()-now()%3600000;if(row.last_harvest_hour===hour)return;
  const holders=ownership.at(now());if(!holders.length)return;
  const h=await head();
  const p=row.pair==='img-rlusd'?await pool(IMG,RLUSD,h,rlusdPoolAccount):await pool(XRP,IMG,h);
  if(p.account!==d.lpAccount||p.lp.currency!==d.lpCurrency)throw Error('harvest_position_identity_mismatch');
  await lpInventory(p,h);
  const quoted=row.pair==='img-rlusd'?await rlUsdExitQuote(p,d.lp,h):value(liquidationQuote(p,d.lp)).times(10000-slippageBps).div(10000);
  // Do not distribute one lot's gains while another new-policy lot is impaired
  // or still undergoing acquisition/realization. Fresh executable quotes only.
  if(row.pair==='img-rlusd')for(const j of jobs().filter(j=>j.pair==='img-rlusd'&&j.id!==row.id)){
   if(j.state!=='invested')throw Error('portfolio_reconciliation_pending');
   const other=JSON.parse(j.data_json),v=await rlUsdExitQuote(p,other.lp,h);
   if(v.lt(value(other.basis)))throw Error('portfolio_loss_recovery_required');
  }
  const ownerCount=new Set(holders.map(h=>h.acct)).size;
  // Do not churn liquidity for proceeds that cannot cover costs and payments.
  const fees=new N(maxFeeDrops).times((row.pair==='img-rlusd'?8:4)+ownerCount*2);
  if(quoted.lte(value(d.basis).plus(fees))){db.prepare('UPDATE estate_liquidity_jobs SET last_harvest_hour=? WHERE id=?').run(hour,row.id);return;}
  ensure(row,d,'withdraw','profit_withdraw',{TransactionType:'AMMWithdraw',Asset:row.pair==='img-rlusd'?IMG:XRP,Asset2:row.pair==='img-rlusd'?RLUSD:IMG,LPTokenIn:{...p.lp,value:token(d.lp)},Flags:0x00010000},{lp:p.lp,positionLp:d.lp,basis:d.basis,harvestHour:hour},h);
  save(row,d,'withdraw');
 }
 async function withdrawal(row,d){
  if(!applyConfirmed(row,d,'withdraw',(r,c,p,j,data)=>{
   verifiedLpBurn(r,treasury,c.lp,c.positionLp);const img=value(token(balanceDelta(r,treasury,IMG))),xrp=j.pair==='img-rlusd'?value('0'):xrpMovement(r,treasury),stable=j.pair==='img-rlusd'?value(token(balanceDelta(r,treasury,RLUSD))):value('0');
   if(!img.gt(0)||(j.pair==='img-rlusd'?!stable.gt(0)||!xrpMovement(r,treasury).isZero():!xrp.gt(0))||data.lp!==c.positionLp||data.basis!==c.basis)throw Error('withdrawal_principal_proof_mismatch');
   data.lp='0';data.harvestImg=img.toFixed();data.harvestXrp=xrp.toFixed();data.harvestFees=p.fee_drops;data.harvestBasis=c.basis;data.harvestSource=p.tx_hash;data.harvestHour=c.harvestHour;
   data.img=value(data.img).plus(img).toFixed();
   if(j.pair==='img-rlusd'){data.harvestRlusd=stable.toFixed();data.rlusd=value(data.rlusd).plus(stable).toFixed();}
   save(j,data,j.pair==='img-rlusd'?'convert_rlusd':'convert_profit');
  }))throw Error('withdrawal_intent_missing');
 }
 async function convert(row,d){
  let portfolioImpaired=false,residualHoldback=value('0');
  if(row.pair==='img-rlusd'&&pending(row,d,'convert')?.state==='validated'){
   const h=await head(),p=await pool(IMG,RLUSD,h,rlusdPoolAccount);
   for(const j of jobs().filter(j=>j.pair==='img-rlusd')){
    const position=JSON.parse(j.data_json);
    // Unsold residual cost is withheld in full, rather than treating a thin
    // market's marked value as recovered purchase capital.
    residualHoldback=residualHoldback.plus(position.residualImgCost||'0').plus(position.residualRlusdCost||'0');
    if(j.id!==row.id&&(j.state!=='invested'||(await rlUsdExitQuote(p,position.lp,h)).lt(value(position.basis))))portfolioImpaired=true;
   }
  }
  if(applyConfirmed(row,d,'convert',(r,c,p,j,data)=>{
   const debit=boundedTokenDebit(r,treasury,IMG,data.harvestImg),xrp=xrpMovement(r,treasury);
   if(!debit.gt(0)||debit.gt(value(data.harvestImg))||!xrp.eq(value(c.output))||r.meta.delivered_amount!==c.output)throw Error('profit_conversion_proof_mismatch');
   subtract(data,'img',debit);data.harvestFees=value(data.harvestFees).plus(p.fee_drops).toFixed();data.harvestXrp=value(data.harvestXrp).plus(xrp).toFixed();
   const residual=value(data.harvestImg).minus(debit);
   data.residualImg=value(data.residualImg||'0').plus(residual).toFixed();subtract(data,'img',residual);
   // Undebited IMG is retained as position residual, never counted as XRP profit.
   const net=value(data.harvestXrp).minus(data.harvestFees),basis=value(data.harvestBasis),priorLoss=value(integer(db.prepare('SELECT drops FROM estate_xrp_realized_loss_carry WHERE id=1').get().drops).toString()),change=net.minus(basis),profit=portfolioImpaired?value('0'):N.maximum(0,change.minus(priorLoss).minus(residualHoldback));
   db.prepare('UPDATE estate_xrp_realized_loss_carry SET drops=? WHERE id=1').run(N.maximum(0,priorLoss.minus(change)).toFixed());
   if(net.lt(0))throw Error('negative_realized_proceeds');
   const holders=ownership.at(p.close_ms),owners=new Set(holders.map(h=>h.acct)),feeBudget=new N(maxFeeDrops).times(owners.size),distributable=holders.length&&profit.gt(feeBudget)?drops(profit.minus(feeBudget)):'0';
   const availableAfter=Math.floor(p.close_ms/3600000)*3600000+3600000,source=p.tx_hash;
   db.prepare('INSERT INTO estate_xrp_profit_receipts(source_id,job_id,realized_at_ms,available_after_ms,gross_drops,basis_drops,cost_drops,distributable_drops,loss_carry_drops) VALUES(?,?,?,?,?,?,?,?,?)').run(source,j.id,p.close_ms,availableAfter,data.harvestXrp,data.harvestBasis,data.harvestFees,distributable,priorLoss.toFixed());
   if(integer(distributable)>0n){
    if(integer(distributable)>BigInt(Number.MAX_SAFE_INTEGER))throw Error('profit_allocation_exceeds_safe_range');
    const combined=new Map();for(const a of allocateProfit(Number(distributable),holders))combined.set(a.acct,(combined.get(a.acct)||0)+a.amountDrops);
    for(const [owner,amount] of combined){if(!amount)continue;db.prepare("INSERT INTO estate_xrp_profit_payouts(id,source_id,owner,amount_drops,available_after_ms,state,tx_hash,base_amount_drops) VALUES(?,?,?,?,?,'queued',NULL,?)").run(hash(source+':'+owner),source,owner,String(amount),availableAfter,String(amount));
     if(j.pair==='img-rlusd')db.prepare('UPDATE estate_xrp_profit_payouts SET payout_policy=2 WHERE id=?').run(hash(source+':'+owner));}
   }
   const capital=net.minus(distributable).minus(integer(distributable)>0n?feeBudget:0);
   const previousCash=value(data.cash);data.cash=previousCash.plus(capital).toFixed();data.carryBasis=null;data.generation++;data.fees='0';data.lp='0';
   for(const k of ['harvestImg','harvestXrp','harvestFees','harvestBasis','harvestSource','harvestHour','harvestRlusd'])delete data[k];
   db.prepare('UPDATE estate_liquidity_jobs SET last_harvest_hour=? WHERE id=?').run(Math.floor(p.close_ms/3600000)*3600000,j.id);
   save(j,data,'buy_img');
  }))return;
  if(!canPlan())return;
  const h=await head(),p=await pool(XRP,IMG,h),budget=value(d.harvestImg),net=100000-p.fee;
  const output=drops(p.a.times(budget).times(net).div(p.b.times(100000).plus(budget.times(net))).times(10000-slippageBps).div(10000));
  if(integer(output)<1n)throw Error('profit_conversion_below_one_drop');
  await inventory(IMG,h,{spend:d.harvestImg});
  ensure(row,d,'convert','profit_convert',{TransactionType:'Payment',Destination:treasury,Amount:output,SendMax:{...IMG,value:token(d.harvestImg)},Flags:0},{output},h);
 }
 async function payouts(){
  for(const row of db.prepare("SELECT * FROM estate_xrp_profit_payouts WHERE state='queued' AND payout_policy=1 ORDER BY available_after_ms,id").all()){
   const key='profit:'+row.id,prior=executor.get(key);
   if(prior?.state==='validated')executor.apply(prior,(r,c,proof)=>{
    if(r.meta.delivered_amount!==row.amount_drops||!xrpMovement(r,treasury).eq(value(row.amount_drops).negated()))throw Error('native_payout_delivery_mismatch');
    const remainder=integer(c.feeBudgetDrops)-integer(proof.fee_drops);if(remainder<0n)throw Error('native_fee_budget_exceeded');
    const credit=integer(db.prepare('SELECT amount_drops FROM estate_xrp_profit_credits WHERE owner=?').get(row.owner)?.amount_drops||'0');
    db.prepare('INSERT INTO estate_xrp_profit_credits VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET amount_drops=excluded.amount_drops').run(row.owner,(credit+remainder).toString());
    db.prepare("UPDATE estate_xrp_profit_payouts SET state='confirmed',tx_hash=? WHERE id=? AND state='queued'").run(proof.tx_hash,row.id);
   });
   if(prior)continue;
   if(!payoutsEnabled||guard.paused()||!canPlan())continue;
   const through=reserveExists(db,'estate_img_scan_watermarks')?db.prepare('SELECT scanned_through_ms FROM estate_img_scan_watermarks WHERE id=1').get()?.scanned_through_ms:0;
   if(!through||through<row.available_after_ms)continue;
   if(row.owner===treasury||row.owner===imgIssuer||row.owner===plxIssuer){lastBlock='self_or_issuer_profit_payout_review';continue;}
   const credit=integer(db.prepare('SELECT amount_drops FROM estate_xrp_profit_credits WHERE owner=?').get(row.owner)?.amount_drops||'0'),amount=(integer(row.amount_drops)+credit).toString();
   if(integer(amount)>integer(maxNativePayoutDrops)){lastBlock='native_profit_payment_budget_limit';continue;}
   const today=now()-now()%86400000,used=db.prepare("SELECT draft_json FROM estate_treasury_transactions WHERE purpose='xrp_profit_payout' AND submitted_at>=? AND tx_hash IS NOT NULL").all(today).reduce((n,r)=>n+integer(JSON.parse(r.draft_json).Amount),0n);
   if(used+integer(amount)>integer(maxNativeDailyDrops)){lastBlock='native_profit_daily_budget_limit';continue;}
   const h=await head(),r=(await client.request({command:'account_info',account:row.owner,ledger_hash:h.hash})).result;
   if(r?.validated!==true||r.ledger_hash!==h.hash||r.account_data?.Account!==row.owner||(r.account_data.Flags&0x00020000)){lastBlock='profit_recipient_unavailable';continue;}
   db.exec('BEGIN IMMEDIATE');try{
    if(executor.get(key))throw Error('native_payout_claim_conflict');
    db.prepare('UPDATE estate_xrp_profit_payouts SET amount_drops=? WHERE id=? AND state=\'queued\'').run(amount,row.id);
    db.prepare('INSERT INTO estate_xrp_profit_credits VALUES(?,\'0\') ON CONFLICT(owner) DO UPDATE SET amount_drops=\'0\'').run(row.owner);
    executor.ensure(key,'xrp_profit_payout',{Account:treasury,TransactionType:'Payment',Destination:row.owner,Amount:amount,Flags:0},{payoutId:row.id,amountDrops:amount,feeBudgetDrops:String(maxFeeDrops)});db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
  }
 }
 async function tick(){
  if(busy)return {blocked:'busy'};busy=true;lastBlock=null;
  try{
   if(fundingEnabled)seed();
   for(const row of jobs()){
    const d=validateData(JSON.parse(row.data_json));
    try{
     // Preserve historical cost basis, position rows, signed submissions
     // and outstanding customer claims. Never automatically roll retired
     // LP positions back into old AMMs; manual accounting migration only.
     if(!legacyTradingEnabled&&row.pair!=='img-rlusd')continue;
     if(row.pair==='img-rlusd'&&!rlusdEnabled&&!['withdraw','convert_rlusd','convert_profit'].includes(row.state)&&!['buy_img','buy_rlusd','deposit'].some(step=>pending(row,d,step)))throw Error('img_rlusd_activation_required');
     if(row.state==='buy_img'&&(fundingEnabled||pending(row,d,buyStep(row,d,'img'))))await buy(row,d,'img');
     else if(row.state==='buy_rlusd'&&(fundingEnabled||pending(row,d,buyStep(row,d,'rlusd'))))await buy(row,d,'rlusd');
     else if(row.state==='buy_plx'&&(fundingEnabled||pending(row,d,'buy_plx')))await buy(row,d,'plx');
     else if(row.state==='deposit'&&(fundingEnabled||pending(row,d,'deposit')))await deposit(row,d);
     else if(row.state==='invested'&&harvestEnabled&&!guard.paused())await harvest(row,d);
     else if(row.state==='withdraw')await withdrawal(row,d);
     else if(row.state==='convert_rlusd'&&(harvestEnabled||pending(row,d,'convert_rlusd')))await convertRlusd(row,d);
     else if(row.state==='convert_profit'&&(harvestEnabled||pending(row,d,'convert')))await convert(row,d);
    }catch(e){note(row,e.message);}
   }
   await payouts();await nativeRewards.tick();const result=await executor.tick();if(result.blocked)lastBlock=result.blocked;lastError=null;return result;
  }catch(e){lastError=e.message;return {blocked:e.message};}finally{busy=false;}
 }
 function status(owner){return {legacyAmmTradingEnabled:legacyTradingEnabled,
  legacyPositionsRetiredFromAutomation:jobs().filter(j=>j.pair!=='img-rlusd').length,
  imgRlusdFundingEnabled:fundingEnabled&&rlusdEnabled,liquidityPositions:jobs().filter(j=>j.pair==='img-rlusd').map(j=>{const d=JSON.parse(j.data_json);return {poolAccount:d.lpAccount||rlusdPoolAccount||null,state:j.state,note:j.note,lpTokens:d.lp,costBasisDrops:d.basis,uninvestedDrops:d.cash,lastCheckedHour:j.last_harvest_hour};}),imgRlusdPoolAccount:rlusdPoolAccount||null,imgRlusdStatus:!fundingEnabled?'disabled':!rlusdEnabled||!rlusdPoolAccount?'awaiting_pool_activation':guard.paused()?'treasury_paused':lastError||lastBlock||'enabled',capitalFundingEnabled:fundingEnabled,xrpProfitHarvestEnabled:harvestEnabled,imgXrpProfitDistributionsEnabled:harvestEnabled&&payoutsEnabled,
  liquidityStatus:lastError||lastBlock||(!fundingEnabled?'disabled':guard.paused()?'treasury_paused':'enabled'),
  xrpProfitCreditDrops:owner?db.prepare('SELECT amount_drops FROM estate_xrp_profit_credits WHERE owner=?').get(owner)?.amount_drops||'0':'0',
  xrpProfitPayouts:owner?db.prepare('SELECT amount_drops,available_after_ms,state,tx_hash,currency,delivered,note,payout_policy,carried FROM estate_xrp_profit_payouts WHERE owner=? ORDER BY available_after_ms DESC LIMIT 100').all(owner):[]};}
 return {tick,status,reservedDrops:()=>estateCashReserve(db),executor};
}
module.exports={createEstateLiquidityRuntime,estateCashReserve,estateGuardReserve};
