// Pure logic for Burn City's Destiny-inspired "Ember Ghost" companion and Transmat Portal cinematics.
// Kept Three.js-free so it can be unit-tested cleanly in Node.

export const TRANSMAT_DURATION_MS = 1050;
export const TRANSMAT_DROP_DURATION_MS = 980;
export const TRANSMAT_REDUCED_MS = 180;
export const WAYPOINT_ARRIVAL_RADIUS = 16;

export function easeInOutCubic(t) {
  const u = Math.max(0, Math.min(1, Number(t) || 0));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeOutExpo(t) {
  const u = Math.max(0, Math.min(1, Number(t) || 0));
  return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export const STATIC_LANDMARKS = Object.freeze([
  {
    id: 'plaza',
    name: 'XRP Core Plaza',
    short: 'Plaza',
    category: 'district',
    x: 0,
    z: 0,
    radius: 58,
    summary: 'Central civic plaza anchored by the XRP monolith and glowing AMM bridges.',
    tip: 'Great launch point — every major AMM stream radiates outward from here.',
  },
  {
    id: 'burn',
    name: 'BURN Tower',
    short: 'BURN Tower',
    category: 'tower',
    token: 'BURN',
    x: 78,
    z: -42,
    radius: 48,
    summary: 'The flagship inferno tower — live XRPL burns erupt in flame along its spire.',
    tip: 'Step up to the base to feel the heat or launch your drone to circle the crown.',
  },
  {
    id: 'imm',
    name: 'IMM Ice Spire',
    short: 'IMM Spire',
    category: 'tower',
    token: 'IMM',
    x: -82,
    z: -38,
    radius: 48,
    summary: 'Cryo-blue monument of the IMM token, locked in the BURN ecosystem stack.',
    tip: 'Check the blue AMM liquidity streams linking IMM straight back to BURN and XRP.',
  },
  {
    id: 'estates',
    name: 'Estates Island',
    short: 'Estates',
    category: 'landmark',
    x: 215,
    z: 180,
    radius: 75,
    summary: 'Lakeside luxury estates and custom waterfront properties.',
    tip: 'Cross the bridge or browse properties from the Estates link in the top bar.',
  },
  {
    id: 'airport',
    name: 'BURN Air Terminal',
    short: 'Airport',
    category: 'landmark',
    x: 0,
    z: -450,
    radius: 95,
    summary: 'Northern international terminal — home to BURN Air 1 scenic flights and orbital pads.',
    tip: 'Follow the northern avenue straight to the forecourt and orbital launch pad.',
  },
  {
    id: 'beach',
    name: 'Ember Beach & Pier',
    short: 'Beach',
    category: 'landmark',
    x: -245,
    z: 215,
    radius: 85,
    summary: 'Coastal boardwalk, fishing pier, and open water for boat runs.',
    tip: 'Cast a line off the pier or take a boat out across the bay.',
  },
  {
    id: 'undercroft',
    name: 'The Undercroft Gate',
    short: 'Undercroft',
    category: 'activity',
    x: -115,
    z: 120,
    radius: 45,
    summary: 'Subterranean dungeon descent beneath Burn City.',
    tip: 'Approach the gate in Explore mode and press E to descend.',
  },
  {
    id: 'golf',
    name: 'Ember Links Golf',
    short: 'Ember Links',
    category: 'activity',
    x: 260,
    z: -195,
    radius: 85,
    summary: 'Playable golf with courses and club selection.',
    tip: 'Open Movement & Games to tee off.',
  },
  {
    id: 'homefront',
    name: 'Homefront Survival',
    short: 'Homefront',
    category: 'activity',
    x: -210,
    z: -210,
    radius: 70,
    summary: 'Zombie Survival expedition reached through the airport.',
    tip: 'Visit the Zombie Extermination Flight kiosk when it is available, or use the Homefront entry in Movement & Games.',
  },
]);

/**
 * Resolve live landmark coordinates from the running Burn City scene (token towers, estate island,
 * undercroft gate, airport forecourt) with static fallbacks so beacons always land on real geometry.
 */
export function resolveGhostLandmarks(env = {}) {
  const nodes=env.nodes||{},estate=env.estate,fish=env.fish,airport=env.airport;
  const finite=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
  const actualSpot=()=>{try{return typeof env.undercroft?.spot==='function'&&env.undercroft.ready?env.undercroft.spot():null;}catch{return null;}};
  const dock=fish?.dock;
  const beach=dock?.base&&dock?.dir?{x:dock.base.x+dock.dir.x*16,z:dock.base.z+dock.dir.z*16}:null;
  const anchors={plaza:nodes.XRP?.pos,burn:nodes.BURN?.pos,imm:nodes.IMM?.pos,estates:estate?.bridgeStart||estate?.islandEntrance,undercroft:actualSpot(),beach,airport:airport?.ready?airport.citizenPosts?.west:null,homefront:env.homefrontGate,golf:null};
  return STATIC_LANDMARKS.map(lm=>{
    const p=anchors[lm.id],navigable=finite(p);
    return {...lm,x:navigable?p.x:null,z:navigable?p.z:null,navigable};
  });
}

export function distanceXZ(a, b) {
  if (!a || !b) return Infinity;
  return Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0));
}

