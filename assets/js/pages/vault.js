// Wizard's Vault (#cofre): temporada atual, todos os objetivos que podem aparecer (diários, semanais e
// especiais) e a loja de recompensas com o preço em Astral Acclaim.
// Os objetivos sorteados para HOJE são de cada conta: a API só mostra com uma chave da conta, e o site não pede chaves.
// Dados: assets/data/vault.json (tools/build_gw2_pages.py). Endereço: #cofre?tab=shop&track=PvE&q=busca
import { t, tCount, locale } from '../i18n.js?v=gw-9a98b8b3';
import { loadData, esc, normalize, gwIcon, chatButton, fmtNum, iconUrl } from '../data.js?v=gw-9a98b8b3';

const TRACKS = ['all', 'PvE', 'PvP', 'WvW', 'Bonus'];
const SHOP_TYPES = ['all', 'Featured', 'Normal', 'Legacy'];
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export async function initVaultPage(root, params) {
  const seasonEl = root.querySelector('#vault-season');
  const tabsEl = root.querySelector('#vault-tabs');
  const chipsEl = root.querySelector('#vault-chips');
  const input = root.querySelector('#vault-search');
  const count = root.querySelector('#vault-count');
  const list = root.querySelector('#vault-list');
  let data;
  try {
    data = await loadData('vault');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const acclaim = (n) => `<span class="vault-acclaim">${data.acclaim_icon ? `<img src="${esc(iconUrl(data.acclaim_icon))}" alt="" width="18" height="18" loading="lazy" referrerpolicy="no-referrer" />` : ''}${esc(fmtNum(n, 0))}</span>`;
  const objectives = data.objectives.map(([id, title, track, pts]) => ({ id, title, track, pts, hay: normalize(`${title} ${track}`) }));
  const listings = data.listings.map((l) => ({ ...l, hay: normalize(`${l.name} ${l.desc}`) }));
  const state = {
    tab: params?.get('tab') === 'shop' ? 'shop' : 'obj',
    track: TRACKS.includes(params?.get('track')) ? params.get('track') : 'all',
    type: SHOP_TYPES.includes(params?.get('type')) ? params.get('type') : 'all'
  };
  if (params?.get('q')) input.value = params.get('q');

  const s = data.season;
  const now = Date.now();
  const left = s.end ? Math.ceil((new Date(s.end).getTime() - now) / 86400000) : 0;
  seasonEl.innerHTML = `<strong>${esc(s.title)}</strong>
    <span>${esc(t('vault.seasonDates', { a: fmtDate(s.start), b: fmtDate(s.end) }))}</span>
    ${left > 0 ? `<span class="vault-left">${esc(tCount('vault.daysLeft', left))}</span>` : ''}`;

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.tab === 'shop') q.set('tab', 'shop');
    if (state.tab === 'obj' && state.track !== 'all') q.set('track', state.track);
    if (state.tab === 'shop' && state.type !== 'all') q.set('type', state.type);
    if (input.value.trim()) q.set('q', input.value.trim());
    history.replaceState(null, '', `#cofre${q.toString() ? `?${q}` : ''}`);
  }

  const kindOf = (pts) => (pts <= 10 ? 'daily' : pts <= 50 ? 'weekly' : 'special');

  function renderObjectives(words) {
    const n = (tr) => objectives.filter((o) => tr === 'all' || o.track === tr).length;
    chipsEl.innerHTML = TRACKS.map((tr) => `<button type="button" class="guide-chip${state.track === tr ? ' is-active' : ''}" aria-pressed="${state.track === tr}" data-track="${tr}">${esc(t(`vault.track.${tr}`))} <small>${n(tr)}</small></button>`).join('');
    const shown = objectives.filter((o) => (state.track === 'all' || o.track === state.track) && words.every((w) => o.hay.includes(w)));
    count.textContent = tCount('vault.objCount', shown.length);
    if (!shown.length) { list.innerHTML = `<div class="items-no-results">${esc(t('common.noResults'))}</div>`; return; }
    // agrupa pelo valor em Astral Acclaim (diário, semanal, especial)
    const groups = ['daily', 'weekly', 'special'].map((k) => [k, shown.filter((o) => kindOf(o.pts) === k)]).filter(([, l]) => l.length);
    list.innerHTML = groups.map(([k, l]) => `<section class="gp-group">
      <h2>${esc(t(`vault.kind.${k}`))} <small>${l.length}</small></h2>
      <ul class="vault-obj">${l.map((o) => `<li><span class="sk-tag">${esc(t(`vault.track.${o.track}`))}</span><span class="vault-obj-title">${esc(o.title)}</span>${acclaim(o.pts)}</li>`).join('')}</ul>
    </section>`).join('');
  }

  function renderShop(words) {
    const n = (ty) => listings.filter((l) => ty === 'all' || l.type === ty).length;
    chipsEl.innerHTML = SHOP_TYPES.filter((ty) => n(ty)).map((ty) => `<button type="button" class="guide-chip${state.type === ty ? ' is-active' : ''}" aria-pressed="${state.type === ty}" data-type="${ty}">${esc(t(`vault.type.${ty}`))} <small>${n(ty)}</small></button>`).join('');
    const shown = listings.filter((l) => (state.type === 'all' || l.type === state.type) && words.every((w) => l.hay.includes(w)));
    count.textContent = tCount('vault.shopCount', shown.length);
    list.innerHTML = shown.length ? `<div class="gp-list">${shown.map((l) => `<article class="gp-card rar-${esc(l.rarity)}">
      <header>
        ${gwIcon(l.icon, 'gp-icon', '', 48)}
        <div class="gp-title"><h3>${esc(l.name)}${l.n > 1 ? ` <small>×${l.n}</small>` : ''}</h3><span class="gp-sub">${esc(t(`vault.type.${l.type}`))}</span></div>
        ${acclaim(l.cost)}
      </header>
      ${l.desc ? `<p class="gp-desc">${esc(l.desc)}</p>` : ''}
      <footer>${l.limit ? `<span class="gp-note">${esc(t('vault.limit', { n: l.limit }))}</span>` : ''}${chatButton(l.chat)}</footer>
    </article>`).join('')}</div>` : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  function render() {
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === state.tab; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    input.placeholder = t(state.tab === 'shop' ? 'vault.searchShop' : 'vault.searchObj');
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    if (state.tab === 'shop') renderShop(words); else renderObjectives(words);
    syncUrl();
  }

  tabsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; state.tab = b.dataset.tab; input.value = ''; render(); });
  chipsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-track],[data-type]');
    if (!b) return;
    if (b.dataset.track) state.track = b.dataset.track; else state.type = b.dataset.type;
    render();
  });
  input.addEventListener('input', render);
  render();
  return null;
}
