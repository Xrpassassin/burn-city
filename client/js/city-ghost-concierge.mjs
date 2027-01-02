// A small local command catalog, not a transaction or arbitrary tool runner.
// The ask path only proposes one named UI action. Confirm separately, using
// the existing live destination/shop handlers and their own access gates.
const rows=[
 ['estates','Browse Estates','Open the property catalog. Choose a home and review its actual price and wallet checkout there.'],
 ['estates-visit','Travel to Estates bridge','I can take you to the city-side bridge entrance. Walk through the existing Estates gate to enter.'],
 ['airport','Travel to the airport','I can take you to the airport forecourt. Choose a flight or explore when you arrive.'],
 ['chicken-buy','Visit chicken shop','I can take you to the Roost and open the Buy Chicken tab. You choose the bird and confirm payment yourself.'],
 ['chicken-upgrade','Open chicken upgrades','I can take you to the Roost and open your flock. Select your chicken and review its skill upgrades there.'],
 ['pirate-roost','Travel to the Roost','I can take you to the existing Roost arrival on the pirate ship.'],
 ['chicken-run','Travel to Chicken Run','I can take you to the existing waterfront race entrance.'],
 ['fishing','Travel to fishing dock','I can take you to the actual dock. Cast your line when you arrive.'],
 ['boat','Travel to boat dock','I can take you to the boat dock. You can board a boat when you arrive.'],
 ['emberbar','Travel to Ember Bar','I can take you to the actual Ember Bar entrance.'],
 ['undercroft','Travel to Undercroft','I can take you to the stair entrance. You choose whether to enter.'],
 ['golf','Open golf practice','I can open the existing golf practice. No purchase is started.'],
 ['homefront','Open Homefront travel','I can take you to the airport departure prompt. You decide whether to board.'],
 ['games','Open destinations','I can open the real Movement & Games directory, with your available activities.'],
];
const catalog=Object.freeze(Object.fromEntries(rows.map(([id,label,text])=>[id,Object.freeze({id,label,text})])));
export function ghostConciergeAction(id){return typeof id==='string'&&Object.hasOwn(catalog,id)?catalog[id]:null;}
const normalize=q=>typeof q==='string'&&q.length<=160?q.toLowerCase().replace(/[’']/g,"'").replace(/[^a-z0-9' -]/g,' ').replace(/\s+/g,' ').trim():'';
export function ghostConciergeIntent(question){
 const q=normalize(question);if(!q)return null;
 // Information, negation, quoted instructions, or compound commands must
 // never be treated as an affirmative request to perform actions.
 if(/\b(?:don't|dont|not|never|without|cancel|stop|how|why|what|where|when|price|cost|explain|tell me|instead|or|and|then)\b/.test(q))return null;
 const cmd=/^(?:(?:hey |ok |okay )?(?:ghost |ember ghost )?(?:please )?)(?:(?:can|could|would|will) you |i (?:want|would like) to |let me )?(?:please )?/;
 const s=q.replace(cmd,'').replace(/\s+please$/,'');
 const buy=/^(?:buy|purchase|get|shop for|browse|show me|open)\b/;
 const upgrade=/^(?:upgrade|train|improve|level up|open|show me|view|manage)\b/;
 const trip=/^(?:take me to|bring me to|travel to|transmat to|warp me to|warp to|teleport me to|teleport to|fast travel to|go to|visit|lead me to|navigate to|guide me to|open|play|start|launch)\s+/;
 if(upgrade.test(s)&&/\b(chicken|chickens|flock)\b/.test(s)&&/\b(upgrade|upgrades|train|training|skill|skills|improve|level|manage|flock)\b/.test(s))return catalog['chicken-upgrade'];
 if(buy.test(s)&&/\b(chicken|chickens|roost)\b/.test(s)&&!/\b(race|run|academy|exhibition)\b/.test(s))return catalog['chicken-buy'];
 if(buy.test(s)&&/\b(estate|estates|property|properties|house|home|apartment|mansion|trailer)\b/.test(s))return catalog.estates;
 if(!trip.test(s))return null;
 const dest=s.replace(trip,'').replace(/^(?:the|a|my)\s+/,'');
 const aliases={
  'estates-visit':/^(?:estate|estates|estates island|estates bridge|london bridge)$/,
  estates:/^(?:property catalog|properties|estate shop)$/,
  airport:/^(?:airport|burn air terminal|air terminal|airport forecourt)$/,
  'chicken-buy':/^(?:chicken shop|buy chicken|roost shop)$/,
  'chicken-upgrade':/^(?:chicken upgrades|flock|my flock)$/,
  'pirate-roost':/^(?:roost|pirate roost|pirate ship|pirate barge)$/,
  'chicken-run':/^(?:chicken run|chicken race|chicken races|race track)$/,
  fishing:/^(?:fish|fishing|fishing dock|fishing pier|beach|ember beach|pier)$/,
  boat:/^(?:boat|boats|boat dock|boat rentals|marina)$/,
  emberbar:/^(?:ember bar|bar)$/,
  undercroft:/^(?:undercroft|undercroft gate)$/,
  golf:/^(?:golf|golf practice|ember links|golf course)$/,
  homefront:/^(?:homefront|homefront survival|zombie extermination flight)$/,
  games:/^(?:games|destinations|movement and games|arcade|pixel arcade|chicken academy|ember mine|mine|space|space rpg|rpg|vael ithren|far wake|infamous|wilds)$/,
 };
 for(const [id,re] of Object.entries(aliases))if(re.test(dest))return catalog[id];
 return null;
}
