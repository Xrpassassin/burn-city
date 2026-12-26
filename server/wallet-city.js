'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createRefresh}=require('./wallet-city-refresh');
const {MAX_MARKETS,COMMUNITY,priorityKeys,approvedExtras}=require('./wallet-city-roster');
const {MARKET_ASSETS}=require('./wallet-city-refresh');
const {createHolders}=require('./wallet-city-holders');
const {page:chickenPage,exchangePage}=require('./wallet-city-chicken');
const {ROUTE:firekeeperRoute,createFirekeeperHandler}=require('./wallet-city-firekeeper');
const {EXCHANGES}=require('./wallet-city-trails');
const Launchpad=require('./launchpad');
const {createDistrictRanks,districtRankMarkets}=require('./wallet-city-district-ranks');
const {createWalletPnl}=require('./wallet-city-pnl');
const {createPoolHolders}=require('./wallet-city-lp');
const {createTop}=require('./wallet-city-top');
const {createEcoRanks}=require('./wallet-city-eco-ranks');
const { gunzipSync } = require('node:zlib');
const MAX_BYTES = 128 * 1024;
const MISSING = Object.freeze({error:'not_found'});
const API = new Set(['/api/wallet-city/access','/api/wallet-city/report','/api/wallet-city/holders','/api/wallet-city/pnl','/api/wallet-city/pool-holders','/api/wallet-city/top','/api/wallet-city/eco-ranks','/api/wallet-city/district-ranks']);
const classic = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
function readSnapshot(env, dir) {
  const encoded = env.WALLET_CITY_REPORT_B64 || '';
  let bytes;
  if (encoded) {
    const gzip=encoded.startsWith('gzip:');
    const payload=gzip?encoded.slice(5):encoded;
    if (payload.length > Math.ceil(MAX_BYTES/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
    bytes = Buffer.from(payload,'base64');
    if (gzip) bytes=gunzipSync(bytes,{maxOutputLength:MAX_BYTES});
  } else {
    const file = path.join(dir,'private','wallet-city.json');
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const st=fs.fstatSync(fd);
      if (!st.isFile() || st.size > MAX_BYTES) return null;
      const buf=Buffer.alloc(st.size);
      let off=0,n;
      while(off<buf.length&&(n=fs.readSync(fd,buf,off,buf.length-off,off)))off+=n;
      if(off!==buf.length)return null;
      bytes=buf;
    } finally { fs.closeSync(fd); }
  }
  if (!bytes.length || bytes.length > MAX_BYTES) return null;
  const report=JSON.parse(bytes.toString('utf8'));
  if (!report || typeof report!=='object' || Array.isArray(report) || !report.markets || !Array.isArray(report.edges)) return null;
  const keys=Object.keys(report.markets);
  if (!keys.length || keys.length>MAX_MARKETS || report.edges.length>500) return null;
  if (keys.some(k=>!Array.isArray(report.markets[k]?.leaders))) return null;
  return report;
}
function createWalletCity({ env=process.env, dir, verifyToken, isClassicAddress=address=>classic.test(address), holders=createHolders({env,dir}), pnl=createWalletPnl({env}), poolHolders=createPoolHolders({env}), top=createTop({env}), ecoRanks=createEcoRanks({env,holders}), districtRanks=createDistrictRanks({env}), checkFirekeeper }) {
  const live=createRefresh({env,dir,getSeed:()=>readSnapshot(env,dir)});
  const rankMarkets=districtRankMarkets(env);
  const rankCatalog=Object.keys(rankMarkets).length?{district_rank_markets:rankMarkets}:{};
  const firekeeper=createFirekeeperHandler({env,verifyToken,readReport:()=>live.read(readSnapshot(env,dir)),checkOwnership:checkFirekeeper});
  return function handle(req,res,url,json) {
    if(url.pathname===firekeeperRoute){void firekeeper(req,res,url,json);return true;}
    if (!API.has(url.pathname)) return false;
    const hide=()=>{ json(res,404,MISSING); return true; };
    // Signed out / bad or expired session: 401. Signed in but not an approved wallet: 403.
    // Neither answer carries report data; the client hides the menu on either.
    const deny=(status)=>{ json(res,status,status===401?{error:'sign_in_required'}:{error:'not_approved'}); return true; };
    if(req.method!=='GET')return hide();
    const raw=/^Bearer ([A-Za-z0-9_-]{1,1600}\.[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'');
    if (!raw) return deny(401);
    let session;
    try { session=verifyToken(raw[1]); } catch { return deny(401); }
    if (!session?.acct) return deny(401);
    const two=String(env.WALLET_CITY_ALLOWED_ACCOUNTS||'').split(',').map(a=>a.trim());
    // A broken allowlist approves nobody (never "everybody").
    if(two.length!==2 || two[0]===two[1] || !two.every(isClassicAddress))return deny(403);
    // Guest configuration is production-only and cannot override the owner check.
    const production=env.FLY_APP_NAME==='burn-city-game';
    const guest=production?String(env.WALLET_CITY_GUEST_ACCOUNT||'').trim():'';
    const guestAllowed=guest&&!two.includes(guest)&&isClassicAddress(guest)&&session.acct===guest;
    const additional=production?String(env.WALLET_CITY_ADDITIONAL_GUEST_ACCOUNTS||'').trim():'';
    const extra=additional&&additional.length<=320?additional.split(',').map(a=>a.trim()):[];
    const extraAllowed=extra.length<=8&&new Set(extra).size===extra.length&&
      extra.every(a=>isClassicAddress(a)&&!two.includes(a)&&a!==guest)&&extra.includes(session.acct);
    if (!two.includes(session.acct)&&!guestAllowed&&!extraAllowed) return deny(403);
    try {
      if(url.pathname==='/api/wallet-city/district-ranks'){
        const report=live.read(readSnapshot(env,dir));
        void Promise.resolve().then(()=>districtRanks(url.searchParams.get('market'),report,ecoRanks,holders))
          .then(([status,value])=>json(res,status,value),()=>json(res,503,{error:'district_rank_unavailable'}));
        return true;
      }
      if(url.pathname==='/api/wallet-city/eco-ranks'){
        void Promise.resolve().then(()=>ecoRanks(url.searchParams)).then(([status,value])=>json(res,status,value),()=>json(res,503,{error:'eco_rank_unavailable'}));
        return true;
      }
      if(url.pathname==='/api/wallet-city/top'){
        void Promise.resolve().then(()=>top(url.searchParams)).then(([status,value])=>json(res,status,value),()=>json(res,503,{error:'top_unavailable'}));
        return true;
      }
      if(url.pathname==='/api/wallet-city/pool-holders'){
        const report=live.read(readSnapshot(env,dir));
        void Promise.resolve().then(()=>poolHolders(url.searchParams.get('pool'),report))
          .then(([status,value])=>json(res,status,value),()=>json(res,503,{error:'lp_unavailable'}));
        return true;
      }
      if(url.pathname==='/api/wallet-city/pnl'){
        const market=url.searchParams.get('chain_market');
        const scope=market===null?undefined:{market,report:live.read(readSnapshot(env,dir))};
        void Promise.resolve().then(()=>pnl(url.searchParams.get('wallet'),session.acct,scope))
          .then(([status,value])=>json(res,status,value),()=>json(res,503,{error:'pnl_unavailable'}));
        return true;
      }
      if(url.pathname.endsWith('/holders')){
        const params=url.searchParams;
        const pageReader=params.get('view')==='actors'?chickenPage:params.get('view')==='exchanges'?exchangePage:null;
        const report=pageReader?live.read(readSnapshot(env,dir)):null;
        const [status,body]=pageReader?pageReader(report?.chicken_activity,params,report?.markets?.CHICKEN):holders.read(params);
        json(res,status,body);return true;
      }
      const report=live.read(readSnapshot(env,dir));
      if(!report)return hide();
      const catalog=holders.markets();
      const {chicken_activity:activity,...reportBody}=report;
      const exchanges=Object.fromEntries(Object.entries(EXCHANGES).filter(([key])=>report.edges.some(e=>e.source===key||e.destination===key)||
        (Array.isArray(report.xrp_trails)&&report.xrp_trails.some(t=>Array.isArray(t?.hops)&&t.hops.some(h=>h?.to===key)))));
      for(const e of activity?.deposits||[])if(Object.hasOwn(EXCHANGES,e.to))exchanges[e.to]=EXCHANGES[e.to];
      const launchRankCatalog=url.pathname.endsWith('/report')&&rankCatalog.district_rank_markets?{district_rank_launches:Launchpad.walletRankLaunches().slice(0,256)}:{};
      json(res,200,url.pathname.endsWith('/access')?{allowed:true}:{...reportBody,...rankCatalog,...launchRankCatalog,...(activity&&{chicken_activity_available:true}),...(catalog.length&&{holder_markets:catalog,community_markets:COMMUNITY,primary_markets:priorityKeys(approvedExtras(env,MARKET_ASSETS))}),...(Object.keys(exchanges).length&&{exchanges})});
      return true;
    } catch { return hide(); }
  };
}
module.exports={createWalletCity};
