// NFT characters: wallet-verified RACC / Firekeepers / 589 Protocol holders can play as their own NFT.
// Read-only ledger (account_nfts). Collections are matched on exact issuer + taxon (verified, see COLS).
// Metadata/images come from IPFS via public gateways, are resized once with sharp and cached on the volume.
const fs = require('fs'), path = require('path'), C = require('./config'), S = require('./store');
const {readCache,readJobs,readBody}=require('./read-cache');
const XrplTo = require('./xrplto');   // shared xrpl.to queue + daily budget (nft = lowest priority); X-Api-Key when XRPLTO_API_KEY is set
let sharp = null; try { sharp = require('sharp'); sharp.cache(false); sharp.concurrency(1); } catch { }
const {COLS}=require('./nft-collections');
const GW = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.filebase.io/ipfs/', 'https://ipfs.io/ipfs/'];
const MARKET_API = 'https://api.xrpl.to/v1/nft/';
const DIR = S.file('nft'); fs.mkdirSync(DIR, { recursive: true });
const META_SCHEMA = 2;
async function marketplaceMeta(id) {
  // Optional marketplace index enriches the canonical on-ledger URI; it never proves ownership.
  try {
    const r = await XrplTo.request(MARKET_API + encodeURIComponent(id), { prio: 'nft', timeout: 4500, maxQueue: 2, headers: { accept: 'application/json' } });   // lowest priority in the shared xrpl.to budget; denied -> null (on-ledger metadata only)
    if (!r.ok) return null;
    const text = (await readBody(r,300e3)).toString('utf8');
    const x = JSON.parse(text);
    if (String(x.NFTokenID || x._id || '').toUpperCase() !== id) return null;
    const meta = x.meta && typeof x.meta === 'object' ? x.meta : {};
    const attrs = Array.isArray(meta.attributes) ? meta.attributes : (Array.isArray(x.props) ? x.props.map(a => ({ trait_type: a.type, value: a.value })) : []);
    const files = Array.isArray(x.files) ? x.files.filter(a => a && typeof a === 'object').slice(0, 24).map(a => ({
      type: String(a.type || a.parsedType || '').slice(0, 32),
      uri: String(a.parsedUrl || a.url || '').slice(0, 1024)
    })) : [];
    const fileOf = re => files.find(a => re.test(a.type) || re.test(a.uri));
    return {
      name: typeof meta.name === 'string' ? meta.name.slice(0, 128) : '',
      description: typeof meta.description === 'string' ? meta.description.slice(0, 1200) : '',
      externalUrl: typeof meta.external_url === 'string' ? meta.external_url.slice(0, 1024) : '',
      image: typeof meta.image === 'string' ? meta.image.slice(0, 1024) : '',
      animation: String(meta.animation_url || x.animation || fileOf(/animation|video/i)?.uri || '').slice(0, 1024),
      video: String(x.video || fileOf(/video/i)?.uri || '').slice(0, 1024),
      audio: String(x.audio || fileOf(/audio/i)?.uri || '').slice(0, 1024),
      model3d: String(x['3d_model'] || meta['3d_model'] || meta.model || fileOf(/model|gltf|glb|3d/i)?.uri || '').slice(0, 1024),
      files, traits: attrs.slice(0, 64).map(a => [String(a.trait_type || a.type || '').trim().slice(0, 64), String(a.value ?? '').trim().slice(0, 128)]).filter(a => a[0])
    };
  } catch { return null; }
}
const ACCT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/, NID = /^[0-9A-F]{64}$/;
let sel = S.load('nft_sel.json', {});              // acct -> NFTokenID (selected character)
const owned = readCache(256, 2*1024*1024);           // acct -> { t, list:[{id,key}] }
const metaMem = readCache(256, 4*1024*1024), loadMeta = readJobs(3), loadHoldings = readJobs(4);
const loadMine = readJobs(4);
const diskMeta=(id)=>{
 const f=path.join(DIR,id+'.json'); let fd;
 try {
   fd=fs.openSync(f,'r');
   const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>160*1024)return null;
   // Fixed-size read so a concurrently expanded file cannot break the cap.
   const data=Buffer.alloc(stat.size);
   if(fs.readSync(fd,data)!==data.length)return null;
   const m=JSON.parse(data.toString('utf8'));
   if(m.schema===META_SCHEMA&&m.id===id){metaMem.set(id,m);return m;}
 } catch {} finally { if(fd!==undefined)fs.closeSync(fd); }
 return null;
};
const TTL = 5 * 60e3;

