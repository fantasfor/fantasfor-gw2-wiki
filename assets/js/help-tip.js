// Ícone "?" de ajuda (componente comum das wikis Fantasfor).
// Textos de instrução da página ("Digite o nome...", "Leia de baixo para cima...", caixas "Como funciona") não ficam
// soltos: ficam num "?" ao lado do título ou do campo. A mensagem aparece:
// - ao passar o mouse (some ao sair, mas dá para levar o mouse até o balão);
// - ao focar pelo teclado (Tab); Esc fecha;
// - ao tocar ou clicar (abre e fecha; toque fora fecha). Vale para o celular.
//
// Marcação no HTML (a mensagem vem da mesma chave i18n que o texto usava, então funciona em PT e EN):
//   <button type="button" class="help-tip" aria-label="Ajuda" data-i18n-aria="site.help" data-tip-key="cr.pickHint">?</button>
// Opções:
//   data-tip="texto"                 texto pronto (sem HTML); no JS: helpTip('', { text })
//   data-tip-key="a.how1 a.how2"     uma ou mais chaves i18n (com várias, vira uma lista)
//   data-tip-title="a.howTitle"      título em negrito no topo do balão (chave i18n)
//   data-tip-src="id"                copia o conteúdo de um elemento escondido da página (lista montada pelo JS)
// No JS: helpTip('cr.treeHint') devolve o HTML do botão.
import { t } from './i18n.js?v=gw-63ad2385';

let bubble = null;
let current = null;   // botão com o balão aberto
let pinned = false;   // aberto por clique/toque (não fecha ao tirar o mouse)
let hideTimer = 0;

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// HTML do botão, para páginas montadas pelo JS. keys: chave ou lista de chaves i18n
export function helpTip(keys, { title = '', src = '', text = '', cls = '' } = {}) {
  const k = Array.isArray(keys) ? keys.join(' ') : (keys || '');
  return `<button type="button" class="help-tip${cls ? ` ${cls}` : ''}" aria-label="${escHtml(t('site.help'))}"`
    + `${k ? ` data-tip-key="${escHtml(k)}"` : ''}${title ? ` data-tip-title="${escHtml(title)}"` : ''}`
    + `${text ? ` data-tip="${escHtml(text)}"` : ''}${src ? ` data-tip-src="${escHtml(src)}"` : ''} aria-expanded="false">?</button>`;
}

// "?" sozinho numa linha (para a explicação de uma aba que não tem título próprio)
export function helpLine(keys, opts) {
  return `<div class="help-line">${helpTip(keys, opts)}</div>`;
}

function tipHtml(btn) {
  const parts = [];
  if (btn.dataset.tipTitle) parts.push(`<strong class="help-bubble-title">${escHtml(t(btn.dataset.tipTitle))}</strong>`);
  const keys = (btn.dataset.tipKey || '').split(/\s+/).filter(Boolean);
  // os textos do i18n são nossos e podem ter <strong>; o texto pronto (data-tip) entra sem HTML
  if (keys.length === 1) parts.push(`<p>${t(keys[0])}</p>`);
  else if (keys.length > 1) parts.push(`<ul>${keys.map((k) => `<li>${t(k)}</li>`).join('')}</ul>`);
  if (btn.dataset.tip) parts.push(`<p>${escHtml(btn.dataset.tip)}</p>`);
  if (btn.dataset.tipSrc) {
    const src = document.getElementById(btn.dataset.tipSrc);
    if (src && src.innerHTML.trim()) parts.push(src.innerHTML);
  }
  return parts.join('');
}

function ensureBubble() {
  if (bubble && document.body.contains(bubble)) return bubble;
  bubble = document.createElement('div');
  bubble.className = 'help-bubble';
  bubble.id = 'help-bubble';
  bubble.setAttribute('role', 'tooltip');
  bubble.hidden = true;
  bubble.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  bubble.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned) scheduleHide(); });
  document.body.appendChild(bubble);
  return bubble;
}

