import { initUI } from './ui.js?v=gw-a5319827';
import { initHelpTips } from './help-tip.js?v=gw-a5319827';
import { t, getLang, setLang, applyI18n, locale } from './i18n.js?v=gw-a5319827';
import { loadData, esc, moreBlock } from './data.js?v=gw-a5319827';
import { trackPageView } from './analytics.js?v=gw-a5319827';
import { initFavorites, initHomeFavGrid } from './favorites.js?v=gw-a5319827';
import { setupSidebarSearch } from './search.js?v=gw-a5319827';
import { withVersion } from './site-version.js?v=gw-a5319827';
import { initSidebarCollapse } from './sidebar-collapse.js?v=gw-a5319827';

// ícone de cada página na barra recolhida: os mesmos da navegação rápida da página inicial
// (a página inicial usa o ícone de casa de sidebar-collapse.js)
const NAV_ICONS = {
  profissoes: 'profissoes', 'build-maker': 'build-maker', itens: 'lendarias', forja: 'forja', eventos: 'eventos',
  cofre: 'cofre', conquistas: 'conquistas', colecao: 'colecao', historia: 'historia', 'pvp-wvw': 'pvp-wvw',
  homestead: 'homestead', crafting: 'receitas', comerciantes: 'comerciantes', mapas: 'mapas', montarias: 'montarias',
  comandos: 'comandos', mercado: 'mercado', maestrias: 'maestrias', personagem: 'personagem'
};
const navIcon = (p) => (NAV_ICONS[p] ? `assets/img/home-icons/${NAV_ICONS[p]}.png?v=g1` : '');

// a ArenaNet exige que um site de fã se identifique como "fansite" no título da aba (Content Terms of Use II.4)
const SITE_NAME = 'Guild Wars 2 Fantasfor Wiki (fansite)';

// página -> função de inicialização (recebe o elemento raiz e os parâmetros da URL)
// módulos das páginas: cada um só é baixado quando a página abre
const pageModule = (path, name) => (...args) => import(path).then((m) => m[name](...args));
const page_initProfessionsPage = pageModule('./pages/professions.js?v=gw-a5319827', 'initProfessionsPage');
const page_initItemsPage = pageModule('./pages/items.js?v=gw-a5319827', 'initItemsPage');
const page_initForgePage = pageModule('./pages/forge.js?v=gw-a5319827', 'initForgePage');
const page_initEventsPage = pageModule('./pages/events.js?v=gw-a5319827', 'initEventsPage');
const page_initVaultPage = pageModule('./pages/vault.js?v=gw-a5319827', 'initVaultPage');
const page_initAchievementsPage = pageModule('./pages/achievements.js?v=gw-a5319827', 'initAchievementsPage');
const page_initBuildMakerPage = pageModule('./pages/buildmaker.js?v=gw-a5319827', 'initBuildMakerPage');
const page_initCollectionPage = pageModule('./pages/collection.js?v=gw-a5319827', 'initCollectionPage');
const page_initPvpWvwPage = pageModule('./pages/pvpwvw.js?v=gw-a5319827', 'initPvpWvwPage');
const page_initHomesteadPage = pageModule('./pages/homestead.js?v=gw-a5319827', 'initHomesteadPage');
const page_initHistoryPage = pageModule('./pages/history.js?v=gw-a5319827', 'initHistoryPage');
const page_initCraftingPage = pageModule('./pages/crafting-page.js?v=gw-a5319827', 'initCraftingPage');
const page_initVendorsPage = pageModule('./pages/vendors.js?v=gw-a5319827', 'initVendorsPage');
const page_initMapsPage = pageModule('./pages/maps.js?v=gw-a5319827', 'initMapsPage');
const page_initMountsPage = pageModule('./pages/mounts.js?v=gw-a5319827', 'initMountsPage');
const page_initCommandsPage = pageModule('./pages/commands.js?v=gw-a5319827', 'initCommandsPage');
const page_initTpPage = pageModule('./pages/tp.js?v=gw-a5319827', 'initTpPage');
const page_initMasteriesPage = pageModule('./pages/masteries.js?v=gw-a5319827', 'initMasteriesPage');
const page_initCharacterPage = pageModule('./pages/character.js?v=gw-a5319827', 'initCharacterPage');
const page_initReportPage = pageModule('./pages/report.js?v=gw-a5319827', 'initReportPage');

