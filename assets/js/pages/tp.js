// Trading Post (#mercado): preços ao vivo de compra e venda, com busca.
// Dados: assets/data/tp/index.json (tools/build_gw2_pages.py build_tp) = [id, nome, raridade, nível] dos itens vendáveis.
// Os preços, ícones e ofertas vêm na hora da API pública da ArenaNet (sem chave), só dos itens que estão na tela:
//   /v2/commerce/prices, /v2/items, /v2/commerce/listings/ID e /v2/commerce/exchange (câmbio de gemas).
// Endereço: #mercado?q=ectoplasm&item=19721
import { t, tCount } from '../i18n.js?v=gw-2c017605';
import { helpTip } from '../help-tip.js?v=gw-2c017605';
import { loadData, esc, normalize, fmtNum, gwIcon, chatButton } from '../data.js?v=gw-2c017605';
import { rarLabel } from '../crafting.js?v=gw-2c017605';

const API = 'https://api.guildwars2.com/v2/';
const PER_PAGE = 40;
const TAX = 0.85;   // o TP fica com 15% da venda (5% de anúncio + 10% de taxa)
const RARITIES = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
// materiais muito negociados: aparecem quando a busca está vazia
const POPULAR = [19721, 19976, 68063, 19685, 19701, 19712, 19725, 19746, 19745, 19735, 19737, 19747, 19748,
  24277, 24295, 24358, 24351, 24357, 24289, 24300, 24283, 46731, 46733, 46735, 46736];

