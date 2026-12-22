// Trading Post (#mercado): preços ao vivo de compra e venda, com busca.
// Dados: assets/data/tp/index.json (tools/build_gw2_pages.py build_tp) = [id, nome, raridade, nível] dos itens vendáveis.
// Os preços, ícones e ofertas vêm na hora da API pública da ArenaNet (sem chave), só dos itens que estão na tela:
//   /v2/commerce/prices, /v2/items, /v2/commerce/listings/ID e /v2/commerce/exchange (câmbio de gemas).
// Variação e histórico de preço: DataWars2 (api.datawars2.ie, API pública e gratuita de Silveress, que coleta os preços da API
// oficial a cada hora desde 2012; https://gitlab.com/Silvers_Gw2/Documentation/gw2_api). O site só lê, no navegador:
//   /gw2/v1/items/json?ids=... (médias de 24 h e 7 dias dos itens da tela, um pedido por página)
//   /gw2/v2/history/hourly/json e /gw2/v2/history/json (histórico do item aberto, por hora ou por dia)
// Endereço: #mercado?q=ectoplasm&item=19721
import { t, tCount, locale } from '../i18n.js?v=gw-1683410c';
import { helpTip } from '../help-tip.js?v=gw-1683410c';
import { loadData, esc, normalize, fmtNum, gwIcon, chatButton } from '../data.js?v=gw-1683410c';
import { rarLabel } from '../crafting.js?v=gw-1683410c';

const API = 'https://api.guildwars2.com/v2/';
const DW2 = 'https://api.datawars2.ie/gw2/';
const DW2_SITE = 'https://datawars2.ie/';
// períodos do gráfico: chave, dias e se usa o histórico por hora (só o de 7 dias)
const PERIODS = [['7d', 7, true], ['30d', 30, false], ['90d', 90, false], ['1y', 365, false]];
const PER_PAGE = 40;
const TAX = 0.85;   // o TP fica com 15% da venda (5% de anúncio + 10% de taxa)
const RARITIES = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
// materiais muito negociados: aparecem quando a busca está vazia
const POPULAR = [19721, 19976, 68063, 19685, 19701, 19712, 19725, 19746, 19745, 19735, 19737, 19747, 19748,
  24277, 24295, 24358, 24351, 24357, 24289, 24300, 24283, 46731, 46733, 46735, 46736];