const PAGE_INIT = {
  profissoes: page_initProfessionsPage,
  itens: page_initItemsPage,
  forja: page_initForgePage,
  eventos: page_initEventsPage,
  cofre: page_initVaultPage,
  conquistas: page_initAchievementsPage,
  crafting: page_initCraftingPage,
  comerciantes: page_initVendorsPage,
  colecao: page_initCollectionPage,
  historia: page_initHistoryPage,
  'pvp-wvw': page_initPvpWvwPage,
  homestead: page_initHomesteadPage,
  'build-maker': page_initBuildMakerPage,
  mapas: page_initMapsPage,
  montarias: page_initMountsPage,
  comandos: page_initCommandsPage,
  mercado: page_initTpPage,
  maestrias: page_initMasteriesPage,
  personagem: page_initCharacterPage,
  reportar: page_initReportPage,
  home: (root) => { initHomeFavGrid(); return initHome(root); } // favoritas primeiro na grade
};

async function fetchHTML(path) {
  const r = await fetch(withVersion(path), { cache: 'no-store' });   // páginas e menu da mesma versão do main.js
  if (!r.ok) throw new Error('fetch failed');
  return await r.text();
}

// "#itens?item=XYZ" -> "itens" (o que vem depois do "?" são parâmetros da página)
function currentPageName() {
  return (location.hash || '#home').replace('#', '').split('?')[0] || 'home';
}

function hashParams() {
  return new URLSearchParams(location.hash.split('?')[1] || '');
}
window.getHashParams = hashParams;

// Páginas de entrada para o Google (mapa.html, itens.html... geradas por tools/build_seo.py):
// mostram a seção do nome do arquivo e o endereço volta para o formato do site (./#mapa).
function adoptLandingPage() {
  const file = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  if (location.hash || !file || file === 'index') return;
  history.replaceState(null, '', `./${location.search}#${file}`);
}
// título feito para o Google (tools/build_seo.py) da página por onde a pessoa entrou: fica nela
// (o index.html tem o título da página inicial; entrar por index.html#lendarias não usa esse título)
const LANDING = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
const SEO_TITLE = { page: !LANDING || LANDING === 'index' ? 'home' : LANDING, title: document.title };
adoptLandingPage();

// ------------------------------------------------------------------ busca global
// assets/js/search.js (índice assets/data/search-index.json, gerado por tools/build_search.py)

// ------------------------------------------------------------------ menu em ordem alfabética (no idioma atual)
function sortSidebar() {
  document.querySelectorAll('#site-sidebar .nav-list[data-sort="alpha"]').forEach((ul) => {
    [...ul.children]
      .sort((a, b) => a.textContent.trim().localeCompare(b.textContent.trim(), locale(), { sensitivity: 'base' }))
      .forEach((li) => ul.appendChild(li));
  });
}

// ------------------------------------------------------------------ rodapé (direitos autorais)
function renderFooter() {
  const f = document.querySelector('#site-footer');
  if (!f) return;
  const year = new Date().getFullYear();
  f.innerHTML = `
    <p class="site-footer-main">${esc(t('footer.copyright', { year }))}</p>
    <p>${esc(t('footer.rights'))}</p>
    <p>${esc(t('footer.data'))}</p>
    <p>${t('footer.wiki')}</p>
    <p class="site-footer-legal" lang="en">${esc(t('footer.game'))}</p>`;
}

