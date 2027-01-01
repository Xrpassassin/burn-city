// Burn City game server: HTTP (session/payment API, health, public burn log) + WebSocket game rooms.
const http = require('http'), fs = require('fs'), path = require('path'), { WebSocketServer } = require('ws');
const Retain = require('./retain'), Fish = require('./fish'), LB = require('./leaderboard'), Ranked = require('./ranked'), { items } = require('./shop');
const Nft = require('./nft'), Social = require('./social'), C = require('./config'), Pay = require('./payments'), { Room } = require('./game'), S = require('./store'), City = require('./city'), Eco = require('./eco');

const requestAudit = require('./request-audit').createRequestAudit({
  dataDir: C.DATA_DIR,
  enabled: process.env.FLY_APP_NAME === 'burn-city-game' && process.env.REQUEST_AUDIT !== '0',
});
const walletCity = require('./wallet-city').createWalletCity({ dir: C.DATA_DIR, verifyToken: Pay.checkToken, isClassicAddress: require('xrpl').isValidClassicAddress });
const AegisClips = require('./aegis-clips'), Cams = require('./cams'), Estates = require('./estates'), EstateWallet = require('./estate-wallet'), Joey = require('./joey-wallet');
const { inspectEstateTokenLines } = require('./estate-token-lines');
const { preparePlxTrustlineRequest } = require('./estate-plx-xaman');
const EstateRights = require('./estates-rights');
const { createEstateSalesRuntime } = require('./estate-sales-runtime');
const { createEstateLatePaymentReconciliation } = require('./estate-sale-late-reconciliation');
const { createEstateLatePaymentReviewQueue } = require('./estate-sale-late-review-queue');
const { createEstateReviewAudit } = require('./estate-sale-review-audit');
const { parseEstateReviewAdminAccounts } = require('./estate-sale-review-auth');
const { handleEstateReviewRequest } = require('./estate-sale-review-http');
createEstateLatePaymentReconciliation(Pay.sdb); // Initialize durable review schema; disabled by default.
const estateReviewQueue = createEstateLatePaymentReviewQueue(Pay.sdb);
const estateReviewAdminAccounts = parseEstateReviewAdminAccounts(process.env.ESTATE_REVIEW_ADMIN_ACCOUNTS || '');
const estateReviewAudit = createEstateReviewAudit(Pay.sdb, { adminAccounts: [...estateReviewAdminAccounts] });
const estateSales = createEstateSalesRuntime({db:Pay.sdb,pay:Pay,config:C,paused:require('./guard').paused,onSettled:()=>estateMonthly.kick()});
require('./guard').setEstateCapitalReserveReader(account=>account===C.ESTATE_TREASURY?estateSales.reservedCapitalDrops():'0');
const estateMonthly = require('./estate-monthly-service').createEstateMonthlyService({db:Pay.sdb,pay:Pay,config:C,guard:require('./guard')});
// Cross-chain estates (Sol City / Sui City islands). Public routes OFF unless CROSSCHAIN_ESTATES=1; engine OFF unless CROSSCHAIN_ESTATES_ENGINE=1.
const xcEstates = (()=>{try{const XC=require('./xc-estates'),CH=require('./xc-chains'),SW=require('./xc-swap');
  const x=XC.createXcEstates({db:Pay.sdb,chains:{solana:CH.createSolana(),sui:CH.createSui()},swap:SW.createSwapAdapter({maxCostBps:XC.xcConfig().maxSwapCostBps}),
    xrpl:{treasury:C.ESTATE_TREASURY,tx:async h=>(await (await Pay.ledger()).request({command:'tx',transaction:h})).result,
      tokens:{BURN:{currency:require('./burn').curHex(C.BURN_CURRENCY),issuer:C.BURN_ISSUER},IMG:{currency:require('./burn').curHex(C.IMG_CURRENCY),issuer:C.IMG_ISSUER}},
      quoteToken:async(drops,token)=>require('./burn').quoteToken(await Pay.ledger(),drops,token)},
    paused:require('./guard').paused,trackedImgPlxLp:db=>require('./estate-lp-adjustments').trackedImgPlxLp(db),log:(k,o)=>console.log('[xc-estates]',k,JSON.stringify(o||{}))});
  XC.register(x);return x;}catch(e){console.error('[xc-estates] disabled:',e.message);return null;}})();
const estateHourly = require('./estate-hourly-service').createEstateHourlyService({db:Pay.sdb,pay:Pay,config:C,guard:require('./guard')});
const estateImgTrustline=require('./estate-img-trustline').createEstateImgTrustline({db:Pay.sdb,client:{request:async q=>(await Pay.ledger()).request(q)},sdk:()=>Pay.sdk(),config:C});
const {readEstatePortfolio}=require('./estate-portfolio');
// Owner-to-buyer resale: off unless ESTATE_RESALE_ENABLED=1 AND the shared treasury pause is lifted AND mainnet Xaman is configured.
const estateResaleEnabled=()=>process.env.ESTATE_RESALE_ENABLED==='1'&&!require('./guard').paused()&&C.DRY_RUN===false&&C.NETWORK==='mainnet'&&!!C.XUMM_KEY&&!!C.XUMM_SECRET;
const estateResale=require('./estate-resale-market').createEstateResaleMarket(Pay.sdb,{isEnabled:estateResaleEnabled,
  xrplClient:{request:async q=>(await Pay.ledger()).request(q)},
  xamanSdk:{payload:{create:(...a)=>Pay.sdk().payload.create(...a),get:(...a)=>Pay.sdk().payload.get(...a)}}});
// Phase 1.4A bulk checkout, DEV distribution, multi-select transfer & gift return: strictly OFF by default.
const estateBulkEnabled=()=>process.env.ESTATES_BULK_CHECKOUT==='1';
const estateBulk=require('./estate-bulk-checkout').createEstateBulkCheckout(Pay.sdb,{isEnabled:estateBulkEnabled,treasury:C.ESTATE_TREASURY,
  getXrplClient:()=>Pay.ledger()});
const {handleEstateBulkRequest,isBulkRoute}=require('./estate-bulk-http');
// Phase 2B DEV neighborhood customization: same ESTATES_BULK_CHECKOUT flag, OFF by default.
const estateDevNeighborhoods=require('./estate-dev-neighborhood').createEstateDevNeighborhoods(Pay.sdb,{isEnabled:estateBulkEnabled});
const {handleEstateDevNeighborhoodPublic,handleEstateDevNeighborhoodAuthed,isDevNeighborhoodRoute}=require('./estate-dev-neighborhood');
const {readExpansionState}=require('./estate-expansion');
const {estateTreasuryMonitor}=require('./estate-treasury-monitor');
const estatePrestige = require('./estate-prestige-runtime').createEstatePrestigeRuntime({db:Pay.sdb,pay:Pay,config:C,paused:require('./guard').paused});
const {createEstateTycoonRuntime,parseItemIds}=require('./estate-tycoon-runtime');
const estateTycoon = createEstateTycoonRuntime({db:Pay.sdb,pay:Pay,config:C,paused:require('./guard').paused,onSettled:()=>estateMonthly.kick()});
const EstateAccess = require('./estate-access');
const YardMedia = require('./estate-yard-media');
// Phase 3B yard media admins: reuse the estate review allowlist (ESTATE_REVIEW_ADMIN_ACCOUNTS) + x-admin-token.
const estateYardMedia = YardMedia.createEstateYardMedia({ db: Pay.sdb, adminAccounts: estateReviewAdminAccounts, adminTokenConfigured: () => !!C.ADMIN_TOKEN });
// Estates Phase 5A: staged 3-pool funding config + DEV PLX/project-token pool proposals + 2-slot payout preferences.
// Record/review only; ESTATES_PAYOUTS_ENABLED stays off by default and nothing here moves funds.
const PoolFunding = require('./estate-pool-funding');
const PayoutPrefs = require('./estate-payout-preferences');
const estatePoolFunding = PoolFunding.createEstatePoolFunding({ db: Pay.sdb, adminAccounts: estateReviewAdminAccounts, adminTokenConfigured: () => !!C.ADMIN_TOKEN,
  treasury: C.ESTATE_TREASURY, verifyPool: PoolFunding.createLivePlxPoolVerifier({ getClient: () => Pay.ledger(), plxIssuer: C.PLX_ISSUER || PoolFunding.PLX_ISSUER }) });
const estatePayoutPrefs = PayoutPrefs.createEstatePayoutPreferences({ db: Pay.sdb, approvedDevTokens: () => estatePoolFunding.approvedDevTokens() });
const EstateBlocks = require('./estate-yard-blocks');   // Minecraft-style voxel blocks for estate yards + interiors
const estateYardBlocks = EstateBlocks.createEstateYardBlocks({ db: Pay.sdb });
const EstateSettlement = require('./estate-settlement-builder');   // Fallout-style settlement builder for estate yards + interiors (live WebSocket sync)
const estateSettlement = EstateSettlement.createEstateSettlementBuilder({ db: Pay.sdb, onBroadcast: msg => EstatesPresence.broadcastAll(msg) });
const {sharedEstateYardsEnabled}=require('./estate-shared-yard-release');
const estateYard=(()=>{
  if(!sharedEstateYardsEnabled({env:process.env,network:C.NETWORK,dryRun:C.DRY_RUN}))return null;
  try{return require('./estate-shared-yard').createEstateYardStore({db:Pay.sdb,levelFor:id=>estatePrestige.quote({propertyId:id}).level,upgradesFor:id=>estateTycoon.store.state(id).unlockedItemIds});}
  catch(error){console.error('[estate-yards] disabled: could not initialize shared yard storage',error.message);return null;}
})();
const estateHome = require('./estate-home-interior').createEstateHomeInteriorStore({db:Pay.sdb,accessFor:EstateAccess.accessFor,tycoonStore:estateTycoon.store});
const estateFreeStyles = require('./estate-free-style').createEstateFreeStyleStore({db:Pay.sdb});
const estateHangar = require('./estate-hangar-logbook').createEstateHangarLogbook({db:Pay.sdb,tycoonStore:estateTycoon.store,accessFor:EstateAccess.accessFor});
const { createEstatesInstanceManager } = require('./estates-instance');
const EstatesPresence = require('./estates-presence');
const PlayerLook = require('./player-look');   // shared presence look field + body allow-list (every multiplayer mode)
const estatesInstance = createEstatesInstanceManager({maxLeases:40});
const BT = require('./blacktide'), Homefront = require('./homefront'), HomefrontGuest = require('./homefront-guest'), FlightLobby = require('./flight-lobby');
const Ithren = require('./ithren');   // Dawnmere presence shards; isolated from rooms.tron / rooms.zombie (no findRoom, no ranked)
const homefrontOverworld = require('./homefront-overworld').createOverworld({ store: require('./homefront-store').shared });
const homefrontGuests = HomefrontGuest.createGuestHandler({ overworld: homefrontOverworld });
const homefrontWar = require('./homefront-war').createHomefrontWar(); homefrontWar.start();
setInterval(() => homefrontGuests.sweep(), 60000).unref();
const Jetpack = require('./jetpack');
const Wardrobe = require('./avatar-wardrobe'), RaccoonCompanion = require('./raccoon-companion'), ChickenCompanion = require('./chicken-companion');
const RoostFeed = require('./roost-feed');
const ChickenRun = require('./chicken-run');   // Chicken Academy: server-saved chickens, drills, races, seed shop
const ProgressSync = require('./progress-sync');   // wallet cloud saves + device sessions (auth-sessions.js)
const roostFlock=require('./chicken-arena-checkout-http').createRoostFlockHttp({config:C,pay:Pay});
const EmberBar = require('./ember-bar');   // Ember Bar 1 XRP cosmetic drinks (/api/ember-bar), on unless EMBER_BAR_PAYMENTS=0
const Launchpad = require('./launchpad');   // Launchpad district lots live from xrpl.fun's crucible list (/launchpad.js, /api/launchpad; LAUNCHPAD_LIVE=0 kill switch)
// NPC history uses its own SQLite database and cannot touch payment or estate state.
let npcWorld = null;
const npcRuntime = Promise.all([import('./npc-world.mjs'), import('./npc-http.mjs')]).then(([world,http])=>{
  npcWorld=world.createNpcWorld({filename:path.join(C.DATA_DIR,'npc-world.db')});
  const replayBar=()=>{if(process.env.NPC_SHARED_MEMORY==='0')return;try{npcWorld.reconcileBar((cursor,limit)=>EmberBar._db().prepare("SELECT id,collected FROM eb_orders WHERE status='paid' AND collected IS NOT NULL AND (collected>? OR (collected=? AND id>?)) ORDER BY collected,id LIMIT ?").all(cursor.time,cursor.time,cursor.id,limit));}catch(e){console.error('[npc-world] receipt replay failed',e.message);}};
  replayBar();setInterval(replayBar,30000).unref();
  setInterval(()=>{try{npcWorld.sweep();}catch(e){console.error('[npc-world] cleanup failed',e.message);}},60000).unref();
  return http.createNpcHttp({world:npcWorld,enabled:()=>process.env.NPC_SHARED_MEMORY!=='0',feedbackToken:()=>process.env.NPC_FEEDBACK_READ_TOKEN||''});
}).catch(e=>{console.error('[npc-world] unavailable',e.message);return null;});
// Talk to NPCs (/api/npcs/chat): NPC_CHAT_PROVIDER gemini (default, GEMINI_API_KEY or GeminiAPI) | anthropic | off; AION-memory replies otherwise; NPC_CHAT=0 kill switch.
const npcChatRuntime = npcRuntime.then(()=>import('./npc-chat.mjs')).then(m=>{
  const chat=m.createNpcChat({filename:path.join(C.DATA_DIR,'npc-world.db'),world:npcWorld,sharedEnabled:()=>process.env.NPC_SHARED_MEMORY!=='0',vipAccess:async acct=>{const ph=await penthouseRuntime;return ph?ph.access(acct):{allowed:false,reason:'closed'};}});
  setInterval(()=>{try{chat.sweep();}catch(e){console.error('[npc-chat] cleanup failed',e.message);}},10*60000).unref();
  return chat;
}).catch(e=>{console.error('[npc-chat] unavailable',e.message);return null;});
// Space: Galaxy on Fire economy + KOTOR saga (/api/space/gof, server-authoritative, in-game credits only; SPACE_GOF=0 closes it) and space presence (ws ?mode=space, SPACE_MMO=0).
const spaceGofRuntime = import('./space-gof.mjs').then(m=>m.createSpaceGof({file:path.join(C.DATA_DIR,'space-gof.json'),cinderSupply:()=>AmmLock.cinderSupply()})).catch(e=>{console.error('[space-gof] unavailable',e.message);return null;});
const SpaceMmo = require('./space-mmo');
// Faction War PvP rides the space presence socket; it reads factions/zones from the GoF runtime once that has loaded
let spaceGofLoaded = null; spaceGofRuntime.then(g => { spaceGofLoaded = g; });
const SpaceWarPvp = require('./space-war-pvp').create({ runtime: () => spaceGofLoaded?.warPvp || null });
// PYRETHEUM Penthouse (/api/tower/penthouse*): holder-only VIP lounge; Firekeepers / 589 Protocol checked on-ledger (server/penthouse.mjs). PENTHOUSE=0 closes it.
const penthouseRuntime = import('./penthouse.mjs').then(m=>m.createPenthouse({holdings:Nft.holdings,ledger:Nft.mainLedger,charFor:Nft.charFor,file:path.join(C.DATA_DIR,'penthouse.json')})).catch(e=>{console.error('[penthouse] unavailable',e.message);return null;});
// Exact paid-order receipts are server evidence; cosmetic failures cannot affect checkout.
EmberBar.setNpcObserver?.(async event=>{await npcRuntime;if(npcWorld&&process.env.NPC_SHARED_MEMORY!=='0')npcWorld.verified(event);});
// Opt-in read-only pilot; no scheduler or new chain signing code.
const universe = require('./universe-release').universeRelease();
let universeMarket;
const readNativeMarketHologram = require('./native-market-hologram').createNativeMarketHologram();
const readMarketHologram = require('./market-hologram').createMarketHologram({publicNodes:()=>Eco.data()?.nodes||[]});
const TokenLogos = require('./token-logos');   // token logos for tower crowns + cards: issuer xrp-ledger.toml, XRPLMeta fallback, cached on /data (LOGOS=0 kill switch)
const MemesCircle = require('./memes-circle');   // Circle of XRPL Memes districts: hourly xrpl.to Memes scoring (/api/memes-circle, MEMES_CIRCLE=0 kill switch)
const AmmLock = require('./amm-lock');   // verified AMM LP locks + black-hole supply (/api/amm-lock)   // Blacktide pirate region: gold doubloons + cargo trade (/api/bt/*)
const VisitStats = require('./visit-stats').createVisitStats({ db: Pay.sdb, cityCount: () => City.count() });   // anonymous city visits + peak concurrency (/api/stats/visit, /api/stats/visitors)
const rooms = { tron: [], zombie: [] }; let roomSeq = 1;
const stats = { tickMs: [], bytesOut: 0, started: Date.now() };
const ZOMBIE_RESUME_MS = 25_000;
const resumeIdx = new Map();   // free-play zombie reconnect: resume key -> { p, room }
const needsRankedFinalization = r =>
  (r.tl?.ranked && r.tl.state === 'live') || (r.ranked && r.ranked.state !== 'lobby' && !r.ranked.settled);

