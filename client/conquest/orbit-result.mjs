import { canRequestOrbitReturn, orbitStorage, requestOrbitReturn } from '../space/orbit-return.mjs';

export function enableOrbitReturn(sector) {
  const id = new URLSearchParams(location.search).get('orbit'), storage = orbitStorage();
  const button = document.getElementById('cqOrbit');
  if (!button || !canRequestOrbitReturn(storage, id, sector)) return;
  button.hidden = false;
  button.onclick = () => {
    if (!requestOrbitReturn(storage, id, sector)) {
      button.hidden = true;
      return;
    }
    const target = new URL('../', location.href);
    target.searchParams.set('orbitReturn', id);
    location.replace(target.href);
  };
}
