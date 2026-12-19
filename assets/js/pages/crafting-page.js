// Crafting (#crafting): a árvore de fabricação completa de um item, da bancada (API oficial) e da Mystic Forge
// (Guild Wars 2 Wiki, GFDL 1.3), até os materiais. Cada nó pode trocar de receita ou "Trading Post" (comprar pronto).
// À esquerda, a lista de compras: os materiais somados para a quantidade escolhida, com mercador (NPC, moeda e
// preço, link para a página na wiki), preço ao vivo no Trading Post ou "obtido jogando", e o custo total por moeda.
// No mesmo formato da Bancada de trabalho da wiki do Soulmask (produto no topo, materiais embaixo ligados por linhas).
// Endereço: #crafting?item=30699&qty=1 (os antigos #receitas?tab=tree&item=... também chegam aqui, pelo main.js)
import { t } from '../i18n.js?v=gw-efbb2b97';
import { helpTip } from '../help-tip.js?v=gw-efbb2b97';
import { esc, normalize, gwIcon, fmtNum, chatButton } from '../data.js?v=gw-efbb2b97';
import { loadVendorIndex, svcLabel } from './vendors.js?v=gw-efbb2b97';
import { loadItemIndex } from './items.js?v=gw-efbb2b97';
import { loadCraft, loadVendors, itemOf, rarLabel, treeHash, costHtml, wikiUrl, vendorName, loadChest, chanceLabel, sourceRow } from '../crafting.js?v=gw-efbb2b97';
// "Usar o que tenho na conta": a mesma chave salva na aba Personagem e a mesma chamada segura (só api.guildwars2.com,
// ?access_token= da própria chamada, sem cookies nem referrer). A chave nunca vai para o endereço da página.
import { readApiKey, apiCall, errorText } from './character.js?v=gw-efbb2b97';

// "Obter de:" (item -> 'tp' | 'n:<grupo>:<mercador>' | 'b:<baú>') e "Tenho" digitado (item -> quantidade), no navegador
const BUY_STORE = 'gw2-craft-buy';
const HAVE_STORE = 'gw2-craft-have';
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } };
// conta lida da API (fica na memória enquanto o site está aberto; não é guardada)
let ACCT = null;      // { items: Map(id -> quantidade), wallet: Map('c<id>' -> valor) | null, missing: [], chars, key, at }
// caixa "Usar o que tenho na conta": só o liga/desliga fica salvo no navegador, nunca os dados da conta
const ACCT_STORE = 'gw2-craft-acct';                // { on: true }
const ACCT_TTL = 5 * 60 * 1000;                     // a conta lida vale 5 minutos; depois lê de novo sozinha
let USE_ACCT = !!readJson(ACCT_STORE).on;
const acctFresh = (key) => !!(ACCT && ACCT.key === key && Date.now() - ACCT.at < ACCT_TTL);

const MAX_DEPTH = 10;
const DEFAULT_ITEM = 30699;                         // Bolt (lendária): abre quando ainda não há último item visto
const LAST_STORE = 'gw2-craft-last';                // último item escolhido e quantidade { id, q }
const TPV_STORE = 'gw2-craft-tpv';                  // { on: false } quando a pessoa desliga os valores do TP na árvore
const BUY = -1;                                     // escolha "Trading Post" (compra o item pronto, não fabrica)
const FOLD_STORE = 'gw2-craft-fold';                // { on: true } com a caixa "Árvore recolhida" marcada
const CHEST_MAX = 8;                                // baús que aparecem no seletor de cada material
const DD_GROUPS = { craft: 'cr.grpCraft', tp: 'cr.grpTp', npc: 'cr.grpNpc', chest: 'cr.grpChest' };   // grupos do seletor

