// Burn City service worker.
// - vendor/ (three.js r160, version-pinned) and icons: cache-first.
// - Everything else on our origin (HTML, app code, data.js, data/*.json): NETWORK-FIRST,
//   cache only used when offline -> nightly data refresh and new code always win when online.
// - Live feed (wss://) and GoatCounter are never touched by the SW.
<<<<<<< HEAD
const VERSION = 'bc-v383-wallet-city-menu-drone';
=======
const VERSION = 'bc-v384-city-conversation-traffic';
>>>>>>> origin/main
const SHELL = `${VERSION}-shell`, RUNTIME = `${VERSION}-runtime`;
const PRECACHE = ['js/city-blimp.mjs', 'js/npc-shared-sync.mjs', 'js/npc-chat.mjs', 'js/npc-suggestions.mjs', 'js/npc-suggestions-ui.mjs', 'js/npc-life-core.mjs', 'js/npc-navigation.mjs', 'js/npc-life.mjs', 'js/npc-life-adapters.mjs', 'js/npc-city-routines.mjs', 'vendor/yuka/build/yuka.module.js', 'js/estate-ownership-ui.mjs', 'estate-properties.html', 'estate-theme.css', 'estate-buyer-preview.js', 'js/estate-portfolio-ui.mjs', 'js/estate-reward-scenario.mjs', 'js/estates-directory.mjs', 'js/estates-panel-layout.mjs', 'js/estates-walking-guidance.mjs', 'js/estate-prestige-ui.mjs', 'js/estate-tycoon-ui.mjs', 'js/estates-tycoon-decor.mjs', 'js/estates-upgrade-models.mjs', 'js/estates-tycoon-architecture.mjs', 'js/estates-secret-layout.mjs', 'js/estates-secret-interior-renderer.mjs', 'js/estates-home-layout.mjs', 'js/estates-furniture-quality.mjs', 'js/estates-home-plans.mjs', 'js/estates-home-door.mjs', 'js/estates-interior-models.mjs', 'js/estates-helicopter-flight.mjs', 'js/estates-helicopter-world.mjs', 'js/estates-hangar-ui.mjs', 'js/estates-house-design.mjs', 'js/estate-free-style-options.mjs', 'js/estate-free-style-ui.mjs', 'js/estates-material-fidelity.mjs', 'js/nft-avatar-placeholder.js', './', 'index.html', 'style.css', 'ui.css', 'burn-ui-tokens.css', 'ui-v8.css', 'aegis-news.css', 'estates-xaman-signin.css', 'data.js', 'burned.js', 'launchpad.js', 'ads.js', 'manifest.webmanifest',
  'js/aegis-news.mjs', 'js/estates-xaman-signin.mjs', 'js/trusted-server.mjs', 'js/trusted-server.js', 'js/safe-html.mjs', 'js/app.js', 'js/burn-dex-links.mjs', 'js/chain-city.mjs', 'js/planet-city.mjs', 'js/starline-destinations.mjs', 'js/starline-travel-core.mjs', 'js/starline-travel.mjs', 'js/starline-station.mjs', 'js/starline-pods-core.mjs', 'js/universe-transit.mjs', 'js/universe-transit-classic.mjs', 'js/universe-transit-core.mjs', 'js/notify-lane.mjs', 'ui-forge.css', 'js/ui-forge.mjs', 'hud-zones.css', 'js/hud-zones.mjs', 'js/game-menu.mjs', 'js/space-control-settings.mjs', 'js/wallet-chip.mjs', 'js/chain-wallets.mjs', 'js/bc-session.js', 'js/progress-sync.mjs', 'js/account-devices.mjs', 'fonts/barlow/Barlow-500.woff2', 'fonts/barlow/Barlow-600.woff2', 'fonts/barlow/Barlow-700.woff2', 'fonts/barlow/BarlowCondensed-700.woff2', 'fonts/barlow/BarlowCondensed-800.woff2', 'js/city-space.mjs', 'js/city-space-radio.mjs', 'js/city-space-core.mjs', 'js/ground-battle-launch.mjs', 'space/flight.mjs', 'js/citizens.mjs', 'js/citizens-core.mjs', 'js/citizens-motion.mjs', 'js/citizens-life.mjs', 'js/citizens-aion.mjs', 'js/citizens-district.mjs', 'js/cityprops.mjs', 'js/cityprops-core.mjs', 'js/pirate-party-barge.mjs', 'js/pirate-party-barge-layout.mjs', 'js/pirate-deck-crew.mjs', 'js/lake-deck-support.mjs', 'js/movement-games-menu.js', 'js/chicken-arena.mjs', 'js/chicken-academy.mjs', 'js/chicken-drill-core.mjs', 'js/chicken-run.mjs', 'js/chicken-run-core.mjs', 'js/chicken-run-oval-layout.mjs', 'js/chicken-run-oval.mjs', 'js/chicken-run-waterfront.mjs', 'chicken-run.css', 'js/roost-training.mjs', 'js/roost-yard.mjs', 'js/roost-yard-core.mjs', 'js/roost-flock.mjs', 'js/roost-training-core.mjs', 'js/chicken-arena-core.mjs', 'js/roost-feed.mjs', 'chicken-arena.css', 'js/citybuildings2.mjs', 'js/citybuildings2-core.mjs', 'js/amm-gold-vein-profile.mjs', 'js/estate-purchase-ui.mjs', 'js/estate.js', 'js/drone.js', 'js/live.js', 'js/net.js', 'js/pwa.js', 'js/extras.js', 'js/city.js', 'js/nftchar.js', 'js/nft-avatar-adapters.js', 'js/nft-avatar-components.js', 'js/nft-avatar-reconstruction.js',  'js/walker.js', 'js/walker-phase.mjs', 'js/default-player-avatar.mjs', 'js/player-gait.mjs', 'js/hover-mage-avatar.mjs', 'js/player-model-choice.mjs', 'js/player-look.mjs', 'js/experience-avatar-policy.mjs', 'js/player-motion.mjs', 'js/jetpack-shop.mjs', 'js/jetpack-city.mjs', 'js/nftpick.js', 'js/fx2.js', 'js/retain.js', 'js/fish.js', 'js/fishing-rules.mjs', 'js/fishing-feedback.mjs', 'js/walk-in-shop.mjs', 'js/walk-in-shop-core.mjs', 'js/boat.js', 'js/fishing-boat-models.mjs', 'js/npc.js', 'js/debug.js', 'js/ui.js', 'js/replay.js', 'js/tower-interior.js', 'js/pyretheum-gallery-catalog.mjs', 'js/pyretheum-gallery.mjs', 'js/pyretheum-gallery-room.mjs', 'js/pyretheum-gallery-preview.mjs', 'js/pyretheum-gallery-shelf.mjs', 'js/xc-shop.mjs', 'js/xc-shop-core.mjs', 'js/penthouse.mjs', 'js/penthouse-core.mjs', 'js/ember-bar.mjs', 'js/ember-bar-sip.mjs', 'js/ember-bar-idle.mjs', 'js/ember-bar-building.mjs', 'js/ember-bar-lot.mjs', 'js/memes-circle.mjs', 'js/memes-circle-core.mjs', 'js/memes-promote-core.mjs', 'js/tower-shape-core.mjs', 'js/token-logos.mjs', 'js/skate.js', 'js/streetprops.js', 'js/citylife.js', 'js/events.js', 'js/npc-gait.mjs', 'js/npc-limbs.mjs', 'js/traffic.mjs', 'js/traffic-core.mjs', 'js/launchpad-core.mjs', 'js/market-boulevard.mjs', 'js/market-boulevard-core.mjs', 'js/airport.js', 'js/airport-forecourt.mjs', 'js/airport-shuttle.mjs', 'js/experience-registry.mjs', 'js/estates-city-lake-geometry.mjs', 'js/estates-entry-adapter.mjs', 'js/estates-island-scene.mjs', 'js/estates-neighborhood-data.mjs', 'js/estates-neighborhood-renderer.mjs', 'js/estates-island-renderer.mjs', 'js/estates-island-runtime.mjs', 'js/estates-island-navigation.mjs', 'js/estates-island-controller.mjs', 'js/estates-island-live.mjs', 'js/estates-world-prompt.mjs', 'js/estates-interior-hud.mjs', 'js/estates-kit-models.mjs', 'js/estates-lot-dressing.mjs', 'js/estates-owner-tag.mjs', 'js/estates-owner-markers.mjs', 'js/skategear.js', 'js/aegis.js', 'js/aegis-pyramid.js', 'js/rainbow.js', 'js/goldlock.js', 'js/amm-lock.js', 'js/wilds-gate.js', 'js/underground-gate.js', 'js/underground-layout.mjs',   // The Wilds: only the tiny gate stub is precached; wilds*.js, data/wilds/*.json are runtime-cached on demand, music/ is never cached
  'js/wardrobe-state.mjs', 'js/wardrobe-catalog.mjs', 'js/folk-avatar.mjs', 'js/folk-motion.mjs', 'js/folk-gait.mjs', 'js/emote-core.mjs', 'js/moonwalk.mjs', 'js/wardrobe-dialog.mjs', 'wardrobe.css',
  'js/memes-planet-core.mjs', 'js/space-prompt-picker.mjs', 'js/memes-planet-globe.mjs', 'js/city-space-pilot.mjs', 'space/free-flight.mjs', 'space/pilot-game.mjs', 'space/pilot-market.mjs', 'space/pilot-crew.mjs', 'space/pilot-sortie.mjs', 'space/pilot-drill.mjs', 'space/pilot-drill-core.mjs', 'space/pilot-station.mjs', 'space/pilot-station-core.mjs', 'space/space-combat-core.mjs', 'space/space-combat.mjs', 'space/wreck-tractor.mjs', 'space/space-fleet-ui.mjs', 'space/gof-hangar-core.mjs', 'space/gof-hangar-fx.mjs', 'space/gof-hangar.mjs', 'space/space-ship-models.mjs', 'js/space-roam-core.mjs', 'js/space-roam.mjs', 'space/flight-audio.mjs', 'js/iss-interior-core.mjs', 'js/blackhole-dive-core.mjs', 'js/blackhole-dive.mjs', 'js/iss-interior.mjs', 'js/burn-station-core.mjs', 'js/burn-station.mjs', 'js/burn-station-interior.mjs', 'js/private-berth.mjs', 'js/station-events-core.mjs', 'js/station-events.mjs', 'js/flight-input-core.mjs', 'js/walk-controls-core.mjs', 'js/walk-controls.mjs', 'assets/space/burn-station/burn-station-nav.json', 'space/gof-core.mjs', 'space/saga-core.mjs', 'space/gof-net.mjs', 'space/gof-ui.mjs', 'space/gof.mjs', 'space/race-models.mjs', 'space/races-core.mjs', 'space/space-races.mjs', 'space/space-mmo.mjs', 'space/war-core.mjs', 'space/faction-war.mjs', 'space/capital-core.mjs', 'space/capital-ships.mjs', 'space/capital-battle.mjs', 'js/cutscene.mjs', 'space/capital-interior.mjs', 'space/capital-interior-core.mjs', 'space/boarding-gunplay.mjs', 'space/boarding-hud.mjs', 'conquest/gunplay-core.mjs', 'conquest/battlefields.mjs', 'js/datapad-core.mjs', 'js/datapad.mjs', 'js/space-fleet-core.mjs', 'js/space-fleet.mjs', 'js/space-last-ship.mjs', 'js/planet-sky-policy.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  'js/shop-fitouts.mjs', 'js/shop-fitout-assets.mjs',
  'vendor/three/build/three.module.min.js',
  ...['controls/OrbitControls.js','objects/Reflector.js','postprocessing/BokehPass.js','postprocessing/EffectComposer.js',
    'postprocessing/MaskPass.js','postprocessing/OutputPass.js','postprocessing/Pass.js','postprocessing/RenderPass.js',
    'postprocessing/ShaderPass.js','postprocessing/UnrealBloomPass.js','shaders/BokehShader.js','shaders/CopyShader.js',
    'shaders/LuminosityHighPassShader.js','shaders/OutputShader.js','utils/BufferGeometryUtils.js','loaders/GLTFLoader.js','utils/SkeletonUtils.js'].map(p => 'vendor/three/examples/jsm/' + p)];

