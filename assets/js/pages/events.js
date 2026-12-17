// World bosses e eventos (#eventos): o que está acontecendo agora, o que vem a seguir (com contagem regressiva),
// a tabela de world bosses do dia e uma linha do tempo das próximas horas, tudo no fuso horário de quem abre.
// Dados: assets/data/events.json (tools/build_events.py), agenda de um dia em minutos UTC que se repete todo dia,
// e assets/data/map/links.json (tools/build_gw2_links.py): conquistas ligadas, fotos dos bosses e quem está no mapa.
// No topo, o destaque mostra o próximo world boss e o próximo metaevento, com o local no Mapa interativo.
// Endereço: #eventos?cat=hot&g=hot-ab (g destaca um grupo na linha do tempo)
import { t, getLang, locale } from '../i18n.js?v=gw-c92f238e';
import { loadData, esc, chatButton } from '../data.js?v=gw-c92f238e';

const MIN = 60000;
const DAY = 1440 * MIN;
const NEXT_WINDOW = 3 * 60 * MIN;     // "a seguir": próximas 3 horas
const NEXT_MAX = 10;                  // próximos que ainda não começaram (os que estão acontecendo aparecem todos)
const TL_BEFORE = 15 * MIN;           // linha do tempo: 15 min para trás...
const TL_AFTER = 2 * 60 * MIN;        // ...e 2 horas para frente

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };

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

