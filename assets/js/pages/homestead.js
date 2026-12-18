// Homestead e guilda (#homestead): decorações do homestead por categoria, glifos, nós e gatos; melhorias do salão
// de guilda com o custo, permissões e emblemas. Dados: assets/data/extra/casa/*.json (tools/build_gw2_extra.py, API oficial).
// Clique num item (glifo, custo de melhoria) abre a janela do item (crafting.js).
// Endereço: #homestead?tab=decorations|glyphs|nodes|upgrades|permissions|emblems&q=busca&c=categoria
import { t } from '../i18n.js?v=gw-4fc1bf8a';
import { loadData, esc, normalize, gwIcon, iconUrl, fmtNum } from '../data.js?v=gw-4fc1bf8a';
import { openItemModal } from '../crafting.js?v=gw-4fc1bf8a';
import { fillIcons, loadItemIndex } from './items.js?v=gw-4fc1bf8a';
import { humanize } from './history.js?v=gw-4fc1bf8a';

const TABS = ['decorations', 'glyphs', 'nodes', 'upgrades', 'permissions', 'emblems'];
const PAGE = 48;
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const coins = (c) => {
  const g = Math.floor(c / 10000);
  const s = Math.floor((c % 10000) / 100);
  return [g && `${fmtNum(g, 0)} g`, s && `${s} s`, c % 100 && `${c % 100} c`].filter(Boolean).join(' ');
};

