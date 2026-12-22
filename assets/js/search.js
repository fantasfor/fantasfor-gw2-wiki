// Busca geral da barra lateral: acha qualquer coisa do site (páginas, profissões, especializações, habilidades,
// traits, itens lendários). Índice: assets/data/search-index.json (tools/build_gw2_data.py),
// baixado só quando a pessoa começa a digitar. Tolerante: sem acento, aceita parte da palavra e pequenos erros
// de digitação (uma letra trocada, faltando, sobrando ou invertida). Resultados agrupados por tipo, com ícone.
import { t, getLang } from './i18n.js?v=gw-a5319827';
import { loadData, esc, normalize, iconUrl } from './data.js?v=gw-a5319827';

const PER_GROUP = 5;
// onde "Ver todos" leva para cada tipo (a busca da própria página)
const SEE_ALL = {
  legendary: (q) => `#itens?quick=armory&q=${q}`
};

let index = null;
let loading = null;

const toks = (s) => normalize(s || '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);

async function loadIndexOnce() {
  if (index) return index;
  if (!loading) {
    loading = loadData('search-index').then((d) => {
      const rows = d.e;
      index = rows.map((r) => {
        const base = r.length === 2 ? rows[r[1]] : r;   // receita aponta para o item
        const [, pt, en, icon] = base;
        const href = r.length === 2 ? `#bancada?item=${base[4].split('item=')[1]}` : r[4];
        const kw = r.length === 2 ? '' : r[5] || '';
        const names = `${pt} ${en || ''}`;
        return {
          type: d.types[r[0]], pt, en: en || pt, icon, href,
          name: toks(names), kw: toks(kw.replace(/([a-z])([A-Z])/g, '$1 $2')), full: normalize(names)
        };
      });
      return index;
    });
  }
  return loading;
}

// distância de edição (com troca de duas letras vizinhas), parando cedo se passar do limite
function dist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

function tokScore(qt, tok) {
  if (tok === qt) return 10;
  if (tok.startsWith(qt)) return 8;
  if (qt.length >= 3 && tok.includes(qt)) return 5;
  if (qt.length >= 4) {
    const max = qt.length >= 7 ? 2 : 1;
    // erro de digitação na palavra inteira ou no começo dela (quem ainda está digitando)
    if (dist(qt, tok, max) <= max) return max === 1 ? 4 : 3;
    if (tok.length > qt.length && dist(qt, tok.slice(0, qt.length), 1) <= 1) return 3;
  }
  return 0;
}

function score(e, qts, qfull) {
  let total = 0;
  for (const qt of qts) {
    let best = 0;
    for (const tk of e.name) { const s = tokScore(qt, tk); if (s > best) best = s; if (best === 10) break; }
    if (best < 8) for (const tk of e.kw) { const s = tokScore(qt, tk) * 0.6; if (s > best) best = s; }
    if (!best) return 0;
    total += best;
  }
  if (e.full.startsWith(qfull)) total += 6;
  else if (e.full.includes(qfull)) total += 3;
  if (e.type === 'page') total += 4;
  return total;
}

export function setupSidebarSearch() {
  const input = document.querySelector('.sidebar-search');
  const wrapper = document.querySelector('.sidebar-search-wrapper');
  if (!input || !wrapper || wrapper.dataset.searchReady === 'true') return;
  wrapper.dataset.searchReady = 'true';
  const results = document.createElement('div');
  results.className = 'sidebar-search-results';
  results.hidden = true;
  wrapper.appendChild(results);

  const clear = () => { results.innerHTML = ''; results.hidden = true; };
  let token = 0;

  async function render() {
    const raw = input.value.trim();
    const qfull = normalize(raw);
    const qts = toks(raw);
    if (qfull.length < 2 || !qts.length) { clear(); return; }
    const my = ++token;
    if (!index) { results.innerHTML = `<div class="sidebar-search-empty">${esc(t('site.loading'))}</div>`; results.hidden = false; }
    await loadIndexOnce();
    if (my !== token) return;
    const groups = new Map();
    for (const e of index) {
      const s = score(e, qts, qfull);
      if (!s) continue;
      if (!groups.has(e.type)) groups.set(e.type, []);
      groups.get(e.type).push({ e, s });
    }
    const en = getLang() === 'en';
    const ordered = [...groups.entries()].map(([type, list]) => {
      const nm = (x) => (en ? x.e.en : x.e.pt);
      list.sort((a, b) => b.s - a.s || nm(a).length - nm(b).length || nm(a).localeCompare(nm(b)));
      return { type, list, best: list[0].s };
    }).sort((a, b) => b.best - a.best);
    if (!ordered.length) {
      results.innerHTML = `<div class="sidebar-search-empty">${esc(t('site.noResults'))}</div>`;
      results.hidden = false;
      return;
    }
    const qEnc = encodeURIComponent(raw);
    results.innerHTML = ordered.map(({ type, list }) => `
      <div class="sidebar-search-group" role="group" aria-label="${esc(t(`search.type.${type}`))}">
        <div class="sidebar-search-group-title">${esc(t(`search.type.${type}`))} <small>${list.length}</small></div>
        ${list.slice(0, PER_GROUP).map(({ e }) => `<a class="sidebar-search-result" href="${esc(e.href)}">
          ${e.icon ? `<img src="${esc(iconUrl(e.icon))}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="sidebar-search-noicon" aria-hidden="true"></span>'}
          <strong>${esc(en ? e.en : e.pt)}</strong></a>`).join('')}
        ${list.length > PER_GROUP && SEE_ALL[type] ? `<a class="sidebar-search-more" href="${esc(SEE_ALL[type](qEnc))}">${esc(t('search.seeAll', { n: list.length }))}</a>` : ''}
      </div>`).join('');
    results.hidden = false;
  }

  function go(a) {
    const href = a.getAttribute('href');
    input.value = '';
    clear();
    if (location.hash === href) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = href;
  }

  input.addEventListener('input', render);
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; clear(); }
    if (e.key === 'Enter') { const a = results.querySelector('a'); if (a) { e.preventDefault(); go(a); } }
    if (e.key === 'ArrowDown') { const a = results.querySelector('a'); if (a) { e.preventDefault(); a.focus(); } }
  });
  results.addEventListener('keydown', (e) => {
    const links = [...results.querySelectorAll('a')];
    const i = links.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i >= 0) { e.preventDefault(); links[Math.min(i + 1, links.length - 1)].focus(); }
    if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); if (i === 0) input.focus(); else links[i - 1].focus(); }
    if (e.key === 'Escape') { input.focus(); clear(); }
  });
  results.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    go(a);
  });
  document.addEventListener('click', (e) => { if (!wrapper.contains(e.target)) clear(); });
}
