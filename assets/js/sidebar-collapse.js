// Barra lateral recolhível (mesmo arquivo nos 4 sites Fantasfor).
// Botão ‹ / › na borda da barra: recolhida, a barra vira uma coluna estreita só com os ícones das páginas
// (os mesmos da navegação rápida da página inicial) e o nome aparece num balão ao passar o mouse ou focar.
// A escolha fica salva no navegador. No celular (≤ 900px) o botão só esconde ou mostra o menu.
//
// initSidebarCollapse({ key, t, icon, useBg })
//   key   chave do localStorage (ex.: 'sm-sidebar-collapsed')
//   t     função de tradução do site (usa 'site.sbCollapse', 'site.sbExpand', 'nav.home', 'site.search')
//   icon  (página) => endereço do ícone, ou '' para usar o ícone de reserva abaixo
//   useBg false quando o menu já traz o ícone dentro do link (StreamFantas)

const svgUrl = (inner) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#d4d4d4" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`)}`;

// ícones de reserva para páginas que não têm cartão na página inicial
const FALLBACK = {
  home: svgUrl('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  comunidade: svgUrl('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>'),
  'tier-list': svgUrl('<rect x="3" y="4" width="4" height="4"/><path d="M10 6h11"/><rect x="3" y="10" width="4" height="4"/><path d="M10 12h8"/><rect x="3" y="16" width="4" height="4"/><path d="M10 18h5"/>'),
  servidores: svgUrl('<rect x="3" y="4" width="18" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>'),
  cozinha: svgUrl('<path d="M4 10h16v3a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z"/><path d="M2 10h20"/><path d="M9 7c0-1.2 1-1.3 1-2.5M14 7c0-1.2 1-1.3 1-2.5"/>'),
  sucatear: svgUrl('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  construcao: svgUrl('<rect x="3" y="5" width="18" height="14"/><path d="M3 10h18M3 15h18M9 5v5M15 10v5M9 15v4"/>'),
  comandos: svgUrl('<rect x="3" y="4" width="18" height="16"/><path d="M7 9l3 3-3 3"/><path d="M12 15h5"/>'),
  recursos: svgUrl('<path d="M7 3h10l4 6-9 12L3 9z"/><path d="M3 9h18"/><path d="M12 21L8.5 9 12 3l3.5 6z"/>'),
  pois: svgUrl('<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/>'),
  horda: svgUrl('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  comerciantes: svgUrl('<path d="M4 8h16l-1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
  default: svgUrl('<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>'),
};
const SEARCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';

const desktop = () => window.matchMedia('(min-width: 901px)').matches;

export function initSidebarCollapse({ key, t, icon = () => '', useBg = true }) {
  const root = document.documentElement;
  const sidebar = document.querySelector('#site-sidebar');
  if (!sidebar || root.dataset.sbReady) return;
  root.dataset.sbReady = '1';

  const tr = (k, fb) => { try { const v = t(k); return v && v !== k ? v : fb; } catch (e) { return fb; } };
  const read = () => { try { return localStorage.getItem(key) === '1'; } catch (e) { return false; } };
  const save = (on) => { try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) { /* navegador sem localStorage */ } };

  // botão na borda da barra (fora dela: a barra corta o que passa da borda)
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sb-toggle';
  btn.setAttribute('aria-controls', 'site-sidebar');
  btn.innerHTML = '<span class="sb-toggle-ico" aria-hidden="true">‹</span>';
  sidebar.insertAdjacentElement('afterend', btn);

  // balão com o nome da página (barra recolhida)
  const tip = document.createElement('div');
  tip.className = 'sb-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;
  document.body.appendChild(tip);

  const collapsed = () => root.classList.contains('sb-collapsed');
  const label = () => {
    const on = collapsed();
    const txt = on ? tr('site.sbExpand', 'Expandir a barra lateral') : tr('site.sbCollapse', 'Recolher a barra lateral');
    btn.setAttribute('aria-expanded', String(!on));
    btn.setAttribute('aria-label', txt);
    btn.title = txt;
    const s = sidebar.querySelector('.sb-search-btn');
    if (s) { const l = tr('site.search', 'Buscar').replace(/[.…]+$/, ''); s.setAttribute('aria-label', l); }
  };
  const set = (on, { persist = true } = {}) => {
    root.classList.toggle('sb-collapsed', on);
    if (persist) save(on);
    hideTip();
    label();
  };

  // sem animação ao abrir a página já recolhida
  root.classList.add('sb-noanim');
  set(read(), { persist: false });
  setTimeout(() => root.classList.remove('sb-noanim'), 350);

  btn.addEventListener('click', () => set(!collapsed()));

  // ícone de cada link (uma variável CSS no próprio link: sobrevive à troca de idioma)
  const decorate = () => {
    if (useBg) {
      sidebar.querySelectorAll('a.nav-link[data-page]').forEach((a) => {
        if (a.style.getPropertyValue('--nav-ico')) return;
        const p = a.dataset.page;
        const own = icon(p);
        // endereço completo: dentro de var() o navegador resolveria o caminho a partir da pasta do CSS
        const url = own ? new URL(own, document.baseURI).href : (FALLBACK[p] || FALLBACK.default);
        a.style.setProperty('--nav-ico', `url("${url}")`);
      });
    }
    const brand = sidebar.querySelector('.sidebar-brand-text');
    if (brand && !brand.querySelector('.site-logo-mini')) {
      brand.insertAdjacentHTML('beforeend', '<img class="site-logo-mini" src="assets/img/favicon-192.png" alt="" width="40" height="40">');
    }
    const search = sidebar.querySelector('.sidebar-search');
    const wrap = sidebar.querySelector('.sidebar-search-wrapper');
    if (search && wrap && !sidebar.querySelector('.sb-search-btn')) {
      wrap.insertAdjacentHTML('beforebegin', `<button type="button" class="sb-search-btn">${SEARCH_SVG}</button>`);
      label();
    }
  };
  decorate();
  new MutationObserver(decorate).observe(sidebar, { childList: true, subtree: true });

  // lupa: abre a barra e põe o cursor na busca
  sidebar.addEventListener('click', (e) => {
    if (!e.target.closest('.sb-search-btn')) return;
    set(false);
    setTimeout(() => sidebar.querySelector('.sidebar-search')?.focus(), 60);
  });

  // ------------------------------------------------------------------ balão
  function nameOf(el) {
    if (el.matches('.sidebar-brand-text')) return tr('nav.home', 'Página inicial');
    if (el.matches('.sb-search-btn')) return el.getAttribute('aria-label') || '';
    const lbl = el.querySelector('.nav-label');
    return (lbl ? lbl.textContent : el.textContent).replace(/\s+/g, ' ').trim();
  }
  function showTip(el) {
    if (!collapsed() || !desktop()) return;
    const name = nameOf(el);
    if (!name) return;
    tip.textContent = name;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const left = 74; // 64px da barra recolhida + 10 (não mede a barra: ela pode estar no meio da animação)
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.round(r.top + r.height / 2 - tip.offsetHeight / 2)}px`;
  }
  function hideTip() { tip.hidden = true; }
  const target = (e) => e.target.closest?.('a.nav-link, .sb-search-btn, .sidebar-brand-text');
  sidebar.addEventListener('mouseover', (e) => { const el = target(e); if (el) showTip(el); });
  sidebar.addEventListener('mouseout', (e) => { const el = target(e); if (el && !el.contains(e.relatedTarget)) hideTip(); });
  sidebar.addEventListener('focusin', (e) => { const el = target(e); if (el) showTip(el); else hideTip(); });
  sidebar.addEventListener('focusout', hideTip);
  sidebar.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('resize', hideTip);
  window.addEventListener('hashchange', hideTip);
  window.addEventListener('langchange', () => setTimeout(label, 0));
  // outra aba mudou a escolha
  window.addEventListener('storage', (e) => { if (e.key === key) set(read(), { persist: false }); });
}