export function findNearestLandmark(pos, landmarks = STATIC_LANDMARKS) {
  if (!pos || !landmarks.length) return { landmark: null, distance: Infinity, zoneName: 'Burn City' };
  let best = null;
  let bestD = Infinity;
  for (const lm of landmarks) {
    if(lm.navigable===false||!Number.isFinite(lm.x)||!Number.isFinite(lm.z))continue;
    const d = distanceXZ(pos, lm);
    if (d < bestD) {
      bestD = d;
      best = lm;
    }
  }
  if(!best)return {landmark:null,distance:Infinity,zoneName:'Burn City'};
  const inside = bestD <= (best.radius || 60);
  return {
    landmark: best,
    distance: Math.round(bestD),
    inside,
    zoneName: inside ? best.name : `Near ${best.name}`,
  };
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '—';
  const m = Math.max(0, Math.round(meters));
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
}

export function ghostContextLine({ mode = 'explore', nearest, waypoint, waypointDist, district = '', memory = null, now = Date.now() } = {}) {
  if (waypoint && Number.isFinite(waypointDist)) {
    if (waypointDist <= WAYPOINT_ARRIVAL_RADIUS) {
      return `Arrived at ${waypoint.name}. ${waypoint.tip || 'Telemetry looks clear.'}`;
    }
    const modeHint = mode === 'fly'
      ? 'Keep your altitude steady — beacon locked ahead.'
      : 'Follow the golden light pillar, or transmat to Drone to get there fast.';
    return `Waypoint locked: ${waypoint.name} (${formatDistance(waypointDist)}). ${modeHint}`;
  }
  if (mode === 'fly') {
    const spot = nearest?.landmark?.name || 'the skyline';
    return `Aerial drone online over ${spot}. Every tower height maps live XRPL market cap — say the word to transmat back down.`;
  }
  if (mode === 'orbit') {
    return 'Orbital overview active. Drop into Explore to walk the streets with me, or transmat straight into Drone flight.';
  }
  const recent = memory?.recentNotable?.(now);
  if (mode === 'explore' && recent && recent.kind === 'takedown') {
    return `Easy — the citizens near ${recent.place} still remember that scuffle. Ready to set a waypoint or transmat out.`;
  }
  if (district) {
    const habit = memory?.getHabit?.();
    const habitNote = habit === 'flyer' ? ' Ready for another aerial run whenever you are.' : habit === 'explorer' ? ' You know these streets well.' : ' Ready to set a waypoint or open a transmat portal to Drone.';
    return `Eyes up, Firekeeper. You're in the ${district} District.${habitNote}`;
  }
  if (nearest?.landmark) {
    if (nearest.inside) {
      return `Eyes up — we're right at ${nearest.landmark.name}. ${nearest.landmark.tip}`;
    }
    return `Scanning the grid. ${nearest.landmark.name} is ${formatDistance(nearest.distance)} out. Want a beacon or an aerial transmat?`;
  }
  return 'Ember Ghost online. Point the way — I can lock a 3D beacon to any district or open a transmat portal to Drone flight.';
}

