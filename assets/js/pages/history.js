// História e instâncias (#historia): temporadas da história com cada capítulo e as missões com os objetivos,
// masmorras com os caminhos, raids com alas e chefes, world bosses e baús de mapa (ligados à aba de eventos) e o
// crafting diário. Dados: assets/data/extra/pve/*.json (tools/build_gw2_extra.py, API oficial). As missões
// (quests.json, ~600 KB) só são baixadas na aba História.
// Endereço: #historia?tab=story&season=<id>&q=busca  ·  #historia?tab=dungeons|raids|open
import { t } from '../i18n.js?v=gw-d0d3602f';
import { loadData, esc, normalize, chatButton } from '../data.js?v=gw-d0d3602f';
import { openItemModal } from '../crafting.js?v=gw-d0d3602f';
import { loadItemIndex } from './items.js?v=gw-d0d3602f';

const TABS = ['story', 'dungeons', 'raids', 'open'];
const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const SMALL = new Set(['of', 'the', 'and', 'in', 'a', 'to']);
// "ascalonian_catacombs" -> "Ascalonian Catacombs"; "heros" -> "Hero's"
export function humanize(id) {
  return String(id).split('_').map((w, i) => {
    if (w === 'heros') return "Hero's";
    if (/^(ii|iii|iv)$/.test(w)) return w.toUpperCase();
    if (i > 0 && SMALL.has(w)) return w;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}
const squash = (s) => normalize(String(s)).replace(/[^a-z0-9]/g, '');

export async function initHistoryPage(root, params) {
  const tabsEl = root.querySelector('#hist-tabs');
  const main = root.querySelector('#hist-main');
  let tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'story';
  let season = params.get('season') || '';
  let query = params.get('q') || '';
  const data = {};
  const load = async (k) => { if (!data[k]) data[k] = await loadData(`extra/pve/${k}`); return data[k]; };

  const syncUrl = () => {
    const sp = new URLSearchParams({ tab });
    if (tab === 'story' && season) sp.set('season', season);
    if (tab === 'story' && query) sp.set('q', query);
    history.replaceState(null, '', `#historia?${sp}`);
  };

  // ---------------------------------------------------------------- história
  async function renderStory() {
    const [seasons, stories, quests] = await Promise.all([load('story-seasons'), load('stories'), load('quests')]);
    const ordered = [...seasons].sort((a, b) => a.order - b.order);
    if (!ordered.some((s) => s.id === season)) season = ordered[0]?.id || '';
    const storyById = new Map(stories.map((s) => [s.id, s]));
    const questsBy = new Map();
    quests.forEach((q) => { if (!questsBy.has(q.story)) questsBy.set(q.story, []); questsBy.get(q.story).push(q); });
    questsBy.forEach((l) => l.sort((a, b) => a.level - b.level || a.id - b.id));

    const q = normalize(query.trim());
    const questHit = (x) => normalize(`${x.name} ${(x.goals || []).map((g) => `${g.a} ${g.c}`).join(' ')}`).includes(q);
    // com busca: procura em todas as temporadas; sem busca: só a temporada escolhida
    const list = q
      ? stories.filter((s) => normalize(`${s.name} ${s.desc || ''}`).includes(q) || (questsBy.get(s.id) || []).some(questHit))
      : (ordered.find((s) => s.id === season)?.stories || []).map((id) => storyById.get(id)).filter(Boolean);
    const seasonName = (id) => seasons.find((s) => s.id === id)?.name || '';

    const storyHtml = (s) => {
      const qs = (questsBy.get(s.id) || []).filter((x) => !q || questHit(x) || normalize(s.name).includes(q));
      const metaParts = [s.time, s.level ? t('craft.level', { n: s.level }) : '', (s.races || []).join(', '), q ? seasonName(s.season) : ''].filter(Boolean);
      return `<details class="hist-story"${q ? ' open' : ''}>
        <summary><strong>${esc(s.name)}</strong>${metaParts.length ? ` <small>${esc(metaParts.join(' · '))}</small>` : ''}<span class="hist-n">${esc(t('hist.nQuests', { n: qs.length }))}</span></summary>
        <div class="hist-story-body">
          ${s.desc ? `<p class="hist-desc">${esc(s.desc)}</p>` : ''}
          ${s.chapters?.length ? `<p class="hist-chapters"><strong>${esc(t('hist.chapters'))}:</strong> ${esc(s.chapters.join(' · '))}</p>` : ''}
          ${qs.length ? `<ol class="hist-quests">${qs.map((x) => `<li class="hist-quest">
              <div class="hist-quest-head"><strong>${esc(x.name)}</strong>${x.level ? ` <small>${esc(t('craft.level', { n: x.level }))}</small>` : ''}</div>
              ${(x.goals || []).length ? `<ul class="hist-goals">${x.goals.map((g) => `<li><span class="hist-goal-a">${esc(g.a)}</span>${g.c ? `<details class="hist-goal-c"><summary>${esc(t('hist.done'))}</summary><p>${esc(g.c)}</p></details>` : ''}</li>`).join('')}</ul>` : ''}
            </li>`).join('')}</ol>` : `<p class="hist-desc">${esc(t('hist.noQuests'))}</p>`}
        </div>
      </details>`;
    };

    main.innerHTML = `
      <div class="items-filters itm-filters">
        <input type="search" id="hist-search" class="items-search-input" value="${esc(query)}" placeholder="${esc(t('hist.search'))}" aria-label="${esc(t('hist.search'))}" />
        <div class="items-stats"><span>${esc(t('hist.nStories', { n: list.length }))}</span></div>
      </div>
      ${q ? '' : `<div class="itm-quick hist-seasons" role="group" aria-label="${esc(t('hist.seasons'))}">${ordered.map((s) => `<button type="button" class="guide-chip" data-season="${esc(s.id)}" aria-pressed="${s.id === season}">${esc(s.name)}</button>`).join('')}</div>`}
      <div class="hist-list">${list.map(storyHtml).join('') || `<div class="items-no-results">${esc(t('common.noResults'))}</div>`}</div>`;
    const input = main.querySelector('#hist-search');
    let deb;
    input.addEventListener('input', () => {
      clearTimeout(deb);
      deb = setTimeout(async () => {
        query = input.value;
        const pos = input.selectionStart;
        syncUrl();
        await renderStory();
        const again = main.querySelector('#hist-search');
        again.focus();
        again.setSelectionRange(pos, pos);
      }, 250);
    });
  }

  // ---------------------------------------------------------------- masmorras
  async function renderDungeons() {
    const list = await load('dungeons');
    main.innerHTML = `<div class="hist-cards">${list.map((d) => `<article class="guide-tool hist-card">
        <h2 class="hist-h2">${esc(humanize(d.id))}</h2>
        <ul class="hist-paths">${d.paths.map((p) => `<li><span class="itm-tag${p.type === 'Story' ? ' itm-tag-armory' : ''}">${esc(p.type === 'Story' ? t('hist.story') : t('hist.explorable'))}</span> ${esc(p.type === 'Story' ? t('hist.storyMode') : humanize(p.id))}</li>`).join('')}</ul>
      </article>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- raids
  async function renderRaids() {
    const list = await load('raids');
    main.innerHTML = `<div class="hist-cards">${list.map((r) => `<article class="guide-tool hist-card hist-raid">
        <h2 class="hist-h2">${esc(humanize(r.id))}</h2>
        ${r.wings.map((w, i) => `<div class="hist-wing"><h3 class="hist-h3">${esc(t('hist.wingN', { n: i + 1 }))}: ${esc(humanize(w.id))}</h3>
          <ol class="hist-paths">${w.events.map((e) => `<li><span class="itm-tag${e.type === 'Boss' ? ' itm-tag-tp' : ''}">${esc(e.type === 'Boss' ? t('hist.boss') : t('hist.checkpoint'))}</span> ${esc(humanize(e.id))}</li>`).join('')}</ol></div>`).join('')}
      </article>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- world bosses, baús de mapa e crafting diário
  async function renderOpen() {
    const [bosses, chests, daily, events, idx] = await Promise.all([load('worldbosses'), load('mapchests'), load('dailycrafting'),
      loadData('events').catch(() => ({ groups: [] })), loadItemIndex().catch(() => ({ r: [] }))]);
    const segs = [];
    events.groups.forEach((g) => Object.values(g.segs || {}).forEach((s) => segs.push({ ...s, cat: g.cat, group: g })));
    const findBoss = (id) => {
      const k = squash(humanize(id));
      return segs.find((s) => s.group.kind === 'boss' && (k.includes(squash(s.name)) || squash(s.name).includes(k)));
    };
    const findMap = (id) => {
      const k = squash(humanize(id.replace(/_heros_choice_chest$/, '')));
      return events.groups.find((g) => squash(g.zone) === k) || segs.find((s) => squash(s.zone || '') === k)?.group;
    };
    // nome da API x nome do item: "lump_of_mithrilium" é "Lump of Mithrillium" (por isso ll -> l dos dois lados)
    const loose = (x) => squash(x).replace(/(.)\1/g, '$1');
    const itemByName = new Map(idx.r.map((r) => [loose(r[1]), r[0]]));
    const evLink = (cat) => `<a class="guide-chip hist-ev" href="#eventos?cat=${esc(cat || 'all')}">${esc(t('hist.seeTimes'))}</a>`;
    main.innerHTML = `
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hist.worldBosses'))}</h2>
        <p class="hist-desc">${esc(t('hist.worldBossesHint'))}</p>
        <div class="hist-cards">${bosses.map((id) => {
          const s = findBoss(id);
          return `<article class="hist-card hist-boss"><h3 class="hist-h3">${esc(s?.name || humanize(id))}</h3>
            ${s ? `<p class="hist-desc">${esc([s.zone, s.level ? t('craft.level', { n: s.level }) : ''].filter(Boolean).join(' · '))}</p>
              <div class="hist-actions">${s.wp ? chatButton(s.wp, 'Waypoint') : ''}${evLink(s.cat)}</div>` : `<div class="hist-actions">${evLink('all')}</div>`}
          </article>`;
        }).join('')}</div></section>
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hist.mapChests'))}</h2>
        <p class="hist-desc">${esc(t('hist.mapChestsHint'))}</p>
        <ul class="hist-chests">${chests.map((id) => {
          const g = findMap(id);
          const map = g?.zone || humanize(id.replace(/_heros_choice_chest$/, ''));
          return `<li><span>${esc(map)}</span>${g ? `<a href="#eventos?cat=${esc(g.cat)}">${esc(t('hist.seeMeta'))}</a>` : ''}</li>`;
        }).join('')}</ul></section>
      <section class="guide-tool hist-sec"><h2 class="hist-h2">${esc(t('hist.daily'))}</h2>
        <p class="hist-desc">${esc(t('hist.dailyHint'))}</p>
        <ul class="hist-chests">${daily.map((id) => {
          const item = itemByName.get(loose(humanize(id)));
          return `<li>${item ? `<button type="button" class="hist-item" data-item-id="${item}">${esc(humanize(id))}</button>` : `<span>${esc(humanize(id))}</span>`}</li>`;
        }).join('')}</ul></section>`;
  }

  async function render() {
    tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    main.innerHTML = `<p class="wb-empty">${esc(t('site.loading'))}</p>`;
    try {
      await ({ story: renderStory, dungeons: renderDungeons, raids: renderRaids, open: renderOpen })[tab]();
    } catch (e) {
      main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    }
  }

  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    syncUrl();
    render();
  });
  main.addEventListener('click', (e) => {
    const s = e.target.closest('[data-season]');
    if (s) { season = s.dataset.season; syncUrl(); render(); return; }
    const it = e.target.closest('[data-item-id]');
    if (it) openItemModal(it.dataset.itemId);
  });
  await render();
  return null;
}

export const _test = { humanize };