function ipfs(u) { u = String(u || '').trim(); if (u.startsWith('ipfs://')) return u.slice(7).replace(/^ipfs\//, ''); const m = u.match(/\/ipfs\/(.+)$/); return m ? m[1] : null; }
async function get(u, type) {
  const p = ipfs(u), urls = p ? GW.map(g => g + p.split('/').map(s => encodeURIComponent(decodeURIComponent(s))).join('/')) : (/^https:\/\//.test(u) ? [u] : []);
  for (const x of urls) { try { const r = await fetch(x, { signal: AbortSignal.timeout(15000) }); if (!r.ok) {void r.body?.cancel().catch(()=>{});continue;}
    if (type === 'json') return JSON.parse((await readBody(r,200e3)).toString('utf8'));
    return await readBody(r,25e6); } catch { } }
  return null;
}
async function scan(acct, ledger) {                 // every collection NFT the account holds right now
  const list = [], seen=new Set(); let marker;
  const cl = await ledger();
  for (let i = 0; i < 20; i++) { const r = (await cl.request({ command: 'account_nfts', account: acct, limit: 400, marker })).result;
    if(!Array.isArray(r.account_nfts)||r.account_nfts.length>400)throw Error('nft_page');
    for (const n of r.account_nfts) { const c = COLS[n.Issuer + ':' + n.NFTokenTaxon],id=String(n.NFTokenID||'').toUpperCase(); if (c&&NID.test(id)) list.push({ id, key:c.key, uri:String(n.URI||'').slice(0,512), serial:n.nft_serial }); }
    marker=r.marker;
    if(marker==null){owned.set(acct,{t:Date.now(),list});return list;}
    const key=JSON.stringify(marker);
    if(!key||key.length>1024||seen.has(key))break;seen.add(key);
  }
  // A truncated inventory isn't proof the wallet no longer owns its selection.
  throw Error('nft_incomplete_inventory');
}
async function holdings(acct, ledger, fresh) { const o = owned.get(acct); if (!fresh && o && Date.now() - o.t < TTL) return o.list; return loadHoldings(acct,()=>scan(acct, ledger)); }


const hex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function region(px, x0, y0, x1, y1) {   // mean colour of a block of the 32x32 thumbnail
  let r = 0, g = 0, b = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * 32 + x) * 3; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
  return hex([r / n, g / n, b / n]);
}
function accent(px, y0, y1) {            // most saturated bright pixel in the character area (eyes, flames, logos)
  let best = 0, c = [255, 120, 40]; for (let y = y0; y < y1; y++) for (let x = 6; x < 26; x++) { const i = (y * 32 + x) * 3, R = px[i], G = px[i + 1], B = px[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B), sc = (mx - mn) * mx;
    if (sc > best) { best = sc; c = [R, G, B]; } } return hex(c);
}
async function meta(n) {                            // bounded full metadata + optional XRPL.to media enrichment, cached per NFTokenID
  const known=metaMem.get(n.id)||diskMeta(n.id);if(known)return known;
  const f=path.join(DIR,n.id+'.json');
  return loadMeta(n.id,async()=>{
    const uri = Buffer.from(n.uri, 'hex').toString('utf8');
    const [j0, market] = await Promise.all([
      /\.(png|jpe?g|gif|webp)$/i.test(uri) ? Promise.resolve({ image: uri }) : get(uri, 'json'),
      marketplaceMeta(n.id)
    ]);
    const j = j0 || {};
    if (!j0 && !market) return null;
    // On-ledger URI metadata wins; the marketplace index only fills absent values or contributes media-file references.
    const rawTraits = Array.isArray(j.attributes) ? j.attributes : [];
    const traitsIn = rawTraits.length ? rawTraits : (market?.traits || []);
    const traits = traitsIn.slice(0, 64).map(a => [String(a.trait_type || a.type || '').trim().slice(0, 64), String(a.value ?? '').trim().slice(0, 128)]).filter(a => a[0]);
    const mergedTraits = [...traits];
    for (const a of (market?.traits || [])) if (a[0] && !mergedTraits.some(b => b[0].toLowerCase() === a[0].toLowerCase())) mergedTraits.push(a);
    const name = String(j.name || market?.name || '').slice(0, 128), num = (name.match(/(\d+)\s*$/) || [, n.key === 'fk' ? '1/1' : ''])[1].replace(/^0+(?=\d)/, '');
    const image = String(j.image || j.image_url || market?.image || '').slice(0, 1024);
    const m = {
      schema: META_SCHEMA, id: n.id, key: n.key, col: Object.values(COLS).find(c => c.key === n.key).name,
      name: name || ('#' + num), num: String(num ?? ''), traits: mergedTraits.slice(0, 64), img: null, pal: null,
      description: String(j.description || market?.description || '').slice(0, 1200),
      externalUrl: String(j.external_url || market?.externalUrl || '').slice(0, 1024),
      artwork: image, animation: String(j.animation_url || j.animation || market?.animation || '').slice(0, 1024),
      video: String(j.video || market?.video || '').slice(0, 1024), audio: String(j.audio || market?.audio || '').slice(0, 1024),
      model3d: String(j['3d_model'] || j.model || market?.model3d || '').slice(0, 1024),
      mediaFiles: (market?.files || []).slice(0, 24)
    };
    const buf = sharp && image ? await get(image, 'bin') : null;
    if (buf) { try {
      const base = sharp(buf, { animated: false, limitInputPixels: 64e6 }).rotate().resize(512, 512, { fit: 'contain', background: { r: 12, g: 9, b: 8, alpha: 1 } }).removeAlpha();
      await base.clone().webp({ quality: 82 }).toFile(path.join(DIR, n.id + '.webp'));
      await base.clone().jpeg({ quality: 80 }).toFile(path.join(DIR, n.id + '.jpg'));
      const px = await base.clone().resize(32, 32, { fit: 'fill' }).raw().toBuffer();
      m.pal = { bg: region(px, 0, 0, 5, 5), top: region(px, 11, 3, 21, 9), face: region(px, 12, 11, 20, 18), body: region(px, 8, 26, 24, 32), acc: accent(px, 4, 30) };
      m.img = '/nftimg/' + n.id + '.webp';
    } catch (e) { console.error('nft img', n.id.slice(-8), e.message); } }
    fs.writeFileSync(f, JSON.stringify(m)); metaMem.set(n.id, m); return m;
  });
}
const pub = m => m && ({
  id: m.id, key: m.key, col: m.col, name: m.name, num: m.num, img: m.img, pal: m.pal, traits: m.traits,
  description: m.description, externalUrl: m.externalUrl, artwork: m.artwork,
  animation: m.animation, video: m.video, audio: m.audio, model3d: m.model3d, mediaFiles: m.mediaFiles
});
function mine(acct,ledger){return loadMine(acct,()=>mineFresh(acct,ledger));}
async function mineFresh(acct, ledger) {            // sign-in / picker: fresh ownership check + metadata
  const list = await holdings(acct, ledger, true);
  if (sel[acct] && !list.some(n => n.id === sel[acct])) { delete sel[acct]; S.save('nft_sel.json', sel); }
  const todo = list.filter(n => !metaMem.has(n.id) && !fs.existsSync(path.join(DIR,n.id+'.json'))).slice(0,3);
  if(todo.length){
   let timer;
   try{await Promise.race([Promise.allSettled(todo.map(meta)),new Promise(r=>{timer=setTimeout(r,8000);})]);}
   finally{clearTimeout(timer);}
  }
  const out=list.map(n=>pub(metaMem.get(n.id)||diskMeta(n.id))||{id:n.id,key:n.key,pending:true});

  return { nfts: out.filter(Boolean), pending: out.some(n => n && n.pending), selected: sel[acct] || null, collections: Object.entries(COLS).map(([k, c]) => ({ issuer: k.split(':')[0], taxon: +k.split(':')[1], name: c.name })) };
}
async function select(acct, id, ledger) {
  if (id === null || id === '') { delete sel[acct]; S.save('nft_sel.json', sel); return { ok: true, selected: null }; }
  id = String(id).toUpperCase(); if (!NID.test(id)) return { error: 'bad_id' };
  const n = (await holdings(acct, ledger, true)).find(x => x.id === id); if (!n) return { error: 'not_owner' };
  const m = await meta(n); if (!m) return { error: 'metadata_unavailable' };
  sel[acct] = id; S.save('nft_sel.json', sel); return { ok: true, selected: id, nft: pub(m) };
}
// synchronous lookup used when a player joins a room / the city: only returns a character whose ownership was verified recently
function charFor(acct) {
  if (!acct || !sel[acct]) return null; const o = owned.get(acct);
  if (!o || Date.now() - o.t > 3 * TTL || !o.list.some(n => n.id === sel[acct])) return null;
  const m = metaMem.get(sel[acct])||diskMeta(sel[acct]); return m ? {
    id: m.id, key: m.key, col: m.col, name: m.name, num: m.num, img: m.img, pal: m.pal,
    traits: m.traits, t: m.traits.filter(a => !/background/i.test(a[0])).map(a => a[1]).slice(0, 64),
    artwork: m.artwork, animation: m.animation, video: m.video, audio: m.audio, model3d: m.model3d   // mediaFiles stays on the picker (pub) only: presence broadcasts go to every city client
  } : null;
}
// Public look by token id (GET /api/nft/look/<ID>): the same public fields charFor gives, but only for a token
// that some account is wearing right now with recently verified ownership (so this is never a general metadata proxy).
// Presence in Homefront / Estates carries just { c: collection key, i: NFTokenID } and clients resolve the art here.
function publicChar(id) {
  id = String(id || '').toUpperCase(); if (!NID.test(id)) return null;
  for (const [acct, s] of Object.entries(sel)) if (s === id) { const n = charFor(acct); if (n) return n; }
  return null;
}
let ledgerFn = null, mainnet = null, connecting = null, rechecking = false;   // own read-only mainnet client (NFTs live on mainnet even when payments run on testnet)
const xrpl = require('xrpl');
async function mainLedger() {
 if(mainnet?.isConnected())return mainnet;
 if(!connecting){
  const client=new xrpl.Client(process.env.NFT_WSS||'wss://xrplcluster.com');
  connecting=client.connect().then(()=>mainnet=client).finally(()=>connecting=null);
 }
 return connecting;
}
async function recheck() {                          // periodic: re-verify every selected character, drop transferred ones
  if (!ledgerFn||rechecking) return;
  rechecking=true;try {
  for (const acct of Object.keys(sel)) { try { const l = await holdings(acct, ledgerFn, true);
      if (!l.some(n => n.id === sel[acct])) { delete sel[acct]; S.save('nft_sel.json', sel); }
      else { const n = l.find(x => x.id === sel[acct]); await meta(n); } } catch { } await new Promise(r => setTimeout(r, 500)); }
  } finally { rechecking=false; }
}
function start() { ledgerFn = mainLedger; setTimeout(recheck, 5e3).unref?.(); setInterval(recheck, 10 * 60e3).unref(); }
function image(req, res, p) {                       // GET /nftimg/<ID>.webp|jpg (public, immutable)
  const m = p.match(/^\/nftimg\/([0-9A-F]{64})\.(webp|jpg)$/); if (!m) return false;
  const f = path.join(DIR, m[1] + '.' + m[2]);
  if (!fs.existsSync(f)) { res.writeHead(404, { 'access-control-allow-origin': '*' }); res.end(); return true; }
  res.writeHead(200, { 'content-type': m[2] === 'webp' ? 'image/webp' : 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff' });
  fs.createReadStream(f).pipe(res); return true;
}
// Last verified inventory without touching the ledger (null when never scanned): used by the RACC companion gate.
function cachedHoldings(acct) { const o = acct && owned.get(acct); return o ? { t: o.t, list: o.list } : null; }
module.exports = { mainLedger, COLS, mine, select, charFor, publicChar, start, image, holdings, cachedHoldings, ACCT };
