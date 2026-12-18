// Profissões e builds (#profissoes): as 9 profissões com especializações (traits em Adept/Expert/Master),
// armas e habilidades 1-5, cura/utilitárias/elite, mecânica F1-F5 e as lendas do Revenant.
// Dados: assets/data/professions.json (lista) + assets/data/prof/<profissão>.json (detalhe, baixado ao abrir).
// Ranger: aba Pets, com os 67 pets e as skills completas (assets/data/extra/extras/pets-full.json).
// Endereço: #profissoes?p=guardian&tab=specs|weapons|skills|mechanic|legends|pets&spec=ID&w=Arma&q=busca&focus=s123|t123
import { t, tCount } from '../i18n.js?v=gw-35c293f3';
import { loadData, esc, normalize, gwIcon, iconUrl, skillCard } from '../data.js?v=gw-35c293f3';
import { copyLinkButton } from '../share.js?v=gw-35c293f3';

// cores usadas pela comunidade para cada profissão (identificação visual)
const COLORS = {
  Guardian: '#72c1d9', Warrior: '#ffd166', Revenant: '#d16e5a', Engineer: '#d09c59', Ranger: '#8cdc82',
  Thief: '#c08f95', Elementalist: '#f68a87', Mesmer: '#b679d5', Necromancer: '#52a76f'
};
const SLOT_ORDER = { Heal: 0, Utility: 1, Elite: 2 };
const ATTUNE_ORDER = ['Fire', 'Water', 'Air', 'Earth'];

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const typeLabel = (w) => tr(`type.${w}`, w);
const slotLabel = (s) => tr(`prof.slot.${s}`, s || '');

