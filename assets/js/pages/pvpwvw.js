// PvP e WvW (#pvp-wvw): amuletos, ranks, temporadas e heróis do PvP; mapa com os objetivos, melhorias, habilidades
// e ranks do WvW. Dados: assets/data/extra/pvpwvw/*.json (tools/build_gw2_extra.py, API oficial).
// O mapa do WvW é um desenho (SVG) com os objetivos nas coordenadas da API.
// Endereço: #pvp-wvw?tab=amulets|ranks|seasons|heroes|map|upgrades|abilities|wvwranks&m=Center
import { t, locale } from '../i18n.js?v=gw-6ef4f297';
import { loadData, esc, gwIcon, iconUrl, chatButton, fmtNum } from '../data.js?v=gw-6ef4f297';

const TABS = ['amulets', 'ranks', 'seasons', 'heroes', 'map', 'upgrades', 'abilities', 'wvwranks'];
const MAPS = ['Center', 'RedHome', 'BlueHome', 'GreenHome', 'EdgeOfTheMists'];
const TYPE_ORDER = ['Castle', 'Keep', 'Tower', 'Camp', 'Ruins', 'Resource', 'Mercenary', 'Spawn', 'Generic'];
const TYPE_COLOR = { Castle: '#ecd760', Keep: '#e2463f', Tower: '#4fa3ff', Camp: '#39d98a', Ruins: '#c77dff', Resource: '#f2c94c', Mercenary: '#ff7ab6', Spawn: '#f2efe8', Generic: '#9aa0a6' };

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const typeLabel = (x) => tr(`pw.type.${x}`, x);
const mapLabel = (x) => tr(`pw.map.${x}`, x);