function releaseEmptyRoom(mode, room) {
  if (room.players.size || needsRankedFinalization(room)) return;
  const idx = rooms[mode].indexOf(room);
  if (idx >= 0) {
    rooms[mode].splice(idx, 1);
    // The zombie map helpers cache the last-used layout at module scope.
    if (mode === 'zombie') {
      const maps = require('./cod');
      if (maps.M === room.M) maps.bind(null);
    }
  }
}
function findRoom(mode, ranked, daily, mapId = null, arrivalSpawn = false, flight = null) {   // ranked = match id; flight = airport departure token (one room per flight)
  if (daily && mode === 'zombie') { const d = Retain.daily(); let r = rooms.zombie.find(x => x.daily?.day === d.day && !x.full); if (!r) { r = new Room(roomSeq++, 'zombie'); r.daily = d; r.mod = d.mod; r.rng = Retain.rng(d.seed); r.onLife = x => Retain.recordDaily({ ...x, day: d.day }); rooms.zombie.push(r); } return r; }
  if (ranked) { let r = rooms.zombie.find(x => x.ranked?.id === ranked); if (r && r.full) return null; if (!r) { r = new Room(roomSeq++, 'zombie');
    r.ranked = { state: 'lobby', countdown: null, max: Ranked.R.MAX, min: Ranked.R.MIN, cap: 20 * 60, results: new Map(), id: ranked, opened: r.t }; rooms.zombie.push(r); } return r; }
  const wantedMap = mode === 'zombie' && mapId === 'refinery' ? 'refinery' : null;
  const flightId = mode === 'zombie' && arrivalSpawn && typeof flight === 'string' && /^flight-\d{1,9}-[0-9a-f]{8}$/.test(flight) ? flight : null;
  let r = rooms[mode].find(r => !r.ranked && !r.tl && !r.daily && !r.full && (r.mapId || null) === wantedMap && !!r.arrivalSpawn === !!arrivalSpawn && (r.flightId || null) === flightId);
  if (!r) { r = new Room(roomSeq++, mode, wantedMap); r.arrivalSpawn = !!arrivalSpawn; if (flightId) r.flightId = flightId; rooms[mode].push(r); r.onLife = LB.record; }
  return r; }

