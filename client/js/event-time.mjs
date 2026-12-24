// Client event time labels: direct LiveFeed uses Date, city AMM relay uses
// epoch milliseconds. Missing/unrepresentable input is not a current time.
export const EVENT_TIME_UNKNOWN='Time unknown';
export function eventTimeLabel(value){
  const d=typeof value==='number'&&Number.isFinite(value)?new Date(value):value;
  try{
    if(!Number.isFinite(Date.prototype.getTime.call(d)))return EVENT_TIME_UNKNOWN;
    return Date.prototype.toLocaleTimeString.call(d,[],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  }catch{return EVENT_TIME_UNKNOWN}
}
