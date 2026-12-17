// "Copiar link": endereço próprio de um item, zumbi ou POI (abre a página certa já com ele aberto/filtrado).
// Uso: copyLinkButton('#itens?item=gunHandgunT1Pistol') -> HTML do botão; o clique é tratado uma vez para o site todo.
import { t } from './i18n.js?v=gw-c92f238e';
import { esc } from './data.js?v=gw-c92f238e';

export const siteLink = (hash) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}${hash}`;

export function copyLinkButton(hash, cls = '') {
  return `<button type="button" class="map-btn copy-link-btn${cls ? ` ${cls}` : ''}" data-copy-link="${esc(hash)}" title="${esc(t('share.copyTitle'))}">${esc(t('share.copy'))}</button>`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* sem permissão: tenta o outro jeito */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy-link]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const url = siteLink(b.dataset.copyLink);
  const ok = await copy(url);
  if (!ok) { window.prompt(t('share.copy'), url); return; }
  b.textContent = t('share.copied');
  setTimeout(() => { if (b.isConnected) b.textContent = t('share.copy'); }, 1600);
}, true);