const adminFails = new Map();
function adminOk(req, ip) {   // constant-time compare, header only, 10 bad tries / 15 min per IP lock out
  const f = adminFails.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - f.t > 15 * 60e3) { f.n = 0; f.t = Date.now(); } if (f.n >= 10) return false;
  const a = Buffer.from(String(req.headers['x-admin-token'] || '')), b = Buffer.from(C.ADMIN_TOKEN || '');
  const ok = !!C.ADMIN_TOKEN && a.length === b.length && require('crypto').timingSafeEqual(a, b); if (!ok) { f.n++; adminFails.set(ip, f); } return ok;
}
const ORIGINS = /^(?:https:\/\/xrpassassin\.github\.io|https:\/\/burn-city-game\.fly\.dev|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)$/;
const okOrigin = o => !o || ORIGINS.test(o);
const SEC = { 'strict-transport-security': 'max-age=31536000; includeSubDomains', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", vary: 'Origin' };
const json = (res, code, o) => { const og = res.req?.headers?.origin; res.writeHead(code, { ...SEC, 'content-type': 'application/json', 'access-control-allow-origin': og && ORIGINS.test(og) ? og : 'https://xrpassassin.github.io', 'access-control-allow-headers': 'content-type, authorization, x-homefront-guest, x-bc-pm', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const gates = new Map();   // sliding-window limiter shared by HTTP + WS
function gate(k, n, ms) { const t = Date.now(), a = (gates.get(k) || []).filter(x => t - x < ms); a.push(t); gates.set(k, a); return a.length > n; }
setInterval(() => { const t = Date.now(); for (const [k, a] of gates) if (!a.some(x => t - x < 600e3)) gates.delete(k); for (const [k, a] of hits) if (!a.some(x => t - x < 120e3)) hits.delete(k); }, 300e3).unref();
const hits = new Map();   // naive per-IP rate limit for the API
function limited(ip) { const n = Date.now(), h = hits.get(ip) || []; const r = h.filter(t => n - t < 60e3); r.push(n); hits.set(ip, r); return r.length > 30; }

// Security headers for every static page/asset (JSON API responses use SEC above). No page of ours is iframed
// (the only iframes are external YouTube / Aegis embeds inside our pages), so framing is denied outright.
const StaticZ = require('./static-compress');   // brotli/gzip for static files (STATIC_COMPRESS=0 off)
const { publicModes, handlePublicModeGate } = require('./public-mode-gates');
const modeAvailability = publicModes();

const STATIC_SEC = { 'strict-transport-security': 'max-age=31536000; includeSubDomains', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };
const CLIENT_DIR = path.join(__dirname, '..', 'client');
const inClient = f => f === CLIENT_DIR || f.startsWith(CLIENT_DIR + path.sep);   // base + separator: a sibling like ../clientX never matches
function serveStatic(req, res, url) {   // static site files: served before the API rate limits (a page load pulls ~100 modules)
  if (req.method !== 'GET' && req.method !== 'HEAD') return false; if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin/')) return false;
  if (url.pathname === '/data.js' && Eco.serve(req, res)) return true;
  if (url.pathname === '/launchpad.js' && Launchpad.serve(req, res)) return true;   // live lots/graduations; the committed client/launchpad.js under LAUNCHPAD_LIVE=0
  try {
    // serve the demo client for local testing
    let f = path.join(CLIENT_DIR, decodeURIComponent(url.pathname).slice(1));
    if (inClient(f) && fs.existsSync(f) && fs.statSync(f).isDirectory()) { if (!url.pathname.endsWith('/')) { res.writeHead(301, { ...STATIC_SEC, location: url.pathname + '/' + url.search }); res.end(); return true; } f = path.join(f, 'index.html'); }
    if (inClient(f) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
      // app code/html/css/json always revalidate (ETag -> cheap 304) so a deploy reaches every player on their next load; vendor libs, images and audio cache for a day
      const st = fs.statSync(f), etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`, ext = path.extname(f).toLowerCase(), fresh = /\/vendor\//.test(f) || /^\.(png|jpe?g|webp|gif|svg|ico|mp3|m4a|ogg|woff2?)$/.test(ext);
      const hdr = { ...STATIC_SEC, 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': fresh ? 'public, max-age=86400' : 'no-cache', etag };
      if (StaticZ.compressible(ext, st.size)) hdr.vary = 'Accept-Encoding';
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, hdr); res.end(); return true; }
      // byte ranges for audio/video: iOS Safari will not play an <audio> source that can't seek by range
      const rg = /^\.(mp3|m4a|ogg|wav|mp4)$/.test(ext) && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); if (/^\.(mp3|m4a|ogg|wav|mp4)$/.test(ext)) hdr['accept-ranges'] = 'bytes';
      if (rg && (rg[1] || rg[2])) { let a = rg[1] ? +rg[1] : Math.max(0, st.size - +rg[2]), b = rg[1] && rg[2] ? Math.min(+rg[2], st.size - 1) : st.size - 1;
        if (a >= st.size || a > b) { res.writeHead(416, { ...hdr, 'content-range': `bytes */${st.size}` }); res.end(); return true; }
        res.writeHead(206, { ...hdr, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); if (req.method === 'HEAD') { res.end(); return true; } fs.createReadStream(f, { start: a, end: b }).pipe(res); return true; }
      const sendRaw = () => { hdr['content-length'] = st.size; res.writeHead(200, hdr); if (req.method === 'HEAD') { res.end(); return; } fs.createReadStream(f).pipe(res); };
      // js/css/html/json/glb go out brotli/gzip-compressed (cached on local disk per etag; server/static-compress.js, STATIC_COMPRESS=0 = off)
      if (StaticZ.compressible(ext, st.size)) { StaticZ.serveCompressed(req, res, f, st, ext, hdr).then(ok => { if (!ok && !res.headersSent) sendRaw(); }, () => { if (!res.headersSent) sendRaw(); }); return true; }
      sendRaw(); return true;
    }
  } catch { }
  return false;
}
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  const url = new URL(req.url, 'http://x'), ip = req.headers['fly-client-ip'] || req.socket.remoteAddress;
  requestAudit.observeHttp(req, res, url.pathname);
  if (url.pathname.startsWith('/aegis/') && (req.method === 'GET' || req.method === 'HEAD') && AegisClips.handle(req, res, url)) return;   // AEGIS preview clips (AEGIS_CLIPS=1 only; otherwise reports disabled)
  if (handlePublicModeGate({ req, res, url, json, headers: STATIC_SEC, modes: modeAvailability })) return;
  if (serveStatic(req, res, url)) return;
  if (gate('http:' + ip, 300, 60e3)) return json(res, 429, { error: 'slow_down' });
  try {
    if (walletCity(req, res, url, json)) return;
    if (url.pathname === '/api/universe/routes' && req.method === 'GET') {
      const fullCityPreview = universe.pilot && process.env.BURN_UNIVERSE_FULL_CITY_PREVIEW==='1' ? universe.routes.railCities.filter(c=>c!=='xrpl') : [];
      return json(res, 200, {...universe.routes, fullCityPreview});
    }
    if (url.pathname === '/api/universe/market' && req.method === 'GET') {
      if (!universe.pilot) return json(res, 404, {error:'pilot_disabled'});
      if (gate('universe:' + ip, 12, 60e3)) return json(res, 429, {error:'slow_down'});
      universeMarket ||= require('./universe-market').createUniverseMarket({apiKey:process.env.COINGECKO_DEMO_API_KEY,allowWaveTwo:universe.waveTwo,rankedCities:process.env.BURN_UNIVERSE_RANKED_CITIES==='1'});
      const [status, value] = await universeMarket(url.searchParams.get('city'));
      return json(res,status,value);
    }
    if (url.pathname === '/api/market-hologram' && req.method === 'GET') {
      if (gate('hologram:' + ip, 12, 60e3)) return json(res, 429, {error:'slow_down'});
      const city=url.searchParams.get('city');
      if(city!==null&&city!=='xrpl'&&!universe.routes.landingCities.includes(city)&&!universe.routes.railCities.includes(city))return json(res,404,{error:'unknown_asset'});
      const [status,value]=city===null
       ?await readMarketHologram(url.searchParams.get('issuer'),url.searchParams.get('currency'))
       :await readNativeMarketHologram(city);
      return json(res,status,value);
    }
    if (url.pathname === '/api/history') { if (gate('hist:' + ip, 20, 60e3)) return json(res, 429, { error: 'slow_down' });
      const u = Pay.checkToken((req.headers.authorization || '').replace(/^Bearer /, '')), a = String(url.searchParams.get('acct') || u?.acct || '');
      return json(res, 200, { ...require('./history').forAcct(a, { before: url.searchParams.get('before'), limit: +url.searchParams.get('limit') || 25 }), mine: !!u && u.acct === a }); }
    if (url.pathname === '/api/deploy-version' && req.method === 'GET') {
      const active = path.resolve(__dirname, '..');
      const liveDir = path.resolve(C.DATA_DIR || '/data', 'gh/cur');
      let commit = null;
      if (active === liveDir) {
        try { const sha = fs.readFileSync(path.join(C.DATA_DIR || '/data', 'gh/SHA'), 'utf8').trim(); if (/^[0-9a-f]{40}$/.test(sha)) commit = sha; } catch {}
      }
      return json(res, 200, { source: active === liveDir ? 'github-volume' : 'image-or-override', commit });
    }
    if (url.pathname === '/health') return json(res, 200, { ok: true, rooms: Object.values(rooms).flat().length, players: Object.values(rooms).flat().reduce((a, r) => a + r.players.size, 0) });
    if (url.pathname === '/img-burns') { try { return json(res, 200, require('./img-burn').publicLog()); } catch (e) { return json(res, 503, { error: 'unavailable' }); } }   // jetpack IMG buy-and-burn ledger (public)
    if (url.pathname === '/burns') {    // public transparency log of every burn batch
      let lines = []; try { lines = fs.readFileSync(S.file('burns.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); } catch {}
      return json(res, 200, { dryRun: C.DRY_RUN, owedDrops: require('./money-store').get().burnOwed.get(), burns: lines.slice(-200) });
    }
    if (url.pathname === '/stats') { const a = [...stats.tickMs].sort((x, y) => x - y);
      return json(res, 200, { tickAvgMs: a.reduce((x, y) => x + y, 0) / (a.length || 1), tickP99Ms: a[Math.floor(a.length * 0.99)] || 0, tickMaxMs: a.at(-1) || 0, bytesOut: stats.bytesOut, upS: (Date.now() - stats.started) / 1e3, mem: process.memoryUsage().rss }); }
    const body = async () => { let b = ''; for await (const c of req) { b += c; if (b.length > 8000) throw new Error('big'); } try { const o = JSON.parse(b || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
    const who = () => Pay.checkToken((req.headers.authorization || '').replace(/^Bearer /, ''));
    if (url.pathname === '/api/chicken' || url.pathname.startsWith('/api/chicken/')) { if (await ChickenRun.handle(req, res, url, { json, checkToken: Pay.checkToken })) return; }
    if (url.pathname === '/api/progress' || url.pathname.startsWith('/api/sessions')) { if (await ProgressSync.handle(req, res, url, { json, checkToken: Pay.checkToken, sign: Pay.sign })) return; }   // wallet cloud saves + device sessions
    if(url.pathname==='/api/npcs/chat'||url.pathname==='/api/npcs/chat/status'){
      const chat=await npcChatRuntime;
      if(!chat)return json(res,503,{error:'npc_chat_unavailable'});
      if(await chat.handle(req,res,url,{json,body,who,ip}))return;
    }
    if(url.pathname.startsWith('/api/npcs/')){
      const handler=await npcRuntime;
      if(!handler)return json(res,503,{error:'npc_world_unavailable'});
      if(await handler(req,res,url,{json,body,who,gate,ip}))return;
    }
    // Shared world authority; temporary guests retain disposable personal saves.
    if (url.pathname.startsWith('/api/homefront/war/')) { if (await homefrontWar.handleHttp(req, res, url, { json, gate, ip, body })) return; }
    if (url.pathname === '/api/homefront/guest' || url.pathname.startsWith('/api/homefront/guest/')) {
      if (await homefrontGuests.handle(req, res, url, { json, gate, ip, body })) return;
    }
    if (url.pathname === '/api/homefront' || url.pathname === '/api/homefront/action' || url.pathname === '/api/homefront/visit' || url.pathname === '/api/homefront/world' || url.pathname.startsWith('/api/homefront/world/')) { if (await Homefront.handle(req, res, url, { json, gate, ip, body, who, store: homefrontOverworld.store })) return; }
    if (url.pathname.startsWith('/api/roost-flock') && await roostFlock.handle(req,res,url,{json,gate,ip,body,who})) return;
    if ((url.pathname === '/api/roost-feed' || url.pathname.startsWith('/api/roost-feed/')) && await RoostFeed.handle(req, res, url, { json, gate, ip, body, who })) return;
    if ((url.pathname === '/api/ember-bar' || url.pathname.startsWith('/api/ember-bar/')) && await EmberBar.handle(req, res, url, { json, gate, ip, body, who })) return;
    if ((url.pathname === '/api/jetpack' || url.pathname.startsWith('/api/jetpack/')) && await Jetpack.handle(req, res, url, { json, gate, ip, body, who })) return;   // jetpacks + real-XRP invoices (server/jetpack.js), off unless JETPACK_PAYMENTS=1
    if (url.pathname.startsWith('/api/cams') && await Cams.handle(req, res, url, { json, gate, ip, body })) return;
    if (url.pathname.startsWith('/api/bt/') && await BT.handle(req, res, url, { json, gate, ip, body, who })) return;   // Blacktide trade/progression (server/blacktide.js)   // AEGIS Pyramid live cams + per-stream comments (server/cams.js)
    if (url.pathname === '/api/eco/live') { if (Eco.serveLive(req, res)) return; return json(res, 503, { error: 'warming_up' }); }
    if (url.pathname === '/api/eco') return json(res, 200, Eco.status());
    if (url.pathname === '/api/amm-lock' && AmmLock.handle(req, res, url, { json })) return;
    if (url.pathname === '/api/status') return json(res, 200, { signin: !!C.XUMM_KEY, shop: !!(C.XUMM_KEY && C.TREASURY), dryRun: C.DRY_RUN, social: true, ranked: Ranked.status(), payoutsPaused: require('./guard').paused() });
    if (url.pathname === '/api/stats/visit' && req.method === 'POST') {
      if (gate('visit:' + ip, 8, 60e3)) return json(res, 429, { error: 'slow_down' });
      const q = await body();
      return json(res, 200, VisitStats.record({ id: q.id, signedIn: !!who(), ip }));
    }
    if (url.pathname === '/api/stats/visitors' && req.method === 'GET') {
      if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' });
      const days = Math.max(1, Math.min(90, parseInt(url.searchParams.get('days') || '30', 10) || 30));
      return json(res, 200, VisitStats.summary({ days }));
    }
    if (url.pathname.startsWith('/nftimg/')) { if (Nft.image(req, res, url.pathname)) return; }
    if (Launchpad.handle(req, res, url, { json })) return;   // /api/launchpad: cached xrpl.fun list (one upstream read per 10 min whatever the traffic)
    if (TokenLogos.handle(req, res, url, { json })) return;   // /api/logos (index, atlases, 128 px per token): cacheable images, before the per-IP limiter like /nftimg
    if (url.pathname === '/api/space/conquest/rooms') { const r = process.env.SPACE_CONQUEST === '0' ? null : require('./space-war-pvp').rooms(SpaceMmo.stats(), url.searchParams.get('sector')); return json(res, r ? 200 : 404, r ? { ok: true, rooms: r } : { ok: false }); }
    // PYRETHEUM (BURN Tower interior) private floor: server-side gate. Allowlist comes only from the MIDNIGHTBLUFF_WALLETS env/Fly secret
    // (comma-separated r-addresses) and is never sent to the browser. Empty/unset = locked for everyone.
    if (url.pathname.startsWith('/api/space/gof')) { const g = await spaceGofRuntime; if (!g) return json(res, 503, { ok: false, error: 'space_gof_unavailable' }); if (await g.handle(req, res, url, { json, body, who, ip })) return; }
    if (url.pathname.startsWith('/api/tower/penthouse')) { if (limited(ip)) return json(res, 429, { allowed: false, error: 'slow_down' });
      const ph = await penthouseRuntime; if (!ph) return json(res, 503, { allowed: false, error: 'penthouse_unavailable' }); if (await ph.handle(req, res, url, { json, body, who })) return; }
    if (url.pathname === '/api/tower/residence') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); if (limited(ip)) return json(res, 429, { error: 'slow_down' });
      return json(res, 503, { error: 'not_available_yet', residences: [] }); }   // Pyretheum private residences: NFT ownership check not built yet (client shows a clean message)
    if (url.pathname === '/api/tower/midnightbluff') { const u = who(); if (!u) return json(res, 401, { allowed: false, error: 'sign_in_with_xaman' }); if (limited(ip)) return json(res, 429, { allowed: false, error: 'slow_down' });
      const allow = new Set(String(process.env.MIDNIGHTBLUFF_WALLETS || '').split(/[\s,]+/).filter(a => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)));
      return json(res, 200, { allowed: allow.has(u.acct) }); }
    { const lm = url.pathname.match(/^\/api\/nft\/look\/([0-9A-Fa-f]{64})$/); if (lm) { if (gate('nft-look-ip:' + ip, 120, 60e3)) return json(res, 429, { error: 'slow_down' });   // public art for a presence look ref {c,i}: only tokens someone is wearing now
      const n = Nft.publicChar(lm[1]); return json(res, n ? 200 : 404, n ? { nft: n } : { error: 'not_worn' }); } }
    { const gallery=url.pathname.match(/^\/api\/tower\/gallery-owners\/(protocol|firekeepers|racc)$/);
      if (gallery && req.method==='GET') {
        if (gate('gallery-owners-ip:'+ip,30,60e3)) return json(res,429,{error:'slow_down'});
        const snapshot=await require('./pyretheum-owners').getGalleryOwners(gallery[1]);
        return snapshot ? json(res,200,snapshot) : json(res,503,{error:'ledger_unavailable'});
      }
    }
    if (url.pathname === '/api/nft/mine') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); if (limited(ip)) return json(res, 429, { error: 'slow_down' });
      try { return json(res, 200, await Nft.mine(u.acct, Nft.mainLedger)); } catch (e) { console.error('nft mine', e.message); return json(res, 200, { error: 'ledger_unavailable', nfts: [] }); } }
    if (url.pathname === '/api/nft/select' && req.method === 'POST') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); if (limited(ip)) return json(res, 429, { error: 'slow_down' });
      try { return json(res, 200, await Nft.select(u.acct, (await body()).id ?? null, Nft.mainLedger)); } catch (e) { console.error('nft select', e.message); return json(res, 200, { error: 'ledger_unavailable' }); } }
    if (await Social.handle(req, res, url, { json, body, who, ledger: Pay.ledger, signinReady: !!C.XUMM_KEY, adminOk })) return;
    if (limited(ip)) return json(res, 429, { error: 'slow_down' });
    if (MemesCircle.handle(req, res, url, { json })) return;   // behind the shared per-IP limiter above
    if (url.pathname === '/api/wardrobe' && req.method === 'GET') {
      const u = who();
      return json(res, 200, { ...Wardrobe.state(u?.acct), payments: !!(C.XUMM_KEY && C.TREASURY) });
    }
    if (url.pathname === '/api/wardrobe/companion') {   // optional RACC-holder Raccoon Companion (ledger-verified)
      const u = who();
      if (req.method === 'GET') return json(res, 200, u ? await RaccoonCompanion.status(u.acct, url.searchParams.get('fresh') === '1') : { holder: false, enabled: false });
      if (req.method === 'POST') {
        if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
        if (limited(ip)) return json(res, 429, { error: 'slow_down' });
        const { enabled } = await body();
        const r = await RaccoonCompanion.setEnabled(u.acct, enabled === true || enabled === 1);
        return json(res, r.ok ? 200 : 403, r.ok ? r : { ...r, error: 'racc_nft_required' });
      }
      return json(res, 405, { error: 'method' });
    }
    if (url.pathname === '/api/wardrobe/chicken-companion') {   // optional Chicken Run companion (Roost ownership verified server-side)
      const u = who();
      if (req.method === 'GET') return json(res, 200, u ? ChickenCompanion.status(u.acct) : { owner: false, enabled: false, count: 0, finishes: [] });
      if (req.method === 'POST') {
        if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
        if (limited(ip)) return json(res, 429, { error: 'slow_down' });
        const { enabled } = await body();
        const r = ChickenCompanion.setEnabled(u.acct, enabled === true || enabled === 1);
        return json(res, r.ok ? 200 : 403, r.ok ? r : { ...r, error: 'chicken_run_chicken_required' });
      }
      return json(res, 405, { error: 'method' });
    }
    if (url.pathname === '/api/wardrobe/emote' && req.method === 'POST') {
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      const { MOONWALK } = require('../client/js/emote-core.mjs');
      if (!Pay.hasItem(u.acct, MOONWALK.item)) return json(res, 403, { error: 'emote_locked' });
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/wardrobe/equip' && req.method === 'POST') {
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      const { model } = await body();
      if (!Wardrobe.equip(u.acct, model)) return json(res, 403, { error: 'skin_locked' });
      return json(res, 200, { ...Wardrobe.state(u.acct), payments: !!(C.XUMM_KEY && C.TREASURY) });
    }
    if (url.pathname === '/api/wardrobe/verify' && req.method === 'POST') {
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      const { sid } = await body();
      const session = Pay.sessions.get(sid);
      if (session?.account !== u.acct || !['character', 'emote'].includes(items[session?.item]?.kind))
        return json(res, 404, { error: 'unknown_purchase' });
      return json(res, 200, await Pay.verify(sid));
    }
    if (url.pathname === '/api/shop') { const u = who(); return json(res, 200, { items: Object.entries(items).filter(([, i]) => !i.reward && !['character', 'emote'].includes(i.kind)).map(([id, i]) => ({ id, ...i, xrp: i.drops / 1e6 })), rewards: Object.entries(items).filter(([, i]) => i.reward).map(([id, i]) => ({ id, ...i })), owned: u ? Pay.owned(u.acct) : [], burnShare: C.BURN_SHARE, cosmeticOnly: true, available: !!(C.XUMM_KEY && C.TREASURY), note: (C.XUMM_KEY && C.TREASURY) ? null : 'coming_soon' }); }
    if (url.pathname === '/api/tron/lobbies') return json(res, 200, { lobbies: rooms.tron.filter(x => x.tl && !x.tl.ranked && x.tl.state === 'lobby' && x.players.size).map(x => ({ id: x.tl.id, cfg: x.tl.cfg, players: x.players.size, teams: x.tl.cfg.teams ? Array.from({ length: x.tl.cfg.teams }, (_, i) => [...x.players.values()].filter(p => p.team === i + 1).length) : null })) });
    if (url.pathname === '/api/ranked') { const here = {}; for (const x of rooms.zombie) if (x.ranked?.state === 'lobby') here[x.ranked.id] = x.players.size; for (const x of rooms.tron) if (x.tl?.ranked && x.tl.state === 'lobby') here[x.tl.id] = x.players.size; return json(res, 200, Ranked.publicInfo(here)); }
    if (url.pathname === '/api/ranked/enter' && req.method === 'POST') {
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      const q = await body(), e = Ranked.enter(u.acct, { create: !!q.create, buyinXrp: q.buyinXrp, match: String(q.match || ''), game: q.game, cfg: q.cfg }); if (e.error) return json(res, 200, e);
      let xaman = null; try { xaman = await Ranked.xamanPayload(e.sid, () => { const { XummSdk } = require('xumm-sdk'); return new XummSdk(C.XUMM_KEY, C.XUMM_SECRET); }); } catch (er) { console.error('xaman', er.message); }
      return json(res, 200, { ...e, xaman });
    }
    if (url.pathname === '/api/ranked/verify' && req.method === 'POST') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      return json(res, 200, await Ranked.verify((await body()).sid, Pay.ledger, xsdk, u.acct)); }
    if (url.pathname === '/api/ranked/payout') return json(res, 200, Ranked.payoutStatus(String(url.searchParams.get('match') || '')));
    if (url.pathname === '/api/ranked/mine') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); return json(res, 200, { payouts: Ranked.Q.forAcct(u.acct) }); }
    if (url.pathname === '/admin/chat/reports' && req.method === 'GET') { if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' }); return json(res, 200, { reports: require('./hate').reports(+url.searchParams.get('n') || 100) }); }
    if (url.pathname === '/admin/unpause' && req.method === 'POST') { if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' }); return json(res, 200, require('./watch').unpause()); }
    if (url.pathname.startsWith('/admin/ranked')) {   // manual approval only
      if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' });
      if (url.pathname === '/admin/ranked/matches') return json(res, 200, Ranked.adminMatches());
      const b = req.method === 'POST' ? await body() : {};
      if (url.pathname === '/admin/ranked/review' && req.method === 'POST') return json(res, 200, Ranked.review(String(b.match || ''), String(b.acct || ''), !!b.accept));
      if (url.pathname === '/admin/ranked/approve' && req.method === 'POST') return json(res, 200, await Ranked.approve(String(b.match || '')));
      if (url.pathname === '/admin/ranked/refunded' && req.method === 'POST') return json(res, 200, Ranked.markRefunded(String(b.ticket || '')));
    }
    if (url.pathname === '/api/estates/instance/enter' && req.method === 'POST') {
      if (gate('estates-instance-ip:' + ip, 60, 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = await body(), result = estatesInstance.enter(String(b.clientId || ''));
      return json(res, result.ok ? 200 : result.error === 'instance_full' ? 503 : 400, result);
    }
    if (url.pathname === '/api/estates/instance/heartbeat' && req.method === 'POST') {
      if (gate('estates-instance-ip:' + ip, 300, 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = await body(), result = estatesInstance.heartbeat(String(b.leaseToken || ''));
      return json(res, result.ok ? 200 : 410, result);
    }
    if (url.pathname === '/api/estates/instance/leave' && req.method === 'POST') {
      if (gate('estates-instance-ip:' + ip, 120, 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = await body(), result = estatesInstance.leave(String(b.leaseToken || ''));
      return json(res, result.ok ? 200 : 400, result);
    }
    // Chain cities 50/50 burn/LP split: read-only switch status (all OFF by default); ?cityburntest=1 adds a synthetic dry run.
    // INFAMOUS economy Gate 2: gameplay-only stores + free jobs with simulated receipts (/api/infamous-economy). Off unless INFAMOUS_ECONOMY=1; own SQLite file, no Estates, no wallet.
    if (url.pathname === '/api/infamous-economy' || url.pathname.startsWith('/api/infamous-economy/')) { if (await require('./infamous-economy').handle(req, res, url, { json, gate, ip, body })) return; }
    if (url.pathname === '/api/city-burn-split/status' && req.method === 'GET') {
      if (gate('cbs-ip:' + ip, 20, 60e3)) return json(res, 429, { error: 'slow_down' });
      const CBS = require('./city-burn-split'); let out;
      try { out = CBS.status(CBS.config()); } catch { return json(res, 500, { error: 'invalid_city_burn_split_config' }); }
      if (url.searchParams.get('cityburntest') === '1') out.dryRun = CBS.dryRun();
      return json(res, 200, out);
    }
    if (url.pathname.startsWith('/api/xc/') && xcEstates) {
      if (gate('xc-ip:' + ip, 60, 60e3)) return json(res, 429, { error: 'slow_down' });
      const chain = String(url.searchParams.get('chain') || '');
      if (url.pathname === '/api/xc/status' && req.method === 'GET') return json(res, 200, xcEstates.status());
      if (url.pathname === '/api/xc/island' && req.method === 'GET') { const v = xcEstates.islands(chain); return json(res, v ? 200 : 404, v || { error: 'unknown_chain' }); }
      if (url.pathname === '/api/xc/prices' && req.method === 'GET') { const r = await xcEstates.priceList(chain); return json(res, r.ok ? 200 : 400, r); }
      if (url.pathname === '/api/xc/quote-product' && req.method === 'POST') { if (gate('xc-quote-ip:' + ip, 10, 60e3)) return json(res, 429, { error: 'slow_down' }); const b = await body(); const r = await xcEstates.quoteProduct({ chain: String(b.chain || ''), productId: String(b.productId || '') }); return json(res, r.ok ? 200 : 400, r); }
      if (url.pathname === '/api/xc/quote-entry' && req.method === 'POST') { if (gate('xc-quote-ip:' + ip, 10, 60e3)) return json(res, 429, { error: 'slow_down' }); const b = await body(); const r = await xcEstates.quoteEntry({ chain: String(b.chain || ''), game: String(b.game || ''), buyinXrp: Number(b.buyinXrp) }); return json(res, r.ok ? 200 : 400, r); }
      if (url.pathname === '/api/xc/admin/approve-match' && req.method === 'POST') { if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' }); const b = await body(); return json(res, 200, xcEstates.approveMatch(String(b.matchId || ''))); }
      if (url.pathname === '/api/xc/owner' && req.method === 'GET') return json(res, 200, xcEstates.ownerView(chain, String(url.searchParams.get('address') || '')));
      if (url.pathname === '/api/xc/quote' && req.method === 'POST') { if (gate('xc-quote-ip:' + ip, 10, 60e3)) return json(res, 429, { error: 'slow_down' }); const b = await body(); const r = await xcEstates.quote({ chain: String(b.chain || ''), propertyId: String(b.propertyId || '') }); return json(res, r.ok ? 200 : 400, r); }
      if (url.pathname === '/api/xc/confirm' && req.method === 'POST') { if (gate('xc-confirm-ip:' + ip, 20, 60e3)) return json(res, 429, { error: 'slow_down' }); const b = await body(); const r = await xcEstates.confirm({ quoteId: String(b.quoteId || ''), txid: String(b.txid || '') }); return json(res, r.ok ? 200 : 400, r); }
      return json(res, 404, { error: 'not_found' });
    }
    if (url.pathname === '/api/estates/expansion' && req.method === 'GET') {
      if (gate('estates-expansion-ip:' + ip, 60, 60000)) return json(res, 429, { error: 'slow_down' });
      return json(res, 200, readExpansionState(Pay.sdb));
    }
    if (url.pathname === '/api/estates/ownership' && req.method === 'GET') {
      if(gate('estates-ownership-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      const properties=Pay.sdb.prepare('SELECT property_id AS propertyId,acct AS owner FROM estate_property_ownership ORDER BY property_id').all();
      return json(res,200,{asOfMs:Date.now(),properties});
    }
    if (url.pathname === '/api/estates/status' && req.method === 'GET') {
      if(gate('estates-status-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      const sales=estateSales.status(),rewards=estateHourly.status(),plan=estateMonthly.status();
      return json(res,200,{asOfMs:Date.now(),salesEnabled:sales.salesEnabled,salesStatus:sales.salesStatus,
        distributionsEnabled:rewards.distributionsEnabled,distributionStatus:rewards.distributionStatus,
        imgXrpProfitDistributionsEnabled:rewards.imgXrpProfitDistributionsEnabled,rewardsGuaranteed:false,
        capitalAllocationPolicy:{...sales.capitalAllocationPolicy,cadence:plan.cadence},distributionSchedule:plan.cadence,monthlyPlan:plan,
        imgRlusdFundingEnabled:rewards.imgRlusdFundingEnabled,imgRlusdPoolAccount:rewards.imgRlusdPoolAccount,
        imgRlusdStatus:rewards.imgRlusdStatus,imgRlusdPositionCount:rewards.liquidityPositions?.length||0,
        forwardImgRlusdRewards:rewards.forwardImgRlusdRewards,
        legacyImgRewardPipeline:rewards.legacyImgRewardPipeline});
    }
    if (url.pathname === '/api/estates/market' && req.method === 'GET') {   // public, read-only: ownership + open resale listings + fee disclosure
      if(gate('estates-market-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      const owners=Pay.sdb.prepare('SELECT property_id AS propertyId,acct AS owner FROM estate_property_ownership ORDER BY property_id').all();
      return json(res,200,{asOfMs:Date.now(),...estateResale.status(),owners,listings:estateResale.listings()});
    }
    if (url.pathname === '/api/estates/history' && req.method === 'GET') {
      if(gate('estates-history-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      return json(res,200,{propertyId:String(url.searchParams.get('propertyId')||''),history:estateResale.history(url.searchParams.get('propertyId'))});
    }
    if (url.pathname === '/api/estates/market/fact-sheet' && req.method === 'GET') {   // Phase 4A: public verified fact sheet + title version for any owned property (original, bulk, gifted)
      if(gate('estates-market-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      const sheet=estateResale.factSheet(String(url.searchParams.get('propertyId')||''));
      return json(res,sheet.ok?200:404,{...estateResale.status(),...sheet});
    }
    if (url.pathname === '/api/estates/appearance' && req.method === 'GET') {
      if (gate('estates-appearance-ip:' + ip, 60, 60e3)) return json(res, 429, {error:'slow_down'});
      return json(res, 200, estatePrestige.publicState());
    }
    if (url.pathname === '/api/estates/bulk/catalog' && req.method === 'GET') {
      if (gate('estate-bulk-catalog-ip:' + ip, 60, 60000)) return json(res, 429, { error: 'slow_down' });
      const out = await handleEstateBulkRequest({ service: estateBulk, method: req.method, pathname: url.pathname, query: url.searchParams, body: null, account: null });
      return json(res, out.status, out.body);
    }
    // Phase 2B public visitor reads of DEV neighborhood profiles (404 while ESTATES_BULK_CHECKOUT is off).
    if (req.method === 'GET' && isDevNeighborhoodRoute(url.pathname) && url.pathname !== '/api/estates/dev/neighborhood/me') {
      if (gate('estate-dev-neighborhood-ip:' + ip, 60, 60000)) return json(res, 429, { error: 'slow_down' });
      const out = await handleEstateDevNeighborhoodPublic({ service: estateDevNeighborhoods, method: req.method, pathname: url.pathname, query: url.searchParams });
      return json(res, out.status, out.body);
    }
    if (url.pathname === '/api/estates/yards' && req.method === 'GET') {
      if(gate('estate-yards-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      return json(res,200,estateYard?.world()??{enabled:false});
    }
    if (url.pathname === '/api/estates/free-styles' && req.method === 'GET') {
      if(gate('estates-free-styles-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      return json(res,200,estateFreeStyles.publicState());
    }
    if (url.pathname === '/api/estates/tycoon/world' && req.method === 'GET') {
      if(gate('estates-tycoon-world-ip:'+ip,60,60000))return json(res,429,{error:'slow_down'});
      return json(res,200,{...estateTycoon.publicState(),purchasesEnabled:estateTycoon.enabled(),purchaseStatus:estateTycoon.purchaseStatus(),helicopterStyles:estateHangar.publicStyles()});
    }
    if (url.pathname === '/api/estates/tour' && req.method === 'GET') {   // public tour check: unowned interiors are open to anyone (enter/inspect only); owned ones need sign-in + owner/invite
      if (gate('estates-tour-ip:' + ip, 60, 60e3)) return json(res, 429, { error: 'slow_down' });
      const u = who(), result = EstateAccess.accessFor(u ? u.acct : '', String(url.searchParams.get('propertyId') || ''));
      return json(res, result.allowed ? 200 : (result.reason === 'unknown_property' ? 404 : result.reason === 'sign_in_required' ? 401 : 403), result);
    }
    if (YardMedia.isYardMediaRoute(url.pathname)) {   // Estates Phase 3B yard media (server/estate-yard-media.js): public reads/reports; owner/admin checks inside
      const ymAccount = who()?.acct || null;
      const moderatedItem = url.pathname === '/api/estates/yard-media/moderate' && req.method === 'POST';
      const out = await YardMedia.handleYardMediaRequest({ service: estateYardMedia, req, url, ip, account: ymAccount, adminTokenValid: url.pathname.startsWith('/api/estates/yard-media/moderat') ? adminOk(req, ip) : false, gate });
      if (moderatedItem && out.status === 200 && out.body?.propertyId) { try { estateSettlement.refreshMedia(out.body.propertyId); } catch {} }   // live billboard fallback after admin hide/remove/unhide
      if (out.image) { res.writeHead(200, { ...SEC, 'content-type': out.image.mime, 'content-length': out.image.bytes.length, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'cross-origin', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=3600' }); return res.end(out.image.bytes); }
      return json(res, out.status, out.body);
    }
    if (PoolFunding.isPoolFundingRoute(url.pathname)) {   // Estates Phase 5A pool funding (public reads; DEV propose needs Bearer; review needs admin allowlist + x-admin-token)
      const out = await PoolFunding.handlePoolFundingRequest({ service: estatePoolFunding, req, url, ip, account: who()?.acct || null, adminTokenValid: url.pathname === '/api/estates/dev-pools/review' ? adminOk(req, ip) : false, gate });
      return json(res, out.status, out.body);
    }
    if (PayoutPrefs.isPayoutPreferencesRoute(url.pathname)) {   // Estates Phase 5A 2-slot payout preferences (Bearer auth, preference storage only)
      const out = await PayoutPrefs.handlePayoutPreferencesRequest({ service: estatePayoutPrefs, req, url, account: who()?.acct || null, gate });
      return json(res, out.status, out.body);
    }
    if (EstateBlocks.isBlocksRoute(url.pathname)) {   // Estate voxel blocks (server/estate-yard-blocks.js): public reads; owner checks inside
      const out = await EstateBlocks.handleBlocksRequest({ service: estateYardBlocks, req, url, ip, account: who()?.acct || null, gate });
      return json(res, out.status, out.body);
    }
    if (EstateSettlement.isSettlementRoute(url.pathname)) {   // Estate settlement builder (server/estate-settlement-builder.js): public reads; owner checks inside
      const stAcct = who()?.acct || null;
      const stAdmin = url.pathname === '/api/estates/settlement/moderate-upload' ? (adminOk(req, ip) && !!stAcct && estateReviewAdminAccounts instanceof Set && estateReviewAdminAccounts.has(stAcct)) : false;
      const out = await EstateSettlement.handleSettlementRequest({ service: estateSettlement, req, url, ip, account: stAcct, gate, adminOk: stAdmin });
      return json(res, out.status, out.body);
    }
    if (url.pathname === '/api/estates' || url.pathname.startsWith('/api/estates/')) {   // Estates (server/estates.js): bearer auth first; sales/distributions stay disabled
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      if (gate('estates:' + u.acct, 60, 60e3) || gate('estates-ip:' + ip, 120, 60e3)) return json(res, 429, { error: 'slow_down' });
      if (url.pathname === '/api/estates' && req.method === 'GET') return json(res, 200, ({...Estates.getState(u.acct),...estateSales.status(),...estateSales.capitalState(u.acct),...estateHourly.status(u.acct)}));
      if (url.pathname === '/api/estates/portfolio' && req.method === 'GET') return json(res,200,{
        ...Estates.getState(u.acct),...estateSales.status(),...estateSales.capitalState(u.acct),...estateHourly.status(u.acct),
        polluxRewards:estateMonthly.polluxRewards(u.acct),monthlyPlan:estateMonthly.status(),
        portfolio:readEstatePortfolio({db:Pay.sdb,owner:u.acct}),tycoon:estateTycoon.portfolio(u.acct)});
      if (url.pathname === '/api/estates/yard') {
        if(!estateYard)return json(res,404,{ok:false,error:'yard_unavailable'});
        const reading=req.method==='GET';
        if(!reading&&req.method!=='POST')return json(res,405,{ok:false,error:'method_not_allowed'});
        if(!reading&&gate('estate-yard-edit:'+u.acct,18,60000))return json(res,429,{ok:false,error:'slow_down'});
        const input=reading?null:await body();
        const result=reading?estateYard.state(url.searchParams.get('propertyId'),u.acct):
          estateYard.save({propertyId:input.propertyId,acct:u.acct,version:input.version,revision:input.revision,props:input.props,...(Object.hasOwn(input,'upgradeMoves')?{upgradeMoves:input.upgradeMoves}:{})});
        const code=result.ok?200:result.error==='unknown_property'?404:result.error==='property_owner_required'?403:
          ['yard_revision_conflict','yard_grid_changed'].includes(result.error)?409:400;
        return json(res,code,result);
      }
      if (url.pathname === '/api/estates/free-style' && req.method === 'GET') {
        const result=estateFreeStyles.state({propertyId:String(url.searchParams.get('propertyId')||''),acct:u.acct});
        return json(res,result.ok?200:result.error==='unknown_property'?404:403,result);
      }
      if (url.pathname === '/api/estates/free-style' && req.method === 'POST') {
        if(gate('estate-free-style:'+u.acct,12,60000))return json(res,429,{ok:false,error:'slow_down'});
        const b=await body(),result=estateFreeStyles.save({propertyId:b?.propertyId,acct:u.acct,architecture:b?.architecture,palette:b?.palette});
        return json(res,result.ok?200:result.error==='invalid_free_style'?400:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/state' && req.method === 'GET') {
        const propertyId=String(url.searchParams.get('propertyId')||'');
        try{const state=estateTycoon.store.state(propertyId),access=estateTycoon.store.quote({propertyId,buyer:u.acct,itemId:'porch-lights'});
          return json(res,200,{...state,ownerAuthorized:access.ownerAuthorized,pending:access.pending,purchasesEnabled:estateTycoon.enabled(),purchaseStatus:estateTycoon.purchaseStatus()});}
        catch(e){return json(res,404,{error:e.message==='unknown_property'?'unknown_property':'tycoon_state_unavailable'});}
      }
      // Free owner-editable home interiors. The only premium themes here
      // require an existing, verified Tycoon unlock; no extra XRP transfer.
      if (url.pathname === '/api/estates/home/state' && req.method === 'GET') {
        const result=estateHome.state(String(url.searchParams.get('propertyId')||''),u.acct);
        return json(res,result.ok?200:result.error==='unknown_property'?404:403,result);
      }
      if (url.pathname === '/api/estates/home/state' && req.method === 'POST') {
        if(gate('estate-home-edit:'+u.acct,18,60000))return json(res,429,{ok:false,error:'slow_down'});
        const b=await body(),result=estateHome.save({
          propertyId:b?.propertyId,acct:u.acct,layoutId:b?.layoutId,furniture:b?.furniture});
        return json(res,result.ok?200:result.error==='property_owner_required'||result.error==='property_owner_or_invitation_required'?403:400,result);
      }
      if (url.pathname === '/api/estates/tycoon/interior-options' && req.method === 'GET') {
        const result=require('./estate-tycoon-rooms').privateRoomOptions({
          propertyId:String(url.searchParams.get('propertyId')||''),acct:u.acct,
          accessFor:EstateAccess.accessFor,tycoonStore:estateTycoon.store
        });
        return json(res,result.ok?200:result.error==='unknown_property'?404:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/interior-access' && req.method === 'GET') {
        const result=require('./estate-tycoon-rooms').privateRoomAccess({
          propertyId:String(url.searchParams.get('propertyId')||''),roomId:String(url.searchParams.get('roomId')||''),
          acct:u.acct,accessFor:EstateAccess.accessFor,tycoonStore:estateTycoon.store
        });
        return json(res,result.ok?200:result.error==='unknown_private_room'||result.error==='unknown_property'?404:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/helicopter-access' && req.method === 'GET') {
        const result=require('./estate-tycoon-rooms').estateHelicopterAccess({
          propertyId:String(url.searchParams.get('propertyId')||''),acct:u.acct,
          accessFor:EstateAccess.accessFor,tycoonStore:estateTycoon.store
        });
        return json(res,result.ok?200:result.error==='unknown_property'?404:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/hangar' && req.method === 'GET') {
        const result=estateHangar.snapshot(String(url.searchParams.get('propertyId')||''),u.acct);
        return json(res,result.ok?200:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/hangar/style' && req.method === 'POST') {
        if(gate('estate-hangar-style:'+u.acct,10,60000))return json(res,429,{ok:false,error:'slow_down'});
        const b=await body(),result=estateHangar.setStyle({propertyId:String(b?.propertyId||''),acct:u.acct,paint:b?.paint,trim:b?.trim,callsign:b?.callsign});
        return json(res,result.ok?200:result.error==='invalid_hangar_style'?400:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/hangar/flight/start' && req.method === 'POST') {
        if(gate('estate-hangar-start:'+u.acct,8,60000))return json(res,429,{ok:false,error:'slow_down'});
        const b=await body(),result=estateHangar.startFlight({propertyId:String(b?.propertyId||''),acct:u.acct});
        return json(res,result.ok?200:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/hangar/flight/finish' && req.method === 'POST') {
        if(gate('estate-hangar-finish:'+u.acct,20,60000))return json(res,429,{ok:false,error:'slow_down'});
        const b=await body(),result=estateHangar.finishFlight({
          propertyId:String(b?.propertyId||''),acct:u.acct,sessionId:b?.sessionId,
          durationSeconds:b?.durationSeconds,routeVisited:b?.routeVisited,landed:b?.landed
        });
        return json(res,result.ok?200:result.error?.startsWith('invalid_')?400:403,result);
      }
      if (url.pathname === '/api/estates/tycoon/portfolio' && req.method === 'GET')return json(res,200,estateTycoon.portfolio(u.acct));
      if (url.pathname === '/api/estates/tycoon/quote' && (req.method === 'GET' || req.method === 'POST')) {
        const b=req.method==='POST'?await body():{};
        const itemIds=parseItemIds(b?.itemIds ?? (url.searchParams.has('itemIds')?url.searchParams.get('itemIds'):null));
        const result=estateTycoon.quote({propertyId:String(b?.propertyId||url.searchParams.get('propertyId')||''),itemId:String(b?.itemId||url.searchParams.get('itemId')||''),
          ...(itemIds?{itemIds}:{}),buyer:u.acct});
        return json(res,result.ok?200:400,result);
      }
      if (url.pathname === '/api/estates/tycoon/start' && req.method === 'POST') {
        if(gate('estate-tycoon-start:'+u.acct,5,600000))return json(res,429,{error:'slow_down'});
        const b=await body(),itemIds=parseItemIds(b?.itemIds);
        const result=await estateTycoon.start({propertyId:String(b?.propertyId||''),itemId:String(b?.itemId||''),
          ...(itemIds?{itemIds}:{}),buyer:u.acct});
        return json(res,result.ok?200:409,result);
      }
      if (url.pathname === '/api/estates/tycoon/confirm' && req.method === 'POST') {
        if(gate('estate-tycoon-confirm:'+u.acct,15,60000))return json(res,429,{error:'slow_down'});
        const b=await body(),result=await estateTycoon.confirm({orderId:String(b?.orderId||''),buyer:u.acct});
        return json(res,result.ok?200:result.pending?202:409,result);
      }
      if (url.pathname === '/api/estates/upgrade/quote' && req.method === 'GET') {const result=estatePrestige.quote({propertyId:String(url.searchParams.get('propertyId')||''),buyer:u.acct});return json(res,result.ok?200:400,result);}
      if (url.pathname === '/api/estates/upgrade/start' && req.method === 'POST') {
        if(gate('estate-upgrade-start:'+u.acct,5,600000))return json(res,429,{error:'slow_down'});
        const b=await body(),result=await estatePrestige.start({propertyId:String(b?.propertyId||''),buyer:u.acct});return json(res,result.ok?200:409,result);
      }
      if (url.pathname === '/api/estates/upgrade/confirm' && req.method === 'POST') {
        if(gate('estate-upgrade-confirm:'+u.acct,15,60000))return json(res,429,{error:'slow_down'});
        const b=await body(),result=await estatePrestige.confirm({upgradeId:String(b?.upgradeId||''),buyer:u.acct});return json(res,result.ok?200:result.pending?202:409,result);
      }
      if (url.pathname === '/api/estates/img-trustline' && req.method === 'GET') {try{return json(res,200,await estateImgTrustline.status(u.acct));}catch{return json(res,503,{error:'img_trustline_unavailable'});}}
      if (url.pathname === '/api/estates/img-trustline/start' && req.method === 'POST') {
        if(gate('estate-img-trustline:'+u.acct,3,600000))return json(res,429,{error:'slow_down'});
        try{return json(res,200,await estateImgTrustline.start(u.acct));}catch(e){const known=['img_trustline_frozen','trustline_limit_review_required','trustline_request_pending'];return json(res,known.includes(e.message)?409:503,{error:known.includes(e.message)?e.message:'img_trustline_unavailable'});}
      }
      if (url.pathname === '/api/estates/payouts' && req.method === 'GET') return json(res, 200, {...estateHourly.status(u.acct),polluxRewards:estateMonthly.polluxRewards(u.acct)});
      if (url.pathname === '/api/estates/payout-preference' && req.method === 'GET') return json(res, 200, Estates.payoutPreference(u.acct));
      if (url.pathname === '/api/estates/payout-preference' && req.method === 'POST') {
        if (gate('estate-payout-preference:' + u.acct, 6, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        if (b?.currency !== 'IMG' && b?.currency !== 'XRP') return json(res, 400, { error: 'unsupported_payout_currency' });
        return json(res, 200, Estates.setPayoutPreference(u.acct, b.currency));
      }
      if (url.pathname === '/api/estates/rights' && req.method === 'GET') {   // #235 rights decision (renamed from /access, which #237's owner guest list uses)
        const propertyId = String(url.searchParams.get('propertyId') || '');
        const action = String(url.searchParams.get('action') || 'enter');
        const decision = EstateRights.resolveEstateRights({ account: u.acct, propertyId, action, estates: Estates, access: EstateAccess });
        return json(res, 200, decision);
      }
      if (url.pathname === '/api/estates/access/search' && req.method === 'GET') {
        const q = String(url.searchParams.get('q') || '');
        if (q.length < 4) return json(res, 200, { wallets: [] });
        return json(res, 200, { wallets: EstateAccess.searchRegistered(q, u.acct) });
      }
      if (url.pathname === '/api/estates/access/check' && req.method === 'GET') {
        const propertyId = String(url.searchParams.get('propertyId') || '');
        const result = EstateAccess.accessFor(u.acct, propertyId);
        return json(res, result.allowed ? 200 : (result.reason === 'unknown_property' ? 404 : 403), result);
      }
      if (url.pathname === '/api/estates/access' && req.method === 'GET') {
        const result = EstateAccess.listForOwner(u.acct, String(url.searchParams.get('propertyId') || ''));
        return json(res, result.ok ? 200 : (result.error === 'unknown_property' ? 404 : 403), result);
      }
      if (url.pathname === '/api/estates/access/invite' && req.method === 'POST') {
        const b = await body(), result = EstateAccess.invite(u.acct, String(b.propertyId || ''), String(b.guestAcct || ''));
        const code = result.ok ? 200 : ({ unknown_property:404, invalid_wallet:400, cannot_invite_self:400, owner_only:403, wallet_not_registered:404, invite_limit:409 }[result.error] || 400);
        return json(res, code, result);
      }
      if (url.pathname === '/api/estates/access/revoke' && req.method === 'POST') {
        const b = await body(), result = EstateAccess.revoke(u.acct, String(b.propertyId || ''), String(b.guestAcct || ''));
        return json(res, result.ok ? 200 : (result.error === 'unknown_property' ? 404 : 403), result);
      }
      if (url.pathname.startsWith('/api/estates/admin/reviews')) {
        // Two independent checks: signed-in wallet must be allowlisted AND
        // the request must supply the existing constant-time checked admin token.
        if (gate('estate-review-admin:' + u.acct, 12, 60e3) || gate('estate-review-admin-ip:' + ip, 24, 60e3)) return json(res, 429, { error: 'slow_down' });
        const decision = handleEstateReviewRequest({ method: req.method, path: url.pathname, query: url.searchParams, account: u.acct, adminTokenValid: adminOk(req, ip), allowedAccounts: estateReviewAdminAccounts, queue: estateReviewQueue, audit: estateReviewAudit });
        return json(res, decision.code, decision.body);
      }
      if (url.pathname.startsWith('/api/estates/resale/') && req.method === 'POST') {
        if (gate('estate-resale:' + u.acct, 12, 60e3) || gate('estate-resale-ip:' + ip, 24, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body(), op = url.pathname.slice('/api/estates/resale/'.length);
        const askDrops = Number.isSafeInteger(b?.askDrops) ? b.askDrops : (typeof b?.askDrops === 'string' && /^[0-9]{1,15}$/.test(b.askDrops) ? Number(b.askDrops) : NaN);
        let result;
        if (op === 'list') result = estateResale.list({ seller: u.acct, propertyId: String(b?.propertyId || ''), askDrops, approved: b?.approveTransfer === true });
        else if (op === 'reprice') result = estateResale.reprice({ seller: u.acct, listingId: String(b?.listingId || ''), askDrops, approved: b?.approveTransfer === true });
        else if (op === 'cancel') result = estateResale.cancel({ seller: u.acct, listingId: String(b?.listingId || '') });
        else if (op === 'reserve') result = estateResale.reserve({ buyer: u.acct, listingId: String(b?.listingId || ''), titleVersion: b?.titleVersion });
        else if (op === 'payment/start') result = await estateResale.startPayment({ buyer: u.acct, reservationId: String(b?.reservationId || '') });
        else if (op === 'payment/confirm') result = await estateResale.confirm({ buyer: u.acct, reservationId: String(b?.reservationId || '') });
        else return json(res, 404, { error: 'not_found' });
        return json(res, result.ok ? 200 : result.pending ? 202 : result.error === 'estate_resale_disabled' ? 403 : ['listing_reserved','stale_title_version','listing_void_title_changed','listing_void_owner_changed','listing_changed','already_listed'].includes(result.error) ? 409 : 400, result);
      }
      if (isBulkRoute(url.pathname)) {
        if (gate('estate-bulk:' + u.acct, 20, 60e3) || gate('estate-bulk-ip:' + ip, 40, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = req.method === 'POST' ? await body() : null;
        const out = await handleEstateBulkRequest({ service: estateBulk, method: req.method, pathname: url.pathname, query: url.searchParams, body: b, account: u.acct });
        return json(res, out.status, out.body);
      }
      // Phase 2B DEV neighborhood: GET own profile/summary, POST save (flag + session + verified DEV >= 75 XRP).
      if (url.pathname === '/api/estates/dev/neighborhood' || url.pathname === '/api/estates/dev/neighborhood/me') {
        if (gate('estate-dev-neighborhood:' + u.acct, 20, 60e3) || gate('estate-dev-neighborhood-ip:' + ip, 40, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = req.method === 'POST' ? await body() : null;
        const out = await handleEstateDevNeighborhoodAuthed({ service: estateDevNeighborhoods, method: req.method, pathname: url.pathname, body: b, account: u.acct });
        return json(res, out.status, out.body);
      }
      if (url.pathname === '/api/estates/admin/treasury-monitor' && req.method === 'GET') {   // read-only; allowlisted wallet AND admin token
        if (!estateReviewAdminAccounts.has(u.acct)) return json(res, 403, { error: 'forbidden' });
        if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' });
        return json(res, 200, estateTreasuryMonitor(Pay.sdb, { status: { ...estateSales.status(), ...estateHourly.status() } }));
      }
      if (url.pathname === '/api/estates/purchase/payment/start' && req.method === 'POST') {
        if (gate('estate-payment-start:' + u.acct, 6, 60e3) || gate('estate-payment-start-ip:' + ip, 12, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        const result = await estateSales.start({ reservationId: String(b?.reservationId || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : result.pending ? 202 : ['estate_sales_disabled','estate_treasury_paused'].includes(result.error) ? 409 : 400, result);
      }
      if (url.pathname === '/api/estates/purchase/payment/confirm' && req.method === 'POST') {
        if (gate('estate-payment-confirm:' + u.acct, 12, 60e3) || gate('estate-payment-confirm-ip:' + ip, 24, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        const result = await estateSales.finalize({ reservationId: String(b?.reservationId || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : result.pending ? 202 : ['estate_sales_disabled','estate_treasury_paused'].includes(result.error) ? 409 : 400, result);
      }
      if (url.pathname === '/api/estates/purchase/payment/review' && req.method === 'POST') {
        if (gate('estate-payment-review:' + u.acct, 6, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body(), result = await estateSales.inspectLate({reservationId:String(b?.reservationId || ''),buyer:u.acct});
        return json(res, result.ok ? 200 : 409, result);
      }
      if (url.pathname === '/api/estates/purchase/reserve' && req.method === 'POST') {
        if (gate('estate-reserve:' + u.acct, 6, 60e3) || gate('estate-reserve-ip:' + ip, 12, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        const result = estateSales.reserve({ buyer: u.acct, propertyId: b?.propertyId, termsVersion: b?.termsVersion, termsDigest: b?.termsDigest, acceptedTerms: b?.acceptedTerms });
        return json(res, result.ok ? 201 : ['estate_sales_disabled','estate_treasury_paused'].includes(result.error) ? 409 : (result.error === 'property_reserved' || result.error === 'property_pending_payment_review') ? 409 : 400, result);
      }
      if (url.pathname === '/api/estates/purchase/session' && req.method === 'GET') {
        if (gate('estate-session:' + u.acct, 20, 60e3)) return json(res, 429, { error: 'slow_down' });
        const result = estateSales.recover({ reservationId: String(url.searchParams.get('reservationId') || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : 404, result);
      }
      // Joey Wallet Estate payment intents (read-only verification evidence; never assigns ownership or enables sales).
      if (url.pathname === '/api/estates/joey/payment/intent' && req.method === 'POST') {
        if (gate('joey-intent:' + u.acct, 6, 60e3) || gate('joey-intent-ip:' + ip, 12, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        const result = Joey.createPaymentIntent({ reservationId: String(b?.reservationId || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : result.error === 'reservation_not_found' ? 404 : 409, result);
      }
      if (url.pathname === '/api/estates/joey/payment/status' && req.method === 'GET') {
        const result = Joey.intentStatus({ intentId: String(url.searchParams.get('intentId') || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : 404, result);
      }
      if (url.pathname === '/api/estates/joey/payment/verify' && req.method === 'POST') {
        if (gate('joey-verify:' + u.acct, 12, 60e3) || gate('joey-verify-ip:' + ip, 24, 60e3)) return json(res, 429, { error: 'slow_down' });
        const b = await body();
        const result = await Joey.verifyPayment({ intentId: String(b?.intentId || ''), buyer: u.acct, txHash: typeof b?.txHash === 'string' ? b.txHash : '' });
        return json(res, result.ok ? 200 : result.pending ? 202 : result.reason === 'intent_not_found' ? 404 : 400, result);
      }
      if (url.pathname === '/api/estates/purchase/quote' && req.method === 'GET') {
        if (gate('estate-quote:' + u.acct, 12, 60e3)) return json(res, 429, { error: 'slow_down' });
        const result = estateSales.quote({ propertyId: String(url.searchParams.get('propertyId') || ''), buyer: u.acct });
        return json(res, result.ok ? 200 : result.error === 'unknown_property' ? 404 : 409, result);
      }
      if (url.pathname === '/api/estates/buy' && req.method === 'POST') return json(res, 409, { error: 'sales_not_configured', status: 'wallet_integration_pending', message: 'Property sales are disabled until the designated wallet, verified payment settlement, property pricing, and final share weights are configured and audited.' });   // never reads the body: no client amount is ever used
      // Treasury operations require the admin token AND a session for the exact treasury address.
      // Never let an unrelated signed-in wallet use a prior treasury-owner verification.
      if (url.pathname.startsWith('/api/estates/wallet/')) {
        if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' });
        if (u.acct !== C.ESTATE_TREASURY) return json(res, 403, { error: 'treasury_wallet_session_required' });
        if (url.pathname === '/api/estates/wallet/status' && req.method === 'GET') return json(res, 200, EstateWallet.status());
        // Read-only check. Requires admin authorization; never signs.
        if (url.pathname === '/api/estates/wallet/token-lines' && req.method === 'GET') {
          if (gate('estate-token-lines:' + ip, 5, 60e3)) return json(res, 429, { error: 'slow_down' });
          const client = await Pay.ledger();
          return json(res, 200, await inspectEstateTokenLines(client));
        }
        // Owner verification and admin authorization are both mandatory.
        if (url.pathname === '/api/estates/wallet/plx-trustset' && req.method === 'POST') {
          if (gate('estate-plx-trustset:' + ip, 2, 10 * 60e3)) return json(res, 429, { error: 'slow_down' });
          if (!EstateWallet.status().ownerControlVerified) return json(res, 403, { error: 'treasury_owner_verification_required' });
          if (!C.XUMM_KEY || !C.XUMM_SECRET) return json(res, 503, { error: 'xaman_credentials_missing' });
          const client = await Pay.ledger();
          const { XummSdk } = require('xumm-sdk');
          const xaman = new XummSdk(C.XUMM_KEY, C.XUMM_SECRET);
          const result = await preparePlxTrustlineRequest({ client, xaman });
          return json(res, 200, result);
        }
        if (url.pathname === '/api/estates/wallet/verify/start' && req.method === 'POST') { if (gate('estate-wallet-start:' + ip, 5, 10 * 60e3)) return json(res, 429, { error: 'slow_down' }); const result = await EstateWallet.startVerification(); return json(res, result.ok ? 200 : 503, result); }
        if (url.pathname === '/api/estates/wallet/verify/finish' && req.method === 'POST') { const b = await body(); const result = await EstateWallet.finishVerification(b.verificationId); return json(res, result.ok ? 200 : result.pending ? 202 : 400, result); }
      }
      return json(res, 404, { error: 'not_found' });
    }
    if (url.pathname === '/api/fish/top') { if (gate('fishtop:' + (req.headers['fly-client-ip'] || req.socket.remoteAddress), 30, 60e3)) return json(res, 429, { error: 'slow_down' }); return json(res, 200, { week: Fish.weekStart(), top: Fish.weekTop(10), streaks: Fish.streakTop(10) }); }
    if (url.pathname.startsWith('/api/fish/')) { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); if (gate('fish:' + u.acct, 40, 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = req.method === 'POST' ? await body() : {}, op = url.pathname.slice(10);
      if (op === 'state') return json(res, 200, { ...Fish.get(u.acct), today: Fish.today(u.acct) });
      if (op === 'challenges' && req.method === 'GET') return json(res, 200, Fish.challenges(u.acct));
      if (op === 'challenges' && req.method === 'GET') return json(res, 200, Fish.challenges(u.acct));
      if (op === 'cast' && req.method === 'POST' && (!b.near || !Number.isFinite(+b.x) || !Number.isFinite(+b.z) || Math.abs(+b.x) > 900 || Math.abs(+b.z) > 900)) return json(res, 200, { error: 'not_near_water' });
      if (op === 'cast' && req.method === 'POST') return json(res, 200, Fish.cast(u.acct, { bait: String(b.bait || 'worm'), deep: !!b.deep, onBoat: !!b.onBoat, boatId: typeof b.boatId === 'string' ? b.boatId : undefined, weather: String(b.weather || '') }));
      if (op === 'reel' && req.method === 'POST') return json(res, 200, Fish.reel(u.acct, String(b.cid || ''), !!b.ok));
      if (op === 'import' && req.method === 'POST') return json(res, 200, Fish.importGuest(u.acct, b.guest));
      if (op === 'sell' && req.method === 'POST') return json(res, 200, Fish.sell(u.acct));
      if (op === 'buy' && req.method === 'POST') return json(res, 200, Fish.buy(u.acct, ['rod', 'boat'].includes(b.kind) ? b.kind : 'bait', String(b.id || ''), +b.qty || 1));
      if (op === 'boat-select' && req.method === 'POST') return json(res, 200, Fish.selectBoat(u.acct, String(b.id || '')));
      return json(res, 404, { error: 'not_found' }); }
    if (url.pathname === '/api/daily') { const d = Retain.daily(); return json(res, 200, { day: d.day, mod: d.mod, top: Retain.dailyTop(d.day) }); }
    if (url.pathname === '/api/streak' && req.method === 'POST') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); return json(res, 200, { ...Retain.streak(u.acct), hunt: Retain.huntGot(u.acct), week: LB.week() }); }
    if (url.pathname === '/api/hunt' && req.method === 'POST') { const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' }); if (gate('hunt:' + u.acct, 12, 60e3)) return json(res, 429, { error: 'slow_down' }); const b = await body(); return json(res, 200, Retain.hunt(u.acct, String(b.week || ''), +b.coin, +b.secs)); }
    if (url.pathname === '/api/leaderboard') return json(res, 200, { week: LB.week(), top: LB.top().map(({ flags, ...e }) => e) });
    // Joey Wallet alongside Xaman (server/joey-wallet.js): public config + challenge sign-in. Additive; Xaman routes unchanged.
    if (url.pathname === '/api/joey/config' && req.method === 'GET') return json(res, 200, Joey.config());
    if (url.pathname === '/api/joey/signin/start' && req.method === 'POST') {
      if (gate('joey-signin:' + ip, 10, 10 * 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = await body();
      const result = Joey.startSignIn({ origin: req.headers.origin || b.origin, expectedAccount: b.expectedAccount == null ? null : String(b.expectedAccount) });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (url.pathname === '/api/joey/signin/finish' && req.method === 'POST') {
      if (gate('joey-signin-finish:' + ip, 30, 10 * 60e3)) return json(res, 429, { error: 'slow_down' });
      const b = await body();
      const result = Joey.finishSignIn({ challengeId: b.challengeId, proof: b.proof, ua: req.headers['user-agent'] });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (url.pathname === '/api/signin' && req.method === 'POST') { if (!C.XUMM_KEY) return json(res, 200, { xaman: null, error: 'signin_coming_soon' }); return json(res, 200, await Pay.startSignIn()); }
    if (url.pathname === '/api/signin/finish' && req.method === 'POST') return json(res, 200, await Pay.finishSignIn((await body()).sid, { session: true, ua: req.headers['user-agent'] }));
    if ((url.pathname === '/api/buy' || url.pathname === '/api/wardrobe/buy') && req.method === 'POST') {
      if (!C.XUMM_KEY || !C.TREASURY) return json(res, 200, { error: 'shop_coming_soon' });
      const u = who(); if (!u) return json(res, 401, { error: 'sign_in_with_xaman' });
      const { item } = await body();
      const wardrobeCheckout = url.pathname === '/api/wardrobe/buy';
      const entry = typeof item === 'string' && Object.hasOwn(items, item) && items[item];
      if (!entry || (['character', 'emote'].includes(entry.kind)) !== wardrobeCheckout) return json(res, 400, { error: 'unknown_item' });
      if (wardrobeCheckout && Wardrobe.canEquip(u.acct, entry.model)) return json(res, 200, { error: 'already_owned' });
      if (items[item]?.reward) return json(res, 400, { error: 'reward_only' }); if (Pay.owned(u.acct).includes(item)) return json(res, 200, { error: 'already_owned' });
      const sid = Pay.newPurchase(u.acct, item); if (!sid) return json(res, 400, { error: 'unknown_item' });
      let xaman = null; try { xaman = await Pay.createXamanPayload(sid); } catch (e) { console.error('xaman', e.message); }
      return json(res, 200, { sid, tx: Pay.txJsonFor(sid), xaman });
    }
    if (url.pathname === '/api/verify' && req.method === 'POST') { const { sid, txHash } = await body(); return json(res, 200, await Pay.verify(sid, txHash)); }
    if (url.pathname === '/admin/payouts') {   // manual approval only: prints list, sends nothing
      if (!adminOk(req, ip)) return json(res, 403, { error: 'forbidden' });
      return json(res, 200, await LB.payoutList(await Pay.ledger(), url.searchParams.get('week') || undefined));
    }
    json(res, 404, { error: 'not_found' });
  } catch (e) { console.error(e); json(res, 500, { error: 'server' }); }
});

const wss = new WebSocketServer({ server, maxPayload: 512, perMessageDeflate: false });
const wsPerIp = new Map();
// heartbeat: every ~25s ping all sockets (game + city); one that missed the previous pong is half-open -> terminate so its slot/lobby seat is freed
setInterval(() => { for (const w of wss.clients) { if (w.isAlive === false) { try { w.terminate(); } catch {} continue; } w.isAlive = false; try { w.ping(); } catch {} } }, 25e3).unref();
Ithren.start();   // 10 Hz Dawnmere presence; does not share the tron/zombie tick
process.on('uncaughtException', e => console.error('uncaughtException', e && e.stack || e));
process.on('unhandledRejection', e => console.error('unhandledRejection', e && e.stack || e));
wss.on('connection', (ws, req) => {
  ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => { try { ws.terminate(); } catch {} });   // oversized/garbled frames must never crash the process
  const wip = req.headers['fly-client-ip'] || req.socket.remoteAddress;
  if (!okOrigin(req.headers.origin) || gate('wsc:' + wip, 30, 60e3) || (wsPerIp.get(wip) || 0) >= 12) { requestAudit.socketRejected(req); return ws.close(1008, 'rejected'); }
  wsPerIp.set(wip, (wsPerIp.get(wip) || 0) + 1); ws.on('close', () => { const n = (wsPerIp.get(wip) || 1) - 1; n > 0 ? wsPerIp.set(wip, n) : wsPerIp.delete(wip); });
  const url = new URL(req.url || '/', 'http://x');
  if (url.searchParams.get('mode') === 'estates') { const u = url, acct = Pay.checkToken(u.searchParams.get('token'))?.acct || null;
    return EstatesPresence.attach(ws, u, estatesInstance, { look: PlayerLook.publicLook({ pm: u.searchParams.get('pm'), acct }), relook: pm => PlayerLook.publicLook({ pm, acct }) }); }
  if (url.searchParams.get('mode') === 'estates-settlement') {   // read-only settlement live-sync listener (used inside estate interiors where presence pauses)
    EstatesPresence.addSettlementListener(ws);
    ws.on('message', () => {}); return;
  }
  if (url.searchParams.get('mode') === 'city') return City.attach(ws, url, Pay.checkToken(url.searchParams.get('token')), wip, universe.routes);
  if (url.searchParams.get('mode') === 'flight') return FlightLobby.attach(ws, url);
  if (url.searchParams.get('mode') === 'ithren') return Ithren.attach(ws, url);
  if (url.searchParams.get('mode') === 'space') { const acct = Pay.checkToken(url.searchParams.get('token'))?.acct || null; return SpaceMmo.attach(ws, url, { ident: { acct, guest: url.searchParams.get('guest'), ip: wip }, pvp: SpaceWarPvp, tagOf: async id => { const g = await spaceGofRuntime; return g ? g.tagOf(id) : ''; }, flairOf: (id, cb) => id.acct ? require('./flair').tier(id.acct, cb) : 0, escortsOf: id => require('./space-escorts').of(id.acct) }); }
  if (url.searchParams.get('mode') === 'homefront-war') return homefrontWar.attachWs(ws, url);
  const mode = url.searchParams.get('mode') === 'zombie' ? 'zombie' : 'tron';
  const pass = Pay.checkToken(url.searchParams.get('token'));   // optional sign-in: free play either way
  const want = (url.searchParams.get('look') || '').split(',').filter(Boolean), own = pass ? Pay.owned(pass.acct) : [], look = {};
  for (const id of want) if (own.includes(id) && items[id] && !['character', 'emote'].includes(items[id].kind)) look[items[id].kind] = id;   // only equip what the account owns
  if (pass && url.searchParams.get('nft') !== '0') { const n = Nft.charFor(pass.acct); if (n) look.nft = n; }   // verified-owner NFT character only
  { const pm = PlayerLook.authorizedPm(url.searchParams.get('pm'), pass?.acct); if (pm !== PlayerLook.DEFAULT_PM) look.pm = pm; }   // player body from the shared allow-list (cosmetic; absent = the default Hover Mage / reaper)
  const rt = url.searchParams.get('ranked'), lob = rt ? Ranked.lobbies[Ranked.ticketMatch(rt)] : null;
  if (rt && pass && Object.values(rooms).flat().some(r => (r.ranked || r.tl?.ranked) && [...r.players.values()].some(x => x.acct === pass.acct))) return ws.close(4004, 'one_ranked_match_at_a_time');
  const recon = Ranked.reconOk(rt, pass?.acct, lob);   // started ranked match: only an already-admitted entrant may reconnect (as spectator); everyone else is locked out
  if (rt && lob && lob.state !== 'open' && !recon) return ws.close(4006, 'ranked_locked');
  if (rt && !recon && (!lob || !pass || !Ranked.live() || !Ranked.ticketOk(rt, pass.acct))) return ws.close(4003, 'ranked_ticket_invalid');
  const gm = lob ? (lob.game || 'zombie') : mode;
  const ip = req.headers['fly-client-ip'] || req.socket.remoteAddress;
  const rkq = url.searchParams.get('resume'), rs = rkq && gm === 'zombie' && !rt ? resumeIdx.get(rkq) : null, rsOk = rs && rooms.zombie.includes(rs.room) && rs.room.players.has(rs.p.id) && !rs.p.left && (!rs.p.away || Date.now() < rs.p.resumeUntil);
  let room;
  if (rsOk) room = rs.room;
  else if (rt) { room = gm === 'tron' ? tronRoom({ id: lob.id, ranked: true, cfg: lob.cfg, creatorAcct: lob.creator }) : findRoom('zombie', lob.id); if (!room) return ws.close(4005, 'match_already_started'); }
  else if (gm === 'tron' && url.searchParams.get('create')) room = tronRoom({ cfg: { teams: +url.searchParams.get('teams') || 0, ff: url.searchParams.get('ff') !== '0', bo3: url.searchParams.get('bo3') === '1' } });
  else if (gm === 'tron' && url.searchParams.get('room')) { room = rooms.tron.find(r => r.tl && !r.tl.ranked && r.tl.id === url.searchParams.get('room')); if (!room || room.full) return ws.close(4005, 'match_already_started_or_full'); }
  else room = findRoom(gm, null, url.searchParams.get('daily') === '1', url.searchParams.get('map') === 'refinery' ? 'refinery' : null, gm === 'zombie' && url.searchParams.get('arrival') === 'helicopter', url.searchParams.get('flight'));
  let p, id;
  if (rsOk) { p = rs.p; id = p.id; const old = p.ws; p.ws = ws; p.away = 0; p.resumeUntil = 0; p.ip = ip; p.msgs = 0; p.win = Date.now(); clearTimeout(p.awayT); p.awayT = null; if (old && old !== ws) { try { old.terminate(); } catch {} } }   // resumed: same player, same points/guns/perks
  else {
    p = { ws, ip, acct: pass?.acct, look, name: String(url.searchParams.get('name') || 'anon').replace(/[^\w .-]/g, '').slice(0, 16), msgs: 0, win: Date.now() };
    if (rt) { p.ticket = rt; p.paidAt = Ranked.tickets[rt].paidAt; }
    if (room.tl) room.setTeam(p, +url.searchParams.get('team') || 0);
    id = room.add(p); if (recon) { p.alive = false; p.lifeDone = true; p.spectator = true; } if (room.tl && !room.tl.creatorId && !room.tl.ranked) room.tl.creatorId = id;
    if (gm === 'zombie' && !rt && !room.ranked && !room.tl) { p.rk = require('crypto').randomBytes(12).toString('hex'); resumeIdx.set(p.rk, { p, room }); } }
  ws.send(JSON.stringify(p.rk ? { ...room.init(id), rk: p.rk } : room.init(id)));
  if (!rsOk) room.events.push({ e: 'join', id, name: p.name, look, color: p.color, team: p.team ?? null }); else room.events.push({ e: 'back', id });
  ws.on('message', d => {
    if (p.ws !== ws) return;
    const n = Date.now(); if (n - p.win > 1000) { p.win = n; p.msgs = 0; }
    if (++p.msgs > 40) return;                     // input flood guard (clients send ≤20/s)
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || !['i', 'ping', 'start', 'team', 'leave', ...(process.env.ZOMBIE_TEST_TP === '1' && !process.env.FLY_APP_NAME ? ['tp'] : [])].includes(m.t)) return;
    if (m.t === 'leave') { p.left = 1; if (p.ticket && (room.tl?.state === 'lobby' || room.ranked?.state === 'lobby')) Ranked.leaveLobby(p.ticket); ws.close(1000, 'left'); setTimeout(() => { try { ws.terminate(); } catch {} }, 150); return; }   // explicit leave; close handler removes the player, moves host, drops empty room
    if (m.t === 'ping' && !(typeof m.c === 'number' && isFinite(m.c))) return;
    if (m && m.t === 'start') { if (room.ranked) room.ranked.wantStart = p; if (room.tl) room.tl.wantStart = p; }
    if (m && m.t === 'team' && room.tl?.state === 'lobby') room.setTeam(p, +m.team || 0);
    if (m && m.t === 'tp' && process.env.ZOMBIE_TEST_TP === '1' && !process.env.FLY_APP_NAME && room.mode === 'zombie') { p.x = +m.x || 0; p.z = +m.z || 0; p.lv = m.lv ? 1 : 0; { const Z = require('./cod'); Z.bind(room); Z.lift(p); } if (m.hp) p.hp = +m.hp; if (m.heli) { const Z = require('./cod'), Heli = require('./heli'); Z.bind(room); if (!room.heli) { if (room.quest) room.quest.st = 10; Heli.start(room, room.events); } if (Number.isFinite(+m.ht)) room.heli.t = +m.ht; } return; }   // local test runs only: teleport (+ helicopter finale shortcut)
    if (m && m.t === 'i') room.input(p, m); else if (m && m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', c: m.c }));
  });
  const drop = () => {
    if (p.ws !== ws || room.players.get(id) !== p) return;
    clearTimeout(p.awayT); p.awayT = null; p.resumeUntil = 0;
    if (p.rk) resumeIdx.delete(p.rk);
    if (room.tl?.ranked && room.tl.state === 'live' && p.acct) { room.tl.left = room.tl.left || {}; room.tl.left[p.acct] = room.t; }
    room.remove(id);
    if (room.tl?.creatorId === id) room.tl.creatorId = room.players.keys().next().value;
    releaseEmptyRoom(gm, room);
  };
  ws.on('close', () => { if (p.ws !== ws) return;   // superseded by a resumed socket
    if (p.rk && !p.left && room.players.has(id)) { p.away = 1; p.resumeUntil = Date.now() + ZOMBIE_RESUME_MS; if (p.in) { p.in.fire = false; p.in.mx = 0; p.in.mz = 0; p.in.use = false; p.in.hold = false; } p.awayT = setTimeout(() => { if (p.away && p.ws === ws) drop(); }, ZOMBIE_RESUME_MS); p.awayT.unref(); return; }
    drop(); });
});

// idle empty lobbies/rooms (created but nobody stayed) expire after 2 min
setInterval(() => {
  const now = Date.now();
  for (const [mode, list] of Object.entries(rooms)) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (now - list[i].born >= 120e3) releaseEmptyRoom(mode, list[i]);
    }
  }
}, 30e3).unref();

// ---------- Light Cycles custom matches (free or ranked): FFA / 2 / 3 / 4 teams, optional teammate-trail kills, optional best of 3 ----------
const crypto = require('crypto');
function tronRoom({ id, ranked = false, cfg = {}, creatorAcct }) {
  if (id) { const r = rooms.tron.find(x => x.tl?.id === id); if (r) return r.full ? null : r; }
  const r = new Room(roomSeq++, 'tron'); r.tl = { id: id || 'T' + crypto.randomBytes(4).toString('hex'), ranked, creatorAcct, state: 'lobby', max: 8, opened: 0,
    cfg: { teams: [0, 2, 3, 4].includes(+cfg.teams) ? +cfg.teams : 0, ff: cfg.ff !== false, bo3: !!cfg.bo3 }, order: [], wins: {}, sumPlace: {}, lastPlace: {}, round: 0, roster: new Map() };
  r.onRound = res => tronRound(r, res); rooms.tron.push(r); return r;
}
// pre-game lobby screen: players (masked), count vs max, countdown, auto-start after LOBBY_SECS once min players are in
const LOBBY_SECS = +process.env.LOBBY_SECS || 60;
const handle = p => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(p.name || '') ? Ranked.maskA(p.name) : String(p.name || 'runner').slice(0, 16);
function lobbyEvent(r, k, min, max, ranked) {
  if (r.t - (k.lsT || -9) < 1) return; k.lsT = r.t; const pay = ranked ? Ranked.lobbyPay(k.id) : null, here = new Set();
  const players = [...r.players.values()].map(p => { if (p.acct) here.add(p.acct); return { id: p.id, name: handle(p), look: p.look || {}, pay: ranked ? (p.ticket && pay.paid.includes(p.acct) ? 'confirmed' : 'pending') : null }; });
  if (pay) for (const a of pay.pending) if (!here.has(a)) players.push({ id: 0, name: Ranked.maskA(a), pay: 'pending' });
  r.events.push({ e: 'lobby_state', id: k.id, ranked: !!ranked, n: r.players.size, max, min, countdown: k.countdown == null ? null : Math.ceil(k.countdown), autoIn: r.players.size >= min ? Math.max(0, Math.ceil(LOBBY_SECS - (r.t - (k.minT ?? r.t)))) : null, players });
}
function tronTick(r) {
  const k = r.tl, n = r.players.size;
  if (k.ranked && k.state === 'live' && n === 0) {   // everyone left mid-match: always finalize
    if (k.round > 0) tronFinal(r, true);                // >= 1 round finished: score by standing at disconnect
    else { k.state = 'over'; Ranked.refundMatch(k.id, [...k.roster.values()].map(p => p.ticket), 'all_players_left_before_first_round'); }
    rooms.tron = rooms.tron.filter(x => x !== r); return;
  }
  if (k.state === 'lobby') {
    if (k.ranked) { const lob = Ranked.lobbies[k.id]; if (!lob || Ranked.openLobbies().every(l => l.id !== k.id)) { for (const p of r.players.values()) p.ws.close(4006, 'match_expired_refund_due'); return; } }
    const tmin = k.ranked ? Ranked.R.MIN : 2; if (n >= tmin) { if (k.minT == null) k.minT = r.t; if (k.countdown == null && r.t - k.minT >= LOBBY_SECS) k.countdown = 4; } else k.minT = null;
    lobbyEvent(r, k, tmin, k.max || 8, k.ranked);
    const w = k.wantStart; k.wantStart = null;
    const isCreator = p => k.ranked ? p.acct === k.creatorAcct : p.id === k.creatorId, here = [...r.players.values()].some(isCreator);
    if (w && r.players.has(w.id) && n >= 1 && (isCreator(w) || (!here && r.t - k.opened > 120)) && k.countdown == null) k.countdown = 4;
    if (k.countdown == null) return; if ((k.countdown -= dt) > 0) return; k.countdown = null;
    if (k.ranked) { const ok = []; for (const p of r.players.values()) { if (Ranked.useTicket(p.ticket, p.acct, k.id)) ok.push(p); else p.ws.close(4003, 'ranked_ticket_invalid'); }
      if (!ok.length) return; Ranked.markStarted(k.id); for (const p of ok) k.roster.set(p.acct, { acct: p.acct, ticket: p.ticket, paidAt: p.paidAt, ip: p.ip, team: p.team, id: p.id, name: p.name }); }
    k.state = 'live'; k.round = 0; k.wins = {}; k.sumPlace = {}; k.lastPlace = {}; k.startT = r.t; r.roundEnd = null; r.reset();
    r.events.push({ e: 'match_start', id: k.id, ranked: k.ranked, cfg: k.cfg, players: n });
  }
}
function tronRound(r, res) {
  const k = r.tl; if (k.state !== 'live') return; k.round++;
  const key = p => k.ranked ? p.acct : p.id;
  if (k.cfg.teams) { if (res.teams.length === 1) k.wins[res.teams[0]] = (k.wins[res.teams[0]] || 0) + 1; k.lastTeams = res.teams; }
  else for (const [id, pl] of res.place) { const p = r.players.get(id), kk = p ? key(p) : null; if (kk == null) continue; k.sumPlace[kk] = (k.sumPlace[kk] || 0) + pl; k.lastPlace[kk] = pl; if (pl === 1) k.wins[kk] = (k.wins[kk] || 0) + 1; }
  // ranked riders who disconnected mid-round count as last place
  if (k.ranked && !k.cfg.teams) for (const a of k.roster.keys()) if (k.lastPlace[a] === undefined || ![...r.players.values()].some(p => p.acct === a)) { k.sumPlace[a] = (k.sumPlace[a] || 0) + 99; k.lastPlace[a] = 99; }
  const maxW = Math.max(0, ...Object.values(k.wins));
  const over = !k.cfg.bo3 || maxW >= 2 || k.round >= 3;
  r.events.push({ e: 'round_result', round: k.round, wins: k.wins, teams: res.teams, winner: res.place ? [...res.place].find(([, pl]) => pl === 1)?.[0] ?? null : undefined, over });
  if (!over) return;
  tronFinal(r);
}
function tronFinal(r, forfeit = false) {
  const k = r.tl, maxW = Math.max(0, ...Object.values(k.wins)); k.left = k.left || {};
  k.state = 'over'; r.roundEnd = null;
  // final standings (deterministic): FFA = round wins, total placement, last-round placement, entry time, wallet/id
  const list = k.ranked ? [...k.roster.values()] : [...r.players.values()].map(p => ({ acct: null, id: p.id, name: p.name, team: p.team, paidAt: 0 }));
  let winners = [], standings;
  if (k.cfg.teams) {
    const tw = Object.keys(k.wins).length ? Object.entries(k.wins).filter(([, v]) => v === maxW).map(([t]) => +t) : (k.lastTeams || []);
    let winTeams = k.cfg.bo3 ? tw : (k.lastTeams || tw); if (!winTeams.length) winTeams = [...new Set(list.map(p => p.team))];   // nobody left standing at all: every team shares (deterministic, no house cut)
    standings = list.sort((a, b) => (winTeams.includes(b.team) - winTeams.includes(a.team)) || a.team - b.team || (a.paidAt - b.paidAt) || String(a.acct ?? a.id).localeCompare(String(b.acct ?? b.id)));
    winners = standings.filter(p => winTeams.includes(p.team)).map(p => p.acct ?? p.id); k.winTeams = winTeams;
  } else {
    const kk = p => p.acct ?? p.id;
    standings = list.sort((a, b) => (k.wins[kk(b)] || 0) - (k.wins[kk(a)] || 0) || (k.sumPlace[kk(a)] ?? 99) - (k.sumPlace[kk(b)] ?? 99) || (k.lastPlace[kk(a)] ?? 99) - (k.lastPlace[kk(b)] ?? 99) || ((k.left[kk(b)] ?? 1e12) - (k.left[kk(a)] ?? 1e12)) || (a.paidAt - b.paidAt) || String(kk(a)).localeCompare(String(kk(b))));
  }
  const ev = { e: 'match_over', id: k.id, ranked: k.ranked, teams: k.cfg.teams, winTeams: k.winTeams || null,
    standings: standings.map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, acct: p.acct, team: p.team ?? null, wins: k.cfg.teams ? (k.wins[p.team] || 0) : (k.wins[p.acct ?? p.id] || 0) })) };
  if (k.ranked) {
    const flags = new Map(); for (const p of standings) { const pl = [...r.players.values()].find(x => x.acct === p.acct); if (k.cfg.teams && pl && !pl.turns && r.t - k.startT > 5) flags.set(p.acct, ['no inputs all match (possible throw)']); }
    const rec = Ranked.settleTron({ id: k.id, team: !!k.cfg.teams, winners, secs: r.t - k.startT, extraFlags: flags,
      ranking: standings.map(p => ({ ...p, place: k.lastPlace[p.acct], wins: ev.standings.find(s => s.acct === p.acct)?.wins })) });
    ev.potXrp = rec.potDrops / 1e6; ev.status = rec.status; ev.standings.forEach((s, i) => { s.prizeXrp = rec.standings[i].prizeDrops / 1e6; s.review = rec.standings[i].flags.length > 0; });
    setTimeout(() => { for (const p of r.players.values()) p.ws.close(1000, 'ranked_match_over'); rooms.tron = rooms.tron.filter(x => x !== r); }, 8000);
  } else setTimeout(() => { if (rooms.tron.includes(r)) { k.state = 'lobby'; r.roundEnd = null; r.reset(); r.events.push({ e: 'lobby' }); } }, 7000);   // free match: back to the lobby for a rematch
  r.events.push(ev);
}
// ranked match lifecycle: lobby (>= MIN paid players, 20s countdown so others can join) -> live (one life each) -> over (settle, admin review)
function rankedTick(r) {
  const k = r.ranked, n = r.players.size;
  if (k.state === 'lobby') {
    const lob = Ranked.lobbies[k.id];
    if (!lob || lob.state !== 'open' || Ranked.openLobbies().every(l => l.id !== k.id)) { for (const p of r.players.values()) p.ws.close(4006, 'match_expired_refund_due'); return; }
    if (n >= k.min) { if (k.minT == null) k.minT = r.t; if (k.countdown === null && r.t - k.minT >= LOBBY_SECS) k.countdown = 5; } else k.minT = null;
    lobbyEvent(r, k, k.min, k.max, true);
    const w = k.wantStart; k.wantStart = null;   // creator starts it; if the creator isn't here, anyone in the lobby may after 2 min
    const may = w && r.players.has(w.id) && (w.acct === lob.creator || ![...r.players.values()].some(p => p.acct === lob.creator) && r.t - k.opened > 120);
    if (may && k.countdown === null && n >= k.min) k.countdown = 5;
    if (n >= k.max && k.countdown === null) k.countdown = 5;
    if (k.countdown === null) return; if (n < k.min) { k.countdown = null; return; }
    if ((k.countdown -= dt) > 0) return;
    const ok = [];   // tickets are consumed only now; anyone whose ticket fails is removed, ticket untouched
    for (const p of r.players.values()) { if (Ranked.useTicket(p.ticket, p.acct, k.id)) ok.push(p); else p.ws.close(4003, 'ranked_ticket_invalid'); }
    if (ok.length < k.min) { for (const p of ok) Ranked.unconsume(p.ticket); k.countdown = null; return; }
    k.state = 'live'; Ranked.markStarted(k.id); r.reset(); k.startT = r.t; for (const p of r.players.values()) { p.lifeStart = r.t; p.lifeKills = 0; }
    r.events.push({ e: 'ranked_start', id: k.id, players: ok.length, buyinXrp: Ranked.lobbies[k.id].buyin / 1e6 });
  } else if (k.state === 'over' && !k.settled) {
    k.settled = true; const rec = Ranked.settle({ id: k.id, players: [...k.results.values()] });
    r.events.push({ e: 'ranked_result', id: k.id, potXrp: rec.potDrops / 1e6, burnXrp: rec.burnDrops / 1e6, status: rec.status,
      standings: rec.standings.map(s => ({ rank: s.rank, acct: s.acct, kills: s.kills, prizeXrp: s.prizeDrops / 1e6, review: s.flags.length > 0 })) });
    setTimeout(() => { for (const p of r.players.values()) p.ws.close(1000, 'ranked_match_over'); rooms.zombie = rooms.zombie.filter(x => x !== r); }, 6000);
  }
}
// fixed-step sim, decoupled snapshot rate
const dt = 1 / C.TICK_HZ, every = Math.round(C.TICK_HZ / C.SNAP_HZ); let tick = 0;
setInterval(() => {
  const t0 = process.hrtime.bigint(); tick++;
  for (const r of Object.values(rooms).flat()) {
    if (!r.players.size && !needsRankedFinalization(r)) continue;
    try {   // one bad room must never stop the loop for everyone else
    r.step(dt);
    if (tick % every === 0) { const msg = JSON.stringify(r.snapshot());
      for (const p of r.players.values()) if (p.ws.readyState === 1 && p.ws.bufferedAmount < 64e3) { p.ws.send(msg); stats.bytesOut += msg.length; } }
    if (r.ranked) rankedTick(r); if (r.tl) tronTick(r);
    } catch (e) { console.error('room tick', r.id, e && e.stack || e); }
  }
  stats.tickMs.push(Number(process.hrtime.bigint() - t0) / 1e6); if (stats.tickMs.length > 3000) stats.tickMs.shift();
}, 1000 * dt);

estateHourly.start();
estateMonthly.start();
try { if (require('./img-burn').start()) console.log('[img-burn] JETPACK_TREASURY_AUTO=1: batched IMG buy-and-burn on'); } catch (e) { console.error('[img-burn] start', e?.message); }
if (C.BURN_INTERVAL_MS > 0 && process.env.BURN_JOB_IN_SERVER === 'true') setInterval(() => require('./burn').run().catch(e => console.error('burn', e.message)), C.BURN_INTERVAL_MS);
Nft.start();
if (!C.DRY_RUN && C.TREASURY) require('./watch').start(Pay.ledger);
const xsdk = () => { const { XummSdk } = require('xumm-sdk'); return new XummSdk(C.XUMM_KEY, C.XUMM_SECRET); };
Ranked.Q.start({ ledger: Pay.ledger, live: () => Ranked.live() && !C.DRY_RUN, wallet: () => { if (!C.TREASURY_SEED) return null; try { return require('xrpl').Wallet.fromSeed(C.TREASURY_SEED); } catch { return null; } } });
setInterval(() => { try { Ranked.sweepRefunds(); } catch (e) { console.error('refunds', e.message); } Ranked.sweepSessions(Pay.ledger, xsdk).catch(() => {}); Pay.sweepBuys().catch(() => {}); }, 30000);
setInterval(() => { RoostFeed.sweep().catch(() => {}); }, 60000).unref();
setInterval(() => { EmberBar.sweep().catch(() => {}); }, 60000).unref();   // Ember Bar: settle signed drink orders when the player left mid-checkout
server.headersTimeout = 15e3; server.requestTimeout = 30e3; server.keepAliveTimeout = 10e3;   // slow-loris protection
AegisClips.start({ online: () => City.count() });
Cams.start();   // YouTube live-cam refresh: no-op unless YT_API_KEY / Youtube_API is set   // no-op unless AEGIS_CLIPS=1
server.listen(C.PORT, () => console.log(`burn-city-game :${C.PORT} free=true shop=on dryRun=${C.DRY_RUN} net=${C.NETWORK}`));
// Homefront saves are cached in memory and written on a short timer; write them out before Fly stops the machine (SIGINT on deploy) or on SIGTERM.
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { try { Homefront.flush(); homefrontWar.flush(); } catch (e) { console.error('[homefront] flush on', sig, 'failed', e?.message); } requestAudit.close(); try { require('./auth-sessions').close(); } catch {} process.exit(0); });
Launchpad.start();
Eco.start();
AmmLock.start(Eco);
MemesCircle.start();
TokenLogos.start(Eco, MemesCircle);
require('./memes-promote').start(Eco, MemesCircle);   // promoted meme districts in ECO (daily from the memes snapshot; MEMES_PROMOTE=0 kill switch)
module.exports = { server, stats, rooms, tronRoom, tronTick, tronRound, tronFinal };
