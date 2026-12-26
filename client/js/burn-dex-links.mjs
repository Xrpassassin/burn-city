export const BURN_DEX_MARKETS = 'https://xrpburn.com/dex/burn/markets';
const base = 'https://xrpburn.com/dex/trade/';
const issuerOK = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const codeOK = /^(?:[A-Za-z0-9]{3}|[0-9a-fA-F]{40})$/;
const xrplNativeCodes = /^(?:XRP|5852500{34}|0{40})$/i;
// BURN DEX resolves built-in ticker routes before their issuer query string.
// A raw currency slug avoids routing lookalike tickers to a different issuer.
const curated = new Map([
  ['rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd/4255524E00000000000000000000000000000000','BURN'],
  ['ratLwDashNhXpNHP8XEhX2bf8CF1tGtUvu/5241434300000000000000000000000000000000','RACC'],
]);
export function xrplDexUrl(issuer, currency) {
  if (typeof issuer !== 'string' || !issuerOK.test(issuer) || typeof currency !== 'string' ||
      !codeOK.test(currency) || xrplNativeCodes.test(currency)) return null;
  if (currency.length === 40) currency=currency.toUpperCase();
  const hex=currency.length === 40 ? currency :
    [...currency].map(c=>c.charCodeAt(0).toString(16)).join('').padEnd(40,'0').toUpperCase();
  const slug=curated.get(issuer+'/'+currency) || hex;
  const url=new URL(base+slug+'-XRP');
  url.search=new URLSearchParams({currency,issuer});
  return url.href;
}
export function xrplDexFromKey(key) {
  if (typeof key !== 'string') return null;
  const [issuer,currency,extra]=key.split('-');
  return extra === undefined ? xrplDexUrl(issuer,currency) : null;
}
const pairs = Object.freeze({
  solana: {quote:'SOL',contract:/^[1-9A-HJ-NP-Za-km-z]{32,44}$/},
  sui: {quote:'SUI',contract:/^0x[0-9a-f]{1,64}(?:::[A-Za-z_][A-Za-z0-9_]{0,63}){2}$/},
});
export function planetDexUrl(chain, symbol, address) {
  if (!Object.hasOwn(pairs,chain) || typeof address !== 'string' ||
      !pairs[chain].contract.test(address) || typeof symbol !== 'string' ||
      !/^[A-Za-z0-9]{1,15}$/.test(symbol)) return null;
  symbol=symbol.toUpperCase();
  if (symbol===pairs[chain].quote) return null;
  const url=new URL(base+symbol+'-'+pairs[chain].quote);
  url.search=new URLSearchParams({chain,currency:symbol,issuer:address});
  return url.href;
}
