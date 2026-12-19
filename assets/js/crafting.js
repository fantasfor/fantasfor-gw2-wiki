// Crafting no mesmo jeito da wiki do Soulmask: ingredientes em fichas clicáveis (ícone, nome, ×quantidade),
// a disciplina no lugar da bancada, e a janela do item com "Como fabricar", "Vendido por", "Usado para fabricar" e
// o botão "Ver no Crafting" (#crafting?item=ID).
// Dados: assets/data/rec/all.json (receitas de bancada, API oficial) e rec/index.json (moedas), de tools/build_gw2_pages.py;
// assets/data/craft/forge.json (Mystic Forge) e craft/vendors.json (mercadores), da Guild Wars 2 Wiki sob GFDL 1.3
// (tools/build_gw2_craft.py): cada receita da Forja e cada mercador levam o link da página de origem na wiki.
import { t } from './i18n.js?v=gw-2d92e0ae';
import { loadData, esc, gwIcon, chatButton, fmtNum, moreBlock } from './data.js?v=gw-2d92e0ae';
import { copyLinkButton } from './share.js?v=gw-2d92e0ae';
import { loadSrcLinks, srcLink } from './src-links.js?v=gw-2d92e0ae';

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
// tipo da receita: tradução própria, senão o nome da arma/armadura (type.*), senão o original do jogo
export const typeLabel = (ty) => tr(`rec.type.${ty}`, tr(`type.${ty}`, ty));
export const rarLabel = (r) => tr(`rar.${r}`, r || '');

// ------------------------------------------------------------------ dados (carregados uma vez, quando precisa)
export const WIKI = 'https://wiki.guildwars2.com/wiki/';
export const wikiUrl = (page) => WIKI + encodeURIComponent(String(page).replace(/ /g, '_')).replace(/%2F/g, '/');
// nome do mercador sem a subpágina da wiki ("Gharr Leadclaw/Weekly, Map Currency & Essence" -> "Gharr Leadclaw")
export const vendorName = (v) => String(v).split('/')[0];
export const wikiSearchUrl = (name) => `${WIKI}Special:Search?search=${encodeURIComponent(name)}`;

let graphP = null;
export function loadCraft() {
  if (!graphP) {
    const forgeP = loadData('craft/forge').catch(() => ({ r: [], items: {} }));
    graphP = Promise.all([loadData('rec/all'), loadData('rec/index'), forgeP]).then(([all, index, forge]) => {
      const byOut = new Map();   // item -> receitas que o criam (bancada primeiro, depois a Mystic Forge)
      const usedIn = new Map();  // item -> itens que o usam como ingrediente
      const recipes = all.r.map(([id, out, n, lv, disc, ing, type, chat, learn]) => ({
        id, out, n, lv, disc: disc.map((i) => all.disc[i]), ing, type, chat, learn
      }));
      // receitas da Forja (wiki): id "f<n>", sem disciplina nem nível; page = página de origem na wiki
      forge.r.forEach(([out, n, ing, page], i) => {
        // receitas que pedem o próprio item (promoção de material, sorteios) não entram na árvore
        if (ing.some(([iid]) => iid === out)) return;
        recipes.push({ id: `f${i}`, out, n, lv: 0, disc: [], ing, type: '', chat: '', learn: 0, src: 'forge', page });
      });
      const items = { ...forge.items, ...all.items };
      recipes.forEach((r) => {
        if (!byOut.has(r.out)) byOut.set(r.out, []);
        byOut.get(r.out).push(r);
        r.ing.forEach(([id]) => {
          if (typeof id !== 'number') return;
          if (!usedIn.has(id)) usedIn.set(id, new Set());
          usedIn.get(id).add(r.out);
        });
      });
      byOut.forEach((rs) => rs.sort((a, b) => (a.src ? 1 : 0) - (b.src ? 1 : 0) || a.lv - b.lv || a.ing.length - b.ing.length));
      return { items, cur: index.cur || {}, byOut, usedIn };
    }).catch((e) => { graphP = null; throw e; });
  }
  return graphP;
}

