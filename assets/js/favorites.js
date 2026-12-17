// Favoritos (igual às wikis de Soulmask e 7 Days to Die): estrela pequena dentro de cada botão da barra lateral;
// as páginas favoritas aparecem na categoria "Favoritos" no topo da barra lateral (só quando há pelo menos uma)
// e vêm primeiro na grade da página inicial, com borda dourada. Ficam salvas no navegador.
import { t } from './i18n.js?v=gw-c085c1bb';
import { esc } from './data.js?v=gw-c085c1bb';

export const FAV_KEY = 'gw2-favorites';
const MAX = 60;

// toda página da barra lateral aceita favorito, menos a inicial
const favable = (page) => !!page && page !== 'home' && !page.includes(':');

export function getFavs() {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    if (!Array.isArray(v)) return [];
    const list = v.filter((x) => typeof x === 'string' && x.length <= 200);

    return [...new Set(list)].slice(0, MAX);
  } catch (e) { return []; }
}

function setFavs(list) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(list.slice(0, MAX))); } catch (e) { /* ignora */ }
  window.dispatchEvent(new CustomEvent('favs-changed'));
}

export const isFav = (id) => getFavs().includes(id);

export function toggleFav(id) {
  const list = getFavs();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1); else list.unshift(id);
  setFavs(list);
  return i < 0;
}

// link original da página no menu (fora da categoria Favoritos)
const navLink = (page) => document.querySelector(`#site-sidebar nav > ul:not(#nav-fav-list) a.nav-link[data-page="${CSS.escape(page)}"]`);
export const pageLabel = (page) => {
  const a = navLink(page);
  return a?.dataset.i18n ? t(a.dataset.i18n) : (a?.textContent.trim() || page);
};
// só páginas que existem no menu (descarta favoritos de páginas removidas)
export const favPages = () => {
  const ready = !!document.querySelector('#site-sidebar nav a.nav-link[data-page]');
  return getFavs().filter((x) => favable(x) && (!ready || navLink(x)));
};

// ------------------------------------------------------------------ barra lateral
// estrela desenhada pelo CSS (::before), sem texto: não entra no nome da página (título, ordem alfabética)
function starHtml(page) {
  const on = isFav(page);
  const label = t(on ? 'fav.removePage' : 'fav.addPage', { n: pageLabel(page) });
  return `<span class="nav-fav${on ? ' is-on' : ''}" data-nav-fav="${esc(page)}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}"></span>`;
}

function addStars() {
  document.querySelectorAll('#site-sidebar a.nav-link[data-page]').forEach((a) => {
    const page = a.dataset.page;
    if (!favable(page)) return;
    a.querySelector('.nav-fav')?.remove();
    a.insertAdjacentHTML('beforeend', starHtml(page));
  });
}

function renderSection() {
  const nav = document.querySelector('#site-sidebar nav');
  if (!nav) return;
  let title = nav.querySelector('#nav-fav-title');
  let list = nav.querySelector('#nav-fav-list');
  if (!title) {
    nav.insertAdjacentHTML('afterbegin', '<div class="nav-section nav-fav-section" id="nav-fav-title"></div><ul class="nav-list" id="nav-fav-list" role="menu"></ul>');
    title = nav.querySelector('#nav-fav-title');
    list = nav.querySelector('#nav-fav-list');
  }
  const pages = favPages();
  const current = (location.hash || '#home').replace('#', '').split('?')[0] || 'home';
  title.textContent = t('fav.title');
  title.hidden = list.hidden = !pages.length;
  list.innerHTML = pages.map((p) => `<li><a class="nav-link${p === current ? ' active' : ''}" data-page="${esc(p)}" href="${esc(p)}.html">${esc(pageLabel(p))}</a></li>`).join('');
}

function renderSidebar() {
  renderSection();
  addStars();
}

// ------------------------------------------------------------------ grade da página inicial
// páginas favoritas primeiro (na ordem em que foram marcadas), com borda dourada; o resto mantém a ordem original
function orderHomeGrid() {
  const grid = document.querySelector('.home-quick-nav');
  if (!grid) return;
  const squares = [...grid.querySelectorAll('.home-nav-square')];
  squares.forEach((a, i) => { if (!a.dataset.homeOrder) a.dataset.homeOrder = String(i); });
  const favs = favPages();
  const pageOf = (a) => (a.getAttribute('href') || '').replace('#', '').split('?')[0];
  const rank = (a) => { const i = favs.indexOf(pageOf(a)); return i >= 0 ? i : favs.length + Number(a.dataset.homeOrder); };
  squares.sort((x, y) => rank(x) - rank(y)).forEach((a) => {
    a.classList.toggle('is-fav', favs.includes(pageOf(a)));
    grid.appendChild(a);
  });
}
export const initHomeFavGrid = () => orderHomeGrid();

export function initFavorites() {
  const sidebar = document.querySelector('#site-sidebar');
  if (sidebar && !sidebar.dataset.favReady) {
    sidebar.dataset.favReady = '1';
    // a estrela fica dentro do link: favorita sem abrir a página
    const toggle = (e) => {
      const s = e.target.closest('[data-nav-fav]');
      if (!s) return false;
      e.preventDefault();
      e.stopPropagation();
      toggleFav(s.dataset.navFav);
      requestAnimationFrame(() => sidebar.querySelector(`[data-nav-fav="${CSS.escape(s.dataset.navFav)}"]`)?.focus?.());
      return true;
    };
    sidebar.addEventListener('click', toggle, true);
    sidebar.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-nav-fav]')) toggle(e); }, true);
  }
  const update = () => { renderSidebar(); orderHomeGrid(); };
  window.addEventListener('favs-changed', update);
  // o idioma reescreve o texto dos links (e apaga as estrelas): redesenha depois
  window.addEventListener('langchange', () => setTimeout(update, 0));
  window.addEventListener('storage', (e) => { if (e.key === FAV_KEY) update(); });
  // a página atual muda: marca o link certo na categoria Favoritos
  window.addEventListener('hashchange', () => renderSidebar());
  renderSidebar();
}