export async function initEventsPage(root, params) {
  const catsEl = root.querySelector('#ev-cats');
  const nextEl = root.querySelector('#ev-next');
  const heroEl = root.querySelector('#ev-hero');
  const tableEl = root.querySelector('#ev-table');
  const tlEl = root.querySelector('#ev-timeline');
  const clockT = root.querySelector('#ev-clock-time');
  const clockZ = root.querySelector('#ev-clock-tz');
  let data;
  let links = { ev: {}, photos: {}, onmap: [] };
  try {
    [data, links] = await Promise.all([loadData('events'), loadData('map/links').catch(() => links)]);
  } catch (e) {
    nextEl.innerHTML = `<li class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</li>`;
    return null;
  }
  const groups = data.groups;
  const state = {
    cat: params?.get('cat') && (params.get('cat') === 'all' || data.cats.includes(params.get('cat'))) ? params.get('cat') : 'all',
    focus: params?.get('g') || ''
  };
  const gName = (g) => (getLang() === 'en' ? g.name_en : g.name_pt);
  const segOf = (o) => o.g.segs[String(o.r)];
  const shown = () => groups.filter((g) => state.cat === 'all' || g.cat === state.cat);

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.cat !== 'all') q.set('cat', state.cat);
    if (state.focus) q.set('g', state.focus);
    history.replaceState(null, '', `#eventos${q.toString() ? `?${q}` : ''}`);
  }

  function renderCats() {
    const n = (c) => groups.filter((g) => c === 'all' || g.cat === c).length;
    catsEl.innerHTML = ['all', ...data.cats].filter((c) => n(c)).map((c) => `<button type="button" class="guide-chip${state.cat === c ? ' is-active' : ''}" aria-pressed="${state.cat === c}" data-cat="${c}">${esc(t(`ev.cat.${c}`))} <small>${n(c)}</small></button>`).join('');
  }

  function evMeta(o) {
    const s = segOf(o);
    const zone = s.zone || o.g.zone;
    return [gName(o.g), zone && zone !== s.name && zone !== gName(o.g) ? zone : '', s.level ? t('ev.level', { n: s.level }) : ''].filter(Boolean).join(' · ');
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
    return `<article class="ev-hero-card${live ? ' is-live' : ''}">
        <div class="ev-hero-photo${photo ? '' : ' is-empty'}">${photo ? `<img src="${esc(photo)}" alt="${esc(s.name)}" loading="lazy" />` : `<span>${esc(t('ev.noPhoto'))}</span>`}</div>
        <div class="ev-hero-body">
          <small class="ev-hero-kind">${esc(t(`ev.hero.${kind}${live ? 'Live' : ''}`))}</small>
          <h2>${esc(s.name)}</h2>
          <span class="ev-hero-meta">${esc(evMeta(o))}</span>
          <span class="ev-status ev-hero-when${live ? ' is-live' : ''}" data-start="${o.start}" data-end="${o.end}">${live ? `${esc(t('ev.now'))} · ` : ''}${esc(statusText(o, now))}</span>
          <span class="ev-hero-time">${esc(fmtTime(o.start))}–${esc(fmtTime(o.end))}</span>
          <div class="ev-hero-actions">${chatButton(s.wp, t('ev.wp'), t('ev.wpTitle'))}${mapLink(s.name, 'ev-map-link is-btn')}</div>
          <p class="ev-hero-rew"><strong>${esc(t('ev.rewTitle'))}</strong> ${esc(t(rewKey))}</p>
          ${ach.length ? `<p class="ev-hero-ach"><strong>${esc(t('ev.achTitle'))}</strong> ${ach.map(([aid, cat, n]) => `<a href="#conquistas?cat=${cat}&a=${aid}">${esc(n)}</a>`).join(', ')}</p>` : ''}
        </div>
      </article>`;
  }
  function renderHero(now) {
    const pick = (kind) => groups.filter((g) => g.kind === kind).flatMap((g) => occurrences(g, now, now + DAY))
      .sort((a, b) => a.start - b.start)[0];
    heroEl.innerHTML = heroCard(pick('boss'), now, 'boss') + heroCard(pick('meta'), now, 'meta');
  }

  // ---------------------------------------------------------------- agora e a seguir
  function renderNext(now) {
    const all = shown().filter((g) => g.kind !== 'cycle').flatMap((g) => occurrences(g, now, now + NEXT_WINDOW));
    const live = all.filter((o) => o.start <= now).sort((a, b) => a.end - b.end);
    const soon = all.filter((o) => o.start > now)
      .sort((a, b) => a.start - b.start || (b.g.kind === 'boss') - (a.g.kind === 'boss'))
      .slice(0, NEXT_MAX);
    const list = [...live, ...soon];
    if (!list.length) { nextEl.innerHTML = `<li class="gw-empty">${esc(t('ev.none'))}</li>`; return; }
    nextEl.innerHTML = list.map((o) => {
      const s = segOf(o);
      const live = o.start <= now;
      return `<li class="ev-item${live ? ' is-live' : ''}${o.g.hard ? ' is-hard' : ''}">
        <span class="ev-item-time">${esc(fmtTime(o.start))}</span>
        <div class="ev-item-body">
          <strong>${esc(s.name)}</strong>${o.g.hard ? ` <span class="sk-tag is-hard">${esc(t('ev.hard'))}</span>` : ''}
          <small>${esc(evMeta(o))}</small>
        </div>
        <div class="ev-item-side">
          <span class="ev-status${live ? ' is-live' : ''}" data-start="${o.start}" data-end="${o.end}">${live ? `${esc(t('ev.now'))} · ` : ''}${esc(statusText(o, now))}</span>
          ${chatButton(s.wp, t('ev.wp'), t('ev.wpTitle'))}${mapLink(s.name)}
        </div>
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
    const list = [...slots.values()].sort((a, b) => a.start - b.start);
    const nextStart = list.find((s) => s.end > now)?.start;
    const cell = (o) => {
      if (!o) return '<td></td>';
      const s = segOf(o);
      return `<td><span class="ev-boss-name">${esc(s.name)}</span>${s.zone ? `<small>${esc(s.zone)}</small>` : ''}${mapLink(s.name, 'ev-map-link is-small')}</td>`;
    };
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

  // ---------------------------------------------------------------- linha do tempo
  function renderTimeline(now) {
    const from = now - TL_BEFORE;
    const to = now + TL_AFTER;
    const pct = (ms) => ((ms - from) / (to - from)) * 100;
    const ticks = [];
    for (let m = Math.ceil(from / (30 * MIN)) * 30 * MIN; m < to; m += 30 * MIN) ticks.push(m);
    tlEl.innerHTML = `
      <div class="ev-tl-row ev-tl-head"><span class="ev-tl-label"></span><div class="ev-tl-bar">${ticks.map((m) => `<span class="ev-tl-tick" style="left:${pct(m)}%">${esc(fmtTime(m))}</span>`).join('')}</div></div>
      ${shown().map((g) => {
        const occ = occurrences(g, from, to);
        return `<div class="ev-tl-row${state.focus === g.id ? ' is-target' : ''}" id="ev-g-${esc(g.id)}">
          <span class="ev-tl-label" title="${esc(gName(g))}">${esc(gName(g))}${g.zone && g.zone !== gName(g) ? `<small>${esc(g.zone)}</small>` : ''}</span>
          <div class="ev-tl-bar">
            ${occ.map((o) => {
              const s = segOf(o);
              const l = Math.max(0, pct(o.start));
              const w = Math.min(100, pct(o.end)) - l;
              return `<span class="ev-tl-seg ev-tl-${g.kind}${o.start <= now && o.end > now ? ' is-live' : ''}" style="left:${l}%;width:${w}%" title="${esc(`${s.name} · ${fmtTime(o.start)}–${fmtTime(o.end)}`)}">${esc(s.name)}</span>`;
            }).join('')}
            <span class="ev-tl-now" style="left:${pct(now)}%"></span>
          </div>
        </div>`;
      }).join('')}`;
  }

  function renderAll() {
    const now = Date.now();
    renderCats();
    renderHero(now);
    renderNext(now);
    renderTable(now);
    renderTimeline(now);
    tick();
    syncUrl();
  }

  // a cada segundo: relógio e contagens; a cada minuto (ou quando um evento começa/termina): tudo de novo
  let lastMinute = Math.floor(Date.now() / MIN);
  function tick() {
    const now = Date.now();
    clockT.textContent = new Date(now).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    clockZ.textContent = tzLabel();
    root.querySelectorAll('.ev-status[data-start]').forEach((el) => {
      const o = { start: Number(el.dataset.start), end: Number(el.dataset.end) };
      el.textContent = `${o.start <= now ? `${t('ev.now')} · ` : ''}${statusText(o, now)}`;
    });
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

  renderAll();
  if (state.focus) {
    const el = root.querySelector(`#ev-g-${CSS.escape(state.focus)}`);
    if (el) { el.scrollIntoView({ block: 'center' }); return { keepScroll: true }; }
  }
  return null;
}

export const _test = { occurrences, tr };
