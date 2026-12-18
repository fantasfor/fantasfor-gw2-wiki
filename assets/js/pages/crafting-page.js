// Crafting (#crafting): a árvore de fabricação completa de um item, da bancada (API oficial) e da Mystic Forge
// (Guild Wars 2 Wiki, GFDL 1.3), até os materiais. Cada nó pode trocar de receita ou "não fabricar" (comprar/obter).
// À esquerda, a lista de compras: os materiais somados para a quantidade escolhida, com mercador (NPC, moeda e
// preço, link para a página na wiki), preço ao vivo no Trading Post ou "obtido jogando", e o custo total por moeda.
// No mesmo formato da Bancada de trabalho da wiki do Soulmask (produto no topo, materiais embaixo ligados por linhas).
// Endereço: #crafting?item=30699&qty=1 (os antigos #receitas?tab=tree&item=... também chegam aqui, pelo main.js)
import { t } from '../i18n.js?v=gw-63ad2385';
import { helpTip } from '../help-tip.js?v=gw-63ad2385';
import { esc, normalize, gwIcon, fmtNum, chatButton } from '../data.js?v=gw-63ad2385';
import { loadVendorIndex, svcLabel } from './vendors.js?v=gw-63ad2385';
import { loadItemIndex } from './items.js?v=gw-63ad2385';
import { loadCraft, loadVendors, itemOf, rarLabel, treeHash, costHtml, wikiUrl, wikiSearchUrl, vendorName } from '../crafting.js?v=gw-63ad2385';
// "Usar o que tenho na conta": a mesma chave salva na aba Personagem e a mesma chamada segura (só api.guildwars2.com,
// ?access_token= da própria chamada, sem cookies nem referrer). A chave nunca vai para o endereço da página.
import { readApiKey, apiCall, errorText } from './character.js?v=gw-63ad2385';

// "Comprar de:" (item -> 'tp' | 'n:<grupo>:<mercador>') e "Tenho" digitado (item -> quantidade), no navegador
const BUY_STORE = 'gw2-craft-buy';
const HAVE_STORE = 'gw2-craft-have';
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } };
// conta lida da API (fica na memória enquanto o site está aberto; não é guardada)
let ACCT = null;      // { items: Map(id -> quantidade), wallet: Map('c<id>' -> valor) | null, missing: [], chars }
let USE_ACCT = false;

const MAX_DEPTH = 10;
const DEFAULT_ITEM = 30699;                         // Bolt (lendária): o exemplo pedido
const EXAMPLES = [30699, 19626, 19675, 46738];      // Bolt, Gift of Fortune, Mystic Clover, Deldrimor Steel Ingot
const BUY = -1;                                     // escolha "não fabricar"

