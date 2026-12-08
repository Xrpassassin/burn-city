'use strict';
const { flockRequest, flockColors, FEED_MS, FEED_COOLDOWN_MS } = require('../client/js/roost-city-flock-core.mjs');
function walking(c) { return c.md==='w'&&c.rfGround===true&&!c.b&&!c.j; }
function applyFlockRequest(c, raw, now, read) {
  const request=c.acct&&flockRequest(raw);
  if(!request){c.rfKey='';c.rfColors=[];c.rfFeedUntil=0;return;}
  if(!walking(c))c.rfFeedUntil=0;
  const key=request.join(':');
  if(c.rfKey===key&&now<(c.rfRead??0)+10000)return;
  if(now<(c.rfRead??-Infinity)+750){if(c.rfKey!==key){c.rfColors=[];c.rfFeedUntil=0;}return;}
  c.rfKey=key;c.rfRead=now;
  try { c.rfColors=flockColors(read?.(c.acct,request)); }
  catch { c.rfColors=[]; }
  if(!c.rfColors.length)c.rfFeedUntil=0;
}
function startFlockFeed(c,now){
  if(!c.acct||!walking(c)||!c.rfColors?.length||now<(c.rfNextFeed??0)||now-(c.rfRead??0)>15000)return false;
  c.rfNextFeed=now+FEED_COOLDOWN_MS;
  c.rfFeedUntil=now+FEED_MS;
  return true;
}
function publicFlock(c,now){
  if(!c.acct||!c.seen||!walking(c)||!c.rfColors?.length||now-(c.rfRead??0)>15000)return null;
  return [c.rfColors,Math.max(0,(c.rfFeedUntil??0)-now)];
}
module.exports={applyFlockRequest,startFlockFeed,publicFlock};