export async function initPvpWvwPage(root, params) {
  const tabsEl = root.querySelector('#pw-tabs');
  const main = root.querySelector('#pw-main');
  let tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'amulets';
  let mapSel = MAPS.includes(params.get('m')) ? params.get('m') : 'Center';
  let typeSel = '';
  const data = {};
  const load = async (k) => { if (!data[k]) data[k] = await loadData(`extra/pvpwvw/${k}`); return data[k]; };

  const syncUrl = () => {
    const sp = new URLSearchParams({ tab });
    if (tab === 'map') sp.set('m', mapSel);
    history.replaceState(null, '', `#pvp-wvw?${sp}`);
  };

  // ---------------------------------------------------------------- PvP
  async function amulets() {
    const list = await load('pvp-amulets');
    return `<p class="hist-desc">${esc(t('pw.amuletsHint'))}</p>
      <div class="hist-cards">${list.map((a) => `<article class="hist-card pw-card">
        <header class="pw-head">${gwIcon(a.icon, 'pw-icon', '', 40)}<h2 class="hist-h3">${esc(a.name)}</h2></header>
        <ul class="pw-attrs">${Object.entries(a.attr || {}).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<li><span>${esc(tr(`attr.${k}`, k))}</span><b>+${esc(fmtNum(v, 0))}</b></li>`).join('')}</ul>
      </article>`).join('')}</div>`;
  }

  async function ranks() {
    const list = await load('pvp-ranks');
    return `<p class="hist-desc">${esc(t('pw.ranksHint'))}</p>
      <div class="hist-cards">${list.map((r) => `<article class="hist-card pw-card">
        <header class="pw-head">${gwIcon(r.icon, 'pw-icon', '', 48)}<div><h2 class="hist-h3">${esc(r.name)}</h2>
          <small class="pw-muted">${esc(t('pw.rankRange', { a: r.min, b: r.max }))}</small></div></header>
      </article>`).join('')}</div>`;
  }

  async function seasons() {
    const list = await load('pvp-seasons');
    const now = Date.now();
    return `<p class="hist-desc">${esc(t('pw.seasonsHint'))}</p>
      <div class="hist-list">${list.map((s) => {
        const live = s.active || (Date.parse(s.start) <= now && now <= Date.parse(s.end));
        return `<details class="hist-story"${live ? ' open' : ''}>
          <summary><strong>${esc(s.name)}</strong> <small>${esc(fmtDate(s.start))} – ${esc(fmtDate(s.end))}</small>${live ? `<span class="itm-tag itm-tag-tp hist-n">${esc(t('pw.live'))}</span>` : ''}</summary>
          <div class="hist-story-body"><ol class="pw-divs">${(s.div || []).map((d) => `<li>${d.icon ? gwIcon(d.icon, 'pw-div-icon', '', 36) : ''}<span><strong>${esc(d.name)}</strong><small class="pw-muted">${esc(t('pw.tiers', { n: d.tiers || 0 }))}</small></span></li>`).join('')}</ol></div>
        </details>`;
      }).join('')}</div>`;
  }

  async function heroes() {
    const list = await load('pvp-heroes');
    const bar = (k, v) => `<li><span>${esc(t(`pw.stat.${k}`))}</span><span class="pw-bar" aria-label="${v}/5">${'<i></i>'.repeat(v)}${'<i class="off"></i>'.repeat(Math.max(0, 5 - v))}</span></li>`;
    return `<p class="hist-desc">${esc(t('pw.heroesHint'))}</p>
      <div class="hist-cards">${list.map((h) => `<article class="hist-card pw-card">
        <header class="pw-head">${gwIcon((h.skins || []).find((x) => x.default)?.icon || h.overlay, 'pw-icon', '', 56)}<div><h2 class="hist-h3">${esc(h.name)}</h2><small class="pw-muted">${esc(h.type || '')}</small></div></header>
        ${h.desc ? `<p class="hist-desc">${esc(h.desc)}</p>` : ''}
        <ul class="pw-stats">${Object.entries(h.stats || {}).map(([k, v]) => bar(k, v)).join('')}</ul>
        ${h.skins?.length ? `<div class="pw-skins">${h.skins.map((s) => `<button type="button" class="pw-skin"${s.items?.[0] ? ` data-item-id="${s.items[0]}"` : ' disabled'} title="${esc(s.name)}">${gwIcon(s.icon, 'pw-skin-icon', s.name, 40)}<small>${esc(s.name)}</small></button>`).join('')}</div>` : ''}
      </article>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- WvW
  // Mapa esquemático: os blocos de imagem oficiais (tiles.guildwars2.com/2/1) não cobrem os mapas atuais do WvW
  // (404), então os objetivos são desenhados num SVG nas coordenadas reais da API (continents/2).
  async function mapTab() {
    const list = await load('wvw-objectives');
    // a API repete os objetivos de versões antigas/novas do mesmo mapa (outro map_id): fica um por nome e tipo,
    // de preferência o que tem coordenada
    const seen = new Map();
    list.filter((o) => o.map === mapSel).forEach((o) => {
      const k = `${o.type}|${o.name}`;
      if (!seen.has(k) || (!seen.get(k).coord && o.coord)) seen.set(k, o);
    });
    const all = [...seen.values()];
    const onMap = all.filter((o) => !typeSel || o.type === typeSel)
      .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.name.localeCompare(b.name));
    const types = TYPE_ORDER.filter((x) => all.some((o) => o.type === x));
    const pts = all.filter((o) => o.coord);
    let svg = '';
    if (pts.length) {
      const xs = pts.map((o) => o.coord[0]);
      const ys = pts.map((o) => o.coord[1]);
      const pad = 260;
      const x0 = Math.min(...xs) - pad;
      const y0 = Math.min(...ys) - pad;
      const w = Math.max(...xs) - Math.min(...xs) + pad * 2;
      const h = Math.max(...ys) - Math.min(...ys) + pad * 2;
      const r = Math.max(w, h) / 70;
      const big = new Set(['Castle', 'Keep', 'Tower', 'Camp']);
      svg = `<svg class="pw-svg" viewBox="${x0} ${y0} ${w} ${h}" role="img" aria-label="${esc(t('pw.mapAria'))}: ${esc(mapLabel(mapSel))}">
        <rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#0b0c0c"/>
        ${pts.map((o) => {
          const [x, y] = o.coord;
          const dim = typeSel && o.type !== typeSel ? ' is-dim' : '';
          const size = big.has(o.type) ? r * 2.6 : r * 1.6;
          const mark = big.has(o.type) && o.icon
            ? `<image href="${esc(iconUrl(o.icon))}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"/>`
            : `<circle cx="${x}" cy="${y}" r="${size / 2.2}" fill="${TYPE_COLOR[o.type] || '#999'}" stroke="#0b0a09" stroke-width="${r / 5}"/>`;
          return `<g class="pw-pt${dim}" data-obj="${esc(o.id)}" tabindex="0"><title>${esc(o.name)} · ${esc(typeLabel(o.type))}</title>
            <circle class="pw-ring" cx="${x}" cy="${y}" r="${size * 0.9}" fill="none" stroke="#ecd760" stroke-width="${r / 3}"/>${mark}
            ${big.has(o.type) && o.type !== 'Camp' ? `<text x="${x}" y="${y + size * 0.95}" font-size="${r * 1.25}" text-anchor="middle">${esc(o.name)}</text>` : ''}</g>`;
        }).join('')}
      </svg>`;
    }
    return `
      <div class="itm-quick" role="group" aria-label="${esc(t('pw.mapPick'))}">${MAPS.map((m) => `<button type="button" class="guide-chip" data-map="${m}" aria-pressed="${m === mapSel}">${esc(mapLabel(m))}</button>`).join('')}</div>
      <div class="itm-quick pw-types" role="group" aria-label="${esc(t('pw.typePick'))}">
        <button type="button" class="guide-chip" data-type="" aria-pressed="${!typeSel}">${esc(t('col.any'))}</button>
        ${types.map((x) => `<button type="button" class="guide-chip" data-type="${x}" aria-pressed="${x === typeSel}"><i class="pw-dot" style="background:${TYPE_COLOR[x]}"></i>${esc(typeLabel(x))}</button>`).join('')}
      </div>
      <div class="pw-map" id="pw-map">${svg || `<p class="hist-desc">${esc(t('pw.noCoords'))}</p>`}</div>
      <p class="hist-desc">${esc(t('pw.mapHint'))}</p>
      <ul class="hist-chests pw-objs">${onMap.map((o) => `<li id="obj-${esc(o.id)}">
          <span class="pw-obj-name"><i class="pw-dot" style="background:${TYPE_COLOR[o.type] || '#999'}"></i>${o.coord ? `<button type="button" class="hist-item" data-obj="${esc(o.id)}">${esc(o.name)}</button>` : esc(o.name)} <small class="pw-muted">${esc(typeLabel(o.type))}</small></span>
          ${o.chat ? chatButton(o.chat, t('pw.copyLink')) : ''}
        </li>`).join('')}</ul>`;
  }

  // clique num ponto do mapa ou num nome da lista: destaca os dois
  function focusObj(id, from) {
    main.querySelectorAll('.is-on').forEach((x) => x.classList.remove('is-on'));
    const pt = main.querySelector(`.pw-pt[data-obj="${CSS.escape(id)}"]`);
    const li = main.querySelector(`#obj-${CSS.escape(id)}`);
    pt?.classList.add('is-on');
    li?.classList.add('is-on');
    (from === 'map' ? li : main.querySelector('#pw-map'))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function upgrades() {
    const [ups, objs] = await Promise.all([load('wvw-upgrades'), load('wvw-objectives')]);
    // várias árvores de melhoria são iguais: mostra cada uma uma vez, com os tipos de objetivo que a usam
    const usedBy = new Map();
    objs.forEach((o) => { if (o.upgrade) { if (!usedBy.has(o.upgrade)) usedBy.set(o.upgrade, new Set()); usedBy.get(o.upgrade).add(o.type); } });
    const seen = new Map();
    ups.forEach((u) => {
      const key = JSON.stringify(u.tiers);
      if (!seen.has(key)) seen.set(key, { u, types: new Set() });
      (usedBy.get(u.id) || []).forEach((x) => seen.get(key).types.add(x));
    });
    const trees = [...seen.values()].filter((x) => x.types.size)
      .sort((a, b) => Math.min(...[...a.types].map((x) => TYPE_ORDER.indexOf(x))) - Math.min(...[...b.types].map((x) => TYPE_ORDER.indexOf(x))));
    return `<p class="hist-desc">${esc(t('pw.upgradesHint'))}</p>
      <div class="hist-list">${trees.map(({ u, types }) => `<section class="guide-tool hist-sec">
        <h2 class="hist-h2">${esc([...types].sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b)).map(typeLabel).join(', '))}</h2>
        <div class="hist-cards">${u.tiers.map((tier, i) => `<article class="hist-card">
          <h3 class="hist-h3">${i + 1}. ${esc(tier.name)} <small class="pw-muted">${esc(t('pw.yaks', { n: tier.yaks }))}</small></h3>
          <ul class="pw-ups">${(tier.up || []).map((x) => `<li>${gwIcon(x.icon, 'pw-up-icon', '', 28)}<span><strong>${esc(x.name)}</strong><small>${esc(x.desc || '')}</small></span></li>`).join('')}</ul>
        </article>`).join('')}</div>
      </section>`).join('')}</div>`;
  }

  async function abilities() {
    const list = await load('wvw-abilities');
    return `<p class="hist-desc">${esc(t('pw.abilitiesHint'))}</p>
      <div class="hist-cards">${list.map((a) => `<article class="hist-card pw-card">
        <header class="pw-head">${gwIcon(a.icon, 'pw-icon', '', 40)}<div><h2 class="hist-h3">${esc(a.name)}</h2><small class="pw-muted">${esc(a.desc || '')}</small></div></header>
        <ol class="pw-ranks">${(a.ranks || []).map((r) => `<li><b>${esc(t('pw.points', { n: r.cost }))}</b> ${esc(r.effect || '')}</li>`).join('')}</ol>
        <small class="pw-muted">${esc(t('pw.total', { n: (a.ranks || []).reduce((s, r) => s + (r.cost || 0), 0) }))}</small>
      </article>`).join('')}</div>`;
  }

  async function wvwRanks() {
    const list = await load('wvw-ranks');
    return `<p class="hist-desc">${esc(t('pw.wvwRanksHint'))}</p>
      <ol class="hist-chests pw-wranks">${list.map((r) => `<li><span>${esc(r.title)}</span><b>${esc(t('pw.fromRank', { n: fmtNum(r.min, 0) }))}</b></li>`).join('')}</ol>`;
  }

  // ---------------------------------------------------------------- abas
  async function render() {
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    main.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    try {
      main.innerHTML = await ({ amulets, ranks, seasons, heroes, map: mapTab, upgrades, abilities, wvwranks: wvwRanks })[tab]();
    } catch (e) {
      main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    }
  }

  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    syncUrl();
    render();
  });
  main.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-map]');
    if (m) { mapSel = m.dataset.map; typeSel = ''; syncUrl(); render(); return; }
    const ty = e.target.closest('[data-type]');
    if (ty) { typeSel = ty.dataset.type; render(); return; }
    const ob = e.target.closest('[data-obj]');
    if (ob) { focusObj(ob.dataset.obj, ob.classList.contains('pw-pt') ? 'map' : 'list'); return; }
    const it = e.target.closest('[data-item-id]');
    if (it) { const { openItemModal } = await import('../crafting.js?v=gw-6ef4f297'); openItemModal(it.dataset.itemId); }
  });
  main.addEventListener('keydown', (e) => {
    const pt = e.target.closest?.('.pw-pt');
    if (pt && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focusObj(pt.dataset.obj, 'map'); }
  });
  await render();
  return null;
}