self.addEventListener('install', e => {
  // Add files individually so one missing URL cannot abort install (addAll is atomic and would
  // leave phones on a stale worker). Then take over immediately.
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !k.startsWith(VERSION + '-')).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
const isImmutable = u => u.pathname.includes('/vendor/') || u.pathname.includes('/icons/');
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url); if (u.origin !== location.origin) return;
  // Never cache bearer-authenticated Estates, portfolio, access decisions or any API responses.
  // A service-worker fallback must not show one wallet's private state to another.
  if (u.pathname.startsWith('/api/logos/')) { e.respondWith(fetch(req)); return; }   // token logo images: versioned URLs, HTTP-cached for a day
  if (u.pathname.startsWith('/api/')) { e.respondWith(fetch(req, {cache:'no-store'})); return; }
  if (u.pathname.includes('/music/') && !u.pathname.endsWith('.json')) return; // audio: streamed straight from network, never cached // CDN, analytics, ledger: straight to network
  if (isImmutable(u)) {
    e.respondWith(caches.match(req, {ignoreSearch: true}).then(r => r || fetch(req).then(res => {
      if (res.ok) { const c = res.clone(); caches.open(RUNTIME).then(x => x.put(req, c)); } return res; })));
    return;
  }
  e.respondWith(fetch(req, {cache: 'no-cache'}).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(RUNTIME).then(x => x.put(req, c)); }
    return res;
  }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
