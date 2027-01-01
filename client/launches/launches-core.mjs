import { CIVILIZATIONS } from '../js/universe-catalog.mjs';

// Validate shape, not ownership. Only the reviewed, deliberately published
// edition may supply an identity. Never discover it by ticker or from a URL.
const xrpl = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const currency = /^(?:[A-Z0-9]{3}|[0-9A-F]{40})$/;
const mint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const evm = /^0x[0-9a-fA-F]{40}$/;
const sui = /^0x[0-9a-fA-F]{64}::[A-Za-z_][A-Za-z0-9_]*::[A-Za-z_][A-Za-z0-9_]*$/;
const validId = (chain, record) => {
  if (!record || typeof record !== 'object') return null;
  const id = record.id;
  if (typeof id !== 'string' || id.length > 180) return null;
  if (chain === 'xrpl') {
    if (xrpl.test(id) && typeof record.currency === 'string' && currency.test(record.currency)
        && record.currency !== 'XRP' && !/^0{40}$/.test(record.currency)) return id + ' / ' + record.currency;
  } else if (chain === 'solana') {
    if (mint.test(id) && !/^1+$/.test(id)) return id;
  } else if (chain === 'sui') {
    if (sui.test(id)) return id;
  } else if (evm.test(id) && !/^0x0{40}$/.test(id)) return id;
  return null;
};

export function launchEdition(data, now = Date.now()) {
  const empty = () => ({ identity: null, cities: CIVILIZATIONS.map(({id, label}) => ({id, label, asset: null})) });
  const p = data?.published;
  if (data?.v !== 1 || !p || typeof p.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(p.at)
      || !Number.isFinite(now) || !(Date.parse(p.at) <= now)
      || typeof p.name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 .-]{0,39}$/.test(p.name)
      || typeof p.symbol !== 'string' || !/^[A-Z0-9]{2,12}$/.test(p.symbol)
      || !p.chains || typeof p.chains !== 'object' || Array.isArray(p.chains)) return empty();
  const cities = CIVILIZATIONS.map(({id,label}) => ({id, label, asset: validId(id, Object.hasOwn(p.chains,id) ? p.chains[id] : null)}));
  return cities.some(c => c.asset) ? {identity:{name:p.name,symbol:p.symbol}, cities} : {identity:null,cities};
}