export async function initCraftingPage(root, params) {
  const search = root.querySelector('#wb-search');
  const suggest = root.querySelector('#wb-suggest');
  const qtyEl = root.querySelector('#wb-qty');
  const out = root.querySelector('#wb-result');          // lista de compras (coluna da esquerda)
  const treeArea = root.querySelector('#wb-tree-area');  // árvore (coluna da direita)
  const main = root.querySelector('#wb-main');
  const titleEl = root.querySelector('#wb-tree-title');
  const hintEl = root.querySelector('#wb-hint');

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
  const tpp = new Map();      // item -> { b: maior oferta de compra, s: menor oferta de venda } (cobre, cada)
  const inTree = new Set();   // itens que aparecem na árvore (intermediários e o produto também)
  let SHOW_TP = readJson(TPV_STORE).on !== false;   // "Ver valores dos itens no Trading Post" (ligado por padrão)
  const buyPick = readJson(BUY_STORE);
  const manual = readJson(HAVE_STORE);
  const haveOf = (id) => (manual[id] != null ? manual[id] : (USE_ACCT && ACCT?.items.get(id)) || 0);
  let pool = null;            // o que ainda sobra do "Tenho" enquanto a árvore é montada (de cima para baixo)
  const used = new Map();     // item -> quantos o "Tenho" cobriu
  // "Árvore recolhida": só o item final e os materiais diretos; cada nó abre e fecha (chave = caminho na árvore)
  let FOLD = !!readJson(FOLD_STORE).on;
  let foldAllOpen = false;           // depois de "Expandir tudo": vale o contrário (guarda os que a pessoa fechou)
  const foldOpen = new Set();
  const foldClosed = new Set();
  const foldStat = { open: 0, closed: 0 };
  const isOpen = (key) => key === 'r' || !FOLD || (foldAllOpen ? !foldClosed.has(key) : foldOpen.has(key));
  const resetFold = () => { foldAllOpen = false; foldOpen.clear(); foldClosed.clear(); };
  // baús que dão cada material (assets/data/chest, wiki GFDL 1.3): item -> entrada de loadChest ou null
  const chests = new Map();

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
  // ícone de uma moeda: as de /v2/currencies (ouro, carma, Spirit Shard...) ou o item usado como moeda
  const curIcon = (c) => (typeof c === 'number' ? it(c)[1] : (vd.cur[c] || g.cur?.[String(c).slice(1)] || [])[1] || '');
  // preço com ícones e sem links (vai dentro de botões): "200 [ícone] Spirit Shard"; ouro com os ícones de ouro/prata/cobre
  const costPlain = (cost, times = 1) => cost.map(([v, c]) => {
    const val = typeof v === 'number' ? v * times : v;
    if (c === 'c1') return costHtml(vd, gg, [[val, 'c1']]);
    return `<span class="cost-part">${esc(fmtNum(val, 0))} ${gwIcon(curIcon(c), 'cost-icon', '', 18)}<span class="cost-name">${esc(curName(c))}</span></span>`;
  }).join('<span class="cost-plus">+</span>');
  // ---------------------------------------------------------------- jeito mais barato (em ouro)
  // Compara fabricar (soma dos materiais, cada um também pelo mais barato), Trading Post e comerciante que cobra só
  // ouro. Outras moedas (Karma, Spirit Shard...) não têm preço em ouro: ficam de fora. Baús nunca entram.
  const goldGrp = (id) => (vd.v[id] || []).find((x) => x[1].length && x[1].every(([, c]) => c === 'c1'));
  function buyUnit(id) {
    if (typeof id !== 'number') return null;
    const opts = [];
    if (prices.has(id)) opts.push({ k: 'tp', v: prices.get(id) });
    const gr = goldGrp(id);
    if (gr) opts.push({ k: 'npc', v: gr[1].reduce((s, [v]) => s + v, 0) / (gr[0] || 1), grp: gr });
    return opts.length ? opts.reduce((a, b) => (b.v < a.v ? b : a)) : null;
  }
  const cheapMemo = new Map();   // limpo a cada desenho (os preços do TP chegam depois)
  // custo em ouro de uma receita (uma fabricação); miss: algum material não tem preço em ouro
  function craftSum(r, path) {
    let v = 0;
    let miss = false;
    r.ing.forEach(([iid, n]) => {
      const c = cheapest(iid, path);
      if (!c) { miss = true; return; }
      v += c.v * n;
      if (c.miss) miss = true;
    });
    return { v, miss };
  }
  // { v: cobre por unidade, how: 'craft' | 'buy', ri: receita, miss, buy, craft } ou null (nada em ouro)
  function cheapest(id, path = new Set()) {
    if (typeof id !== 'number') return null;
    if (cheapMemo.has(id)) return cheapMemo.get(id);
    const buy = buyUnit(id);
    let craft = null;
    if (!path.has(id) && path.size < MAX_DEPTH) {
      const next = new Set(path); next.add(id);
      (g.byOut.get(id) || []).forEach((r, ri) => {
        const s = craftSum(r, next);
        const v = s.v / (r.n || 1);
        if (!craft || (craft.miss && !s.miss) || (craft.miss === s.miss && v < craft.v)) craft = { v, ri, miss: s.miss };
      });
    }
    const rs = g.byOut.get(id) || [];
    let res;
    // fabricar só ganha quando o custo dele é todo em ouro; empate: comprar
    if (buy && craft && !craft.miss) res = craft.v < buy.v ? { v: craft.v, how: 'craft', ri: craft.ri } : { v: buy.v, how: 'buy' };
    else if (buy) res = { v: buy.v, how: 'buy' };
    else if (craft && !craft.miss) res = { v: craft.v, how: 'craft', ri: craft.ri };
    // nada em ouro para comparar: como antes, receita de bancada fabrica; item só da Forja que um NPC vende (em
    // outra moeda) é comprado dele; sem NPC nem receita, é obtido jogando. O que não é ouro conta como "sem preço".
    else if (rs.length && (!rs[0].src || !(vd.v[id] || onTp.has(id)))) res = { v: craft ? craft.v : 0, how: 'craft', ri: craft ? craft.ri : 0, miss: true };
    else res = { v: 0, how: 'other', miss: true };
    res.buy = buy;
    res.craft = craft;
    cheapMemo.set(id, res);
    return res;
  }
  // todos os itens que podem aparecer na árvore (todas as receitas): os preços do TP de todos entram na conta
  function subtreeIds(rootId) {
    const seen = new Set();
    const walk = (id, d) => {
      if (typeof id !== 'number' || seen.has(id) || d > MAX_DEPTH) return;
      seen.add(id);
      (g.byOut.get(id) || []).forEach((r) => r.ing.forEach(([i]) => walk(i, d + 1)));
    };
    walk(rootId, 0);
    return seen;
  }

  // ---------------------------------------------------------------- seletor "Obter de:" (em grupos)
  // Automático / Fabricar (cada receita) / Trading Post / Comerciantes / Baús
  const boxInfo = (id, box) => chests.get(id)?.items?.[box] || it(box);
  const chestOpts = (id) => (chests.get(id)?.i || []).slice(0, CHEST_MAX);
  const optLabel = (x, i) => (x.src === 'forge' ? `${t('wb.recipeN', { n: i + 1 })} (Mystic Forge)` : `${t('wb.recipeN', { n: i + 1 })} (${x.disc[0] || ''})`);
  function choiceOptions(id, n, isRoot) {
    const opts = [];
    (g.byOut.get(id) || []).forEach((x, i) => {
      const s = craftSum(x, new Set([id]));
      const price = s.miss ? null : s.v * Math.ceil(n / (x.n || 1));
      opts.push({
        grp: 'craft',
        val: `r:${i}`,
        p: price,
        cost: price != null ? costPlain([[price, 'c1']]) : '',
        text: `${optLabel(x, i)}${price != null ? ` — ${coinText(price)}` : ''}`,
        html: `${price != null ? costPlain([[price, 'c1']]) : ''}<span class="cr-dd-who">${price != null ? ' — ' : ''}${esc(optLabel(x, i))}</span>`,
      });
    });
    if (!isRoot) {
      if (hasTp(id)) {
        opts.push({
          grp: 'tp',
          val: 'tp',
          p: prices.has(id) ? prices.get(id) * n : null,
          cost: prices.has(id) ? costPlain([[prices.get(id) * n, 'c1']]) : `<span class="cost-part">${esc(t('cr.tpLive'))}</span>`,
          text: `${prices.has(id) ? coinText(prices.get(id) * n) : t('cr.tpLive')} — Trading Post`,
          html: `${prices.has(id) ? costPlain([[prices.get(id) * n, 'c1']]) : `<span class="cost-part">${esc(t('cr.tpLive'))}</span>`}<span class="cr-dd-who"> — Trading Post</span>`,
        });
      }
      vendorOpts(id).forEach((o) => opts.push({
        grp: 'npc',
        val: o.key,
        // só o preço em ouro conta para o resumo da categoria (as outras moedas não se comparam)
        p: o.grp === goldGrp(id) ? o.grp[1].reduce((s, [v]) => s + v, 0) * Math.ceil(n / (o.grp[0] || 1)) : null,
        cost: costPlain(o.grp[1], Math.ceil(n / (o.grp[0] || 1))),
        text: `${costText(o.grp[1], Math.ceil(n / (o.grp[0] || 1)))} — ${vendorName(o.who)}`,
        html: `${costPlain(o.grp[1], Math.ceil(n / (o.grp[0] || 1)))}<span class="cr-dd-who"> — ${esc(vendorName(o.who))}</span>`,
      }));
      chestOpts(id).forEach(([box, q, ch]) => {
        const [bn, bi] = boxInfo(id, box);
        const det = `×${fmtNum(q || 1, 0)}${ch ? ` · ${chanceLabel(ch)}` : ''}`;
        opts.push({
          grp: 'chest',
          val: `b:${box}`,
          text: `${bn} (${det})`,
          html: `<span class="cost-part">${gwIcon(bi, 'cost-icon', '', 18)}</span><span class="cr-dd-who">${esc(bn)} <small>${esc(det)}</small></span>`,
        });
      });
    }
    return [{ val: '', text: t('cr.buyAuto'), html: `<span class="cr-dd-who">${esc(t('cr.buyAuto'))}</span>` }, ...opts];
  }
  // valor atual do seletor: fonte escolhida, receita escolhida ou automático
  const curVal = (id) => buyPick[id] || (id in choice && choice[id] !== BUY ? `r:${choice[id]}` : '');
  // categoria escolhida à mão ('' = automático)
  const curCat = (id) => {
    const p = buyPick[id];
    if (p) return p === 'tp' ? 'tp' : p.startsWith('n:') ? 'npc' : p.startsWith('b:') ? 'chest' : '';
    return id in choice && choice[id] !== BUY ? 'craft' : '';
  };
  const CAT_ORDER = ['craft', 'tp', 'npc', 'chest'];
  const CAT_COUNT = { craft: 'cr.nRecipes', npc: 'cr.nVendors', chest: 'cr.nChests' };
  // 1º seletor: só as categorias que o item tem (Automático / Fabricar / Trading Post / Comerciantes / Baús), cada
  // uma com o custo resumido (o menor em ouro; sem ouro, o da primeira opção); baú mostra quantos baús dão o item
  function catOptions(id, n, isRoot) {
    const all = choiceOptions(id, n, isRoot);
    const cats = CAT_ORDER.map((cat) => {
      const list = all.filter((o) => o.grp === cat);
      if (!list.length) return null;
      const priced = list.filter((o) => o.p != null);
      const best = priced.length ? priced.reduce((a, b) => (b.p < a.p ? b : a)) : list[0];
      const label = t(DD_GROUPS[cat]);
      const count = list.length > 1 && CAT_COUNT[cat] ? t(CAT_COUNT[cat], { n: list.length }) : '';
      const cost = cat === 'chest' ? '' : best.cost || '';
      const det = count || (cat === 'chest' ? best.text : '');
      return {
        cat,
        val: `c:${cat}`,
        n: list.length,
        text: `${label}${det ? ` (${det})` : ''}`,
        html: `${cost}<span class="cr-dd-who">${cost ? ' — ' : ''}${esc(label)}${det ? ` <small>${esc(det)}</small>` : ''}</span>`,
      };
    }).filter(Boolean);
    return [all[0], ...cats];
  }
  // lista própria (o <select> do navegador não mostra ícones); só aparece quando há o que escolher
  function catSelect(id, n, inTree, isRoot) {
    const opts = catOptions(id, n, isRoot);
    const cats = opts.slice(1);
    if (!cats.length || (cats.length === 1 && cats[0].n < 2)) return '';
    const cat = curCat(id);
    const cur = opts.find((o) => o.cat === cat && cat) || opts[0];
    return `<span class="cr-buy"><span>${esc(t('cr.buyFrom'))}</span>
      <button type="button" class="cr-dd-btn" data-buy="${id}" data-n="${n}"${isRoot ? ' data-root="1"' : ''}${inTree ? ` data-group="buy${id}" data-idx="0"` : ''}
        aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(`${t('cr.buyFrom')} ${name(id)}: ${cur.text}`)}">
        <span class="cr-dd-val">${cur.html}</span><span class="cr-dd-caret" aria-hidden="true">▾</span>
      </button></span>`;
  }
  // 2º seletor, logo abaixo: qual receita / comerciante / baú dentro da categoria (só com mais de uma opção)
  function specSelect(id, n, inTree, isRoot) {
    const cat = curCat(id);
    if (!cat) return '';
    const opts = choiceOptions(id, n, isRoot).filter((o) => o.grp === cat);
    if (opts.length < 2) return '';
    const val = curVal(id);
    const cur = opts.find((o) => o.val === val) || opts[0];
    const lbl = t(`cr.spec.${cat}`);
    return `<span class="cr-buy cr-spec"><span>${esc(lbl)}</span>
      <button type="button" class="cr-dd-btn" data-buy="${id}" data-n="${n}" data-spec="${cat}"${isRoot ? ' data-root="1"' : ''}${inTree ? ` data-group="spec${id}" data-idx="0"` : ''}
        aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(`${lbl} ${name(id)}: ${cur.text}`)}">
        <span class="cr-dd-val">${cur.html}</span><span class="cr-dd-caret" aria-hidden="true">▾</span>
      </button></span>`;
  }
  // "auto: fabricar, Receita 2 (Armorsmith)" embaixo do nó; o clique fixa essa escolha (troca para a categoria)
  function autoLine(id, n, ci, isRoot) {
    if (curCat(id)) return '';
    const rs = g.byOut.get(id) || [];
    let val = '';
    let txt = '';
    if (rs.length && ci !== BUY) {
      if (isRoot && rs.length < 2) return '';
      val = `r:${ci}`;
      txt = t('cr.autoPickCraft', { r: optLabel(rs[ci], ci) });
    } else {
      const s = sourceOf(id, n);
      if (s.kind === 'tp') { val = 'tp'; txt = t('cr.autoPickTp'); }
      else if (s.kind === 'npc') {
        const who = s.who || s.grp[2][0];
        val = `n:${s.gi}:${vendorName(who)}`;
        txt = t('cr.autoPickNpc', { v: vendorName(who) });
      } else return '';
    }
    const c = cheapest(id);
    const craft = c?.craft && !c.craft.miss ? coinText(c.craft.v) : '—';
    const buy = c?.buy ? coinText(c.buy.v) : '—';
    const tip = `${t('cr.autoTip', { c: craft, b: buy })}${c?.craft?.miss ? ` ${t('cr.autoMiss')}` : ''} ${t('cr.autoPickTip')}`;
    return `<button type="button" class="cr-auto-pick" data-auto-pick="${esc(val)}" data-auto-item="${id}" title="${esc(tip)}">${esc(txt)}</button>`;
  }
  // os dois seletores + a linha "auto" (na árvore e na lista de compras)
  function choiceSelect(id, n, inTree, isRoot = false) {
    if (typeof id !== 'number' || !n) return '';
    const cs = catSelect(id, n, inTree, isRoot);
    if (!cs) return '';
    return `${cs}${specSelect(id, n, inTree, isRoot)}${autoLine(id, n, recipeOf(id).ci, isRoot)}`;
  }
  // aplica uma escolha: '' automático, 'r:<receita>', 'tp', 'n:<grupo>:<mercador>' ou 'b:<baú>'
  function applyPick(bid, val) {
    if (!val) { delete buyPick[bid]; delete choice[bid]; }
    else if (val.startsWith('r:')) { choice[bid] = Number(val.slice(2)); delete buyPick[bid]; }
    else { buyPick[bid] = val; choice[bid] = BUY; }
    writeJson(BUY_STORE, buyPick);
  }
  // categoria escolhida no 1º seletor -> a opção dentro dela (a que já estava, a do automático ou a primeira)
  function catDefault(id, cat) {
    const cur = curVal(id);
    if (cat === 'craft') return cur.startsWith('r:') ? cur : `r:${cheapest(id)?.craft?.ri ?? 0}`;
    if (cat === 'tp') return 'tp';
    if (cat === 'npc') {
      if (cur.startsWith('n:')) return cur;
      const vo = vendorOpts(id);
      return (vo.find((o) => o.grp === goldGrp(id)) || vo[0])?.key || '';
    }
    if (cat === 'chest') return cur.startsWith('b:') ? cur : (chestOpts(id)[0] ? `b:${chestOpts(id)[0][0]}` : '');
    return '';
  }

  // escolha automática: o jeito mais barato em ouro (veja cheapest); o item escolhido sempre é fabricado
  function defaultChoice(id) {
    const rs = g.byOut.get(id) || [];
    if (!rs.length) return BUY;
    const c = cheapest(id);
    if (id === current) return c.craft ? c.craft.ri : 0;
    return c.how === 'craft' ? c.ri : BUY;
  }
  const isManual = (id) => id in choice || !!buyPick[id];
  const recipeOf = (id) => {
    const rs = g.byOut.get(id) || [];
    let ci = id in choice ? choice[id] : (buyPick[id] && id !== current ? BUY : defaultChoice(id));
    if (ci === BUY && id === current && rs.length) ci = defaultChoice(id);   // o produto nunca é comprado pronto
    const r = ci === BUY ? null : rs[Math.min(ci, rs.length - 1)];
    return { rs, ci, r };
  };
  const benchName = (r) => (r.src === 'forge' ? 'Mystic Forge' : `${r.disc.join(', ') || t('wb.noDisc')} · ${t('craft.level', { n: fmtNum(r.lv, 0) })}`);

  // árvore de cima para baixo: o produto no topo, os materiais embaixo ligados por linhas
  const totals = new Map();   // materiais (folhas) somados
  function expand(id, qty, depth, path, key) {
    const { r } = typeof id === 'number' ? recipeOf(id) : {};
    if (!r || depth >= MAX_DEPTH || path.has(id)) {
      totals.set(id, (totals.get(id) || 0) + qty);
      return '';
    }
    const crafts = Math.ceil(qty / (r.n || 1));
    const next = new Set(path); next.add(id);
    const kids = r.ing.map(([iid, n], k) => `<li class="wb-node">${itemNode(iid, crafts * n, depth + 1, next, `${key}.${k}`)}</li>`).join('');
    return `<ul class="wb-branch">${kids}</ul>`;
  }

  // etiqueta da escolha automática ("fabricar" ou "comprar"), com os dois custos no balão
  function autoTag(id, ci) {
    const c = cheapest(id);
    const craft = c?.craft && !c.craft.miss ? coinText(c.craft.v) : '—';
    const buy = c?.buy ? coinText(c.buy.v) : '—';
    const tip = `${t('cr.autoTip', { c: craft, b: buy })}${c?.craft?.miss ? ` ${t('cr.autoMiss')}` : ''}`;
    const how = ci === BUY ? 'buy' : 'craft';
    return `<span class="cr-tag cr-tag-auto is-${how}" title="${esc(tip)}">${esc(t(how === 'buy' ? 'cr.autoBuy' : 'cr.autoCraft'))}</span>`;
  }

  function itemNode(id, qty, depth, path, key = 'r') {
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
    if (isItem) inTree.add(id);
    const icon = gwIcon(it(id)[1], 'wb-icon', '', 44);
    const frame = isItem
      ? `<button type="button" class="wb-frame${r ? '' : ' wb-frame-leaf'}${rarCls(id)}" data-item-link="${esc(id)}" title="${esc(name(id))}">${icon}</button>`
      : `<span class="wb-frame wb-frame-leaf" title="${esc(name(id))}">${icon}</span>`;
    const tags = [];
    if (r?.src === 'forge') tags.push(`<a class="cr-tag cr-tag-wiki" href="${esc(wikiUrl(r.page))}" target="_blank" rel="noopener" title="${esc(t('cr.wikiTitle'))}">wiki</a>`);
    if (!r && isItem && vd.v[id]) tags.push(`<span class="cr-tag cr-tag-npc" title="${esc(t('cr.npcTitle'))}">NPC</span>`);
    const pickHtml = need && isItem ? choiceSelect(id, need, true, depth === 0) : '';
    // sem seletor (nada a escolher), a etiqueta ainda diz se o automático fabrica ou compra
    if (isItem && depth > 0 && rs.length && need && !isManual(id) && !pickHtml.includes('cr-auto-pick')) tags.push(autoTag(id, ci));
    // os filhos são montados sempre (a lista de compras e o "Tenho" dependem deles); recolhido, só não aparecem
    const kids = `${need ? expand(id, need, depth, path, key) : ''}${!r && need && isItem ? sourceNode(id, need) : ''}`;
    const open = isOpen(key);
    let foldBtn = '';
    if (FOLD && kids && depth > 0) {
      foldStat[open ? 'open' : 'closed'] += 1;
      const lbl = t(open ? 'cr.foldClose' : 'cr.foldOpen');
      foldBtn = `<button type="button" class="cr-fold" data-fold="${esc(key)}" data-group="fold" data-idx="${esc(key)}" aria-expanded="${open}" aria-label="${esc(`${lbl}: ${name(id)}`)}" title="${esc(lbl)}">${open ? '−' : '+'}</button>`;
    }
    return `<div class="wb-card">
        <span class="wb-frames">${frame}</span>
        <span class="wb-name${rarCls(id)}">${esc(name(id))}</span>
        ${avail == null ? `<span class="wb-n">×${esc(fmtNum(qty, 0))}</span>` : haveFrac(avail, qty)}
        ${isItem ? tpVals(id) : ''}
        ${r && need ? `<span class="wb-bench${r.src ? ' is-forge' : ''}"><span>${esc(benchName(r))}</span></span>` : ''}
        ${tags.length ? `<span class="cr-tags">${tags.join('')}</span>` : ''}
        ${pickHtml}
        ${foldBtn}
      </div>${open ? kids : ''}`;
  }

  // "Ver valores dos itens no Trading Post": compra e venda (cada unidade), só para itens com preço no TP
  function tpVals(id) {
    const p = SHOW_TP && tpp.get(id);
    if (!p) return '';
    const tip = t('cr.tpValsTip', { b: p.b ? coinText(p.b) : '—', s: p.s ? coinText(p.s) : '—' });
    const part = (lbl, v) => `<span class="cr-tpv-row"><small>${esc(lbl)}</small> ${v ? costHtml(vd, gg, [[v, 'c1']]) : '—'}</span>`;
    return `<span class="cr-tpv" title="${esc(tip)}">${part(t('cr.tpBuy'), p.b)}${part(t('cr.tpSell'), p.s)}</span>`;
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
  const chestAttrs = (box, id, n) => `data-chest="${esc(box)}" data-chest-item="${esc(id)}" data-chest-n="${esc(n)}"`;
  // "×3 baús · garantido" (quantos baús abrir para a quantidade; com chance, é só uma estimativa por baixo)
  const chestCount = (s) => `${t('cr.chestBoxes', { n: fmtNum(s.times, 0) })}${s.ch ? ` · ${chanceLabel(s.ch)}` : ''}`;
  const vendAttrs = (who, id, n, gi) => `data-vend="${esc(vendorName(who))}" data-vend-item="${esc(id)}" data-vend-n="${esc(n)}" data-vend-gi="${esc(gi)}"`;
  function sourceNode(id, n) {
    const s = sourceOf(id, n);
    let card;
    if (s.kind === 'npc') {
      const who = s.who || s.grp[2][0];
      const at = vendAttrs(who, id, n, s.gi);
      // ícone da moeda principal (a primeira) que ele cobra por este item; sem ícone conhecido, o desenho de loja
      const ci = curIcon(s.grp[1][0]?.[1]);
      const pic = ci ? gwIcon(ci, 'cr-vend-cur', curName(s.grp[1][0][1]), 40) : VEND_ICON;
      card = `<div class="wb-card cr-vend-card">
          <span class="wb-frames"><button type="button" class="wb-frame cr-vend-frame" ${at} title="${esc(t('cr.vendPanel'))}">${pic}</button></span>
          <button type="button" class="wb-name cr-vend-name" ${at} title="${esc(t('cr.vendPanel'))}">${esc(vendorName(who))}</button>
          <span class="cr-vend-cost">${costHtml(vd, gg, s.grp[1], s.times)}</span>
        </div>`;
    } else if (s.kind === 'tp') {
      card = `<div class="wb-card cr-vend-card is-tp">
          <span class="wb-frames"><span class="wb-frame cr-vend-frame">${TP_ICON}</span></span>
          <span class="wb-name">Trading Post</span>
          <span class="cr-vend-cost">${costHtml(vd, gg, s.cost)}</span>
        </div>`;
    } else if (s.kind === 'chest') {
      // baú escolhido à mão: abre o painel com os lugares onde se pega o baú
      const [bn, bi, br] = boxInfo(id, s.box);
      const at = chestAttrs(s.box, id, n);
      card = `<div class="wb-card cr-vend-card is-chest">
          <span class="wb-frames"><button type="button" class="wb-frame cr-vend-frame${br ? ` rar-${esc(br)}` : ''}" ${at} title="${esc(t('cr.chestPanel'))}">${gwIcon(bi, 'wb-icon', '', 40)}</button></span>
          <button type="button" class="wb-name cr-vend-name" ${at} title="${esc(t('cr.chestPanel'))}">${esc(bn)}</button>
          <span class="cr-vend-cost">${esc(chestCount(s))}</span>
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
    // escolha da pessoa no "Obter de:"
    const pick = buyPick[id];
    if (pick === 'tp' && prices.has(id)) return tp(null);
    if (pick && pick.startsWith('n:')) {
      const o = vendorOpts(id).find((x) => x.key === pick);
      if (o) return npc(o.grp, o.who);
    }
    if (pick && pick.startsWith('b:')) {
      const box = Number(pick.slice(2));
      const row = (chests.get(id)?.i || []).find((x) => x[0] === box);
      if (row) return { kind: 'chest', box, q: row[1] || 1, ch: row[2], times: Math.ceil(n / (row[1] || 1)), cost: [] };
    }
    // automático: o mais barato em ouro (Trading Post ou NPC que cobra só ouro); sem nada em ouro, o primeiro NPC
    // (moedas de mapa, Karma, festivais...). Baú nunca é escolhido sozinho.
    const b = buyUnit(id);
    if (b) return b.k === 'npc' ? npc(b.grp) : tp(goldGrp(id) || groups[0]);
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
      const pickSel = choiceSelect(id, n, false);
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
      } else if (s.kind === 'chest') {
        src = `<span class="cr-src cr-src-chest"><strong>${esc(t('cr.srcChest'))}</strong> <a href="#" ${chestAttrs(s.box, id, n)} title="${esc(t('cr.chestPanel'))}">${esc(boxInfo(id, s.box)[0])}</a>
          <small>${esc(chestCount(s))}</small></span>`;
      } else if (s.kind === 'cur') {
        src = `<span class="cr-src">${esc(t('cr.srcCur'))}</span>`;
      } else {
        // "como conseguir": a janela do item da própria wiki (Onde conseguir, Sai de, Vendido por)
        src = `<span class="cr-src cr-src-game">${esc(t('cr.srcGame'))} <a href="#" data-item-link="${esc(id)}">${esc(t('cr.howGetItem'))}</a></span>`;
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
    // materiais da lista + todos os itens da árvore (para "Ver valores dos itens no Trading Post") + tudo o que
    // poderia entrar nela por outra receita (para achar o jeito mais barato)
    const need = [...new Set([...totals.keys(), ...inTree, ...(current ? subtreeIds(current) : [])])].filter((id) => typeof id === 'number' && !priced.has(id));
    if (!need.length) { pricesReady = true; return; }
    pricesReady = false;
    need.forEach((id) => priced.add(id));
    for (let i = 0; i < need.length; i += 150) {
      try {
        const r = await fetch(`https://api.guildwars2.com/v2/commerce/prices?ids=${need.slice(i, i + 150).join(',')}`, { credentials: 'omit', cache: 'no-store' });
        if (r.ok || r.status === 206) {
          (await r.json()).forEach((p) => {
            const b = p.buys?.unit_price || 0;
            const s = p.sells?.unit_price || 0;
            if (b || s) tpp.set(p.id, { b, s });
            if (s || b) prices.set(p.id, s || b);
          });
        }
      } catch (e) { /* sem internet ou API fora: a lista fica sem preço do TP */ }
    }
    pricesReady = true;
    if (!main.isConnected) return;
    // com os preços, a fonte de alguns materiais vira o Trading Post: redesenha (a posição da árvore é guardada)
    render();
  }
  let pricesReady = false;

  // baús que dão os materiais na tela (só a parte do arquivo de cada item); achou algum: redesenha com a opção
  const chestAsked = new Set();
  async function fetchChests() {
    const ids = [...new Set([...totals.keys(), ...inTree])].filter((id) => typeof id === 'number' && !chestAsked.has(id));
    if (!ids.length) return;
    ids.forEach((id) => chestAsked.add(id));
    const res = await Promise.all(ids.map((id) => loadChest(id).catch(() => null)));
    let found = false;
    ids.forEach((id, k) => { chests.set(id, res[k]); if (res[k]?.i?.length) found = true; });
    if (found && main.isConnected) render();
  }

  // topo da árvore: "Custo mais barato" e, com a árvore recolhida, "Expandir tudo" / "Recolher tudo"
  const barEl = document.createElement('div');
  barEl.className = 'cr-tree-tools';
  root.querySelector('.wb-tree-head')?.appendChild(barEl);
  function renderBar(qty) {
    const c = cheapest(current);
    const rs = g.byOut.get(current) || [];
    let cheap;
    if (!pricesReady) cheap = `<small>${esc(t('cr.pricesLoading'))}</small>`;
    else if (c?.craft && rs[c.craft.ri]) {
      const r = rs[c.craft.ri];
      const s = craftSum(r, new Set([current]));
      const total = s.v * Math.ceil(qty / (r.n || 1));
      cheap = `${costHtml(vd, gg, [[Math.round(total), 'c1']])}${s.miss ? ` <small>${esc(t('cr.cheapMiss'))}</small>` : ''}`;
      if (c.buy && !s.miss && c.buy.v * qty < total) cheap += ` <small>${esc(t('cr.cheapTp', { v: coinText(c.buy.v * qty) }))}</small>`;
    } else cheap = '—';
    barEl.innerHTML = `<span class="cr-cheap"><strong>${esc(t('cr.cheapTitle'))}</strong> ${cheap}${helpTip('cr.cheapHint1 cr.cheapHint2 cr.cheapHint3')}</span>
      ${FOLD ? `<button type="button" class="guide-chip cr-fold-all" data-fold-all="${foldStat.closed ? 'open' : 'close'}">${esc(t(foldStat.closed ? 'cr.foldAll' : 'cr.unfoldAll'))}</button>` : ''}`;
  }
  barEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fold-all]');
    if (!b) return;
    resetFold();
    foldAllOpen = b.dataset.foldAll === 'open';
    render();
  });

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
    inTree.clear();
    cheapMemo.clear();
    foldStat.open = 0; foldStat.closed = 0;
    closeDd();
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
    // (na horizontal, a distância até o meio: a árvore cresce para os dois lados quando chegam os preços do TP)
    const keep = sc0 && treeArea.dataset.item === String(current)
      ? { l: sc0.scrollLeft - (sc0.scrollWidth - sc0.clientWidth) / 2, t: sc0.scrollTop, y: window.scrollY } : null;
    treeArea.dataset.item = String(current);
    treeArea.innerHTML = `<div class="wb-tree-scroll"><div class="wb-tree">${tree}</div></div>`;
    renderList();
    fetchPrices();   // (sem nada novo para buscar, já marca os preços como prontos antes da barra)
    fetchChests();
    renderBar(qty);
    fitHeight();
    const sc = treeArea.querySelector('.wb-tree-scroll');
    applyTreeZoom(sc);
    if (sc && keep) { sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2 + keep.l; sc.scrollTop = keep.t; window.scrollTo(window.scrollX, keep.y); }
    else if (sc) {
      // item novo começa centrado no produto, com o produto no alto (a margem vazia de cima fica fora da vista)
      sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;
      sc.scrollTop = Math.max(0, treePad(sc).y - 16);
    }
    followAnchor(sc);
  }

  // margem vazia de mais ou menos meia tela em volta da árvore: dá para arrastar um pouco além das bordas.
  // Fica do mesmo tamanho na tela em qualquer zoom (o padding é dividido pelo zoom do .wb-tree).
  // (medida uma vez por árvore desenhada: no celular a altura da área depende do próprio conteúdo)
  const treePad = (sc) => sc.wbPad || (sc.wbPad = { x: Math.round(sc.clientWidth / 2), y: Math.round(Math.min(sc.clientHeight, window.innerHeight * 0.75) / 2) });
  // roda do mouse sobre a árvore = zoom (aproxima/afasta no ponto do cursor), como no mapa
  // (o nível fica guardado no próprio treeArea, para valer também ao trocar de item)
  function applyTreeZoom(sc) {
    const tr = sc && sc.querySelector('.wb-tree');
    if (!tr) return;
    const z = Number(treeArea.dataset.zoom) || 1;
    const p = treePad(sc);
    tr.style.zoom = z;
    tr.style.padding = `${p.y / z}px ${p.x / z}px`;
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
    const p = treePad(sc);   // a margem não muda com o zoom; só a árvore dentro dela
    const l0 = sc.scrollLeft;
    const t0 = sc.scrollTop;
    applyTreeZoom(sc);
    sc.scrollLeft = p.x + (l0 + mx - p.x) * k - mx;
    sc.scrollTop = p.y + (t0 + my - p.y) * k - my;
  }, { passive: false });

  function syncUrl() {
    const q = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    history.replaceState(null, '', `${treeHash(current)}${q > 1 ? `&qty=${q}` : ''}`);
    writeJson(LAST_STORE, { id: current, q });   // abre de novo neste item na próxima visita
  }

  function pickItem(id) {
    if (!g.byOut.has(id)) return;
    current = id;
    resetFold();   // item novo: a árvore recolhida começa só com os materiais diretos
    search.value = name(id);
    suggest.hidden = true;
    syncUrl();
    render();
    ensureAcct();   // caixa marcada: a conta é lida de novo se a leitura já passou dos 5 minutos
  }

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
    let msg = '';
    if (USE_ACCT && !hasKey) msg = `<p class="cr-acct-msg is-warn">${esc(t('cr.acctNoKey'))} <a href="#personagem">${esc(t('cr.acctGoKey'))}</a></p>`;
    else if (USE_ACCT && acctBusy) msg = `<p class="cr-acct-msg">${esc(t('cr.acctLoading'))}</p>`;
    else if (USE_ACCT && ACCT?.missing.length) msg = `<p class="cr-acct-msg is-warn">${esc(t('cr.acctMissing', { p: ACCT.missing.map((p) => PERM_NAMES[p]).join(', ') }))}</p>`;
    acctEl.innerHTML = `<h3 class="wb-base-title">${esc(t('cr.acctTitle'))}${helpTip('cr.acctHint1 cr.acctHint2 cr.acctHint3')}</h3>
      <div class="cr-acct-row">
        <label class="cr-acct-check"><input type="checkbox" data-acct-on${USE_ACCT ? ' checked' : ''} /> <span>${esc(t('cr.acctUse'))}</span></label>
        ${USE_ACCT && hasKey ? `<button type="button" class="cr-acct-refresh" data-acct="load"${acctBusy ? ' disabled' : ''} title="${esc(t('cr.acctReloadTip'))}" aria-label="${esc(t('cr.acctReloadTip'))}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg><span>${esc(t('cr.acctReload'))}</span></button>` : ''}
      </div>
      ${msg}
      ${USE_ACCT && acctErr ? `<p class="cr-acct-msg is-warn">${esc(acctErr)}</p>` : ''}
      ${manualN ? `<button type="button" class="cr-acct-clear" data-acct="clear">${esc(t('cr.haveClear', { n: manualN }))}</button>` : ''}`;
  }
  // caixa marcada: lê a conta só se ainda não foi lida com esta chave nos últimos 5 minutos (force: botão atualizar)
  function ensureAcct(force = false) {
    if (!USE_ACCT || acctBusy) return;
    const key = readApiKey();
    // chave apagada ou trocada na aba Personagem: a leitura antiga não vale mais
    if (ACCT && ACCT.key !== key) { ACCT = null; delete treeArea.dataset.item; render(); }
    if (!key) { renderAcct(); return; }   // sem chave: só o aviso com o link para a aba Personagem, nada de API
    if (!force && acctFresh(key)) return;
    loadAccount(key);
  }
  async function loadAccount(key) {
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
      ACCT = { items, wallet, chars, key, at: Date.now(), missing: ['inventories', 'characters', 'wallet'].filter((p) => !perms.has(p)) };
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
    if (a === 'load') ensureAcct(true);
    else if (a === 'clear') {
      Object.keys(manual).forEach((k) => delete manual[k]);
      writeJson(HAVE_STORE, manual);
      renderAcct();
      render();
    }
  });
  acctEl.addEventListener('change', (e) => {
    if (!e.target.matches('[data-acct-on]')) return;
    USE_ACCT = e.target.checked;
    writeJson(ACCT_STORE, { on: USE_ACCT });   // só a escolha; os dados da conta ficam na memória
    acctErr = '';
    renderAcct();
    delete treeArea.dataset.item;   // o "tenho/preciso" da conta entra ou sai: volta a centrar no produto
    render();
    ensureAcct();
  });
  renderAcct();
  ensureAcct();   // caixa já marcada: lê a conta sozinha ao abrir o Crafting (ou usa a leitura dos últimos 5 minutos)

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

  // ---------------------------------------------------------------- "Comprar de:" (lista própria, com ícones)
  // A lista abre presa ao <body> (position: fixed), para não ser cortada pela área da árvore nem pelo zoom.
  let dd = null;   // { btn, list }
  function closeDd(focusBtn) {
    if (!dd) return;
    const { btn, list } = dd;
    dd = null;
    list.remove();
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn && btn.isConnected) btn.focus();
  }
  function openDd(btn) {
    closeDd();
    const id = Number(btn.dataset.buy);
    const n = Number(btn.dataset.n);
    const isRoot = btn.dataset.root === '1';
    const spec = btn.dataset.spec;
    const list = document.createElement('ul');
    list.className = 'cr-dd-list';
    list.setAttribute('role', 'listbox');
    // 1º seletor: as categorias; 2º (data-spec): as opções daquela categoria
    let opts;
    let pick;
    if (spec) {
      opts = choiceOptions(id, n, isRoot).filter((o) => o.grp === spec);
      pick = curVal(id);
      list.setAttribute('aria-label', `${t(`cr.spec.${spec}`)} ${name(id)}`);
    } else {
      opts = catOptions(id, n, isRoot);
      const cat = curCat(id);
      pick = cat ? `c:${cat}` : '';
      list.setAttribute('aria-label', `${t('cr.buyFrom')} ${name(id)}`);
    }
    list.innerHTML = opts.map((o, i) => `<li role="option" tabindex="-1" id="crdd-${i}" data-val="${esc(o.val)}" aria-selected="${o.val === pick}">${o.html}</li>`).join('');
    document.body.appendChild(list);
    // embaixo do botão (ou em cima, se não couber), sem passar da tela; cabe a 375 px
    const r = btn.getBoundingClientRect();
    const w = Math.min(Math.max(r.width, 260), window.innerWidth - 16);
    list.style.width = `${w}px`;
    list.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8)}px`;
    const below = window.innerHeight - r.bottom - 8;
    const h = Math.min(list.scrollHeight, 320);
    if (below >= h || below >= r.top - 8) { list.style.top = `${r.bottom + 4}px`; list.style.maxHeight = `${Math.max(120, below - 4)}px`; }
    else { list.style.bottom = `${window.innerHeight - r.top + 4}px`; list.style.maxHeight = `${Math.max(120, r.top - 12)}px`; }
    btn.setAttribute('aria-expanded', 'true');
    dd = { btn, list };
    (list.querySelector('[aria-selected="true"]') || list.querySelector('[data-val]'))?.focus({ preventScroll: true });
    list.addEventListener('click', (e) => { const li = e.target.closest('[data-val]'); if (li) pickDd(li.dataset.val); });
    list.addEventListener('keydown', (e) => {
      const items = [...list.querySelectorAll('[data-val]')];
      const i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items[Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus({ preventScroll: false });
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (i >= 0) pickDd(items[i].dataset.val);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeDd(true);
      } else if (e.key === 'Tab') closeDd(true);
    });
  }
  function pickDd(val) {
    if (!dd) return;
    const { btn } = dd;
    closeDd();
    setAnchor(btn);   // só vale na árvore (na lista de compras não há o que seguir)
    const bid = btn.dataset.buy;
    // categoria: a opção dentro dela é a que já estava, a do automático ou a primeira
    applyPick(bid, val.startsWith('c:') ? catDefault(Number(bid), val.slice(2)) : val);
    render();
    // o foco volta para o mesmo seletor, já redesenhado
    const again = root.querySelector(`.cr-dd-btn[data-buy="${CSS.escape(bid)}"]${btn.dataset.spec ? '[data-spec]' : ':not([data-spec])'}${btn.dataset.group ? '[data-group]' : ':not([data-group])'}`);
    again?.focus({ preventScroll: true });
  }
  main.addEventListener('keydown', (e) => {
    const btn = e.target.closest('.cr-dd-btn');
    if (btn && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openDd(btn); }
  });
  // fecha ao clicar fora, ao rolar a página ou a árvore (a lista ficaria solta), ao mudar o tamanho e ao trocar de página
  const ddOutside = (e) => {
    if (!main.isConnected) { document.removeEventListener('pointerdown', ddOutside, true); return; }
    if (dd && !dd.list.contains(e.target) && !dd.btn.contains(e.target)) closeDd();
  };
  document.addEventListener('pointerdown', ddOutside, true);
  const ddScroll = (e) => {
    if (!main.isConnected) { window.removeEventListener('scroll', ddScroll, true); window.removeEventListener('resize', ddScroll); return; }
    if (dd && !(e.target instanceof Node && dd.list.contains(e.target))) closeDd();
  };
  window.addEventListener('scroll', ddScroll, true);
  window.addEventListener('resize', ddScroll);
  window.addEventListener('hashchange', () => closeDd(), { once: true });

  // "Ver valores dos itens no Trading Post" (compra e venda de cada item da árvore)
  const tpvEl = document.createElement('label');
  tpvEl.className = 'items-check cr-tpv-toggle';
  tpvEl.innerHTML = `<input type="checkbox" id="cr-tpv"${SHOW_TP ? ' checked' : ''} /> <span>${esc(t('cr.tpVals'))}</span>${helpTip('cr.tpValsHint')}`;
  qtyEl.closest('label').after(tpvEl);
  tpvEl.querySelector('input').addEventListener('change', (e) => {
    SHOW_TP = e.target.checked;
    writeJson(TPV_STORE, { on: SHOW_TP });
    render();   // mesma árvore: a posição é guardada
  });
  // "Árvore recolhida": todo item abre só com os materiais diretos (salvo no navegador)
  const foldEl = document.createElement('label');
  foldEl.className = 'items-check cr-fold-toggle';
  foldEl.innerHTML = `<input type="checkbox" id="cr-fold"${FOLD ? ' checked' : ''} /> <span>${esc(t('cr.foldTree'))}</span>${helpTip('cr.foldHint')}`;
  tpvEl.after(foldEl);
  foldEl.querySelector('input').addEventListener('change', (e) => {
    FOLD = e.target.checked;
    writeJson(FOLD_STORE, { on: FOLD });
    resetFold();
    delete treeArea.dataset.item;   // a árvore muda muito de tamanho: volta a centrar no produto
    render();
  });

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

  // painel do baú: o que ele dá deste material e onde se pega o baú (wiki, GFDL 1.3), com "Ver no mapa"
  async function openChestPanel(el) {
    const box = Number(el.dataset.chest);
    const id = Number(el.dataset.chestItem);
    const n = Number(el.dataset.chestN) || 1;
    const p = ensurePanel();
    const body = p.querySelector('.item-modal-body');
    body.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    p.hidden = false;
    const ce = await loadChest(box).catch(() => null);
    const row = (chests.get(id)?.i || []).find((x) => x[0] === box);
    const [bn, bi, br] = ce?.items?.[box] || boxInfo(id, box);
    const srcs = ce?.s?.length
      ? `<ul class="chest-srcs">${ce.s.map((s) => sourceRow(s, ce.maps, bn)).join('')}</ul>
        ${ce.s.some((s) => s[2].some((l) => l[2] != null)) ? `<p class="vd-also"><small>${esc(t('chest.approx'))}</small></p>` : ''}`
      : `<p class="vd-noplace">${esc(t('cr.cpNoPlace'))}</p>`;
    const times = row ? Math.ceil(n / (row[1] || 1)) : 0;
    body.innerHTML = `
      <div class="cr-vp-head">
        <span class="cr-vp-icon cr-cp-icon">${gwIcon(bi, 'wb-icon', '', 44)}</span>
        <div><h2 id="crVendTitle" class="${br ? `rar-${esc(br)}` : ''}">${esc(bn)}</h2><span class="vd-svc">${esc(t('cr.grpChest'))}</span></div>
      </div>
      ${row ? `<h3>${esc(t('cr.cpGives'))}</h3>
        <p class="cr-vp-price"><a href="#" class="ing-chip" data-item-link="${id}">${gwIcon(it(id)[1], 'ing-icon', '', 28)}<span class="ing-name">${esc(name(id))}</span><span class="ing-n">×${esc(fmtNum(row[1] || 1, 0))}</span></a>
          <small>${esc([chanceLabel(row[2]), t('cr.cpNeed', { n: fmtNum(n, 0), k: fmtNum(times, 0) })].filter(Boolean).join(' · '))}</small></p>` : ''}
      <h3>${esc(t('chest.where'))}</h3>
      ${srcs}
      <p class="cr-vp-all"><a href="#" class="guide-chip" data-item-link="${box}">${esc(t('cr.cpOpen'))}</a></p>
      <p class="vend-credit">${t('chest.credit', { url: esc(wikiUrl(ce?.p || bn)) })}</p>`;
  }

  main.addEventListener('click', (e) => {
    const db = e.target.closest('.cr-dd-btn');
    if (db) { if (dd?.btn === db) closeDd(); else openDd(db); return; }
    // abrir/fechar um nó da árvore recolhida: o nó fica no mesmo lugar da tela
    const fb = e.target.closest('[data-fold]');
    if (fb) {
      const k = fb.dataset.fold;
      const wasOpen = fb.getAttribute('aria-expanded') === 'true';
      if (foldAllOpen) { if (wasOpen) foldClosed.add(k); else foldClosed.delete(k); }
      else if (wasOpen) foldOpen.delete(k); else foldOpen.add(k);
      setAnchor(fb);
      render();
      treeArea.querySelector(`[data-fold="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
      return;
    }
    // "auto: ..." clicado: fixa essa escolha; a tela segue o seletor de categoria do mesmo nó
    const ap = e.target.closest('[data-auto-pick]');
    if (ap) {
      setAnchor(ap.closest('.wb-card')?.querySelector('.cr-dd-btn[data-group]:not([data-spec])'));
      applyPick(ap.dataset.autoItem, ap.dataset.autoPick);
      render();
      return;
    }
    const cb = e.target.closest('[data-chest]');
    if (cb) { e.preventDefault(); openChestPanel(cb); return; }
    const vb = e.target.closest('[data-vend]');
    if (vb) { e.preventDefault(); openVendorPanel(vb); return; }
    const link = e.target.closest('[data-item-link]');
    if (link && window.openItemModal) { e.preventDefault(); window.openItemModal(link.dataset.itemLink); }
  });

  // item no endereço > último item visto (guardado no navegador) > Bolt
  const want = Number(params?.get('item'));
  const last = readJson(LAST_STORE);
  const fromUrl = g.byOut.has(want);
  const qty = fromUrl ? Number(params?.get('qty')) : Number(last.q);
  if (qty > 1) qtyEl.value = String(Math.min(999, Math.floor(qty)));
  pickItem(fromUrl ? want : g.byOut.has(Number(last.id)) ? Number(last.id) : DEFAULT_ITEM);
  if (!current) pickItem(craftable[0]?.id);
  return null;
}

export const _test = { rarLabel };
