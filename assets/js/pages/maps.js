// Mapa interativo (#mapas): o mapa oficial de Tyria (blocos de tiles.guildwars2.com, com zoom pelo Leaflet, igual ao
// Mapa interativo da wiki do Soulmask) com waypoints, pontos de interesse, vistas, corações, desafios de herói,
// pontos de maestria e os world bosses e metaeventos (pelo waypoint de cada um).
// Dados: assets/data/map/points.json (tools/build_gw2_pages.py build_maps: posição = pixel no zoom 7 dos blocos),
//        assets/data/events.json (horários) e assets/data/map/links.json (conquistas ligadas a cada evento).
//        assets/data/vend/index.json (camada Comerciantes: centro da área de cada mercador, tools/build_gw2_vendors.py).
// Endereço: #mapas?m=15 (abre o mapa) · #mapas?wp=[&BPoAAAA=] (vai até o waypoint) · #mapas?ev=Tequatl the Sunless
//           #mapas?vend=Nome do mercador&i=0 (vai até o lugar i do mercador, com marcador)
import { t, getLang, locale } from '../i18n.js?v=gw-ff24d089';
import { loadData, esc, normalize, chatButton, fmtNum } from '../data.js?v=gw-ff24d089';
import { copyLinkButton } from '../share.js?v=gw-ff24d089';
import { occurrences } from './events.js?v=gw-ff24d089';

const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
const TILES = 'https://tiles{s}.guildwars2.com/1/1/{z}/{x}/{y}.jpg';
const NATIVE = 7;                 // zoom em que 1 unidade da API = 1 pixel dos blocos
const DIMS = [81920, 114688];     // tamanho do continente de Tyria (continents/1)

// camadas: cor do marcador e raio (px)
export const LAYERS = {
  ev: { color: '#e2463f', r: 9 },
  wp: { color: '#4fa3ff', r: 5 },
  poi: { color: '#f2efe8', r: 4 },
  vista: { color: '#c77dff', r: 5 },
  heart: { color: '#f2c94c', r: 5 },
  hc: { color: '#39d98a', r: 5 },
  mastery: { color: '#ff7ab6', r: 5 },
  vend: { color: '#ff9f1c', r: 6 },
  labels: { color: '#f08a84', r: 0 }
};
// ícones oficiais do mapa (assets/data/map/icons.json, gerado de /v2/files por tools/build_gw2_map_icons.py)
const RENDER = 'https://render.guildwars2.com/file/';
// tamanho do ícone na tela por zoom: pequeno de longe, legível de perto
const ICON_PX = (z) => (z <= 2 ? 12 : z === 3 ? 16 : z === 4 ? 20 : z === 5 ? 24 : 28);
const loadImg = (src) => new Promise((res) => {
  const im = new Image();
  const done = () => res(im.complete && im.naturalWidth ? im : null);
  im.onload = done;
  im.onerror = () => res(null);
  im.src = src;
  setTimeout(done, 8000);
});
const DEFAULT_ON = ['ev', 'wp', 'poi', 'vista', 'heart', 'hc', 'mastery', 'vend', 'labels'];
const LAYER_KEY = 'gw2-map-layers';

let leafletPromise = null;
function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = LEAFLET_CSS;
        document.head.appendChild(css);
      }
      const s = document.createElement('script');
      s.src = LEAFLET_JS;
      s.onload = () => resolve(window.L);
      s.onerror = () => { leafletPromise = null; reject(new Error('Leaflet')); };
      document.head.appendChild(s);
    });
  }
  return leafletPromise;
}

const readLayers = () => {
  try { const v = JSON.parse(localStorage.getItem(LAYER_KEY)); if (Array.isArray(v)) return new Set(v); } catch (e) { /* ignora */ }
  return new Set(DEFAULT_ON);
};
const saveLayers = (s) => { try { localStorage.setItem(LAYER_KEY, JSON.stringify([...s])); } catch (e) { /* ignora */ } };

