// Montarias (#montarias): mesmo formato da página "Domesticáveis e montarias" da wiki do Soulmask —
// lista à esquerda e a ficha da montaria à direita (resumo, habilidades, maestrias e skins).
// Dados: assets/data/mounts.json (nome, ícone, skins) e assets/data/masteries.json (trilhas de maestria de cada
// montaria), de tools/build_gw2_pages.py. As habilidades de montaria não estão na API (/v2/skills): o texto delas
// é nosso (i18n mount.<id>.sk); se um dia vierem na API, aparecem sozinhas embaixo.
// Endereço: #montarias?m=griffon
import { t, tCount } from '../i18n.js?v=gw-2c017605';
import { loadData, esc, normalize, gwIcon, skillCard } from '../data.js?v=gw-2c017605';
import { copyLinkButton } from '../share.js?v=gw-2c017605';
import { levelHtml, trackTotals } from './masteries.js?v=gw-2c017605';

const SLOT_ORDER = ['Weapon_1', 'Weapon_2', 'Weapon_3', 'Weapon_4', 'Weapon_5', 'Elite', 'Utility_1', 'Utility_2', 'Utility_3', 'Heal'];
// de onde vem cada montaria (selo da lista)
const ORIGIN = { raptor: 'pof', springer: 'pof', skimmer: 'pof', jackal: 'pof', griffon: 'pof', roller_beetle: 'lw4',
  warclaw: 'wvw', skyscale: 'lw4', turtle: 'eod' };
const SEATS = { turtle: 2 };

