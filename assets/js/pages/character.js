// Personagem (#personagem): a conta e os personagens de quem cola uma chave de API do Guild Wars 2.
//
// REGRA DE SEGURANÇA (não mudar sem falar com o dono do site):
// - a chave fica só no navegador da pessoa (localStorage, chave KEY_STORE) e some com o botão "Apagar chave";
// - a chave vai só para api.guildwars2.com, como ?access_token= da própria chamada (a API não aceita o cabeçalho
//   Authorization vindo de outro site: a checagem de CORS dele dá 404). Ela nunca entra no endereço da página
//   (location/hash), nunca vai para um servidor nosso e nunca vai para o Analytics (analytics.js só manda o nome da página);
// - as mensagens de erro nunca mostram o endereço da chamada, só o código de erro;
// - o nome do personagem escolhido também não vai para o endereço da página.
// Chaves do GW2 só leem dados: não dá para gastar, vender ou mudar nada na conta com elas.
import { t, tCount, locale } from '../i18n.js?v=gw-1683410c';
import { esc, fmtNum, gwIcon, loadData, skillCard } from '../data.js?v=gw-1683410c';
import { coins } from './tp.js?v=gw-1683410c';
import { regionLabel } from './masteries.js?v=gw-1683410c';
import { openItemModal } from '../crafting.js?v=gw-1683410c';

const API = 'https://api.guildwars2.com/v2/';
const KEY_STORE = 'gw2-api-key';
const KEY_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{20}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
const SCHEMA = '2022-03-23T19:00:00.000Z';   // formato dos personagens com build_tabs e equipment_tabs

// permissões que a página usa (a chave "account" é obrigatória; as outras liberam partes da página)
export const PERMS = ['account', 'characters', 'builds', 'inventories', 'progression', 'wallet'];

const SLOT_GROUPS = [
  ['armor', ['Helm', 'Shoulders', 'Coat', 'Gloves', 'Leggings', 'Boots']],
  ['weapons', ['WeaponA1', 'WeaponA2', 'WeaponB1', 'WeaponB2']],
  ['trinkets', ['Backpack', 'Accessory1', 'Accessory2', 'Amulet', 'Ring1', 'Ring2', 'Relic']],
  ['aquatic', ['HelmAquatic', 'WeaponAquaticA', 'WeaponAquaticB']],
  ['tools', ['Sickle', 'Axe', 'Pick', 'FishingRod', 'PowerCore', 'SensoryArray', 'ServiceChip']]
];

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const readKey = () => { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } };
const saveKey = (k) => { try { localStorage.setItem(KEY_STORE, k); } catch (e) { /* modo privado: fica só nesta aba */ } };
const dropKey = () => { try { localStorage.removeItem(KEY_STORE); } catch (e) { /* ignora */ } };

// erro da API sem o endereço da chamada (o endereço tem a chave)
class ApiError extends Error {
  constructor(status, text) { super(`HTTP ${status}`); this.status = status; this.text = text || ''; }
}

async function call(path, key) {
  const sep = path.includes('?') ? '&' : '?';
  let r;
  try {
    r = await fetch(`${API}${path}${key ? `${sep}access_token=${encodeURIComponent(key)}` : ''}`, {
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
    });
  } catch (e) {
    throw new ApiError(0, '');
  }
  if (!r.ok) {
    let text = '';
    try { text = (await r.json()).text || ''; } catch (e) { /* sem corpo */ }
    throw new ApiError(r.status, text);
  }
  return r.json();
}

// pedidos públicos em lotes de 200 (itens, especializações, traits...)
async function many(endpoint, ids) {
  const list = [...new Set(ids.filter((x) => x != null))];
  const out = new Map();
  for (let i = 0; i < list.length; i += 200) {
    try {
      (await call(`${endpoint}?ids=${list.slice(i, i + 200).join(',')}`)).forEach((o) => out.set(o.id, o));
    } catch (e) { /* sem ícone/nome: a página mostra o número */ }
  }
  return out;
}

export function errorText(e) {
  if (!(e instanceof ApiError)) return t('char.err.generic');
  if (e.status === 0) return t('char.err.network');
  if (e.status === 401 || /invalid (access )?(token|key)/i.test(e.text)) return t('char.err.invalid');
  if (e.status === 403) return t('char.err.scope');
  if (e.status === 429) return t('char.err.rate');
  if (e.status >= 500) return t('char.err.down');
  return t('char.err.generic');
}

// usados pelo Crafting ("Usar o que tenho na conta"): a mesma chave salva aqui e a mesma chamada segura
export { readKey as readApiKey, call as apiCall };

