import { launchEdition } from './launches-core.mjs';

const element = (name, text) => Object.assign(document.createElement(name), {textContent:text});
function render(data) {
  const edition = launchEdition(data);
  if (edition.identity) {
    document.querySelector('#headline').textContent = edition.identity.name + ' ($' + edition.identity.symbol + ')';
    document.querySelector('#intro').textContent = 'Official token identifiers by chain. A city marked Coming Soon has no published identifier.';
  }
  document.querySelector('#cities').replaceChildren(...edition.cities.map(city => {
    const li = document.createElement('li');
    li.append(element('h2',city.label),element('p',city.asset ? 'Official token identifier' : 'Coming Soon'));
    if (city.asset) li.append(element('code',city.asset));
    return li;
  }));
}
render(null);
try {
  const response = await fetch(new URL('./edition.json',import.meta.url), {cache:'no-store',signal:AbortSignal.timeout(6000)});
  if (response.ok) render(await response.json());
} catch { /* Keep the neutral bulletin if the edition is unavailable. */ }