export async function initProfessionsPage(root, params) {
  const picker = root.querySelector('#prof-picker');
  const view = root.querySelector('#prof-view');
  let profs;
  try {
    profs = await loadData('professions');
  } catch (e) {
    view.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return;
  }

  const state = {
    p: (params?.get('p') || profs[0].id).toLowerCase(),
    tab: params?.get('tab') || 'specs',
    spec: Number(params?.get('spec')) || 0,
    w: params?.get('w') || '',
    filter: 'all',
    q: params?.get('q') || '',
    focus: params?.get('focus') || ''
  };
  if (!profs.some((p) => p.id.toLowerCase() === state.p)) state.p = profs[0].id.toLowerCase();
  let detail = null;
  let pets = [];

  // endereço da tela atual (para "Copiar link" e para voltar/compartilhar)
  function stateHash() {
    const q = new URLSearchParams({ p: state.p });
    if (state.tab !== 'specs') q.set('tab', state.tab);
    if (state.tab === 'specs' && state.spec) q.set('spec', state.spec);
    if (state.tab === 'weapons' && state.w) q.set('w', state.w);
    if (state.q) q.set('q', state.q);
    return `#profissoes?${q}`;
  }
  const syncUrl = () => history.replaceState(null, '', stateHash());

  function renderPicker() {
    picker.innerHTML = profs.map((p) => {
      const on = p.id.toLowerCase() === state.p;
      return `<button type="button" class="prof-pick${on ? ' is-active' : ''}" data-prof="${esc(p.id.toLowerCase())}" aria-pressed="${on}" style="--tone:${COLORS[p.id] || '#e8c26a'}">
        ${gwIcon(p.icon_big || p.icon, 'prof-pick-icon', '', 40)}
        <span class="prof-pick-name">${esc(p.name)}</span>
        <small>${esc(t(`prof.armor.${p.armor}`))}</small>
      </button>`;
    }).join('');
  }

  async function openProf() {
    view.innerHTML = `<p class="gw-empty">${esc(t('site.loading'))}</p>`;
    try {
      detail = await loadData(`prof/${state.p}`);
    } catch (e) {
      view.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
      return;
    }
    if (!detail.specs.some((s) => s.id === state.spec)) state.spec = detail.specs[0]?.id || 0;
    if (!detail.weapons.some((w) => w.name === state.w)) state.w = detail.weapons[0]?.name || '';
    pets = detail.id === 'Ranger' ? await loadData('extra/extras/pets-full').catch(() => []) : [];
    if (state.tab === 'legends' && !detail.legends.length) state.tab = 'specs';
    if (state.tab === 'pets' && !pets.length) state.tab = 'specs';
    return renderView();
  }

  const specName = (id) => detail.specs.find((s) => s.id === id)?.name || '';

  // ------------------------------------------------------------ cabeçalho + abas
  function renderView() {
    const tabs = [['specs', 'prof.tab.specs'], ['weapons', 'prof.tab.weapons'], ['skills', 'prof.tab.skills'], ['mechanic', 'prof.tab.mechanic']];
    if (detail.legends.length) tabs.push(['legends', 'prof.tab.legends']);
    if (pets.length) tabs.push(['pets', 'prof.tab.pets']);
    view.style.setProperty('--tone', COLORS[detail.id] || '#e8c26a');
    view.innerHTML = `
      <header class="prof-head">
        ${gwIcon(detail.icon_big || detail.icon, 'prof-head-icon', '', 64)}
        <div class="prof-head-text">
          <h2>${esc(detail.name)}</h2>
          <p>${esc(t(`prof.armor.${detail.armor}`))} · ${esc(t('prof.specsCount', { n: detail.specs.length }))}</p>
        </div>
        <div class="prof-head-actions">${copyLinkButton(stateHash(), 'prof-copy')}</div>
      </header>
      <div class="prof-search">
        <input type="search" class="items-search-input" id="prof-q" placeholder="${esc(t('prof.searchPh'))}" aria-label="${esc(t('prof.searchPh'))}" autocomplete="off" value="${esc(state.q)}">
      </div>
      <div class="guide-chips prof-tabs" role="tablist">
        ${tabs.map(([k, label]) => `<button type="button" class="guide-chip${state.tab === k ? ' is-active' : ''}" role="tab" aria-selected="${state.tab === k}" data-tab="${k}">${esc(t(label))}</button>`).join('')}
      </div>
      <div class="prof-body" id="prof-body"></div>`;
    return renderBody();
  }

  function renderBody() {
    const body = view.querySelector('#prof-body');
    const tabsEl = view.querySelector('.prof-tabs');
    tabsEl.hidden = !!state.q;
    if (state.q) body.innerHTML = searchHtml();
    else if (state.tab === 'weapons') body.innerHTML = weaponsHtml();
    else if (state.tab === 'skills') body.innerHTML = slotSkillsHtml();
    else if (state.tab === 'mechanic') body.innerHTML = mechanicHtml();
    else if (state.tab === 'legends') body.innerHTML = legendsHtml();
    else if (state.tab === 'pets') body.innerHTML = petsHtml();
    else body.innerHTML = specsHtml();
    view.querySelector('.prof-copy')?.setAttribute('data-copy-link', stateHash());
    syncUrl();
    if (!state.focus) return false;
    {
      const el = body.querySelector(`#${CSS.escape(state.focus)}`);
      state.focus = '';
      if (el) {
        el.classList.add('is-target');
        const details = el.closest('details');
        if (details) details.open = true;
        el.scrollIntoView({ block: 'center' });
        return true;
      }
    }
  }

  // ------------------------------------------------------------ especializações e traits
  function specsHtml() {
    const s = detail.specs.find((x) => x.id === state.spec) || detail.specs[0];
    if (!s) return `<p class="gw-empty">${esc(t('prof.noSkills'))}</p>`;
    const chips = detail.specs.map((x) => `<button type="button" class="guide-chip prof-spec-chip${x.id === s.id ? ' is-active' : ''}${x.elite ? ' is-elite' : ''}" aria-pressed="${x.id === s.id}" data-spec="${x.id}">
        ${gwIcon(x.icon, 'prof-spec-chip-icon', '', 22)}${esc(x.name)}${x.elite ? `<small>${esc(t('prof.elite'))}</small>` : ''}</button>`).join('');
    const tiers = [1, 2, 3].map((tier) => {
      const minor = s.minor.filter((m) => m.tier === tier);
      const major = s.major.filter((m) => m.tier === tier).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return `<div class="prof-tier">
        <h4 class="prof-tier-title">${esc(t(`prof.tier${tier}`))}</h4>
        ${minor.map((m) => `<div class="prof-minor">${skillCard(m, { tags: [{ text: t('prof.minor') }], id: `t${m.id}` })}</div>`).join('')}
        ${major.map((m) => skillCard(m, { tags: [{ text: t('prof.major') }], id: `t${m.id}` })).join('')}
      </div>`;
    }).join('');
    return `
      <div class="guide-chips prof-spec-chips">${chips}</div>
      <section class="prof-spec">
        <header class="prof-spec-banner"${s.bg ? ` style="background-image:url('${esc(iconUrl(s.bg))}')"` : ''}>
          ${gwIcon(s.icon, 'prof-spec-icon', '', 56)}
          <div>
            <h3>${esc(s.name)}</h3>
            <span class="sk-tag${s.elite ? ' is-elite' : ''}">${esc(t(s.elite ? 'prof.eliteSpec' : 'prof.coreSpec'))}</span>
          </div>
        </header>
        ${s.wt ? `<div class="prof-wt"><h4 class="prof-tier-title">${esc(t('prof.weaponTrait'))}</h4>${skillCard(s.wt, { id: `t${s.wt.id}` })}</div>` : ''}
        <p class="prof-tier-hint">${esc(t('prof.tierHint'))}</p>
        <div class="prof-tiers">${tiers}</div>
      </section>`;
  }

  // ------------------------------------------------------------ armas
  function weaponsHtml() {
    if (!detail.weapons.length) return `<p class="gw-empty">${esc(t('prof.noSkills'))}</p>`;
    const w = detail.weapons.find((x) => x.name === state.w) || detail.weapons[0];
    const chips = detail.weapons.map((x) => `<button type="button" class="guide-chip${x.name === w.name ? ' is-active' : ''}" aria-pressed="${x.name === w.name}" data-weapon="${esc(x.name)}">
        ${esc(typeLabel(x.name))}${x.spec ? `<small class="is-elite-text">${esc(specName(x.spec))}</small>` : ''}</button>`).join('');
    const hands = w.flags.map((f) => tr(`prof.hand.${f}`, f)).join(' · ');
    // agrupa por atunamento (Elementalist) ou um grupo só
    const groups = new Map();
    w.skills.forEach((s) => {
      const k = s.attunement || '';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });
    const keys = [...groups.keys()].sort((a, b) => ATTUNE_ORDER.indexOf(a) - ATTUNE_ORDER.indexOf(b));
    const card = (s) => skillCard(s, {
      id: `s${s.id}`,
      tags: [{ text: slotLabel(s.wslot), cls: 'is-key' }, s.dual_attunement ? { text: `${tr(`prof.attune.${s.attunement}`, s.attunement)} + ${tr(`prof.attune.${s.dual_attunement}`, s.dual_attunement)}`, cls: 'is-elite' } : null, s.offhand ? { text: s.offhand === 'Nothing' ? t('prof.emptyOffhand') : t('prof.withOffhand', { n: typeLabel(s.offhand) }) } : null, s.dual_wield ? { text: t('prof.withOffhand', { n: typeLabel(s.dual_wield) }) } : null]
    });
    const sorted = (list) => list.slice().sort((a, b) => String(a.wslot).localeCompare(String(b.wslot)));
    return `
      <div class="guide-chips prof-weapon-chips">${chips}</div>
      <div class="prof-weapon-info">
        <strong>${esc(typeLabel(w.name))}</strong> <span>${esc(hands)}</span>
        ${w.spec ? `<span class="sk-tag is-elite">${esc(t('prof.weaponSpec', { n: specName(w.spec) }))}</span>` : ''}
      </div>
      ${keys.map((k) => `
        ${k ? `<h3 class="prof-group-title">${esc(tr(`prof.attune.${k}`, k))}</h3>` : ''}
        <div class="prof-bar">${sorted(groups.get(k)).map((s) => `<a href="#s${s.id}" class="prof-bar-slot" data-jump="s${s.id}" title="${esc(s.name)}">${gwIcon(s.icon, 'prof-bar-icon', s.name, 40)}<small>${esc(slotLabel(s.wslot))}</small></a>`).join('')}</div>
        <div class="sk-grid">${sorted(groups.get(k)).map(card).join('')}</div>`).join('')}`;
  }

  // ------------------------------------------------------------ cura, utilitárias e elite (agrupadas por especialização)
  function bySpec(list) {
    const groups = new Map([[0, []]]);
    list.forEach((s) => {
      const k = s.specialization || 0;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });
    const order = [0, ...detail.specs.map((s) => s.id)];
    return [...groups.entries()].filter(([, l]) => l.length).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }

  function slotSkillsHtml() {
    const list = detail.skills.filter((s) => s.pslot in SLOT_ORDER && (state.filter === 'all' || s.pslot === state.filter));
    const chips = ['all', 'Heal', 'Utility', 'Elite'].map((k) => `<button type="button" class="guide-chip${state.filter === k ? ' is-active' : ''}" aria-pressed="${state.filter === k}" data-filter="${k}">${esc(t(`prof.filter.${k}`))} <small>${detail.skills.filter((s) => s.pslot in SLOT_ORDER && (k === 'all' || s.pslot === k)).length}</small></button>`).join('');
    const sort = (l) => l.slice().sort((a, b) => SLOT_ORDER[a.pslot] - SLOT_ORDER[b.pslot] || String(a.categories?.[0] || '').localeCompare(String(b.categories?.[0] || '')) || a.name.localeCompare(b.name));
    return `<div class="guide-chips prof-filter-chips">${chips}</div>
      ${list.length ? bySpec(list).map(([spec, l]) => `
        <h3 class="prof-group-title">${spec ? `${gwIcon(detail.specs.find((x) => x.id === spec)?.icon, 'prof-group-icon', '', 24)}${esc(t('prof.fromSpec', { n: specName(spec) }))}` : esc(t('prof.coreSkills'))}</h3>
        <div class="sk-grid">${sort(l).map((s) => skillCard(s, { id: `s${s.id}`, tags: [{ text: slotLabel(s.pslot), cls: 'is-key' }, s.categories?.[0] ? { text: s.categories[0] } : null] })).join('')}</div>`).join('')
      : `<p class="gw-empty">${esc(t('prof.noSkills'))}</p>`}`;
  }

  // ------------------------------------------------------------ mecânica F1-F5
  function mechanicHtml() {
    const list = detail.skills.filter((s) => String(s.pslot).startsWith('Profession'));
    if (!list.length) return `<p class="gw-empty">${esc(t('prof.noSkills'))}</p>`;
    return `<p class="prof-tier-hint">${esc(t('prof.mechanicHint'))}</p>
      ${bySpec(list).map(([spec, l]) => `
        <h3 class="prof-group-title">${spec ? `${gwIcon(detail.specs.find((x) => x.id === spec)?.icon, 'prof-group-icon', '', 24)}${esc(t('prof.fromSpec', { n: specName(spec) }))}` : esc(t('prof.coreSkills'))}</h3>
        <div class="sk-grid">${l.slice().sort((a, b) => String(a.pslot).localeCompare(String(b.pslot))).map((s) => skillCard(s, { id: `s${s.id}`, tags: [{ text: slotLabel(s.pslot), cls: 'is-key' }, s.attunement ? { text: tr(`prof.attune.${s.attunement}`, s.attunement) } : null] })).join('')}</div>`).join('')}`;
  }

  // ------------------------------------------------------------ lendas (Revenant)
  function legendsHtml() {
    return `<p class="prof-tier-hint">${esc(t('prof.legendsHint'))}</p>
      ${detail.legends.map((lg) => `
        <h3 class="prof-group-title">${gwIcon(lg.icon, 'prof-group-icon', '', 24)}${esc(lg.name)}</h3>
        <div class="sk-grid">
          ${skillCard(lg.swap, { id: `s${lg.swap.id}`, tags: [{ text: t('prof.legendSwap'), cls: 'is-key' }] })}
          ${lg.skills.map((s) => skillCard(s, { id: `s${s.id}`, tags: [{ text: slotLabel(s.slot), cls: 'is-key' }] })).join('')}
        </div>`).join('')}`;
  }

  // ------------------------------------------------------------ pets (Ranger)
  function petsHtml() {
    return `<p class="prof-tier-hint">${esc(t('prof.petsHint', { n: pets.length }))}</p>
      <div class="prof-pets">${pets.map((p) => `<details class="hist-story prof-pet" id="pet${p.id}">
        <summary>${gwIcon(p.icon, 'prof-pet-icon', '', 36)}<strong>${esc(p.name)}</strong><span class="hist-n">${esc(t('prof.petSkills', { n: p.skills.length }))}</span></summary>
        <div class="hist-story-body">
          ${p.desc ? `<p class="hist-desc">${esc(p.desc)}</p>` : ''}
          <div class="sk-grid">${p.skills.map((s) => skillCard(s, { id: `s${s.id}`, tags: [{ text: t('prof.petSkill'), cls: 'is-key' }] })).join('')}</div>
        </div>
      </details>`).join('')}</div>`;
  }

  // ------------------------------------------------------------ busca dentro da profissão
  function allEntries() {
    const out = [];
    const seen = new Set();
    const push = (x, ctx, idp) => { const key = idp + x.id; if (seen.has(key)) return; seen.add(key); out.push({ x, ctx, id: idp + x.id, hay: normalize(`${x.name} ${x.desc}`) }); };
    detail.specs.forEach((s) => [...(s.wt ? [s.wt] : []), ...s.minor, ...s.major].forEach((m) => push(m, m.tier ? `${s.name} · ${t(`prof.tier${m.tier}`)}` : s.name, 't')));
    detail.weapons.forEach((w) => w.skills.forEach((s) => push(s, `${typeLabel(w.name)} · ${slotLabel(s.wslot)}`, 's')));
    detail.skills.forEach((s) => push(s, `${slotLabel(s.pslot)}${s.specialization ? ` · ${specName(s.specialization)}` : ''}`, 's'));
    detail.legends.forEach((lg) => [lg.swap, ...lg.skills].forEach((s) => push(s, lg.name, 's')));
    // skills de pet: a busca também acha pelo nome do pet
    pets.forEach((p) => p.skills.forEach((s) => { push(s, `${t('prof.tab.pets')} · ${p.name}`, 's'); const e = out.find((x) => x.id === `s${s.id}`); if (e) e.hay += ` ${normalize(p.name)}`; }));
    return out;
  }

  function searchHtml() {
    const words = normalize(state.q).split(/\s+/).filter(Boolean);
    const hits = allEntries().filter((e) => words.every((w) => e.hay.includes(w)));
    hits.sort((a, b) => (normalize(b.x.name).includes(words.join(' ')) ? 1 : 0) - (normalize(a.x.name).includes(words.join(' ')) ? 1 : 0));
    if (!hits.length) return `<p class="gw-empty">${esc(t('prof.searchNone'))}</p>`;
    return `<p class="prof-tier-hint">${esc(tCount('prof.searchCount', hits.length))}</p>
      <div class="sk-grid">${hits.slice(0, 60).map((e) => skillCard(e.x, { id: e.id, tags: [{ text: e.ctx }] })).join('')}</div>`;
  }

  // ------------------------------------------------------------ eventos
  picker.addEventListener('click', (e) => {
    const b = e.target.closest('[data-prof]');
    if (!b || b.dataset.prof === state.p) return;
    state.p = b.dataset.prof;
    state.spec = 0;
    state.w = '';
    state.q = '';
    if (state.tab === 'legends') state.tab = 'specs';
    renderPicker();
    openProf();
  });

  view.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.dataset.tab; renderView(); return; }
    const sp = e.target.closest('[data-spec]');
    if (sp) { state.spec = Number(sp.dataset.spec); renderBody(); return; }
    const wp = e.target.closest('[data-weapon]');
    if (wp) { state.w = wp.dataset.weapon; renderBody(); return; }
    const fl = e.target.closest('[data-filter]');
    if (fl) { state.filter = fl.dataset.filter; renderBody(); return; }
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      e.preventDefault();
      e.stopPropagation();
      const el = view.querySelector(`#${CSS.escape(jump.dataset.jump)}`);
      if (el) {
        view.querySelectorAll('.sk-card.is-target').forEach((x) => x.classList.remove('is-target'));
        el.classList.add('is-target');
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  });

  let qTimer = 0;
  view.addEventListener('input', (e) => {
    if (e.target.id !== 'prof-q') return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value.trim(); renderBody(); }, 150);
  });

  renderPicker();
  const focused = await openProf();
  return focused ? { keepScroll: true } : null;
}