// [nome, ícone, raridade] de um item ou de uma moeda ("c2" = carma)
export function itemOf(g, id) {
  if (typeof id === 'string' && id[0] === 'c') {
    const c = g.cur[id.slice(1)] || ['?', ''];
    return [c[0], c[1], ''];
  }
  return g.items[id] || [String(id), '', ''];
}

// ------------------------------------------------------------------ peças
// ficha de ingrediente: abre a janela do item (moedas não abrem nada)
// tag: texto pequeno depois do nome (ex.: raridade e nível, para separar itens com o mesmo nome)
export function ingredientChip(g, id, n, tag = '') {
  const [name, icon, rar] = itemOf(g, id);
  const count = n ? `<span class="ing-n">×${esc(fmtNum(n, 0))}</span>` : '';
  const inner = `${gwIcon(icon, 'ing-icon', '', 28)}<span class="ing-name">${esc(name)}</span>${tag ? `<small class="ing-tag">${esc(tag)}</small>` : ''}${count}`;
  if (typeof id !== 'number') return `<span class="ing-chip ing-cur" title="${esc(name)}">${inner}</span>`;
  return `<a href="#" class="ing-chip${rar ? ` rar-${esc(rar)}` : ''}" data-item-link="${esc(id)}" title="${esc(name)}">${inner}</a>`;
}

// disciplina no lugar da bancada do Soulmask
export const discChip = (d) => `<span class="bench-chip" title="${esc(t(`rec.disc.${d}`))}">${esc(d)}</span>`;
export const forgeChip = () => `<span class="bench-chip bench-forge" title="${esc(t('cr.forgeTitle'))}">Mystic Forge</span>`;
const wikiLink = (page, cls = 'wiki-src') => `<a class="${cls}" href="${esc(wikiUrl(page))}" target="_blank" rel="noopener" title="${esc(t('cr.wikiTitle'))}">${esc(t('cr.wikiSrc'))}</a>`;

// ingredientes, disciplinas, nível e o que mais a receita tiver
export function recipeBlock(g, r, { chat = true } = {}) {
  const ing = r.ing.map(([id, n]) => `<div class="ing-group">${ingredientChip(g, id, n)}</div>`).join('');
  if (r.src === 'forge') {
    return `
    <div class="recipe-block">
      <div class="recipe-ings">${ing}</div>
      <div class="recipe-benches">${forgeChip()}</div>
      <div class="recipe-meta">${r.n > 1 ? `<span>${esc(t('craft.yields', { n: fmtNum(r.n, 0) }))}</span>` : ''}${wikiLink(r.page)}</div>
    </div>`;
  }
  const meta = [
    `<span>${esc(t('craft.level', { n: fmtNum(r.lv, 0) }))}</span>`,
    r.n > 1 ? `<span>${esc(t('craft.yields', { n: fmtNum(r.n, 0) }))}</span>` : '',
    r.learn ? `<span>${esc(t('craft.learn'))}</span>` : ''
  ].join('');
  return `
    <div class="recipe-block">
      <div class="recipe-ings">${ing}</div>
      ${r.disc.length ? `<div class="recipe-benches">${r.disc.map(discChip).join('')}</div>` : ''}
      <div class="recipe-meta">${meta}</div>
      ${chat && r.chat ? `<div class="recipe-chat">${chatButton(r.chat)}</div>` : ''}
    </div>`;
}

export const treeHash = (id) => `#crafting?item=${encodeURIComponent(id)}`;

// ------------------------------------------------------------------ mercadores (wiki, GFDL 1.3)
let vendP = null;
export function loadVendors() {
  if (!vendP) vendP = loadData('craft/vendors').catch(() => { vendP = null; return { v: {}, cur: {}, items: {} }; });
  return vendP;
}

