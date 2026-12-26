import {lpPositionMap} from './wallet-city-lp-view.mjs';

export function topDistrict(asset,holders,lp,lifecycle,historic){
  const {id,name,currency,issuer}=asset;
  const rows=holders?.token===id?holders.rows.slice(0,50):[];
  const pool=lp?.token===id?lp.pool:null;
  const pooled=pool&&lp.pair?.some(a=>a.currency==='XRP'&&!a.issuer)&&lp.pair?.some(a=>a.issuer===issuer&&a.currency===currency);
  const market=name+' · #'+asset.rank;
  const label=name+'/XRP AMM';
  const leaders=rows.filter(r=>!pooled||r.address!==pool).map(r=>({key:r.address,balance:r.balance,holdingRank:r.rank}));
  if(pooled)leaders.unshift({key:pool,label,role:'Pool',balance:rows.find(r=>r.address===pool)?.balance});
  // Do not carry a previously indexed positive balance over a verified exit from a newer source.
  const latest=lifecycle?.token===id&&!lifecycle.stale?lifecycle:null;
  if(latest)for(const r of latest.graveyard?.wallets||[]){const leader=leaders.find(l=>l.key===r.wallet);if(leader)leader.balance='0';}
  const base={...(latest&&{ledger_index:latest.ledger}),markets:{[market]:{issuer,currency,leaders,ranked_district:true,...(historic&&{inspected_exit:{...historic,market}}),...(latest&&{graveyard:latest.graveyard,burn_scope:latest.burn_scope}),...(pooled&&{pool})}},edges:[],exchanges:{}};
  const pipes=pooled?lpPositionMap(base,market,pool,label,lp):null;
  if(pipes)for(const r of pipes.rows){
    if(!leaders.some(v=>v.key===r.wallet))leaders.push({key:r.wallet});
  }
  return {market,pool:pooled?pool:null,label,rows,report:{...base,edges:pipes?.report.edges||[]}};
}

export function xrpltoCredit(){
  const a=document.createElement('a');
  a.textContent='Data by xrpl.to';a.href='https://xrpl.to';a.target='_blank';a.rel='noopener noreferrer';
  return a;
}
