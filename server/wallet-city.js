'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createRefresh}=require('./wallet-city-refresh');
const { gunzipSync } = require('node:zlib');
const MAX_BYTES = 128 * 1024;
const MISSING = Object.freeze({error:'not_found'});
const API = new Set(['/api/wallet-city/access','/api/wallet-city/report']);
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
  if (!keys.length || keys.length>12 || report.edges.length>500) return null;
  if (keys.some(k=>!Array.isArray(report.markets[k]?.leaders))) return null;
  return report;
}
function createWalletCity({ env=process.env, dir, verifyToken, isClassicAddress=address=>classic.test(address) }) {
  const live=createRefresh({env,dir,getSeed:()=>readSnapshot(env,dir)});
  return function handle(req,res,url,json) {
    if (!API.has(url.pathname)) return false;
    const hide=()=>{ json(res,404,MISSING); return true; };
    if(req.method!=='GET')return hide();
    const two=String(env.WALLET_CITY_ALLOWED_ACCOUNTS||'').split(',').map(a=>a.trim());
    if(two.length!==2 || two[0]===two[1] || !two.every(isClassicAddress))return hide();
    const raw=/^Bearer ([A-Za-z0-9_-]{1,1600}\.[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'');
    if (!raw) return hide();
    let session;
    try { session=verifyToken(raw[1]); } catch { return hide(); }
    // An optional single guest never changes or repairs the two-owner allowlist.
    // The guest slot exists only on the canonical BURN City deployment.
    const guest=env.FLY_APP_NAME==='burn-city-game'?String(env.WALLET_CITY_GUEST_ACCOUNT||'').trim():'';
    const guestAllowed=guest&&!two.includes(guest)&&isClassicAddress(guest)&&session?.acct===guest;
    if (!session?.acct || (!two.includes(session.acct)&&!guestAllowed)) return hide();
    try {
      const report=live.read(readSnapshot(env,dir));
      if(!report)return hide();
      json(res,200,url.pathname.endsWith('/access')?{allowed:true}:report);
      return true;
    } catch { return hide(); }
  };
}
module.exports={createWalletCity};
