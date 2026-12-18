// Comerciantes (#comerciantes): todos os mercadores (NPCs) do jogo, onde ficam e o que vendem.
// Dados: assets/data/vend/index.json (lista, lugares, moedas), vend/items.json (busca por item, baixado só ao buscar)
// e vend/d/<n>.json (o que cada mercador vende, uma parte por grupo de mercadores), de tools/build_gw2_vendors.py.
// Ofertas, função e lugar: Guild Wars 2 Wiki (GFDL 1.3, só dados); mapa, posição da área e waypoint: API oficial.
// Endereço: #comerciantes?q=busca&r=região|m:mapa|none&c=moeda · #comerciantes?v=Nome do mercador (ficha)
import { t } from '../i18n.js?v=gw-ff24d089';
import { loadData, esc, normalize, gwIcon, fmtNum, chatButton } from '../data.js?v=gw-ff24d089';
import { copyLinkButton } from '../share.js?v=gw-ff24d089';
import { openItemModal, costHtml, wikiUrl, rarLabel } from '../crafting.js?v=gw-ff24d089';

const PAGE = 60;
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
export const vendorHash = (name) => `#comerciantes?v=${encodeURIComponent(name)}`;

let dataP = null;
export function loadVendorIndex() {
  if (!dataP) {
    dataP = loadData('vend/index').then((d) => {
      d.rows = d.v.map(([name, svc, locs, curs, n, also], i) => ({
        i, name, svc: svc >= 0 ? d.svc[svc] : '', locs, curs: curs.map(String), n, also: also || [],
        hay: normalize(name)
      }));
      d.byName = new Map(d.rows.map((r) => [r.name, r]));
      return d;
    }).catch((e) => { dataP = null; throw e; });
  }
  return dataP;
}

export const svcLabel = (s) => (s ? tr(`vd.svc.${s}`, s) : '');

