// Crafting (#crafting): a árvore de fabricação completa de um item, da bancada (API oficial) e da Mystic Forge
// (Guild Wars 2 Wiki, GFDL 1.3), até os materiais. Cada nó pode trocar de receita ou "não fabricar" (comprar/obter).
// À esquerda, a lista de compras: os materiais somados para a quantidade escolhida, com mercador (NPC, moeda e
// preço, link para a página na wiki), preço ao vivo no Trading Post ou "obtido jogando", e o custo total por moeda.
// No mesmo formato da Bancada de trabalho da wiki do Soulmask (produto no topo, materiais embaixo ligados por linhas).
// Endereço: #crafting?item=30699&qty=1 (os antigos #receitas?tab=tree&item=... também chegam aqui, pelo main.js)
import { t } from '../i18n.js?v=gw-9a98b8b3';
import { helpTip } from '../help-tip.js?v=gw-9a98b8b3';
import { esc, normalize, gwIcon, fmtNum } from '../data.js?v=gw-9a98b8b3';
import { loadItemIndex } from './items.js?v=gw-9a98b8b3';
import { loadCraft, loadVendors, itemOf, rarLabel, treeHash, costHtml, wikiUrl, wikiSearchUrl, vendorName } from '../crafting.js?v=gw-9a98b8b3';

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
        <span class="wb-n">×${esc(fmtNum(qty, 0))}</span>
        ${r ? `<span class="wb-bench${r.src ? ' is-forge' : ''}"><span>${esc(benchName(r))}</span></span>` : ''}
        ${tags.length ? `<span class="cr-tags">${tags.join('')}</span>` : ''}
        ${sel}
      </div>${expand(id, qty, depth, path)}`;
  }

  // ---------------------------------------------------------------- lista de compras e custo total
  function sourceOf(id, n) {
    if (typeof id !== 'number') return { kind: 'cur', cost: [[n, id]] };       // moeda pedida na receita (ex.: carma)
    // ordem: NPC que cobra só em ouro, Trading Post, qualquer outro NPC (moedas de mapa, festivais...)
    const groups = vd.v[id] || [];
    const npc = (grp) => {
      const times = Math.ceil(n / (grp[0] || 1));
      return { kind: 'npc', grp, times, cost: grp[1].map(([v, c]) => [typeof v === 'number' ? v * times : v, c]) };
    };
    const coinGrp = groups.find((x) => x[1].every(([, c]) => c === 'c1'));
    if (coinGrp) return npc(coinGrp);
    if (prices.has(id)) return { kind: 'tp', each: prices.get(id), cost: [[prices.get(id) * n, 'c1']], alt: groups[0] };
    if (groups[0]) return npc(groups[0]);
    return { kind: 'game' };
  }

  function renderList() {
    const base = [...totals.entries()].sort((a, b) => (typeof a[0] === 'number' ? 0 : 1) - (typeof b[0] === 'number' ? 0 : 1)
      || name(a[0]).localeCompare(name(b[0])));
    const sum = new Map();   // moeda -> total
    const rows = base.map(([id, n]) => {
      const s = sourceOf(id, n);
      (s.cost || []).forEach(([v, c]) => { if (typeof v === 'number') sum.set(c, (sum.get(c) || 0) + v); });
      const icon = gwIcon(it(id)[1], 'wb-icon', '', 34);
      const head = `${icon}<span class="wb-name${rarCls(id)}">${esc(name(id))}</span><span class="wb-n">×${esc(fmtNum(n, 0))}</span>`;
      let src = '';
      if (s.kind === 'npc') {
        const [, , names, , total] = s.grp;
        src = `<span class="cr-src cr-src-npc"><strong>${esc(t('cr.srcNpc'))}</strong> ${costHtml(vd, gg, s.grp[1], s.times)}
          <small>${names.slice(0, 2).map((v) => `<a href="${esc(wikiUrl(v))}" target="_blank" rel="noopener">${esc(vendorName(v))}</a>`).join(', ')}${total > 2 ? ` ${esc(t('cr.vendMore', { n: total - 2 }))}` : ''}</small></span>`;
        if (prices.has(id)) src += `<span class="cr-src cr-src-tp"><strong>${esc(t('cr.srcTpAlso'))}</strong> ${costHtml(vd, gg, [[prices.get(id) * n, 'c1']])}</span>`;
      } else if (s.kind === 'tp') {
        src = `<span class="cr-src cr-src-tp"><strong>${esc(t('cr.srcTp'))}</strong> ${costHtml(vd, gg, s.cost)} <small>(${esc(t('cr.each'))} ${costHtml(vd, gg, [[s.each, 'c1']])})</small></span>`;
        if (s.alt) {
          const times = Math.ceil(n / (s.alt[0] || 1));
          src += `<span class="cr-src cr-src-npc"><strong>${esc(t('cr.srcNpcAlso'))}</strong> ${costHtml(vd, gg, s.alt[1], times)}
            <small><a href="${esc(wikiUrl(s.alt[2][0]))}" target="_blank" rel="noopener">${esc(vendorName(s.alt[2][0]))}</a>${s.alt[4] > 1 ? ` ${esc(t('cr.vendMore', { n: s.alt[4] - 1 }))}` : ''}</small></span>`;
        }
      } else if (s.kind === 'cur') {
        src = `<span class="cr-src">${esc(t('cr.srcCur'))}</span>`;
      } else {
        src = `<span class="cr-src cr-src-game">${esc(t('cr.srcGame'))} <a href="${esc(wikiSearchUrl(name(id)))}" target="_blank" rel="noopener">${esc(t('cr.howGetWiki'))}</a></span>`;
      }
      return `<div class="wb-base-row">${typeof id === 'number'
        ? `<button type="button" class="wb-item" data-item-link="${esc(id)}">${head}</button>`
        : `<span class="wb-item">${head}</span>`}${src}</div>`;
    }).join('');
    const totalsHtml = [...sum.entries()].sort((a, b) => (a[0] === 'c1' ? -1 : b[0] === 'c1' ? 1 : 0))
      .map(([c, v]) => `<li>${costHtml(vd, gg, [[v, c]])}</li>`).join('');
    const pending = base.some(([id]) => typeof id === 'number' && !vd.v[id] && !prices.has(id) && !priced.has(id));
    out.innerHTML = `
      <h3 class="wb-base-title">${esc(t('cr.shopTitle'))}${helpTip('cr.shopHint')}</h3>
      ${totalsHtml ? `<div class="cr-total"><strong>${esc(t('cr.totalTitle'))}</strong><ul>${totalsHtml}</ul>${pending ? `<small>${esc(t('cr.pricesLoading'))}</small>` : ''}</div>` : ''}
      <div class="wb-base">${rows}</div>`;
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
    if (main.isConnected) renderList();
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
    if (s) { setAnchor(s); choice[s.dataset.alt] = Number(s.value); render(); }
  });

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

  main.addEventListener('click', (e) => {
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
