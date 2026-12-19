// Conquistas (#conquistas): grupos -> categorias -> conquistas, com pontos por nível, recompensas e etapas.
// Dados: assets/data/ach/index.json e ach/<categoria>.json (tools/build_gw2_pages.py). O campo "loc" de uma conquista
// (tools/build_gw2_links.py) diz os mapas e eventos que o texto dela cita: vira o bloco "Onde fica" com links para o Mapa interativo.
// Títulos: botão extra "Títulos" (g=titles) com todos os títulos e a conquista que dá cada um
// (assets/data/extra/extras/titles-full.json, de tools/build_gw2_extra.py paginas).
// Endereço: #conquistas?g=GRUPO&cat=CATEGORIA&q=busca&a=CONQUISTA  ·  #conquistas?g=titles&q=busca
import { t, tCount } from '../i18n.js?v=gw-ef99fe5c';
import { helpTip } from '../help-tip.js?v=gw-ef99fe5c';
import { loadData, esc, normalize, gwIcon, moreBlock, fmtNum } from '../data.js?v=gw-ef99fe5c';
import { copyLinkButton } from '../share.js?v=gw-ef99fe5c';

const FLAG_KEYS = ['Repeatable', 'Hidden', 'Daily', 'Weekly', 'Monthly'];

export async function initAchievementsPage(root, params) {
  const groupsEl = root.querySelector('#ach-groups');
  const catsEl = root.querySelector('#ach-cats');
  const headEl = root.querySelector('#ach-head');
  const input = root.querySelector('#ach-search');
  const count = root.querySelector('#ach-count');
  const list = root.querySelector('#ach-list');
  let index;
  let mapNames = new Map();
  try {
    let pts;
    [index, pts] = await Promise.all([loadData('ach/index'), loadData('map/points').catch(() => null)]);
    if (pts) mapNames = new Map(pts.maps.map((m) => [m[0], m[1]]));
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const catGroup = new Map();
  index.forEach((g) => g.cats.forEach((c) => catGroup.set(String(c.id), g)));
  const state = { g: params?.get('g') || '', cat: params?.get('cat') || '', focus: params?.get('a') || '' };
  if (state.cat && catGroup.has(state.cat)) state.g = catGroup.get(state.cat).id;
  // sem grupo no endereço: começa no grupo "General" (o mais útil), se existir
  let titles = null;
  if (state.g !== 'titles' && !index.some((g) => g.id === state.g)) state.g = (index.find((g) => g.name === 'General') || index[0])?.id || '';
  if (params?.get('q')) input.value = params.get('q');
  let catData = null;

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.g) q.set('g', state.g);
    if (state.cat) q.set('cat', state.cat);
    if (input.value.trim()) q.set('q', input.value.trim());
    if (state.focus) q.set('a', state.focus);
    history.replaceState(null, '', `#conquistas?${q}`);
  }

  function renderGroups() {
    groupsEl.innerHTML = index.map((g) => `<button type="button" class="guide-chip${state.g === g.id ? ' is-active' : ''}" aria-pressed="${state.g === g.id}" data-g="${esc(g.id)}">${esc(g.name)} <small>${g.cats.length}</small></button>`).join('')
      + `<button type="button" class="guide-chip${state.g === 'titles' ? ' is-active' : ''}" aria-pressed="${state.g === 'titles'}" data-g="titles">${esc(t('ach.titles'))}${titles ? ` <small>${titles.length}</small>` : ''}</button>`;
    const g = index.find((x) => x.id === state.g);
    catsEl.innerHTML = (g?.cats || []).map((c) => `<button type="button" class="ach-cat${String(c.id) === state.cat ? ' is-active' : ''}" data-cat="${c.id}">
      ${gwIcon(c.icon, 'ach-cat-icon', '', 32)}<span>${esc(c.name)}<small>${esc(tCount('ach.count', c.n))} · ${esc(t('ach.pts', { n: fmtNum(c.pts, 0) }))}</small></span>
    </button>`).join('');
  }

  function rewardHtml(r, items) {
    if (r[0] === 'i') {
      const it = items[r[1]] || ['?', '', ''];
      return `<span class="ach-rew rar-${esc(it[2])}">${gwIcon(it[1], 'ach-rew-icon', '', 24)}${r[2] > 1 ? `${r[2]}× ` : ''}${esc(it[0])}</span>`;
    }
    if (r[0] === 'm') return `<span class="ach-rew">${esc(t('ach.mastery', { r: t(`ach.mregion.${r[1]}`) === `ach.mregion.${r[1]}` ? r[1] : t(`ach.mregion.${r[1]}`) }))}</span>`;
    if (r[0] === 't') return `<span class="ach-rew">${esc(t('ach.title', { n: r[1] }))}</span>`;
    if (r[0] === 'c') return `<span class="ach-rew">${esc(t('ach.coins', { n: fmtNum(r[1] / 10000, 2) }))}</span>`;
    return '';
  }

  // "Onde fica" e "Como fazer": só para conquistas que citam um mapa ou um evento conhecido
  function whereHtml(a) {
    const loc = a.loc;
    if (!loc) return '';
    const ms = (loc.m || []).filter((id) => mapNames.has(id));
    const evs = loc.ev || [];
    if (!ms.length && !evs.length) return '';
    const chips = [
      ...evs.map((n) => `<a class="ach-where-chip is-ev" href="#mapas?ev=${encodeURIComponent(n)}">${esc(n)}</a>`),
      ...ms.map((id) => `<a class="ach-where-chip" href="#mapas?m=${id}">${esc(mapNames.get(id))}</a>`)
    ].join('');
    const how = evs.length
      ? t('ach.howEv', { ev: evs[0] })
      : t('ach.howMap', { map: mapNames.get(ms[0]) });
    return `<div class="ach-where"><strong>${esc(t('ach.where'))}</strong><div class="ach-where-chips">${chips}</div>
      <p class="ach-how"><b>${esc(t('ach.how'))}</b> ${esc(how)}${evs.length ? ` <a href="#eventos">${esc(t('ach.howEvLink'))}</a>` : ''}</p></div>`;
  }

  function cardHtml(a, items) {
    const tiers = a.tiers.length > 1 || a.tiers[0]?.[0] > 1
      ? `<ol class="ach-tiers">${a.tiers.map(([c, p]) => `<li><span>${esc(fmtNum(c, 0))}</span><small>${esc(t('ach.pts', { n: p }))}</small></li>`).join('')}</ol>` : '';
    const flags = (a.flags || []).filter((f) => FLAG_KEYS.includes(f)).map((f) => `<span class="sk-tag">${esc(t(`ach.flag.${f}`))}</span>`).join('');
    const bits = a.bits?.length ? moreBlock(`<ol class="ach-bits">${a.bits.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>`) : '';
    return `<article class="gp-card ach-card" id="ach-${a.id}">
      <header>
        ${gwIcon(a.icon || catData.icon, 'gp-icon', '', 48)}
        <div class="gp-title"><h3>${esc(a.name)}</h3><span class="gp-sub">${esc(t('ach.pts', { n: a.pts }))}${a.cap ? ` · ${esc(t('ach.cap', { n: a.cap }))}` : ''}</span></div>
        ${flags ? `<div class="ach-flags">${flags}</div>` : ''}
      </header>
      ${a.req ? `<p class="ach-req">${esc(a.req)}</p>` : ''}
      ${a.desc ? `<p class="gp-desc">${esc(a.desc)}</p>` : ''}
      ${tiers}
      ${a.bits?.length ? `<p class="gp-note">${esc(tCount('ach.bits', a.bits.length))}</p>${bits}` : ''}
      ${whereHtml(a)}
      ${a.rew?.length ? `<div class="ach-rews"><strong>${esc(t('ach.rewards'))}</strong>${a.rew.map((r) => rewardHtml(r, items)).join('')}</div>` : ''}
      <footer>${copyLinkButton(`#conquistas?cat=${catData.id}&a=${a.id}`)}</footer>
    </article>`;
  }

  function titlesList() {
    headEl.innerHTML = `<div><h2>${esc(t('ach.titles'))}${helpTip('ach.titlesHint')}</h2></div>`;
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const shown = titles.filter((x) => words.every((w) => x.hay.includes(w)));
    count.textContent = tCount('ach.titleCount', shown.length);
    list.innerHTML = shown.length ? `<ul class="ach-titles">${shown.map((x) => `<li>
        <strong>${esc(x.name)}</strong>
        ${x.ap ? `<small>${esc(t('ach.titleAp', { n: fmtNum(x.ap, 0) }))}</small>` : ''}
        ${(x.ach || []).map(([id, name, cat, catName]) => `<a href="#conquistas?cat=${cat}&a=${id}" title="${esc(catName)}">${esc(name)}</a>`).join('')}
      </li>`).join('')}</ul>` : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  async function openTitles() {
    state.g = 'titles';
    state.cat = '';
    catData = null;
    if (!titles) {
      list.innerHTML = `<div class="items-no-results">${esc(t('site.loading'))}</div>`;
      try {
        titles = await loadData('extra/extras/titles-full');
        titles.forEach((x) => { x.hay = normalize(`${x.name} ${(x.ach || []).map((a) => a[1]).join(' ')}`); });
      } catch (e) {
        list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
        return;
      }
    }
    renderGroups();
    renderList();
    syncUrl();
  }

  function renderList() {
    if (state.g === 'titles' && titles) { titlesList(); return; }
    if (!catData) {
      headEl.innerHTML = '';
      count.textContent = '';
      list.innerHTML = `<div class="items-no-results">${esc(t('ach.pick'))}</div>`;
      return;
    }
    headEl.innerHTML = `${gwIcon(catData.icon, 'gp-icon', '', 40)}<div><h2>${esc(catData.name)}</h2>${catData.desc ? `<p>${esc(catData.desc)}</p>` : ''}</div>`;
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const shown = catData.a.filter((a) => words.every((w) => a.hay.includes(w)));
    count.textContent = tCount('ach.count', shown.length);
    list.innerHTML = shown.length ? `<div class="gp-list">${shown.map((a) => cardHtml(a, catData.items)).join('')}</div>` : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  async function openCat(id) {
    state.cat = String(id || '');
    catData = null;
    if (state.cat) {
      list.innerHTML = `<div class="items-no-results">${esc(t('site.loading'))}</div>`;
      try {
        catData = await loadData(`ach/${state.cat}`);
        catData.a.forEach((a) => { a.hay = a.hay || normalize(`${a.name} ${a.req} ${a.desc} ${(a.bits || []).join(' ')}`); });
      } catch (e) {
        list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
        return;
      }
    }
    renderGroups();
    renderList();
    syncUrl();
  }

  groupsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    state.g = b.dataset.g;
    state.focus = '';
    input.value = '';
    if (state.g === 'titles') { openTitles(); return; }
    const g = index.find((x) => x.id === state.g);
    openCat(g?.cats[0]?.id);
  });
  catsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.focus = '';
    input.value = '';
    openCat(b.dataset.cat);
  });
  input.addEventListener('input', () => { state.focus = ''; renderList(); syncUrl(); });

  if (state.g === 'titles') { await openTitles(); return null; }
  const g0 = index.find((x) => x.id === state.g);
  await openCat(state.cat && catGroup.has(state.cat) ? state.cat : g0?.cats[0]?.id);
  if (state.focus) {
    const el = list.querySelector(`#ach-${CSS.escape(state.focus)}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); return { keepScroll: true }; }
  }
  return null;
}