export async function initVendorsPage(root, params) {
  const main = root.querySelector('#vd-main');
  let d;
  try {
    d = await loadVendorIndex();
  } catch (e) {
    main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const mapName = (id) => d.maps[id]?.[0] || '';
  const regionOf = (id) => d.maps[id]?.[1] || '';
  const curName = (c) => (c === 'c1' ? t('vd.gold') : d.cur[c]?.[0] || c);
  const curIcon = (c) => d.cur[c]?.[1] || '';

  // clique num item: abre a janela do item (vale para a lista e para a ficha)
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-item-link]');
    if (!a || !root.contains(a)) return;
    e.preventDefault();
    openItemModal(a.dataset.itemLink);
  });

  const want = params.get('v');
  if (want) {
    const v = d.byName.get(want);
    if (v) return showVendor(v);
  }
  return showList();

  // ---------------------------------------------------------------- lista
  function showList() {
    const st = { q: params.get('q') || '', r: params.get('r') || '', c: params.get('c') || '' };
    // regiões e mapas (só os que têm mercador), e as moedas mais usadas
    const regions = new Map();
    d.rows.forEach((v) => v.locs.forEach((l) => {
      const reg = regionOf(l[1]) || '—';
      if (!regions.has(reg)) regions.set(reg, new Map());
      const m = regions.get(reg);
      m.set(l[1], (m.get(l[1]) || 0) + 1);
    }));
    const noLoc = d.rows.filter((v) => !v.locs.length).length;
    const curCount = new Map();
    d.rows.forEach((v) => v.curs.forEach((c) => curCount.set(c, (curCount.get(c) || 0) + 1)));
    const curOpts = [...curCount.entries()].filter(([c]) => d.cur[c] || c === 'c1').sort((a, b) => b[1] - a[1]);
    const sortName = (a, b) => a.localeCompare(b);

    main.innerHTML = `
      <div class="items-filters itm-filters vd-filters">
        <input type="search" id="vd-q" class="items-search-input" value="${esc(st.q)}" placeholder="${esc(t('vd.search'))}" aria-label="${esc(t('vd.search'))}" autocomplete="off" />
        <select id="vd-r" class="items-search-input itm-select" aria-label="${esc(t('vd.region'))}">
          <option value="">${esc(t('vd.region'))}: ${esc(t('col.any'))}</option>
          ${[...regions.entries()].sort((a, b) => sortName(a[0], b[0])).map(([reg, ms]) => `<optgroup label="${esc(reg)}">
            <option value="${esc(reg)}">${esc(t('vd.allRegion', { r: reg }))}</option>
            ${[...ms.keys()].sort((a, b) => sortName(mapName(a), mapName(b))).map((m) => `<option value="m:${m}">${esc(mapName(m))} (${ms.get(m)})</option>`).join('')}
          </optgroup>`).join('')}
          <option value="none">${esc(t('vd.noPlace'))} (${noLoc})</option>
        </select>
        <select id="vd-c" class="items-search-input itm-select" aria-label="${esc(t('vd.currency'))}">
          <option value="">${esc(t('vd.currency'))}: ${esc(t('col.any'))}</option>
          ${curOpts.map(([c, n]) => `<option value="${esc(c)}">${esc(curName(c))} (${n})</option>`).join('')}
        </select>
        <div class="items-stats"><span id="vd-count"></span></div>
      </div>
      <div id="vd-grid" class="vd-grid"></div>
      <div class="items-more itm-more" id="vd-more" hidden><button type="button" class="guide-chip itm-more-btn"></button><small class="items-more-info"></small></div>`;
    const input = main.querySelector('#vd-q');
    const selR = main.querySelector('#vd-r');
    const selC = main.querySelector('#vd-c');
    const grid = main.querySelector('#vd-grid');
    const more = main.querySelector('#vd-more');
    const count = main.querySelector('#vd-count');
    if ([...selR.options].some((o) => o.value === st.r)) selR.value = st.r; else st.r = '';
    if ([...selC.options].some((o) => o.value === st.c)) selC.value = st.c; else st.c = '';

    const syncUrl = () => {
      const sp = new URLSearchParams();
      if (st.q) sp.set('q', st.q);
      if (st.r) sp.set('r', st.r);
      if (st.c) sp.set('c', st.c);
      history.replaceState(null, '', `#comerciantes${sp.toString() ? `?${sp}` : ''}`);
    };

    // busca por item: o índice de itens só é baixado quando a busca tem 3 letras ou mais
    let itemsP = null;
    const loadItems = () => {
      if (!itemsP) itemsP = loadData('vend/items').then((rows) => rows.map(([id, name, vs]) => ({ id, name, vs, hay: normalize(name) })))
        .catch(() => { itemsP = null; return []; });
      return itemsP;
    };

    const placeLine = (v) => {
      if (!v.locs.length) return `<span class="vd-noplace">${esc(t('vd.noPlace'))}</span>`;
      const names = [...new Set(v.locs.map((l) => mapName(l[1])))];
      return esc(names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : ''));
    };
    const curChips = (v) => v.curs.filter((c) => d.cur[c] || c === 'c1').slice(0, 6).map((c) => (c === 'c1'
      ? `<span class="vd-cur" title="${esc(t('vd.gold'))}"><span class="vd-coin" aria-hidden="true"></span></span>`
      : `<span class="vd-cur" title="${esc(curName(c))}">${gwIcon(curIcon(c), 'vd-cur-icon', curName(c), 20)}</span>`)).join('');
    const card = ({ v, hits }) => `<a class="vd-card" href="${esc(vendorHash(v.name))}">
        <strong class="vd-name">${esc(v.name)}</strong>
        ${v.svc ? `<span class="vd-svc">${esc(svcLabel(v.svc))}</span>` : ''}
        <span class="vd-place">${placeLine(v)}</span>
        <span class="vd-meta"><span class="vd-curs">${curChips(v)}</span><small>${esc(t('vd.offers', { n: fmtNum(v.n, 0) }))}</small></span>
        ${hits?.length ? `<span class="vd-hits">${esc(t('vd.sells'))}: ${hits.slice(0, 3).map((h) => esc(h)).join(', ')}${hits.length > 3 ? ` +${hits.length - 3}` : ''}</span>` : ''}
      </a>`;

    let cur = [];
    let shown = 0;
    const showMore = () => {
      const slice = cur.slice(shown, shown + PAGE);
      grid.insertAdjacentHTML('beforeend', slice.map(card).join(''));
      shown += slice.length;
      more.hidden = shown >= cur.length;
      more.querySelector('button').textContent = t('itm.showMore', { n: Math.min(PAGE, cur.length - shown) });
      more.querySelector('small').textContent = t('itm.shownOf', { a: fmtNum(shown, 0), b: fmtNum(cur.length, 0) });
    };
    const placeOk = (v) => {
      if (!st.r) return true;
      if (st.r === 'none') return !v.locs.length;
      if (st.r.startsWith('m:')) return v.locs.some((l) => String(l[1]) === st.r.slice(2));
      return v.locs.some((l) => (regionOf(l[1]) || '—') === st.r);
    };
    let token = 0;
    const apply = async () => {
      const my = ++token;
      const q = normalize(st.q.trim());
      const hits = new Map();   // mercador -> nomes dos itens achados
      if (q.length >= 3) {
        const items = await loadItems();
        if (my !== token) return;
        items.forEach((it) => {
          if (!it.hay.includes(q)) return;
          it.vs.forEach((i) => { if (!hits.has(i)) hits.set(i, []); hits.get(i).push(it.name); });
        });
      }
      cur = d.rows.filter((v) => (!q || v.hay.includes(q) || hits.has(v.i)) && placeOk(v) && (!st.c || v.curs.includes(st.c)))
        .map((v) => ({ v, hits: v.hay.includes(q) ? null : hits.get(v.i) }));
      // quem tem o nome buscado vem primeiro; depois quem vende o item
      if (q) cur.sort((a, b) => (a.hits ? 1 : 0) - (b.hits ? 1 : 0));
      count.textContent = t('vd.count', { n: fmtNum(cur.length, 0) });
      grid.innerHTML = cur.length ? '' : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
      shown = 0;
      showMore();
    };
    let deb;
    input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { st.q = input.value; syncUrl(); apply(); }, 200); });
    selR.addEventListener('change', () => { st.r = selR.value; syncUrl(); apply(); });
    selC.addEventListener('change', () => { st.c = selC.value; syncUrl(); apply(); });
    more.querySelector('button').addEventListener('click', showMore);
    apply();
    return null;
  }

  // ---------------------------------------------------------------- ficha do mercador
  async function showVendor(v) {
    main.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    let part;
    try {
      part = await loadData(`vend/d/${Math.floor(v.i / d.chunk)}`);
    } catch (e) {
      main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
      return null;
    }
    const offers = part[String(v.i)] || [];
    const vd = { cur: d.cur, items: part.items };
    const g = { cur: {}, items: part.items };
    const locRow = (l, k) => {
      const [area, mid, x, , wp] = l;
      const reg = regionOf(mid);
      const onMap = x != null;
      return `<li class="vd-loc">
          <span class="vd-loc-name"><strong>${esc(area)}</strong>${area !== mapName(mid) ? ` · ${esc(mapName(mid))}` : ''}${reg ? ` <small>(${esc(reg)})</small>` : ''}</span>
          <span class="vd-loc-actions">
            ${onMap ? `<a class="guide-chip vd-mapbtn" href="#mapas?vend=${encodeURIComponent(v.name)}&i=${k}">${esc(t('vd.onMap'))}</a>`
              : d.maps[mid]?.[2] === 1 ? `<a class="guide-chip vd-mapbtn" href="#mapas?m=${mid}">${esc(t('vd.seeMap'))}</a>` : ''}
            ${wp ? chatButton(wp, t('vd.wp'), t('ev.wpTitle')) : ''}
          </span>
        </li>`;
    };
    // abas da loja (subpáginas da wiki) viram grupos; cada linha: ícone e nome do item, quantidade e preço
    const tabs = new Map();
    offers.forEach((o) => { const k = o[3] || ''; if (!tabs.has(k)) tabs.set(k, []); tabs.get(k).push(o); });
    const offerRow = ([id, qty, cost]) => {
      const [name, icon, rar] = part.items[id] || [String(id), '', ''];
      return `<li class="vd-offer" data-hay="${esc(normalize(name))}">
          <a href="#" class="vd-item${rar ? ` rar-${esc(rar)}` : ''}" data-item-link="${id}" title="${esc([name, rarLabel(rar)].filter(Boolean).join(' · '))}">${gwIcon(icon, 'vd-item-icon', '', 32)}<span class="vd-item-name">${esc(name)}</span></a>
          <span class="vd-qty">${qty > 1 ? esc(t('vd.qty', { n: fmtNum(qty, 0) })) : ''}</span>
          <span class="vd-cost">${costHtml(vd, g, cost)}</span>
        </li>`;
    };
    const svc = svcLabel(v.svc);
    main.innerHTML = `
      <p class="vd-back"><a href="#comerciantes">← ${esc(t('vd.back'))}</a></p>
      <article class="vd-sheet">
        <header class="vd-sheet-head">
          <h2>${esc(v.name)}</h2>
          ${svc ? `<span class="vd-svc">${esc(svc)}</span>` : ''}
          <span class="vd-sheet-links">${copyLinkButton(vendorHash(v.name))}<a class="wiki-src" href="${esc(wikiUrl(v.name))}" target="_blank" rel="noopener" title="${esc(t('cr.wikiTitle'))}">${esc(t('vd.wikiPage'))}</a></span>
        </header>
        <section class="vd-block">
          <h3><span>${esc(t('vd.where'))}</span>${v.locs.some((l) => l[2] != null) ? `<button type="button" class="help-tip" aria-label="${esc(t('site.help'))}" data-tip-key="vd.approx" aria-expanded="false">?</button>` : ''}</h3>
          ${v.locs.length ? `<ul class="vd-locs">${v.locs.map(locRow).join('')}</ul>` : `<p class="vd-noplace">${esc(t('vd.noPlaceLong'))}</p>`}
          ${v.also.length ? `<p class="vd-also"><small>${esc(t('vd.also'))}: ${v.also.map(esc).join(', ')}</small></p>` : ''}
        </section>
        <section class="vd-block">
          <h3><span>${esc(t('vd.sellsTitle', { n: fmtNum(offers.length, 0) }))}</span></h3>
          ${offers.length > 12 ? `<input type="search" class="items-search-input vd-filter" placeholder="${esc(t('vd.filterItems'))}" aria-label="${esc(t('vd.filterItems'))}" autocomplete="off" />` : ''}
          ${[...tabs.entries()].map(([tab, list]) => `<div class="vd-tab">
              ${tab ? `<h4 class="vd-tab-title">${esc(tab)}</h4>` : ''}
              <ul class="vd-offers">${list.map(offerRow).join('')}</ul>
            </div>`).join('')}
          <p class="vd-empty-filter" hidden>${esc(t('common.noResults'))}</p>
        </section>
        <p class="vend-credit">${t('vd.creditSheet', { url: esc(wikiUrl(v.name)) })}</p>
      </article>`;
    const filter = main.querySelector('.vd-filter');
    if (filter) {
      filter.addEventListener('input', () => {
        const q = normalize(filter.value.trim());
        let any = false;
        main.querySelectorAll('.vd-offer').forEach((li) => { const ok = !q || li.dataset.hay.includes(q); li.hidden = !ok; any ||= ok; });
        main.querySelectorAll('.vd-tab').forEach((tb) => { tb.hidden = !tb.querySelector('.vd-offer:not([hidden])'); });
        main.querySelector('.vd-empty-filter').hidden = any;
      });
    }
    if (params.get('item')) {
      const li = main.querySelector(`[data-item-link="${CSS.escape(params.get('item'))}"]`)?.closest('.vd-offer');
      if (li) { li.classList.add('is-focus'); setTimeout(() => li.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350); return { keepScroll: true }; }
    }
    return null;
  }
}

