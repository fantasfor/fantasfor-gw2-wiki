// Coleção (#colecao): skins de armadura, arma, costas e coleta, tintas, minis, novidades, roupas, planadores,
// finalizadores, carteiros, skiffs, emotes, jadebots e quaggans. Dados: assets/data/extra/colecao/*.json
// (tools/build_gw2_extra.py, API oficial). Cada aba baixa só o próprio arquivo. As skins sem nome na API ficam de fora.
// Clique no cartão: abre o item que desbloqueia (janela do item, crafting.js), quando a API informa.
// Endereço: #colecao?tab=armor&q=aether&f1=Helm&f2=Heavy&f3=Exotic
import { t, tCount } from '../i18n.js?v=gw-0441506d';
import { loadData, esc, normalize, fmtNum, iconUrl } from '../data.js?v=gw-0441506d';
import { openItemModal, rarLabel } from '../crafting.js?v=gw-0441506d';
import { fillIcons } from './items.js?v=gw-0441506d';

const PAGE = 48;
const RAR_ORDER = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const typeLabel = (x) => tr(`type.${x}`, tr(`itype.${x}`, x));
const weightLabel = (w) => (w === 'Clothing' ? t('col.clothing') : tr(`prof.armor.${w}`, w));

// abas: arquivo e filtros (cada filtro: campo e rótulo)
const TABS = [
  { k: 'armor', file: 'skins-armor', f: [['sub', 'col.fType', typeLabel], ['w', 'col.fWeight', weightLabel], ['rarity', 'craft.rarity', rarLabel]] },
  { k: 'weapon', file: 'skins-weapon', f: [['sub', 'col.fType', typeLabel], ['rarity', 'craft.rarity', rarLabel]] },
  { k: 'back', file: 'skins-back', f: [['rarity', 'craft.rarity', rarLabel]] },
  { k: 'gathering', file: 'skins-gathering', f: [['sub', 'col.fType', (x) => tr(`col.sub.${x}`, x)]] },
  { k: 'dyes', file: 'colors', f: [['hue', 'col.fHue', (x) => tr(`col.hue.${x}`, x)], ['mat', 'col.fMat', (x) => tr(`col.mat.${x}`, x)], ['dr', 'craft.rarity', (x) => tr(`col.drar.${x}`, x)]] },
  { k: 'minis', file: 'minis', f: [] },
  { k: 'novelties', file: 'novelties', f: [['slot', 'col.fSlot', (x) => tr(`col.slot.${x}`, x)]] },
  { k: 'outfits', file: 'outfits', f: [] },
  { k: 'gliders', file: 'gliders', f: [] },
  { k: 'finishers', file: 'finishers', f: [] },
  { k: 'mailcarriers', file: 'mailcarriers', f: [] },
  { k: 'skiffs', file: 'skiffs', f: [] },
  { k: 'emotes', file: 'emotes', f: [] },
  { k: 'jadebots', file: 'jadebots', f: [] },
  { k: 'quaggans', file: 'quaggans', f: [] },
];

const rgb = (c) => (c ? `rgb(${c.map(Number).join(',')})` : 'transparent');

// linha uniforme para todos os tipos: {id, name, icon (caminho ou url), iconItem, sub, text, item, rar, hay, ...}
function toRow(tab, x) {
  const item = x.item || x.items?.[0] || 0;
  const r = { id: x.id, name: x.name || '', icon: x.icon || '', item, rar: x.rarity || '', raw: x };
  if (tab === 'dyes') {
    const [hue, mat, dr] = x.cat || [];
    Object.assign(r, { hue: hue || '', mat: mat || '', dr: dr || '' });
  }
  if (tab === 'emotes') r.name = x.cmd || `/${String(x.id).toLowerCase()}`;
  if (tab === 'quaggans') r.name = String(x.id);
  if (tab === 'skiffs' || tab === 'jadebots') r.icon = x.icon || '';
  ['sub', 'w', 'rarity', 'slot'].forEach((k) => { if (x[k]) r[k] = x[k]; });
  r.text = x.desc || x.unlock || '';
  r.hay = normalize(`${r.name} ${r.text}`);
  return r;
}