export function ghostOfflineReply(question, context = {}) {
  const q = String(question || '').trim().toLowerCase();
  const { nearest, mode = 'explore', landmarks = STATIC_LANDMARKS, memory = null, now = Date.now() } = context;
  if (/\b(drop it|stop (mentioning|bringing up|pushing)|leave undercroft|no undercroft|not interested in (the )?undercroft|forget (the )?undercroft)\b/.test(q)) {
    memory?.dismissCuriosity?.();
    return { text: "Copy that — dropping the Undercroft thread for good. I'll stick strictly to where you want to go." };
  }
  if (/\b(what do you remember|my memory|my stats|my habits|where have i been)\b/.test(q)) {
    const snap = memory?.getSnapshot?.();
    if (!snap) return { text: 'Local telemetry is clear — walk the city or launch a drone and I will remember your favorite haunts.' };
    const visitedIds = Object.keys(snap.visits || {});
    const flights = snap.transmats?.toDrone || 0;
    const habit = memory.getHabit();
    const habitText = habit === 'flyer' ? 'You are definitely an aerial scout.' : habit === 'explorer' ? 'You likeboots-on-the-ground exploring.'.replace('likeboots', 'like boots') : 'We are just getting warmed up.';
    return { text: `Telemetry log: ${visitedIds.length} landmark${visitedIds.length === 1 ? '' : 's'} logged, ${flights} drone transmat${flights === 1 ? '' : 's'}. ${habitText}` };
  }
  if (/\b(guide me|where should i go|suggest|recommend|next stop|what next)\b/.test(q)) {
    const pick = memory?.suggestNextLandmark?.(landmarks, nearest?.landmark?.id || '', now);
    if (pick?.landmark) {
      const text = pick.curious
        ? `I keep picking up a faint signal beneath ${pick.landmark.name} — might be worth a look if you're curious (just say "drop it" if you'd rather skip it).`
        : `How about ${pick.landmark.name}? ${pick.landmark.tip}`;
      return { text, suggestWaypoint: pick.landmark.id };
    }
  }
  if (!q) return ghostContextLine(context);

  if (/\b(chicken|chickens|flock|roost|kyc3)\b/.test(q)){
    return {text:'The Roost has the chicken shop and your owned flock. Ask me to buy a chicken or upgrade my chicken to open the right screen. Review the actual BLACK or KYC3 price there; free practice is also available.'};
  }
  const route=id=>landmarks.some(l=>l.id===id&&l.navigable!==false&&Number.isFinite(l.x)&&Number.isFinite(l.z))?{suggestWaypoint:id}:{};
  if (/\b(amm|liquidity|pool|locked|market cap|ledger|xrpl|token supply)\b/.test(q)&&!/\b(where|take me|navigate|waypoint|beacon)\b/.test(q)){
    return {text:'Tower sizes reflect XRPL market data; glowing rails represent AMM liquidity. Gold accents identify verified locked liquidity. Inspect a tower or rail for current figures.'};
  }
  // Token names are words, not accidental matches inside unrelated questions.
  for(const lm of landmarks){
    const tokens=[lm.id,lm.short.toLowerCase(),lm.name.toLowerCase()];
    if(tokens.some(tok=>tok&&q.split(/[^a-z0-9-]+/).includes(tok)||tok.includes(' ')&&q.includes(tok))){
      return {text:lm.navigable===false&&lm.id==='golf'?'Ember Links: open Movement & Games to launch the playable golf course. No street beacon is available.':`${lm.name}: ${lm.summary} ${lm.tip}`,...route(lm.id)};
    }
  }

  if (/\b(drone|fly|flight|portal|transmat|sky|air)\b/.test(q)) {
    return {
      text: mode === 'fly'
        ? 'Your drone is already airborne. Tap Return to Ground anytime and I will open a transmat landing ring beneath you.'
        : 'Hit Launch Drone and I will open a transmat portal right under your boots to lift you into aerial flight.',
      suggestAction: mode === 'fly' ? 'explore' : 'fly',
    };
  }
  if (/\b(tower|height|bridge|amm|pool|lock|gold|flame|fire|burn|xrpl|ledger)\b/.test(q)) {
    return {
      text: 'Every tower is a live XRPL token: height scales with market cap, footprint scales with TVL, flames mark real burns, and glowing bridges are AMM liquidity pools with golden cores for permanently locked LP.',
    };
  }
  if (/\b(estate|house|home|island|buy|property|xaman)\b/.test(q)) {
    return {
      text: 'Estates Island sits across the lake. Follow the bridge entrance, preview homes, or open Estates from the top bar.',
      ...route('estates'),
    };
  }
  if (/\b(golf|links|tee|drive)\b/.test(q)) {
    return {
      text: 'Open Movement & Games to launch Ember Links Golf. I will only mark courses with a verified city entrance.',
      ...route('golf'),
    };
  }
  if (/\b(fish|fishing|pier|boat|water|ocean|bay)\b/.test(q)) {
    return {
      text: 'Ember Beach & Pier has fishing and boat access. The beacon marks the actual fishing dock approach when available.',
      ...route('beach'),
    };
  }
  if (/\b(who are you|what are you|ghost|name|hello|hi|hey)\b/.test(q)) {
    return {
      text: "I'm your Ember Ghost — part scout, part navigator, part transmat rig. Ask about any district, lock a beacon, or open a portal into Drone flight.",
    };
  }
  const nearName = nearest?.landmark?.name || 'XRP Core Plaza';
  return {
    text: `Grid telemetry is green near ${nearName}. Try asking about BURN Tower, AMM bridges, Estates Island, Airport, Undercroft, or say "launch drone" for a transmat.`,
  };
}