// coloca o balão embaixo do "?" (ou em cima, se não couber) sem sair da tela
function place() {
  if (!current || !bubble || bubble.hidden) return;
  const m = 8;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const r = current.getBoundingClientRect();
  if (r.bottom < 0 || r.top > vh) { hide(); return; }
  bubble.style.maxWidth = `${Math.min(340, vw - m * 2)}px`;
  bubble.style.maxHeight = '';
  bubble.style.left = '0px';
  bubble.style.top = '0px';
  const b = bubble.getBoundingClientRect();
  let left = r.left + r.width / 2 - b.width / 2;
  left = Math.max(m, Math.min(left, vw - b.width - m));
  const below = vh - r.bottom - m;
  const above = r.top - m;
  let top;
  let side;
  if (b.height + 6 <= below || below >= above) { top = r.bottom + 6; side = 'below'; } else { top = r.top - 6 - b.height; side = 'above'; }
  const room = (side === 'below' ? below : above) - 6;
  bubble.style.maxHeight = `${Math.max(80, room)}px`;
  if (side === 'above') top = r.top - 6 - Math.min(b.height, Math.max(80, room));
  bubble.style.left = `${Math.round(left)}px`;
  bubble.style.top = `${Math.round(Math.max(m, top))}px`;
  bubble.dataset.side = side;
  const arrow = Math.max(12, Math.min(r.left + r.width / 2 - left, b.width - 12));
  bubble.style.setProperty('--arrow-x', `${Math.round(arrow)}px`);
}

function show(btn, pin = false) {
  clearTimeout(hideTimer);
  const html = tipHtml(btn);
  if (!html) return;
  if (current && current !== btn) hide();
  ensureBubble();
  current = btn;
  pinned = pin;
  bubble.innerHTML = html;
  bubble.scrollTop = 0;
  bubble.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-describedby', bubble.id);
  btn.classList.add('is-open');
  place();
}

function hide() {
  clearTimeout(hideTimer);
  if (current) {
    current.setAttribute('aria-expanded', 'false');
    current.removeAttribute('aria-describedby');
    current.classList.remove('is-open');
  }
  current = null;
  pinned = false;
  if (bubble) bubble.hidden = true;
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hide, 180);
}

// liga tudo uma vez só (delegação de eventos: vale para "?" que aparecem depois, montados pelo JS)
export function initHelpTips() {
  if (initHelpTips.done) return;
  initHelpTips.done = true;
  const tipOf = (e) => e.target.closest?.('.help-tip');

  document.addEventListener('pointerover', (e) => {
    const btn = tipOf(e);
    if (!btn || e.pointerType !== 'mouse') return;
    if (btn === current) { clearTimeout(hideTimer); return; }
    if (!pinned) show(btn);
  });
  document.addEventListener('pointerout', (e) => {
    const btn = tipOf(e);
    if (!btn || e.pointerType !== 'mouse' || btn !== current || pinned) return;
    if (e.relatedTarget && btn.contains(e.relatedTarget)) return;
    scheduleHide();
  });
  document.addEventListener('focusin', (e) => {
    const btn = tipOf(e);
    if (!btn) return;
    let kb = false;
    try { kb = btn.matches(':focus-visible'); } catch (err) { kb = false; }
    if (kb && btn !== current) show(btn);
  });
  document.addEventListener('focusout', (e) => {
    const btn = tipOf(e);
    if (btn && btn === current && !pinned && !(bubble && bubble.contains(e.relatedTarget))) scheduleHide();
  });
  document.addEventListener('click', (e) => {
    const btn = tipOf(e);
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      if (btn === current && pinned) hide();
      else show(btn, true);
      return;
    }
    if (current && !(bubble && bubble.contains(e.target))) hide();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) { const btn = current; hide(); btn.focus({ preventScroll: true }); }
  });
  window.addEventListener('resize', () => place());
  window.addEventListener('scroll', (e) => { if (e.target !== bubble) place(); }, true);
  window.addEventListener('hashchange', hide);
  window.addEventListener('langchange', hide);
}
