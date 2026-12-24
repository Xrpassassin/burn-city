// INFAMOUS purchasable vehicle lineup (Dec 23, 2026). Catalog + tiered pricing metadata only:
// real-token spends stay OFF (INFAMOUS_ECONOMY untouched); Gate 4 can price these SKU ids once custody is approved.
// Models are Sketchfab downloads verified CC BY 4.0 from the API license slug; credits in client/city-credits.html.
const v = o => Object.freeze({ collider: Object.freeze(o.collider), model: Object.freeze(o.model), ...o, });
export const INFAMOUS_VEHICLES = Object.freeze([
  v({ sku: 'vesper', label: 'Vesper muscle coupe', cls: 'street', tier: 'street', xrpEquivalent: '6.50',
    model: { file: 'vesper-muscle.glb', uid: '641efc889e5f4543bae51d0922e6f4b3', up: 'y', forward: '+z' },
    length: 4.8, collider: { length: 4.8, width: 2.0, height: 1.4 }, camera: 7.5, topSpeed: 26 }),
  v({ sku: 'cinder-gt', label: 'Cinder GT sports car', cls: 'street', tier: 'street', xrpEquivalent: '8.00',
    model: { file: 'cinder-gt.glb', uid: '37e5855ed131499987c3e81f8a693ad2', up: 'y', forward: '+z' },
    length: 4.5, collider: { length: 4.5, width: 1.9, height: 1.3 }, camera: 7.5, topSpeed: 29 }),
  v({ sku: 'vigil', label: 'Vigil tactical interceptor', cls: 'tactical', tier: 'tactical', xrpEquivalent: '9.50',
    model: { file: 'vigil-interceptor.glb', uid: '0f5b12ea1f474887b9664fd7a171c17a', up: 'y', forward: '+x' },
    length: 5.0, collider: { length: 5.0, width: 2.0, height: 1.6 }, camera: 8, topSpeed: 24 }),
  v({ sku: 'nova-tank', label: 'Nova siege tank', cls: 'tank', tier: 'top', xrpEquivalent: '15.00',
    model: { file: 'nova-siege-tank.glb', uid: 'f846f2d3fbf640d9bd79be9c17bd67b6', up: 'y', forward: '+z' },
    length: 7.2, collider: { length: 7.2, width: 3.6, height: 3.0 }, camera: 12, topSpeed: 11 }),
  v({ sku: 'warden-mech', label: 'Warden mech chassis', cls: 'mech', tier: 'top', xrpEquivalent: '25.00',
    model: { file: 'warden-mech.glb', uid: '6505657ead5f46ca9fe9a29e11a17810', up: 'y', forward: '+z' },
    height: 5.2, collider: { length: 3.2, width: 3.4, height: 5.2 }, camera: 11, topSpeed: 9 }),
  v({ sku: 'titan-mech', label: 'Titan mech chassis', cls: 'mech', tier: 'top', xrpEquivalent: '40.00',
    model: { file: 'titan-mech.glb', uid: 'c045df99d0024c4ca02daf746d2d83c0', up: 'y', forward: '+z' },
    height: 5.6, collider: { length: 3.4, width: 4.2, height: 5.6 }, camera: 12, topSpeed: 8 }),
]);
export const vehicleBySku = sku => INFAMOUS_VEHICLES.find(x => x.sku === sku) || null;
export const VEHICLE_MODEL_DIR = 'assets/infamous-vehicles/';
