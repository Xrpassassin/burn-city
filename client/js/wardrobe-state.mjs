import { BASIC_MODEL, OWNER_LOOK, selectableLook } from './wardrobe-catalog.mjs';

const KEY = 'bc-equipped-character';
let revision = 0;
export const login = storage => {
  try { storage ??= globalThis.localStorage; return { token: storage?.getItem('bcToken') || '', account: storage?.getItem('bcAcct') || '' }; }
  catch { return { token: '', account: '' }; }
};

function savedModel(storage) {
  const { token, account } = login(storage);
  if (!token || !account) return null;
  try {
    const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(KEY));
    if (saved?.account === account && selectableLook(saved.model) && (saved.model !== OWNER_LOOK.id || saved.ownerLook === true)) return saved.model;
  } catch {}
  return null;
}
export function getWardrobeModel(_search, storage) {
  return savedModel(storage) || BASIC_MODEL;
}
export async function hydrateWardrobe() {
  if (login().token && !savedModel()) await refreshWardrobe().catch(() => {});
}

export async function wardrobeRequest(path = '', body, auth = login()) {
  const res = await fetch('/api/wardrobe' + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth.token ? { authorization: 'Bearer ' + auth.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000)
  });
  const state = await res.json();
  if (!res.ok) throw new Error(state.error || 'wardrobe_unavailable');
  return state;
}

export function rememberWardrobe(state, auth = login()) {
  const current = login();
  if (current.token !== auth.token || current.account !== auth.account) return;
  ++revision;
  const before = getWardrobeModel();
  try {
    if (state.signedIn && current.token && current.account && selectableLook(state.selected) && state.owned?.includes(state.selected)) {
      localStorage.setItem(KEY, JSON.stringify({ account: current.account, model: state.selected, ownerLook: state.selected === OWNER_LOOK.id }));
    } else localStorage.removeItem(KEY);
  } catch {}
  if (getWardrobeModel() !== before) dispatchEvent(new Event('bc-player-model'));
}

export async function refreshWardrobe() {
  const auth = login();
  const version = ++revision;
  const state = await wardrobeRequest('', undefined, auth);
  if (version === revision) rememberWardrobe(state, auth);
  return state;
}