/**
 * Compute smooth camera position & lookAt target during Walk <-> Drone transmat.
 * direction: 'ascend' (explore -> fly) | 'descend' (fly -> explore)
 */
export function computeTransmatPose({ direction = 'ascend', progress = 0, startCam, endCam, startLook, endLook }) {
  const t = Math.max(0, Math.min(1, Number(progress) || 0));
  const e = easeInOutCubic(t);
  // Subtle cinematic arc lift in mid-flight so the camera sweeps smoothly over the portal beam
  const arcLift = direction === 'ascend'
    ? Math.sin(t * Math.PI) * 3.2
    : Math.sin(t * Math.PI) * 2.4;
  return {
    cam: {
      x: lerp(startCam.x, endCam.x, e),
      y: lerp(startCam.y, endCam.y, e) + arcLift,
      z: lerp(startCam.z, endCam.z, e),
    },
    look: {
      x: lerp(startLook.x, endLook.x, e),
      y: lerp(startLook.y, endLook.y, e),
      z: lerp(startLook.z, endLook.z, e),
    },
    fovOffset: Math.sin(t * Math.PI) * (direction === 'ascend' ? 6.5 : 4.0),
    portalScale: t < 0.18
      ? easeOutExpo(t / 0.18)
      : t > 0.82
        ? Math.max(0, 1 - (t - 0.82) / 0.18)
        : 1,
    beamIntensity: Math.sin(t * Math.PI),
    avatarDissolve: direction === 'ascend'
      ? Math.max(0, Math.min(1, (t - 0.08) / 0.42))
      : Math.max(0, Math.min(1, 1 - (t - 0.48) / 0.42)),
  };
}

export function shouldHideGhost({
  mode = 'orbit',
  isTour = false,
  undercroftActive = false,
  burnTowerOpen = false,
  estatesInterior = false,
  estatesFlight = false,
  transmatActive = false,
} = {}) {
  if (transmatActive) return false;
  if (isTour || undercroftActive || burnTowerOpen || estatesInterior || estatesFlight) return true;
  return mode !== 'explore';
}


export const GHOST_MEMORY_KEY = 'bc_ghost_mem_v1';
const GHOST_VISIT_DEBOUNCE_MS = 60_000;
const GHOST_NUDGE_COOLDOWN_MS = 300_000;
const GHOST_WALLET_RE = /\br[1-9A-HJ-NP-Za-km-z]{24,34}\b/g;

