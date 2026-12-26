import assert from 'node:assert/strict';
import {eventTimeLabel,EVENT_TIME_UNKNOWN} from './event-time.mjs';
const ms=Date.UTC(2024,10,5,18,46,30),date=new Date(ms);
const expected=date.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
assert.equal(eventTimeLabel(ms),expected);
assert.equal(eventTimeLabel(date),expected);
assert.equal(eventTimeLabel(0),new Date(0).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'}));
assert.equal(date.getTime(),ms);
for(const value of [undefined,null,NaN,Infinity,-Infinity,Number.MAX_VALUE,new Date(NaN),'2024-11-05T18:46:30Z',String(ms),'not-a-time',false,true,{},[]]){
  assert.equal(eventTimeLabel(value),EVENT_TIME_UNKNOWN,String(value));
}
assert.equal(eventTimeLabel({getTime:()=>ms,toLocaleTimeString:()=>expected}),EVENT_TIME_UNKNOWN);
console.log('Client event timestamp labels: real Date, relay epoch ms, missing and malformed passed.');