async function api(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(API + path, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// cobre -> "1g 23s 45c" com as cores das moedas do jogo
export function coins(v) {
  if (v == null) return '<span class="tp-none">—</span>';
  const neg = v < 0;
  let n = Math.abs(Math.round(v));
  const g = Math.floor(n / 10000);
  const s = Math.floor((n % 10000) / 100);
  const c = n % 100;
  const parts = [];
  if (g) parts.push(`<span class="coin coin-g">${fmtNum(g, 0)}</span>`);
  if (s) parts.push(`<span class="coin coin-s">${s}</span>`);
  if (c || !parts.length) parts.push(`<span class="coin coin-c">${c}</span>`);
  return `<span class="coins${neg ? ' is-neg' : ''}">${neg ? '−' : ''}${parts.join('')}</span>`;
}

// código de chat de um item: [&AgH...] (tipo 2, quantidade 1, id em 3 bytes + 1 byte vazio)
export function itemChatCode(id) {
  const b = [2, 1, id & 255, (id >> 8) & 255, (id >> 16) & 255, (id >> 24) & 255];
  return `[&${btoa(String.fromCharCode(...b))}]`;
}

export async function initTpPage(root, params) {
  const search = root.querySelector('#tp-search');
  const rarSel = root.querySelector('#tp-rar');
  const count = root.querySelector('#tp-count');
  const body = root.querySelector('#tp-body');
  const pager = root.querySelector('#tp-pager');
  const updated = root.querySelector('#tp-updated');
  const gemsEl = root.querySelector('#tp-gems');
  const refresh = root.querySelector('#tp-refresh');
  let index;
  try {
    index = await loadData('tp/index');
  } catch (e) {
    body.innerHTML = `<tr><td colspan="4" class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</td></tr>`;
    return null;
  }
  const byId = new Map(index.map((r) => [r[0], r]));
  const keys = index.map((r) => normalize(r[1]));
  const prices = new Map();   // id -> {buys, sells}
  const info = new Map();     // id -> {icon}
  let lastUpdate = null;
  let page = 0;
  let open = Number(params.get('item')) || null;
  let token = 0;

  rarSel.innerHTML = `<option value="">${esc(t('tp.allRar'))}</option>${RARITIES.map((r) => `<option value="${r}" class="rar-${r}">${esc(rarLabel(r))}</option>`).join('')}`;
  if (params.get('q')) search.value = params.get('q');
  if (RARITIES.includes(params.get('rar'))) rarSel.value = params.get('rar');

  function matches() {
    const q = normalize(search.value.trim());
    const rar = rarSel.value;
    if (!q && !rar) {
      const pop = POPULAR.filter((id) => byId.has(id)).map((id) => byId.get(id));
      if (open && byId.has(open) && !POPULAR.includes(open)) pop.unshift(byId.get(open));
      return { rows: pop, popular: true };
    }
    const out = [];
    for (let i = 0; i < index.length; i++) {
      if ((!rar || index[i][2] === rar) && (!q || keys[i].includes(q))) out.push(index[i]);
    }
    // nome que começa com a busca vem primeiro
    if (q) out.sort((a, b) => (normalize(a[1]).startsWith(q) ? 0 : 1) - (normalize(b[1]).startsWith(q) ? 0 : 1));
    return { rows: out, popular: false };
  }

  async function fetchPrices(ids) {
    const need = ids.filter((id) => !prices.has(id));
    const needInfo = ids.filter((id) => !info.has(id));
    if (!need.length && !needInfo.length) return;
    const [p, it] = await Promise.all([
      need.length ? api(`commerce/prices?ids=${need.join(',')}`) : [],
      needInfo.length ? api(`items?ids=${needInfo.join(',')}`) : []
    ]);
    p.forEach((x) => prices.set(x.id, x));
    need.forEach((id) => { if (!prices.has(id)) prices.set(id, null); });
    it.forEach((x) => info.set(x.id, { icon: x.icon }));
    needInfo.forEach((id) => { if (!info.has(id)) info.set(id, {}); });
    lastUpdate = new Date();
  }

  const qtyLine = (side) => (side?.quantity ? `<small>${esc(side.quantity === 1 ? t('tp.qty1') : t('tp.qty', { n: fmtNum(side.quantity, 0) }))}</small>` : '');

  function rowHtml(r) {
    const [id, name, rar, lv] = r;
    const p = prices.get(id);
    const buy = p?.buys?.unit_price || null;
    const sell = p?.sells?.unit_price || null;
    const profit = buy && sell ? Math.floor(sell * TAX) - buy : null;
    const ic = info.get(id)?.icon;
    return `<tr class="tp-row rar-${esc(rar)}${open === id ? ' is-open' : ''}" data-tp-item="${id}" tabindex="0" aria-expanded="${open === id}">
        <td class="tp-item">${ic ? gwIcon(ic, 'tp-icon', '', 32) : '<span class="tp-icon tp-icon-empty"></span>'}
          <span class="tp-name"><strong>${esc(name)}</strong><small>${esc([rarLabel(rar), lv ? t('craft.level', { n: lv }) : ''].filter(Boolean).join(' · '))}</small></span></td>
        <td class="tp-num" data-label="${esc(t('tp.colBuy'))}">${p === undefined ? '<span class="tp-wait"></span>' : coins(buy)}${qtyLine(p?.buys)}</td>
        <td class="tp-num" data-label="${esc(t('tp.colSell'))}">${p === undefined ? '<span class="tp-wait"></span>' : coins(sell)}${qtyLine(p?.sells)}</td>
        <td class="tp-num tp-col-profit" data-label="${esc(t('tp.colProfit'))}">${profit == null ? '<span class="tp-none">—</span>' : coins(profit)}</td>
      </tr>${open === id ? `<tr class="tp-detail"><td colspan="4" id="tp-detail-${id}"><span class="tp-wait"></span></td></tr>` : ''}`;
  }

  function syncUrl() {
    const sp = new URLSearchParams();
    if (search.value.trim()) sp.set('q', search.value.trim());
    if (rarSel.value) sp.set('rar', rarSel.value);
    if (open) sp.set('item', open);
    const s = sp.toString();
    history.replaceState(null, '', `#mercado${s ? `?${s}` : ''}`);
  }

  async function render() {
    const my = ++token;
    const { rows, popular } = matches();
    const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
    page = Math.min(page, pages - 1);
    const slice = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
    count.textContent = popular ? t('tp.popular') : tCount('tp.count', rows.length);
    body.innerHTML = slice.length ? slice.map(rowHtml).join('') : `<tr><td colspan="4" class="items-no-results">${esc(t('common.noResults'))}</td></tr>`;
    pager.innerHTML = pages > 1 ? `<button type="button" class="guide-chip" data-page="-1"${page ? '' : ' disabled'}>‹</button>
      <span>${esc(t('tp.page', { n: page + 1, total: pages }))}</span>
      <button type="button" class="guide-chip" data-page="1"${page < pages - 1 ? '' : ' disabled'}>›</button>` : '';
    try {
      await fetchPrices(slice.map((r) => r[0]));
    } catch (e) {
      if (my !== token) return;
      updated.innerHTML = `<span class="items-error">${esc(t('tp.apiError'))}</span>`;
      return;
    }
    if (my !== token) return;
    body.innerHTML = slice.length ? slice.map(rowHtml).join('') : body.innerHTML;
    updated.textContent = lastUpdate ? t('tp.updated', { time: lastUpdate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : '';
    if (open && slice.some((r) => r[0] === open)) loadDetail(open);
  }

  // ofertas abertas (as 5 melhores de cada lado) e o código de chat
  async function loadDetail(id) {
    const cell = root.querySelector(`#tp-detail-${id}`);
    if (!cell) return;
    let l;
    try {
      l = await api(`commerce/listings/${id}`);
    } catch (e) {
      cell.innerHTML = `<span class="items-error">${esc(t('tp.apiError'))}</span>`;
      return;
    }
    if (!root.querySelector(`#tp-detail-${id}`)) return;
    const side = (list, title) => `<div class="tp-book"><h3>${esc(title)}</h3>${list?.length
      ? `<table><thead><tr><th>${esc(t('tp.price'))}</th><th>${esc(t('tp.units'))}</th></tr></thead><tbody>${list.slice(0, 5).map((o) => `<tr><td>${coins(o.unit_price)}</td><td>${esc(fmtNum(o.quantity, 0))}</td></tr>`).join('')}</tbody></table>`
      : `<p class="tp-none">${esc(t('tp.noOrders'))}</p>`}</div>`;
    cell.innerHTML = `<div class="tp-detail-in">
        ${side(l.buys, t('tp.buyOrders'))}
        ${side(l.sells, t('tp.sellOrders'))}
        <div class="tp-detail-side"><div class="help-head">${chatButton(itemChatCode(id))}${helpTip('tp.detailNote')}</div></div>
      </div>`;
  }

  async function loadGems() {
    try {
      const [toGems, toCoins] = await Promise.all([api('commerce/exchange/coins?quantity=1000000'), api('commerce/exchange/gems?quantity=400')]);
      gemsEl.innerHTML = `<span class="tp-gems-title">${esc(t('tp.gemsTitle'))}</span>
        <span>${coins(1000000)} → <strong>${esc(fmtNum(toGems.quantity, 0))}</strong> ${esc(t('tp.gems'))}</span>
        <span><strong>400</strong> ${esc(t('tp.gems'))} → ${coins(toCoins.quantity)}</span>`;
    } catch (e) {
      gemsEl.innerHTML = '';
    }
  }

  let debounce;
  search.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { page = 0; open = null; syncUrl(); render(); }, 200);
  });
  rarSel.addEventListener('change', () => { page = 0; open = null; syncUrl(); render(); });
  pager.addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (!b) return;
    page += Number(b.dataset.page);
    open = null;
    syncUrl();
    render();
    root.querySelector('.tp-table-wrap').scrollIntoView({ block: 'start' });
  });
  refresh.addEventListener('click', () => { prices.clear(); render(); loadGems(); });
  const toggle = (tr) => {
    const id = Number(tr.dataset.tpItem);
    open = open === id ? null : id;
    syncUrl();
    render();
  };
  body.addEventListener('click', (e) => {
    if (e.target.closest('.tp-detail')) return;
    const tr = e.target.closest('[data-tp-item]');
    if (tr) toggle(tr);
  });
  body.addEventListener('keydown', (e) => {
    const tr = e.target.closest('[data-tp-item]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(tr); }
  });

  // item pedido no endereço: procura pelo nome para a página dele aparecer
  if (open && byId.has(open) && !search.value) search.value = byId.get(open)[1];
  loadGems();
  await render();
  return null;
}
