// Build Maker (#build-maker): monta uma build do Guild Wars 2 — profissão, 3 especializações com traits, armas e
// habilidades, equipamento (atributos, runa, sigils, relíquia e infusões) e o total aproximado de atributos.
// Dados: assets/data/professions.json + prof/<id>.json (habilidades e traits) e builds.json (tools/build_gw2_builds.py:
// códigos do código de chat, combinações de atributos, runas, sigils, relíquias, infusões e pets).
// Guarda: localStorage "gw2-builds" (lista) e "gw2-build-draft" (rascunho automático).
// Compartilhar: #build-maker?b=<JSON em base64url>. Código de chat: [&DQ...] (só traits, habilidades, lendas e pets:
// o jogo não guarda o equipamento no código).
import { t } from '../i18n.js?v=gw-ba52a9a8';
import { helpTip } from '../help-tip.js?v=gw-ba52a9a8';
import { loadData, esc, gwIcon, skillCard, fmtNum } from '../data.js?v=gw-ba52a9a8';
import { siteLink } from '../share.js?v=gw-ba52a9a8';

const LS_LIST = 'gw2-builds';
const LS_DRAFT = 'gw2-build-draft';
const ARMOR = ['helm', 'shoulders', 'coat', 'gloves', 'leggings', 'boots'];
const TRINKETS = ['amulet', 'ring1', 'ring2', 'acc1', 'acc2', 'back'];
const WEAPON_SLOTS = ['wA1', 'wA2', 'wB1', 'wB2'];
const ATTRS = ['Power', 'Precision', 'Toughness', 'Vitality', 'CritDamage', 'ConditionDamage', 'Healing', 'BoonDuration', 'ConditionDuration'];
const BASE_HP = { Guardian: 1645, Thief: 1645, Elementalist: 1645, Engineer: 5922, Ranger: 5922, Mesmer: 5922, Revenant: 5922, Warrior: 9212, Necromancer: 9212 };
const DEFENSE = { Heavy: 1271, Medium: 1118, Light: 967 };   // defesa da armadura ascendida completa (aproximada)
const ATTUNE = ['Fire', 'Water', 'Air', 'Earth'];
// atributos do equipamento ascendido por parte: [principal, secundário] de 3 atributos, de 4 atributos e Celestial (todos iguais)
const ASC = {
  helm: [[63, 45], [54, 30], 30], shoulders: [[47, 34], [40, 22], 22], coat: [[141, 101], [121, 67], 67],
  gloves: [[47, 34], [40, 22], 22], leggings: [[94, 67], [81, 44], 44], boots: [[47, 34], [40, 22], 22],
  amulet: [[157, 108], [137, 72], 72], ring: [[126, 85], [110, 57], 57], accessory: [[110, 74], [92, 49], 49],
  back: [[63, 40], [52, 27], 27], weapon2h: [[251, 179], [215, 118], 118], weapon1h: [[125, 90], [108, 59], 59],
};
const AQUATIC_ONLY = new Set(['Speargun', 'Trident']);

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const typeLabel = (w) => tr(`type.${w}`, w);
const attrLabel = (a) => tr(`attr.${a}`, a);

// ------------------------------------------------------------------ código de chat [&DQ...]
const b64enc = (bytes) => btoa(String.fromCharCode(...bytes));
const b64dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64url = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function encodeChatCode(st, ctx) {
  const { bd, prof } = ctx;
  const P = bd.prof[st.prof];
  const pal = (id) => (id && P.palette[id]) || 0;
  const bytes = [0x0d, P.code];
  for (let i = 0; i < 3; i++) {
    const s = st.specs[i] || {};
    const tt = s.t || [0, 0, 0];
    bytes.push(s.id || 0, (tt[0] & 3) | ((tt[1] & 3) << 2) | ((tt[2] & 3) << 4));
  }
  const sk = activeSlotSkills(st, ctx);   // [cura, u1, u2, u3, elite] (ids)
  sk.forEach((id) => { const p = pal(id); bytes.push(p & 255, p >> 8, p & 255, p >> 8); });   // terrestre e aquático iguais
  const extra = new Array(16).fill(0);
  if (st.prof === 'Ranger') {
    extra[0] = st.pets?.[0] || 0; extra[1] = st.pets?.[1] || 0; extra[2] = st.pets?.[0] || 0; extra[3] = st.pets?.[1] || 0;
  } else if (st.prof === 'Revenant') {
    const code = (lid) => bd.legends[lid] || 0;
    const [l1, l2] = st.legends || [];
    extra[0] = code(l1); extra[1] = code(l2); extra[2] = code(l1); extra[3] = code(l2);
    const inactive = (prof.legends.find((l) => l.id === l2)?.skills || []).slice(1, 4).map((s) => pal(s.id));
    [0, 1].forEach((k) => inactive.forEach((p, j) => { extra[4 + k * 6 + j * 2] = p & 255; extra[5 + k * 6 + j * 2] = p >> 8; }));
  }
  bytes.push(...extra, 0, 0);   // 0 armas e 0 trocas de habilidade (formato novo do jogo)
  return `[&${b64enc(bytes)}]`;
}

