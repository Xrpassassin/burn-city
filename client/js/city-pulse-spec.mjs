// Opt-in fictional game loaner. Not a purchase or persistent entitlement.
export const CITY_PULSE=Object.freeze({id:'city-pulse',label:'Pulse sidearm',range:8,damage:12,capacity:6,reserve:12,reloadMs:1400,shotMs:600});
// Separate fictional energy loaner, using the same existing city contest rules and its own smaller fictional charge pool.
export const CITY_LANCER=Object.freeze({...CITY_PULSE,id:'city-vorr-lancer',label:'Vorr Lancer',capacity:4,reserve:8});
