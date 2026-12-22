// Mystic Forge (#forja): guia escrito por nós com os usos mais comuns da Forja Mística e, embaixo, a lista de todas
// as receitas (dados da Guild Wars 2 Wiki, GFDL 1.3; a árvore de cada uma fica na aba Crafting). Os itens citados em cada uso vêm do índice local
// (assets/data/items/index.json, achados pelo nome) e o preço vem ao vivo do Trading Post (api.guildwars2.com).
import { t } from '../i18n.js?v=gw-1683410c';
import { esc, fmtNum, loadData, normalize, gwIcon } from '../data.js?v=gw-1683410c';
import { loadItemIndex, BIT, fillIcons, itemTypeLabel } from './items.js?v=gw-1683410c';
import { rarLabel, ingredientChip, wikiUrl, treeHash } from '../crafting.js?v=gw-1683410c';

const API = 'https://api.guildwars2.com/v2/';

// cada uso: chave do texto (forge.<k>.title / .text) e os itens que ele cita (nome em inglês, como na API)
const USES = [
  { k: 'clover', items: ['Mystic Clover', 'Mystic Coin', 'Glob of Ectoplasm', 'Obsidian Shard'] },
  { k: 'promote', items: ['Philosopher\'s Stone', 'Pile of Crystalline Dust', 'Vial of Powerful Blood', 'Vial of Potent Blood'] },
  { k: 'legendary', items: ['Gift of Fortune', 'Gift of Mastery', 'Mystic Clover', 'Glob of Ectoplasm'] },
  { k: 'gamble', items: [] },
  { k: 'upgrades', items: [] },
  { k: 'gemstones', items: ['Amalgamated Gemstone', 'Mystic Coin'] }
];

function coins(v) {
  if (v == null) return '—';
  const g = Math.floor(v / 10000);
  const s = Math.floor((v % 10000) / 100);
  const c = v % 100;
  const parts = [];
  if (g) parts.push(`<span class="coin coin-g">${fmtNum(g, 0)}</span>`);
  if (s) parts.push(`<span class="coin coin-s">${s}</span>`);
  if (c || !parts.length) parts.push(`<span class="coin coin-c">${c}</span>`);
  return `<span class="coins">${parts.join('')}</span>`;
}

// ------------------------------------------------------------------ todas as receitas
// forge.json: r = receitas com todos os ids (as mesmas da árvore do Crafting); g = receitas em que um ingrediente é
// "qualquer um de um grupo" (ex.: Exotic staff), guardado como texto. Busca e filtros valem sobre a lista inteira;
// a tela mostra em blocos de PAGE ("Mostrar mais"), para não travar o navegador.
const PAGE = 40;
const RAR_ORDER = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
const TOP_INGS = 30;   // ingredientes mais usados no filtro "Ingrediente"

const hasParams = (params) => [...(params?.keys?.() || [])].length > 0;