function cleanGhostNote(raw, maxLen = 110) {
  return String(raw || '')
    .replace(GHOST_WALLET_RE, '[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function emptyGhostMem() {
  return {
    v: 1,
    visits: {},
    transmats: { toDrone: 0, toExplore: 0 },
    notable: [],
    curiosity: { target: 'undercroft', nudges: 0, dismissed: false, lastNudgeAt: 0 },
  };
}

export function createGhostMemory({ storage = null, key = GHOST_MEMORY_KEY } = {}) {
  let state = emptyGhostMem();

  function load() {
    state = emptyGhostMem();
    if (!storage) return state;
    try {
      const raw = storage.getItem(key);
      if (!raw) return state;
      const p = JSON.parse(raw);
      if (!p || p.v !== 1) return state;
      if (p.visits && typeof p.visits === 'object') {
        for (const [id, v] of Object.entries(p.visits)) {
          if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
          if (v && typeof v === 'object') {
            state.visits[id] = {
              count: Math.max(0, Math.floor(Number(v.count) || 0)),
              lastAt: Number.isFinite(v.lastAt) ? v.lastAt : 0,
            };
          }
        }
      }
      if (p.transmats && typeof p.transmats === 'object') {
        state.transmats.toDrone = Math.max(0, Math.floor(Number(p.transmats.toDrone) || 0));
        state.transmats.toExplore = Math.max(0, Math.floor(Number(p.transmats.toExplore) || 0));
      }
      if (Array.isArray(p.notable)) {
        state.notable = p.notable
          .filter((n) => n && typeof n === 'object' && typeof n.summary === 'string')
          .slice(-6)
          .map((n) => ({
            kind: String(n.kind || 'event').slice(0, 24),
            place: cleanGhostNote(n.place || 'the plaza', 40),
            summary: cleanGhostNote(n.summary, 110),
            at: Number.isFinite(n.at) ? n.at : 0,
          }));
      }
      if (p.curiosity && typeof p.curiosity === 'object') {
        state.curiosity = {
          target: 'undercroft',
          nudges: Math.max(0, Math.floor(Number(p.curiosity.nudges) || 0)),
          dismissed: !!p.curiosity.dismissed,
          lastNudgeAt: Number.isFinite(p.curiosity.lastNudgeAt) ? p.curiosity.lastNudgeAt : 0,
        };
      }
    } catch {
      state = emptyGhostMem();
    }
    return state;
  }

  function save() {
    if (!storage) return false;
    try {
      storage.setItem(key, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function recordVisit(landmarkId, now = Date.now(), { force = false } = {}) {
    const id = String(landmarkId || '').trim();
    if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') return false;
    const prev = state.visits[id];
    if (!force && prev && now - (prev.lastAt || 0) < GHOST_VISIT_DEBOUNCE_MS) return false;
    state.visits[id] = { count: (prev?.count || 0) + 1, lastAt: now };
    save();
    return true;
  }

  function recordTransmat(direction = 'ascend', now = Date.now()) {
    if (direction === 'ascend' || direction === 'fly') state.transmats.toDrone++;
    else state.transmats.toExplore++;
    void now;
    save();
    return { ...state.transmats };
  }

  function recordNotable({ kind = 'event', place = 'the plaza', summary = '', at = Date.now() } = {}) {
    const clean = cleanGhostNote(summary, 110);
    if (!clean) return false;
    state.notable.push({
      kind: String(kind || 'event').slice(0, 24),
      place: cleanGhostNote(place, 40) || 'the plaza',
      summary: clean,
      at: Number.isFinite(at) ? at : Date.now(),
    });
    if (state.notable.length > 6) state.notable.splice(0, state.notable.length - 6);
    save();
    return true;
  }

  function getHabit() {
    const totalVisits = Object.values(state.visits).reduce((n, v) => n + (v.count || 0), 0);
    const flights = state.transmats.toDrone || 0;
    if (flights >= 3 && flights >= totalVisits) return 'flyer';
    if (totalVisits >= 3) return 'explorer';
    return 'newcomer';
  }

  function dismissCuriosity() {
    state.curiosity.dismissed = true;
    save();
    return true;
  }

  function shouldNudgeUndercroft(now = Date.now()) {
    const c = state.curiosity;
    if (c.dismissed || c.nudges >= 3) return false;
    if (c.lastNudgeAt && now - c.lastNudgeAt < GHOST_NUDGE_COOLDOWN_MS) return false;
    return true;
  }

  function suggestNextLandmark(landmarks = STATIC_LANDMARKS, currentId = '', now = Date.now()) {
    const navigable = landmarks.filter(
      (l) => l && l.id !== currentId && l.navigable !== false && Number.isFinite(l.x) && Number.isFinite(l.z)
    );
    if (!navigable.length) return null;
    const undercroft = navigable.find((l) => l.id === 'undercroft');
    if (undercroft && shouldNudgeUndercroft(now)) {
      state.curiosity.nudges++;
      state.curiosity.lastNudgeAt = now;
      save();
      return { landmark: undercroft, curious: true };
    }
    const sorted = [...navigable].sort((a, b) => (state.visits[a.id]?.count || 0) - (state.visits[b.id]?.count || 0));
    return { landmark: sorted[0], curious: false };
  }

  function recentNotable(now = Date.now(), maxAgeMs = 30 * 60_000) {
    for (let i = state.notable.length - 1; i >= 0; i--) {
      if (now - (state.notable[i].at || 0) <= maxAgeMs) return state.notable[i];
    }
    return null;
  }

  function getSnapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  load();

  return {
    get state() { return state; },
    load,
    save,
    recordVisit,
    recordTransmat,
    recordNotable,
    getHabit,
    dismissCuriosity,
    shouldNudgeUndercroft,
    suggestNextLandmark,
    recentNotable,
    getSnapshot,
  };
}

// Local visual follower only: actual player displacement drives a gentle
// trailing hover. No input, collider, server state, or movement mutation.
export function createGhostFollower(){
  const pos={x:0,y:0,z:0},previous={x:0,y:0,z:0};
  let ready=false,heading=0,speed=0;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const result={pos,heading:0,speed:0};
  return Object.freeze({
    reset(){ready=false;speed=0;},
    step({player,yaw=0,dt=.016,time=0,open=false,reducedMotion=false}={}){
      if(!player||![player.x,player.y,player.z,yaw,dt,time].every(Number.isFinite)){ready=false;return null;}
      const step=clamp(dt,.001,.06),dx=player.x-previous.x,dz=player.z-previous.z,dy=player.y-previous.y;
      const displacement=Math.hypot(dx,dz),jump=!ready||displacement>7.5||Math.abs(dy)>5;
      const measured=jump?0:clamp(displacement/step,0,14);
      if(jump){heading=yaw;speed=0;}
      else{
        speed+=(measured-speed)*(-Math.expm1(-7*step));
        const targetYaw=displacement>.002&&measured>.35?Math.atan2(-dx,-dz):yaw;
        const delta=Math.atan2(Math.sin(targetYaw-heading),Math.cos(targetYaw-heading));
        heading+=delta*(-Math.expm1(-(measured>.35?8:3)*step));
      }
      // Preserve the conversational pose. At rest be beside, while walking
      // trail farther behind. Gentle hover can be suppressed independently.
      const angle=open?yaw:heading,fx=-Math.sin(angle),fz=-Math.cos(angle);
      const bobX=reducedMotion?0:Math.sin(time*1.35)*.08,bobY=reducedMotion?0:Math.sin(time*2.1)*.11;
      const side=(open ? .85 : 1.18)+bobX,forward=open?1.35:-(.55+Math.min(.85,speed*.10));
      const tx=player.x-fz*side+fx*forward,tz=player.z+fx*side+fz*forward,ty=player.y+(open?1.85:1.95)+bobY;
      if(jump){pos.x=tx;pos.y=ty;pos.z=tz;ready=true;}
      else{
        const gap=Math.hypot(tx-pos.x,tz-pos.z),rate=open?10:4.8+Math.min(4.2,Math.max(0,(gap-.7)*2.1));
        const a=-Math.expm1(-rate*step);
        pos.x+=(tx-pos.x)*a;pos.y+=(ty-pos.y)*a;pos.z+=(tz-pos.z)*a;
        // Keep a body-sized visual gap on fast turns and a bounded leash.
        const ox=pos.x-player.x,oz=pos.z-player.z,d=Math.hypot(ox,oz);
        if(d<.82){const r=Math.hypot(tx-player.x,tz-player.z)||1;pos.x=player.x+(tx-player.x)*.82/r;pos.z=player.z+(tz-player.z)*.82/r;}
        else if(d>4.5){pos.x=player.x+ox*4.5/d;pos.z=player.z+oz*4.5/d;}
      }
      previous.x=player.x;previous.y=player.y;previous.z=player.z;
      result.heading=angle;result.speed=speed;
      return result;
    },
  });
}