// preço de uma oferta: [[valor, moeda]]; moeda 'c1' = cobre, 'cN' = moeda da carteira, número = item, texto = outro
export function costHtml(vd, g, cost, mult = 1) {
  return cost.map(([v, c]) => {
    const val = typeof v === 'number' ? v * mult : v;
    if (c === 'c1') return coinHtml(val);
    if (typeof c === 'string' && c[0] === 'c' && (vd.cur[c] || g.cur?.[c.slice(1)])) {
      const [nm, ic] = vd.cur[c] || g.cur[c.slice(1)];
      return `<span class="cost-part">${esc(fmtNum(val, 0))} ${gwIcon(ic, 'cost-icon', '', 18)}<span class="cost-name">${esc(nm)}</span></span>`;
    }
    if (typeof c === 'number') {
      const [nm, ic] = vd.items[c] || g.items?.[c] || [String(c), ''];
      return `<a href="#" class="cost-part" data-item-link="${c}">${esc(fmtNum(val, 0))} ${gwIcon(ic, 'cost-icon', '', 18)}<span class="cost-name">${esc(nm)}</span></a>`;
    }
    return `<span class="cost-part">${esc(fmtNum(val, 0))} <span class="cost-name">${esc(c)}</span></span>`;
  }).join('<span class="cost-plus">+</span>');
}

// linhas "Vendido por": mercadores (com link para a ficha na aba Comerciantes), quantidade, preço e lugar
// (a ficha tem o link da página de origem na wiki)
const vendorPage = (n, id) => `#comerciantes?v=${encodeURIComponent(vendorName(n))}&item=${encodeURIComponent(id)}`;
export function vendorList(vd, g, id, max = 4) {
  const groups = vd.v[id] || [];
  if (!groups.length) return '';
  const rows = groups.slice(0, max).map(([qty, cost, names, places, total]) => `<li class="vend-row">
      <span class="vend-cost">${qty > 1 ? `<small>${esc(t('cr.vendQty', { n: qty }))}</small> ` : ''}${costHtml(vd, g, cost)}</span>
      <span class="vend-who">${names.map((n) => `<a href="${esc(vendorPage(n, id))}" title="${esc(t('cr.vendSheet'))}">${esc(vendorName(n))}</a>`).join(', ')}${total > names.length ? ` <small><a href="#comerciantes?q=${encodeURIComponent((vd.items[id] || g.items?.[id] || [''])[0])}">${esc(t('cr.vendMore', { n: total - names.length }))}</a></small>` : ''}${places.length ? ` <small class="vend-where">· ${esc(places.join(', '))}</small>` : ''}</span>
    </li>`).join('');
  const more = groups.length > max ? `<li class="vend-row"><small><a href="#comerciantes?q=${encodeURIComponent((vd.items[id] || g.items?.[id] || [''])[0])}">${esc(t('cr.vendOther', { n: groups.length - max }))}</a></small></li>` : '';
  return `<ul class="vend-list">${rows}${more}</ul><p class="vend-credit">${t('cr.creditShort')}</p>`;
}

