// Acesso aos dados do jogo (assets/data/*.json gerados por tools/build_gw2_data.py a partir da API oficial do GW2)
// e peças compartilhadas pelas páginas (ícones, cartão de habilidade/trait, "Mostrar mais", copiar código do chat).
import { t, locale } from './i18n.js?v=gw-1683410c';
import { withVersion } from './site-version.js?v=gw-1683410c';

const cache = {};

// a versão do site vai no endereço (dados novos a cada publicação) e 'no-cache' ainda revalida com o servidor (ETag)
export function loadData(name) {
  if (!cache[name]) {
    cache[name] = fetch(withVersion(`assets/data/${name}.json`), { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${name}.json: HTTP ${r.status}`);
      return r.json();
    }).catch((e) => {
      delete cache[name];
      throw e;
    });
  }
  return cache[name];
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Texto multi-linha seguro
export function escLines(value) {
  return esc(value).replace(/\n/g, '<br>');
}

export function normalize(value) {
  return (value || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function fmtNum(v, digits = 2) {
  return Number(v).toLocaleString(locale(), { maximumFractionDigits: digits });
}

// ícones oficiais: os JSON guardam só "ASSINATURA/123.png" do servidor de imagens da ArenaNet
const RENDER = 'https://render.guildwars2.com/file/';
export const iconUrl = (path) => (!path ? '' : /^https:\/\//.test(path) ? path : RENDER + path);

export function gwIcon(path, cls = 'sk-icon', alt = '', size = 48) {
  if (!path) return `<span class="${cls} game-icon-empty" aria-hidden="true"></span>`;
  return `<img class="${cls}" src="${esc(iconUrl(path))}" alt="${esc(alt)}" loading="lazy" width="${size}" height="${size}" referrerpolicy="no-referrer" />`;
}

// ------------------------------------------------------------------ "Mostrar mais" genérico
export function moreBlock(body, { cls = '', open = false } = {}) {
  if (!body) return '';
  return `<details class="boss-more more-block${cls ? ` ${cls}` : ''}"${open ? ' open' : ''}>
    <summary><span class="boss-more-on">${esc(t('common.more'))}</span><span class="boss-more-off">${esc(t('common.less'))}</span></summary>
    <div class="boss-more-body">${body}</div>
  </details>`;
}

// ------------------------------------------------------------------ fatos de habilidades e traits
// rótulos que a API manda em inglês: os mais comuns ganham tradução (o resto fica como no jogo)
// - com texto na API: o texto (traduzido se houver tradução; senão como no jogo);
// - sem texto (a API manda só o tipo, ex.: "AttributeAdjust"): o nome legível do tipo (fact.type.*);
// - AttributeAdjust com atributo (f.a): o nome do atributo ("Poder" / "Power") e o valor com sinal ("+120").
const trOr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
export function factLabel(f) {
  if (f.k === 'Buff' || f.k === 'PrefixedBuff') return f.t; // nome de bênção/condição: como no jogo
  const raw = !f.t || f.t === f.k;
  if (f.k === 'AttributeAdjust' && typeof f.a === 'string' && raw) return trOr(`attr.${f.a}`, f.a);
  if (raw) return trOr(`fact.type.${f.k}`, f.k);
  return trOr(`fact.${f.t}`, f.t);
}

export function factValue(f) {
  if (f.k === 'AttributeAdjust' && f.v && !/^[-+]/.test(f.v)) return `+${f.v}`;
  if (f.k === 'BuffConversion' && Array.isArray(f.a)) {
    const pct = String(f.v || '').split('%')[0];
    return `${pct}% ${trOr(`attr.${f.a[0]}`, f.a[0])} → ${trOr(`attr.${f.a[1]}`, f.a[1])}`;
  }
  return f.v;
}

export function factsHtml(list) {
  if (!list?.length) return '';
  return `<ul class="sk-facts">${list.map((f) => {
    const label = factLabel(f);
    const v = factValue(f);
    return `<li class="sk-fact"${f.d ? ` title="${esc(f.d)}"` : ''}>${f.i ? `<img src="${esc(iconUrl(f.i))}" alt="" loading="lazy" width="18" height="18" referrerpolicy="no-referrer">` : ''}<span>${esc(label)}${v ? `: <strong>${esc(v)}</strong>` : ''}</span></li>`;
  }).join('')}</ul>`;
}

const recharge = (facts) => facts?.find((f) => f.k === 'Recharge')?.v || '';

// código de chat ([&...]): colado no chat do jogo, vira o link da habilidade/item
export function chatButton(code, label = t('chat.copy'), title = t('chat.copyTitle')) {
  if (!code) return '';
  return `<button type="button" class="chat-copy" data-chat-copy="${esc(code)}" title="${esc(title)}">${esc(label)} <code>${esc(code)}</code></button>`;
}

// cartão de habilidade ou trait. tags: [{text, cls}]
export function skillCard(s, { tags = [], id = '' } = {}) {
  const cd = recharge(s.facts);
  const facts = (s.facts || []).filter((f) => f.k !== 'Recharge');
  const extra = (s.skills || []).map((x) => `<div class="sk-sub">${skillCard(x, { tags: [{ text: t('prof.grantedSkill') }] })}</div>`).join('');
  return `<article class="sk-card"${id ? ` id="${esc(id)}"` : ''}>
    ${gwIcon(s.icon, 'sk-icon', '', 48)}
    <div class="sk-head">
      <h3 class="sk-name">${esc(s.name)}</h3>
      ${tags.filter((x) => x?.text).map((x) => `<span class="sk-tag${x.cls ? ` ${x.cls}` : ''}">${esc(x.text)}</span>`).join('')}
      ${cd ? `<span class="sk-tag is-cd" title="${esc(t('fact.Recharge'))}">⟳ ${esc(cd)}</span>` : ''}
    </div>
    ${s.desc ? `<p class="sk-desc">${esc(s.desc)}</p>` : '<span></span>'}
    ${facts.length || s.chat || extra ? `<div class="sk-body">
      ${facts.length > 6 ? `${factsHtml(facts.slice(0, 6))}${moreBlock(factsHtml(facts.slice(6)))}` : factsHtml(facts)}
      ${s.chat ? `<div class="sk-foot">${chatButton(s.chat)}</div>` : ''}
      ${extra}
    </div>` : ''}
  </article>`;
}

// clique em "Copiar código" (vale para o site todo)
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-chat-copy]');
  if (!b) return;
  e.preventDefault();
  const code = b.dataset.chatCopy;
  let ok = true;
  try { await navigator.clipboard.writeText(code); } catch (err) {
    const ta = document.createElement('textarea');
    ta.value = code;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  const old = b.innerHTML;
  b.textContent = t(ok ? 'chat.copied' : 'chat.copyFail');
  setTimeout(() => { if (b.isConnected) b.innerHTML = old; }, 1400);
});
