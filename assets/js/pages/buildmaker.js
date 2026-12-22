// Build Maker (#build-maker): editor de build do Guild Wars 2 organizado como um editor de build completo:
// - topo: profissão, armas (conjuntos I e II e a arma aquática), ambiente (terra/água) e modo (PvE, WvW, PvP);
// - abas: Habilidades (barra 1-0 com escolha por ícone, mecânica F1-F5, lendas), Traits (3 especializações),
//   Equipamento (atributos por peça, runa, sigils, relíquia, infusões, comida e utilitário; no PvP: amuleto) e Pets (Ranger);
// - ao lado: total de atributos (recalculado a cada troca) e o detalhe do ícone tocado;
// - embaixo: resumo do que a build dá (bênçãos, condições, controle, auras, campos e finalizadores de combo).
// Dados: assets/data/professions.json + prof/<id>.json (habilidades e traits) e builds.json (tools/build_gw2_builds.py:
// códigos do código de chat, combinações de atributos, runas, sigils, relíquias, infusões, pets, comida, utilitários e
// amuletos do PvP). Tudo da API oficial.
// Guarda: localStorage "gw2-builds" (lista) e "gw2-build-draft" (rascunho automático).
// Compartilhar: #build-maker?b=<JSON em base64url> (links antigos continuam abrindo: o que falta vira o padrão).
// Código de chat: [&DQ...] (só traits, habilidades, lendas e pets: o jogo não guarda o equipamento no código).
import { t } from '../i18n.js?v=gw-1683410c';
import { helpTip } from '../help-tip.js?v=gw-1683410c';
import { loadData, esc, gwIcon, skillCard, fmtNum } from '../data.js?v=gw-1683410c';
import { siteLink } from '../share.js?v=gw-1683410c';

