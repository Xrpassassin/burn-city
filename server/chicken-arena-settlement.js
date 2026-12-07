'use strict';
const { randomInt } = require('node:crypto');
const MAX_PER_ENTRY = 1_000_000; // Integer centicredits; no XRP, IMG, cash, or wallet integration.
const MAX_ENTRIES = 64;
const TEAMS = ['red', 'blue'];
const split = (amount, entries) => {
  const total = entries.reduce((sum, e) => sum + e.weight, 0n);
  if (total === 0n) return entries.map(() => 0n);
  const shares = entries.map((e, i) => ({ i, value: amount * e.weight / total, rem: amount * e.weight % total }));
  let remainder = amount - shares.reduce((sum, e) => sum + e.value, 0n);
  for (const share of [...shares].sort((a, b) => a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1)) {
    if (remainder === 0n) break;
    share.value += 1n;
    remainder -= 1n;
  }
  return shares.map(e => e.value);
};

// Pure accounting for a future play-credit ledger. Call only on a single locked,
// server-authenticated round. Persist the draw, receipts and balances atomically
// before publishing the result. This module has NO route, wallet or ledger writes.
function settlePlayCreditRound(entries, draw = () => randomInt(2)) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) throw new Error('Invalid entries');
  const seen = new Set();
  const receipts = entries.map(({ player, side, stake }) => {
    if (typeof player !== 'string' || !player || player.length > 128 || seen.has(player) ||
      !TEAMS.includes(side) || !Number.isSafeInteger(stake) || stake <= 0 || stake > MAX_PER_ENTRY) {
      throw new Error('Invalid or duplicate entry');
    }
    seen.add(player);
    return { player, side, stake, matched: 0, refund: stake, payout: 0 };
  }).sort((a,b) => a.player < b.player ? -1 : a.player > b.player ? 1 : 0);
  const sides = TEAMS.map(team => receipts.filter(r => r.side === team));
  const totals = sides.map(side => side.reduce((sum, e) => sum + BigInt(e.stake), 0n));
  const matched = totals[0] < totals[1] ? totals[0] : totals[1];
  if (!matched) return { winner: null, pot: 0, simulatedBurn: 0, receipts };
  for (const group of sides) {
    const amounts = split(matched, group.map(e => ({ weight: BigInt(e.stake) })));
    group.forEach((r,i) => { r.matched = Number(amounts[i]); r.refund -= r.matched; });
  }
  const index = draw();
  if (index !== 0 && index !== 1) throw new Error('Invalid random draw');
  const pot = matched * 2n;
  const simulatedBurn = (pot * 322n + 5000n) / 10000n; // 3.22%, half-up to the nearest centicredit.
  const winners = sides[index], payouts = split(pot - simulatedBurn, winners.map(e => ({ weight: BigInt(e.matched) })));
  winners.forEach((r,i) => { r.payout = Number(payouts[i]); });
  return { winner: TEAMS[index], pot: Number(pot), simulatedBurn: Number(simulatedBurn), receipts };
}
module.exports = { settlePlayCreditRound };
