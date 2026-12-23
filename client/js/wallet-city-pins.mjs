// Optional report overlay. The file is read locally after Wallet City access;
// no account, relationship or asset data is posted or stored.
const address=s=>typeof s==='string'&&/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(s);
const hash=s=>typeof s==='string'&&/^[a-fA-F0-9]{64}$/.test(s);
const positive=s=>typeof s==='string'&&/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(s)&&Number.isFinite(+s)&&+s>0;
export const PINS_MAX_BYTES=120000;

export function overlayPins(report,file){
 if(file?.kind!=='wallet-city-pins-v1'||!Number.isSafeInteger(file.ledger)||file.ledger<=0||
  !Array.isArray(file.wallets)||file.wallets.length>20||!Array.isArray(file.edges)||file.edges.length>150)throw Error('Invalid wallet pin snapshot');
 const markets={...report.markets}, additions=new Map(), links=[], seen=new Set(), byAsset=new Map(), walletMarkets=new Map();
 const currency=s=>typeof s==='string'&&/^[a-f\d]{40}$/i.test(s)?s.toUpperCase():s;
 for(const [k,m] of Object.entries(markets))if(address(m.issuer)&&m.currency)byAsset.set(m.issuer+':'+currency(m.currency),k);
 for(const w of file.wallets){
  if(!address(w?.wallet)||!Array.isArray(w.holdings)||w.holdings.length>250||walletMarkets.has(w.wallet))continue;
  const positions=new Set();walletMarkets.set(w.wallet,positions);
  for(const h of w.holdings){
   const m=byAsset.get(h?.issuer+':'+currency(h?.currency));
   if(!m||!positive(h.balance)||positions.has(m))continue;
   positions.add(m);
   const rows=additions.get(m)||[];rows.push({key:w.wallet,balance:h.balance,pinLedger:file.ledger,...(w.type==='amm'&&{role:'Pool'})});additions.set(m,rows);
  }
 }
 for(const [m,rows] of additions){
  const existing=markets[m].leaders||[], ix=new Map(existing.map(w=>[w.key,w]));
  markets[m]={...markets[m],leaders:[...rows.map(w=>({...ix.get(w.key),...w})),...existing.filter(r=>!rows.some(w=>w.key===r.key))]};
 }
 for(const e of file.edges){
  if(!address(e?.from)||!address(e.to)||e.from===e.to||!hash(e.hash)||!Number.isSafeInteger(e.ledger)||e.ledger>file.ledger||e.ledger<1)continue;
  const type=e.kind;
  if(!['Activation','AMM creation','XRP transfer','Token transfer'].includes(type)||(!positive(e.amount)&&!(['Activation','AMM creation'].includes(type)&&e.amount==null)))continue;
  const token=type==='Token transfer'&&byAsset.get(e.issuer+':'+currency(e.currency));
  const scopes=type==='Token transfer'?(token?[token]:[]):new Set([...(walletMarkets.get(e.from)||[]),...(walletMarkets.get(e.to)||[]),...(walletMarkets.get(e.seed)||[])]);
  if(!['Activation','AMM creation'].includes(type)&&(!walletMarkets.has(e.from)||!walletMarkets.has(e.to)))continue;
  if(['Activation','AMM creation'].includes(type)&&!walletMarkets.has(e.seed))continue;
  for(const m of scopes){
   const key=m+'|'+e.hash.toUpperCase();
   if(seen.has(key))continue;seen.add(key);
   links.push({market:m,kind:type,source:e.from,destination:e.to,receipt:'https://xrpscan.com/tx/'+e.hash.toUpperCase(),amount:e.amount,
     unit:type==='Token transfer'?m:'XRP',detail:'Imported ledger receipt '+e.ledger+'; not a claim of common ownership.'});
  }
 }
 const dedup=new Set(links.map(l=>l.market+'|'+l.receipt));
 const edges=[...links,...(report.edges||[]).filter(e=>!dedup.has(e.market+'|'+String(e.receipt).toUpperCase()))];
 return {report:{...report,markets,edges},pinned:[...additions.values()].flat().length,wallets:walletMarkets.size,markets:[...additions.keys()],links:links.length};
}