async function api(path, base = API) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(base + path, { signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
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

// variação em % (atual contra a referência); null quando falta um dos dois
const pct = (now, ref) => (now && ref ? ((now - ref) / ref) * 100 : null);
function pctHtml(v, label) {
  if (v == null || !Number.isFinite(v)) return `<span class="tp-trend is-none"><small>${esc(label)}</small>—</span>`;
  const cls = Math.abs(v) < 0.5 ? 'is-flat' : v > 0 ? 'is-up' : 'is-down';
  const arrow = cls === 'is-flat' ? '' : v > 0 ? '▲' : '▼';
  return `<span class="tp-trend ${cls}"><small>${esc(label)}</small>${arrow}${esc(fmtNum(Math.abs(v), 1))}%</span>`;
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
    body.innerHTML = `<tr><td colspan="5" class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</td></tr>`;
    return null;
  }
  const byId = new Map(index.map((r) => [r[0], r]));
  const keys = index.map((r) => normalize(r[1]));
  const prices = new Map();   // id -> {buys, sells}
  const info = new Map();     // id -> {icon}
  const trend = new Map();    // id -> médias da DataWars2 ({'1d_sell_price_avg', '7d_sell_price_avg', ...}) ou null
  const hist = new Map();     // 'id|período' -> [{date, buy_price_avg, sell_price_avg}]
  let period = '7d';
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

  // médias de 24 h e 7 dias (DataWars2): se a fonte falhar, a coluna mostra "—" e o resto da página segue
  async function fetchTrend(ids) {
    const need = ids.filter((id) => !trend.has(id));
    if (!need.length) return;
    try {
      const rows = await api(`v1/items/json?beautify=min&fields=id,1d_buy_price_avg,1d_sell_price_avg,7d_buy_price_avg,7d_sell_price_avg&ids=${need.join(',')}`, DW2);
      (Array.isArray(rows) ? rows : []).forEach((x) => trend.set(x.id, x));
    } catch (e) { /* sem variação */ }
    need.forEach((id) => { if (!trend.has(id)) trend.set(id, null); });
  }

  // preço de venda atual contra a média de 24 h e de 7 dias (o de compra, se ninguém estiver vendendo)
  function trendCell(id, p) {
    const tr = trend.get(id);
    if (tr === undefined || p === undefined) return '<span class="tp-wait"></span>';
    const k = p?.sells?.unit_price ? 'sell' : 'buy';
    const now = k === 'sell' ? p.sells.unit_price : p?.buys?.unit_price;
    return `<span class="tp-trends">${pctHtml(pct(now, tr?.[`1d_${k}_price_avg`]), t('tp.d1'))}${pctHtml(pct(now, tr?.[`7d_${k}_price_avg`]), t('tp.d7'))}</span>`;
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
        <td class="tp-num tp-col-trend" data-label="${esc(t('tp.colTrend'))}">${trendCell(id, p)}</td>
      </tr>${open === id ? `<tr class="tp-detail"><td colspan="5" id="tp-detail-${id}"><span class="tp-wait"></span></td></tr>` : ''}`;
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
    body.innerHTML = slice.length ? slice.map(rowHtml).join('') : `<tr><td colspan="5" class="items-no-results">${esc(t('common.noResults'))}</td></tr>`;
    pager.innerHTML = pages > 1 ? `<button type="button" class="guide-chip" data-page="-1"${page ? '' : ' disabled'}>‹</button>
      <span>${esc(t('tp.page', { n: page + 1, total: pages }))}</span>
      <button type="button" class="guide-chip" data-page="1"${page < pages - 1 ? '' : ' disabled'}>›</button>` : '';
    try {
      await Promise.all([fetchPrices(slice.map((r) => r[0])), fetchTrend(slice.map((r) => r[0]))]);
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
      </div>
      <div class="tp-hist" id="tp-hist-${id}">
        <div class="tp-hist-head">
          <h3>${esc(t('tp.histTitle'))}</h3>
          <div class="tp-hist-periods" role="group" aria-label="${esc(t('tp.histPeriod'))}">${PERIODS.map(([k]) => `<button type="button" class="guide-chip" data-hist-period="${k}" aria-pressed="${k === period}">${esc(t(`tp.p.${k}`))}</button>`).join('')}</div>
        </div>
        <div class="tp-hist-body"><span class="tp-wait"></span></div>
        <p class="tp-hist-src">${t('tp.histSrc', { link: `<a href="${DW2_SITE}tradepost/item/${id}" target="_blank" rel="noopener">DataWars2</a>` })}</p>
      </div>`;
    loadHistory(id);
  }

  // ---------------------------------------------------------------- histórico (gráfico de compra e venda)
  async function loadHistory(id) {
    const box = root.querySelector(`#tp-hist-${id} .tp-hist-body`);
    if (!box) return;
    root.querySelectorAll(`#tp-hist-${id} [data-hist-period]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.histPeriod === period)));
    const per = period;
    const [, days, hourly] = PERIODS.find(([k]) => k === per);
    const key = `${id}|${per}`;
    if (!hist.has(key)) {
      box.innerHTML = '<span class="tp-wait"></span>';
      const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);   // a fonte só aceita a data inteira (com a hora cortada ela devolve vazio)
      try {
        const rows = await api(`v2/history/${hourly ? 'hourly/' : ''}json?itemID=${id}&fields=date,buy_price_avg,sell_price_avg&start=${encodeURIComponent(start)}`, DW2);
        hist.set(key, (Array.isArray(rows) ? rows : []).filter((r) => r.date).sort((a, b) => a.date.localeCompare(b.date)));
      } catch (e) {
        if (box.isConnected && per === period) box.innerHTML = `<p class="items-error">${esc(t('tp.histError'))}</p>`;
        return;
      }
    }
    if (!box.isConnected || per !== period) return;
    const rows = hist.get(key);
    box.innerHTML = rows.length > 1 ? chartHtml(rows, hourly, per) : `<p class="tp-none">${esc(t('tp.histEmpty'))}</p>`;
    const svg = box.querySelector('svg');
    if (svg) hookChart(box, svg, rows, hourly);
  }

  const W = 640;
  const H = 220;
  const PAD = { l: 4, r: 4, t: 12, b: 8 };
  function scales(rows) {
    const vals = rows.flatMap((r) => [r.buy_price_avg, r.sell_price_avg]).filter((v) => v > 0);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (lo === hi) { lo *= 0.95; hi *= 1.05; }
    const m = (hi - lo) * 0.08;
    lo = Math.max(0, lo - m);
    hi += m;
    const x = (i) => PAD.l + (i / (rows.length - 1)) * (W - PAD.l - PAD.r);
    const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    return { lo, hi, x, y };
  }
  const fmtDate = (iso, hourly) => new Date(iso).toLocaleString(locale(), hourly
    ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' });
  function chartHtml(rows, hourly, per) {
    const { lo, hi, x, y } = scales(rows);
    const line = (k) => {
      let d = '';
      let pen = false;
      rows.forEach((r, i) => {
        const v = r[k];
        if (!(v > 0)) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      return d;
    };
    const first = (k) => rows.find((r) => r[k] > 0)?.[k];
    const last = (k) => [...rows].reverse().find((r) => r[k] > 0)?.[k];
    const gy = (f) => (PAD.t + f * (H - PAD.t - PAD.b)).toFixed(1);
    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${gy(f)}" y2="${gy(f)}" />`).join('');
    return `<div class="tp-hist-stats">
        <span class="tp-hist-key is-sell"><i></i>${esc(t('tp.colSell'))} ${pctHtml(pct(last('sell_price_avg'), first('sell_price_avg')), t(`tp.p.${per}`))}</span>
        <span class="tp-hist-key is-buy"><i></i>${esc(t('tp.colBuy'))} ${pctHtml(pct(last('buy_price_avg'), first('buy_price_avg')), t(`tp.p.${per}`))}</span>
        <span class="tp-hist-range">${esc(t('tp.histRange'))} ${coins(Math.round(lo))} – ${coins(Math.round(hi))}</span>
      </div>
      <div class="tp-hist-chart">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t('tp.histTitle'))}">
          <g class="tp-hist-grid">${grid}</g>
          <path class="tp-hist-line is-sell" d="${line('sell_price_avg')}" />
          <path class="tp-hist-line is-buy" d="${line('buy_price_avg')}" />
          <line class="tp-hist-cursor" x1="0" x2="0" y1="${PAD.t}" y2="${H - PAD.b}" visibility="hidden" />
        </svg>
        <div class="tp-hist-tip" hidden></div>
      </div>
      <div class="tp-hist-x"><span>${esc(fmtDate(rows[0].date, hourly))}</span><span>${esc(fmtDate(rows[rows.length - 1].date, hourly))}</span></div>`;
  }
  // passar o mouse (ou tocar) no gráfico mostra a data e os preços daquele ponto
  function hookChart(box, svg, rows, hourly) {
    const tip = box.querySelector('.tp-hist-tip');
    const cur = svg.querySelector('.tp-hist-cursor');
    const { x } = scales(rows);
    const show = (ev) => {
      const rc = svg.getBoundingClientRect();
      const fx = ((ev.clientX - rc.left) / rc.width) * W;
      const i = Math.max(0, Math.min(rows.length - 1, Math.round(((fx - PAD.l) / (W - PAD.l - PAD.r)) * (rows.length - 1))));
      const r = rows[i];
      cur.setAttribute('x1', x(i));
      cur.setAttribute('x2', x(i));
      cur.setAttribute('visibility', 'visible');
      tip.innerHTML = `<strong>${esc(fmtDate(r.date, hourly))}</strong><span class="is-sell">${esc(t('tp.colSell'))} ${coins(r.sell_price_avg || null)}</span><span class="is-buy">${esc(t('tp.colBuy'))} ${coins(r.buy_price_avg || null)}</span>`;
      tip.hidden = false;
      const left = (x(i) / W) * rc.width;
      tip.style.left = `${Math.min(Math.max(left, 80), rc.width - 80)}px`;
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); });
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
  refresh.addEventListener('click', () => { prices.clear(); trend.clear(); hist.clear(); render(); loadGems(); });
  const toggle = (tr) => {
    const id = Number(tr.dataset.tpItem);
    open = open === id ? null : id;
    syncUrl();
    render();
  };
  body.addEventListener('click', (e) => {
    const pb = e.target.closest('[data-hist-period]');
    if (pb) {
      period = pb.dataset.histPeriod;
      loadHistory(Number(pb.closest('.tp-hist').id.replace('tp-hist-', '')));
      return;
    }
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
