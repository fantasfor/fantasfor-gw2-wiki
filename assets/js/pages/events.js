// World bosses e eventos (#eventos): o que está acontecendo agora, o que vem a seguir (com contagem regressiva),
// a tabela de world bosses do dia e uma linha do tempo das próximas horas, tudo no fuso horário de quem abre.
// Dados: assets/data/events.json (tools/build_events.py), agenda de um dia em minutos UTC que se repete todo dia,
// e assets/data/map/links.json (tools/build_gw2_links.py): conquistas ligadas, fotos dos bosses e quem está no mapa.
// No topo, o destaque mostra o próximo world boss e o próximo metaevento, com o local no Mapa interativo.
// Extras (tudo só no navegador, localStorage): favoritos ☆ e filtro "só favoritos", "já fiz hoje" (zera no reset
// diário, 00:00 UTC), aviso opcional antes dos favoritos (desligado por padrão, só com a página aberta),
// grupos da linha do tempo que abrem e fecham, ciclo de dia e noite de Tyria e ícones dos world bosses na régua.
// Etapas dos world bosses: event-steps.js (texto nosso). Fases dos metas: a própria agenda.
// Endereço: #eventos?cat=hot&g=hot-ab&fav=1 (g destaca um grupo na linha do tempo; fav=1 = só favoritos)
import { t, getLang, locale } from '../i18n.js?v=gw-b2680aed';
import { helpTip } from '../help-tip.js?v=gw-b2680aed';
import { loadData, esc, chatButton } from '../data.js?v=gw-b2680aed';
import { BOSS_STEPS } from './event-steps.js?v=gw-b2680aed';

const MIN = 60000;
const DAY = 1440 * MIN;
const NEXT_WINDOW = 3 * 60 * MIN;     // "a seguir": próximas 3 horas
const NEXT_MAX = 10;                  // próximos que ainda não começaram (os que estão acontecendo aparecem todos)
const TL_PAST = 60 * MIN;             // linha do tempo: começa 1 h antes de agora...
const TL_SPAN = 9 * 60 * MIN;         // ...e mostra 9 h (rola na horizontal)
const TL_ZOOMS = [1.5, 2, 3, 4.5, 6]; // pixels por minuto
const ZOOM_KEY = 'gw2-ev-zoom';
const ALERT_LEADS = [5, 10, 15];      // minutos de antecedência do aviso

const FAV_KEY = 'gw2-ev-fav';         // [chave, ...]
const DONE_KEY = 'gw2-ev-done';       // {chave: dia UTC em que foi feito}
const ALERT_KEY = 'gw2-ev-alert';     // {on, lead}
const FOLD_KEY = 'gw2-ev-fold';       // [categorias fechadas na linha do tempo]

const CYCLE_ICON = { Day: '☀', Dusk: '🌇', Night: '🌙', Dawn: '🌅' };

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* modo privado */ } }
};
const utcDay = (ms) => Math.floor(ms / DAY);

// ocorrências de um grupo entre dois instantes (ms), juntando os trechos cortados na meia-noite UTC
export function occurrences(g, from, to) {
  const now = new Date(from);
  const day0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const out = [];
  for (let d = -1; d * DAY + day0 < to + DAY; d++) {
    for (const [a, len, r] of g.tl) {
      const start = day0 + d * DAY + a * MIN;
      const end = start + len * MIN;
      const prev = out[out.length - 1];
      // junta só o trecho que a agenda cortou na meia-noite UTC (a = 0) com o anterior do mesmo evento
      if (a === 0 && prev && prev.end === start && prev.r === r) prev.end = end;
      else out.push({ start, end, r, g });
    }
  }
  return out.filter((o) => o.end > from && o.start < to);
}

const fmtTime = (ms) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

function fmtSpan(ms) {
  const m = Math.ceil(ms / MIN);
  if (m < 1) return t('ev.lessMin');
  if (m < 60) return t('ev.min', { n: m });
  const h = Math.floor(m / 60);
  return t('ev.hmin', { h, m: String(m % 60).padStart(2, '0') });
}

function statusText(o, now) {
  if (o.start <= now) return t('ev.endsIn', { t: fmtSpan(o.end - now) });
  return t('ev.in', { t: fmtSpan(o.start - now) });
}

function tzLabel() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* sem Intl */ }
  const off = -new Date().getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const h = Math.floor(Math.abs(off) / 60);
  const m = Math.abs(off) % 60;
  return t('ev.tz', { tz: tz.replace(/_/g, ' '), off: `${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}` });
}

// iniciais para o ícone da régua quando o boss ainda não tem foto ("The Shatterer" -> "SH")
function initials(name) {
  const w = name.replace(/^the\s+/i, '').split(/[\s-]+/).filter((x) => /^[A-Za-z]/.test(x));
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
}