// ------------------------------------------------------------------ idioma
function setupLangSwitch() {
  const update = () => document.querySelectorAll('.lang-switch-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  });
  document.querySelectorAll('.lang-switch-btn').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  update();
  window.addEventListener('langchange', () => {
    update();
    applyI18n(document.querySelector('#site-sidebar'));
    sortSidebar();
    renderFooter();
    updateDocumentTitle();
    loadPageFromHash({ keepScroll: true });
  });
}

function pageLabelTitle() {
  const link = document.querySelector(`a.nav-link[data-page="${currentPageName()}"]`);
  return link && currentPageName() !== 'home' ? `${link.textContent.trim()} — ${SITE_NAME}` : SITE_NAME;
}

function updateDocumentTitle() {
  if (currentPageName() === SEO_TITLE.page && SEO_TITLE.title && SEO_TITLE.title !== SITE_NAME) { document.title = SEO_TITLE.title; return; }
  document.title = pageLabelTitle();
}

// ------------------------------------------------------------------ troca de conteúdo
async function swapContent(html, token = loadToken) {
  const container = document.querySelector('#page-content');
  if (!container) return null;
  const oldView = container.querySelector('.view');
  if (oldView) {
    oldView.classList.add('view-exit');
    requestAnimationFrame(() => oldView.classList.add('view-exit-active'));
    await new Promise((res) => {
      const timeout = setTimeout(res, 300);
      oldView.addEventListener('transitionend', () => { clearTimeout(timeout); res(); }, { once: true });
    });
  }
  // se outra navegação começou enquanto a página antiga saía, deixa a mais nova desenhar a dela
  if (token !== loadToken) return null;
  container.innerHTML = `<div class="view view-enter">${html}</div>`;
  const view = container.querySelector('.view');
  applyI18n(view);
  requestAnimationFrame(() => view.classList.add('view-enter-active'));
  await new Promise((res) => {
    const timeout = setTimeout(res, 300);
    view.addEventListener('transitionend', () => { clearTimeout(timeout); res(); }, { once: true });
  });
  view.classList.remove('view-enter', 'view-enter-active');
  return view;
}

let loadToken = 0;
// páginas que foram juntadas: o endereço antigo abre a página nova já no filtro certo ({ antigo: [nova, parâmetro, valor] })
// a antiga aba Lendárias agora é a aba Itens com o atalho "Arsenal Lendário"
// "Receitas e crafting" virou "Crafting": a árvore (#receitas?tab=tree&item=X) vai para #crafting?item=X, a janela de
// um item (#receitas?item=X) para #itens?item=X, e a lista por disciplina (#receitas?d=weaponsmith&q=...) para a aba
// Itens já filtrada por disciplina
const ROUTE_ALIASES = {
  lendarias: ['itens', 'quick', 'armory'],
  receitas: (p) => {
    if (p.get('tab') === 'tree') return `crafting?${new URLSearchParams([...p].filter(([k]) => k === 'item' || k === 'qty'))}`;
    if (p.get('item')) return `itens?item=${encodeURIComponent(p.get('item'))}`;
    const q = new URLSearchParams();
    q.set('disc', (p.get('d') || 'weaponsmith').toLowerCase());
    if (p.get('q')) q.set('q', p.get('q'));
    if (p.get('rar')) q.set('rar', p.get('rar'));
    return `itens?${q}`;
  }
};
function applyRouteAlias() {
  const a = ROUTE_ALIASES[currentPageName()];
  if (!a) return;
  const p = hashParams();
  if (typeof a === 'function') { history.replaceState(null, '', `#${a(p).replace(/\?$/, '')}`); return; }
  p.set(a[1], a[2]);
  history.replaceState(null, '', `#${a[0]}?${p}`);
}

async function loadPageFromHash(opts = {}) {
  const token = ++loadToken;
  applyRouteAlias();
  let page = currentPageName();
  document.querySelectorAll('a.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === page));
  let view;
  try {
    view = await swapContent(await fetchHTML(`pages/${page}.html`), token);
  } catch (e) {
    console.warn('page load failed, loading home', e);
    page = 'home';
    view = await swapContent(await fetchHTML('pages/home.html'), token);
    document.querySelectorAll('a.nav-link').forEach((n) => n.classList.toggle('active', n.dataset.page === 'home'));
    history.replaceState(null, '', '#home');
  }
  if (token !== loadToken || !view) return;
  updateDocumentTitle();
  trackPageView(page, pageLabelTitle());
  const init = PAGE_INIT[page];
  let res = null;
  if (init) {
    const root = view.firstElementChild || view;
    try {
      res = await init(root, hashParams());
    } catch (e) {
      console.error('init', page, e);
    }
  }
  // a página pode pedir para não voltar ao topo (ex.: abriu já rolando até um item buscado)
  if (!opts.keepScroll && !res?.keepScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}

window.addEventListener('hashchange', () => loadPageFromHash());

document.body.addEventListener('click', (ev) => {
  if (ev.defaultPrevented) return; // outro código já cuidou do clique (ex.: resultado da busca)
  if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; // nova aba: segue o link normal
  const anchor = ev.target.closest('a[href^="#"], a.nav-link[data-page]');
  if (!anchor) return;
  const href = anchor.getAttribute('href') || '';
  if (href === '#') return;
  ev.preventDefault();
  const target = anchor.dataset.page ? `#${anchor.dataset.page}` : href;
  if (location.hash === target) loadPageFromHash(); else location.hash = target;
});

// ------------------------------------------------------------------ home: feeds, números e notas
const stripEmoji = (s) => String(s || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim();
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(locale()) : '');

// o feed passa por um serviço de terceiros (rss2json): link e imagem só se forem https://
// (um "javascript:..." vindo de um serviço invadido rodaria código no site ao clicar)
const httpsOnly = (u) => (/^https:\/\/[^\s<>"']+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

function createFeedItem(item) {
  item = { ...item, thumbnail: httpsOnly(item.thumbnail), url: httpsOnly(item.url) || STEAM_APP };
  const li = document.createElement('li');
  li.className = 'home-feed-item';
  const title = stripEmoji(item.title);
  li.innerHTML = `
    ${item.thumbnail
      ? `<img class="home-feed-item-thumb" src="${esc(item.thumbnail)}" alt="${esc(title)}">`
      : `<img class="home-feed-item-icon" src="${esc(item.icon)}" alt="">`}
    <div class="home-feed-item-body">
      <h3 class="home-feed-item-title">${esc(title)}</h3>
      <span class="home-feed-item-date">${esc(item.date)}</span>
    </div>
    <a class="home-feed-item-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.buttonText)}</a>`;
  return li;
}

async function fetchRss2JsonFeed(feedUrl) {
  const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`);
  if (!res.ok) throw new Error('rss2json failed');
  const data = await res.json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) throw new Error('rss2json invalid');
  return data.items;
}

// Guild Wars 2 na Steam (app 1284210): as notícias oficiais também saem lá
const STEAM_APP = 'https://store.steampowered.com/app/1284210/';
async function fetchSteamFeed() {
  const base = { icon: 'assets/img/nav-hexagon.svg', buttonText: t('home.seeNews') };
  try {
    const items = await fetchRss2JsonFeed('https://store.steampowered.com/feeds/news/app/1284210/');
    if (!items.length) throw new Error('empty');
    return items.slice(0, 3).map((item) => ({
      ...base,
      thumbnail: item.thumbnail || item.enclosure?.link || '',
      title: item.title || t('home.noTitle'),
      date: fmtDate(item.pubDate),
      url: item.link || STEAM_APP
    }));
  } catch (e) {
    console.warn('fetchSteamFeed', e);
    return [{ ...base, title: t('home.steamFail'), date: '', url: STEAM_APP, buttonText: t('home.seeSteam') }];
  }
}

const CHANNEL = 'https://www.youtube.com/@GDMFantasfor';
async function fetchYouTubeFeed() {
  const base = { icon: 'assets/img/nav-hexagon.svg', buttonText: t('home.seeVideo') };
  try {
    const items = await fetchRss2JsonFeed('https://www.youtube.com/feeds/videos.xml?channel_id=UCUNx7vQ1iTmU_YIvCsApGPw');
    if (!items.length) throw new Error('empty');
    return items.slice(0, 4).map((item) => {
      let id = '';
      try { id = new URL(item.link).searchParams.get('v') || ''; } catch (e) { /* link inválido */ }
      return { ...base, thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '', title: item.title || t('home.noTitle'), date: fmtDate(item.pubDate), url: item.link || CHANNEL };
    });
  } catch (e) {
    console.warn('fetchYouTubeFeed', e);
    return [{ ...base, title: t('home.youtubeFail'), date: '', url: CHANNEL, buttonText: t('home.seeChannel') }];
  }
}

async function renderHomeFeeds(root) {
  const steam = root.querySelector('#game-feed');
  const yt = root.querySelector('#youtube-feed');
  if (!steam || !yt) return;
  steam.innerHTML = `<li class="home-feed-loading">${esc(t('home.loadingSteam'))}</li>`;
  yt.innerHTML = `<li class="home-feed-loading">${esc(t('home.loadingYoutube'))}</li>`;
  const [s, y] = await Promise.all([fetchSteamFeed(), fetchYouTubeFeed()]);
  steam.innerHTML = '';
  s.forEach((item) => steam.appendChild(createFeedItem(item)));
  yt.innerHTML = '';
  y.forEach((item) => yt.appendChild(createFeedItem(item)));
}

async function renderHomeStats(root) {
  const el = root.querySelector('#home-stats');
  if (!el) return;
  try {
    // stats.json (tools/build_gw2_data.py): só as contagens e a build do jogo; os eventos vêm da agenda (events.json):
    // cada evento ou world boss com waypoint conta uma vez (o mesmo número da camada "Bosses e eventos" do mapa)
    const [s, ev] = await Promise.all([loadData('stats'), loadData('events').catch(() => null)]);
    const date = s.generated ? new Date(`${s.generated}T12:00:00`).toLocaleDateString(locale()) : '';
    const events = new Set((ev?.groups || []).flatMap((g) => Object.values(g.segs || {}).filter((x) => x.wp).map((x) => x.name))).size;
    const counts = { items: s.items, recipes: s.recipes, forge: s.forge, vendors: s.vendors, chests: s.chests, events, achievements: s.achievements };
    el.textContent = Object.entries(counts).filter(([, n]) => n > 0)
      .map(([k, n]) => t(`home.st.${k}`, { n: Number(n).toLocaleString(locale()) })).join(' · ');
    // versão do jogo dos dados + checagem ao vivo da build atual (GET /v2/build da API oficial)
    let gv = root.querySelector('.home-game-version');
    if (!gv) { gv = document.createElement('p'); gv.className = 'home-game-version'; el.insertAdjacentElement('afterend', gv); }
    const notes = `<a href="https://en-forum.guildwars2.com/forum/6-game-release-notes/" target="_blank" rel="noopener noreferrer">${esc(t('home.gvNotes'))} ›</a>`;
    gv.innerHTML = `<span class="gv-tag">${esc(t('home.statsBuild', { build: s.build, date }))}</span><span class="gv-live"></span>${notes}`;
    fetch('https://api.guildwars2.com/v2/build', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((b) => {
      const live = gv.querySelector('.gv-live');
      if (!b || !b.id || !live) return;
      const ok = Number(b.id) <= Number(s.build);
      live.className = `gv-live ${ok ? 'is-ok' : 'is-old'}`;
      live.textContent = t(ok ? 'home.gvUpToDate' : 'home.gvNewer', { build: b.id });
    }).catch(() => {});
  } catch (e) { el.textContent = ''; }
}

// notas de atualização do site: assets/data/updates.json (pt/en), mais nova primeiro
async function renderHomeUpdates(root) {
  const list = root.querySelector('#home-updates-list');
  if (!list) return;
  try {
    const updates = await loadData('updates');
    if (!updates.length) {
      list.innerHTML = `<article class="home-update-card"><h3>${esc(t('home.notesNone'))}</h3></article>`;
      return;
    }
    const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
    const version = (u) => {
      const notes = u[getLang()] || u.pt || {};
      const groups = Array.isArray(notes) ? [['', notes]] : ['added', 'changed', 'fixed'].map((k) => [k, notes[k] || []]);
      return `
          <div class="home-update-version">
            <strong class="home-update-head">[${esc(u.version)}]${u.date ? ` - ${esc(shortDate(u.date))}` : ''}</strong>
            ${groups.filter(([, l]) => l.length).map(([k, l]) => `
              ${k ? `<h4 class="home-update-kind">${esc(t(`home.notes.${k}`))}</h4>` : ''}
              <ul>${l.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`).join('')}
          </div>`;
    };
    // só a versão mais nova à vista; as anteriores ficam em "Mostrar mais"
    const older = updates.slice(1);
    list.innerHTML = `
      <article class="home-update-card">
        <h3>${esc(t('home.notesTitle'))}</h3>
        ${version(updates[0])}
        ${older.length ? moreBlock(older.map(version).join('')) : ''}
      </article>`;
  } catch (error) {
    console.warn('renderHomeUpdates', error);
    list.innerHTML = `<article class="home-update-card"><h3>${esc(t('home.notesError'))}</h3></article>`;
  }
}

function initHome(root) {
  renderHomeStats(root);
  renderHomeUpdates(root);
  renderHomeFeeds(root);
}

// ------------------------------------------------------------------ início
async function init() {
  initSidebarCollapse({ key: 'gw2-sidebar-collapsed', t, icon: navIcon }); // botão de recolher a barra lateral
  const sidebarTarget = document.querySelector('#site-sidebar');
  if (sidebarTarget) {
    try {
      sidebarTarget.innerHTML = await fetchHTML('components/sidebar.html');
      applyI18n(sidebarTarget);
    } catch (error) {
      console.error('Failed to load sidebar', error);
    }
  }
  sortSidebar();
  renderFooter();
  initUI();
  initHelpTips(); // "?" de ajuda: balão no hover, no foco e ao tocar
  setupLangSwitch();
  setupSidebarSearch();
  initFavorites(); // estrela nos botões da barra lateral + categoria Favoritos
  await loadPageFromHash();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
