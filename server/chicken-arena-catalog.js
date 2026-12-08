'use strict';
// First-sale checkout contract. No HTTP endpoints or signing; never used by matches.
const { exactlyOneMemo } = require('./treasury-tx-claims');
const ISSUER = 'rsTpWqoecj7SvakE7N1H82zWEKyCxRx1wW';
const CURRENCY = '424C41434B000000000000000000000000000000';
const MEMO = 'burncity/roost-chicken';
const ROOST_SIGN_MINUTES = 5;
const ROOST_LEDGER_WINDOW = 120;
const CATALOG = Object.freeze({
  starter: Object.freeze({ amount:'1', finish:'natural' }),
  deluxe: Object.freeze({ amount:'5', finish:'midnight' }),
});

function checkPurchaseReceipt(r, order, hash) {
  const sku = Object.hasOwn(CATALOG, order?.sku) && CATALOG[order.sku];
  if (!sku || order.network !== 'mainnet' || order.buyer === ISSUER || order.destination !== ISSUER ||
      !/^RC[0-9A-F]{24}$/.test(order.id) || !Number.isInteger(order.tag) || order.tag < 1 || order.tag > 0xffffffff ||
      !/^[0-9A-F]{64}$/.test(hash)) return false;
  if (r?.validated !== true) return false;
  const tx = r.tx_json || r.tx || r, meta = r.meta || r.metaData;
  if ((r.hash || tx.hash)?.toUpperCase() !== hash || tx.TransactionType !== 'Payment' ||
      meta?.TransactionResult !== 'tesSUCCESS' || tx.Account !== order.buyer ||
      tx.Destination !== ISSUER || tx.DestinationTag !== order.tag ||
      !exactlyOneMemo(tx, MEMO, order.id) || (Number(tx.Flags) & 0x20000) ||
      tx.Paths !== undefined || tx.SendMax !== undefined || tx.DeliverMin !== undefined) return false;
  const isPrice = a => a?.currency === CURRENCY && a.issuer === ISSUER &&
    typeof a.value === 'string' && new RegExp('^'+sku.amount+'(?:\\.0{1,15})?$').test(a.value);
  if (!isPrice(tx.DeliverMax ?? tx.Amount) || !isPrice(meta.delivered_amount ?? meta.DeliveredAmount)) return false;
  return true;
}
module.exports = { ISSUER, CURRENCY, MEMO, ROOST_SIGN_MINUTES, ROOST_LEDGER_WINDOW, CATALOG, checkPurchaseReceipt };