const fmtTime = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
function fmtIn(ms) {
  const m = Math.ceil(ms / 60000);
  if (m < 60) return t('ev.min', { n: Math.max(1, m) });
  return t('ev.hmin', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
}

export async function initMapsPage(root, params) {
  const canvas = root.querySelector('#map-canvas');
  const search = root.querySelector('#map-search');
  const results = root.querySelector('#map-results');
  const layersEl = root.querySelector('#map-layers');
  const infoEl = root.querySelector('#map-info');
  let pts;
  let events = { groups: [] };
  let links = { ev: {} };
  let vend = null;
  let L;
  let icons = null;
  const imgs = {};   // camada -> <img> já carregada
  const iconUrl = (k) => { const f = icons?.layers?.[k]; const p = f && icons.files?.[f]; return p ? RENDER + p : ''; };
  // ícone da camada na legenda, nos filtros, na busca e no resumo do mapa (ou o ponto colorido, sem ícone)
  const layerIcon = (k) => (imgs[k]
    ? `<img class="map-ico" src="${esc(iconUrl(k))}" alt="" width="20" height="20" loading="lazy" />`
    : `<span class="map-dot" style="background:${LAYERS[k]?.color || LAYERS.labels.color}"></span>`);
  try {
    [pts, events, links, vend, L] = await Promise.all([
      loadData('map/points'), loadData('events').catch(() => events), loadData('map/links').catch(() => links),
      loadData('vend/index').catch(() => null), loadLeaflet()
    ]);
    // ícones oficiais: carregados antes de desenhar (sem ícone, a camada fica com o ponto colorido)
    icons = await loadData('map/icons').catch(() => null);
    await Promise.all(Object.keys(LAYERS).map(async (k) => {
      const u = iconUrl(k);
      if (u) imgs[k] = await loadImg(u);
    }));
  } catch (e) {
    canvas.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const maps = pts.maps.map(([id, name, region, lv, rect, label]) => ({ id, name, region, lv, rect, label }));
  const mapById = new Map(maps.map((m) => [m.id, m]));
  const wpByCode = new Map(pts.wp.map((w) => [w[3], w]));

  // world bosses e metas: um marcador por evento, no waypoint dele
  const gName = (g) => (getLang() === 'en' ? g.name_en : g.name_pt);
  const evPoints = [];
  const seenEv = new Set();
  events.groups.filter((g) => g.kind !== 'cycle').forEach((g) => Object.entries(g.segs).forEach(([r, s]) => {
    const w = wpByCode.get(s.wp);
    if (!w || seenEv.has(s.name)) return;
    seenEv.add(s.name);
    evPoints.push({ x: w[0], y: w[1], name: s.name, zone: s.zone || g.zone, level: s.level, wp: s.wp, g, r: Number(r), mi: w[4] });
  }));

  // ---------------------------------------------------------------- Leaflet
  canvas.innerHTML = '';
  const map = L.map(canvas, { crs: L.CRS.Simple, minZoom: 1, maxZoom: NATIVE + 1, zoomSnap: 1, preferCanvas: true, attributionControl: true });
  const toLL = (x, y) => map.unproject([x, y], NATIVE);
  const bounds = L.latLngBounds(toLL(0, DIMS[1]), toLL(DIMS[0], 0));
  L.tileLayer(TILES, { subdomains: '1234', minZoom: 1, maxZoom: NATIVE + 1, maxNativeZoom: NATIVE, bounds, noWrap: true,
    attribution: '© ArenaNet' }).addTo(map);
  map.setMaxBounds(bounds.pad(0.2));
  map.setView(toLL(46000, 30000), 3);

  const on = readLayers();
  const groups = {};
  Object.keys(LAYERS).forEach((k) => { groups[k] = L.layerGroup(); });

  const mapName = (mi) => pts.maps[mi]?.[1] || '';
  const pop = (title, kind, mi, extra = '') => `<div class="mp">
      <small class="mp-kind">${esc(t(`maps.layer.${kind}`))}</small>
      <strong class="mp-title">${esc(title)}</strong>
      ${mi != null && mapName(mi) ? `<span class="mp-map">${esc(mapName(mi))}</span>` : ''}
      ${extra}
    </div>`;
  // marcador com o ícone oficial, desenhado no mesmo canvas dos pontos (milhares de marcadores sem pesar a página):
  // é um circleMarker cujo raio acompanha o tamanho do ícone (área de clique) e que desenha a imagem no lugar do círculo
  const IconMarker = L.CircleMarker.extend({
    _project() {
      this._radius = (ICON_PX(this._map.getZoom()) * (this.options.scale || 1)) / 2;
      L.CircleMarker.prototype._project.call(this);
    },
    _updatePath() {
      const ctx = this._renderer?._ctx;
      const img = this.options.img;
      if (!ctx || this._empty()) return;
      const s = this._radius * 2;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, this._point.x - s / 2, this._point.y - s / 2, s, s);
    }
  });
  const marker = (k, x, y, style = {}, scale = 1) => (imgs[k]
    ? new IconMarker(toLL(x, y), { img: imgs[k], scale, radius: 6 })
    : L.circleMarker(toLL(x, y), { radius: LAYERS[k].r, color: '#0b0a09', weight: 1.5, fillColor: LAYERS[k].color, fillOpacity: 0.95, ...style }));
  const dot = (k, x, y, html) => marker(k, x, y).bindPopup(html, { className: 'map-info-popup', maxWidth: 320 });

  pts.wp.forEach(([x, y, name, chat, mi]) => dot('wp', x, y, pop(name, 'wp', mi, chatButton(chat, t('ev.wp'), t('ev.wpTitle')))).addTo(groups.wp));
  pts.poi.forEach(([x, y, name, chat, mi]) => dot('poi', x, y, pop(name, 'poi', mi, chat ? chatButton(chat) : '')).addTo(groups.poi));
  pts.vista.forEach(([x, y, mi]) => dot('vista', x, y, pop(t('maps.layer.vista'), 'vista', mi)).addTo(groups.vista));
  pts.heart.forEach(([x, y, obj, lv, chat, mi]) => dot('heart', x, y, pop(obj, 'heart', mi, `<span class="mp-meta">${esc(t('maps.level1', { n: lv }))}</span>${chat ? chatButton(chat) : ''}`)).addTo(groups.heart));
  pts.hc.forEach(([x, y, mi]) => dot('hc', x, y, pop(t('maps.layer.hc'), 'hc', mi)).addTo(groups.hc));
  pts.mastery.forEach(([x, y, region, mi]) => dot('mastery', x, y, pop(t('maps.layer.mastery'), 'mastery', mi, region ? `<span class="mp-meta">${esc(region)}</span>` : '')).addTo(groups.mastery));

  // eventos: o texto do próximo horário é feito na hora de abrir
  const evPopup = (e) => {
    const now = Date.now();
    const occ = occurrences(e.g, now, now + 2 * 86400000).filter((o) => o.r === e.r);
    const next = occ[0];
    const when = next ? (next.start <= now ? t('maps.evNow', { t: fmtIn(next.end - now) }) : t('maps.evNext', { time: fmtTime(next.start), t: fmtIn(next.start - now) })) : '';
    const ach = (links.ev[e.name] || []).slice(0, 4);
    return pop(e.name, 'ev', e.mi, `
      <span class="mp-meta">${esc([gName(e.g), e.level ? t('ev.level', { n: e.level }) : ''].filter(Boolean).join(' · '))}</span>
      ${when ? `<span class="mp-when">${esc(when)}</span>` : ''}
      ${chatButton(e.wp, t('ev.wp'), t('ev.wpTitle'))}
      ${ach.length ? `<span class="mp-sub">${esc(t('maps.evAch'))}</span><ul class="mp-ach">${ach.map(([aid, cat, n]) => `<li><a href="#conquistas?cat=${cat}&a=${aid}">${esc(n)}</a></li>`).join('')}</ul>` : ''}
      <a class="mp-link" href="#eventos?g=${encodeURIComponent(e.g.id)}">${esc(t('maps.evTimes'))}</a>`);
  };
  const evMarkers = new Map();
  evPoints.forEach((e) => {
    const m = marker('ev', e.x, e.y, { color: '#fff', weight: 2, fillOpacity: 1 }, 1.3)
      .bindPopup(() => evPopup(e), { className: 'map-info-popup', maxWidth: 320 });
    m.addTo(groups.ev);
    evMarkers.set(e.name, m);
  });

  // nomes dos mapas (aparecem do zoom 3 em diante) e o retângulo de cada mapa (clique abre a ficha no painel)
  // mapas que ficam dentro de outro (versões de evento como "Lake Doric (Public)", "The Crown Pavilion") não ganham nome,
  // para não escrever um nome em cima do outro
  const inside = (a, b) => a.rect[0][0] >= b.rect[0][0] && a.rect[0][1] >= b.rect[0][1] && a.rect[1][0] <= b.rect[1][0] && a.rect[1][1] <= b.rect[1][1];
  const hidden = (m) => /\(public\)$/i.test(m.name) || maps.some((o) => o !== m && o.rect && m.rect && inside(m, o)
    && (!inside(o, m) || maps.indexOf(o) < maps.indexOf(m)));
  maps.forEach((m) => {
    if (!m.label || hidden(m)) return;
    L.marker(toLL(...m.label), { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'map-label', html: `<span>${esc(m.name)}</span>`, iconSize: null }) }).addTo(groups.labels);
  });

  // comerciantes: um marcador por área (centro do setor da API), com a lista de quem fica ali
  const vendPts = new Map();   // 'x,y' -> {x, y, mid, area, list: [[nome, função]]}
  const vendLoc = new Map();   // nome -> [[x, y, área, mapa]...] na ordem da ficha
  (vend?.v || []).forEach(([name, svc, locs]) => {
    const mine = [];
    locs.forEach(([area, mid, x, y]) => {
      mine.push(x == null ? null : [x, y, area, mid]);
      if (x == null) return;
      const k = `${x},${y}`;
      if (!vendPts.has(k)) vendPts.set(k, { x, y, mid, area, list: [] });
      const p = vendPts.get(k);
      if (!p.list.some((r) => r[0] === name)) p.list.push([name, svc >= 0 ? vend.svc[svc] : '']);
    });
    vendLoc.set(name, mine);
  });
  const svcName = (s) => { const k = `vd.svc.${s}`; const v = t(k); return v === k ? s : v; };
  const vendPopup = (p, focus = '') => {
    const list = [...p.list].sort((a, b) => (b[0] === focus) - (a[0] === focus) || a[0].localeCompare(b[0]));
    const shown = list.slice(0, 40);   // a lista tem rolagem
    return `<div class="mp">
      <small class="mp-kind">${esc(t('maps.layer.vend'))}</small>
      <strong class="mp-title">${esc(p.area)}</strong>
      ${vend.maps[p.mid] ? `<span class="mp-map">${esc(vend.maps[p.mid][0])}</span>` : ''}
      <ul class="mp-ach mp-vend">${shown.map(([n, s]) => `<li${n === focus ? ' class="is-focus"' : ''}><a href="#comerciantes?v=${encodeURIComponent(n)}">${esc(n)}</a>${s ? ` <small>${esc(svcName(s))}</small>` : ''}</li>`).join('')}</ul>
      ${list.length > shown.length ? `<span class="mp-meta">${esc(t('maps.vendMore', { n: list.length - shown.length }))}</span>` : ''}
      <span class="mp-meta">${esc(t('maps.vendApprox'))}</span>
    </div>`;
  };
  const vendMarkers = new Map();
  vendPts.forEach((p, k) => {
    const m = marker('vend', p.x, p.y, {}, 1.4)   // o desenho do map_vendor é pequeno dentro da imagem
      .bindPopup(() => vendPopup(p), { className: 'map-info-popup', maxWidth: 320 });
    m.addTo(groups.vend);
    vendMarkers.set(k, m);
  });

  const layerCount = { vend: vendPts.size, ev: evPoints.length, wp: pts.wp.length, poi: pts.poi.length, vista: pts.vista.length, heart: pts.heart.length,
    hc: pts.hc.length, mastery: pts.mastery.length, labels: maps.length };
  function applyLayers() {
    Object.entries(groups).forEach(([k, g]) => { if (on.has(k)) g.addTo(map); else g.remove(); });
    layersEl.innerHTML = Object.keys(LAYERS).map((k) => `<label class="map-check">
        <input type="checkbox" data-layer="${k}"${on.has(k) ? ' checked' : ''} />
        ${layerIcon(k)}
        <span>${esc(t(`maps.layer.${k}`))}</span><small>${esc(fmtNum(layerCount[k], 0))}</small>
      </label>`).join('');
  }
  layersEl.addEventListener('change', (e) => {
    const k = e.target.dataset.layer;
    if (!k) return;
    if (e.target.checked) on.add(k); else on.delete(k);
    saveLayers(on);
    applyLayers();
  });
  applyLayers();
  const syncLabels = () => canvas.classList.toggle('show-labels', map.getZoom() >= 3);
  map.on('zoomend', syncLabels);
  syncLabels();

  // ---------------------------------------------------------------- ficha do mapa escolhido
  let current = null;
  const count = (k, mi) => pts[k].reduce((n, row) => n + (row[row.length - 1] === mi ? 1 : 0), 0);
  function showMap(m, fit = true) {
    current = m;
    const mi = pts.maps.findIndex((x) => x[0] === m.id);
    const lv = m.lv[0] === m.lv[1] ? t('maps.level1', { n: m.lv[0] }) : t('maps.level', { a: m.lv[0], b: m.lv[1] });
    const items = [['wp', 'maps.wp'], ['heart', 'maps.hearts'], ['poi', 'maps.poi'], ['vista', 'maps.vista'], ['hc', 'maps.hp'], ['mastery', 'maps.mastery']]
      .map(([k, label]) => [count(k, mi), label, k]).filter(([n]) => n);
    const bosses = evPoints.filter((e) => e.mi === mi);
    infoEl.innerHTML = `<div class="map-info-card">
        <strong>${esc(m.name)}</strong>
        <span class="map-hint">${esc([m.region, lv].filter(Boolean).join(' · '))}</span>
        <ul class="map-counts">${items.map(([n, label, k]) => `<li>${layerIcon(k)}<b>${esc(n)}</b> ${esc(t(label))}</li>`).join('')}</ul>
        ${bosses.length ? `<p class="map-hint"><b>${esc(t('maps.layer.ev'))}:</b> ${bosses.map((e) => `<a href="#mapas?ev=${encodeURIComponent(e.name)}" data-ev="${esc(e.name)}">${esc(e.name)}</a>`).join(', ')}</p>` : ''}
        ${copyLinkButton(`#mapas?m=${m.id}`)}
      </div>`;
    if (fit && m.rect) map.fitBounds(L.latLngBounds(toLL(m.rect[0][0], m.rect[1][1]), toLL(m.rect[1][0], m.rect[0][1])), { padding: [10, 10] });
    history.replaceState(null, '', `#mapas?m=${m.id}`);
  }
  // clicar no mapa (fora dos marcadores) escolhe o mapa daquele lugar
  map.on('click', (e) => {
    const p = map.project(e.latlng, NATIVE);
    const m = maps.find((x) => x.rect && p.x >= x.rect[0][0] && p.x <= x.rect[1][0] && p.y >= x.rect[0][1] && p.y <= x.rect[1][1]);
    if (m && m !== current) showMap(m, false);
  });
  infoEl.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ev]');
    if (!a) return;
    e.preventDefault();
    goEvent(a.dataset.ev);
  });

  function goTo(x, y, zoom = 6) { map.setView(toLL(x, y), zoom); }
  function goEvent(name) {
    const e = evPoints.find((x) => x.name === name);
    if (!e) return false;
    if (!on.has('ev')) { on.add('ev'); saveLayers(on); applyLayers(); }
    goTo(e.x, e.y, 5);
    evMarkers.get(name)?.openPopup();
    const m = mapById.get(pts.maps[e.mi]?.[0]);
    if (m) showMap(m, false);
    history.replaceState(null, '', `#mapas?ev=${encodeURIComponent(name)}`);
    return true;
  }
  let pin = null;
  function goVendor(name, i = 0) {
    const locs = (vendLoc.get(name) || []);
    const l = locs[i] || locs.find(Boolean);
    if (!l) return false;
    if (!on.has('vend')) { on.add('vend'); saveLayers(on); applyLayers(); }
    goTo(l[0], l[1], 6);
    const p = vendPts.get(`${l[0]},${l[1]}`);
    if (pin) pin.remove();
    pin = L.marker(toLL(l[0], l[1]), { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'map-pin', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 26] }) }).addTo(map);
    if (p) L.popup({ className: 'map-info-popup', maxWidth: 320, offset: [0, -18] }).setLatLng(toLL(l[0], l[1])).setContent(vendPopup(p, name)).openOn(map);
    const m = mapById.get(l[3]);
    if (m) showMap(m, false);
    history.replaceState(null, '', `#mapas?vend=${encodeURIComponent(name)}&i=${i}`);
    return true;
  }
  function goWp(code) {
    const w = wpByCode.get(code);
    if (!w) return false;
    if (!on.has('wp')) { on.add('wp'); saveLayers(on); applyLayers(); }
    goTo(w[0], w[1], 6);
    L.popup({ className: 'map-info-popup', maxWidth: 320 }).setLatLng(toLL(w[0], w[1]))
      .setContent(pop(w[2], 'wp', w[4], chatButton(w[3], t('ev.wp'), t('ev.wpTitle')))).openOn(map);
    const m = mapById.get(pts.maps[w[4]]?.[0]);
    if (m) showMap(m, false);
    history.replaceState(null, '', `#mapas?wp=${encodeURIComponent(code)}`);
    return true;
  }

  // ---------------------------------------------------------------- busca: mapas, eventos, waypoints, pontos e corações
  const index = [
    ...maps.map((m) => ({ k: 'map', name: m.name, sub: m.region, go: () => showMap(m) })),
    ...evPoints.map((e) => ({ k: 'ev', name: e.name, sub: mapName(e.mi), go: () => goEvent(e.name) })),
    ...pts.wp.map((w) => ({ k: 'wp', name: w[2], sub: mapName(w[4]), go: () => goWp(w[3]) })),
    ...pts.poi.map((p) => ({ k: 'poi', name: p[2], sub: mapName(p[4]), go: () => { goTo(p[0], p[1], 6); } })),
    ...pts.heart.map((h) => ({ k: 'heart', name: h[2], sub: mapName(h[5]), go: () => { goTo(h[0], h[1], 6); } })),
    ...[...vendLoc.entries()].filter(([, ls]) => ls.some(Boolean)).map(([n, ls]) => ({ k: 'vend', name: n, sub: vend.maps[ls.find(Boolean)[3]]?.[0] || '', go: () => goVendor(n) }))
  ].map((r) => ({ ...r, hay: normalize(`${r.name} ${r.sub}`) }));
  let found = [];
  function runSearch() {
    const q = normalize(search.value.trim());
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return; }
    found = index.filter((r) => r.hay.includes(q)).slice(0, 30);
    results.hidden = false;
    results.innerHTML = found.length ? found.map((r, i) => `<li><button type="button" data-hit="${i}">
        ${layerIcon(r.k === 'map' ? 'labels' : r.k)}
        <span><strong>${esc(r.name)}</strong><small>${esc([t(`maps.layer.${r.k === 'map' ? 'map' : r.k}`), r.sub].filter(Boolean).join(' · '))}</small></span>
      </button></li>`).join('') : `<li class="map-hint">${esc(t('common.noResults'))}</li>`;
  }
  search.addEventListener('input', runSearch);
  results.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hit]');
    if (!b) return;
    found[Number(b.dataset.hit)]?.go();
    if (window.matchMedia('(max-width: 860px)').matches) canvas.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  // endereço: mapa, waypoint ou evento pedido
  const want = params?.get('m') && mapById.get(Number(params.get('m')));
  if (params?.get('vend') && goVendor(params.get('vend'), Number(params.get('i')) || 0)) { /* ok */ } else if (params?.get('ev') && goEvent(params.get('ev'))) { /* ok */ } else if (params?.get('wp') && goWp(params.get('wp'))) { /* ok */ } else if (want) showMap(want);
  if (params?.get('q')) { search.value = params.get('q'); runSearch(); }
  // o Leaflet precisa medir de novo quando a página termina de montar
  setTimeout(() => map.invalidateSize(), 50);
  return null;
}
