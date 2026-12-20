// Static preview accepts the same row kinds a verified snapshot adapter
// would provide. Unknown accounts are never offered as gift destinations.
const AMOUNT=/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
export function selectableGiftHolders(rows,{issuer,owner,currency}){
 const seen=new Set();
 return rows.filter(row=>{
  if(row?.kind!=='wallet'||row.issuer!==issuer||row.currency!==currency||
    typeof row.balance!=='string'||!AMOUNT.test(row.balance)||!(Number(row.balance)>0)||
    !Number.isFinite(Number(row.balance))||!row.address||[owner,issuer].includes(row.address)||seen.has(row.address))return false;
  seen.add(row.address);return true;
 });
}

const issuer='rPti2PpG8NfpjG7ZUVLLPaoF9Azb3kroJG',currency='GIFT';
export const giftDemoToken=Object.freeze({issuer,currency});
// The addresses below were generated for this synthetic preview.
export const giftDemoRows=Object.freeze([
 ['r92rsMCzWrvzJAuVMKC7SiS19VCrV8NYgP','120','wallet'],
 ['rsL3BkNbfYfvqcpfGAE3eqti4zmgGHyytS','25.2','wallet'],
 ['rUb5G7YMivLxBcbTXJtcUDrbGS81maVn5E','800','amm'],
 ['r4uM81boQvTUAUsqox4zg8pyrzgXA4FFeF','71','exchange'],
 ['rs9LWSYfrKoL7XkhkcHirA6HLBvEa9SGa8','3','unknown'],
].map(([address,balance,kind])=>Object.freeze({address,balance,kind,issuer,currency})));
