'use strict';
// Cached astronomical facts, not a live service. U.S. Naval Observatory, UTC:
// https://aa.usno.navy.mil/calculated/moon/phases?date=2026-11-01&format=p&nump=56&submit=Get+Data
const FULL = Object.freeze([
 '2026-12-24T01:28Z',
 '2027-01-22T12:17Z','2027-02-20T23:23Z','2027-03-22T10:44Z','2027-04-20T22:27Z',
 '2027-05-20T10:59Z','2027-06-19T00:44Z','2027-07-18T15:45Z','2027-08-17T07:29Z',
 '2027-09-15T23:03Z','2027-10-15T13:47Z','2027-11-14T03:26Z','2027-12-13T16:09Z',
].map(v=>Date.parse(v)));
const HOURS_24=86400000;
// The window is a game design choice. Its status stays fixed across a match.
const hasSignal = time => Number.isFinite(time) && FULL.some(p=>time>=p-HOURS_24&&time<p+HOURS_24);
const init = (room,now) => { room.moonRelay=room.M?.MOON_RELAY&&!room.ranked&&!room.daily?{step:0,live:hasSignal(now),last:-Infinity}:null; };
function use(room, player, ev, at, now) {
 const state=room.moonRelay, points=room.M?.MOON_RELAY;
 if(!state||!points||!room.power||!player.alive||player.down||!Number.isFinite(now)) return false;
 const zone=at(player.x,player.z,player.lv||0);
 if(Math.abs(player.y||0)>=1.1) return false;
 const near = p => zone===p.zone && ((room.open >> p.zone)&1) && Math.hypot(player.x-p.x,player.z-p.z)<=2;
 const relay = near(points.console), pad = near(points.pad);
 if((!relay&&!pad)||(pad&&state.step===0)) return false;
 if(now-state.last<2500) return true;
 state.last=now;
 if(relay) state.step=Math.max(1,state.step); else state.step=2;
 ev.push({e:'moon_relay',pad,live:state.live,by:player.id});
 return true;
}
module.exports={hasSignal,init,use};
