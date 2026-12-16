// Mapas e zonas (#mapas): cada mapa com nível, região e o que conta para completar o mapa (waypoints, corações,
// pontos de interesse, vistas, desafios de herói), mais os códigos de chat dos waypoints e dos corações.
// Dados: assets/data/maps.json (tools/build_gw2_pages.py: /v2/maps + /v2/continents/.../floors/1).
// Endereço: #mapas?region=Kryta&q=busca&m=MAPA
import { t, tCount } from '../i18n.js';
import { loadData, esc, normalize, chatButton, moreBlock, fmtNum } from '../data.js';
import { copyLinkButton } from '../share.js';

export async function initMapsPage(root, params) {
  const regionsEl = root.querySelector('#maps-regions');
  const input = root.querySelector('#maps-search');
  const typeSel = root.querySelector('#maps-type');
  const count = root.querySelector('#maps-count');
  const list = root.querySelector('#maps-list');
  let maps;
  try {
    maps = await loadData('maps');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  maps.forEach((m) => { m.hay = m.hay || normalize(`${m.name} ${m.region} ${m.wp.map((w) => w[0]).join(' ')}`); });
  const regions = [...new Set(maps.map((m) => m.region))];
  const state = { region: params?.get('region') || 'all', type: params?.get('type') || '', focus: params?.get('m') || '' };
  if (state.region !== 'all' && !regions.includes(state.region)) state.region = 'all';
  if (params?.get('q')) input.value = params.get('q');
  if (state.focus) state.region = 'all';

  const types = [...new Set(maps.map((m) => m.type).filter(Boolean))];
  typeSel.innerHTML = `<option value="">${esc(t('maps.typeAny'))}</option>${types.map((ty) => `<option value="${esc(ty)}"${ty === state.type ? ' selected' : ''}>${esc(t(`maps.type.${ty}`) === `maps.type.${ty}` ? ty : t(`maps.type.${ty}`))}</option>`).join('')}`;

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.region !== 'all') q.set('region', state.region);
    if (state.type) q.set('type', state.type);
    if (input.value.trim()) q.set('q', input.value.trim());
    if (state.focus) q.set('m', state.focus);
    history.replaceState(null, '', `#mapas${q.toString() ? `?${q}` : ''}`);
  }

  function renderRegions() {
    const n = (r) => maps.filter((m) => r === 'all' || m.region === r).length;
    regionsEl.innerHTML = ['all', ...regions].map((r) => `<button type="button" class="guide-chip${state.region === r ? ' is-active' : ''}" aria-pressed="${state.region === r}" data-region="${esc(r)}">${esc(r === 'all' ? t('maps.all') : r)} <small>${n(r)}</small></button>`).join('');
  }

  const stat = (n, key) => (n ? `<span class="maps-stat"><strong>${fmtNum(n, 0)}</strong> ${esc(t(key))}</span>` : '');

  function cardHtml(m) {
    const lv = m.lv[0] === m.lv[1] ? t('maps.level1', { n: m.lv[0] }) : t('maps.level', { a: m.lv[0], b: m.lv[1] });
    const wps = m.wp.length ? moreBlock(`<ul class="maps-codes">${m.wp.map(([name, code]) => `<li><span>${esc(name)}</span>${chatButton(code, t('ev.wp'), t('ev.wpTitle'))}</li>`).join('')}</ul>`) : '';
    const hearts = m.hearts.length ? moreBlock(`<ul class="maps-codes">${m.hearts.map(([obj, lvl, code]) => `<li><span>${esc(obj)} <small>${esc(t('maps.level1', { n: lvl }))}</small></span>${chatButton(code)}</li>`).join('')}</ul>`) : '';
    return `<article class="gp-card maps-card" id="map-${m.id}">
      <header>
        <div class="gp-title"><h3>${esc(m.name)}</h3><span class="gp-sub">${esc(m.region)} · ${esc(lv)}${m.type && m.type !== 'Public' ? ` · ${esc(t(`maps.type.${m.type}`) === `maps.type.${m.type}` ? m.type : t(`maps.type.${m.type}`))}` : ''}</span></div>
      </header>
      <div class="maps-stats">
        ${stat(m.wp.length, 'maps.wp')}${stat(m.hearts.length, 'maps.hearts')}${stat(m.poi, 'maps.poi')}${stat(m.vista, 'maps.vista')}${stat(m.hp, 'maps.hp')}${stat(m.mastery, 'maps.mastery')}
      </div>
      ${m.wp.length ? `<h4 class="maps-sub">${esc(t('maps.wpList'))}</h4>${wps}` : ''}
      ${m.hearts.length ? `<h4 class="maps-sub">${esc(t('maps.heartList'))}</h4>${hearts}` : ''}
      <footer>${copyLinkButton(`#mapas?m=${m.id}`)}</footer>
    </article>`;
  }

  function render() {
    renderRegions();
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    let shown = maps.filter((m) => (state.region === 'all' || m.region === state.region)
      && (!state.type || m.type === state.type)
      && words.every((w) => m.hay.includes(w)));
    if (state.focus) shown = shown.filter((m) => String(m.id) === state.focus);
    count.textContent = tCount('maps.count', shown.length);
    list.innerHTML = shown.length ? `<div class="gp-list">${shown.map(cardHtml).join('')}</div>` : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
    if (state.focus) list.querySelectorAll('details').forEach((d) => { d.open = true; });
    syncUrl();
  }

  regionsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-region]'); if (!b) return; state.region = b.dataset.region; state.focus = ''; render(); });
  typeSel.addEventListener('change', () => { state.type = typeSel.value; state.focus = ''; render(); });
  input.addEventListener('input', () => { state.focus = ''; render(); });
  render();
  return null;
}