const SVG = {
  seats: '<circle cx="8" cy="7" r="2.5"/><circle cx="16" cy="7" r="2.5"/><path d="M3.5 19c0-3 2-5 4.5-5s4.5 2 4.5 5M11.5 19c0-3 2-5 4.5-5s4.5 2 4.5 5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z"/>',
  skin: '<path d="M4 7l4-3h8l4 3-3 3v10H7V10L4 7z"/>',
  bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6l1-8z"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z"/><path d="M9 4v14M15 6v14"/>'
};
const icon = (k) => `<svg class="tame-ico" viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;

export async function initMountsPage(root, params) {
  const search = root.querySelector('#mount-search');
  const count = root.querySelector('#mount-count');
  const listEl = root.querySelector('#mount-list');
  const pickEl = root.querySelector('#mount-pick');
  const panel = root.querySelector('#mount-panel');
  let mounts;
  let mast = { mounts: {}, m: [] };
  try {
    [mounts, mast] = await Promise.all([loadData('mounts'), loadData('masteries').catch(() => mast)]);
  } catch (e) {
    panel.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const trackById = new Map(mast.m.map((m) => [m.id, m]));
  const tracksOf = (m) => (mast.mounts[m.id] || []).map((id) => trackById.get(id)).filter(Boolean);
  let current = mounts.some((m) => m.id === params.get('m')) ? params.get('m') : mounts[0]?.id;
  if (params.get('q')) search.value = params.get('q');

  const badge = (m) => `<span class="tame-cat tame-origin-${ORIGIN[m.id] || 'other'}">${esc(t(`mount.origin.${ORIGIN[m.id] || 'other'}`))}</span>`;

  // tópicos recolhidos ("Mostrar mais"); lembra os que a pessoa abriu
  const opened = new Set();
  function topic(m, key, title, body, forceOpen = false) {
    const id = `${m.id}:${key}`;
    return `<details class="boss-more tame-topic" data-topic="${esc(id)}"${opened.has(id) || forceOpen ? ' open' : ''}>
      <summary><strong>${esc(title)}</strong><span class="boss-more-on">${esc(t('common.more'))}</span><span class="boss-more-off">${esc(t('common.less'))}</span></summary>
      <div class="tame-topic-body">${body}</div>
    </details>`;
  }
  panel.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.classList?.contains('tame-topic')) return;
    if (d.open) opened.add(d.dataset.topic); else opened.delete(d.dataset.topic);
  }, true);

  function skillsHtml(m) {
    const ours = t(`mount.${m.id}.sk`);
    const lines = ours && ours !== `mount.${m.id}.sk` ? ours.split('|') : [];
    const api = [...m.skills].sort((a, b) => SLOT_ORDER.indexOf(a.mslot) - SLOT_ORDER.indexOf(b.mslot));
    if (!lines.length && !api.length) return '';
    return `<section class="tame-block">
        <h3>${icon('bolt')}${esc(t('mount.skills'))}</h3>
        ${lines.length ? `<ul class="mount-sk">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
        ${api.length ? `<div class="mounts-skills">${api.map((s) => skillCard(s, { tags: [{ text: t(`mount.slot.${s.mslot}`) }] })).join('')}</div>` : ''}
        <p class="tame-note">${esc(t('mount.skillsNote'))}</p>
      </section>`;
  }

  function masteriesHtml(m) {
    const tracks = tracksOf(m);
    if (!tracks.length) return '';
    return `<section class="tame-block">
        <h3>${icon('star')}${esc(t('mount.masteries'))}</h3>
        ${tracks.map((tr) => `<div class="mount-track">
          <p class="tame-sub"><strong>${esc(tr.name)}</strong> · ${esc(tCount('mast.levels', tr.levels.length))} · ${esc(tCount('mast.pts', trackTotals(tr).pts))}
            · <a href="#maestrias?r=${esc(tr.region)}&m=${tr.id}">${esc(t('mount.seeMastery'))}</a></p>
          <ol class="mast-levels">${tr.levels.map((lv, i) => levelHtml(lv, i + 1)).join('')}</ol>
        </div>`).join('')}
      </section>`;
  }

  function panelHtml(m, q) {
    const tracks = tracksOf(m);
    const levels = tracks.reduce((s, tr) => s + tr.levels.length, 0);
    const skinHit = q && m.skins.some(([n]) => normalize(n).includes(q));
    const skins = m.skins.filter(([n]) => !skinHit || normalize(n).includes(q));
    const box = (k, label, value) => `<div class="tame-box">${icon(k)}<span>${esc(label)}</span><strong>${value}</strong></div>`;
    return `
      <header class="tame-panel-head">
        ${gwIcon(m.icon, 'tame-photo', m.name, 120)}
        <div>
          <h2>${esc(m.name)}</h2>
          <div class="tame-cats">${badge(m)}</div>
          <p class="tame-desc">${esc(t(`mount.${m.id}.what`))}</p>
          <p class="tame-sub">${esc(t('mount.from'))}: ${esc(t(`mount.${m.id}.from`))}</p>
        </div>
      </header>
      <section class="tame-block">
        <div class="tame-boxes">
          ${box('seats', t('mount.seats'), esc(SEATS[m.id] || 1))}
          ${box('star', t('mount.masteryLevels'), esc(levels || '—'))}
          ${box('skin', t('mount.skinsBox'), esc(m.skins.length))}
          ${box('map', t('mount.where'), `<span class="tame-box-text">${esc(t(m.id === 'warclaw' ? 'mount.whereWvw' : 'mount.whereOpen'))}</span>`)}
        </div>
      </section>
      ${skillsHtml(m)}
      ${masteriesHtml(m)}
      ${m.skins.length ? topic(m, 'skins', skinHit ? tCount('mount.skinsFound', skins.length) : tCount('mount.skins', m.skins.length),
    `<ul class="mounts-skins">${skins.map(([name, ic]) => `<li>${gwIcon(ic, 'mounts-skin-icon', '', 64)}<span>${esc(name)}</span></li>`).join('')}</ul>`, skinHit) : ''}
      <footer class="mount-foot">${copyLinkButton(`#montarias?m=${m.id}`)}</footer>`;
  }

  let shown = [];
  function renderPanel() {
    const q = normalize(search.value.trim());
    const m = shown.find((x) => x.id === current);
    panel.innerHTML = m ? panelHtml(m, q) : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
    listEl.querySelectorAll('[data-mount]').forEach((b) => {
      const on = b.dataset.mount === current;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    });
    pickEl.value = current || '';
  }

  function render() {
    const q = normalize(search.value.trim());
    shown = mounts.filter((m) => !q || normalize(`${m.name} ${t(`mount.${m.id}.what`)}`).includes(q) || m.skins.some(([n]) => normalize(n).includes(q)));
    count.textContent = tCount('mount.count', shown.length);
    if (!shown.some((m) => m.id === current)) current = shown[0]?.id || null;
    listEl.innerHTML = shown.map((m) => `<li><button type="button" class="tame-item" role="option" data-mount="${esc(m.id)}">
        ${gwIcon(m.icon, '', '', 48)}
        <span class="tame-item-text"><span class="tame-item-name">${esc(m.name)}</span><span class="tame-cats">${badge(m)}</span></span>
      </button></li>`).join('');
    pickEl.innerHTML = shown.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    renderPanel();
  }

  function choose(id) {
    if (!id || id === current) return;
    current = id;
    history.replaceState(null, '', `#montarias?m=${encodeURIComponent(id)}`);
    renderPanel();
    if (window.matchMedia('(max-width: 760px)').matches) panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  search.addEventListener('input', render);
  listEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mount]');
    if (b) choose(b.dataset.mount);
  });
  pickEl.addEventListener('change', () => choose(pickEl.value));
  render();
  if (params.get('m')) { root.querySelector('.tame-layout').scrollIntoView({ block: 'start' }); return { keepScroll: true }; }
  return null;
}