export async function initCollectionPage(root, params) {
  const tabsEl = root.querySelector('#col-tabs');
  const search = root.querySelector('#col-search');
  const sels = ['#col-f1', '#col-f2', '#col-f3'].map((s) => root.querySelector(s));
  const count = root.querySelector('#col-count');
  const grid = root.querySelector('#col-grid');
  const moreWrap = root.querySelector('#col-more');
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');

  let tab = TABS.find((x) => x.k === params.get('tab')) || TABS[0];
  const cache = new Map();
  let rows = [];
  let current = [];
  let shown = 0;
  let firstLoad = true;

  tabsEl.innerHTML = TABS.map((x) => `<button type="button" class="guide-chip" role="tab" data-tab="${x.k}">${esc(t(`col.tab.${x.k}`))}</button>`).join('');

  function cardIcon(r) {
    if (tab.k === 'quaggans') return `<img class="item-card-icon itm-icon col-quaggan" src="${esc(r.icon)}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />`;
    if (tab.k === 'dyes') {
      const x = r.raw;
      return `<span class="item-card-icon col-swatch" aria-hidden="true"><i style="background:${rgb(x.cloth)}"></i><i style="background:${rgb(x.leather)}"></i><i style="background:${rgb(x.metal)}"></i></span>`;
    }
    if (r.icon) return `<img class="item-card-icon itm-icon" src="${esc(iconUrl(r.icon))}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />`;
    if (r.item) return `<img class="item-card-icon itm-icon" data-icon-id="${r.item}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />`;
    return '<span class="item-card-icon itm-icon game-icon-empty" aria-hidden="true"></span>';
  }

  function meta(r) {
    const parts = [];
    if (r.rar && r.rar !== 'Basic') parts.push(rarLabel(r.rar));
    if (r.sub) parts.push(tab.k === 'gathering' ? tr(`col.sub.${r.sub}`, r.sub) : typeLabel(r.sub));
    if (r.w) parts.push(weightLabel(r.w));
    if (r.slot) parts.push(tr(`col.slot.${r.slot}`, r.slot));
    if (tab.k === 'dyes') parts.push(...[r.hue, r.mat, r.dr].filter(Boolean).map((v, i) => tr(`col.${['hue', 'mat', 'drar'][i]}.${v}`, v)));
    if (r.raw.dyes && typeof r.raw.dyes === 'number') parts.push(t('col.dyeCh', { n: r.raw.dyes }));
    if (r.raw.res?.length) parts.push(r.raw.res.join(', '));
    return parts.join(' · ');
  }

  function card(r) {
    const head = `${cardIcon(r)}
      <div class="item-card-title-section">
        <h3 class="item-card-title itm-name">${esc(r.name)}</h3>
        ${meta(r) ? `<span class="item-card-category">${esc(meta(r))}</span>` : ''}
      </div>`;
    const cls = `item-card itm-card col-card${r.rar ? ` rar-${esc(r.rar)}` : ''}`;
    const body = r.text ? `<p class="col-text">${esc(r.text)}</p>` : '';
    return r.item
      ? `<article class="${cls}"><button type="button" class="item-card-header itm-head" data-item-id="${r.item}" title="${esc(t('col.openItem'))}">${head}</button>${body}</article>`
      : `<article class="${cls}"><div class="item-card-header itm-head">${head}</div>${body}</article>`;
  }

  function showMore() {
    const slice = current.slice(shown, shown + PAGE);
    if (slice.length) { grid.insertAdjacentHTML('beforeend', slice.map(card).join('')); fillIcons(grid); }
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('itm.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('itm.shownOf', { a: fmtNum(shown, 0), b: fmtNum(current.length, 0) });
  }

  function syncUrl() {
    const sp = new URLSearchParams();
    sp.set('tab', tab.k);
    if (search.value.trim()) sp.set('q', search.value.trim());
    sels.forEach((s, i) => { if (!s.hidden && s.value) sp.set(`f${i + 1}`, s.value); });
    history.replaceState(null, '', `#colecao?${sp}`);
  }

  function render() {
    const q = normalize(search.value.trim());
    current = rows.filter((r) => (!q || r.hay.includes(q))
      && tab.f.every(([field], i) => !sels[i].value || r[field] === sels[i].value));
    if (q) current.sort((a, b) => (normalize(a.name).startsWith(q) ? 0 : 1) - (normalize(b.name).startsWith(q) ? 0 : 1));
    shown = 0;
    grid.className = `items-grid itm-grid col-grid${tab.k === 'quaggans' ? ' is-quaggans' : ''}`;
    count.textContent = tCount('col.count', current.length).replace(String(current.length), fmtNum(current.length, 0));
    grid.innerHTML = current.length ? '' : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
    moreWrap.hidden = true;
    showMore();
  }

  async function openTab(next, keepFilters = false) {
    tab = next;
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab.k)));
    count.textContent = t('site.loading');
    grid.innerHTML = '';
    if (!cache.has(tab.k)) {
      try {
        const data = await loadData(`extra/colecao/${tab.file}`);
        // skins sem nome na API (e marcadores "((123))") não aparecem; o resto em ordem alfabética (tintas e minis também)
        cache.set(tab.k, data.map((x) => toRow(tab.k, x)).filter((r) => r.name && !/^\(\(\d+\)\)$/.test(r.name)).sort((a, b) => a.name.localeCompare(b.name)));
      } catch (e) {
        grid.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
        return;
      }
    }
    if (tab !== next) return;
    rows = cache.get(tab.k);
    sels.forEach((s, i) => {
      const f = tab.f[i];
      s.hidden = !f;
      if (!f) { s.value = ''; return; }
      const [field, label, fmt] = f;
      let vals = [...new Set(rows.map((r) => r[field]).filter(Boolean))];
      vals = field === 'rarity' ? RAR_ORDER.filter((v) => vals.includes(v)) : vals.sort((a, b) => fmt(a).localeCompare(fmt(b)));
      const keep = keepFilters ? params.get(`f${i + 1}`) : '';
      s.innerHTML = `<option value="">${esc(t(label))}: ${esc(t('col.any'))}</option>${vals.map((v) => `<option value="${esc(v)}">${esc(fmt(v))}</option>`).join('')}`;
      s.setAttribute('aria-label', t(label));
      s.value = vals.includes(keep) ? keep : '';
    });
    render();
    if (!firstLoad) syncUrl();
    firstLoad = false;
  }

  if (params.get('q')) search.value = params.get('q');
  let debounce;
  search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => { syncUrl(); render(); }, 180); });
  sels.forEach((s) => s.addEventListener('change', () => { syncUrl(); render(); }));
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab.k) return;
    openTab(TABS.find((x) => x.k === b.dataset.tab));
  });
  moreBtn.addEventListener('click', () => {
    const first = shown;
    showMore();
    grid.children[first]?.querySelector('button, h3')?.focus?.({ preventScroll: true });
  });
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-id]');
    if (c) { e.preventDefault(); openItemModal(c.dataset.itemId); }
  });
  await openTab(tab, true);
  return null;
}
