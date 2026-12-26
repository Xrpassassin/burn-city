'use strict';
// Internal adapters only. No routes and no submission method.
const { decode, verifySignature, deriveAddress, hashes } = require('xrpl');
const { exactlyOneMemo } = require('./treasury-tx-claims');
const { CURRENCY, ISSUER, MEMO } = require('./chicken-arena-catalog');
const HASH = /^[0-9A-F]{64}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAYMENT_FIELDS = new Set([
  'TransactionType','Account','Destination','DestinationTag','Sequence','LastLedgerSequence',
  'Amount','Fee','Flags','SigningPubKey','TxnSignature','Memos',
]);

function signingRequest(transaction, network) {
  if (!transaction || !['mainnet','testnet'].includes(network)) throw new Error('invalid_signing_request');
  return {txjson:structuredClone(transaction), options:{submit:false,force_network:network.toUpperCase()}};
}

function signedQuote(payload, {uuid, transaction, maxFeeDrops, network}) {
  if (!UUID.test(uuid) || payload?.meta?.uuid !== uuid || payload.meta.signed !== true ||
      payload.meta.resolved !== true || !transaction || !['mainnet','testnet'].includes(network) ||
      !Number.isSafeInteger(maxFeeDrops) || maxFeeDrops <= 0 || maxFeeDrops > 100000) return null;
  // Signing-only responses need not have a dispatch node. If present, it cannot disagree.
  const {hex,txid,dispatched_nodetype} = payload.response || {};
  if (dispatched_nodetype && String(dispatched_nodetype).toLowerCase() !== network) return null;
  if (typeof hex !== 'string' || !/^(?:[0-9a-f]{2}){1,1024}$/i.test(hex) || typeof txid !== 'string' ||
      !HASH.test(txid.toUpperCase())) return null;
  try {
    const t = decode(hex);
    if (Object.keys(t).some(k=>!PAYMENT_FIELDS.has(k))) return null;
    const fields=['TransactionType','Account','Destination','DestinationTag','Sequence','LastLedgerSequence'];
    if (transaction.TransactionType !== 'Payment' || fields.some(k=>t[k]!==transaction[k])) return null;
    if (t.Flags !== undefined && t.Flags !== 0 && t.Flags !== 0x80000000) return null;
    if (!t.Amount || typeof t.Amount !== 'object' || !transaction.Amount ||
        t.Amount.currency !== transaction.Amount.currency || t.Amount.issuer !== transaction.Amount.issuer ||
        t.Amount.value !== transaction.Amount.value) return null;
    if (typeof t.Fee !== 'string' || !/^[1-9][0-9]{0,5}$/.test(t.Fee) || Number(t.Fee)>maxFeeDrops) return null;
    if (t.Memos?.length !== 1 || transaction.Memos?.length !== 1) return null;
    const m=t.Memos[0].Memo, q=transaction.Memos[0].Memo;
    if (Object.keys(m).length !== 2 || m.MemoType !== q.MemoType || m.MemoData !== q.MemoData) return null;
    if (!t.SigningPubKey || !t.TxnSignature || deriveAddress(t.SigningPubKey)!==t.Account || !verifySignature(hex)) return null;
    const hash=hashes.hashSignedTx(hex);
    if (hash!==txid.toUpperCase()) return null;
    return {hash, blob:hex.toUpperCase()};
  } catch { return null; }
}

function covers(range, lo, hi) {
  if (typeof range !== 'string' || !/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(range)) return false;
  return range.split(',').some(part=>{
    const [a,b=a] = part.split('-').map(Number);
    return a<=lo && b>=hi;
  });
}

// Use one trusted history server for the entire query. A marker at the page
// cap, a shrunk range, a missing validation flag or an ambiguous payment
// never permits replacement of the order.
async function terminalHistory(request,row,{destination=ISSUER,currency=CURRENCY,memo=MEMO,maxWindow=20}={}) {
  const lo=row.first_ledger, hi=row.last_ledger;
  if (typeof request !== 'function' || !Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
      lo <= 0 || hi < lo || hi-lo>=maxWindow) return {status:'pending'};
  const result = async args => (await request({...args,api_version:2}))?.result;
  try {
    const ready = async () => {
      const info=(await result({command:'server_info'}))?.info;
      return Number.isSafeInteger(info?.validated_ledger?.seq) && info.validated_ledger.seq>hi &&
        covers(info.complete_ledgers,lo,hi);
    };
    if (!await ready()) return {status:'pending'};
    let marker;
    const markers=new Set(), candidates=new Set();
    for(let page=0;page<12;page++){
      const h=await result({command:'account_tx',account:row.buyer,ledger_index_min:lo,ledger_index_max:hi,
        binary:false,limit:100,...(marker===undefined?{}:{marker})});
      if(h?.account!==row.buyer || h.ledger_index_min!==lo || h.ledger_index_max!==hi || h.validated!==true ||
          !Array.isArray(h.transactions)) return {status:'pending'};
      for(const entry of h.transactions){
        const tx=entry.tx_json || entry.tx, ix=entry.ledger_index ?? tx?.ledger_index;
        const hash=String(entry.hash || tx?.hash || '').toUpperCase();
        if(entry.validated!==true || !tx || !Number.isSafeInteger(ix) || ix<lo || ix>hi ||
            !HASH.test(hash) || !entry.meta?.TransactionResult) return {status:'pending'};
        if (tx.Account!==row.buyer || tx.TransactionType!=='Payment' || tx.Destination!==destination ||
            entry.meta.TransactionResult!=='tesSUCCESS') continue;
        const amount=tx.DeliverMax??tx.Amount;
        if(hash===row.signed_hash || tx.DestinationTag===row.tag || exactlyOneMemo(tx,memo,row.id) ||
           (tx.Sequence===row.account_sequence && amount?.currency===currency)) candidates.add(hash);
      }
      marker=h.marker;
      if(marker==null){
        if (!await ready()) return {status:'pending'};
        if(candidates.size>1) return {status:'review'};
        if(candidates.size===1)return {status:'reconcile',hash:[...candidates][0]};
        return {status:'expired'};
      }
      const key=JSON.stringify(marker);
      if(markers.has(key)) return {status:'pending'};
      markers.add(key);
    }
  } catch { /* A provider gap or disconnect never expires an order. */ }
  return {status:'pending'};
}

module.exports={signingRequest,signedQuote,terminalHistory};
