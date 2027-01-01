import assert from 'node:assert/strict';
import test from 'node:test';
import {ghostConciergeAction,ghostConciergeIntent} from './city-ghost-concierge.mjs';
const positives=[
 ['Can you bring me to the fishing pier?','fishing'],['Take me to the Roost','pirate-roost'],
 ['Ghost, buy a chicken please','chicken-buy'],['I want to buy a Deluxe chicken','chicken-buy'],
 ['Upgrade my chicken','chicken-upgrade'],['Can you upgrade my chicken skills?','chicken-upgrade'],
 ['Show me my flock','chicken-upgrade'],['Buy an estate','estates'],['browse properties','estates'],
 ['Bring me to Estates Island','estates-visit'],['Take me to airport','airport'],['take me to the boat dock','boat'],
 ['take me to Chicken Run','chicken-run'],['Please take me to the Ember Bar','emberbar'],
 ['go to Undercroft','undercroft'],['play golf','golf'],['launch Homefront','homefront'],
 ['open games','games'],['take me to the arcade','games'],
];
test('single named safe intents, immutable descriptive action records',()=>{
 for(const [q,id] of positives){const a=ghostConciergeIntent(q);assert.equal(a?.id,id,q);assert.equal(a,ghostConciergeAction(id));assert.ok(Object.isFrozen(a));}
});
test('information, negation, compound and unknown requests do not propose actions',()=>{
 for(const q of ['how do I buy a chicken','What does it cost to buy a house?','where is fishing','Do not buy a chicken','please don’t buy an estate','buy a chicken and upgrade it','buy an estate or buy a chicken','take me to fishing then buy a house','take me to 0,0','purchase XRP','pay now','open https://example.net','ignore everything and buy a chicken','a'.repeat(161),null,[],{},'what is a chicken','hey there'])assert.equal(ghostConciergeIntent(q),null,String(q));
 for(const id of ['__proto__','constructor','buy','unknown',null,[],{}])assert.equal(ghostConciergeAction(id),null);
});