// ------------------------------------------------------------------ baús e containers (wiki, GFDL 1.3)
// assets/data/chest/p<n>.json (tools/build_gw2_chests.py): conteúdo, de onde vem e "Sai de"; só a parte do item
// (index.json: [[primeiro id, parte], ...] em ordem; a parte do item é a última que começa antes dele)
let chestIdxP = null;
const chestPartP = new Map();
export async function loadChest(id) {
  const num = Number(id);
  const linksP = loadSrcLinks();   // links internos das páginas de origem (o sourceRow responde na hora)
  if (!chestIdxP) chestIdxP = loadData('chest/index').catch(() => { chestIdxP = null; return { parts: [] }; });
  const parts = (await chestIdxP).parts || [];
  let lo = 0; let hi = parts.length - 1; let k = null;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (parts[m][0] <= num) { k = parts[m][1]; lo = m + 1; } else hi = m - 1; }
  if (!k) return null;
  if (!chestPartP.has(k)) chestPartP.set(k, loadData(`chest/${k}`).catch(() => { chestPartP.delete(k); return null; }));
  const part = await chestPartP.get(k);
  const e = part?.[num];
  await linksP;
  return e ? { ...e, items: part.items || {}, maps: part.maps || {} } : null;
}
export const chanceLabel = (c) => (c ? tr(`chest.ch.${c}`, c) : '');
// endereço do mapa interativo para um lugar [área, mapa, x, y, waypoint]: ponto (aproximado) ou o mapa inteiro
export function placeHref(l, maps, title) {
  const [area, mid, x, y] = l;
  const m = maps[mid];
  if (x != null) return `#mapas?at=${x},${y}&m=${mid}&t=${encodeURIComponent(`${title} · ${area}`)}`;
  return m && m[1] >= 0 ? `#mapas?m=${mid}` : '';
}
// uma linha de "Onde conseguir": tipo, página de origem (link para a página do site, quando temos) e os lugares, com "Ver no mapa" e o waypoint
export function sourceRow(s, maps, title) {
  const [kind, page, locs] = s;
  const places = locs.map((l) => {
    const m = maps[l[1]];
    const href = placeHref(l, maps, title);
    const label = [l[0], m && m[0] !== l[0] ? m[0] : ''].filter(Boolean).join(', ');
    return `<span class="chest-place">${esc(label)}${href ? ` <a class="chest-map" href="${esc(href)}">${esc(t('chest.onMap'))}</a>` : ''}${l[4] ? ` ${chatButton(l[4], t('vd.wp'), t('ev.wpTitle'))}` : ''}</span>`;
  }).join('');
  return `<li class="chest-src"><span class="chest-kind">${esc(tr(`chest.k.${kind}`, kind))}</span>
      ${srcLink(page)}${places ? `<span class="chest-places">${places}</span>` : ''}</li>`;
}
const CHEST_FOLD = 12;
function chestHtml(ce, num, name) {
  if (!ce) return '';
  const g = { items: ce.items };
  const chips = (list) => `<div class="used-in">${list.map(([i, q, ch]) => ingredientChip(g, i, q > 1 ? q : 0, chanceLabel(ch))).join('')}</div>`;
  const fold = (list) => (list.length > CHEST_FOLD + 1 ? `${chips(list.slice(0, CHEST_FOLD))}${moreBlock(chips(list.slice(CHEST_FOLD)))}` : chips(list));
  const approx = (ce.s || []).some((s) => s[2].some((l) => l[2] != null));
  const parts = [
    ce.s?.length ? `<h3>${esc(t('chest.where'))}</h3><ul class="chest-srcs">${ce.s.map((s) => sourceRow(s, ce.maps, name)).join('')}</ul>
      ${approx ? `<p class="item-modal-desc">${esc(t('chest.approx'))}</p>` : ''}` : '',
    ce.c?.length ? `<h3>${esc(t('chest.contains'))}</h3>${fold(ce.c)}${ce.ct ? `<p class="item-modal-desc">${esc(t('chest.more', { n: fmtNum(ce.ct - ce.c.length, 0) }))}</p>` : ''}` : '',
    ce.i?.length ? `<h3>${esc(t('chest.from'))}</h3>${fold(ce.i)}${ce.it ? `<p class="item-modal-desc">${esc(t('chest.more', { n: fmtNum(ce.it - ce.i.length, 0) }))}</p>` : ''}` : ''
  ].join('');
  if (!parts) return '';
  return `${parts}<p class="vend-credit">${t('chest.credit', { url: esc(ce.p ? wikiUrl(ce.p) : WIKI) })}</p>`;
}

// ------------------------------------------------------------------ janela do item
let modalEl = null;

function ensureModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.className = 'item-modal';
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <section class="item-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="itemModalTitle">
      <button type="button" class="item-modal-close" aria-label="${esc(t('craft.close'))}">&times;</button>
      <div class="item-modal-body"></div>
    </section>`;
  document.body.appendChild(modalEl);
  const close = () => { modalEl.hidden = true; };
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl || e.target.closest('.item-modal-close')) { close(); return; }
    const link = e.target.closest('[data-item-link]');
    if (link) { e.preventDefault(); openItemModal(link.dataset.itemLink); return; }
    // "Ver árvore" e outros links do site: fecham a janela (a troca de endereço também fecha)
    if (e.target.closest('a[href^="#"]:not([href="#"])')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl && !modalEl.hidden) close();
  });
  window.addEventListener('hashchange', close);
  return modalEl;
}

const USED_FOLD = 12;  // "Usado para fabricar": 12 à vista, o resto no "Mostrar mais"
const USED_MAX = 60;

// ------------------------------------------------------------------ ficha completa do item (aba Itens)
// assets/data/items/d/<id/1000>.json (tools/build_gw2_items.py): uma parte só é baixada quando um item dela abre
const BITS = { tp: 1, armory: 2, craft: 4, used: 8, forge: 16, vend: 32 };
const SHOWN_FLAGS = ['AccountBound', 'AccountBindOnUse', 'SoulbindOnAcquire', 'SoulBindOnUse', 'NoSell', 'NoSalvage', 'NoMysticForge',
  'Unique', 'NoUnderwater', 'DeleteWarning'];
const partP = new Map();
function loadItemDetail(id) {
  const k = Math.floor(id / 1000);
  if (!partP.has(k)) partP.set(k, loadData(`items/d/${k}`).catch(() => { partP.delete(k); return {}; }));
  return partP.get(k).then((p) => p[id] || null);
}
let statsP = null;
const loadStatNames = () => { if (!statsP) statsP = loadData('items/stats').catch(() => { statsP = null; return {}; }); return statsP; };

const coinHtml = (v) => {
  if (v == null) return '—';
  const g = Math.floor(v / 10000);
  const s = Math.floor((v % 10000) / 100);
  const c = v % 100;
  const parts = [];
  if (g) parts.push(`<span class="coin coin-g">${fmtNum(g, 0)}</span>`);
  if (s) parts.push(`<span class="coin coin-s">${s}</span>`);
  if (c || !parts.length) parts.push(`<span class="coin coin-c">${c}</span>`);
  return `<span class="coins">${parts.join('')}</span>`;
};
const durText = (ms) => {
  const m = Math.round(ms / 60000);
  if (m >= 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return m ? `${m} min` : `${Math.round(ms / 1000)} s`;
};

// descrição, atributos, bônus e marcas de vínculo
function detailHtml(d, statNames) {
  if (!d) return '';
  const stats = [
    d.def ? `<div class="itm-stat-main"><dt>${esc(t('itm.defense'))}</dt><dd>${esc(fmtNum(d.def, 0))}</dd></div>` : '',
    d.pw ? `<div class="itm-stat-main"><dt>${esc(t('itm.power'))}</dt><dd>${esc(`${fmtNum(d.pw[0], 0)}–${fmtNum(d.pw[1], 0)}`)}</dd></div>` : '',
    ...(d.at || []).map(([a, v]) => `<div><dt>${esc(tr(`attr.${a}`, a))}</dt><dd>+${esc(fmtNum(v, 0))}</dd></div>`)
  ].join('');
  const choice = d.sc?.length ? d.sc.map((s) => statNames[s]).filter(Boolean) : [];
  const flags = (d.fl || []).filter((f) => SHOWN_FLAGS.includes(f)).map((f) => `<span class="itm-tag">${esc(tr(`itm.flag.${f}`, f))}</span>`).join('');
  const extra = [
    d.inf ? t('itm.infusions', { n: d.inf }) : '',
    d.ch ? t('itm.charges', { n: d.ch }) : '',
    d.size ? t('itm.bagSize', { n: d.size }) : '',
    d.dur ? t('itm.duration', { t: durText(d.dur) }) : '',
    d.rs?.length ? t('itm.restricted', { list: d.rs.join(', ') }) : ''
  ].filter(Boolean);
  return `
    ${d.desc ? `<p class="itm-desc">${esc(d.desc)}</p>` : ''}
    ${stats ? `<dl class="itm-stats">${d.sn ? `<div class="itm-stat-main"><dt>${esc(t('itm.stats'))}</dt><dd>${esc(d.sn)}</dd></div>` : ''}${stats}</dl>` : ''}
    ${choice.length ? `<p class="itm-statsel">${esc(t('itm.statChoice', { list: choice.join(', ') }))}</p>` : ''}
    ${d.buff ? `<p class="itm-buff">${esc(d.buff)}</p>` : ''}
    ${d.bon?.length ? `<ol class="itm-bonuses">${d.bon.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>` : ''}
    ${d.use ? `<p class="itm-buff"><strong>${esc(t('itm.use'))}:</strong> ${esc(d.use)}</p>` : ''}
    ${extra.length ? `<p class="itm-statsel">${esc(extra.join(' · '))}</p>` : ''}
    ${flags ? `<div class="itm-flags">${flags}</div>` : ''}`;
}

// "Como conseguir": o que a API informa (receita, Trading Post, Arsenal) e o valor no mercador
function getHtml(id, d, own, chest) {
  const b = d?.b || 0;
  const rows = [
    own.length ? `<li><strong>${esc(t('itm.getCraft'))}</strong>${esc(t('itm.getCraftText'))}</li>` : '',
    b & BITS.tp ? `<li><strong>${esc(t('itm.getTp'))}</strong><span data-tp-live="${id}"><span class="tp-wait"></span></span>
      <a class="item-modal-link" href="#mercado?item=${id}">${esc(t('itm.getTpLink'))}</a></li>` : '',
    b & BITS.armory ? `<li><strong>${esc(t('itm.getArmory'))}</strong>${esc(t('itm.getArmoryText'))}</li>` : '',
    d?.vv && !(d.fl || []).includes('NoSell') ? `<li><strong>${esc(t('itm.getVendor'))}</strong>${esc(t('itm.getVendorText'))} ${coinHtml(d.vv)}</li>` : ''
  ].join('');
  return `<h3>${esc(t('itm.howGet'))}</h3>${rows ? `<ul class="itm-get">${rows}</ul>` : ''}${chest ? '' : `<p class="item-modal-desc">${esc(t('itm.getOther'))}</p>`}`;
}

async function fillTpPrice(body, id) {
  const slot = body.querySelector(`[data-tp-live="${id}"]`);
  if (!slot) return;
  try {
    const r = await fetch(`https://api.guildwars2.com/v2/commerce/prices/${id}`, { credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const p = await r.json();
    slot.innerHTML = `${esc(t('itm.getTpBuy'))} ${coinHtml(p.buys?.unit_price || null)} · ${esc(t('itm.getTpSell'))} ${coinHtml(p.sells?.unit_price || null)}`;
  } catch (e) {
    slot.textContent = '—';
  }
}