export async function initHomesteadPage(root, params) {
  const tabsEl = root.querySelector('#hs-tabs');
  const main = root.querySelector('#hs-main');
  let tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'decorations';
  const st = { q: params.get('q') || '', c: params.get('c') || '' };
  const data = {};
  const load = async (k) => { if (!data[k]) data[k] = await loadData(`extra/casa/${k}`); return data[k]; };

  const syncUrl = () => {
    const sp = new URLSearchParams({ tab });
    if (st.q) sp.set('q', st.q);
    if (st.c) sp.set('c', st.c);
    history.replaceState(null, '', `#homestead?${sp}`);
  };

  // lista com busca, um filtro e "Mostrar mais" (decorações e melhorias de guilda)
  function pagedList({ rows, card, filter, hint }) {
    main.innerHTML = `${hint ? `<p class="hist-desc">${esc(hint)}</p>` : ''}
      <div class="items-filters itm-filters">
        <input type="search" id="hs-q" class="items-search-input" value="${esc(st.q)}" placeholder="${esc(t('col.search'))}" aria-label="${esc(t('col.search'))}" />
        <select id="hs-c" class="items-search-input itm-select" aria-label="${esc(filter.label)}">
          <option value="">${esc(filter.label)}: ${esc(t('col.any'))}</option>
          ${filter.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}
        </select>
        <div class="items-stats"><span id="hs-count"></span></div>
      </div>
      <div id="hs-grid" class="items-grid itm-grid col-grid"></div>
      <div class="items-more itm-more" id="hs-more" hidden><button type="button" class="guide-chip itm-more-btn"></button><small class="items-more-info"></small></div>`;
    const input = main.querySelector('#hs-q');
    const sel = main.querySelector('#hs-c');
    const grid = main.querySelector('#hs-grid');
    const more = main.querySelector('#hs-more');
    const count = main.querySelector('#hs-count');
    if (filter.options.some(([v]) => v === st.c)) sel.value = st.c; else st.c = '';
    let cur = [];
    let shown = 0;
    const showMore = () => {
      const slice = cur.slice(shown, shown + PAGE);
      grid.insertAdjacentHTML('beforeend', slice.map(card).join(''));
      fillIcons(grid);
      shown += slice.length;
      more.hidden = shown >= cur.length;
      more.querySelector('button').textContent = t('itm.showMore', { n: Math.min(PAGE, cur.length - shown) });
      more.querySelector('small').textContent = t('itm.shownOf', { a: fmtNum(shown, 0), b: fmtNum(cur.length, 0) });
    };
    const apply = () => {
      const q = normalize(st.q.trim());
      cur = rows.filter((r) => (!q || r.hay.includes(q)) && (!st.c || filter.test(r, st.c)));
      count.textContent = t('col.count', { n: fmtNum(cur.length, 0) });
      grid.innerHTML = cur.length ? '' : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
      shown = 0;
      showMore();
    };
    let deb;
    input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { st.q = input.value; syncUrl(); apply(); }, 180); });
    sel.addEventListener('change', () => { st.c = sel.value; syncUrl(); apply(); });
    more.querySelector('button').addEventListener('click', showMore);
    apply();
  }

  // ---------------------------------------------------------------- homestead
  async function decorations() {
    const [list, cats] = await Promise.all([load('decorations'), load('decoration-categories')]);
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    const rows = list.map((d) => ({ ...d, hay: normalize(`${d.name} ${d.desc || ''}`) }));
    pagedList({
      rows,
      hint: t('hs.decoHint'),
      filter: { label: t('hs.category'), options: [...cats].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [String(c.id), c.name]), test: (r, v) => (r.cat || []).includes(Number(v)) },
      card: (d) => `<article class="item-card itm-card col-card"><div class="item-card-header itm-head">
          ${d.icon ? `<img class="item-card-icon itm-icon" src="${esc(iconUrl(d.icon))}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="item-card-icon itm-icon game-icon-empty"></span>'}
          <div class="item-card-title-section"><h3 class="item-card-title itm-name">${esc(d.name)}</h3>
          <span class="item-card-category">${esc([(d.cat || []).map((c) => catName.get(c)).filter(Boolean).join(', '), d.max ? t('hs.max', { n: d.max }) : ''].filter(Boolean).join(' · '))}</span></div>
        </div>${d.desc ? `<p class="col-text">${esc(d.desc)}</p>` : ''}</article>`
    });
  }

  async function glyphs() {
    const [list, idx] = await Promise.all([load('glyphs'), loadItemIndex().catch(() => ({ r: [] }))]);
    const names = new Map(idx.r.map((r) => [r[0], r[1]]));
    const slots = ['harvesting', 'logging', 'mining'];
    main.innerHTML = `<p class="hist-desc">${esc(t('hs.glyphsHint'))}</p>
      ${slots.map((s) => `<section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t(`hs.slot.${s}`))}</h2>
        <div class="items-grid itm-grid col-grid">${list.filter((g) => g.slot === s).map((g) => `<article class="item-card itm-card col-card">
          <button type="button" class="item-card-header itm-head" data-item-id="${g.item}" title="${esc(t('col.openItem'))}">
            <img class="item-card-icon itm-icon" data-icon-id="${g.item}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />
            <div class="item-card-title-section"><h3 class="item-card-title itm-name">${esc(names.get(g.item) || humanize(g.id))}</h3></div>
          </button></article>`).join('')}</div></section>`).join('')}`;
    fillIcons(main);
  }

  async function nodes() {
    const [list, cats] = await Promise.all([load('home-nodes'), load('home-cats')]);
    main.innerHTML = `<section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hs.nodes'))} <small class="pw-muted">${list.length}</small></h2>
        <p class="hist-desc">${esc(t('hs.nodesHint'))}</p>
        <ul class="hist-chests">${list.map((id) => `<li><span>${esc(humanize(id))}</span></li>`).join('')}</ul></section>
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hs.cats'))} <small class="pw-muted">${cats.length}</small></h2>
        <p class="hist-desc">${esc(t('hs.catsHint'))}</p>
        <ul class="hist-chests">${cats.map((c) => `<li><span>${esc(humanize(c.hint || `#${c.id}`))}</span><small class="pw-muted">#${c.id}</small></li>`).join('')}</ul></section>`;
  }

  // ---------------------------------------------------------------- guilda
  async function upgrades() {
    const list = await load('guild-upgrades');
    const byId = new Map(list.map((u) => [u.id, u]));
    const types = [...new Set(list.map((u) => u.type))].sort((a, b) => tr(`hs.type.${a}`, a).localeCompare(tr(`hs.type.${b}`, b)));
    const costHtml = (c) => {
      if (c.type === 'Coins') return `<li>${esc(coins(c.n))}</li>`;
      const label = `${fmtNum(c.n, 0)}× ${c.name || ''}`;
      return c.item
        ? `<li><button type="button" class="hs-cost" data-item-id="${c.item}"><img class="hs-cost-icon" data-icon-id="${c.item}" alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer" />${esc(label)}</button></li>`
        : `<li>${esc(label)}</li>`;
    };
    pagedList({
      rows: list.map((u) => ({ ...u, hay: normalize(`${u.name} ${u.desc || ''}`) })),
      hint: t('hs.upgradesHint'),
      filter: { label: t('col.fType'), options: types.map((x) => [x, tr(`hs.type.${x}`, x)]), test: (r, v) => r.type === v },
      card: (u) => `<article class="item-card itm-card col-card hs-up"><div class="item-card-header itm-head">
          ${u.icon ? `<img class="item-card-icon itm-icon" src="${esc(iconUrl(u.icon))}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="item-card-icon itm-icon game-icon-empty"></span>'}
          <div class="item-card-title-section"><h3 class="item-card-title itm-name">${esc(u.name)}</h3>
          <span class="item-card-category">${esc([tr(`hs.type.${u.type}`, u.type), u.level ? t('hs.guildLevel', { n: u.level }) : '', u.time ? t('hs.minutes', { n: u.time }) : ''].filter(Boolean).join(' · '))}</span></div>
        </div>
        ${u.desc ? `<p class="col-text">${esc(u.desc)}</p>` : ''}
        ${u.cost?.length ? `<ul class="hs-costs">${u.cost.map(costHtml).join('')}</ul>` : ''}
        ${u.pre?.length ? `<p class="col-text"><strong>${esc(t('hs.requires'))}:</strong> ${esc(u.pre.map((id) => byId.get(id)?.name || `#${id}`).join(', '))}</p>` : ''}
      </article>`
    });
  }

  async function permissions() {
    const list = await load('guild-permissions');
    main.innerHTML = `<p class="hist-desc">${esc(t('hs.permHint'))}</p>
      <div class="hist-cards">${list.map((p) => `<article class="hist-card"><h2 class="hist-h3">${esc(p.name)}</h2><p class="hist-desc">${esc(p.desc || '')}</p></article>`).join('')}</div>`;
  }

  async function emblems() {
    const [fg, bg] = await Promise.all([load('emblem-foregrounds'), load('emblem-backgrounds')]);
    const tile = (e) => (e.layers?.[0] ? `<li title="#${e.id}"><img src="${esc(iconUrl(e.layers[0]))}" alt="" width="64" height="64" loading="lazy" referrerpolicy="no-referrer" /></li>` : '');
    main.innerHTML = `<p class="hist-desc">${esc(t('hs.emblemsHint'))}</p>
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hs.bg'))} <small class="pw-muted">${bg.length}</small></h2><ul class="hs-emblems">${bg.map(tile).join('')}</ul></section>
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hs.fg'))} <small class="pw-muted">${fg.length}</small></h2><ul class="hs-emblems">${fg.map(tile).join('')}</ul></section>`;
  }

  async function render() {
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    main.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    try {
      await ({ decorations, glyphs, nodes, upgrades, permissions, emblems })[tab]();
    } catch (e) {
      main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    }
  }

  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    st.q = '';
    st.c = '';
    syncUrl();
    render();
  });
  main.addEventListener('click', (e) => {
    const it = e.target.closest('[data-item-id]');
    if (it) openItemModal(it.dataset.itemId);
  });
  await render();
  return null;
}