async function initAllRecipes(root, params, idx) {
  const search = root.querySelector('#fg-search');
  const typeSel = root.querySelector('#fg-type');
  const rarSel = root.querySelector('#fg-rar');
  const ingSel = root.querySelector('#fg-ing');
  const sortSel = root.querySelector('#fg-sort');
  const count = root.querySelector('#fg-count');
  const listEl = root.querySelector('#fg-list');
  const moreWrap = root.querySelector('#fg-more');
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');
  let data;
  try {
    data = await loadData('craft/forge');
  } catch (e) {
    listEl.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    count.textContent = '';
    return;
  }
  const items = data.items || {};
  const g = { items, cur: {} };
  // tipo e "vende no TP" vêm do índice da aba Itens (id -> linha)
  const byId = new Map((idx?.r || []).map((r) => [r[0], r]));
  const types = idx?.types || [];
  const nameOf = (id) => {
    if (typeof id !== 'number') return id;          // ingrediente genérico: o nome do grupo
    return items[id]?.[0] || byId.get(id)?.[1] || String(id);
  };
  const rarOf = (id) => items[id]?.[2] || (byId.get(id) ? idx.rar[byId.get(id)[3]] : '');
  const typeOf = (id) => { const r = byId.get(id); return r ? types[r[2]] || '' : ''; };

  const all = [...(data.r || []).map((x) => [...x, false]), ...(data.g || []).map((x) => [...x, true])].map(([out, n, ing, page, gen], i) => ({
    i, out, n, ing, page, gen,
    name: nameOf(out),
    rar: rarOf(out),
    type: typeOf(out),
    // receita que usa o próprio item (promoções, sorteios) não entra na árvore do Crafting; a genérica também não
    tree: !gen && !ing.some(([iid]) => iid === out),
    hay: normalize([nameOf(out), ...ing.map(([iid]) => nameOf(iid))].join(' | ')),
  }));
  const total = all.length;

  // filtros: só as opções que existem na lista
  const typeList = [...new Set(all.map((r) => r.type).filter(Boolean))].map((ty) => [ty, itemTypeLabel(ty)]).sort((a, b) => a[1].localeCompare(b[1]));
  typeSel.innerHTML = `<option value="">${esc(t('itm.allTypes'))}</option>${typeList.map(([ty, l]) => `<option value="${esc(ty)}">${esc(l)}</option>`).join('')}`;
  const rars = RAR_ORDER.filter((r) => all.some((x) => x.rar === r));
  rarSel.innerHTML = `<option value="">${esc(t('tp.allRar'))}</option>${rars.map((r) => `<option value="${esc(r)}">${esc(rarLabel(r))}</option>`).join('')}`;
  const ingCount = new Map();
  all.forEach((r) => new Set(r.ing.map(([iid]) => iid)).forEach((iid) => { if (typeof iid === 'number') ingCount.set(iid, (ingCount.get(iid) || 0) + 1); }));
  const topIngs = [...ingCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_INGS)
    .sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0])));
  ingSel.innerHTML = `<option value="">${esc(t('forge.ingAll'))}</option>${topIngs.map(([iid, c]) => `<option value="${iid}">${esc(nameOf(iid))} (${fmtNum(c, 0)})</option>`).join('')}`;
  sortSel.innerHTML = ['name', 'rar', 'ings'].map((k) => `<option value="${k}">${esc(t(`forge.sort.${k}`))}</option>`).join('');

  // estado inicial pelo endereço: #forja?q=clover&type=Weapon&rar=Exotic&ing=19675&sort=rar
  search.value = params?.get('q') || '';
  if (params?.get('type')) typeSel.value = params.get('type');
  if (params?.get('rar')) rarSel.value = params.get('rar');
  if (params?.get('ing')) ingSel.value = params.get('ing');
  if (params?.get('sort')) sortSel.value = params.get('sort');
  if (!sortSel.value) sortSel.value = 'name';

  const anyChip = (nm, n) => `<span class="ing-chip ing-cur ing-any" title="${esc(t('forge.anyTip'))}"><span class="ing-name">${esc(nm)}</span><small class="ing-tag">${esc(t('forge.any'))}</small><span class="ing-n">×${esc(fmtNum(n, 0))}</span></span>`;
  const card = (r) => {
    const [, icon] = items[r.out] || [];
    const ings = r.ing.map(([iid, n]) => (typeof iid === 'number' ? ingredientChip(g, iid, n) : anyChip(iid, n))).join('');
    return `<article class="forge-rec${r.rar ? ` rar-${esc(r.rar)}` : ''}">
        <header class="forge-rec-head">
          <a href="#itens?item=${r.out}" class="forge-rec-out" data-item-link="${r.out}">${gwIcon(icon, 'forge-rec-icon', '', 40)}
            <span><strong>${esc(r.name)}</strong><small>${esc([rarLabel(r.rar), r.type ? itemTypeLabel(r.type) : ''].filter(Boolean).join(' · '))}</small></span></a>
          ${r.n > 1 ? `<span class="forge-rec-yield">${esc(t('craft.yields', { n: fmtNum(r.n, 0) }))}</span>` : ''}
        </header>
        <div class="forge-rec-ings">${ings}</div>
        <footer class="forge-rec-foot">
          ${r.tree ? `<a class="guide-chip" href="${esc(treeHash(r.out))}">${esc(t('forge.toTree'))}</a>` : ''}
          <a class="wiki-src" href="${esc(wikiUrl(r.page))}" target="_blank" rel="noopener" title="${esc(t('cr.wikiTitle'))}">${esc(t('cr.wikiSrc'))}</a>
        </footer>
      </article>`;
  };

  let current = [];
  let shown = 0;
  function more() {
    const slice = current.slice(shown, shown + PAGE);
    listEl.insertAdjacentHTML('beforeend', slice.map(card).join(''));
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('itm.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('itm.shownOf', { a: fmtNum(shown, 0), b: fmtNum(current.length, 0) });
  }
  const rarIdx = (r) => RAR_ORDER.indexOf(r);
  function apply() {
    const q = normalize(search.value.trim());
    const ty = typeSel.value;
    const ra = rarSel.value;
    const ing = Number(ingSel.value) || 0;
    const out = all.filter((r) => (!q || r.hay.includes(q)) && (!ty || r.type === ty) && (!ra || r.rar === ra)
      && (!ing || r.ing.some(([iid]) => iid === ing)));
    const by = sortSel.value;
    out.sort((a, b) => (q ? (normalize(a.name).startsWith(q) ? 0 : 1) - (normalize(b.name).startsWith(q) ? 0 : 1) : 0)
      || (by === 'rar' ? rarIdx(b.rar) - rarIdx(a.rar) : by === 'ings' ? b.ing.length - a.ing.length : 0)
      || a.name.localeCompare(b.name) || a.i - b.i);
    current = out;
    shown = 0;
    listEl.innerHTML = out.length ? '' : `<p class="wb-empty">${esc(t('forge.none'))}</p>`;
    count.textContent = out.length === total
      ? t('forge.countAll', { n: fmtNum(total, 0) })
      : t('forge.countOf', { n: fmtNum(out.length, 0), total: fmtNum(total, 0) });
    more();
    // endereço com os filtros (para compartilhar), sem criar entrada nova no histórico
    const p = new URLSearchParams();
    if (search.value.trim()) p.set('q', search.value.trim());
    if (ty) p.set('type', ty);
    if (ra) p.set('rar', ra);
    if (ing) p.set('ing', String(ing));
    if (by !== 'name') p.set('sort', by);
    const h = `#forja${p.toString() ? `?${p}` : ''}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  let timer = 0;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 150); });
  [typeSel, rarSel, ingSel, sortSel].forEach((s) => s.addEventListener('change', apply));
  moreBtn.addEventListener('click', more);
  apply();
  // veio com filtros no endereço: desce até a lista (initForgePage pede ao main.js para não voltar ao topo)
  if (hasParams(params)) root.querySelector('#forge-all')?.scrollIntoView({ block: 'start' });
}

export async function initForgePage(root, params) {
  const list = root.querySelector('#forge-list');
  const updated = root.querySelector('#forge-updated');
  let idx = null;
  try {
    idx = await loadItemIndex();
  } catch (e) {
    idx = null;   // sem o índice a página ainda mostra os textos
  }
  // nome -> linha do índice (o primeiro vendável, senão o de menor id)
  const byName = new Map();
  if (idx) {
    for (const r of idx.r) {
      const old = byName.get(r[1]);
      if (!old || (!(old[5] & BIT.tp) && (r[5] & BIT.tp))) byName.set(r[1], r);
    }
  }
  const rowsOf = (names) => names.map((n) => byName.get(n)).filter(Boolean);

  const chip = (r) => {
    const rar = idx.rar[r[3]];
    return `<li class="forge-item rar-${esc(rar)}">
        <a href="#itens?item=${r[0]}" class="forge-item-link" data-item-link="${r[0]}"><img class="forge-icon" data-icon-id="${r[0]}" alt="" width="36" height="36" referrerpolicy="no-referrer" />
          <span><strong>${esc(r[1])}</strong><small>${esc(rarLabel(rar))}</small></span></a>
        <span class="forge-price" data-price="${r[0]}">${r[5] & BIT.tp ? '<span class="tp-wait"></span>' : esc(t('forge.notTradable'))}</span>
      </li>`;
  };

  list.innerHTML = USES.map((u) => {
    const rows = rowsOf(u.items);
    return `<article class="gp-card forge-card">
        <header><div class="gp-title"><h2>${esc(t(`forge.${u.k}.title`))}</h2></div></header>
        <p class="gp-desc">${esc(t(`forge.${u.k}.text`))}</p>
        ${rows.length ? `<ul class="forge-items">${rows.map(chip).join('')}</ul>` : ''}
      </article>`;
  }).join('');

  fillIcons(list);
  root.addEventListener('click', (e) => {
    const sc = e.target.closest('a[data-scroll]');   // "lista de todas as receitas", no texto da fonte
    if (sc) { e.preventDefault(); root.querySelector(`#${sc.dataset.scroll}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const a = e.target.closest('[data-item-link]');
    if (!a || !window.openItemModal) return;
    e.preventDefault();
    window.openItemModal(a.dataset.itemLink);
  });
  initAllRecipes(root, params, idx);   // a lista completa não espera os preços do guia
  const keep = hasParams(params) ? { keepScroll: true } : null;   // com filtros no endereço, fica na lista

  // preço ao vivo (menor oferta de venda) dos itens vendáveis citados
  const ids = [...new Set([...list.querySelectorAll('[data-price]')].filter((el) => el.querySelector('.tp-wait'))
    .map((el) => Number(el.dataset.price)))];
  if (!ids.length) return keep;
  try {
    const r = await fetch(`${API}commerce/prices?ids=${ids.join(',')}`, { credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const prices = new Map((await r.json()).map((p) => [p.id, p]));
    list.querySelectorAll('[data-price]').forEach((el) => {
      const p = prices.get(Number(el.dataset.price));
      if (p) el.innerHTML = `<small>${esc(t('tp.colSell'))}</small>${coins(p.sells?.unit_price || null)}`;
    });
    updated.textContent = t('tp.updated', { time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  } catch (e) {
    list.querySelectorAll('[data-price] .tp-wait').forEach((el) => { el.parentElement.textContent = '—'; });
    updated.textContent = t('tp.apiError');
  }
  return keep;
}
