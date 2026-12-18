// Maestrias (#maestrias): as trilhas de maestria de cada região (expansão), com os níveis, o que cada um libera
// e o custo em pontos de maestria e experiência.
// Dados: assets/data/masteries.json (tools/build_gw2_pages.py build_masteries, de /v2/masteries).
// Endereço: #maestrias?r=Desert&m=14
import { t, tCount } from '../i18n.js?v=gw-b2680aed';
import { loadData, esc, normalize, fmtNum, gwIcon, iconUrl } from '../data.js?v=gw-b2680aed';
import { copyLinkButton } from '../share.js?v=gw-b2680aed';

export const REGIONS = ['Tyria', 'Maguuma', 'Desert', 'Tundra', 'Jade', 'Sky', 'Wild', 'Magic'];
export const regionLabel = (r) => (t(`mast.region.${r}`) === `mast.region.${r}` ? r : t(`mast.region.${r}`));

// um nível de maestria: ícone, nome, o que faz e quanto custa
export function levelHtml(lv, n) {
  return `<li class="mast-level">
      ${gwIcon(lv.icon, 'mast-level-icon', '', 44)}
      <div class="mast-level-text">
        <strong><span class="mast-level-n">${n}</span>${esc(lv.name)}</strong>
        ${lv.desc ? `<p>${esc(lv.desc)}</p>` : ''}
        ${lv.instr ? `<p class="mast-instr">${esc(lv.instr)}</p>` : ''}
      </div>
      <div class="mast-cost">
        <span class="mast-pts" title="${esc(t('mast.points'))}">${esc(tCount('mast.pts', lv.pts))}</span>
        <small>${esc(t('mast.xp', { n: fmtNum(lv.xp, 0) }))}</small>
      </div>
    </li>`;
}

export function trackTotals(m) {
  return {
    pts: m.levels.reduce((s, l) => s + (l.pts || 0), 0),
    xp: m.levels.reduce((s, l) => s + (l.xp || 0), 0)
  };
}

export async function initMasteriesPage(root, params) {
  const tabs = root.querySelector('#mast-tabs');
  const search = root.querySelector('#mast-search');
  const count = root.querySelector('#mast-count');
  const list = root.querySelector('#mast-list');
  let data;
  try {
    data = await loadData('masteries');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const tracks = data.m;
  const regions = REGIONS.filter((r) => tracks.some((m) => m.region === r))
    .concat([...new Set(tracks.map((m) => m.region))].filter((r) => !REGIONS.includes(r)));
  const focus = Number(params.get('m')) || null;
  let region = regions.includes(params.get('r')) ? params.get('r') : (tracks.find((m) => m.id === focus)?.region || regions[0]);
  if (params.get('q')) search.value = params.get('q');

  tabs.innerHTML = regions.map((r) => `<button type="button" class="gp-tab" role="tab" data-region="${esc(r)}">${esc(regionLabel(r))}</button>`).join('');

  const hay = (m) => normalize([m.name, m.req, ...m.levels.flatMap((l) => [l.name, l.desc, l.instr])].join(' '));

  function card(m) {
    const tot = trackTotals(m);
    const hash = `#maestrias?r=${m.region}&m=${m.id}`;
    const bg = m.bg ? ` style="--mast-bg:url('${esc(iconUrl(m.bg))}')"` : '';
    return `<article class="gp-card mast-card${m.id === focus ? ' is-target' : ''}" id="mast-${m.id}">
        <header class="mast-head"${bg}>
          <div class="gp-title">
            <h2>${esc(m.name)}</h2>
            <span class="gp-sub">${esc(regionLabel(m.region))} · ${esc(tCount('mast.levels', m.levels.length))} · ${esc(tCount('mast.pts', tot.pts))}</span>
          </div>
        </header>
        ${m.req ? `<p class="gp-note mast-req"><strong>${esc(t('mast.unlock'))}</strong> ${esc(m.req)}</p>` : ''}
        <ol class="mast-levels">${m.levels.map((lv, i) => levelHtml(lv, i + 1)).join('')}</ol>
        <footer><span class="gp-note">${esc(t('mast.totalXp', { n: fmtNum(tot.xp, 0) }))}</span>${copyLinkButton(hash)}</footer>
      </article>`;
  }

  function render() {
    const q = normalize(search.value.trim());
    tabs.querySelectorAll('[data-region]').forEach((b) => {
      const on = !q && b.dataset.region === region;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    // com busca, procura em todas as regiões
    const shown = tracks.filter((m) => (q ? hay(m).includes(q) : m.region === region))
      .sort((a, b) => REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region) || a.order - b.order);
    count.textContent = tCount('mast.count', shown.length);
    list.innerHTML = shown.length ? shown.map(card).join('') : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
  }

  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-region]');
    if (!b) return;
    region = b.dataset.region;
    search.value = '';
    history.replaceState(null, '', `#maestrias?r=${region}`);
    render();
  });
  search.addEventListener('input', render);
  render();

  if (focus) {
    const el = list.querySelector(`#mast-${focus}`);
    if (el) { el.scrollIntoView({ block: 'start' }); return { keepScroll: true }; }
  }
  return null;
}
