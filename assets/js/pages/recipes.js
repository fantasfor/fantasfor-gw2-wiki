// Receitas e crafting (#receitas): as 9 disciplinas, com filtros por tipo, raridade e nível de crafting.
// Um ingrediente que também é criado leva para a receita dele (mesmo em outra disciplina).
// Dados: assets/data/rec/index.json e rec/<disciplina>.json (tools/build_gw2_pages.py).
// Endereço: #receitas?d=weaponsmith&type=Sword&rar=Exotic&q=busca&r=RECEITA
import { t, tCount } from '../i18n.js';
import { loadData, esc, normalize, gwIcon, chatButton, fmtNum } from '../data.js';
import { copyLinkButton } from '../share.js';

export const DISCIPLINES = ['Armorsmith', 'Artificer', 'Chef', 'Huntsman', 'Jeweler', 'Leatherworker', 'Scribe', 'Tailor', 'Weaponsmith'];
const RARITIES = ['Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
const PAGE = 120;
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
// tipo da receita: tradução própria, senão o nome da arma/armadura (type.*), senão o original do jogo
const typeLabel = (ty) => tr(`rec.type.${ty}`, tr(`type.${ty}`, ty));

export async function initRecipesPage(root, params) {
  const discEl = root.querySelector('#rec-discs');
  const input = root.querySelector('#rec-search');
  const typeSel = root.querySelector('#rec-type');
  const rarSel = root.querySelector('#rec-rar');
  const count = root.querySelector('#rec-count');
  const list = root.querySelector('#rec-list');
  let index;
  try {
    index = await loadData('rec/index');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const want = (params?.get('d') || '').toLowerCase();
  const state = {
    d: DISCIPLINES.find((d) => d.toLowerCase() === want) || 'Weaponsmith',
    type: params?.get('type') || '', rar: params?.get('rar') || '', focus: params?.get('r') || '', limit: PAGE
  };
  if (params?.get('q')) input.value = params.get('q');
  let data = null;

  function syncUrl() {
    const q = new URLSearchParams({ d: state.d.toLowerCase() });
    if (state.type) q.set('type', state.type);
    if (state.rar) q.set('rar', state.rar);
    if (input.value.trim()) q.set('q', input.value.trim());
    if (state.focus) q.set('r', state.focus);
    history.replaceState(null, '', `#receitas?${q}`);
  }

  function renderDiscs() {
    discEl.innerHTML = DISCIPLINES.map((d) => `<button type="button" class="guide-chip${state.d === d ? ' is-active' : ''}" aria-pressed="${state.d === d}" data-d="${d}">${esc(t(`rec.disc.${d}`))} <small>${fmtNum(index.counts[d] || 0, 0)}</small></button>`).join('');
  }

  function renderFilters() {
    const types = [...new Set(data.r.map((r) => r.type))].sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)));
    if (!types.includes(state.type)) state.type = '';
    typeSel.innerHTML = `<option value="">${esc(t('rec.typeAny'))}</option>${types.map((ty) => `<option value="${esc(ty)}"${ty === state.type ? ' selected' : ''}>${esc(typeLabel(ty))}</option>`).join('')}`;
    const rars = RARITIES.filter((r) => data.r.some((x) => data.items[x.out]?.[2] === r));
    if (!rars.includes(state.rar)) state.rar = '';
    rarSel.innerHTML = `<option value="">${esc(t('rec.rarAny'))}</option>${rars.map((r) => `<option value="${r}"${r === state.rar ? ' selected' : ''}>${esc(t(`rar.${r}`))}</option>`).join('')}`;
  }

  function ingHtml([id, n]) {
    if (typeof id === 'string') { // moeda (ex.: carma, Research Note)
      const c = index.cur[id.slice(1)] || ['?', ''];
      return `<li>${gwIcon(c[1], 'rec-ing-icon', '', 28)}<span class="rec-n">${esc(fmtNum(n, 0))}</span><span>${esc(c[0])}</span></li>`;
    }
    const it = data.items[id] || ['?', '', ''];
    const made = index.made[id];
    const name = made
      ? `<a href="#receitas?d=${made[0].toLowerCase()}&r=${made[1]}" title="${esc(t('rec.seeRecipe', { d: t(`rec.disc.${made[0]}`) }))}">${esc(it[0])}</a>`
      : esc(it[0]);
    return `<li class="rar-${esc(it[2])}">${gwIcon(it[1], 'rec-ing-icon', '', 28)}<span class="rec-n">${esc(fmtNum(n, 0))}</span><span class="rec-ing-name">${name}</span></li>`;
  }

  function cardHtml(r) {
    const out = data.items[r.out] || ['?', '', ''];
    const others = r.disc.filter((d) => d !== state.d).map((d) => t(`rec.disc.${d}`));
    return `<article class="gp-card rec-card rar-${esc(out[2])}" id="rec-${r.id}">
      <header>
        ${gwIcon(out[1], 'gp-icon', '', 48)}
        <div class="gp-title"><h3>${esc(out[0])}${r.n > 1 ? ` <small>×${r.n}</small>` : ''}</h3>
          <span class="gp-sub">${esc(typeLabel(r.type))} · ${esc(t(`rar.${out[2]}`) === `rar.${out[2]}` ? out[2] : t(`rar.${out[2]}`))}</span></div>
        <span class="rec-lv" title="${esc(t('rec.lvTitle'))}">${esc(fmtNum(r.lv, 0))}</span>
      </header>
      <ul class="rec-ings">${r.ing.map(ingHtml).join('')}</ul>
      ${r.learn ? `<p class="gp-note">${esc(t('rec.learn'))}</p>` : ''}
      ${r.guild ? `<p class="gp-note">${esc(t('rec.guild'))}</p>` : ''}
      ${others.length ? `<p class="gp-note">${esc(t('rec.alsoIn', { d: others.join(', ') }))}</p>` : ''}
      <footer>${chatButton(r.chat)}${copyLinkButton(`#receitas?d=${state.d.toLowerCase()}&r=${r.id}`)}</footer>
    </article>`;
  }

  function renderList() {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    let shown = data.r.filter((r) => (!state.type || r.type === state.type)
      && (!state.rar || data.items[r.out]?.[2] === state.rar)
      && words.every((w) => r.hay.includes(w)));
    if (state.focus) shown = shown.filter((r) => String(r.id) === state.focus).concat(shown.filter((r) => String(r.id) !== state.focus));
    count.textContent = tCount('rec.count', shown.length);
    const more = shown.length > state.limit
      ? `<button type="button" class="map-btn rec-more" data-more>${esc(t('rec.more', { n: fmtNum(shown.length - state.limit, 0) }))}</button>` : '';
    list.innerHTML = shown.length
      ? `<div class="gp-list">${shown.slice(0, state.limit).map(cardHtml).join('')}</div>${more}`
      : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  async function openDisc(d) {
    state.d = d;
    list.innerHTML = `<div class="items-no-results">${esc(t('site.loading'))}</div>`;
    try {
      data = await loadData(`rec/${d.toLowerCase()}`);
    } catch (e) {
      list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
      return;
    }
    data.r.forEach((r) => {
      if (r.hay) return;
      const out = data.items[r.out] || [''];
      r.hay = normalize(`${out[0]} ${r.type} ${typeLabel(r.type)} ${r.ing.map(([id]) => data.items[id]?.[0] || '').join(' ')}`);
    });
    renderDiscs();
    renderFilters();
    renderList();
    syncUrl();
  }

  discEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    Object.assign(state, { type: '', rar: '', focus: '', limit: PAGE });
    input.value = '';
    openDisc(b.dataset.d);
  });
  typeSel.addEventListener('change', () => { Object.assign(state, { type: typeSel.value, focus: '', limit: PAGE }); renderList(); syncUrl(); });
  rarSel.addEventListener('change', () => { Object.assign(state, { rar: rarSel.value, focus: '', limit: PAGE }); renderList(); syncUrl(); });
  input.addEventListener('input', () => { Object.assign(state, { focus: '', limit: PAGE }); renderList(); syncUrl(); });
  list.addEventListener('click', (e) => { if (e.target.closest('[data-more]')) { state.limit += PAGE * 2; renderList(); } });

  await openDisc(state.d);
  if (state.focus) {
    const el = list.querySelector(`#rec-${CSS.escape(state.focus)}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); return { keepScroll: true }; }
  }
  return null;
}