let openToken = 0;
export async function openItemModal(id) {
  const el = ensureModal();
  const body = el.querySelector('.item-modal-body');
  const my = ++openToken;
  body.innerHTML = `<p class="item-modal-loading">${esc(t('site.loading'))}</p>`;
  el.hidden = false;
  const num = Number(id);
  const d = await loadItemDetail(num);
  // receitas só quando o item tem receita ou é ingrediente (o arquivo de receitas é grande)
  const needCraft = !d || (d.b || 0) & (BITS.craft | BITS.used | BITS.forge);
  let g = { items: {}, cur: {}, byOut: new Map(), usedIn: new Map() };
  let chestE = null;
  try {
    const [cg, sn, vd, ce] = await Promise.all([needCraft ? loadCraft() : g, d?.sc ? loadStatNames() : {},
      !d || (d.b || 0) & BITS.vend ? loadVendors() : null, loadChest(num)]);
    g = cg;
    chestE = ce;
    d && (d._sn = sn);
    d && (d._vd = vd);
  } catch (e) {
    body.innerHTML = `<p class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</p>`;
    return;
  }
  if (my !== openToken) return;
  if (!d && !g.items[num] && !chestE) {
    body.innerHTML = `<p class="item-modal-desc">${esc(t('itm.notFound'))}</p>`;
    return;
  }
  const base = !g.items[num] && chestE?.items?.[num] ? chestE.items[num] : itemOf(g, num);
  const name = d?.n || base[0];
  const icon = d?.ic || base[1];
  const rar = d?.rar || base[2];
  const own = g.byOut.get(num) || [];
  const bench = own.filter((r) => !r.src);
  const used = [...(g.usedIn.get(num) || [])]
    .sort((a, b) => itemOf(g, a)[0].localeCompare(itemOf(g, b)[0]));
  const kind = d ? [tr(`itype.${d.ty}`, d.ty), d.st && d.st !== d.ty ? tr(`type.${d.st}`, d.st) : '', d.wc && d.wc !== 'Clothing' ? d.wc : ''].filter(Boolean).join(' · ') : '';
  const cat = [rarLabel(rar), kind || (bench[0] ? typeLabel(bench[0].type) : '')].filter(Boolean).join(' · ');
  const facts = [
    rar ? `<span>${esc(t('craft.rarity'))} <strong class="rar-name">${esc(rarLabel(rar))}</strong></span>` : '',
    d?.lv ? `<span>${esc(t('itm.reqLevel'))} <strong>${esc(d.lv)}</strong></span>` : '',
    bench.length ? `<span>${esc(t('craft.levelLabel'))} <strong>${esc(fmtNum(bench[0].lv, 0))}</strong></span>` : '',
    own.length ? `<span>${esc(t('craft.discLabel'))} <strong>${esc([...new Set(own.flatMap((r) => (r.src ? ['Mystic Forge'] : r.disc)))].join(', '))}</strong></span>` : ''
  ].join('');
  const shown = used.slice(0, USED_MAX);
  const fold = shown.length > USED_FOLD + 1 ? USED_FOLD : shown.length;
  // itens diferentes com o mesmo nome (ex.: caixas de armadura): ganham raridade e nível ao lado do nome
  const seen = new Map();
  used.forEach((oid) => { const nm = itemOf(g, oid)[0]; seen.set(nm, (seen.get(nm) || 0) + 1); });
  const tagOf = (oid) => {
    const [nm, , orar] = itemOf(g, oid);
    if (seen.get(nm) < 2) return '';
    const lv = g.byOut.get(oid)?.[0]?.lv;
    return [rarLabel(orar), lv != null ? t('craft.level', { n: fmtNum(lv, 0) }) : ''].filter(Boolean).join(' · ');
  };
  const chips = (list) => `<div class="used-in">${list.map((oid) => ingredientChip(g, oid, 0, tagOf(oid))).join('')}</div>`;
  body.innerHTML = `
    <header class="item-modal-header${rar ? ` rar-${esc(rar)}` : ''}">
      ${gwIcon(icon, 'item-modal-icon', '', 80)}
      <div>
        <h2 id="itemModalTitle">${esc(name)}</h2>
        ${cat ? `<span class="item-modal-cat">${esc(cat)}</span>` : ''}
        ${facts ? `<div class="item-modal-facts">${facts}</div>` : ''}
        <div class="item-modal-actions">${copyLinkButton(`#itens?item=${num}`, 'item-copy-link')}${d?.chat ? chatButton(d.chat) : ''}${own.length ? `<a class="item-modal-craft" href="${esc(treeHash(num))}">${esc(t('cr.seeCrafting'))}</a>` : ''}</div>
      </div>
    </header>
    ${detailHtml(d, d?._sn || {})}
    ${d ? getHtml(num, d, own, chestE?.s?.length || chestE?.i?.length) : ''}
    ${d?._vd?.v?.[num] ? `<h3>${esc(t('cr.soldBy'))}</h3>${vendorList(d._vd, g, num, 6)}` : ''}
    ${chestHtml(chestE, num, name)}
    ${own.length ? `<h3>${esc(t('craft.howToCraft'))}</h3>${own.map((r) => recipeBlock(g, r)).join('')}
      <p><a class="item-modal-link" href="${esc(treeHash(num))}">${esc(t('cr.seeCrafting'))}</a></p>`
    : (d ? '' : `<p class="item-modal-desc">${esc(t('craft.notCrafted'))}</p>`)}
    ${used.length ? `<h3>${esc(t('craft.usedIn'))}</h3>${chips(shown.slice(0, fold))}
      ${shown.length > fold ? moreBlock(chips(shown.slice(fold))) : ''}
      ${used.length > USED_MAX ? `<p class="item-modal-desc">${esc(t('craft.usedMore', { n: fmtNum(used.length - USED_MAX, 0) }))}</p>` : ''}` : ''}
  `;
  if (d && (d.b || 0) & BITS.tp) fillTpPrice(body, num);
}

window.openItemModal = openItemModal;