// lê o código; devolve um estado parcial (profissão, especializações, traits, habilidades, lendas, pets)
export function decodeChatCode(code, bd) {
  const m = String(code).trim().match(/^\[&([A-Za-z0-9+/=]+)\]$/);
  if (!m) throw new Error('format');
  const b = b64dec(m[1]);
  if (b[0] !== 0x0d || b.length < 44) throw new Error('format');
  const prof = Object.keys(bd.prof).find((p) => bd.prof[p].code === b[1]);
  if (!prof) throw new Error('prof');
  const P = bd.prof[prof];
  const byPal = {};
  Object.entries(P.palette).forEach(([sid, p]) => { if (!(p in byPal)) byPal[p] = Number(sid); });
  const specs = [0, 1, 2].map((i) => {
    const v = b[3 + i * 2];
    return { id: b[2 + i * 2] || 0, t: [v & 3, (v >> 2) & 3, (v >> 4) & 3] };
  });
  const u16 = (o) => b[o] | (b[o + 1] << 8);
  const ids = [0, 1, 2, 3, 4].map((k) => byPal[u16(8 + k * 4)] || 0);
  const st = { prof, specs, heal: ids[0], util: [ids[1], ids[2], ids[3]], elite: ids[4] };
  if (prof === 'Ranger') st.pets = [b[28] || 0, b[29] || 0];
  if (prof === 'Revenant') {
    const byCode = Object.fromEntries(Object.entries(bd.legends).map(([k, v]) => [v, k]));
    st.legends = [byCode[b[28]] || '', byCode[b[29]] || ''];
  }
  return st;
}

// habilidades de cura, utilitárias e elite que valem agora (Revenant: as da lenda 1)
function activeSlotSkills(st, { prof }) {
  if (st.prof === 'Revenant') {
    const lg = prof.legends.find((l) => l.id === st.legends?.[0]);
    const s = lg?.skills || [];
    return [s[0]?.id || 0, s[1]?.id || 0, s[2]?.id || 0, s[3]?.id || 0, s[4]?.id || 0];
  }
  return [st.heal || 0, ...(st.util || [0, 0, 0]), st.elite || 0];
}

// ------------------------------------------------------------------ cálculo dos atributos
// rune: "+25 Healing", "+5% Boon Duration", "+100 All Attributes"...
const RUNE_ATTR = { power: 'Power', precision: 'Precision', toughness: 'Toughness', vitality: 'Vitality', ferocity: 'CritDamage',
  'condition damage': 'ConditionDamage', 'healing power': 'Healing', healing: 'Healing', concentration: 'BoonDuration', expertise: 'ConditionDuration' };

export function computeTotals(st, bd, armorClass) {
  const tot = Object.fromEntries(ATTRS.map((a) => [a, ['Power', 'Precision', 'Toughness', 'Vitality'].includes(a) ? 1000 : 0]));
  const pct = { boon: 0, cond: 0 };
  const statById = new Map(bd.stats.map((s) => [s.id, s]));
  // atributos principais = os de maior multiplicador na combinação (Berserker's: Power; Viper's: Power e Condition Damage)
  const add = (statId, slot) => {
    const s = statById.get(Number(statId));
    const v = ASC[slot];
    if (!s || !v) return;
    if (s.a.length >= 7) { s.a.forEach(([attr]) => { tot[attr] += v[2]; }); return; }
    const four = s.a.length >= 4;
    const top = Math.max(...s.a.map((x) => x[1]));
    const [maj, min] = four ? v[1] : v[0];
    let majors = 0;
    s.a.forEach(([attr, mult]) => {
      const isMajor = mult === top && majors < (four ? 2 : 1);
      if (isMajor) majors += 1;
      tot[attr] += isMajor ? maj : min;
    });
  };
  const g = st.gear || {};
  ARMOR.forEach((k) => add(g[k], k));
  add(g.amulet, 'amulet'); add(g.ring1, 'ring'); add(g.ring2, 'ring'); add(g.acc1, 'accessory'); add(g.acc2, 'accessory'); add(g.back, 'back');
  if (st.wA?.[0]) {
    if (st.wA2h) add(g.wA1, 'weapon2h');
    else { add(g.wA1, 'weapon1h'); if (st.wA?.[1]) add(g.wA2, 'weapon1h'); }
  }
  const rune = bd.runes.find((r) => r.id === Number(st.rune));
  (rune?.b || []).forEach((line) => {
    const m = line.match(/^\+(\d+)(%?)\s+(.+)$/);
    if (!m) return;
    const n = Number(m[1]);
    const what = m[3].toLowerCase();
    if (m[2]) {
      if (what === 'boon duration') pct.boon += n;
      else if (what === 'condition duration') pct.cond += n;
      return;
    }
    if (what === 'all attributes' || what === 'to all attributes') ATTRS.forEach((a) => { tot[a] += n; });
    else if (RUNE_ATTR[what]) tot[RUNE_ATTR[what]] += n;
  });
  Object.entries(st.inf || {}).forEach(([a, n]) => { if (a in tot) tot[a] += 5 * Math.max(0, Math.min(18, Number(n) || 0)); });
  return {
    tot,
    crit: Math.min(100, 5 + (tot.Precision - 1000) / 21),
    critDmg: 150 + tot.CritDamage / 15,
    hp: (BASE_HP[st.prof] || 0) + tot.Vitality * 10,
    armor: (DEFENSE[armorClass] || 0) + tot.Toughness,
    boon: Math.min(100, tot.BoonDuration / 15 + pct.boon),
    cond: Math.min(100, tot.ConditionDuration / 15 + pct.cond),
  };
}

