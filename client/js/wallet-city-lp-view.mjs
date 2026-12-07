const account=s=>typeof s==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(s);
const positive=s=>typeof s==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(s)&&Number.isFinite(+s)&&+s>0;

export function lpPositionMap(report,market,pool,label,snapshot){
 if(!account(pool)||snapshot?.pool!==pool||!Number.isSafeInteger(snapshot.ledger)||!Object.hasOwn(report.markets||{},market))return null;
 const m=report.markets[market];
 if(![m.pool,m.swap_scope?.pool,m.pair_scope?.pool].includes(pool))return null;
 const seen=new Set(),valid=[];
 for(const row of (Array.isArray(snapshot.rows)?snapshot.rows:[]).slice(0,12)){
   if(!account(row.wallet)||row.wallet===pool||seen.has(row.wallet)||!positive(row.balance))continue;
   seen.add(row.wallet);valid.push(row);
 }
 const exchanges=Object.fromEntries(Object.entries(report.exchanges||{}).filter(([a])=>seen.has(a)));
 const edges=valid.map(r=>({market,kind:'LP holding',unit:'LP',amount:r.balance,source:r.wallet,destination:pool,destination_name:label,
   detail:'Ledger '+snapshot.ledger+' · '+(Number.isFinite(+r.share_pct)&&+r.share_pct>0?r.share_pct+'% of issued LP tokens.':'Share is below display precision.')} ));
 return {report:{...report,exchanges,edges,markets:{...report.markets,[market]:{...m,leaders:[
   {key:pool,label,role:'Pool'},...valid.map(({wallet})=>({key:wallet})),
 ],burn_scope:null,graveyard:null}}},rows:valid};
}