export async function initEventsPage(root, params) {
  const catsEl = root.querySelector('#ev-cats');
  const toolsEl = root.querySelector('#ev-tools');
  const nextEl = root.querySelector('#ev-next');
  const heroEl = root.querySelector('#ev-hero');
  const tableEl = root.querySelector('#ev-table');
  const tlEl = root.querySelector('#ev-timeline');
  const clockT = root.querySelector('#ev-clock-time');
  const clockZ = root.querySelector('#ev-clock-tz');
  const cycleEl = root.querySelector('#ev-cycle');
  const toastEl = root.querySelector('#ev-toast');
  let data;
  let links = { ev: {}, photos: {}, onmap: [] };
  try {
    [data, links] = await Promise.all([loadData('events'), loadData('map/links').catch(() => links)]);
  } catch (e) {
    nextEl.innerHTML = `<li class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</li>`;
    return null;
  }
  const groups = data.groups;
  const cycle = groups.find((g) => g.kind === 'cycle');
  const state = {
    cat: params?.get('cat') && (params.get('cat') === 'all' || data.cats.includes(params.get('cat'))) ? params.get('cat') : 'all',
    focus: params?.get('g') || '',
    onlyFav: params?.get('fav') === '1'
  };
  const favs = new Set(store.get(FAV_KEY, []));
  let done = store.get(DONE_KEY, {});
  const alert = { on: false, lead: 10, ...store.get(ALERT_KEY, {}) };
  if (!ALERT_LEADS.includes(alert.lead)) alert.lead = 10;
  const folded = new Set(store.get(FOLD_KEY, []));
  const openSteps = new Set();         // etapas abertas na lista (sobrevivem à atualização de cada minuto)
  const notified = new Set();          // avisos já dados nesta visita: "chave@início"
  let upcomingFav = [];                // ocorrências de favoritos nas próximas horas (para o aviso)

  const gName = (g) => (getLang() === 'en' ? g.name_en : g.name_pt);
  const segOf = (o) => o.g.segs[String(o.r)];
  // favorito: cada world boss pelo nome; metaeventos pelo mapa (grupo)
  const favKey = (o) => (o.g.kind === 'boss' ? `b:${segOf(o).name}` : `g:${o.g.id}`);
  const groupHasFav = (g) => favs.has(`g:${g.id}`) || (g.kind === 'boss' && Object.values(g.segs).some((s) => favs.has(`b:${s.name}`)));
  const isDone = (key) => done[key] === utcDay(Date.now());
  const shown = () => groups.filter((g) => g.kind !== 'cycle' && (state.cat === 'all' || g.cat === state.cat) && (!state.onlyFav || groupHasFav(g)));
  const passFav = (o) => !state.onlyFav || favs.has(favKey(o));

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.cat !== 'all') q.set('cat', state.cat);
    if (state.focus) q.set('g', state.focus);
    if (state.onlyFav) q.set('fav', '1');
    history.replaceState(null, '', `#eventos${q.toString() ? `?${q}` : ''}`);
  }

  function renderCats() {
    const n = (c) => groups.filter((g) => g.kind !== 'cycle' && (c === 'all' || g.cat === c)).length;
    catsEl.innerHTML = ['all', ...data.cats].filter((c) => n(c)).map((c) => `<button type="button" class="guide-chip${state.cat === c ? ' is-active' : ''}" aria-pressed="${state.cat === c}" data-cat="${c}">${esc(t(`ev.cat.${c}`))} <small>${n(c)}</small></button>`).join('');
  }

  // barra de ferramentas: só favoritos + aviso antes dos favoritos
  function renderTools() {
    const canNotify = 'Notification' in window;
    const blocked = canNotify && Notification.permission === 'denied';
    toolsEl.innerHTML = `
      <button type="button" class="guide-chip ev-fav-only${state.onlyFav ? ' is-active' : ''}" aria-pressed="${state.onlyFav}" data-fav-only>★ ${esc(t('ev.favOnly'))} <small>${favs.size}</small></button>
      <label class="ev-alert-opt"><input type="checkbox" data-alert-on${alert.on ? ' checked' : ''} /> ${esc(t('ev.alert'))}</label>
      <select class="ev-alert-lead" data-alert-lead aria-label="${esc(t('ev.alertLeadLabel'))}"${alert.on ? '' : ' disabled'}>
        ${ALERT_LEADS.map((n) => `<option value="${n}"${alert.lead === n ? ' selected' : ''}>${esc(t('ev.alertLead', { n }))}</option>`).join('')}
      </select>
      ${alert.on && (blocked || !canNotify) ? `<small class="ev-alert-hint">${esc(t('ev.alertBlocked'))}</small>` : helpTip('ev.alertHint')}`;
  }

  function evMeta(o) {
    const s = segOf(o);
    const zone = s.zone || o.g.zone;
    return [gName(o.g), zone && zone !== s.name && zone !== gName(o.g) ? zone : '', s.level ? t('ev.level', { n: s.level }) : ''].filter(Boolean).join(' · ');
  }

  // botões ☆ e ✓ de uma ocorrência
  function favBtn(key, small = false) {
    const on = favs.has(key);
    return `<button type="button" class="ev-fav${on ? ' is-on' : ''}${small ? ' is-small' : ''}" data-fav="${esc(key)}" aria-pressed="${on}" title="${esc(t(on ? 'ev.unfav' : 'ev.fav'))}" aria-label="${esc(t(on ? 'ev.unfav' : 'ev.fav'))}">${on ? '★' : '☆'}</button>`;
  }
  function doneBtn(key, small = false) {
    const on = isDone(key);
    const reset = fmtTime((utcDay(Date.now()) + 1) * DAY);
    return `<button type="button" class="ev-done${on ? ' is-on' : ''}${small ? ' is-small' : ''}" data-done="${esc(key)}" aria-pressed="${on}" title="${esc(t(on ? 'ev.undone' : 'ev.doneTitle', { t: reset }))}">✓${small ? '' : ` ${esc(t(on ? 'ev.doneOn' : 'ev.done'))}`}</button>`;
  }

  // etapas: texto nosso para os world bosses; para os metas, as fases do mapa na ordem da agenda
  function stepsOf(o) {
    const s = segOf(o);
    const boss = BOSS_STEPS[s.name];
    if (boss) return { title: t('ev.steps'), list: boss[getLang() === 'en' ? 'en' : 'pt'], note: true };
    const g = o.g;
    if (g.kind !== 'meta' || !g.zone || g.cat === 'public' || Object.keys(g.segs).length < 2) return null;
    const order = [];
    [...g.tl].sort((a, b) => a[0] - b[0]).forEach(([, , r]) => { const n = g.segs[String(r)].name; if (!order.includes(n)) order.push(n); });
    // começa a lista pela fase atual/seguinte
    const i = order.indexOf(s.name);
    const list = i > 0 ? [...order.slice(i), ...order.slice(0, i)] : order;
    return { title: t('ev.phases'), list, note: false };
  }
  function stepsHtml(o, asDetails) {
    const st = stepsOf(o);
    if (!st) return '';
    const key = `${favKey(o)}@${o.start}`;
    const body = `<ol class="ev-steps-list">${st.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${st.note ? `<small class="ev-steps-note">${esc(t('ev.stepsNote'))}</small>` : ''}`;
    if (!asDetails) return `<div class="ev-steps"><strong>${esc(st.title)}</strong>${body}</div>`;
    return `<details class="ev-steps" data-steps="${esc(key)}"${openSteps.has(key) ? ' open' : ''}><summary>${esc(st.title)}</summary>${body}</details>`;
  }

  // ---------------------------------------------------------------- destaque: próximo world boss e próximo meta
  const onMap = new Set(links.onmap || []);
  const mapLink = (name, cls = 'ev-map-link') => (onMap.has(name) ? `<a class="${cls}" href="#mapas?ev=${encodeURIComponent(name)}">${esc(t('ev.seeMap'))}</a>` : '');
  const photoOf = (name) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return links.photos?.[slug] ? `assets/img/bosses/${links.photos[slug]}` : '';
  };
  function heroCard(o, now, kind) {
    if (!o) return '';
    const s = segOf(o);
    const live = o.start <= now;
    const photo = photoOf(s.name);
    const ach = (links.ev[s.name] || []).slice(0, 3);
    const rewKey = o.g.hard ? 'ev.rew.hard' : `ev.rew.${o.g.kind}`;
    const key = favKey(o);
    return `<article class="ev-hero-card${live ? ' is-live' : ''}${isDone(key) ? ' is-done' : ''}">
        <div class="ev-hero-photo${photo ? '' : ' is-empty'}">${photo ? `<img src="${esc(photo)}" alt="${esc(s.name)}" loading="lazy" />` : `<span>${esc(t('ev.noPhoto'))}</span>`}</div>
        <div class="ev-hero-body">
          <small class="ev-hero-kind">${esc(t(`ev.hero.${kind}${live ? 'Live' : ''}`))}</small>
          <h2>${esc(s.name)} ${favBtn(key)}</h2>
          <span class="ev-hero-meta">${esc(evMeta(o))}</span>
          <span class="ev-status ev-hero-when${live ? ' is-live' : ''}" data-start="${o.start}" data-end="${o.end}">${live ? `${esc(t('ev.now'))} · ` : ''}${esc(statusText(o, now))}</span>
          <span class="ev-hero-time">${esc(fmtTime(o.start))}–${esc(fmtTime(o.end))}</span>
          <div class="ev-hero-actions">${chatButton(s.wp, t('ev.wp'), t('ev.wpTitle'))}${mapLink(s.name, 'ev-map-link is-btn')}${doneBtn(key)}</div>
          ${stepsHtml(o, false)}
          <p class="ev-hero-rew"><strong>${esc(t('ev.rewTitle'))}</strong> ${esc(t(rewKey))}</p>
          ${ach.length ? `<p class="ev-hero-ach"><strong>${esc(t('ev.achTitle'))}</strong> ${ach.map(([aid, cat, n]) => `<a href="#conquistas?cat=${cat}&a=${aid}">${esc(n)}</a>`).join(', ')}</p>` : ''}
        </div>
      </article>`;
  }
  function renderHero(now) {
    const pick = (kind) => groups.filter((g) => g.kind === kind).flatMap((g) => occurrences(g, now, now + DAY))
      .filter(passFav)
      .sort((a, b) => a.start - b.start)[0];
    heroEl.innerHTML = heroCard(pick('boss'), now, 'boss') + heroCard(pick('meta'), now, 'meta');
  }

  // ---------------------------------------------------------------- agora e a seguir
  function renderNext(now) {
    if (state.onlyFav && !favs.size) { nextEl.innerHTML = `<li class="gw-empty">${esc(t('ev.favNone'))}</li>`; return; }
    const all = shown().flatMap((g) => occurrences(g, now, now + NEXT_WINDOW)).filter(passFav);
    const live = all.filter((o) => o.start <= now).sort((a, b) => a.end - b.end);
    const soon = all.filter((o) => o.start > now)
      .sort((a, b) => a.start - b.start || (b.g.kind === 'boss') - (a.g.kind === 'boss'))
      .slice(0, NEXT_MAX);
    const list = [...live, ...soon];
    if (!list.length) { nextEl.innerHTML = `<li class="gw-empty">${esc(t(state.onlyFav ? 'ev.noneFav' : 'ev.none'))}</li>`; return; }
    nextEl.innerHTML = list.map((o) => {
      const s = segOf(o);
      const live = o.start <= now;
      const key = favKey(o);
      return `<li class="ev-item${live ? ' is-live' : ''}${o.g.hard ? ' is-hard' : ''}${isDone(key) ? ' is-done' : ''}">
        <span class="ev-item-time">${esc(fmtTime(o.start))}</span>
        <div class="ev-item-body">
          <strong>${esc(s.name)}</strong>${o.g.hard ? ` <span class="sk-tag is-hard">${esc(t('ev.hard'))}</span>` : ''}
          <small>${esc(evMeta(o))}</small>
        </div>
        <div class="ev-item-side">
          <span class="ev-status${live ? ' is-live' : ''}" data-start="${o.start}" data-end="${o.end}">${live ? `${esc(t('ev.now'))} · ` : ''}${esc(statusText(o, now))}</span>
          <span class="ev-item-btns">${favBtn(key, true)}${doneBtn(key, true)}${chatButton(s.wp, t('ev.wp'), t('ev.wpTitle'))}${mapLink(s.name)}</span>
        </div>
        ${stepsHtml(o, true)}
      </li>`;
    }).join('');
  }

  // ---------------------------------------------------------------- tabela de world bosses (dia local)
  function renderTable(now) {
    const wb = groups.find((g) => g.id === 'core-wb');
    const hard = groups.find((g) => g.id === 'core-hwb');
    if (!wb) return;
    const d = new Date(now);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dayEnd = dayStart + DAY;
    const rows = occurrences(wb, dayStart, dayEnd).filter((o) => o.start >= dayStart);
    const hardOcc = hard ? occurrences(hard, dayStart, dayEnd).filter((o) => o.start >= dayStart) : [];
    // horários dos difíceis que não caem num horário de boss normal (ex.: 10:30) entram como linha própria
    const slots = new Map();
    rows.forEach((o) => slots.set(o.start, { start: o.start, end: o.end, wb: o, hard: null }));
    hardOcc.forEach((o) => {
      const s = slots.get(o.start) || { start: o.start, end: o.end, wb: null, hard: null };
      s.hard = o;
      slots.set(o.start, s);
    });
    let list = [...slots.values()].sort((a, b) => a.start - b.start);
    if (state.onlyFav) list = list.filter((s) => (s.wb && passFav(s.wb)) || (s.hard && passFav(s.hard)));
    const nextStart = list.find((s) => s.end > now)?.start;
    const cell = (o) => {
      if (!o || !passFav(o)) return '<td></td>';
      const s = segOf(o);
      const key = favKey(o);
      return `<td class="${isDone(key) ? 'is-done' : ''}"><span class="ev-cell-head"><span class="ev-boss-name">${esc(s.name)}</span>${favBtn(key, true)}${doneBtn(key, true)}</span>${s.zone ? `<small>${esc(s.zone)}</small>` : ''}${mapLink(s.name, 'ev-map-link is-small')}</td>`;
    };
    if (!list.length) { tableEl.innerHTML = `<tbody><tr><td class="gw-empty">${esc(t(favs.size ? 'ev.noneFav' : 'ev.favNone'))}</td></tr></tbody>`; return; }
    tableEl.innerHTML = `<thead><tr><th>${esc(t('ev.col.time'))}</th><th>${esc(t('ev.col.boss'))}</th><th>${esc(t('ev.col.hard'))}</th></tr></thead>
      <tbody>${list.map((s) => `<tr class="${s.end <= now ? 'is-past' : ''}${s.start === nextStart ? ' is-next' : ''}">
        <td class="ev-table-time">${esc(fmtTime(s.start))}</td>${cell(s.wb)}${cell(s.hard)}</tr>`).join('')}</tbody>`;
    // rola a tabela até o próximo boss (só quando ele muda, para não brigar com quem está rolando)
    if (nextStart !== lastNext) {
      lastNext = nextStart;
      const row = tableEl.querySelector('tr.is-next');
      const wrap = tableEl.parentElement;
      if (row && wrap) wrap.scrollTop = Math.max(0, row.offsetTop - (tableEl.tHead?.offsetHeight || 0) - 4);
    }
  }
  let lastNext = null;

  // ---------------------------------------------------------------- linha do tempo (rolagem horizontal)
  // Régua em pixels: 1 h para trás e 8 h para frente, uma faixa por grupo, o nome fixo à esquerda e uma linha do
  // "agora" que anda sozinha. Arrasta com o mouse ou com o dedo; clicar num bloco abre os detalhes embaixo.
  const tl = {
    // pixels por minuto (no celular começa mais afastado, para caber umas 2 horas na tela)
    zoom: TL_ZOOMS.includes(store.get(ZOOM_KEY, 0)) ? store.get(ZOOM_KEY, 0) : (window.matchMedia('(max-width: 560px)').matches ? 2 : 3),
    from: 0,
    follow: true,          // segue o "agora" até a pessoa rolar
    sel: '',               // bloco escolhido: "grupo|início"
    drag: null,
    moved: false,
    busy: false,           // rolagem feita pelo código (não desliga o "seguir")
    pending: false
  };
  const occId = (o) => `${o.g.id}|${o.start}`;
  const px = (ms) => Math.round(((ms - tl.from) / MIN) * tl.zoom);
  const labelW = () => (window.matchMedia('(max-width: 560px)').matches ? 104 : 190);

  function tlRow(g, to, now, extraCls = '') {
    const occ = occurrences(g, tl.from, to);
    const star = g.kind === 'meta' ? favBtn(`g:${g.id}`, true) : '';
    // contagem no bloco que está acontecendo e no próximo de cada faixa
    const nextStart = occ.find((o) => o.start > now)?.start;
    return `<div class="ev-tl-row${state.focus === g.id ? ' is-target' : ''}${extraCls}" id="ev-g-${esc(g.id)}">
      <span class="ev-tl-label" title="${esc(gName(g))}"><span class="ev-tl-name">${star}${esc(gName(g))}</span>${g.zone && g.zone !== gName(g) ? `<small>${esc(g.zone)}</small>` : ''}</span>
      <div class="ev-tl-bar">
        ${occ.map((o) => {
          const s = segOf(o);
          const l = Math.max(0, px(o.start));
          const w = Math.max(2, px(o.end) - l);
          const label = g.kind === 'cycle' ? `${CYCLE_ICON[s.name] || ''} ${tr(`ev.cycle.${s.name}`, s.name)}` : s.name;
          const live = o.start <= now && o.end > now;
          const title = `${label} · ${fmtTime(o.start)}–${fmtTime(o.end)}`;
          if (g.kind === 'cycle') return `<span class="ev-tl-seg ev-tl-cycle is-${s.name.toLowerCase()}${live ? ' is-live' : ''}" style="left:${l}px;width:${w}px" title="${esc(title)}">${esc(label)}</span>`;
          const key = favKey(o);
          const cls = [`ev-tl-seg ev-tl-${g.kind}`, g.hard ? 'is-hard' : '', live ? 'is-live' : '', o.end <= now ? 'is-past' : '',
            favs.has(key) ? 'is-fav' : '', isDone(key) ? 'is-done' : '', tl.sel === occId(o) ? 'is-sel' : ''].filter(Boolean).join(' ');
          const count = live || o.start === nextStart
            ? `<small class="ev-status${live ? ' is-live' : ''}" data-start="${o.start}" data-end="${o.end}">${live ? `${esc(t('ev.now'))} · ` : ''}${esc(statusText(o, now))}</small>`
            : `<small>${esc(fmtTime(o.start))}</small>`;
          return `<button type="button" class="${cls}" data-occ="${esc(occId(o))}" style="left:${l}px;width:${w}px" title="${esc(title)}" aria-label="${esc(title)}"><span class="ev-tl-seg-name">${esc(label)}</span>${count}</button>`;
        }).join('')}
      </div>
    </div>`;
  }

  function findOcc(id) {
    const [gid, start] = id.split('|');
    const g = groups.find((x) => x.id === gid);
    const st = Number(start);
    return g ? occurrences(g, st - MIN, st + MIN).find((o) => o.start === st) : null;
  }

  function renderDetail(now) {
    const box = root.querySelector('#ev-tl-detail');
    if (!box) return;
    const o = tl.sel ? findOcc(tl.sel) : null;
    if (!o || o.end < now - TL_PAST) { tl.sel = ''; box.hidden = true; box.innerHTML = ''; return; }
    const key = favKey(o);
    const live = o.start <= now && o.end > now;
    const kind = o.g.kind === 'boss' ? 'boss' : 'meta';
    const label = o.end <= now ? t('ev.tlEnded') : t(live ? `ev.hero.${kind}Live` : `ev.tlSoon.${kind}`);
    const notify = alert.on && favs.has(key)
      ? `<span class="ev-tl-notify is-on">🔔 ${esc(t('ev.tlNotifyOn', { n: alert.lead }))}</span>`
      : `<button type="button" class="guide-chip ev-tl-notify" data-notify="${esc(key)}">🔔 ${esc(t('ev.tlNotify', { n: alert.lead }))}</button>`;
    box.hidden = false;
    box.innerHTML = `<button type="button" class="ev-tl-close" data-tl="close" aria-label="${esc(t('ev.tlClose'))}" title="${esc(t('ev.tlClose'))}">×</button>
      ${heroCard(o, now, kind).replace(/<small class="ev-hero-kind">[^<]*<\/small>/, `<small class="ev-hero-kind">${esc(label)}</small>`)}
      <div class="ev-tl-detail-foot">${notify}</div>`;
  }

  function renderTimeline(now) {
    if (tl.drag) { tl.pending = true; return; }
    const scroller = tlEl.querySelector('.ev-tl-scroll');
    const keepAt = scroller && !tl.follow ? tl.from + (scroller.scrollLeft / tl.zoom) * MIN : 0;
    tl.from = Math.floor((now - TL_PAST) / (30 * MIN)) * 30 * MIN;
    const to = tl.from + TL_SPAN;
    const width = px(to);
    const step = tl.zoom >= 3 ? 30 : 60;
    const ticks = [];
    for (let m = Math.ceil(tl.from / (15 * MIN)) * 15 * MIN; m < to; m += 15 * MIN) ticks.push(m);
    const icons = groups.filter((g) => g.kind === 'boss').flatMap((g) => occurrences(g, tl.from, to))
      .filter((o) => o.start >= tl.from && passFav(o))
      .map((o) => {
        const s = segOf(o);
        const photo = photoOf(s.name);
        const title = `${s.name} · ${fmtTime(o.start)}`;
        return `<button type="button" class="ev-tl-ico${o.g.hard ? ' is-hard' : ''}${o.start <= now && o.end > now ? ' is-live' : ''}${o.end <= now ? ' is-past' : ''}" data-occ="${esc(occId(o))}" style="left:${px(o.start)}px" title="${esc(title)}" aria-label="${esc(title)}">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" />` : esc(initials(s.name))}</button>`;
      }).join('');
    const head = `<div class="ev-tl-row ev-tl-head"><span class="ev-tl-label ev-tl-corner">${esc(t('ev.tlLocal'))}</span><div class="ev-tl-bar">${ticks.map((m) => {
      const mins = Math.round(m / MIN);
      const major = mins % step === 0;
      return `<span class="ev-tl-tick${major ? ' is-major' : ''}${mins % 60 === 0 ? ' is-hour' : ''}" style="left:${px(m)}px">${major ? esc(fmtTime(m)) : ''}</span>`;
    }).join('')}${icons}</div></div>`;
    const cyc = cycle ? tlRow(cycle, to, now, ' is-cycle') : '';
    const list = shown();
    let body;
    if (state.cat === 'all' && !state.onlyFav) {
      // grupos por categoria que abrem e fecham
      body = data.cats.map((c) => {
        const gs = list.filter((g) => g.cat === c);
        if (!gs.length) return '';
        const open = !folded.has(c) || gs.some((g) => g.id === state.focus);
        return `<button type="button" class="ev-tl-cat" data-fold="${esc(c)}" aria-expanded="${open}"><span class="ev-tl-cat-in"><span class="ev-tl-caret">${open ? '▾' : '▸'}</span> ${esc(t(`ev.cat.${c}`))} <small>${gs.length}</small></span></button>
          ${open ? gs.map((g) => tlRow(g, to, now)).join('') : ''}`;
      }).join('');
    } else {
      body = list.map((g) => tlRow(g, to, now)).join('');
      if (!list.length) body = `<p class="gw-empty">${esc(t(favs.size ? 'ev.noneFav' : 'ev.favNone'))}</p>`;
    }
    const zi = TL_ZOOMS.indexOf(tl.zoom);
    const lw = labelW();
    tlEl.innerHTML = `
      <div class="ev-tl-tools" role="group" aria-label="${esc(t('ev.timeline'))}">
        <button type="button" class="guide-chip" data-tl="back" title="${esc(t('ev.tlBack'))}" aria-label="${esc(t('ev.tlBack'))}">◀ 1h</button>
        <button type="button" class="guide-chip${tl.follow ? ' is-active' : ''}" data-tl="now">${esc(t('ev.tlNow'))}</button>
        <button type="button" class="guide-chip" data-tl="fwd" title="${esc(t('ev.tlFwd'))}" aria-label="${esc(t('ev.tlFwd'))}">1h ▶</button>
        <span class="ev-tl-zoom">
          <button type="button" class="guide-chip" data-tl="out" aria-label="${esc(t('ev.tlZoomOut'))}" title="${esc(t('ev.tlZoomOut'))}"${zi <= 0 ? ' disabled' : ''}>−</button>
          <button type="button" class="guide-chip" data-tl="in" aria-label="${esc(t('ev.tlZoomIn'))}" title="${esc(t('ev.tlZoomIn'))}"${zi >= TL_ZOOMS.length - 1 ? ' disabled' : ''}>+</button>
        </span>
        <small class="ev-tl-drag">${esc(t('ev.tlDrag'))}</small>
      </div>
      <div class="ev-tl-scroll" tabindex="0" aria-label="${esc(t('ev.timeline'))}">
        <div class="ev-tl-canvas" style="--lbl:${lw}px;--tlw:${width}px;width:${lw + 8 + width}px">
          ${head}${cyc}${body}
          <span class="ev-tl-nowline" aria-hidden="true"></span>
        </div>
      </div>`;
    const sc = tlEl.querySelector('.ev-tl-scroll');
    tl.busy = true;
    // seguindo: o "agora" fica perto da esquerda da área visível dos blocos
    sc.scrollLeft = tl.follow
      ? Math.max(0, ((now - tl.from) / MIN) * tl.zoom - (sc.clientWidth - lw) * 0.15)
      : Math.max(0, ((keepAt - tl.from) / MIN) * tl.zoom);
    requestAnimationFrame(() => { tl.busy = false; });
    moveNow(now);
    renderDetail(now);
  }

  // a linha do "agora" anda a cada segundo, sem redesenhar a régua
  function moveNow(now) {
    const line = tlEl.querySelector('.ev-tl-nowline');
    if (line) line.style.left = `${labelW() + 8 + ((now - tl.from) / MIN) * tl.zoom}px`;
  }

  function setFollow(on) {
    tl.follow = on;
    tlEl.querySelector('[data-tl="now"]')?.classList.toggle('is-active', on);
  }

  function tlAction(a) {
    const sc = tlEl.querySelector('.ev-tl-scroll');
    const now = Date.now();
    if (a === 'close') { tl.sel = ''; renderDetail(now); renderTimeline(now); return; }
    if (a === 'now') { tl.follow = true; renderTimeline(now); return; }
    if (a === 'back' || a === 'fwd') {
      setFollow(false);
      sc?.scrollBy({ left: (a === 'fwd' ? 1 : -1) * 60 * tl.zoom, behavior: 'smooth' });
      return;
    }
    if (a === 'in' || a === 'out') {
      const lw = labelW();
      const center = sc ? tl.from + ((sc.scrollLeft + (sc.clientWidth - lw) / 2) / tl.zoom) * MIN : now;
      const i = TL_ZOOMS.indexOf(tl.zoom) + (a === 'in' ? 1 : -1);
      if (i < 0 || i >= TL_ZOOMS.length) return;
      tl.zoom = TL_ZOOMS[i];
      store.set(ZOOM_KEY, tl.zoom);
      renderTimeline(now);
      if (!tl.follow) {
        const s2 = tlEl.querySelector('.ev-tl-scroll');
        tl.busy = true;
        s2.scrollLeft = Math.max(0, ((center - tl.from) / MIN) * tl.zoom - (s2.clientWidth - lw) / 2);
        requestAnimationFrame(() => { tl.busy = false; });
      }
    }
  }

  // arrastar com o mouse (no dedo, a rolagem do próprio navegador já arrasta)
  tlEl.addEventListener('pointerdown', (e) => {
    const sc = e.target.closest('.ev-tl-scroll');
    if (!sc || e.pointerType !== 'mouse' || e.button !== 0) return;
    tl.drag = { x: e.clientX, left: sc.scrollLeft, sc };
    tl.moved = false;
  });
  const onMove = (e) => {
    if (!tl.drag) return;
    const dx = e.clientX - tl.drag.x;
    if (!tl.moved && Math.abs(dx) < 5) return;
    if (!tl.moved) { tl.moved = true; tl.drag.sc.classList.add('is-dragging'); setFollow(false); }
    tl.drag.sc.scrollLeft = tl.drag.left - dx;
  };
  const onUp = () => {
    if (!tl.drag) return;
    tl.drag.sc.classList.remove('is-dragging');
    tl.drag = null;
    if (tl.pending) { tl.pending = false; renderTimeline(Date.now()); }
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  // um arrasto não vira clique no bloco embaixo do mouse
  tlEl.addEventListener('click', (e) => { if (tl.moved) { tl.moved = false; e.stopPropagation(); e.preventDefault(); } }, true);
  // rolar com o dedo, a roda ou o teclado também para de seguir o "agora"
  tlEl.addEventListener('scroll', (e) => {
    if (tl.busy || !e.target.classList?.contains('ev-tl-scroll')) return;
    if (tl.follow) setFollow(false);
  }, true);
  tlEl.addEventListener('click', (e) => {
    const a = e.target.closest('[data-tl]');
    if (a) { tlAction(a.dataset.tl); return; }
    const oc = e.target.closest('[data-occ]');
    if (oc) {
      tl.sel = tl.sel === oc.dataset.occ ? '' : oc.dataset.occ;
      renderTimeline(Date.now());
      if (tl.sel) root.querySelector('#ev-tl-detail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  // "Avisar": vira favorito e liga o aviso (pede a permissão de notificação, se o navegador tiver)
  root.querySelector('#ev-tl-detail')?.addEventListener('click', (e) => {
    const nb = e.target.closest('[data-notify]');
    if (nb) {
      e.stopPropagation();
      favs.add(nb.dataset.notify);
      store.set(FAV_KEY, [...favs]);
      alert.on = true;
      store.set(ALERT_KEY, alert);
      const redo = () => renderAll();
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(redo, redo);
      else redo();
      return;
    }
    if (e.target.closest('[data-tl="close"]')) { tl.sel = ''; renderTimeline(Date.now()); }
  });
  // limpa os ouvintes da janela quando a página sai
  const cleanTl = setInterval(() => {
    if (root.isConnected) return;
    clearInterval(cleanTl);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  }, 5000);

  // ---------------------------------------------------------------- ciclo de dia e noite (ao lado do relógio)
  function renderCycle(now) {
    if (!cycle || !cycleEl) return;
    const occ = occurrences(cycle, now - 3 * 60 * MIN, now + 3 * 60 * MIN);
    const cur = occ.find((o) => o.start <= now && o.end > now);
    const nxt = occ.find((o) => o.start > now);
    if (!cur) { cycleEl.textContent = ''; return; }
    const name = (o) => tr(`ev.cycle.${segOf(o).name}`, segOf(o).name);
    cycleEl.textContent = `${CYCLE_ICON[segOf(cur).name] || ''} ${name(cur)}${nxt ? ` · ${t('ev.cycleNext', { name: name(nxt).toLowerCase(), t: fmtSpan(nxt.start - now) })}` : ''}`;
  }

  // ---------------------------------------------------------------- aviso antes dos favoritos
  function collectUpcoming(now) {
    upcomingFav = favs.size ? groups.filter((g) => g.kind !== 'cycle' && groupHasFav(g))
      .flatMap((g) => occurrences(g, now, now + 2 * 60 * MIN))
      .filter((o) => o.start > now && favs.has(favKey(o))) : [];
  }
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(showToast.tm);
    showToast.tm = setTimeout(() => { toastEl.hidden = true; }, 20000);
  }
  function checkAlerts(now) {
    if (!alert.on) return;
    for (const o of upcomingFav) {
      const left = o.start - now;
      const key = favKey(o);
      const id = `${key}@${o.start}`;
      if (left <= 0 || left > alert.lead * MIN || notified.has(id) || isDone(key)) continue;
      notified.add(id);
      const msg = t('ev.alertMsg', { name: segOf(o).name, t: fmtSpan(left) });
      showToast(`🔔 ${msg}`);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification(t('ev.title'), { body: msg, tag: id, icon: 'assets/img/nav-hexagon.svg'}); } catch (e) { /* alguns celulares só aceitam via service worker */ }
      }
    }
  }

  function renderAll() {
    const now = Date.now();
    renderCats();
    renderTools();
    renderHero(now);
    renderNext(now);
    renderTable(now);
    renderTimeline(now);
    collectUpcoming(now);
    tick();
    syncUrl();
  }

  // a cada segundo: relógio, contagens e aviso; a cada minuto (ou quando um evento começa/termina): tudo de novo
  let lastMinute = Math.floor(Date.now() / MIN);
  function tick() {
    const now = Date.now();
    clockT.textContent = new Date(now).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    clockZ.textContent = tzLabel();
    renderCycle(now);
    moveNow(now);
    root.querySelectorAll('.ev-status[data-start]').forEach((el) => {
      const o = { start: Number(el.dataset.start), end: Number(el.dataset.end) };
      el.textContent = `${o.start <= now ? `${t('ev.now')} · ` : ''}${statusText(o, now)}`;
    });
    checkAlerts(now);
  }
  const timer = setInterval(() => {
    if (!root.isConnected) { clearInterval(timer); return; }
    const m = Math.floor(Date.now() / MIN);
    if (m !== lastMinute) { lastMinute = m; renderAll(); } else tick();
  }, 1000);

  catsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    state.focus = '';
    renderAll();
  });

  // ☆, ✓, grupos e "só favoritos" (um ouvinte só para a página inteira)
  root.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const k = fav.dataset.fav;
      if (favs.has(k)) favs.delete(k); else favs.add(k);
      store.set(FAV_KEY, [...favs]);
      renderAll();
      return;
    }
    const dn = e.target.closest('[data-done]');
    if (dn) {
      const k = dn.dataset.done;
      const today = utcDay(Date.now());
      // limpa marcas de dias anteriores
      done = Object.fromEntries(Object.entries(done).filter(([, d]) => d === today));
      if (done[k] === today) delete done[k]; else done[k] = today;
      store.set(DONE_KEY, done);
      renderAll();
      return;
    }
    const fold = e.target.closest('[data-fold]');
    if (fold) {
      const c = fold.dataset.fold;
      if (folded.has(c)) folded.delete(c); else folded.add(c);
      store.set(FOLD_KEY, [...folded]);
      renderTimeline(Date.now());
      return;
    }
    if (e.target.closest('[data-fav-only]')) {
      state.onlyFav = !state.onlyFav;
      renderAll();
    }
  });
  toolsEl.addEventListener('change', async (e) => {
    if (e.target.matches('[data-alert-on]')) {
      alert.on = e.target.checked;
      if (alert.on && 'Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (err) { /* navegador antigo */ }
      }
      store.set(ALERT_KEY, alert);
      renderTools();
    } else if (e.target.matches('[data-alert-lead]')) {
      alert.lead = Number(e.target.value) || 10;
      store.set(ALERT_KEY, alert);
    }
  });
  // guarda quais etapas estão abertas ("toggle" não borbulha: captura)
  root.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.matches?.('details[data-steps]')) return;
    if (d.open) openSteps.add(d.dataset.steps); else openSteps.delete(d.dataset.steps);
  }, true);

  renderAll();
  if (state.focus) {
    const el = root.querySelector(`#ev-g-${CSS.escape(state.focus)}`);
    if (el) { el.scrollIntoView({ block: 'center' }); return { keepScroll: true }; }
  }
  return null;
}

export const _test = { occurrences, tr, initials };