// ------------------------------------------------------------------ página
export async function initBuildMakerPage(root, params) {
  const main = root.querySelector('#bm-main');
  const msgEl = root.querySelector('#bm-msg');
  const nameEl = root.querySelector('#bm-name');
  const savedEl = root.querySelector('#bm-saved');
  const codeEl = root.querySelector('#bm-code');
  const fileEl = root.querySelector('#bm-file');
  let bd;
  let profIndex;
  try {
    [bd, profIndex] = await Promise.all([loadData('builds'), loadData('professions')]);
  } catch (e) {
    main.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const profCache = new Map();
  const loadProf = (id) => {
    if (!profCache.has(id)) profCache.set(id, loadData(`prof/${id.toLowerCase()}`));
    return profCache.get(id);
  };

  let st = null;     // estado da build
  let prof = null;   // dados da profissão escolhida
  let info = null;   // habilidade/trait aberto no painel
  let barSet = 'A';  // conjunto de armas mostrado na barra
  const lookup = new Map();   // 's<id>' / 't<id>' -> linha da API

  const msg = (key, vars) => { msgEl.textContent = key ? t(key, vars) : ''; if (key) setTimeout(() => { if (msgEl.textContent === t(key, vars)) msgEl.textContent = ''; }, 4000); };

  // ---------------------------------------------------------------- estado
  function blank(pid) {
    const p = profIndex.find((x) => x.id === pid) || profIndex[0];
    const core = p.specs.filter((s) => !s.elite);
    return {
      v: 1, name: '', prof: p.id,
      specs: [0, 1, 2].map((i) => ({ id: core[i]?.id || 0, t: [0, 0, 0] })),
      wA: ['', ''], wB: ['', ''], att: 'Fire', heal: 0, util: [0, 0, 0], elite: 0, legends: ['', ''], pets: [0, 0],
      gear: {}, rune: 0, sigils: { A: [0, 0], B: [0, 0] }, relic: 0, inf: {},
    };
  }
  function normalizeState(x) {
    const base = blank(x?.prof);
    const s = { ...base, ...(x || {}) };
    s.specs = [0, 1, 2].map((i) => ({ id: Number(x?.specs?.[i]?.id) || 0, t: (x?.specs?.[i]?.t || [0, 0, 0]).map((v) => Number(v) & 3) }));
    if (!x?.specs) s.specs = base.specs;
    s.util = [0, 1, 2].map((i) => Number(s.util?.[i]) || 0);
    s.wA = [s.wA?.[0] || '', s.wA?.[1] || ''];
    s.wB = [s.wB?.[0] || '', s.wB?.[1] || ''];
    s.sigils = { A: [...(s.sigils?.A || [0, 0])], B: [...(s.sigils?.B || [0, 0])] };
    s.gear = { ...(s.gear || {}) };
    s.inf = { ...(s.inf || {}) };
    return s;
  }

  const chosenSpecIds = () => st.specs.map((s) => s.id).filter(Boolean);
  const eliteSpec = () => prof.specs.find((s) => s.elite && chosenSpecIds().includes(s.id));
  const allowed = (specId) => !specId || chosenSpecIds().includes(specId);

  const weaponByName = (n) => prof.weapons.find((w) => w.name === n);
  const weaponsFor = (hand) => prof.weapons.filter((w) => allowed(w.spec) && !AQUATIC_ONLY.has(w.name)
    && (hand === 'main' ? w.flags.includes('Mainhand') || w.flags.includes('TwoHand') : w.flags.includes('Offhand')));
  const is2h = (n) => !!weaponByName(n)?.flags.includes('TwoHand');

  function slotSkills(kind) {
    return prof.skills.filter((s) => s.pslot === kind && allowed(s.specialization));
  }
  function legendsAllowed() {
    return prof.legends.filter((l) => allowed(l.swap.specialization));
  }

  // limpa escolhas que deixaram de valer (troca de especialização ou de profissão)
  function sanitize() {
    const core = prof.specs.filter((s) => !s.elite).map((s) => s.id);
    const all = prof.specs.map((s) => s.id);
    st.specs.forEach((s, i) => {
      const ok = i < 2 ? core : all;
      if (!ok.includes(s.id) || st.specs.some((o, j) => j < i && o.id === s.id)) {
        s.id = (i < 2 ? core : core).find((id) => !st.specs.some((o, j) => j !== i && o.id === id)) || 0;
        s.t = [0, 0, 0];
      }
    });
    ['wA', 'wB'].forEach((k) => {
      const [m, o] = st[k];
      if (m && !weaponsFor('main').some((w) => w.name === m)) st[k][0] = '';
      if (is2h(st[k][0]) || (o && !weaponsFor('off').some((w) => w.name === o))) st[k][1] = '';
    });
    st.wA2h = is2h(st.wA[0]);
    const ok = (list, id) => list.some((s) => s.id === id);
    if (st.prof !== 'Revenant') {
      if (!ok(slotSkills('Heal'), st.heal)) st.heal = 0;
      st.util = st.util.map((id, i) => (ok(slotSkills('Utility'), id) && st.util.indexOf(id) === i ? id : 0));
      if (!ok(slotSkills('Elite'), st.elite)) st.elite = 0;
    } else {
      const legs = legendsAllowed().map((l) => l.id);
      st.legends = st.legends.map((l, i) => (legs.includes(l) && st.legends.indexOf(l) === i ? l : ''));
      if (!st.legends[0]) st.legends[0] = legs[0] || '';
      if (!st.legends[1]) st.legends[1] = legs.find((l) => l !== st.legends[0]) || '';
    }
    if (st.prof !== 'Ranger') st.pets = [0, 0];
  }

  // ---------------------------------------------------------------- HTML
  const iconBtn = (row, kind, cls = '', label = '') => {
    if (!row) return `<span class="bm-ico is-empty ${cls}" aria-hidden="true"></span>`;
    lookup.set(`${kind}${row.id}`, row);
    return `<button type="button" class="bm-ico ${cls}" data-info="${kind}${row.id}" title="${esc(row.name)}" aria-label="${esc(label || row.name)}">${gwIcon(row.icon, 'bm-ico-img', '', 40)}</button>`;
  };

  function profHtml() {
    return `<div class="bm-profs" role="group" aria-label="${esc(t('bm.profession'))}">${profIndex.map((p) => `
      <button type="button" class="bm-prof${p.id === st.prof ? ' is-on' : ''}" data-prof="${esc(p.id)}" aria-pressed="${p.id === st.prof}">
        ${gwIcon(p.icon_big || p.icon, 'bm-prof-icon', '', 36)}<span>${esc(tr(`prof.name.${p.id}`, p.name))}</span>
      </button>`).join('')}</div>`;
  }

  function specRow(i) {
    const s = st.specs[i];
    const spec = prof.specs.find((x) => x.id === s.id);
    const opts = prof.specs.filter((x) => (i === 2 || !x.elite) && !st.specs.some((o, j) => j !== i && o.id === x.id));
    const sel = `<select class="items-search-input itm-select bm-spec-sel" data-spec="${i}" aria-label="${esc(t('bm.specN', { n: i + 1 }))}">
      ${opts.map((x) => `<option value="${x.id}"${x.id === s.id ? ' selected' : ''}>${esc(x.name)}${x.elite ? ` (${esc(t('bm.elite'))})` : ''}</option>`).join('')}</select>`;
    if (!spec) return `<div class="bm-spec">${sel}</div>`;
    const tiers = [1, 2, 3].map((tier) => {
      const minor = spec.minor.find((m) => m.tier === tier);
      const majors = spec.major.filter((m) => m.tier === tier).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return `${minor ? `<div class="bm-minor">${iconBtn(minor, 't', 'is-minor')}</div>` : ''}
        <div class="bm-majors" role="group" aria-label="${esc(t(`prof.tier${tier}`))}">${majors.map((m, k) => {
          const on = s.t[tier - 1] === k + 1;
          lookup.set(`t${m.id}`, m);
          return `<button type="button" class="bm-ico is-major${on ? ' is-on' : ''}" data-trait="${i}:${tier}:${k + 1}" data-info="t${m.id}" aria-pressed="${on}" title="${esc(m.name)}">${gwIcon(m.icon, 'bm-ico-img', '', 40)}</button>`;
        }).join('')}</div>`;
    }).join('');
    return `<div class="bm-spec"${spec.bg ? ` style="--bm-bg:url('${esc(/^https/.test(spec.bg) ? spec.bg : `https://render.guildwars2.com/file/${spec.bg}`)}')"` : ''}>
      <div class="bm-spec-head">${gwIcon(spec.icon, 'bm-spec-icon', '', 40)}${sel}${spec.wt ? iconBtn(spec.wt, 't', 'is-minor', t('prof.weaponTrait')) : ''}</div>
      <div class="bm-traits">${tiers}</div>
    </div>`;
  }

  // habilidade de arma num slot (Elementalist: atunamento; Thief: 3 depende da mão secundária)
  function weaponSkill(set, slot) {
    const [m, o] = st[set === 'A' ? 'wA' : 'wB'];
    const n = Number(slot.slice(-1));
    const wName = n <= 3 || is2h(m) ? m : o;
    const w = weaponByName(wName);
    if (!w) return null;
    let c = w.skills.filter((s) => s.wslot === slot);
    if (st.prof === 'Elementalist') c = c.filter((s) => !s.attunement || s.attunement === st.att).sort((a, b) => (a.dual_attunement ? 1 : 0) - (b.dual_attunement ? 1 : 0));
    if (c.some((s) => s.offhand)) c = c.filter((s) => s.offhand === (o || 'Nothing')).concat(c);
    return c[0] || null;
  }

  function profMechanics() {
    const el = eliteSpec();
    const bySlot = new Map();
    prof.skills.filter((s) => /^Profession_/.test(s.pslot) && allowed(s.specialization)).forEach((s) => {
      const list = bySlot.get(s.pslot) || [];
      list.push(s);
      bySlot.set(s.pslot, list);
    });
    return [...bySlot.keys()].sort().map((k) => {
      const list = bySlot.get(k);
      const pick = (el && list.find((s) => s.specialization === el.id && (!s.attunement || s.attunement === st.att)))
        || list.find((s) => !s.specialization) || list[0];
      return pick;
    });
  }

  const weaponSel = (set, hand) => {
    const key = set === 'A' ? 'wA' : 'wB';
    const val = st[key][hand === 'main' ? 0 : 1];
    const dis = hand === 'off' && is2h(st[key][0]);
    return `<select class="items-search-input itm-select" data-weapon="${key}:${hand}" aria-label="${esc(t(`bm.${hand}`))} ${set}"${dis ? ' disabled' : ''}>
      <option value="">${esc(dis ? t('bm.twoHanded') : t(`bm.${hand}`))}</option>
      ${weaponsFor(hand).map((w) => `<option value="${esc(w.name)}"${w.name === val ? ' selected' : ''}>${esc(typeLabel(w.name))}${w.flags.includes('TwoHand') ? ` (${esc(t('bm.2h'))})` : ''}</option>`).join('')}
    </select>`;
  };

  const skillSel = (kind, val, attr) => {
    const list = slotSkills(kind);
    return `<label class="bm-slot">${iconBtn(list.find((s) => s.id === val), 's')}
      <select class="items-search-input itm-select" ${attr} aria-label="${esc(tr(`prof.slot.${kind}`, kind))}">
        <option value="0">${esc(tr(`prof.slot.${kind}`, kind))}</option>
        ${list.map((s) => `<option value="${s.id}"${s.id === val ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select></label>`;
  };

  function skillsHtml() {
    const bar = [1, 2, 3, 4, 5].map((n) => iconBtn(weaponSkill(barSet, `Weapon_${n}`), 's', '', `${n}`)).join('');
    const mech = profMechanics().map((s) => iconBtn(s, 's')).join('');
    let right;
    if (st.prof === 'Revenant') {
      const legs = legendsAllowed();
      right = [0, 1].map((i) => {
        const lg = prof.legends.find((l) => l.id === st.legends[i]);
        return `<div class="bm-legend">
          <label class="bm-slot">${iconBtn(lg?.swap, 's')}
            <select class="items-search-input itm-select" data-legend="${i}" aria-label="${esc(t('bm.legendN', { n: i + 1 }))}">
              ${legs.map((l) => `<option value="${esc(l.id)}"${l.id === st.legends[i] ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}
            </select></label>
          <div class="bm-bar">${(lg?.skills || []).map((s) => iconBtn(s, 's')).join('')}</div>
        </div>`;
      }).join('');
    } else {
      right = `<div class="bm-slots">${skillSel('Heal', st.heal, 'data-skill="heal"')}
        ${[0, 1, 2].map((i) => skillSel('Utility', st.util[i], `data-skill="util:${i}"`)).join('')}
        ${skillSel('Elite', st.elite, 'data-skill="elite"')}</div>`;
    }
    const pets = st.prof === 'Ranger' ? `<div class="bm-pets">${[0, 1].map((i) => {
      const p = bd.pets.find((x) => x.id === st.pets[i]);
      return `<label class="bm-slot">${gwIcon(p?.icon, 'bm-ico-img bm-pet-ico', '', 40)}
        <select class="items-search-input itm-select" data-pet="${i}" aria-label="${esc(t('bm.petN', { n: i + 1 }))}">
          <option value="0">${esc(t('bm.petN', { n: i + 1 }))}</option>
          ${bd.pets.map((x) => `<option value="${x.id}"${x.id === st.pets[i] ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}
        </select></label>`;
    }).join('')}</div>` : '';
    const att = st.prof === 'Elementalist' ? `<div class="bm-chips" role="group" aria-label="${esc(t('bm.attunement'))}">${ATTUNE.map((a) => `<button type="button" class="guide-chip" data-att="${a}" aria-pressed="${a === st.att}">${esc(a)}</button>`).join('')}</div>` : '';
    return `<div class="bm-weapons">
        ${['A', 'B'].map((set) => `<div class="bm-wset"><strong>${esc(t('bm.setN', { n: set }))}</strong>${weaponSel(set, 'main')}${weaponSel(set, 'off')}</div>`).join('')}
      </div>
      <div class="bm-chips" role="group" aria-label="${esc(t('bm.showSet'))}">${['A', 'B'].map((s) => `<button type="button" class="guide-chip" data-barset="${s}" aria-pressed="${s === barSet}">${esc(t('bm.setN', { n: s }))}</button>`).join('')}</div>
      ${att}
      <div class="bm-skillbar"><div class="bm-bar bm-bar-w">${bar}</div>${mech ? `<div class="bm-bar bm-bar-f">${mech}</div>` : ''}</div>
      ${right}${pets}`;
  }

  const statSel = (slot) => `<select class="items-search-input itm-select bm-stat" data-gear="${slot}" aria-label="${esc(t(`bm.slot.${slot}`))}">
      <option value="0">—</option>${bd.stats.map((s) => `<option value="${s.id}"${s.id === Number(st.gear[slot]) ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
  const upgradeSel = (list, val, attr, label) => `<select class="items-search-input itm-select" ${attr} aria-label="${esc(label)}">
      <option value="0">${esc(label)}</option>${list.map((r) => `<option value="${r.id}"${r.id === Number(val) ? ' selected' : ''}>${esc(r.name.replace(/^Superior /, ''))}</option>`).join('')}</select>`;

  function gearHtml() {
    const row = (slot, extra = '') => `<div class="bm-gear-row"><span class="bm-gear-label">${esc(t(`bm.slot.${slot}`))}</span>${statSel(slot)}${extra}</div>`;
    // arma: atributos e sigil (duas mãos: 2 sigils na mesma linha)
    const wRow = (set, hand) => {
      const name = st[set === 'A' ? 'wA' : 'wB'][hand];
      if (!name) return '';
      const slot = `w${set}${hand + 1}`;
      const sig = (h) => upgradeSel(bd.sigils, st.sigils[set][h], `data-sigil="${set}:${h}"`, t('bm.sigil'));
      return `<div class="bm-gear-row"><span class="bm-gear-label">${esc(t(`bm.slot.${slot}`))} · ${esc(typeLabel(name))}</span>${statSel(slot)}${sig(hand)}${is2h(name) ? sig(1) : ''}</div>`;
    };
    const rune = bd.runes.find((r) => r.id === Number(st.rune));
    const relic = bd.relics.find((r) => r.id === Number(st.relic));
    const sigilDesc = ['A', 'B'].flatMap((s) => st.sigils[s]).map((id) => bd.sigils.find((x) => x.id === Number(id))).filter(Boolean);
    return `<div class="bm-gear-all"><label class="bm-field"><span>${esc(t('bm.allStats'))}</span>
        <select class="items-search-input itm-select" data-gear-all><option value="">—</option>${bd.stats.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label></div>
      <div class="bm-gear-cols">
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.armor'))} <small>(${esc(tr(`prof.armor.${prof.armor}`, prof.armor))})</small></h3>
          ${ARMOR.map((k) => row(k)).join('')}
          <div class="bm-gear-row"><span class="bm-gear-label">${esc(t('bm.rune'))}</span>${upgradeSel(bd.runes, st.rune, 'data-rune', t('bm.rune'))}</div>
          ${rune ? `<ol class="bm-desc bm-rune-list">${rune.b.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>` : ''}
        </div>
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.trinkets'))}</h3>${TRINKETS.map((k) => row(k)).join('')}</div>
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.weapons'))}</h3>
          ${['A', 'B'].map((set) => wRow(set, 0) + (is2h(st[set === 'A' ? 'wA' : 'wB'][0]) ? '' : wRow(set, 1))).join('') || `<p class="bm-desc">${esc(t('bm.noWeapons'))}</p>`}
          ${sigilDesc.map((s) => `<p class="bm-desc"><strong>${esc(s.name.replace(/^Superior /, ''))}:</strong> ${esc(s.d)}</p>`).join('')}
          <div class="bm-gear-row"><span class="bm-gear-label">${esc(t('bm.relic'))}</span>${upgradeSel(bd.relics, st.relic, 'data-relic', t('bm.relic'))}</div>
          ${relic?.d ? `<p class="bm-desc">${esc(relic.d)}</p>` : ''}
        </div>
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.infusions'))}${helpTip('bm.infHint')}</h3>
          ${bd.infusions.map((f) => `<label class="bm-gear-row bm-inf">${gwIcon(f.icon, 'bm-inf-ico', '', 24)}<span class="bm-gear-label">+5 ${esc(attrLabel(f.attr))}</span>
            <input type="number" class="items-search-input" min="0" max="18" value="${Number(st.inf[f.attr]) || 0}" data-inf="${f.attr}" /></label>`).join('')}
        </div>
      </div>`;
  }

  function totalsHtml() {
    const r = computeTotals(st, bd, prof.armor);
    const pc = (v) => `${fmtNum(v, 1)}%`;
    return `<ul class="bm-totals">
      ${ATTRS.map((a) => `<li><span>${esc(attrLabel(a))}</span><strong>${esc(fmtNum(r.tot[a], 0))}</strong></li>`).join('')}
      <li class="is-derived"><span>${esc(t('bm.critChance'))}</span><strong>${pc(r.crit)}</strong></li>
      <li class="is-derived"><span>${esc(t('bm.critDmg'))}</span><strong>${pc(r.critDmg)}</strong></li>
      <li class="is-derived"><span>${esc(t('bm.boonDur'))}</span><strong>${pc(r.boon)}</strong></li>
      <li class="is-derived"><span>${esc(t('bm.condDur'))}</span><strong>${pc(r.cond)}</strong></li>
      <li class="is-derived"><span>${esc(t('bm.health'))}</span><strong>${esc(fmtNum(r.hp, 0))}</strong></li>
      <li class="is-derived"><span>${esc(t('bm.armorTotal'))}</span><strong>${esc(fmtNum(r.armor, 0))}</strong></li>
    </ul><p class="bm-desc">${esc(t('bm.totalsNote'))}</p>`;
  }

  function infoHtml() {
    const row = info && lookup.get(info);
    if (!row) return ''; // a instrução (bm.infoHint) fica no "?" do título Detalhes
    return skillCard(row, { tags: [{ text: info[0] === 't' ? t('bm.trait') : tr(`prof.slot.${row.pslot || row.slot}`, row.wslot || row.slot || '') }] });
  }

  function render() {
    lookup.clear();
    main.innerHTML = `
      <section class="guide-tool bm-sec">${profHtml()}</section>
      <div class="bm-grid">
        <div class="bm-col">
          <section class="guide-tool bm-sec"><h2 class="bm-h2">${esc(t('bm.specs'))}</h2>${[0, 1, 2].map(specRow).join('')}</section>
          <section class="guide-tool bm-sec"><h2 class="bm-h2">${esc(t('bm.skills'))}</h2>${skillsHtml()}</section>
          <section class="guide-tool bm-sec"><h2 class="bm-h2">${esc(t('bm.gear'))}</h2>${gearHtml()}</section>
        </div>
        <aside class="bm-side">
          <section class="guide-tool bm-sec bm-info" id="bm-info" aria-live="polite"><h2 class="bm-h2">${esc(t('bm.details'))}${helpTip('bm.infoHint')}</h2>${infoHtml()}</section>
          <section class="guide-tool bm-sec"><h2 class="bm-h2">${esc(t('bm.totals'))}</h2>${totalsHtml()}</section>
        </aside>
      </div>`;
    codeEl.value = encodeChatCode(st, { bd, prof });
    nameEl.value = st.name || '';
  }

  // ---------------------------------------------------------------- guardar
  const readList = () => { try { return JSON.parse(localStorage.getItem(LS_LIST)) || []; } catch (e) { return []; } };
  const writeList = (l) => { try { localStorage.setItem(LS_LIST, JSON.stringify(l)); } catch (e) { msg('bm.storageErr'); } };
  function fillSaved(selId = '') {
    const list = readList();
    savedEl.innerHTML = `<option value="">${esc(list.length ? t('bm.pick') : t('bm.noneSaved'))}</option>${list.map((b) => `<option value="${esc(b.id)}"${b.id === selId ? ' selected' : ''}>${esc(b.name || t('bm.unnamed'))} · ${esc(tr(`prof.name.${b.state.prof}`, b.state.prof))}</option>`).join('')}`;
  }
  let currentId = '';
  function persistDraft() {
    try { localStorage.setItem(LS_DRAFT, JSON.stringify({ id: currentId, state: st })); } catch (e) { /* sem espaço: segue sem rascunho */ }
    history.replaceState(null, '', '#build-maker');
  }

  async function setState(next, { keepId = false } = {}) {
    st = normalizeState(next);
    prof = await loadProf(st.prof);
    if (!keepId) currentId = '';
    sanitize();
    render();
    persistDraft();
  }
  async function update(fn) {
    fn(st);
    if (prof.id !== st.prof) prof = await loadProf(st.prof);
    sanitize();
    render();
    persistDraft();
  }

  // ---------------------------------------------------------------- eventos
  main.addEventListener('click', (e) => {
    const p = e.target.closest('[data-prof]');
    if (p && p.dataset.prof !== st.prof) { const name = st.name; setState({ ...blank(p.dataset.prof), name }, { keepId: true }); return; }
    const tb = e.target.closest('[data-trait]');
    if (tb) {
      const [i, tier, k] = tb.dataset.trait.split(':').map(Number);
      info = tb.dataset.info;
      update((s) => { s.specs[i].t[tier - 1] = s.specs[i].t[tier - 1] === k ? 0 : k; });
      return;
    }
    const a = e.target.closest('[data-att]');
    if (a) { update((s) => { s.att = a.dataset.att; }); return; }
    const bs = e.target.closest('[data-barset]');
    if (bs) { barSet = bs.dataset.barset; render(); return; }
    const ib = e.target.closest('[data-info]');
    if (ib) {
      info = ib.dataset.info;
      const box = main.querySelector('#bm-info');
      box.innerHTML = `<h2 class="bm-h2">${esc(t('bm.details'))}${helpTip('bm.infoHint')}</h2>${infoHtml()}`;
      if (window.matchMedia('(max-width: 900px)').matches) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  main.addEventListener('change', (e) => {
    const el = e.target;
    const d = el.dataset;
    const v = el.value;
    if ('spec' in d) update((s) => { s.specs[Number(d.spec)] = { id: Number(v), t: [0, 0, 0] }; });
    else if ('weapon' in d) {
      const [key, hand] = d.weapon.split(':');
      update((s) => { s[key][hand === 'main' ? 0 : 1] = v; });
    } else if ('skill' in d) {
      update((s) => {
        if (d.skill === 'heal') s.heal = Number(v);
        else if (d.skill === 'elite') s.elite = Number(v);
        else {
          const i = Number(d.skill.split(':')[1]);
          const j = s.util.indexOf(Number(v));
          if (j >= 0 && j !== i) s.util[j] = s.util[i];   // a mesma utilitária não fica em dois lugares: troca
          s.util[i] = Number(v);
        }
      });
    } else if ('legend' in d) {
      update((s) => { const i = Number(d.legend); const j = s.legends.indexOf(v); if (j >= 0 && j !== i) s.legends[j] = s.legends[i]; s.legends[i] = v; });
    } else if ('pet' in d) update((s) => { s.pets[Number(d.pet)] = Number(v); });
    else if ('gear' in d) update((s) => { s.gear[d.gear] = Number(v); });
    else if ('gearAll' in d) {
      if (v) update((s) => { [...ARMOR, ...TRINKETS, ...WEAPON_SLOTS].forEach((k) => { s.gear[k] = Number(v); }); });
    } else if ('rune' in d) update((s) => { s.rune = Number(v); });
    else if ('relic' in d) update((s) => { s.relic = Number(v); });
    else if ('sigil' in d) { const [set, h] = d.sigil.split(':'); update((s) => { s.sigils[set][Number(h)] = Number(v); }); }
    else if ('inf' in d) {
      update((s) => {
        s.inf[d.inf] = Math.max(0, Math.min(18, Number(v) || 0));
        const sum = Object.values(s.inf).reduce((x, y) => x + y, 0);
        if (sum > 18) { s.inf[d.inf] -= sum - 18; msg('bm.infMax'); }
      });
    }
  });
  nameEl.addEventListener('input', () => { st.name = nameEl.value.slice(0, 60); persistDraft(); });

  root.querySelector('.bm-bar-row').parentElement.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'save') {
      const list = readList();
      st.name = nameEl.value.trim() || st.name || t('bm.unnamed');
      if (!currentId) currentId = `b${Date.now().toString(36)}`;
      const i = list.findIndex((x) => x.id === currentId);
      const item = { id: currentId, name: st.name, state: st, t: Date.now() };
      if (i >= 0) list[i] = item; else list.unshift(item);
      writeList(list);
      fillSaved(currentId);
      persistDraft();
      msg('bm.savedMsg', { name: st.name });
    } else if (act === 'delete') {
      if (!currentId) { msg('bm.nothingToDelete'); return; }
      if (!window.confirm(t('bm.confirmDelete', { name: st.name || t('bm.unnamed') }))) return;
      writeList(readList().filter((x) => x.id !== currentId));
      currentId = '';
      fillSaved();
      persistDraft();
      msg('bm.deleted');
    } else if (act === 'new') {
      await setState(blank(st.prof));
      fillSaved();
    } else if (act === 'share') {
      const url = siteLink(`#build-maker?b=${toB64url(JSON.stringify(st))}`);
      try { await navigator.clipboard.writeText(url); msg('bm.linkCopied'); } catch (err) { window.prompt(t('bm.share'), url); }
    } else if (act === 'export') {
      const blob = new Blob([JSON.stringify({ app: 'fantasfor-gw2-build', ...st }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(st.name || 'build').replace(/[^\w\- ]+/g, '').trim() || 'build'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (act === 'import') {
      fileEl.click();
    } else if (act === 'code-copy') {
      try { await navigator.clipboard.writeText(codeEl.value); msg('bm.codeCopied'); } catch (err) { codeEl.select(); }
    } else if (act === 'code-load') {
      try {
        const part = decodeChatCode(codeEl.value, bd);
        const keep = { gear: st.gear, rune: st.rune, relic: st.relic, sigils: st.sigils, inf: st.inf, name: st.name };
        await setState({ ...blank(part.prof), ...keep, ...part }, { keepId: true });
        msg('bm.codeLoaded');
      } catch (err) { msg('bm.codeBad'); }
    }
  });
  fileEl.addEventListener('change', async () => {
    const f = fileEl.files?.[0];
    fileEl.value = '';
    if (!f) return;
    try {
      const x = JSON.parse(await f.text());
      if (!x || !bd.prof[x.prof]) throw new Error('bad');
      await setState(x);
      fillSaved();
      msg('bm.imported');
    } catch (err) { msg('bm.importBad'); }
  });
  savedEl.addEventListener('change', async () => {
    const item = readList().find((x) => x.id === savedEl.value);
    if (!item) return;
    await setState(item.state);
    currentId = item.id;
    persistDraft();
    fillSaved(currentId);
  });

  // ---------------------------------------------------------------- início: link (?b=), rascunho ou build nova
  fillSaved();
  let start = null;
  if (params.get('b')) {
    try { start = JSON.parse(fromB64url(params.get('b'))); if (!bd.prof[start?.prof]) start = null; } catch (e) { start = null; }
    if (!start) msg('bm.linkBad');
  }
  if (!start && params.get('code')) {
    try { start = decodeChatCode(params.get('code'), bd); } catch (e) { start = null; }
  }
  let draftId = '';
  if (!start) {
    try { const d = JSON.parse(localStorage.getItem(LS_DRAFT)); if (d?.state && bd.prof[d.state.prof]) { start = d.state; draftId = d.id || ''; } } catch (e) { /* sem rascunho */ }
  }
  await setState(start || blank('Guardian'));
  if (draftId && readList().some((x) => x.id === draftId)) { currentId = draftId; fillSaved(currentId); persistDraft(); }
  return null;
}

export const _test = { encodeChatCode, decodeChatCode, computeTotals };
