'use strict';
// Read-only geography audit from exact server-published data. Not imported by
// city presence or any NPC action handler; future admission must not accept
// client-submitted node, collider, quality, or occupancy reports.
const {createHash}=require('node:crypto');
const Eco=require('./eco');
const Launchpad=require('./launchpad');
const {buildBeachCityInvariants}=require('../client/js/beach-city-invariants.mjs');
function publishedBeachInvariants(room){
 if(room!=='xrpl')return null;
 const partial=buildBeachCityInvariants(Eco.publishedLayoutSnapshot(),Launchpad.publishedLayoutSnapshot(),{room});
 if(!partial)return null;
 return {...partial,invariantDigest:createHash('sha256').update(JSON.stringify(partial)).digest('hex')};
}
module.exports={publishedBeachInvariants};
