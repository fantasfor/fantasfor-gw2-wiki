// Receitas e crafting (#receitas): as 9 disciplinas, com filtros por tipo e raridade, no mesmo jeito da wiki do
// Soulmask: cartões com os ingredientes em fichas (ícone, nome, ×quantidade), a disciplina no lugar da bancada,
// e a janela do item (crafting.js) ao clicar no item ou num ingrediente. A aba "Árvore de fabricação" (craft-tree.js)
// mostra tudo o que um item pede, até os materiais básicos.
// Dados: assets/data/rec/index.json, rec/<disciplina>.json e rec/all.json (tools/build_gw2_pages.py).
// Endereços: #receitas?d=weaponsmith&type=Sword&rar=Exotic&q=busca&r=RECEITA
//            #receitas?item=ITEM (abre a janela do item) · #receitas?tab=tree&item=ITEM&qty=N (árvore)
import { t, tCount } from '../i18n.js?v=gw-c92f238e';
import { loadData, esc, normalize, gwIcon, chatButton, fmtNum } from '../data.js?v=gw-c92f238e';
import { copyLinkButton } from '../share.js?v=gw-c92f238e';
import { typeLabel, rarLabel, recipeBlock, treeHash, openItemModal } from '../crafting.js?v=gw-c92f238e';
import { initCraftTree } from './craft-tree.js?v=gw-c92f238e';