const LS_LIST = 'gw2-builds';
const LS_DRAFT = 'gw2-build-draft';
const ARMOR = ['helm', 'shoulders', 'coat', 'gloves', 'leggings', 'boots'];
const TRINKETS = ['back', 'acc1', 'acc2', 'amulet', 'ring1', 'ring2'];
const WEAPON_SLOTS = ['wA1', 'wA2', 'wB1', 'wB2', 'wU'];
const ATTRS = ['Power', 'Precision', 'Toughness', 'Vitality', 'CritDamage', 'ConditionDamage', 'Healing', 'BoonDuration', 'ConditionDuration'];
const BASE_HP = { Guardian: 1645, Thief: 1645, Elementalist: 1645, Engineer: 5922, Ranger: 5922, Mesmer: 5922, Revenant: 5922, Warrior: 9212, Necromancer: 9212 };
const DEFENSE = { Heavy: 1271, Medium: 1118, Light: 967 };   // defesa da armadura ascendida completa (aproximada)
const ATTUNE = ['Fire', 'Water', 'Air', 'Earth'];
const MODES = ['pve', 'wvw', 'pvp'];
const TABS = ['skills', 'traits', 'gear', 'pets'];
// atributos do equipamento ascendido por parte: [principal, secundário] de 3 atributos, de 4 atributos e Celestial (todos iguais)
const ASC = {
  helm: [[63, 45], [54, 30], 30], shoulders: [[47, 34], [40, 22], 22], coat: [[141, 101], [121, 67], 67],
  gloves: [[47, 34], [40, 22], 22], leggings: [[94, 67], [81, 44], 44], boots: [[47, 34], [40, 22], 22],
  amulet: [[157, 108], [137, 72], 72], ring: [[126, 85], [110, 57], 57], accessory: [[110, 74], [92, 49], 49],
  back: [[63, 40], [52, 27], 27], weapon2h: [[251, 179], [215, 118], 118], weapon1h: [[125, 90], [108, 59], 59],
};
const AQUATIC_ONLY = new Set(['Speargun', 'Trident']);
// resumo da build: em que grupo entra cada efeito das habilidades e traits
const BOONS = new Set(['Aegis', 'Alacrity', 'Fury', 'Might', 'Protection', 'Quickness', 'Regeneration', 'Resistance', 'Resolution', 'Stability', 'Swiftness', 'Vigor']);
const CONDS = new Set(['Bleeding', 'Blinded', 'Burning', 'Chilled', 'Confusion', 'Crippled', 'Immobile', 'Poisoned', 'Slow', 'Torment', 'Vulnerability', 'Weakness']);
const CONTROL = new Set(['Stun', 'Daze', 'Knockdown', 'Knockback', 'Launch', 'Pull', 'Float', 'Sink', 'Fear', 'Taunt']);
const MISC = new Set(['Stealth', 'Superspeed', 'Distortion', 'Evade', 'StunBreak', 'Unblockable']);
const SUM_GROUPS = ['boons', 'conds', 'control', 'auras', 'misc', 'fields', 'finishers'];
// faixa do resumo: todos os efeitos de cada grupo, acesos os que a build dá (ordem fixa)
const SUM_STRIP = [
  ['conds', ['Bleeding', 'Burning', 'Confusion', 'Poisoned', 'Torment', 'Blinded', 'Chilled', 'Crippled', 'Immobile', 'Slow', 'Vulnerability', 'Weakness']],
  ['boons', ['Aegis', 'Alacrity', 'Fury', 'Might', 'Protection', 'Quickness', 'Regeneration', 'Resistance', 'Resolution', 'Stability', 'Swiftness', 'Vigor']],
  ['control', ['Stun', 'Daze', 'Knockdown', 'Knockback', 'Launch', 'Pull', 'Float', 'Sink', 'Fear', 'Taunt']],
  ['auras', ['Fire Aura', 'Frost Aura', 'Shocking Aura', 'Magnetic Aura', 'Dark Aura', 'Light Aura', 'Chaos Aura', 'Vampiric Aura']],
  ['misc', ['StunBreak', 'Stealth', 'Superspeed', 'Distortion', 'Evade', 'Unblockable']],
];
const FIELDS = ['Dark', 'Ethereal', 'Fire', 'Ice', 'Light', 'Lightning', 'Poison', 'Smoke', 'Water'];
const FINISHERS = ['Blast', 'Leap', 'Projectile', 'Whirl'];
// ícones desenhados pelo site (traço simples, cor do texto): abas, ambiente, troca de armas e atributos
const SVG = {
  sword: '<path d="M19 3h2v2L9.5 16.5l-2-2Z"/><path d="M6 13l5 5M6.5 17.5 3.5 20.5"/>',
  hex: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z"/><path d="M12 8l4 2.3v4.4L12 17l-4-2.3v-4.4Z"/>',
  helm: '<path d="M4 14a8 8 0 0 1 16 0v5h-6v-4h-4v4H4Z"/><path d="M12 6v5"/>',
  paw: '<circle cx="6.5" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14.5" cy="6" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M8 17.5c0-3 2-5.5 4-5.5s4 2.5 4 5.5c0 2-2 2-4 1.6-2 .4-4 .4-4-1.6Z"/>',
  land: '<path d="M12 3 6 11h3l-4 6h14l-4-6h3Z"/><path d="M12 17v4"/>',
  water: '<path d="M3 8c3-2 6 2 9 0s6-2 9 0M3 13c3-2 6 2 9 0s6-2 9 0M3 18c3-2 6 2 9 0s6-2 9 0"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/>',
  heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/>',
  star: '<path d="M12 2l2 7 7-2-5 5 5 5-7-2-2 7-2-7-7 2 5-5-5-5 7 2Z"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11Z"/><path d="M10 15a2 2 0 0 0 4 0"/>',
  cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/>',
  up: '<circle cx="12" cy="12" r="9"/><path d="M12 17V7M8 11l4-4 4 4"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  clockUp: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  clockDown: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l-3 3"/>',
  heartPlus: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11Z"/><path d="M12 9v6M9 12h6"/>',
  blast: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',
  leap: '<path d="M3 19c3-11 12-14 18-9"/><path d="M17 6l4 4-5 1"/>',
  projectile: '<path d="M3 12h15M14 7l5 5-5 5M3 9v6"/>',
  whirl: '<path d="M12 12a2 2 0 1 1 2-2 4 4 0 1 1-4-4 6 6 0 1 1-6 6"/>',
};
const svg = (k, cls = 'bm-svg') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SVG[k] || ''}</svg>`;
// ícones da coluna de abas, desenhados aqui (formas cheias claras, no estilo do painel de herói do jogo;
// a API oficial não tem esses ícones de interface)
const F = 'style="fill:currentColor;stroke:none"';
Object.assign(SVG, {
  tabSword: `<g ${F}><path d="M21 3 20.2 6 8.9 17.3 6.7 15.1 18 3.8Z"/><path d="M4.5 13.9 5.5 12.9 11.1 18.5 10.1 19.5Z"/><path d="M6.9 16.3 7.7 17.1 4.7 20.1 3.9 19.3Z"/><circle cx="3.6" cy="20.4" r="1.4"/></g>`,
  tabHelm: `<g ${F}><path d="M7.5 19v-6.5a4.5 5.5 0 0 1 9 0V19h-3v-4h-3v4Z"/><path d="M7.4 12.4 1.5 6l3.1 1L2.8 4.2l3.4 1.4L5.4 3l3.7 4.2Z" opacity=".85"/><path d="M16.6 12.4 22.5 6l-3.1 1 1.8-2.8-3.4 1.4.8-2.6-3.7 4.2Z" opacity=".85"/></g>`,
  tabCube: `<g ${F}><path d="M12 3 20 7.5 12 12 4 7.5Z"/><path d="M4 8.6 11.4 12.8V21L4 16.8Z" opacity=".7"/><path d="M20 8.6V16.8L12.6 21V12.8Z" opacity=".45"/></g>`,
});
const TAB_ICO = { skills: 'tabSword', traits: 'tabCube', gear: 'tabHelm', pets: 'paw' };
// ícones do painel de herói do jogo enviados pelo dono do site (PNG transparentes, usados no tamanho original)
const TAB_IMG = { skills: ['skills', 31, 29], gear: ['gear', 32, 25], traits: ['traits', 28, 29] };
const tabIcon = (k) => (TAB_IMG[k]
  ? `<img class="bm-tab-img" src="assets/img/build-tabs/${TAB_IMG[k][0]}.png" width="${TAB_IMG[k][1]}" height="${TAB_IMG[k][2]}" alt="" aria-hidden="true" />`
  : svg(TAB_ICO[k], 'bm-svg bm-tab-ico'));

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
const typeLabel = (w) => tr(`type.${w}`, w);
const attrLabel = (a) => tr(`attr.${a}`, a);
const short = (name) => String(name || '').replace(/^Superior /, '');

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
// runa, comida: "+25 Healing", "+5% Boon Duration", "+100 All Attributes", "+100 Power and Ferocity"...
const ATTR_NAME = { power: 'Power', precision: 'Precision', toughness: 'Toughness', vitality: 'Vitality', ferocity: 'CritDamage',
  'condition damage': 'ConditionDamage', 'healing power': 'Healing', healing: 'Healing', concentration: 'BoonDuration', expertise: 'ConditionDuration' };

// soma as linhas "+N Atributo" (e "+N% Duração de...") de uma runa ou comida; ignora efeitos com condição (ao matar, chance...)
function addFlat(lines, tot, pct) {
  lines.forEach((raw) => {
    const line = String(raw).trim();
    if (/\b(on kill|chance|while|when|during|seconds|after|below|above|against)\b/i.test(line)) return;
    const m = line.match(/^\+(\d+)(%?)\s+(?:to\s+)?(.+)$/i);
    if (!m) return;
    const n = Number(m[1]);
    const what = m[3].toLowerCase().trim();
    if (m[2]) {
      if (what === 'boon duration') pct.boon += n;
      else if (what === 'condition duration') pct.cond += n;
      return;
    }
    if (what === 'all attributes' || what === 'all stats') { ATTRS.forEach((a) => { tot[a] += n; }); return; }
    what.split(/\s+and\s+|,\s*/).forEach((w) => { const a = ATTR_NAME[w.trim()]; if (a) tot[a] += n; });
  });
}

// utilitário: "Gain Power Equal to 3% of Your Precision" (conversão calculada sobre os atributos sem conversões)
function addConversions(lines, tot) {
  const base = { ...tot };
  lines.forEach((raw) => {
    const m = String(raw).trim().match(/^Gain (.+?) Equal to ([\d.]+)% of Your (.+)$/i);
    if (!m) return;
    const to = ATTR_NAME[m[1].toLowerCase()];
    const from = ATTR_NAME[m[3].toLowerCase()];
    if (to && from) tot[to] += Math.round((Number(m[2]) / 100) * base[from]);
  });
}

// runas nas 6 peças -> [[id, quantas peças], ...] (builds antigas: "rune" único = 6 peças iguais)
export function runeIds(st) {
  if (Array.isArray(st.runes)) return [0, 1, 2, 3, 4, 5].map((i) => Number(st.runes[i]) || 0);
  return new Array(6).fill(Number(st.rune) || 0);
}
export function runeCounts(st) {
  const c = new Map();
  runeIds(st).forEach((id) => { if (id) c.set(id, (c.get(id) || 0) + 1); });
  return [...c.entries()];
}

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
  const pvp = st.mode === 'pvp';
  if (pvp) {
    // PvP: o amuleto dá os atributos; não há equipamento, infusões, comida nem utilitário
    const am = (bd.amulets || []).find((a) => a.id === Number(st.amulet));
    Object.entries(am?.a || {}).forEach(([a, n]) => { if (a in tot) tot[a] += n; });
  } else {
    const g = st.gear || {};
    ARMOR.forEach((k) => add(g[k], k));
    add(g.amulet, 'amulet'); add(g.ring1, 'ring'); add(g.ring2, 'ring'); add(g.acc1, 'accessory'); add(g.acc2, 'accessory'); add(g.back, 'back');
    if (st.env === 'water') {
      if (st.wU) add(g.wU, 'weapon2h');
    } else if (st.wA?.[0]) {
      if (st.wA2h) add(g.wA1, 'weapon2h');
      else { add(g.wA1, 'weapon1h'); if (st.wA?.[1]) add(g.wA2, 'weapon1h'); }
    }
    Object.entries(st.inf || {}).forEach(([a, n]) => { if (a in tot) tot[a] += 5 * Math.max(0, Math.min(18, Number(n) || 0)); });
  }
  // runas: cada peça igual liga o próximo bônus da runa (1 peça = 1º bônus ... 6 peças = os 6)
  runeCounts(st).forEach(([id, n]) => {
    const rune = bd.runes.find((r) => r.id === id);
    addFlat((rune?.b || []).slice(0, n), tot, pct);
  });
  if (!pvp) {
    const food = (bd.food || []).find((f) => f.id === Number(st.food));
    if (food) addFlat(food.d.split('\n'), tot, pct);
    const util = (bd.util || []).find((f) => f.id === Number(st.cons));
    if (util) addConversions(util.d.split('\n'), tot);
  }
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
  bd.food = bd.food || []; bd.util = bd.util || []; bd.amulets = bd.amulets || [];
  const profCache = new Map();
  const loadProf = (id) => {
    if (!profCache.has(id)) profCache.set(id, loadData(`prof/${id.toLowerCase()}`));
    return profCache.get(id);
  };

  let st = null;      // estado da build
  let prof = null;    // dados da profissão escolhida
  let barSet = 'A';   // conjunto de armas mostrado na barra
  let tab = 'skills'; // aba aberta
  let pick = null;    // escolha aberta (janela de ícones): { kind, key, anchor }
  const lookup = new Map();   // 's<id>' / 't<id>' / 'u<id>' -> linha (habilidade, trait, runa, comida...)

  const msg = (key, vars) => { msgEl.textContent = key ? t(key, vars) : ''; if (key) setTimeout(() => { if (msgEl.textContent === t(key, vars)) msgEl.textContent = ''; }, 4000); };

  // ---------------------------------------------------------------- estado
  function blank(pid) {
    const p = profIndex.find((x) => x.id === pid) || profIndex[0];
    const core = p.specs.filter((s) => !s.elite);
    return {
      v: 2, name: '', prof: p.id, mode: 'pve', env: 'land',
      specs: [0, 1, 2].map((i) => ({ id: core[i]?.id || 0, t: [0, 0, 0] })),
      wA: ['', ''], wB: ['', ''], wU: '', att: 'Fire', heal: 0, util: [0, 0, 0], elite: 0, legends: ['', ''], pets: [0, 0],
      gear: {}, runes: [0, 0, 0, 0, 0, 0], sigils: { A: [0, 0], B: [0, 0], U: [0, 0] }, relic: 0, inf: {}, food: 0, cons: 0, amulet: 0,
    };
  }
  // builds antigas (salvas, rascunho, link ?b= e .json) não têm os campos novos: completa com o padrão
  function normalizeState(x) {
    const base = blank(x?.prof);
    const s = { ...base, ...(x || {}) };
    s.specs = [0, 1, 2].map((i) => ({ id: Number(x?.specs?.[i]?.id) || 0, t: (x?.specs?.[i]?.t || [0, 0, 0]).map((v) => Number(v) & 3) }));
    if (!x?.specs) s.specs = base.specs;
    s.util = [0, 1, 2].map((i) => Number(s.util?.[i]) || 0);
    s.wA = [s.wA?.[0] || '', s.wA?.[1] || ''];
    s.wB = [s.wB?.[0] || '', s.wB?.[1] || ''];
    s.wU = typeof s.wU === 'string' ? s.wU : '';
    s.sigils = { A: [...(s.sigils?.A || [0, 0])], B: [...(s.sigils?.B || [0, 0])], U: [...(s.sigils?.U || [0, 0])] };
    s.gear = { ...(s.gear || {}) };
    s.inf = { ...(s.inf || {}) };
    s.runes = runeIds(x || {});   // "rune" único das builds antigas vira 6 runas iguais
    delete s.rune;
    if (!MODES.includes(s.mode)) s.mode = 'pve';
    if (s.env !== 'water') s.env = 'land';
    return s;
  }

  const chosenSpecIds = () => st.specs.map((s) => s.id).filter(Boolean);
  const eliteSpec = () => prof.specs.find((s) => s.elite && chosenSpecIds().includes(s.id));
  const allowed = (specId) => !specId || chosenSpecIds().includes(specId);

  const weaponByName = (n) => prof.weapons.find((w) => w.name === n);
  const weaponsFor = (hand) => prof.weapons.filter((w) => allowed(w.spec) && (hand === 'water'
    ? w.flags.includes('Aquatic')
    : !AQUATIC_ONLY.has(w.name) && (hand === 'main' ? w.flags.includes('Mainhand') || w.flags.includes('TwoHand') : w.flags.includes('Offhand'))));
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
        s.id = core.find((id) => !st.specs.some((o, j) => j !== i && o.id === id)) || 0;
        s.t = [0, 0, 0];
      }
    });
    ['wA', 'wB'].forEach((k) => {
      const [m, o] = st[k];
      if (m && !weaponsFor('main').some((w) => w.name === m)) st[k][0] = '';
      if (is2h(st[k][0]) || (o && !weaponsFor('off').some((w) => w.name === o))) st[k][1] = '';
    });
    if (st.wU && !weaponsFor('water').some((w) => w.name === st.wU)) st.wU = '';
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
    if (tab === 'pets' && st.prof !== 'Ranger') tab = 'skills';
  }

  // ---------------------------------------------------------------- HTML: peças
  const iconBtn = (row, kind, cls = '', label = '') => {
    if (!row) return `<span class="bm-ico is-empty ${cls}" aria-hidden="true"></span>`;
    lookup.set(`${kind}${row.id}`, row);
    return `<button type="button" class="bm-ico ${cls}" data-info="${kind}${row.id}" aria-label="${esc(label || row.name)}">${gwIcon(row.icon, 'bm-ico-img', '', 40)}</button>`;
  };

  // casa de escolha (abre a janela de ícones): mostra o ícone escolhido ou um "+" vazio, com a tecla/rótulo embaixo
  const pickSlot = (kind, key, row, label, cls = '') => {
    // com algo escolhido, o balão mostra o detalhe (data-info); vazia, só o rótulo da casa
    const ik = row ? (kind === 'skill' ? `s${row.id}` : `p${kind}:${row.id}`) : '';
    if (row) lookup.set(ik, row);
    return `<button type="button" class="bm-pick ${cls}${row ? '' : ' is-empty'}" data-pick="${kind}" data-key="${esc(key)}" aria-haspopup="dialog" aria-label="${esc(label)}${row ? `: ${esc(short(row.name))}` : ''}" ${row ? `data-info="${esc(ik)}"` : `data-bm-tip="${esc(label)}"`}>
      ${row ? gwIcon(row.icon, 'bm-ico-img', '', 40) : '<span class="bm-pick-plus" aria-hidden="true">+</span>'}</button>`;
  };

  // ícone de uma arma = o ícone do ITEM básico inicial daquele tipo (builds.json "weapons", da API);
  // se faltar, o ícone da habilidade 1 dela (mão secundária: a 4)
  const weaponIcon = (name, hand) => {
    if (bd.weapons?.[name]?.icon) return bd.weapons[name].icon;
    const w = weaponByName(name);
    if (!w) return '';
    const s = w.skills.find((x) => x.wslot === (hand === 'off' ? 'Weapon_4' : 'Weapon_1')) || w.skills[0];
    return s?.icon || '';
  };

  // barra do topo, uma linha só: profissão | conjunto I | conjunto II | aquática | ambiente | modo
  function headHtml() {
    const p = profIndex.find((x) => x.id === st.prof);
    const profRow = { id: st.prof, name: tr(`prof.name.${st.prof}`, p?.name || st.prof), icon: p?.icon_big || p?.icon };
    const wpick = (key, idx) => {
      const hand = key === 'wU' ? 'water' : idx === 0 ? 'main' : 'off';
      const label = key === 'wU' ? t('bm.aquatic') : t(`bm.${hand}`);
      if (hand === 'off' && is2h(st[key][0])) {
        // duas mãos: a casa da mão secundária fica apagada com a arma principal
        return `<span class="bm-pick is-locked" aria-hidden="true">${gwIcon(weaponIcon(st[key][0], 'main'), 'bm-ico-img', '', 40)}</span>`;
      }
      const val = key === 'wU' ? st.wU : st[key][idx];
      const row = val ? { id: val, name: typeLabel(val), icon: weaponIcon(val, hand) } : null;
      return pickSlot('weapon', `${key}:${hand}`, row, label);
    };
    const box = (label, body, cls = '') => `<div class="bm-hbox ${cls}"><span class="bm-hlab">${label}</span><div class="bm-hrow">${body}</div></div>`;
    const env = ['land', 'water'].map((v) => `<button type="button" class="bm-hbtn" data-env="${v}" aria-pressed="${v === st.env}" title="${esc(t(`bm.envName.${v}`))}" aria-label="${esc(t(`bm.envName.${v}`))}">${svg(v)}</button>`).join('');
    const modes = MODES.map((v) => `<button type="button" class="bm-hbtn is-txt" data-mode="${v}" aria-pressed="${v === st.mode}">${esc(t(`bm.modeName.${v}`))}</button>`).join('');
    return `<div class="bm-bar1">
        ${box(esc(t('bm.profession')), pickSlot('prof', 'prof', profRow, t('bm.profession'), 'is-prof'))}
        ${box(esc(t('bm.setN', { n: 'I' })), wpick('wA', 0) + wpick('wA', 1))}
        ${box(esc(t('bm.setN', { n: 'II' })), wpick('wB', 0) + wpick('wB', 1))}
        ${box(esc(t('bm.water')), wpick('wU'))}
        ${box(esc(t('bm.envTitle')), env, 'is-env')}
        ${box(`${esc(t('bm.modeTitle'))}${helpTip('bm.modeHint')}`, modes, 'is-mode')}
      </div>`;
  }

  // linha fina embaixo do topo: especializações (abrem Traits), runa, relíquia, comida e utilitário (no PvP: amuleto)
  function subHtml() {
    const specs = st.specs.map((s, i) => {
      const sp = prof.specs.find((x) => x.id === s.id);
      const label = `${t('bm.specN', { n: i + 1 })}${sp ? `: ${sp.name}` : ''}`;
      return `<button type="button" class="bm-sub-spec${sp?.elite ? ' is-elite' : ''}" data-goto="traits" title="${esc(label)}" aria-label="${esc(label)}">${sp ? gwIcon(sp.icon, 'bm-ico-img', '', 32) : '<span class="bm-pick-plus" aria-hidden="true">+</span>'}</button>`;
    }).join('');
    const byIdL = (list, id) => (list || []).find((r) => r.id === Number(id));
    const firstRune = runeIds(st).find(Boolean);
    const ups = [
      st.mode === 'pvp' ? pickSlot('amulet', 'amulet', byIdL(bd.amulets, st.amulet), t('bm.amulet'), 'is-small') : '',
      pickSlot('rune', 'all', byIdL(bd.runes, firstRune), t('bm.runeAllPick'), 'is-small'),
      pickSlot('relic', 'relic', byIdL(bd.relics, st.relic), t('bm.relic'), 'is-small'),
      st.mode === 'pvp' ? '' : pickSlot('food', 'food', byIdL(bd.food, st.food), t('bm.food'), 'is-small'),
      st.mode === 'pvp' ? '' : pickSlot('cons', 'cons', byIdL(bd.util, st.cons), t('bm.utility'), 'is-small'),
    ].join('');
    return `<div class="bm-sub"><div class="bm-sub-g" role="group" aria-label="${esc(t('bm.specs'))}">${specs}</div>
      <div class="bm-sub-g" role="group" aria-label="${esc(t('bm.buffs'))}">${ups}</div></div>`;
  }

  function tabsHtml() {
    const list = TABS.filter((k) => k !== 'pets' || st.prof === 'Ranger');
    // coluna estreita de abas à esquerda, só com ícones (no celular vira uma barra em cima)
    return `<div class="bm-tabs" role="tablist" aria-orientation="vertical" aria-label="${esc(t('bm.title'))}">${list.map((k) => `<button type="button" class="bm-tab" role="tab" id="bm-tab-${k}" data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}" aria-controls="bm-panel" title="${esc(t(`bm.tab.${k}`))}">${tabIcon(k)}<span class="bm-tab-txt">${esc(t(`bm.tab.${k}`))}</span></button>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- aba Traits
  function specRow(i) {
    const s = st.specs[i];
    const spec = prof.specs.find((x) => x.id === s.id);
    const label = `${t('bm.specN', { n: i + 1 })}${spec ? `: ${spec.name}` : ''}`;
    // linha: seta (abre a escolha) | emblema | 3 grupos (trait menor + coluna de 3 escolhas) | trait de arma
    // as linhas de conexão são desenhadas por drawTraitLines() num SVG por cima do fundo, atrás dos ícones
    const arrow = `<button type="button" class="bm-spec-arrow" data-pick="spec" data-key="${i}" aria-haspopup="dialog" aria-label="${esc(label)}" title="${esc(t('bm.specPick'))}"><span aria-hidden="true">▶</span></button>`;
    const emblem = `<button type="button" class="bm-emblem${spec?.elite ? ' is-elite' : ''}" data-pick="spec" data-key="${i}" aria-haspopup="dialog" aria-label="${esc(label)}" title="${esc(spec ? spec.name : t('bm.specPick'))}">
        <span class="bm-emblem-in">${spec ? gwIcon(spec.icon, 'bm-emblem-img', '', 48) : '<span class="bm-pick-plus" aria-hidden="true">+</span>'}</span></button>`;
    const name = `<span class="bm-spec-name">${esc(spec ? spec.name : t('bm.specN', { n: i + 1 }))}</span>`;
    if (!spec) return `<div class="bm-spec is-empty" data-row="${i}">${arrow}<div class="bm-emblem-cell">${emblem}${name}</div></div>`;
    const tiers = [1, 2, 3].map((tier) => {
      const minor = spec.minor.find((m) => m.tier === tier);
      const majors = spec.major.filter((m) => m.tier === tier).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return `<div class="bm-tier"><div class="bm-minor">${minor ? iconBtn(minor, 't', 'is-minor') : ''}</div>
        <div class="bm-majors" role="group" aria-label="${esc(t(`prof.tier${tier}`))}">${majors.map((m, k) => {
          const on = s.t[tier - 1] === k + 1;
          lookup.set(`t${m.id}`, m);
          return `<button type="button" class="bm-ico is-major${on ? ' is-on' : ''}" data-trait="${i}:${tier}:${k + 1}" data-info="t${m.id}" aria-pressed="${on}" title="${esc(m.name)}">${gwIcon(m.icon, 'bm-ico-img', '', 40)}</button>`;
        }).join('')}</div></div>`;
    }).join('');
    return `<div class="bm-spec" data-row="${i}">
      <svg class="bm-spec-lines" aria-hidden="true" focusable="false"></svg>
      ${arrow}<div class="bm-emblem-cell">${emblem}${name}</div>${tiers}
      <div class="bm-wt">${spec.wt ? iconBtn(spec.wt, 't', 'is-minor', t('prof.weaponTrait')) : ''}</div>
    </div>`;
  }

  // ---------------------------------------------------------------- aba Habilidades
  const curWeapons = () => (st.env === 'water' ? [st.wU, ''] : st[barSet === 'A' ? 'wA' : 'wB']);
  // habilidade de arma num slot (Elementalist: atunamento; Thief: 3 depende da mão secundária)
  function weaponSkill(pair, slot) {
    const [m, o] = pair;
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
      return (el && list.find((s) => s.specialization === el.id && (!s.attunement || s.attunement === st.att)))
        || list.find((s) => !s.specialization) || list[0];
    });
  }

  function skillsHtml() {
    const pair = curWeapons();
    const wkeys = [1, 2, 3, 4, 5].map((n) => {
      const sk = weaponSkill(pair, `Weapon_${n}`);
      return `<div class="bm-key">${iconBtn(sk, 's', '', `${n}`)}<span class="bm-key-n">${n}</span></div>`;
    }).join('');
    let right;
    if (st.prof === 'Revenant') {
      const lg = prof.legends.find((l) => l.id === st.legends[0]);
      right = (lg?.skills || []).slice(0, 5).map((s, k) => `<div class="bm-key">${iconBtn(s, 's')}<span class="bm-key-n">${(k + 6) % 10}</span></div>`).join('');
    } else {
      const find = (kind, id) => slotSkills(kind).find((s) => s.id === id);
      right = [
        pickSlot('skill', 'heal', find('Heal', st.heal), tr('prof.slot.Heal', 'Heal')),
        ...[0, 1, 2].map((i) => pickSlot('skill', `util:${i}`, find('Utility', st.util[i]), tr('prof.slot.Utility', 'Utility'))),
        pickSlot('skill', 'elite', find('Elite', st.elite), tr('prof.slot.Elite', 'Elite')),
      ].map((h, k) => `<div class="bm-key">${h}<span class="bm-key-n">${(k + 6) % 10}</span></div>`).join('');
    }
    const mech = profMechanics().map((s, k) => `<div class="bm-key is-f">${iconBtn(s, 's')}<span class="bm-key-n">F${k + 1}</span></div>`).join('');
    const legends = st.prof === 'Revenant' ? `<div class="bm-legends">${[0, 1].map((i) => {
      const lg = prof.legends.find((l) => l.id === st.legends[i]);
      return `<div class="bm-legend"><span class="bm-gear-label">${esc(t('bm.legendN', { n: i + 1 }))}${lg ? `: <strong>${esc(lg.name)}</strong>` : ''}</span>
        <div class="bm-legend-row">${pickSlot('legend', String(i), lg ? { ...lg.swap, name: lg.name } : null, t('bm.legendN', { n: i + 1 }))}
        <div class="bm-keys">${(lg?.skills || []).map((s) => iconBtn(s, 's')).join('')}</div></div></div>`;
    }).join('')}</div>` : '';
    const att = st.prof === 'Elementalist' ? `<div class="bm-seg" role="group" aria-label="${esc(t('bm.attunement'))}">${ATTUNE.map((a) => `<button type="button" class="bm-seg-btn" data-att="${a}" aria-pressed="${a === st.att}">${esc(a)}</button>`).join('')}</div>` : '';
    // botão de troca de armas ao lado da barra (I ⇄ II); embaixo d'água mostra a arma aquática
    const swap = st.env === 'water'
      ? `<div class="bm-swap is-water" title="${esc(st.wU ? `${t('bm.water')}: ${typeLabel(st.wU)}` : t('bm.noWater'))}">${svg('water')}</div>`
      : `<button type="button" class="bm-swap" data-barset="${barSet === 'A' ? 'B' : 'A'}" title="${esc(t('bm.swap'))}" aria-label="${esc(t('bm.swap'))}">${svg('swap')}<span>${barSet === 'A' ? 'I' : 'II'}</span></button>`;
    const noW = st.env === 'water' && !st.wU ? `<p class="bm-desc">${esc(t('bm.noWater'))}</p>` : '';
    return `${att ? `<div class="bm-skill-opts">${att}</div>` : ''}
      ${mech ? `<div class="bm-keys bm-bar-f">${mech}</div>` : ''}
      <div class="bm-skillbar">${swap}<div class="bm-keys bm-bar-w">${wkeys}</div><div class="bm-keys bm-bar-u">${right}</div></div>
      ${noW}${legends}`;
  }

  function petsHtml() {
    return `<div class="bm-pets">${[0, 1].map((i) => {
      const p = bd.pets.find((x) => x.id === st.pets[i]);
      return `<div class="bm-pet">${pickSlot('pet', String(i), p, t('bm.petN', { n: i + 1 }), 'is-pet')}<span>${esc(p ? p.name : t('bm.petN', { n: i + 1 }))}</span></div>`;
    }).join('')}</div>`;
  }

  // ---------------------------------------------------------------- aba Equipamento
  const statSel = (slot) => `<select class="items-search-input itm-select bm-stat" data-gear="${slot}" aria-label="${esc(t(`bm.slot.${slot}`))}">
      <option value="0">${esc(t('bm.statsPick'))}</option>${bd.stats.map((s) => `<option value="${s.id}"${s.id === Number(st.gear[slot]) ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
  const byId = (list, id) => list.find((r) => r.id === Number(id));

  function gearHtml() {
    const pvp = st.mode === 'pvp';
    const row = (slot, extra = '') => `<div class="bm-gear-row"><span class="bm-gear-label">${esc(t(`bm.slot.${slot}`))}</span>${statSel(slot)}${extra}</div>`;
    // armas: atributos (fora do PvP) e sigils (duas mãos: 2 sigils)
    const wRow = (set, hand) => {
      const name = set === 'U' ? st.wU : st[set === 'A' ? 'wA' : 'wB'][hand];
      if (!name) return '';
      const slot = set === 'U' ? 'wU' : `w${set}${hand + 1}`;
      const sig = (h) => pickSlot('sigil', `${set}:${h}`, byId(bd.sigils, st.sigils[set][h]), t('bm.sigil'), 'is-small');
      const two = set === 'U' || is2h(name);
      return `<div class="bm-gear-row bm-wrow"><span class="bm-gear-label">${esc(t(`bm.slot.${slot}`))} · ${esc(typeLabel(name))}</span>
        ${pvp ? '' : statSel(slot)}<span class="bm-sigils">${sig(hand)}${two ? sig(1) : ''}</span></div>`;
    };
    const weapons = ['A', 'B'].map((set) => wRow(set, 0) + (is2h(st[set === 'A' ? 'wA' : 'wB'][0]) ? '' : wRow(set, 1))).join('') + wRow('U', 0);
    const relic = byId(bd.relics, st.relic);
    // casa com ícone + nome numa linha (a descrição aparece em Detalhes ao passar o mouse ou tocar)
    const upCard = (label, kind, key, row) => `<div class="bm-up">${pickSlot(kind, key, row, label, 'is-small')}
      <div class="bm-up-txt"><span class="bm-gear-label">${esc(label)}</span><strong>${esc(row ? short(row.name) : t('bm.none'))}</strong></div></div>`;
    const weaponCol = `<div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.weapons'))}</h3>
      ${weapons || `<p class="bm-desc">${esc(t('bm.noWeapons'))}</p>`}</div>`;
    // bônus das runas: cada runa diferente com quantas peças tem e quais bônus ficam ativos
    const runeIdsNow = runeIds(st);
    const runeBonus = runeCounts(st).map(([id, n]) => {
      const r = byId(bd.runes, id);
      if (!r) return '';
      return `<div class="bm-rune-sum"><strong>${esc(short(r.name))} <small>(${n}/6)</small></strong>
        <ol class="bm-rune-list">${r.b.map((b, i) => `<li class="${i < n ? 'is-on' : ''}">${esc(b)}</li>`).join('')}</ol></div>`;
    }).join('');
    const firstRune = runeIdsNow.find(Boolean);
    const runeTools = firstRune && runeIdsNow.some((id) => id !== firstRune)
      ? `<button type="button" class="guide-chip bm-mini" data-rune-all="${firstRune}">${esc(t('bm.runeAll'))}</button>` : '';
    const relicCard = upCard(t('bm.relic'), 'relic', 'relic', relic);
    if (pvp) {
      // no PvP a runa é uma só (vale pelas 6 peças)
      const am = byId(bd.amulets, st.amulet);
      return `<p class="bm-desc bm-mode-note">${esc(t('bm.pvpNote'))}</p>
        <div class="bm-gear-cols">
          <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.pvpGear'))}</h3>${upCard(t('bm.amulet'), 'amulet', 'amulet', am)}
            ${upCard(t('bm.rune'), 'rune', 'all', byId(bd.runes, firstRune))}${relicCard}${runeBonus}</div>
          ${weaponCol}
        </div>`;
    }
    const food = byId(bd.food, st.food);
    const cons = byId(bd.util, st.cons);
    const armorRow = (k, i) => row(k, pickSlot('rune', String(i), byId(bd.runes, runeIdsNow[i]), `${t('bm.runeOf')} ${t(`bm.slot.${k}`)}`, 'is-small'));
    return `<div class="bm-gear-all"><label class="bm-field"><span>${esc(t('bm.allStats'))}</span>
        <select class="items-search-input itm-select" data-gear-all><option value="">—</option>${bd.stats.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label></div>
      <div class="bm-gear-cols">
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.armor'))} <small>(${esc(tr(`prof.armor.${prof.armor}`, prof.armor))})</small></h3>
          ${ARMOR.map(armorRow).join('')}${runeTools}${runeBonus}</div>
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.trinkets'))}</h3>${TRINKETS.map((k) => row(k)).join('')}${relicCard}</div>
        ${weaponCol}
        <div class="bm-gear-col"><h3 class="bm-h3">${esc(t('bm.buffs'))}</h3>
          ${upCard(t('bm.food'), 'food', 'food', food)}
          ${upCard(t('bm.utility'), 'cons', 'cons', cons)}
          <h3 class="bm-h3">${esc(t('bm.infusions'))}${helpTip('bm.infHint')}</h3>
          <div class="bm-infs">${bd.infusions.map((f) => `<label class="bm-gear-row bm-inf">${gwIcon(f.icon, 'bm-inf-ico', '', 24)}<span class="bm-gear-label">+5 ${esc(attrLabel(f.attr))}</span>
            <input type="number" class="items-search-input" min="0" max="18" value="${Number(st.inf[f.attr]) || 0}" data-inf="${f.attr}" /></label>`).join('')}</div>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------- lado: totais e detalhes
  function totalsHtml() {
    const r = computeTotals(st, bd, prof.armor);
    const pc = (v) => `${fmtNum(v, 1)}%`;
    const n0 = (v) => fmtNum(v, 0);
    // grade de 2 colunas: ícone + número (o nome fica no balão e para leitor de tela)
    const cells = [
      ['sword', attrLabel('Power'), n0(r.tot.Power)], ['crosshair', attrLabel('Precision'), n0(r.tot.Precision)],
      ['shield', attrLabel('Toughness'), n0(r.tot.Toughness)], ['heart', attrLabel('Vitality'), n0(r.tot.Vitality)],
      ['star', attrLabel('CritDamage'), n0(r.tot.CritDamage)], ['drop', attrLabel('ConditionDamage'), n0(r.tot.ConditionDamage)],
      ['hourglass', attrLabel('ConditionDuration'), n0(r.tot.ConditionDuration)], ['up', attrLabel('BoonDuration'), n0(r.tot.BoonDuration)],
      ['cross', attrLabel('Healing'), n0(r.tot.Healing)], ['helm', t('bm.armorTotal'), n0(r.armor)],
      ['heartPlus', t('bm.health'), n0(r.hp)], ['target', t('bm.critChance'), pc(r.crit)],
      ['bolt', t('bm.critDmg'), pc(r.critDmg)], ['clockUp', t('bm.boonDur'), pc(r.boon)],
      ['clockDown', t('bm.condDur'), pc(r.cond)],
    ];
    return `<ul class="bm-attrs">${cells.map(([ico, label, val], i) => `<li class="${i >= 9 ? 'is-derived' : ''}" title="${esc(label)}">${svg(ico)}<span class="bm-sr">${esc(label)}</span><strong>${esc(val)}</strong></li>`).join('')}</ul>`;
  }

  // conteúdo do balão de detalhes: s = habilidade, t = trait (cartão completo com fatos);
  // u / p<tipo>: runa, sigil, relíquia, comida, utilitário, amuleto, pet, lenda, arma, profissão, especialização
  function infoHtml(info) {
    const row = info && lookup.get(info);
    if (!row) return '';
    if (info[0] !== 's' && info[0] !== 't') {
      const body = row.b ? `<ol class="bm-desc bm-rune-list">${row.b.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>`
        : row.a && !Array.isArray(row.a) ? `<p class="bm-desc">${Object.entries(row.a).map(([a, n]) => `+${fmtNum(n, 0)} ${esc(attrLabel(a))}`).join('<br>')}</p>`
          : row.d ? `<p class="bm-desc">${esc(row.d).replace(/\n/g, '<br>')}</p>` : '';
      return `<div class="bm-uinfo">${gwIcon(row.icon, 'bm-ico-img', '', 40)}<strong>${esc(short(row.name))}</strong></div>${body}`;
    }
    return skillCard(row, { tags: [{ text: info[0] === 't' ? t('bm.trait') : tr(`prof.slot.${row.pslot || row.slot}`, row.wslot || row.slot || '') }] });
  }

  // ---------------------------------------------------------------- resumo (bênçãos, condições, controle...)
  function activeRows() {
    const rows = [];
    const push = (r) => { if (r) rows.push(r); };
    const pairs = st.env === 'water' ? [[st.wU, '']] : [st.wA, st.wB];
    pairs.forEach((pair) => [1, 2, 3, 4, 5].forEach((n) => push(weaponSkill(pair, `Weapon_${n}`))));
    profMechanics().forEach(push);
    if (st.prof === 'Revenant') st.legends.forEach((id) => (prof.legends.find((l) => l.id === id)?.skills || []).forEach(push));
    else activeSlotSkills(st, { prof }).forEach((id) => push(prof.skills.find((s) => s.id === id)));
    st.specs.forEach((s) => {
      const spec = prof.specs.find((x) => x.id === s.id);
      if (!spec) return;
      spec.minor.forEach(push);
      [1, 2, 3].forEach((tier) => {
        const k = s.t[tier - 1];
        if (k) push(spec.major.filter((m) => m.tier === tier).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[k - 1]);
      });
    });
    return rows;
  }

  function summaryHtml() {
    const groups = Object.fromEntries(SUM_GROUPS.map((g) => [g, new Map()]));
    const add = (g, name, icon, src) => {
      const m = groups[g];
      if (!m.has(name)) m.set(name, { icon, src: new Set() });
      m.get(name).src.add(src);
    };
    activeRows().forEach((r) => (r.facts || []).forEach((f) => {
      const name = f.t;
      if (f.k === 'ComboField') { add('fields', f.v, f.i, r.name); return; }
      if (f.k === 'ComboFinisher') { add('finishers', String(f.v).replace(/\s*\(.*\)$/, ''), f.i, r.name); return; }
      if (f.k === 'StunBreak') { add('misc', 'StunBreak', f.i, r.name); return; }
      if (f.k === 'Unblockable') { add('misc', 'Unblockable', f.i, r.name); return; }
      if (f.k === 'Buff' || f.k === 'PrefixedBuff') {
        if (BOONS.has(name)) add('boons', name, f.i, r.name);
        else if (CONDS.has(name)) add('conds', name, f.i, r.name);
        else if (CONTROL.has(name)) add('control', name, f.i, r.name);
        else if (/ Aura$/.test(name)) add('auras', name, f.i, r.name);
        else if (MISC.has(name)) add('misc', name, f.i, r.name);
        return;
      }
      if (CONTROL.has(name)) add('control', name, f.i, r.name);
      else if (MISC.has(name)) add('misc', name, f.i, r.name);
    }));
    // faixa: cada grupo mostra todos os efeitos; aceso = a build dá (o número diz quantas fontes), apagado = não dá
    const fx = (g, name, inner) => {
      const x = groups[g].get(name);
      const label = name === 'StunBreak' ? t('bm.stunBreak') : name;
      const tip = x ? `${label} — ${[...x.src].slice(0, 6).join(', ')}${x.src.size > 6 ? '…' : ''}` : label;
      return `<li class="bm-fx${x ? ' is-on' : ''}" title="${esc(tip)}"><span class="bm-sr">${esc(label)}${x ? ` (${x.src.size})` : ''}</span>${inner}${x && x.src.size > 1 ? `<small aria-hidden="true">${x.src.size}</small>` : ''}</li>`;
    };
    const eff = bd.effects || {};
    const grp = (g, items, cols) => `<div class="bm-sum-g" style="--cols:${cols}"><span class="bm-sum-t">${esc(t(`bm.sum.${g}`))}</span><ul class="bm-fx-list">${items}</ul></div>`;
    const strip = SUM_STRIP.map(([g, names]) => grp(g, names.map((n) => fx(g, n, eff[n] ? gwIcon(eff[n], 'bm-fx-ico', '', 24) : `<span class="bm-fx-txt">${esc(n.slice(0, 2))}</span>`)).join(''), Math.ceil(names.length / 2))).join('');
    const combo = FIELDS.map((n) => fx('fields', n, `<span class="bm-field-dot is-${n.toLowerCase()}" aria-hidden="true">${esc(n[0])}</span>`)).join('')
      + FINISHERS.map((n) => fx('finishers', n, `<span class="bm-fin" aria-hidden="true">${svg(n.toLowerCase())}</span>`)).join('');
    return `<div class="bm-sum-groups">${strip}${grp('combo', combo, 7)}</div>`;
  }

  // ---------------------------------------------------------------- janela de escolha (ícones + busca)
  function pickOptions(kind, key) {
    const take = (list) => list.map((r) => ({ id: r.id, name: r.name, icon: r.icon }));
    if (kind === 'skill') {
      const k = key === 'heal' ? 'Heal' : key === 'elite' ? 'Elite' : 'Utility';
      return take(slotSkills(k));
    }
    if (kind === 'spec') {
      const i = Number(key);
      return prof.specs.filter((x) => (i === 2 || !x.elite) && !st.specs.some((o, j) => j !== i && o.id === x.id))
        .map((x) => ({ id: x.id, name: x.elite ? `${x.name} (${t('bm.elite')})` : x.name, icon: x.icon }));
    }
    if (kind === 'legend') return legendsAllowed().map((l) => ({ id: l.id, name: l.name, icon: l.swap?.icon }));
    if (kind === 'prof') return profIndex.map((p) => ({ id: p.id, name: tr(`prof.name.${p.id}`, p.name), icon: p.icon_big || p.icon }));
    if (kind === 'weapon') {
      const hand = key.split(':')[1];
      return weaponsFor(hand).map((w) => ({ id: w.name, name: typeLabel(w.name), icon: weaponIcon(w.name, hand) }));
    }
    if (kind === 'pet') return take(bd.pets);
    const list = { rune: bd.runes, sigil: bd.sigils, relic: bd.relics, food: bd.food, cons: bd.util, amulet: bd.amulets }[kind] || [];
    return list.map((r) => ({ id: r.id, name: short(r.name), icon: r.icon, d: r.d || (r.b || []).join(' · ') || (r.a && !Array.isArray(r.a) ? Object.entries(r.a).map(([a, n]) => `+${n} ${attrLabel(a)}`).join(' · ') : '') }));
  }
  const pickTitle = (kind) => ({ prof: t('bm.profession'), weapon: t('bm.weaponPick'), skill: t('bm.pickSkill'), spec: t('bm.specs'), legend: t('bm.legendN', { n: '' }).trim(), pet: t('bm.tab.pets'),
    rune: t('bm.rune'), sigil: t('bm.sigil'), relic: t('bm.relic'), food: t('bm.food'), cons: t('bm.utility'), amulet: t('bm.amulet') }[kind] || '');
  function currentPick(kind, key) {
    if (kind === 'skill') return key === 'heal' ? st.heal : key === 'elite' ? st.elite : st.util[Number(key.split(':')[1])];
    if (kind === 'spec') return st.specs[Number(key)].id;
    if (kind === 'prof') return st.prof;
    if (kind === 'weapon') { const [k, hand] = key.split(':'); return k === 'wU' ? st.wU : st[k][hand === 'main' ? 0 : 1]; }
    if (kind === 'legend') return st.legends[Number(key)];
    if (kind === 'pet') return st.pets[Number(key)];
    if (kind === 'sigil') { const [s, h] = key.split(':'); return st.sigils[s][Number(h)]; }
    if (kind === 'rune') return key === 'all' ? st.runes.find(Boolean) : st.runes[Number(key)];
    return st[kind];
  }

  const pop = document.createElement('div');
  pop.className = 'bm-pop';
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  const host = root.querySelector('.bm-page') || root;   // .bm-page tem position: relative
  host.appendChild(pop);

  function openPick(btn) {
    const { pick: kind, key } = btn.dataset;
    pick = { kind, key, anchor: btn };
    if (kind === 'prof') {
      // painel compacto: 1ª linha as 9 profissões; embaixo todas as especializações de elite (coluna = profissão,
      // linha = expansão). Clicar numa elite escolhe a profissão dela e põe a elite no 3º espaço.
      const curElite = st.specs[2]?.id;
      const cell = (val, icon, name, on) => `<li><button type="button" class="bm-pop-opt bm-pp-opt${on ? ' is-on' : ''}" data-val="${esc(val)}" title="${esc(name)}" aria-label="${esc(name)}" aria-pressed="${on}">${gwIcon(icon, 'bm-pop-ico', '', 32)}</button></li>`;
      const profs = profIndex.map((p) => cell(p.id, p.icon_big || p.icon, tr(`prof.name.${p.id}`, p.name), p.id === st.prof)).join('');
      const elites = profIndex.map((p) => p.specs.filter((s) => s.elite));
      const rows = Math.max(...elites.map((l) => l.length));
      let grid = '';
      for (let r = 0; r < rows; r++) {
        grid += profIndex.map((p, c) => {
          const s = elites[c][r];
          return s ? cell(`elite:${p.id}:${s.id}`, s.pi || s.icon, `${s.name} (${tr(`prof.name.${p.id}`, p.name)})`, p.id === st.prof && s.id === curElite) : '<li aria-hidden="true"></li>';
        }).join('');
      }
      pop.setAttribute('aria-label', t('bm.profession'));
      pop.innerHTML = `<div class="bm-pop-head"><strong>${esc(t('bm.profession'))}</strong><button type="button" class="bm-pop-x" data-pop-close aria-label="${esc(t('bm.close'))}">×</button></div>
        <ul class="bm-pop-list bm-pp" role="group" aria-label="${esc(t('bm.profession'))}">${profs}</ul>
        <ul class="bm-pop-list bm-pp is-elites" role="group" aria-label="${esc(t('bm.eliteSpecs'))}">${grid}</ul>`;
      pop.classList.add('is-prof');
      pop.hidden = false;
      placePop();
      (pop.querySelector('.bm-pop-opt.is-on') || pop.querySelector('.bm-pop-opt'))?.focus();
      return;
    }
    pop.classList.remove('is-prof');
    const opts = pickOptions(kind, key);
    const cur = currentPick(kind, key);
    const removable = kind !== 'spec' && kind !== 'legend' && kind !== 'prof';
    const long = opts.length > 14;
    pop.setAttribute('aria-label', pickTitle(kind));
    pop.innerHTML = `<div class="bm-pop-head"><strong>${esc(pickTitle(kind))}</strong><button type="button" class="bm-pop-x" data-pop-close aria-label="${esc(t('bm.close'))}">×</button></div>
      ${long ? `<input type="search" class="items-search-input bm-pop-q" placeholder="${esc(t('bm.pickSearch'))}" aria-label="${esc(t('bm.pickSearch'))}" autocomplete="off" />` : ''}
      <ul class="bm-pop-list${['skill', 'spec', 'legend'].includes(kind) ? ' is-grid' : ''}${kind === 'prof' || kind === 'weapon' ? ' is-grid is-named' : ''}">
        ${removable ? `<li><button type="button" class="bm-pop-opt is-none" data-val="0">${esc(t('bm.none'))}</button></li>` : ''}
        ${opts.map((o) => `<li><button type="button" class="bm-pop-opt${String(o.id) === String(cur) ? ' is-on' : ''}" data-val="${esc(o.id)}" data-q="${esc(`${o.name} ${o.d || ''}`.toLowerCase())}" title="${esc(o.d ? `${o.name}\n${o.d}` : o.name)}">
          ${gwIcon(o.icon, 'bm-pop-ico', '', 32)}<span class="bm-pop-name">${esc(o.name)}${o.d ? `<small>${esc(o.d)}</small>` : ''}</span></button></li>`).join('')}
      </ul>`;
    pop.hidden = false;
    placePop();
    (pop.querySelector('.bm-pop-q') || pop.querySelector('.bm-pop-opt.is-on') || pop.querySelector('.bm-pop-opt'))?.focus();
  }
  function placePop() {
    if (pop.hidden || !pick) return;
    if (window.matchMedia('(max-width: 640px)').matches) { pop.style.left = ''; pop.style.top = ''; pop.classList.add('is-sheet'); return; }
    pop.classList.remove('is-sheet');
    const a = pick.anchor.getBoundingClientRect();
    const r = host.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let left = a.left - r.left;
    left = Math.max(0, Math.min(left, r.width - w));
    let top = a.bottom - r.top + 6;
    if (a.bottom + h + 6 > window.innerHeight && a.top - h - 6 > 0) top = a.top - r.top - h - 6;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }
  function closePick({ focus = true } = {}) {
    if (pop.hidden) return;
    pop.hidden = true;
    const k = pick && `[data-pick="${pick.kind}"][data-key="${CSS.escape(pick.key)}"]`;
    pick = null;
    if (focus && k) main.querySelector(k)?.focus();
  }
  function applyPick(val) {
    const { kind, key } = pick;
    const n = Number(val);
    if (kind === 'prof') {
      closePick();
      const [, eProf, eId] = String(val).match(/^elite:([^:]+):(\d+)$/) || [];
      if (eProf) {
        // elite: mesma profissão = só troca o 3º espaço; outra profissão = build nova dela com a elite no 3º espaço
        if (eProf === st.prof) { update((s) => { s.specs[2] = { id: Number(eId), t: [0, 0, 0] }; }); return; }
        const { name, mode, env } = st;
        const b = blank(eProf);
        b.specs[2] = { id: Number(eId), t: [0, 0, 0] };
        setState({ ...b, name, mode, env }, { keepId: true });
        return;
      }
      if (val !== st.prof) { const { name, mode, env } = st; setState({ ...blank(val), name, mode, env }, { keepId: true }); }
      return;
    }
    if (kind === 'weapon') {
      const [k, hand] = key.split(':');
      const v = val === '0' ? '' : val;
      update((s) => { if (k === 'wU') s.wU = v; else s[k][hand === 'main' ? 0 : 1] = v; });
      closePick();
      return;
    }
    update((s) => {
      if (kind === 'skill') {
        if (key === 'heal') s.heal = n;
        else if (key === 'elite') s.elite = n;
        else {
          const i = Number(key.split(':')[1]);
          const j = s.util.indexOf(n);
          if (n && j >= 0 && j !== i) s.util[j] = s.util[i];   // a mesma utilitária não fica em dois lugares: troca
          s.util[i] = n;
        }
      } else if (kind === 'spec') s.specs[Number(key)] = { id: n, t: [0, 0, 0] };
      else if (kind === 'legend') { const i = Number(key); const j = s.legends.indexOf(val); if (j >= 0 && j !== i) s.legends[j] = s.legends[i]; s.legends[i] = val; }
      else if (kind === 'pet') s.pets[Number(key)] = n;
      else if (kind === 'sigil') { const [set, h] = key.split(':'); s.sigils[set][Number(h)] = n; }
      else if (kind === 'rune') {
        // peça vazia: a primeira runa escolhida já vai para as peças ainda sem runa (o comum é 6 iguais)
        if (key === 'all') s.runes = new Array(6).fill(n);
        else {
          const empty = s.runes.every((id) => !id);
          s.runes[Number(key)] = n;
          if (empty && n) s.runes = s.runes.map(() => n);
        }
      } else s[kind] = n;
    });
    closePick();
  }
  pop.addEventListener('click', (e) => {
    if (e.target.closest('[data-pop-close]')) { closePick(); return; }
    const o = e.target.closest('[data-val]');
    if (o) applyPick(o.dataset.val);
  });
  // detalhe de uma opção da janela (habilidade, runa, sigil...) para o balão; '' = só o nome
  const optInfo = (o) => {
    if (!pick || o.dataset.val === '0') return '';
    const id = o.dataset.val;
    let row = null;
    let key = '';
    if (pick.kind === 'skill') { row = prof.skills.find((s) => String(s.id) === id); key = `s${id}`; }
    else if (['spec', 'legend', 'prof', 'weapon'].includes(pick.kind)) return '';
    else {
      const list = { rune: bd.runes, sigil: bd.sigils, relic: bd.relics, food: bd.food, cons: bd.util, amulet: bd.amulets, pet: bd.pets }[pick.kind] || [];
      row = list.find((r) => String(r.id) === id);
      key = `p${pick.kind}:${id}`;
    }
    if (!row) return '';
    lookup.set(key, row);
    lastOptKey = key;
    return infoHtml(key);
  };
  let lastOptKey = '';
  pop.addEventListener('input', (e) => {
    if (!e.target.matches('.bm-pop-q')) return;
    const q = e.target.value.trim().toLowerCase();
    pop.querySelectorAll('.bm-pop-opt[data-q]').forEach((b) => { b.parentElement.hidden = !!q && !b.dataset.q.includes(q); });
  });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePick(); } });
  const onDocDown = (e) => {
    if (!root.isConnected) { document.removeEventListener('pointerdown', onDocDown, true); window.removeEventListener('resize', placePop); return; }
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-pick]')) closePick({ focus: false });
  };
  document.addEventListener('pointerdown', onDocDown, true);
  window.addEventListener('resize', placePop);

  // ---------------------------------------------------------------- desenho
  function panelHtml() {
    if (tab === 'traits') return [0, 1, 2].map(specRow).join('');
    if (tab === 'gear') return gearHtml();
    if (tab === 'pets') return petsHtml();
    return skillsHtml();
  }
  // linhas de conexão da aba Traits: emblema -> trait menor -> escolha do grupo -> próximo trait menor ...
  // (medidas pela posição real dos ícones, então seguem o tamanho da tela)
  function drawTraitLines() {
    main.querySelectorAll('.bm-spec[data-row]').forEach((row) => {
      const svgEl = row.querySelector('.bm-spec-lines');
      if (!svgEl) return;
      const box = row.getBoundingClientRect();
      if (!box.width) return;
      const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top]; };
      // a linha só vai até onde há escolha: emblema -> 1º menor; e só segue (pela escolha) para o próximo
      // menor quando o grupo tem um trait escolhido. Grupo sem escolha: a linha para no menor dele.
      const els = [row.querySelector('.bm-emblem')];
      for (const tier of row.querySelectorAll('.bm-tier')) {
        const minor = tier.querySelector('.bm-minor .bm-ico');
        if (minor) els.push(minor);
        const pick = tier.querySelector('.bm-ico.is-major.is-on');
        if (!pick) break;
        els.push(pick);
      }
      const pts = els.filter(Boolean).map(mid);
      svgEl.setAttribute('viewBox', `0 0 ${box.width.toFixed(1)} ${box.height.toFixed(1)}`);
      const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      svgEl.innerHTML = pts.length > 1 ? `<path class="bm-line-bg" d="${d}"/><path class="bm-line" d="${d}"/>` : '';
    });
  }
  const linesSoon = () => { if (tab === 'traits') requestAnimationFrame(drawTraitLines); };
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => { if (!root.isConnected) { ro.disconnect(); return; } linesSoon(); });
    ro.observe(main);
  }

  // ---------------------------------------------------------------- balão de detalhes
  // Passar o mouse em qualquer coisa (habilidade, trait, arma, runa, sigil, relíquia, comida, utilitário, amuleto,
  // especialização, pet, ícones do resumo, atributos) mostra um balão junto do mouse; ele vira de lado se faltar
  // espaço e some ao tirar o mouse. No toque: o 1º toque mostra o balão, o 2º toque no mesmo ícone faz a ação
  // (escolher/abrir); tocar fora fecha. Coisas sem detalhe (abas, ambiente, casas vazias) agem já no 1º toque.
  const tipEl = document.createElement('div');
  tipEl.className = 'bm-tip';
  tipEl.setAttribute('role', 'tooltip');
  tipEl.hidden = true;
  document.body.appendChild(tipEl);
  let tipFor = null;
  let lastPointer = 'mouse';
  const ACTS = '[data-pick],[data-trait],[data-val],[data-tab],[data-goto],[data-env],[data-mode],[data-barset],[data-att],[data-rune-all],[data-prof]';
  const tipTarget = (el) => {
    const x = el?.closest?.('[data-info],[data-bm-tip],[title]');
    if (!x || x.closest('.help-tip') || !(main.contains(x) || pop.contains(x))) return null;
    if (x.hasAttribute('title')) { if (x.title) x.dataset.bmTip = x.title; x.removeAttribute('title'); }
    return x;
  };
  // "rico" = tem descrição ou números (habilidade, trait, runa...); só nome (arma, profissão, pet) não pede 2º toque
  const richKey = (k) => {
    const row = lookup.get(k);
    return /^[st]/.test(k) || !!(row && (row.b || row.d || (row.a && !Array.isArray(row.a))));
  };
  const tipHtml = (x) => {
    if (x.dataset.info) { const h = infoHtml(x.dataset.info); if (h) return { h, rich: richKey(x.dataset.info) }; }
    if (x.dataset.val && pop.contains(x)) { const h = optInfo(x); if (h) return { h, rich: richKey(lastOptKey) }; }
    return x.dataset.bmTip ? { h: `<p class="bm-tip-txt">${esc(x.dataset.bmTip)}</p>`, rich: false } : null;
  };
  function placeTip(px, py) {
    const m = 8;
    const gap = 16;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    let left;
    let top;
    if (px != null) {
      left = px + gap; if (left + w > vw - m) left = px - gap - w;
      top = py + gap; if (top + h > vh - m) top = py - gap - h;
    } else {
      const r = tipFor.getBoundingClientRect();
      left = r.left + r.width / 2 - w / 2;
      top = r.bottom + 8; if (top + h > vh - m) top = r.top - 8 - h;
    }
    tipEl.style.left = `${Math.round(Math.max(m, Math.min(left, vw - m - w)))}px`;
    tipEl.style.top = `${Math.round(Math.max(m, Math.min(top, vh - m - h)))}px`;
  }
  function showTip(x, pt) {
    const c = tipHtml(x);
    if (!c) { hideTip(); return null; }
    if (tipFor !== x) {
      tipEl.innerHTML = c.h;
      tipEl.classList.toggle('is-text', !c.rich);
      tipEl.querySelectorAll('details').forEach((d) => { d.open = true; });
    }
    tipFor = x;
    tipEl.hidden = false;
    placeTip(pt?.[0], pt?.[1]);
    return c;
  }
  function hideTip() { tipFor = null; tipEl.hidden = true; }

  // eventos de ponteiro (pointerover/move/out): já dizem se é mouse ou toque; o toque é tratado em onTipTap
  const onTipOver = (e) => {
    if (!root.isConnected) { cleanupTip(); return; }
    lastPointer = e.pointerType || 'mouse';
    if (lastPointer === 'touch') return;
    const x = tipTarget(e.target);
    if (!x) { hideTip(); return; }
    if (x !== tipFor) showTip(x, [e.clientX, e.clientY]);
  };
  const onTipMove = (e) => { if (tipFor && e.pointerType !== 'touch') placeTip(e.clientX, e.clientY); };
  const onTipOut = (e) => {
    if (e.pointerType === 'touch') return;
    const to = e.relatedTarget;
    if (!to || !(main.contains(to) || pop.contains(to))) hideTip();
  };
  const onTipFocus = (e) => {
    if (lastPointer === 'touch') return;
    const x = tipTarget(e.target);
    if (x && x.matches(':focus-visible')) showTip(x);
  };
  const onTipBlur = (e) => { if (tipFor && tipFor === e.target) hideTip(); };
  // toque: 1º toque mostra o balão (se o ícone tem detalhe); 2º toque no mesmo ícone faz a ação
  const onTipTap = (e) => {
    if (lastPointer !== 'touch') { hideTip(); return; }
    const x = tipTarget(e.target);
    if (!x) { hideTip(); return; }
    const acts = x.matches(ACTS);
    if (tipFor === x) { hideTip(); return; }
    const c = tipHtml(x);
    if (acts && !c?.rich) { hideTip(); return; }   // aba, ambiente, casa vazia...: age já
    if (showTip(x) && acts) { e.preventDefault(); e.stopPropagation(); }
  };
  const onTipDown = (e) => {
    if (!root.isConnected) { cleanupTip(); return; }
    lastPointer = e.pointerType || 'mouse';
    if (tipFor && !tipFor.contains(e.target)) hideTip();
  };
  // aparelho com toque e mouse: o tipo do último ponteiro também vale ao só mover o mouse
  const onTipPtrMove = (e) => { if (e.pointerType) lastPointer = e.pointerType; };
  const onTipScroll = () => { if (tipFor && lastPointer === 'touch') hideTip(); };
  const onTipKey = (e) => { if (e.key === 'Escape') hideTip(); };
  [main, pop].forEach((el) => {
    el.addEventListener('pointerover', onTipOver);
    el.addEventListener('pointermove', onTipMove);
    el.addEventListener('pointerout', onTipOut);
    el.addEventListener('focusin', onTipFocus);
    el.addEventListener('focusout', onTipBlur);
    el.addEventListener('click', onTipTap, true);
  });
  document.addEventListener('pointerdown', onTipDown, true);
  document.addEventListener('pointermove', onTipPtrMove, true);
  window.addEventListener('scroll', onTipScroll, true);
  document.addEventListener('keydown', onTipKey);
  function cleanupTip() {
    tipEl.remove();
    document.removeEventListener('pointerdown', onTipDown, true);
    document.removeEventListener('pointermove', onTipPtrMove, true);
    window.removeEventListener('scroll', onTipScroll, true);
    document.removeEventListener('keydown', onTipKey);
  }

  function render() {
    lookup.clear();
    hideTip();
    const panel = panelHtml();
    // topo (barra + linha fina) | abas (ícones) · painel · atributos e detalhes | faixa do resumo
    main.innerHTML = `
      <section class="guide-tool bm-sec bm-head">${headHtml()}${subHtml()}</section>
      <div class="bm-grid">
        ${tabsHtml()}
        <section class="guide-tool bm-sec bm-panel" id="bm-panel" role="tabpanel" aria-labelledby="bm-tab-${tab}">${panel}</section>
        <aside class="bm-side">
          <section class="guide-tool bm-sec bm-stats"><h2 class="bm-h2 bm-lvl-h"><span>${esc(t('bm.totals'))}</span><small class="bm-lvl">${esc(t('bm.level80'))}</small>${helpTip(st.mode === 'pvp' ? 'bm.totalsNotePvp' : 'bm.totalsNote')}</h2>${totalsHtml()}</section>        </aside>
      </div>
      <section class="guide-tool bm-sec bm-sum" aria-label="${esc(t('bm.summary'))}"><h2 class="bm-sum-h" title="${esc(t('bm.summary'))}"><span aria-hidden="true">Σ</span><span class="bm-sr">${esc(t('bm.summary'))}</span>${helpTip('bm.sumNote')}</h2>${summaryHtml()}</section>`;
    codeEl.value = encodeChatCode(st, { bd, prof });
    nameEl.value = st.name || '';
    linesSoon();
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
    const pk = e.target.closest('[data-pick]');
    if (pk) { if (pick && pick.anchor === pk && !pop.hidden) closePick(); else openPick(pk); return; }
    const p = e.target.closest('[data-prof]');
    if (p && p.dataset.prof !== st.prof) { const { name, mode, env } = st; setState({ ...blank(p.dataset.prof), name, mode, env }, { keepId: true }); return; }
    const tb = e.target.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; render(); main.querySelector(`#bm-tab-${tab}`)?.focus(); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { tab = go.dataset.goto; render(); main.querySelector(`#bm-tab-${tab}`)?.focus(); return; }
    const ra = e.target.closest('[data-rune-all]');
    if (ra) { update((s) => { s.runes = new Array(6).fill(Number(ra.dataset.runeAll)); }); return; }
    const md = e.target.closest('[data-mode]');
    if (md) { update((s) => { s.mode = md.dataset.mode; }); return; }
    const en = e.target.closest('[data-env]');
    if (en) { update((s) => { s.env = en.dataset.env; }); return; }
    const tr2 = e.target.closest('[data-trait]');
    if (tr2) {
      const [i, tier, k] = tr2.dataset.trait.split(':').map(Number);
      update((s) => { s.specs[i].t[tier - 1] = s.specs[i].t[tier - 1] === k ? 0 : k; });
      return;
    }
    const a = e.target.closest('[data-att]');
    if (a) { update((s) => { s.att = a.dataset.att; }); return; }
    const bs = e.target.closest('[data-barset]');
    if (bs) { barSet = bs.dataset.barset; render(); }
  });
  // abas com as setas do teclado
  main.addEventListener('keydown', (e) => {
    const tb = e.target.closest('[data-tab]');
    if (!tb || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const list = [...main.querySelectorAll('[data-tab]')].map((b) => b.dataset.tab);
    const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const i = (list.indexOf(tb.dataset.tab) + (fwd ? 1 : list.length - 1)) % list.length;
    tab = list[i];
    render();
    main.querySelector(`#bm-tab-${tab}`)?.focus();
  });
  main.addEventListener('change', (e) => {
    const el = e.target;
    const d = el.dataset;
    const v = el.value;
    if ('weapon' in d) {
      const [key, hand] = d.weapon.split(':');
      update((s) => { if (key === 'wU') s.wU = v; else s[key][hand === 'main' ? 0 : 1] = v; });
    } else if ('gear' in d) update((s) => { s.gear[d.gear] = Number(v); });
    else if ('gearAll' in d) {
      if (v) update((s) => { [...ARMOR, ...TRINKETS, ...WEAPON_SLOTS].forEach((k) => { s.gear[k] = Number(v); }); });
    } else if ('inf' in d) {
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
        const keep = { gear: st.gear, runes: st.runes, relic: st.relic, sigils: st.sigils, inf: st.inf, name: st.name, mode: st.mode, env: st.env, food: st.food, cons: st.cons, amulet: st.amulet };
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
  // ?prof=guardian&spec=ID: build nova já na profissão (e na especialização) pedida
  // (é para onde vão os links antigos da página Profissões e builds, #profissoes?p=...&spec=...)
  if (!start && params.get('prof')) {
    const want = params.get('prof').toLowerCase();
    const p = profIndex.find((x) => x.id.toLowerCase() === want);
    if (p) {
      start = blank(p.id);
      const sp = p.specs.find((s) => String(s.id) === params.get('spec'));
      if (sp) {
        const slot = sp.elite ? 2 : 0;
        start.specs.forEach((s) => { if (s.id === sp.id) s.id = 0; });
        start.specs[slot] = { id: sp.id, t: [0, 0, 0] };
        tab = 'traits';
      }
    }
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
