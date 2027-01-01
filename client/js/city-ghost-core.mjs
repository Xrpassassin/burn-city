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

export function ghostContextLine({ mode = 'explore', nearest, waypoint, waypointDist, district = '' } = {}) {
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
  if (district) {
    return `Eyes up, Firekeeper. You're in the ${district} District. Ready to set a waypoint or open a transmat portal to Drone.`;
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
  const { nearest, mode = 'explore', landmarks = STATIC_LANDMARKS } = context;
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