export const DISCIPLINES = ['Armorsmith', 'Artificer', 'Chef', 'Huntsman', 'Jeweler', 'Leatherworker', 'Scribe', 'Tailor', 'Weaponsmith'];
const RARITIES = ['Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
const PAGE = 120;

export async function initRecipesPage(root, params) {
  const tabsEl = root.querySelector('#rec-tabs');
  const panelList = root.querySelector('#rec-panel-list');
  const panelTree = root.querySelector('#rec-panel-tree');
  const discEl = root.querySelector('#rec-discs');
  const input = root.querySelector('#rec-search');
  const typeSel = root.querySelector('#rec-type');
  const rarSel = root.querySelector('#rec-rar');
  const count = root.querySelector('#rec-count');
  const list = root.querySelector('#rec-list');
  let index;
  try {
    index = await loadData('rec/index');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const want = (params?.get('d') || '').toLowerCase();
  const state = {
    tab: params?.get('tab') === 'tree' ? 'tree' : 'list',
    d: DISCIPLINES.find((d) => d.toLowerCase() === want) || 'Weaponsmith',
    type: params?.get('type') || '', rar: params?.get('rar') || '', focus: params?.get('r') || '', limit: PAGE
  };
  if (params?.get('q')) input.value = params.get('q');
  let data = null;
  let treeReady = null;

  function syncUrl() {
    if (state.tab === 'tree') return; // a árvore cuida do próprio endereço
    const q = new URLSearchParams({ d: state.d.toLowerCase() });
    if (state.type) q.set('type', state.type);
    if (state.rar) q.set('rar', state.rar);
    if (input.value.trim()) q.set('q', input.value.trim());
    if (state.focus) q.set('r', state.focus);
    history.replaceState(null, '', `#receitas?${q}`);
  }

  function renderDiscs() {
    discEl.innerHTML = DISCIPLINES.map((d) => `<button type="button" class="guide-chip${state.d === d ? ' is-active' : ''}" aria-pressed="${state.d === d}" data-d="${d}">${esc(t(`rec.disc.${d}`))} <small>${fmtNum(index.counts[d] || 0, 0)}</small></button>`).join('');
  }

  function renderFilters() {
    const types = [...new Set(data.r.map((r) => r.type))].sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)));
    if (!types.includes(state.type)) state.type = '';
    typeSel.innerHTML = `<option value="">${esc(t('rec.typeAny'))}</option>${types.map((ty) => `<option value="${esc(ty)}"${ty === state.type ? ' selected' : ''}>${esc(typeLabel(ty))}</option>`).join('')}`;
    const rars = RARITIES.filter((r) => data.r.some((x) => data.items[x.out]?.[2] === r));
    if (!rars.includes(state.rar)) state.rar = '';
    rarSel.innerHTML = `<option value="">${esc(t('rec.rarAny'))}</option>${rars.map((r) => `<option value="${r}"${r === state.rar ? ' selected' : ''}>${esc(rarLabel(r))}</option>`).join('')}`;
  }

  // os cartões usam o mesmo formato da janela do item (crafting.js): itens e moedas da disciplina aberta
  const pageGraph = () => ({ items: data.items, cur: index.cur || {} });

  function cardHtml(r) {
    const out = data.items[r.out] || ['?', '', ''];
    const cat = [typeLabel(r.type), rarLabel(out[2])].filter(Boolean).join(' · ');
    return `<article class="item-card recipe-card rar-${esc(out[2])}" id="rec-${r.id}">
        <button type="button" class="item-card-header recipe-card-head" data-item-id="${esc(r.out)}">
          ${gwIcon(out[1], 'item-card-icon', '', 64)}
          <div class="item-card-title-section">
            <h3 class="item-card-title">${esc(out[0])}${r.n > 1 ? ` <small>×${esc(r.n)}</small>` : ''}</h3>
            <span class="item-card-category">${esc(cat)}</span>
          </div>
        </button>
        ${recipeBlock(pageGraph(), r, { chat: false })}
        ${r.guild ? `<p class="gp-note">${esc(t('rec.guild'))}</p>` : ''}
        <div class="item-card-meta item-card-meta-pad">
          ${chatButton(r.chat)}
          ${copyLinkButton(`#receitas?d=${state.d.toLowerCase()}&r=${r.id}`)}
          <a class="item-card-tree" href="${esc(treeHash(r.out))}">${esc(t('craft.seeTree'))}</a>
        </div>
      </article>`;
  }

  function renderList() {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    let shown = data.r.filter((r) => (!state.type || r.type === state.type)
      && (!state.rar || data.items[r.out]?.[2] === state.rar)
      && words.every((w) => r.hay.includes(w)));
    if (state.focus) shown = shown.filter((r) => String(r.id) === state.focus).concat(shown.filter((r) => String(r.id) !== state.focus));
    count.textContent = tCount('rec.count', shown.length);
    const more = shown.length > state.limit
      ? `<button type="button" class="map-btn rec-more" data-more>${esc(t('rec.more', { n: fmtNum(shown.length - state.limit, 0) }))}</button>` : '';
    list.innerHTML = shown.length
      ? `<div class="items-grid recipes-grid">${shown.slice(0, state.limit).map(cardHtml).join('')}</div>${more}`
      : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  async function openDisc(d) {
    state.d = d;
    list.innerHTML = `<div class="items-no-results">${esc(t('site.loading'))}</div>`;
    try {
      data = await loadData(`rec/${d.toLowerCase()}`);
    } catch (e) {
      list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
      return;
    }
    data.r.forEach((r) => {
      if (r.hay) return;
      const out = data.items[r.out] || [''];
      r.hay = normalize(`${out[0]} ${r.type} ${typeLabel(r.type)} ${r.ing.map(([id]) => data.items[id]?.[0] || '').join(' ')}`);
    });
    renderDiscs();
    renderFilters();
    renderList();
    syncUrl();
  }

  async function showTab(tab) {
    state.tab = tab;
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    panelList.hidden = tab !== 'list';
    panelTree.hidden = tab !== 'tree';
    if (tab === 'tree') {
      treeReady = treeReady || initCraftTree(root, params);
      await treeReady;
    } else {
      if (!data) await openDisc(state.d);
      syncUrl();
    }
  }

  discEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    Object.assign(state, { type: '', rar: '', focus: '', limit: PAGE });
    input.value = '';
    openDisc(b.dataset.d);
  });
  typeSel.addEventListener('change', () => { Object.assign(state, { type: typeSel.value, focus: '', limit: PAGE }); renderList(); syncUrl(); });
  rarSel.addEventListener('change', () => { Object.assign(state, { rar: rarSel.value, focus: '', limit: PAGE }); renderList(); syncUrl(); });
  input.addEventListener('input', () => { Object.assign(state, { focus: '', limit: PAGE }); renderList(); syncUrl(); });
  tabsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b && b.dataset.tab !== state.tab) showTab(b.dataset.tab); });
  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { state.limit += PAGE * 2; renderList(); return; }
    // item do cartão ou ingrediente: abre a janela do item (como no Soulmask)
    const c = e.target.closest('[data-item-link], [data-item-id]');
    if (c) { e.preventDefault(); openItemModal(c.dataset.itemLink || c.dataset.itemId); }
  });

  await showTab(state.tab);
  // #receitas?item=ID (link copiado da janela do item): abre a janela por cima da lista
  if (state.tab === 'list' && params?.get('item')) openItemModal(params.get('item'));
  if (state.tab === 'list' && state.focus) {
    const el = list.querySelector(`#rec-${CSS.escape(state.focus)}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); return { keepScroll: true }; }
  }
  return null;
}
