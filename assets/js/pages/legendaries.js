// Itens lendários (#lendarias): tudo o que entra no Arsenal Lendário, com filtros por categoria, tipo e peso.
// Dados: assets/data/legendaries.json (tools/build_gw2_data.py: /v2/legendaryarmory + /v2/items).
// Endereço: #lendarias?cat=Weapon&sub=Greatsword&w=Heavy&q=busca&item=ID
import { t, tCount } from '../i18n.js';
import { loadData, esc, normalize, gwIcon, chatButton, fmtNum } from '../data.js';
import { copyLinkButton } from '../share.js';

const CATS = ['all', 'Weapon', 'Armor', 'Trinket', 'Back', 'Upgrade'];
const catOf = (it) => (it.type === 'UpgradeComponent' || it.type === 'Relic' ? 'Upgrade' : it.type);
const subOf = (it) => it.sub || it.type;
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const typeLabel = (s) => tr(`type.${s}`, s);

export async function initLegendariesPage(root, params) {
  const catsEl = root.querySelector('#leg-cats');
  const input = root.querySelector('#leg-search');
  const subSel = root.querySelector('#leg-sub');
  const weightSel = root.querySelector('#leg-weight');
  const count = root.querySelector('#leg-count');
  const list = root.querySelector('#leg-list');
  let data;
  try {
    data = await loadData('legendaries');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }
  const items = data.items.map((it) => ({ ...it, cat: catOf(it), hay: normalize(`${it.name} ${it.desc} ${typeLabel(subOf(it))} ${subOf(it)}`) }));
  items.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat));
  const state = {
    cat: CATS.includes(params?.get('cat')) ? params.get('cat') : 'all',
    sub: params?.get('sub') || '',
    w: params?.get('w') || '',
    focus: params?.get('item') || ''
  };
  if (params?.get('q')) input.value = params.get('q');
  if (state.focus) {
    const it = items.find((x) => String(x.id) === state.focus);
    if (it) { state.cat = 'all'; input.value = ''; }
  }

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.cat !== 'all') q.set('cat', state.cat);
    if (state.sub) q.set('sub', state.sub);
    if (state.w) q.set('w', state.w);
    if (input.value.trim()) q.set('q', input.value.trim());
    if (state.focus) q.set('item', state.focus);
    history.replaceState(null, '', `#lendarias${q.toString() ? `?${q}` : ''}`);
  }

  function renderChrome() {
    const n = (c) => items.filter((it) => c === 'all' || it.cat === c).length;
    catsEl.innerHTML = CATS.map((c) => `<button type="button" class="guide-chip${state.cat === c ? ' is-active' : ''}" aria-pressed="${state.cat === c}" data-cat="${c}">${esc(t(`leg.cat.${c}`))} <small>${n(c)}</small></button>`).join('');
    const inCat = items.filter((it) => state.cat === 'all' || it.cat === state.cat);
    const subs = [...new Set(inCat.map(subOf))].sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)));
    if (!subs.includes(state.sub)) state.sub = '';
    subSel.innerHTML = `<option value="">${esc(t('leg.subAny'))}</option>${subs.map((s) => `<option value="${esc(s)}"${s === state.sub ? ' selected' : ''}>${esc(typeLabel(s))}</option>`).join('')}`;
    subSel.hidden = subs.length < 2;
    const weights = [...new Set(inCat.map((it) => it.weight).filter(Boolean))];
    if (!weights.includes(state.w)) state.w = '';
    weightSel.innerHTML = `<option value="">${esc(t('leg.weightAny'))}</option>${['Light', 'Medium', 'Heavy', 'Clothing'].filter((w) => weights.includes(w)).map((w) => `<option value="${w}"${w === state.w ? ' selected' : ''}>${esc(t(`leg.weight.${w}`))}</option>`).join('')}`;
    weightSel.hidden = !weights.length;
  }

  function cardHtml(it) {
    const facts = [
      it.weight ? `<span>${esc(t(`leg.weight.${it.weight}`))}</span>` : '',
      it.power ? `<span>${esc(t('leg.power', { a: fmtNum(it.power[0], 0), b: fmtNum(it.power[1], 0) }))}</span>` : '',
      it.defense ? `<span>${esc(t('leg.defense', { n: fmtNum(it.defense, 0) }))}</span>` : '',
      it.nstats ? `<span>${esc(t('leg.stats', { n: it.nstats }))}</span>` : '',
      it.infusions ? `<span>${esc(t('leg.infusions', { n: it.infusions }))}</span>` : ''
    ].filter(Boolean).join('');
    return `<article class="leg-card" id="leg-${it.id}">
      <header>
        ${gwIcon(it.icon, 'leg-icon', '', 56)}
        <div class="leg-title">
          <h3>${esc(it.name)}</h3>
          <span class="leg-type">${esc(typeLabel(subOf(it)))}</span>
        </div>
        <span class="leg-max" title="${esc(t('leg.maxTitle'))}">${esc(t('leg.max', { n: it.max }))}</span>
      </header>
      ${facts ? `<div class="leg-facts">${facts}</div>` : ''}
      ${it.desc ? `<p class="leg-desc">${esc(it.desc)}</p>` : ''}
      ${it.bonuses?.length ? `<div class="leg-bonus"><strong>${esc(t('leg.bonuses'))}</strong><ol>${it.bonuses.map((b) => `<li>${esc(b)}</li>`).join('')}</ol></div>` : ''}
      ${it.buff ? `<p class="leg-desc">${esc(it.buff)}</p>` : ''}
      <footer>${chatButton(it.chat)}${copyLinkButton(`#lendarias?item=${it.id}`)}</footer>
    </article>`;
  }

  function render() {
    renderChrome();
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const shown = items.filter((it) => (state.cat === 'all' || it.cat === state.cat)
      && (!state.sub || subOf(it) === state.sub)
      && (!state.w || it.weight === state.w)
      && words.every((w) => it.hay.includes(w)));
    count.textContent = tCount('leg.count', shown.length);
    list.innerHTML = shown.length ? shown.map(cardHtml).join('') : `<div class="items-no-results">${esc(t('leg.none'))}</div>`;
    syncUrl();
  }

  catsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.focus = '';
    state.cat = b.dataset.cat;
    state.sub = '';
    state.w = '';
    render();
  });
  subSel.addEventListener('change', () => { state.focus = ''; state.sub = subSel.value; render(); });
  weightSel.addEventListener('change', () => { state.focus = ''; state.w = weightSel.value; render(); });
  input.addEventListener('input', () => { state.focus = ''; render(); });
  render();

  if (state.focus) {
    const el = list.querySelector(`#leg-${CSS.escape(state.focus)}`);
    if (el) {
      el.classList.add('is-target');
      el.scrollIntoView({ block: 'center' });
      return { keepScroll: true };
    }
  }
  return null;
}