export async function initCraftingPage(root, params) {
  const search = root.querySelector('#wb-search');
  const suggest = root.querySelector('#wb-suggest');
  const qtyEl = root.querySelector('#wb-qty');
  const out = root.querySelector('#wb-result');          // lista de compras (coluna da esquerda)
  const treeArea = root.querySelector('#wb-tree-area');  // árvore (coluna da direita)
  const main = root.querySelector('#wb-main');
  const titleEl = root.querySelector('#wb-tree-title');
  const hintEl = root.querySelector('#wb-hint');
  const exEl = root.querySelector('#cr-examples');

  // no PC, as duas colunas ocupam a altura que sobra na tela (sem rolar a página); no celular, empilham
  function fitHeight() {
    if (!main.isConnected) { window.removeEventListener('resize', fitHeight); return; }
    const top = main.getBoundingClientRect().top + window.scrollY;
    main.style.setProperty('--wb-h', `${Math.max(480, window.innerHeight - top - 16)}px`);
  }
  window.addEventListener('resize', fitHeight);

  let g;
  let vd;
  let onTp = new Set();   // itens vendáveis no Trading Post (bit 1 do índice da aba Itens)
  try {
    let idx;
    [g, vd, idx] = await Promise.all([loadCraft(), loadVendors(), loadItemIndex().catch(() => ({ r: [] }))]);
    onTp = new Set(idx.r.filter((r) => r[5] & 1).map((r) => r[0]));
  } catch (e) {
    treeArea.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const items = { ...vd.items, ...g.items };
  const gg = { ...g, items };
  const it = (id) => itemOf(gg, id);
  const name = (id) => it(id)[0];
  const rarCls = (id) => { const r = it(id)[2]; return r ? ` rar-${esc(r)}` : ''; };
  const craftable = [...g.byOut.keys()].map((id) => ({ id, hay: normalize(name(id)) }));
  const choice = {};      // item -> índice da receita escolhida, ou BUY
  let current = null;
  const prices = new Map();   // preço de venda no TP (cobre) dos materiais na tela
  const buyPick = readJson(BUY_STORE);
  const manual = readJson(HAVE_STORE);
  const haveOf = (id) => (manual[id] != null ? manual[id] : (USE_ACCT && ACCT?.items.get(id)) || 0);
  let pool = null;            // o que ainda sobra do "Tenho" enquanto a árvore é montada (de cima para baixo)
  const used = new Map();     // item -> quantos o "Tenho" cobriu

  // ---------------------------------------------------------------- de quem comprar
  const vendorOpts = (id) => (vd.v[id] || []).flatMap((grp, gi) => grp[2].map((v) => ({ key: `n:${gi}:${vendorName(v)}`, grp, who: v })));
  const hasTp = (id) => prices.has(id) || onTp.has(id);
  const vendorHref = (v, id) => `#comerciantes?v=${encodeURIComponent(vendorName(v))}&item=${encodeURIComponent(id)}`;
  const coinText = (v) => {
    const n = Math.round(v);
    return [Math.floor(n / 10000) && `${fmtNum(Math.floor(n / 10000), 0)}g`, Math.floor((n % 10000) / 100) && `${Math.floor((n % 10000) / 100)}s`, n % 100 && `${n % 100}c`]
      .filter(Boolean).join(' ') || '0c';
  };
  const curName = (c) => (typeof c === 'number' ? name(c) : vd.cur[c]?.[0] || g.cur?.[String(c).slice(1)]?.[0] || c);
  const costText = (cost, times = 1) => cost.map(([v, c]) => {
    const val = typeof v === 'number' ? v * times : v;
    return c === 'c1' ? coinText(val) : `${fmtNum(val, 0)} ${curName(c)}`;
  }).join(' + ');
  const tpLabel = (id, n) => `Trading Post — ${prices.has(id) ? coinText(prices.get(id) * n) : t('cr.tpLive')}`;
  // seletor "Comprar de:" quando o item tem mais de uma fonte (mercadores diferentes e/ou Trading Post)
  function buySelect(id, n, inTree) {
    if (typeof id !== 'number' || !n) return '';
    const opts = vendorOpts(id);
    if (opts.length + (hasTp(id) ? 1 : 0) < 2) return '';
    const pick = buyPick[id] || '';
    const html = opts.map((o) => `<option value="${esc(o.key)}"${o.key === pick ? ' selected' : ''}>${esc(`${vendorName(o.who)} — ${costText(o.grp[1], Math.ceil(n / (o.grp[0] || 1)))}`)}</option>`);
    if (hasTp(id)) html.push(`<option value="tp"${pick === 'tp' ? ' selected' : ''}>${esc(tpLabel(id, n))}</option>`);
    return `<label class="cr-buy"><span>${esc(t('cr.buyFrom'))}</span>
      <select data-buy="${id}" data-n="${n}"${inTree ? ` data-group="buy${id}" data-idx="0"` : ''} aria-label="${esc(`${t('cr.buyFrom')} ${name(id)}`)}">
        <option value="">${esc(t('cr.buyAuto'))}</option>${html.join('')}
      </select></label>`;
  }

  // escolha padrão: receita de bancada; se só houver Forja, fabrica — a não ser que um NPC venda o item
  function defaultChoice(id) {
    const rs = g.byOut.get(id) || [];
    if (!rs.length) return BUY;
    if (!rs[0].src || id === current) return 0;   // o item escolhido sempre abre
    // material só da Forja que se compra pronto (NPC ou TP, ex.: Charged Lodestone): comprar é o normal
    return vd.v[id] || onTp.has(id) ? BUY : 0;
  }
  const recipeOf = (id) => {
    const rs = g.byOut.get(id) || [];
    const ci = id in choice ? choice[id] : defaultChoice(id);
    const r = ci === BUY ? null : rs[Math.min(ci, rs.length - 1)];
    return { rs, ci, r };
  };
  const benchName = (r) => (r.src === 'forge' ? 'Mystic Forge' : `${r.disc.join(', ') || t('wb.noDisc')} · ${t('craft.level', { n: fmtNum(r.lv, 0) })}`);
  const optLabel = (x, i) => (x.src === 'forge' ? `${t('wb.recipeN', { n: i + 1 })} (Mystic Forge)` : `${t('wb.recipeN', { n: i + 1 })} (${x.disc[0] || ''})`);

  // árvore de cima para baixo: o produto no topo, os materiais embaixo ligados por linhas
  const totals = new Map();   // materiais (folhas) somados
  function expand(id, qty, depth, path) {
    const { r } = typeof id === 'number' ? recipeOf(id) : {};
    if (!r || depth >= MAX_DEPTH || path.has(id)) {
      totals.set(id, (totals.get(id) || 0) + qty);
      return '';
    }
    const crafts = Math.ceil(qty / (r.n || 1));
    const next = new Set(path); next.add(id);
    const kids = r.ing.map(([iid, n]) => `<li class="wb-node">${itemNode(iid, crafts * n, depth + 1, next)}</li>`).join('');
    return `<ul class="wb-branch">${kids}</ul>`;
  }

  function itemNode(id, qty, depth, path) {
    const isItem = typeof id === 'number';
    const { rs, ci, r } = isItem ? recipeOf(id) : { rs: [], ci: BUY };
    // "Tenho": o que já existe na conta (ou foi digitado) cobre o nó; um intermediário que já existe não é fabricado
    let got = 0;
    const avail = pool && isItem && depth > 0 ? pool.get(id) || 0 : null;   // o que ainda sobra antes deste nó
    if (avail > 0) {
      got = Math.min(pool.get(id), qty);
      pool.set(id, pool.get(id) - got);
      used.set(id, (used.get(id) || 0) + got);
    }
    const need = qty - got;
    const icon = gwIcon(it(id)[1], 'wb-icon', '', 44);
    const frame = isItem
      ? `<button type="button" class="wb-frame${r ? '' : ' wb-frame-leaf'}${rarCls(id)}" data-item-link="${esc(id)}" title="${esc(name(id))}">${icon}</button>`
      : `<span class="wb-frame wb-frame-leaf" title="${esc(name(id))}">${icon}</span>`;
    const tags = [];
    if (r?.src === 'forge') tags.push(`<a class="cr-tag cr-tag-wiki" href="${esc(wikiUrl(r.page))}" target="_blank" rel="noopener" title="${esc(t('cr.wikiTitle'))}">wiki</a>`);
    if (!r && isItem && vd.v[id]) tags.push(`<span class="cr-tag cr-tag-npc" title="${esc(t('cr.npcTitle'))}">NPC</span>`);
    const sel = rs.length ? `<select class="wb-alt" data-alt="${esc(id)}" aria-label="${esc(t('wb.otherRecipe'))}">
        ${rs.map((x, i) => `<option value="${i}"${i === ci ? ' selected' : ''}>${esc(optLabel(x, i))}</option>`).join('')}
        <option value="${BUY}"${ci === BUY ? ' selected' : ''}>${esc(t('cr.noCraft'))}</option>
      </select>` : '';
    return `<div class="wb-card">
        <span class="wb-frames">${frame}</span>
        <span class="wb-name${rarCls(id)}">${esc(name(id))}</span>
        ${avail == null ? `<span class="wb-n">×${esc(fmtNum(qty, 0))}</span>` : haveFrac(avail, qty)}
        ${r && need ? `<span class="wb-bench${r.src ? ' is-forge' : ''}"><span>${esc(benchName(r))}</span></span>` : ''}
        ${tags.length ? `<span class="cr-tags">${tags.join('')}</span>` : ''}
        ${need ? sel : ''}
      </div>${need ? expand(id, need, depth, path) : ''}${!r && need && isItem ? sourceNode(id, need) : ''}`;
  }

  // "tenho/preciso" (verde quando já tem tudo)
  function haveFrac(have, need) {
    const full = have >= need;
    const tip = t('cr.haveTip', { h: fmtNum(have, 0), n: fmtNum(need, 0), m: fmtNum(Math.max(0, need - have), 0) });
    return `<span class="cr-frac${full ? ' is-full' : ''}" title="${esc(tip)}" aria-label="${esc(tip)}">${esc(fmtNum(have, 0))}/${esc(fmtNum(need, 0))}</span>`;
  }

  // nó filho do material que se compra: o comerciante escolhido (ou o Trading Post), com preço para a quantidade
  const VEND_ICON = '<svg class="cr-vend-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9M3 9h18M3 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3M5 12v8h14v-8M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const TP_ICON = '<img class="cr-vend-img" src="assets/img/home-icons/mercado.png" alt="" width="40" height="40" />';
  const vendAttrs = (who, id, n, gi) => `data-vend="${esc(vendorName(who))}" data-vend-item="${esc(id)}" data-vend-n="${esc(n)}" data-vend-gi="${esc(gi)}"`;
  function sourceNode(id, n) {
    const s = sourceOf(id, n);
    let card;
    if (s.kind === 'npc') {
      const who = s.who || s.grp[2][0];
      const at = vendAttrs(who, id, n, s.gi);
      card = `<div class="wb-card cr-vend-card">
          <span class="wb-frames"><button type="button" class="wb-frame cr-vend-frame" ${at} title="${esc(t('cr.vendPanel'))}">${VEND_ICON}</button></span>
          <button type="button" class="wb-name cr-vend-name" ${at} title="${esc(t('cr.vendPanel'))}">${esc(vendorName(who))}</button>
          <span class="cr-vend-cost">${costHtml(vd, gg, s.grp[1], s.times)}</span>
          ${buySelect(id, n, true)}
        </div>`;
    } else if (s.kind === 'tp') {
      card = `<div class="wb-card cr-vend-card is-tp">
          <span class="wb-frames"><span class="wb-frame cr-vend-frame">${TP_ICON}</span></span>
          <span class="wb-name">Trading Post</span>
          <span class="cr-vend-cost">${costHtml(vd, gg, s.cost)}</span>
          ${buySelect(id, n, true)}
        </div>`;
    } else return '';
    return `<ul class="wb-branch"><li class="wb-node">${card}</li></ul>`;
  }

  // ---------------------------------------------------------------- lista de compras e custo total
  function sourceOf(id, n) {
    if (typeof id !== 'number') return { kind: 'cur', cost: [[n, id]] };       // moeda pedida na receita (ex.: carma)
    const groups = vd.v[id] || [];
    const npc = (grp, who) => {
      const times = Math.ceil(n / (grp[0] || 1));
      return { kind: 'npc', grp, gi: groups.indexOf(grp), who, times, cost: grp[1].map(([v, c]) => [typeof v === 'number' ? v * times : v, c]) };
    };
    const tp = (alt) => ({ kind: 'tp', each: prices.get(id), cost: [[prices.get(id) * n, 'c1']], alt });
    // escolha da pessoa no "Comprar de:"
    const pick = buyPick[id];
    if (pick === 'tp' && prices.has(id)) return tp(null);
    if (pick && pick.startsWith('n:')) {
      const o = vendorOpts(id).find((x) => x.key === pick);
      if (o) return npc(o.grp, o.who);
    }
    // automático: NPC que cobra só em ouro, Trading Post, qualquer outro NPC (moedas de mapa, festivais...)
    const coinGrp = groups.find((x) => x[1].every(([, c]) => c === 'c1'));
    if (coinGrp) return npc(coinGrp);
    if (prices.has(id)) return tp(groups[0]);
    if (groups[0]) return npc(groups[0]);
    return { kind: 'game' };
  }

  // nomes dos mercadores: abrem o painel do comerciante (o link leva à ficha em #comerciantes se o JS falhar)
  const vendorLinks = (names, total, id, n, gi, max = 2) => `${names.slice(0, max).map((v) => `<a href="${esc(vendorHref(v, id))}" ${vendAttrs(v, id, n, gi)} title="${esc(t('cr.vendPanel'))}">${esc(vendorName(v))}</a>`).join(', ')}${total > max ? ` ${esc(t('cr.vendMore', { n: total - max }))}` : ''}`;
  const haveInput = (id) => (typeof id === 'number'
    ? `<label class="cr-have-in"><span>${esc(t('cr.have'))}</span><input type="number" min="0" max="999999" inputmode="numeric" data-have="${id}" value="${haveOf(id) || ''}" placeholder="0" aria-label="${esc(`${t('cr.have')}: ${name(id)}`)}" /></label>`
    : '');

  function renderList() {
    const base = [...totals.entries()].filter(([, n]) => n > 0).sort((a, b) => (typeof a[0] === 'number' ? 0 : 1) - (typeof b[0] === 'number' ? 0 : 1)
      || name(a[0]).localeCompare(name(b[0])));
    const sum = new Map();   // moeda -> total
    const rows = base.map(([id, n]) => {
      const s = sourceOf(id, n);
      (s.cost || []).forEach(([v, c]) => { if (typeof v === 'number') sum.set(c, (sum.get(c) || 0) + v); });
      const icon = gwIcon(it(id)[1], 'wb-icon', '', 34);
      // com "Tenho" ligado: tenho/preciso (no total da árvore); sem: ×quantidade que falta
      const head = `${icon}<span class="wb-name${rarCls(id)}">${esc(name(id))}</span>${pool && typeof id === 'number' ? haveFrac(haveOf(id), (used.get(id) || 0) + n) : `<span class="wb-n">×${esc(fmtNum(n, 0))}</span>`}`;
      const pickSel = buySelect(id, n, false);
      let src = '';
      if (s.kind === 'npc') {
        const [, , names, , total] = s.grp;
        src = `<span class="cr-src cr-src-npc"><strong>${esc(t('cr.srcNpc'))}</strong> ${costHtml(vd, gg, s.grp[1], s.times)}
          <small>${s.who ? vendorLinks([s.who], 1, id, n, s.gi) : vendorLinks(names, total, id, n, s.gi)}</small></span>`;
        if (!pickSel && prices.has(id)) src += `<span class="cr-src cr-src-tp"><strong>${esc(t('cr.srcTpAlso'))}</strong> ${costHtml(vd, gg, [[prices.get(id) * n, 'c1']])}</span>`;
      } else if (s.kind === 'tp') {
        src = `<span class="cr-src cr-src-tp"><strong>${esc(t('cr.srcTp'))}</strong> ${costHtml(vd, gg, s.cost)} <small>(${esc(t('cr.each'))} ${costHtml(vd, gg, [[s.each, 'c1']])})</small></span>`;
        if (!pickSel && s.alt) {
          const times = Math.ceil(n / (s.alt[0] || 1));
          src += `<span class="cr-src cr-src-npc"><strong>${esc(t('cr.srcNpcAlso'))}</strong> ${costHtml(vd, gg, s.alt[1], times)}
            <small>${vendorLinks(s.alt[2], s.alt[4], id, n, (vd.v[id] || []).indexOf(s.alt), 1)}</small></span>`;
        }
      } else if (s.kind === 'cur') {
        src = `<span class="cr-src">${esc(t('cr.srcCur'))}</span>`;
      } else {
        src = `<span class="cr-src cr-src-game">${esc(t('cr.srcGame'))} <a href="${esc(wikiSearchUrl(name(id)))}" target="_blank" rel="noopener">${esc(t('cr.howGetWiki'))}</a></span>`;
      }
      return `<div class="wb-base-row">${typeof id === 'number'
        ? `<button type="button" class="wb-item" data-item-link="${esc(id)}">${head}</button>`
        : `<span class="wb-item">${head}</span>`}${src}${pickSel}${haveInput(id)}</div>`;
    }).join('');
    // ao lado de cada moeda do custo: quanto a conta tem (carteira; moedas pagas com itens: o que há no inventário)
    const walletOf = (c) => {
      if (typeof c === 'number') return manual[c] != null || (USE_ACCT && ACCT) ? haveOf(c) : null;
      return USE_ACCT && ACCT?.wallet ? ACCT.wallet.get(c) || 0 : null;
    };
    const totalsHtml = [...sum.entries()].sort((a, b) => (a[0] === 'c1' ? -1 : b[0] === 'c1' ? 1 : 0))
      .map(([c, v]) => {
        const w = walletOf(c);
        return `<li>${costHtml(vd, gg, [[v, c]])}${w != null ? ` <small class="cr-wallet${w < v ? ' is-short' : ''}">${esc(t('cr.walletHave'))} ${costHtml(vd, gg, [[w, c]])}</small>` : ''}</li>`;
      }).join('');
    const pending = base.some(([id]) => typeof id === 'number' && !vd.v[id] && !prices.has(id) && !priced.has(id));
    // o que o "Tenho" já cobriu (sai da lista de compras e do custo)
    const done = [...used.entries()].filter(([, n]) => n > 0).sort((a, b) => name(a[0]).localeCompare(name(b[0])));
    const doneHtml = done.length ? `<details class="cr-done"${done.length <= 6 ? ' open' : ''}><summary>${esc(t('cr.haveTitle', { n: done.length }))}</summary>
        <div class="wb-base">${done.map(([id, n]) => `<div class="wb-base-row cr-done-row"><button type="button" class="wb-item" data-item-link="${esc(id)}">${gwIcon(it(id)[1], 'wb-icon', '', 34)}<span class="wb-name${rarCls(id)}">${esc(name(id))}</span>${haveFrac(haveOf(id), n + (totals.get(id) || 0))}</button>${haveInput(id)}</div>`).join('')}</div>
      </details>` : '';
    out.innerHTML = `
      <h3 class="wb-base-title">${esc(t('cr.shopTitle'))}${helpTip('cr.shopHint cr.buyHint cr.vendNodeHint cr.haveHint')}</h3>
      ${totalsHtml ? `<div class="cr-total"><strong>${esc(t('cr.totalTitle'))}</strong><ul>${totalsHtml}</ul>${pending ? `<small>${esc(t('cr.pricesLoading'))}</small>` : ''}</div>` : ''}
      ${rows ? `<div class="wb-base">${rows}</div>` : `<p class="cr-all-have">${esc(t('cr.allHave'))}</p>`}
      ${doneHtml}`;
  }

  // preços ao vivo do TP para os materiais da lista (um pedido; itens que não vendem no TP simplesmente não voltam)
  const priced = new Set();
  async function fetchPrices() {
    const need = [...totals.keys()].filter((id) => typeof id === 'number' && !priced.has(id));
    if (!need.length) return;
    need.forEach((id) => priced.add(id));
    for (let i = 0; i < need.length; i += 150) {
      try {
        const r = await fetch(`https://api.guildwars2.com/v2/commerce/prices?ids=${need.slice(i, i + 150).join(',')}`, { credentials: 'omit', cache: 'no-store' });
        if (r.ok || r.status === 206) (await r.json()).forEach((p) => { const v = p.sells?.unit_price || p.buys?.unit_price; if (v) prices.set(p.id, v); });
      } catch (e) { /* sem internet ou API fora: a lista fica sem preço do TP */ }
    }
    if (!main.isConnected) return;
    // com os preços, a fonte de alguns materiais vira o Trading Post: redesenha (a posição da árvore é guardada)
    render();
  }

  // a árvore segue o item que a pessoa mexeu: depois de redesenhar, esse controle volta ao mesmo lugar da tela
  // (guardado no próprio treeArea para não depender da ordem em que o código roda)
  function setAnchor(el) {
    treeArea.wbAnchor = null;
    if (!el || !treeArea.contains(el)) return;
    const sel = el.dataset.alt != null
      ? `[data-alt="${CSS.escape(el.dataset.alt)}"]`
      : `[data-group="${CSS.escape(el.dataset.group)}"][data-idx="${el.dataset.idx}"]`;
    const r = el.getBoundingClientRect();
    treeArea.wbAnchor = { sel, i: [...treeArea.querySelectorAll(sel)].indexOf(el), x: r.left, y: r.top };
  }
  function followAnchor(sc) {
    const a = treeArea.wbAnchor;
    treeArea.wbAnchor = null;
    if (!a || !sc) return;
    const list = treeArea.querySelectorAll(a.sel);
    const el = list[Math.min(Math.max(a.i, 0), list.length - 1)];
    if (!el) return;
    let r = el.getBoundingClientRect();
    sc.scrollLeft += r.left - a.x;
    sc.scrollTop += r.top - a.y;
    r = el.getBoundingClientRect();
    if (Math.abs(r.top - a.y) > 1) window.scrollBy(0, r.top - a.y);   // árvore ficou baixa: a página acompanha
  }
  function render() {
    if (!current) return;
    totals.clear();
    used.clear();
    // "Tenho": conta (se a pessoa pediu) + o que foi digitado à mão (o digitado vale mais)
    const haveIds = new Set([...Object.keys(manual).map(Number), ...(USE_ACCT && ACCT ? ACCT.items.keys() : [])]);
    pool = haveIds.size ? new Map([...haveIds].map((id) => [id, haveOf(id)])) : null;
    const qty = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    const tree = `<ul class="wb-branch wb-root"><li class="wb-node">${itemNode(current, qty, 0, new Set())}</li></ul>`;
    titleEl.textContent = name(current);
    titleEl.className = rarCls(current).trim();
    hintEl.hidden = false; // "?" com a explicação da árvore (cr.treeHint)
    // mesma árvore (trocou receita, opção ou quantidade): guarda a posição para não pular de volta ao centro
    const sc0 = treeArea.querySelector('.wb-tree-scroll');
    const keep = sc0 && treeArea.dataset.item === String(current) ? { l: sc0.scrollLeft, t: sc0.scrollTop, y: window.scrollY } : null;
    treeArea.dataset.item = String(current);
    treeArea.innerHTML = `<div class="wb-tree-scroll"><div class="wb-tree">${tree}</div></div>`;
    renderList();
    fetchPrices();
    fitHeight();
    const sc = treeArea.querySelector('.wb-tree-scroll');
    applyTreeZoom(sc);
    if (sc && keep) { sc.scrollLeft = keep.l; sc.scrollTop = keep.t; window.scrollTo(window.scrollX, keep.y); }
    else if (sc) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;   // item novo começa centrado no produto
    followAnchor(sc);
  }

  // roda do mouse sobre a árvore = zoom (aproxima/afasta no ponto do cursor), como no mapa
  // (o nível fica guardado no próprio treeArea, para valer também ao trocar de item)
  function applyTreeZoom(sc) {
    const tr = sc && sc.querySelector('.wb-tree');
    if (tr) tr.style.zoom = Number(treeArea.dataset.zoom) || 1;
  }
  treeArea.addEventListener('wheel', (e) => {
    const sc = e.target.closest('.wb-tree-scroll');
    if (!sc || e.ctrlKey) return;
    e.preventDefault();
    const old = Number(treeArea.dataset.zoom) || 1;
    const z = Math.min(1.5, Math.max(0.3, Math.round(old * (e.deltaY < 0 ? 1.1 : 1 / 1.1) * 1000) / 1000));
    if (z === old) return;
    treeArea.dataset.zoom = z;
    const r = sc.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const k = z / old;
    applyTreeZoom(sc);
    sc.scrollLeft = (sc.scrollLeft + mx) * k - mx;
    sc.scrollTop = (sc.scrollTop + my) * k - my;
  }, { passive: false });

  function syncUrl() {
    const q = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    history.replaceState(null, '', `${treeHash(current)}${q > 1 ? `&qty=${q}` : ''}`);
  }

  function pickItem(id) {
    if (!g.byOut.has(id)) return;
    current = id;
    search.value = name(id);
    suggest.hidden = true;
    syncUrl();
    render();
  }

  exEl.innerHTML = `<span class="wb-side-hint">${esc(t('cr.examples'))}</span> ${EXAMPLES.filter((id) => g.byOut.has(id))
    .map((id) => `<button type="button" class="guide-chip" data-pick="${id}">${esc(name(id))}</button>`).join('')}`;
  exEl.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) pickItem(Number(b.dataset.pick)); });

  search.addEventListener('input', () => {
    const q = normalize(search.value.trim());
    if (q.length < 2) { suggest.hidden = true; return; }
    const list = craftable.filter((x) => x.hay.includes(q))
      .sort((a, b) => (a.hay.startsWith(q) ? 0 : 1) - (b.hay.startsWith(q) ? 0 : 1) || name(a.id).localeCompare(name(b.id)))
      .slice(0, 12);
    suggest.innerHTML = list.length ? list.map(({ id }) => {
      const forgeOnly = (g.byOut.get(id) || []).every((r) => r.src === 'forge');
      return `<li><button type="button" data-pick="${esc(id)}">${gwIcon(it(id)[1], 'wb-icon', '', 34)}<span class="${rarCls(id).trim()}">${esc(name(id))}</span>${forgeOnly ? ' <small class="cr-sug-forge">Mystic Forge</small>' : ''}</button></li>`;
    }).join('')
      : `<li class="wb-suggest-none">${esc(t('wb.noMatch'))}</li>`;
    suggest.hidden = false;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = suggest.querySelector('[data-pick]'); if (first) pickItem(Number(first.dataset.pick)); }
    if (e.key === 'Escape') suggest.hidden = true;
  });
  suggest.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) pickItem(Number(b.dataset.pick)); });
  document.addEventListener('click', (e) => { if (suggest.isConnected && !e.target.closest('.wb-pick')) suggest.hidden = true; });
  qtyEl.addEventListener('input', () => { render(); syncUrl(); });
  main.addEventListener('change', (e) => {
    const s = e.target.closest('[data-alt]');
    if (s) { setAnchor(s); choice[s.dataset.alt] = Number(s.value); render(); return; }
    const b = e.target.closest('[data-buy]');
    if (b) {
      setAnchor(b);   // só vale na árvore (na lista de compras não há o que seguir)
      if (b.value) buyPick[b.dataset.buy] = b.value; else delete buyPick[b.dataset.buy];
      writeJson(BUY_STORE, buyPick);
      render();
      return;
    }
    const h = e.target.closest('[data-have]');
    if (h) {
      const v = h.value.trim();
      if (v === '') delete manual[h.dataset.have]; else manual[h.dataset.have] = Math.max(0, Math.floor(Number(v) || 0));
      writeJson(HAVE_STORE, manual);
      render();
    }
  });

  // ---------------------------------------------------------------- "Usar o que tenho na conta"
  const acctEl = document.createElement('div');
  acctEl.className = 'cr-acct';
  out.before(acctEl);
  let acctBusy = false;
  let acctErr = '';
  const PERM_NAMES = { inventories: 'inventories', characters: 'characters', wallet: 'wallet' };
  function renderAcct() {
    const hasKey = !!readApiKey();
    const manualN = Object.keys(manual).length;
    let body;
    if (acctBusy) body = `<p class="cr-acct-msg">${esc(t('cr.acctLoading'))}</p>`;
    else if (USE_ACCT && ACCT) {
      body = `<p class="cr-acct-msg is-ok">${esc(t('cr.acctOk', { n: fmtNum(ACCT.items.size, 0), c: fmtNum(ACCT.chars, 0) }))}</p>
        ${ACCT.missing.length ? `<p class="cr-acct-msg is-warn">${esc(t('cr.acctMissing', { p: ACCT.missing.map((p) => PERM_NAMES[p]).join(', ') }))}</p>` : ''}
        <span class="cr-acct-btns"><button type="button" class="guide-chip" data-acct="load">${esc(t('cr.acctReload'))}</button><button type="button" class="guide-chip" data-acct="off">${esc(t('cr.acctOff'))}</button></span>`;
    } else {
      body = `<button type="button" class="guide-chip cr-acct-go" data-acct="${hasKey ? 'load' : 'key'}">${esc(t('cr.acctUse'))}</button>
        ${hasKey ? '' : `<p class="cr-acct-msg">${esc(t('cr.acctNoKey'))}</p>`}`;
    }
    acctEl.innerHTML = `<h3 class="wb-base-title">${esc(t('cr.acctTitle'))}${helpTip('cr.acctHint1 cr.acctHint2 cr.acctHint3')}</h3>
      ${body}
      ${acctErr ? `<p class="cr-acct-msg is-warn">${esc(acctErr)}</p>` : ''}
      ${manualN ? `<button type="button" class="cr-acct-clear" data-acct="clear">${esc(t('cr.haveClear', { n: manualN }))}</button>` : ''}`;
  }
  async function loadAccount() {
    const key = readApiKey();
    if (!key) { location.hash = '#personagem'; return; }   // a chave só é pedida na aba Personagem
    acctBusy = true; acctErr = ''; renderAcct();
    try {
      const perms = new Set((await apiCall('tokeninfo', key)).permissions || []);
      const items = new Map();
      const add = (s) => { if (s && s.id && s.count) items.set(s.id, (items.get(s.id) || 0) + s.count); };
      let chars = 0;
      let wallet = null;
      const jobs = [];
      if (perms.has('inventories')) {
        jobs.push(apiCall('account/materials', key).then((l) => l.forEach(add)),
          apiCall('account/bank', key).then((l) => l.forEach(add)),
          apiCall('account/inventory', key).then((l) => l.forEach(add)));
        if (perms.has('characters')) {
          jobs.push(apiCall('characters?ids=all', key).then((l) => {
            chars = l.length;
            l.forEach((ch) => (ch.bags || []).forEach((bag) => (bag?.inventory || []).forEach(add)));
          }));
        }
      }
      if (perms.has('wallet')) {
        jobs.push(apiCall('account/wallet', key).then((l) => { wallet = new Map(l.map((w) => [`c${w.id}`, w.value])); }));
      }
      await Promise.all(jobs);
      ACCT = { items, wallet, chars, missing: ['inventories', 'characters', 'wallet'].filter((p) => !perms.has(p)) };
      USE_ACCT = true;
    } catch (e) {
      acctErr = errorText(e);
    }
    acctBusy = false;
    if (!main.isConnected) return;
    renderAcct();
    delete treeArea.dataset.item;   // a árvore mudou de tamanho: volta a centrar no produto
    render();
  }
  acctEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acct]');
    if (!b || acctBusy) return;
    const a = b.dataset.acct;
    if (a === 'key') location.hash = '#personagem';
    else if (a === 'load') loadAccount();
    else if (a === 'off') { USE_ACCT = false; renderAcct(); delete treeArea.dataset.item; render(); }
    else if (a === 'clear') {
      Object.keys(manual).forEach((k) => delete manual[k]);
      writeJson(HAVE_STORE, manual);
      renderAcct();
      render();
    }
  });
  renderAcct();

  // arrastar a árvore com o mouse, como num mapa (no celular o dedo já rola a área sozinho).
  // Só vira arrasto depois de mover alguns pixels; assim clicar num item continua normal.
  let drag = null;
  let justDragged = false;
  main.addEventListener('pointerdown', (e) => {
    const sc = e.target.closest('.wb-tree-scroll');
    if (!sc || e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('select, input, textarea, a')) return;
    drag = { sc, id: e.pointerId, x: e.clientX, y: e.clientY, left: sc.scrollLeft, top: sc.scrollTop, moving: false };
  });
  main.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      drag.moving = true;
      drag.sc.classList.add('is-dragging');
      try { drag.sc.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    }
    e.preventDefault();
    drag.sc.scrollLeft = drag.left - dx;
    drag.sc.scrollTop = drag.top - dy;
  });
  const endDrag = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (drag.moving) {
      justDragged = true;   // o clique que vem logo depois do arrasto é ignorado
      setTimeout(() => { justDragged = false; }, 0);
      drag.sc.classList.remove('is-dragging');
    }
    drag = null;
  };
  main.addEventListener('pointerup', endDrag);
  main.addEventListener('pointercancel', endDrag);
  main.addEventListener('lostpointercapture', endDrag);
  main.addEventListener('click', (e) => {
    if (justDragged) { e.preventDefault(); e.stopPropagation(); justDragged = false; }
  }, true);
  main.addEventListener('dragstart', (e) => { if (e.target.closest('.wb-tree-scroll')) e.preventDefault(); });

  // ---------------------------------------------------------------- painel do comerciante (janela, sem sair do Crafting)
  let vpanel = null;
  function ensurePanel() {
    if (vpanel && vpanel.isConnected) return vpanel;
    document.querySelectorAll('.cr-vend-modal').forEach((x) => x.remove());   // de uma visita anterior à página
    vpanel = document.createElement('div');
    vpanel.className = 'item-modal cr-vend-modal';
    vpanel.hidden = true;
    vpanel.innerHTML = `<section class="item-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="crVendTitle">
        <button type="button" class="item-modal-close" aria-label="${esc(t('craft.close'))}">&times;</button>
        <div class="item-modal-body"></div>
      </section>`;
    document.body.appendChild(vpanel);
    const close = () => { vpanel.hidden = true; };
    vpanel.addEventListener('click', (e) => {
      if (e.target === vpanel || e.target.closest('.item-modal-close')) { close(); return; }
      const it2 = e.target.closest('[data-item-link]');
      if (it2 && window.openItemModal) { e.preventDefault(); close(); window.openItemModal(it2.dataset.itemLink); return; }
      if (e.target.closest('a[href^="#"]')) close();   // "Ver no mapa" e "Ver tudo o que vende" trocam de página
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && vpanel && !vpanel.hidden) close(); });
    window.addEventListener('hashchange', close);
    return vpanel;
  }
  async function openVendorPanel(el) {
    const who = el.dataset.vend;
    const id = Number(el.dataset.vendItem);
    const n = Number(el.dataset.vendN) || 1;
    const grp = (vd.v[id] || [])[Number(el.dataset.vendGi)];
    const p = ensurePanel();
    const body = p.querySelector('.item-modal-body');
    body.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    p.hidden = false;
    let vi = null;
    try { vi = await loadVendorIndex(); } catch (e) { /* sem o índice: mostra só nome e preço */ }
    const v = vi?.byName.get(who);
    const times = grp ? Math.ceil(n / (grp[0] || 1)) : 1;
    const locs = (v?.locs || []).map(([area, mid, x, , wp], k) => {
      const [mapN, reg] = vi.maps[mid] || ['', ''];
      return `<li class="vd-loc">
          <span class="vd-loc-name"><strong>${esc(area)}</strong>${area !== mapN ? ` · ${esc(mapN)}` : ''}${reg ? ` <small>(${esc(reg)})</small>` : ''}</span>
          <span class="vd-loc-actions">
            ${x != null ? `<a class="guide-chip vd-mapbtn" href="#mapas?vend=${encodeURIComponent(who)}&i=${k}">${esc(t('vd.onMap'))}</a>` : ''}
            ${wp ? chatButton(wp, t('vd.wp'), t('ev.wpTitle')) : ''}
          </span>
        </li>`;
    }).join('');
    body.innerHTML = `
      <div class="cr-vp-head">
        <span class="cr-vp-icon">${VEND_ICON}</span>
        <div><h2 id="crVendTitle">${esc(who)}</h2>${v?.svc ? `<span class="vd-svc">${esc(svcLabel(v.svc))}</span>` : ''}</div>
      </div>
      ${grp ? `<h3>${esc(t('cr.vpPrice'))}</h3>
        <p class="cr-vp-price"><a href="#" class="ing-chip" data-item-link="${id}">${gwIcon(it(id)[1], 'ing-icon', '', 28)}<span class="ing-name">${esc(name(id))}</span><span class="ing-n">×${esc(fmtNum(n, 0))}</span></a>
          <span class="cr-vp-cost">${costHtml(vd, gg, grp[1], times)}</span>
          ${grp[0] > 1 ? `<small>${esc(t('cr.vendQty', { n: grp[0] }))} · ${esc(t('cr.vpBuys', { n: times }))}</small>` : ''}</p>` : ''}
      <h3>${esc(t('vd.where'))}</h3>
      ${locs ? `<ul class="vd-locs">${locs}</ul><p class="vd-also"><small>${esc(t('maps.vendApprox'))}</small></p>` : `<p class="vd-noplace">${esc(t('vd.noPlaceLong'))}</p>`}
      <p class="cr-vp-all"><a class="guide-chip" href="${esc(vendorHref(who, id))}">${esc(t('cr.vpAll'))}</a></p>
      <p class="vend-credit">${t('cr.creditShort')}</p>`;
  }

  main.addEventListener('click', (e) => {
    const vb = e.target.closest('[data-vend]');
    if (vb) { e.preventDefault(); openVendorPanel(vb); return; }
    const link = e.target.closest('[data-item-link]');
    if (link && window.openItemModal) { e.preventDefault(); window.openItemModal(link.dataset.itemLink); }
  });

  const want = Number(params?.get('item'));
  const qty = Number(params?.get('qty'));
  if (qty > 1) qtyEl.value = String(Math.min(999, qty));
  pickItem(g.byOut.has(want) ? want : DEFAULT_ITEM);
  if (!current) pickItem(craftable[0]?.id);
  return null;
}

export const _test = { rarLabel };