const fmtHours = (sec) => t('char.hours', { n: fmtNum(Math.floor((sec || 0) / 3600), 0) });
const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString(locale()); } catch (e) { return ''; } };

export async function initCharacterPage(root) {
  const input = root.querySelector('#char-key-input');
  const msg = root.querySelector('#char-key-msg');
  const out = root.querySelector('#char-out');
  const showBtn = root.querySelector('#char-key-show');
  const useBtn = root.querySelector('#char-key-use');
  const delBtn = root.querySelector('#char-key-del');
  root.querySelector('#char-perms-help').innerHTML = PERMS.map((p) => `<li><code>${p}</code> ${esc(t(`char.perm.${p}`))}</li>`).join('');

  let run = 0;          // cada "Usar chave" invalida o que ainda está carregando da chave anterior
  let chars = [];
  let lookups = null;

  const setMsg = (text, kind = '') => { msg.textContent = text; msg.className = `char-key-msg${kind ? ` is-${kind}` : ''}`; };
  const syncDel = () => { delBtn.hidden = !readKey() && !input.value; };

  showBtn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    showBtn.textContent = t(show ? 'char.hide' : 'char.show');
  });
  delBtn.addEventListener('click', () => {
    run++;
    dropKey();
    input.value = '';
    input.type = 'password';
    showBtn.textContent = t('char.show');
    out.innerHTML = '';
    chars = [];
    setMsg(t('char.deleted'), 'ok');
    syncDel();
  });
  useBtn.addEventListener('click', () => start(input.value.trim()));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') start(input.value.trim()); });
  input.addEventListener('input', syncDel);

  async function start(key) {
    const my = ++run;
    out.innerHTML = '';
    if (!key) { setMsg(t('char.err.empty'), 'err'); return; }
    if (!KEY_RE.test(key)) { setMsg(t('char.err.format'), 'err'); return; }
    setMsg(t('char.checking'));
    let info;
    try {
      info = await call('tokeninfo', key);
    } catch (e) {
      if (my !== run) return;
      setMsg(errorText(e), 'err');
      return;
    }
    if (my !== run) return;
    const perms = new Set(info.permissions || []);
    if (!perms.has('account')) { setMsg(t('char.err.noAccount'), 'err'); return; }
    saveKey(key);
    syncDel();
    setMsg(t('char.ok', { name: info.name || '' }), 'ok');
    const missing = PERMS.filter((p) => !perms.has(p));
    out.innerHTML = `
      ${missing.length ? `<div class="char-warn">${esc(t('char.missing'))} ${missing.map((p) => `<code>${esc(p)}</code>`).join(' ')}</div>` : ''}
      <section class="char-box" id="char-account"><p class="gw-empty">${esc(t('site.loading'))}</p></section>
      <section class="char-box" id="char-wallet" ${perms.has('wallet') ? '' : 'hidden'}></section>
      <section class="char-box" id="char-list-box" ${perms.has('characters') ? '' : 'hidden'}>
        <h2>${esc(t('char.chars'))}</h2>
        <div class="char-list" id="char-list"><p class="gw-empty">${esc(t('site.loading'))}</p></div>
      </section>
      <section class="char-box char-detail" id="char-detail" hidden></section>`;
    loadAccount(key, perms, my);
    if (perms.has('wallet')) loadWallet(key, my);
    if (perms.has('characters')) loadCharacters(key, perms, my);
  }

  // ---------------------------------------------------------------- conta
  async function loadAccount(key, perms, my) {
    const box = out.querySelector('#char-account');
    try {
      const [acc, mast] = await Promise.all([
        call('account', key),
        perms.has('progression') ? call('account/mastery/points', key).catch(() => null) : null
      ]);
      if (my !== run) return;
      let world = '';
      if (acc.world) {
        try { world = (await call(`worlds?ids=${acc.world}`))[0]?.name || ''; } catch (e) { /* sem nome do mundo */ }
      }
      if (my !== run) return;
      const facts = [
        [t('char.created'), fmtDate(acc.created)],
        [t('char.played'), fmtHours(acc.age)],
        world && [t('char.world'), world],
        acc.fractal_level != null && [t('char.fractal'), acc.fractal_level],
        acc.wvw?.rank != null && [t('char.wvw'), fmtNum(acc.wvw.rank, 0)],
        acc.daily_ap != null && [t('char.ap'), fmtNum((acc.daily_ap || 0) + (acc.monthly_ap || 0), 0)],
        [t('char.commander'), t(acc.commander ? 'char.yes' : 'char.no')]
      ].filter(Boolean);
      const access = (acc.access || []).filter((a) => a !== 'PlayForFree').map((a) => `<span class="sk-tag">${esc(tr(`char.access.${a}`, a))}</span>`).join('');
      const totals = (mast?.totals || []).filter((x) => x.earned).map((x) => `<li><span>${esc(regionLabel(x.region))}</span><b>${esc(x.spent)}/${esc(x.earned)}</b></li>`).join('');
      box.innerHTML = `<h2>${esc(acc.name)}</h2>
        <dl class="char-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${access ? `<div class="char-access"><strong>${esc(t('char.accessTitle'))}</strong>${access}</div>` : ''}
        ${totals ? `<h3>${esc(t('char.mastery'))}</h3><ul class="char-mast">${totals}</ul>` : ''}`;
    } catch (e) {
      if (my === run) box.innerHTML = `<p class="items-error">${esc(errorText(e))}</p>`;
    }
  }

  // ---------------------------------------------------------------- carteira
  async function loadWallet(key, my) {
    const box = out.querySelector('#char-wallet');
    try {
      const wallet = (await call('account/wallet', key)).filter((w) => w.value > 0);
      const cur = await many('currencies', wallet.map((w) => w.id));
      if (my !== run) return;
      wallet.sort((a, b) => (cur.get(a.id)?.order ?? 999) - (cur.get(b.id)?.order ?? 999));
      box.innerHTML = `<h2>${esc(t('char.wallet'))}</h2>
        <ul class="char-wallet">${wallet.map((w) => {
          const c = cur.get(w.id);
          return `<li title="${esc(c?.description || '')}">${c?.icon ? gwIcon(c.icon, 'char-cur-icon', '', 24) : ''}<span>${esc(c?.name || `#${w.id}`)}</span><b>${w.id === 1 ? coins(w.value) : esc(fmtNum(w.value, 0))}</b></li>`;
        }).join('')}</ul>`;
    } catch (e) {
      if (my === run) box.innerHTML = `<h2>${esc(t('char.wallet'))}</h2><p class="items-error">${esc(errorText(e))}</p>`;
    }
  }

  // ---------------------------------------------------------------- personagens
  async function loadCharacters(key, perms, my) {
    const list = out.querySelector('#char-list');
    try {
      chars = await call(`characters?ids=all&v=${encodeURIComponent(SCHEMA)}`, key);
      if (my !== run) return;
      const profs = await many('professions', chars.map((c) => c.profession));
      if (my !== run) return;
      chars.sort((a, b) => (b.age || 0) - (a.age || 0));
      list.innerHTML = chars.length ? chars.map((c, i) => {
        const p = profs.get(c.profession);
        return `<button type="button" class="char-card" data-i="${i}">
          ${p?.icon_big ? gwIcon(p.icon_big, 'char-prof-icon', '', 40) : ''}
          <span class="char-card-body"><strong>${esc(c.name)}</strong>
          <small>${esc(t('char.lvl', { n: c.level }))} · ${esc(tr(`char.race.${c.race}`, c.race))} · ${esc(c.profession)}</small>
          <small>${esc(fmtHours(c.age))} · ${esc(tCount('char.deaths', c.deaths || 0))}</small></span>
        </button>`;
      }).join('') : `<p class="gw-empty">${esc(t('char.noChars'))}</p>`;
      list.onclick = (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        list.querySelectorAll('.char-card').forEach((x) => x.classList.toggle('is-active', x === b));
        showCharacter(chars[Number(b.dataset.i)], perms, profs, my);
      };
    } catch (e) {
      if (my === run) list.innerHTML = `<p class="items-error">${esc(errorText(e))}</p>`;
    }
  }

  async function showCharacter(c, perms, profs, my) {
    const box = out.querySelector('#char-detail');
    box.hidden = false;
    box.innerHTML = `<p class="gw-empty">${esc(t('site.loading'))}</p>`;
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const eqTab = c.active_equipment_tab || 1;
    const equip = (c.equipment || []).filter((e) => !e.tabs || e.tabs.includes(eqTab));
    const build = (c.build_tabs || []).find((b) => b.is_active)?.build || (c.build_tabs || [])[0]?.build;
    const specs = (build?.specializations || []).filter((s) => s.id);
    const sk = build?.skills || {};
    const skillIds = [sk.heal, ...(sk.utilities || []), sk.elite].filter(Boolean);
    if (!lookups) lookups = { stats: await loadData('items/stats').catch(() => ({})) };
    const [items, specMap, traitMap, skillMap, title] = await Promise.all([
      many('items', equip.flatMap((e) => [e.id, ...(e.upgrades || []), ...(e.infusions || [])])),
      many('specializations', specs.map((s) => s.id)),
      many('traits', specs.flatMap((s) => s.traits || [])),
      many('skills', skillIds),
      c.title ? call(`titles?ids=${encodeURIComponent(c.title)}`).then((x) => x[0]).catch(() => null) : null
    ]);
    if (my !== run) return;
    const p = profs.get(c.profession);
    const bySlot = new Map(equip.map((e) => [e.slot, e]));
    const slotHtml = (slot) => {
      const e = bySlot.get(slot);
      if (!e) return '';
      const it = items.get(e.id);
      const stat = e.stats?.id ? lookups.stats[String(e.stats.id)] : '';
      const ups = [...(e.upgrades || []), ...(e.infusions || [])].map((id) => items.get(id)).filter(Boolean);
      return `<li><button type="button" class="char-slot rar-${esc(it?.rarity || 'Basic')}" data-item="${esc(e.id)}">
          ${it?.icon ? gwIcon(it.icon, 'char-item-icon', '', 40) : '<span class="char-item-icon"></span>'}
          <span><small>${esc(tr(`char.slot.${slot}`, slot))}</small><strong>${esc(it?.name || `#${e.id}`)}</strong>
          ${stat ? `<em>${esc(stat)}</em>` : ''}
          ${ups.length ? `<span class="char-ups">${ups.map((u) => gwIcon(u.icon, 'char-up-icon', u.name, 20)).join('')}</span>` : ''}</span>
        </button></li>`;
    };
    const groups = SLOT_GROUPS.map(([g, slots]) => {
      const html = slots.map(slotHtml).join('');
      return html ? `<div class="char-eq-group"><h4>${esc(t(`char.eq.${g}`))}</h4><ul class="char-eq">${html}</ul></div>` : '';
    }).join('');
    const specHtml = specs.map((s) => {
      const sp = specMap.get(s.id);
      const tr3 = (s.traits || []).map((id) => traitMap.get(id)).filter(Boolean);
      return `<li class="char-spec">
          <a href="#build-maker?prof=${esc(c.profession.toLowerCase())}&spec=${esc(s.id)}">${sp?.icon ? gwIcon(sp.icon, 'char-spec-icon', '', 36) : ''}<strong>${esc(sp?.name || `#${s.id}`)}</strong></a>
          <span class="char-traits">${tr3.map((x) => `<span title="${esc(x.name)}">${gwIcon(x.icon, 'char-trait-icon', x.name, 28)}<small>${esc(x.name)}</small></span>`).join('')}</span>
        </li>`;
    }).join('');
    const skillsHtml = skillIds.map((id) => skillMap.get(id)).filter(Boolean)
      .map((s) => `<span class="char-skill" title="${esc(s.name)}">${gwIcon(s.icon, 'char-skill-icon', s.name, 40)}<small>${esc(s.name)}</small></span>`).join('');
    const bs = c.backstory?.length ? await loadBackstory().catch(() => null) : null;
    if (my !== run) return;
    const backHtml = bs ? c.backstory.map((id) => bs.a.get(id)).filter(Boolean).map((x) => {
      const q = bs.q.find((y) => y.id === x.q);
      return `<li><small>${esc(q ? qTitle(q) : '')}</small> <strong>${esc(x.title)}</strong>${x.journal ? `<br><span class="pw-muted">${esc(x.journal)}</span>` : ''}</li>`;
    }).join('') : '';
    const crafting = (c.crafting || []).map((d) => `<li class="${d.active ? 'is-active' : ''}"><span>${esc(tr(`rec.disc.${d.discipline}`, d.discipline))}</span><b>${esc(d.rating)}</b></li>`).join('');
    const facts = [
      [t('char.lvl', { n: c.level }), ''],
      [tr(`char.race.${c.race}`, c.race), tr(`char.gender.${c.gender}`, c.gender)],
      [t('char.played'), fmtHours(c.age)],
      [t('char.createdChar'), fmtDate(c.created)],
      [t('char.deathsTitle'), fmtNum(c.deaths || 0, 0)]
    ];
    box.innerHTML = `<header class="char-detail-head">
        ${p?.icon_big ? gwIcon(p.icon_big, 'char-prof-icon', '', 56) : ''}
        <div><h2>${esc(c.name)}</h2>
        <span class="gp-sub">${esc(c.profession)}${title?.name ? ` · ${esc(title.name)}` : ''}</span>
        <ul class="char-chips">${facts.map(([a, b]) => `<li>${esc(a)}${b ? ` <b>${esc(b)}</b>` : ''}</li>`).join('')}</ul></div>
      </header>
      ${build ? `<h3>${esc(t('char.build'))}${build.name ? ` · ${esc(build.name)}` : ''}</h3>
        <ul class="char-specs">${specHtml}</ul>
        ${skillsHtml ? `<div class="char-skills">${skillsHtml}</div>` : ''}`
        : `<p class="char-warn">${esc(t(perms.has('builds') ? 'char.noBuild' : 'char.needBuilds'))}</p>`}
      <h3>${esc(t('char.equipment'))}</h3>
      ${groups || `<p class="char-warn">${esc(t(perms.has('inventories') && perms.has('builds') ? 'char.noEquip' : 'char.needInv'))}</p>`}
      ${crafting ? `<h3>${esc(t('char.crafting'))}</h3><ul class="char-craft">${crafting}</ul>` : ''}
      ${backHtml ? `<h3>${esc(t('char.backstory'))}</h3><ul class="hist-goals char-back">${backHtml}</ul>` : ''}`;
    box.onclick = (e) => {
      const b = e.target.closest('[data-item]');
      if (b) openItemModal(Number(b.dataset.item));
    };
  }

  // ---------------------------------------------------------------- raças e história pessoal (sem chave)
  // assets/data/extra/extras/races-full.json (skills raciais completas) e backstory-questions/answers.json
  let backstory = null;
  const loadBackstory = async () => {
    if (!backstory) {
      const [q, a, races] = await Promise.all([loadData('extra/extras/backstory-questions'), loadData('extra/extras/backstory-answers'), loadData('extra/extras/races-full')]);
      backstory = { q, a: new Map(a.map((x) => [x.id, x])), races };
    }
    return backstory;
  };
  const qTitle = (q) => q.title || q.desc || '';
  const questionHtml = (q, b) => `<details class="hist-story"><summary><strong>${esc(qTitle(q))}</strong>${q.prof ? ` <small>${esc(q.prof.join(', '))}</small>` : ''}<span class="hist-n">${esc(t('char.nAnswers', { n: q.answers.length }))}</span></summary>
      <div class="hist-story-body">${q.title && q.desc ? `<p class="hist-desc">${esc(q.desc)}</p>` : ''}
        <ul class="hist-goals">${q.answers.map((id) => b.a.get(id)).filter(Boolean).map((x) => `<li><strong>${esc(x.title)}</strong>: ${esc(x.desc || '')}${x.journal ? `<br><small class="pw-muted">${esc(x.journal)}</small>` : ''}</li>`).join('')}</ul>
      </div></details>`;
  async function renderRef(race) {
    const racesEl = root.querySelector('#char-ref-races');
    const body = root.querySelector('#char-ref-body');
    let b;
    try { b = await loadBackstory(); } catch (e) { body.innerHTML = `<p class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</p>`; return; }
    const ids = [...b.races.map((r) => r.id), 'prof'];
    racesEl.innerHTML = ids.map((id) => `<button type="button" class="guide-chip" data-race="${id}" aria-pressed="${id === race}">${esc(id === 'prof' ? t('char.refProf') : tr(`char.race.${id}`, id))}</button>`).join('');
    if (race === 'prof') {
      body.innerHTML = `<h3>${esc(t('char.refQuestions'))}</h3><div class="hist-list">${b.q.filter((q) => !q.races).map((q) => questionHtml(q, b)).join('')}</div>`;
      return;
    }
    const r = b.races.find((x) => x.id === race);
    body.innerHTML = `<h3>${esc(t('char.refSkills', { r: tr(`char.race.${race}`, race) }))}</h3>
      <div class="sk-grid">${(r?.skills || []).map((s) => skillCard(s, { tags: [{ text: tr(`prof.slot.${s.slot}`, s.slot || ''), cls: 'is-key' }] })).join('')}</div>
      <h3>${esc(t('char.refQuestions'))}</h3>
      <div class="hist-list">${b.q.filter((q) => (q.races || []).includes(race)).map((q) => questionHtml(q, b)).join('')}</div>`;
  }
  root.querySelector('#char-ref-races').addEventListener('click', (e) => {
    const b = e.target.closest('[data-race]');
    if (b) renderRef(b.dataset.race);
  });
  renderRef('Human');

  // chave já guardada neste navegador: entra direto
  const saved = readKey();
  syncDel();
  if (saved) {
    input.value = saved;
    start(saved);
  }
  return null;
}
