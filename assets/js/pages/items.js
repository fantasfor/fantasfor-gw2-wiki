// Itens (#itens): todos os itens do jogo, no mesmo jeito da aba Itens da wiki do Soulmask (grade de cartões,
// "Mostrar mais" em blocos e a janela do item com tudo). A antiga aba Lendárias (#lendarias) abre esta com o
// atalho "Arsenal Lendário".
// Dados: assets/data/items/index.json (tools/build_gw2_items.py) = lista leve [id, nome, tipo, raridade, nível, bits];
// a ficha completa de cada item fica em items/d/<id/1000>.json e só é baixada quando o item é aberto (crafting.js).
// Os ícones dos cartões na tela vêm da API pública (/v2/items, um pedido por bloco de 48): 74 mil ícones no índice
// pesariam mais de 700 KB.
// Endereço: #itens?q=ectoplasm&type=CraftingMaterial&rar=Exotic&quick=armory&disc=weaponsmith&item=19721
// (disc = disciplina em minúsculas ou "forge"; é a antiga lista da aba Receitas, que virou o filtro "Fabricáveis por
// disciplina")
import { t, tCount } from '../i18n.js?v=gw-f3267294';
import { loadData, esc, normalize, fmtNum } from '../data.js?v=gw-f3267294';
import { openItemModal, rarLabel } from '../crafting.js?v=gw-f3267294';

const PAGE = 48;
const RAR_ORDER = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary'];
export const BIT = { tp: 1, armory: 2, craft: 4, used: 8, forge: 16, vend: 32 };

const tr = (key, fallback) => { const s = t(key); return s === key ? fallback : s; };
export const itemTypeLabel = (ty) => tr(`itype.${ty}`, ty);

// ícones dos itens na tela: um pedido à API para o bloco inteiro; o que já veio fica guardado
const iconCache = new Map();
export async function fetchIcons(ids) {
  const need = ids.filter((id) => !iconCache.has(id));
  for (let i = 0; i < need.length; i += 200) {
    const chunk = need.slice(i, i + 200);
    try {
      const r = await fetch(`https://api.guildwars2.com/v2/items?ids=${chunk.join(',')}`, { credentials: 'omit' });
      if (r.ok || r.status === 206) (await r.json()).forEach((x) => iconCache.set(x.id, x.icon || ''));
    } catch (e) { /* sem ícone: o cartão fica com o quadro vazio */ }
    chunk.forEach((id) => { if (!iconCache.has(id)) iconCache.set(id, ''); });
  }
  return iconCache;
}

// coloca os ícones nos <img data-icon-id> que ainda estão vazios
export async function fillIcons(container) {
  const imgs = [...container.querySelectorAll('img[data-icon-id]:not([src])')];
  if (!imgs.length) return;
  const cache = await fetchIcons([...new Set(imgs.map((im) => Number(im.dataset.iconId)))]);
  imgs.forEach((im) => { const u = cache.get(Number(im.dataset.iconId)); if (u) im.src = u; else im.classList.add('is-empty'); });
}

let indexP = null;
export function loadItemIndex() {
  if (!indexP) indexP = loadData('items/index').catch((e) => { indexP = null; throw e; });
  return indexP;
}

export async function initItemsPage(root, params) {
  const search = root.querySelector('#itm-search');
  const typeSel = root.querySelector('#itm-type');
  const rarSel = root.querySelector('#itm-rar');
  const discSel = root.querySelector('#itm-disc');
  const count = root.querySelector('#itm-count');
  const grid = root.querySelector('#itm-grid');
  const quickEl = root.querySelector('#itm-quick');
  const moreWrap = root.querySelector('#itm-more');
  const moreBtn = moreWrap.querySelector('button');
  const moreInfo = moreWrap.querySelector('small');
  let data;
  try {
    data = await loadItemIndex();
  } catch (e) {
    grid.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const { types, rar } = data;
  const rows = data.r;
  const keys = rows.map((r) => normalize(r[1]));

  const typeOpts = types.map((ty, i) => [i, itemTypeLabel(ty)]).filter(([, l]) => l).sort((a, b) => a[1].localeCompare(b[1]));
  typeSel.innerHTML = `<option value="">${esc(t('itm.allTypes'))}</option>${typeOpts.map(([i, l]) => `<option value="${esc(types[i])}">${esc(l)}</option>`).join('')}`;
  const rarOpts = RAR_ORDER.filter((r) => rar.includes(r));
  rarSel.innerHTML = `<option value="">${esc(t('tp.allRar'))}</option>${rarOpts.map((r) => `<option value="${r}">${esc(rarLabel(r))}</option>`).join('')}`;

  const discs = data.disc || [];
  discSel.innerHTML = `<option value="">${esc(t('itm.discLabel'))}</option>${discs.map((d) => `<option value="${esc(d.toLowerCase())}">${esc(tr(`rec.disc.${d}`, d))}</option>`).join('')}<option value="forge">${esc(t('itm.discForge'))}</option>`;
  const discParam = (params.get('disc') || '').toLowerCase();
  if (discParam === 'forge' || discs.some((d) => d.toLowerCase() === discParam)) discSel.value = discParam;

  if (params.get('q')) search.value = params.get('q');
  if (types.includes(params.get('type'))) typeSel.value = params.get('type');
  if (rar.includes(params.get('rar'))) rarSel.value = params.get('rar');
  // "Baús e containers": os containers com conteúdo ou origem conhecida (chest/index.json, wiki GFDL 1.3)
  let chestIds = null;
  const chestIdx = await loadData('chest/ids').catch(() => null);
  if (chestIdx?.ids) chestIds = new Set(chestIdx.ids);
  else quickEl.querySelector('[data-quick="chest"]')?.remove();
  const QUICK_OK = (k) => BIT[k] || (k === 'chest' && chestIds);
  let quick = QUICK_OK(params.get('quick')) ? params.get('quick') : '';

  function card(r) {
    const [id, name, ty, ra, lv, bits] = r;
    const rarity = rar[ra];
    const tags = [
      bits & BIT.armory ? `<span class="itm-tag itm-tag-armory">${esc(t('itm.tagArmory'))}</span>` : '',
      bits & BIT.craft ? `<span class="itm-tag">${esc(t('itm.tagCraft'))}</span>` : '',
      bits & BIT.forge ? `<span class="itm-tag itm-tag-forge">${esc(t('itm.discForge'))}</span>` : '',
      bits & BIT.vend ? `<span class="itm-tag itm-tag-vend">NPC</span>` : '',
      bits & BIT.tp ? `<span class="itm-tag itm-tag-tp">${esc(t('itm.tagTp'))}</span>` : '',
      chestIds?.has(id) ? `<span class="itm-tag itm-tag-chest">${esc(t('itm.tagChest'))}</span>` : ''
    ].join('');
    return `<article class="item-card itm-card rar-${esc(rarity)}">
        <button type="button" class="item-card-header itm-head" data-item-id="${id}">
          <img class="item-card-icon itm-icon" data-icon-id="${id}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" />
          <div class="item-card-title-section">
            <h3 class="item-card-title itm-name">${esc(name)}</h3>
            <span class="item-card-category">${esc([rarLabel(rarity), itemTypeLabel(types[ty]), lv ? t('craft.level', { n: lv }) : ''].filter(Boolean).join(' · '))}</span>
          </div>
        </button>
        ${tags || bits & (BIT.craft | BIT.forge) ? `<div class="itm-tags">${tags}${bits & (BIT.craft | BIT.forge) ? `<a class="itm-tag itm-tag-craft" href="#crafting?item=${id}">${esc(t('cr.seeCrafting'))} →</a>` : ''}</div>` : ''}
      </article>`;
  }

  let current = [];
  let shown = 0;
  function showMore() {
    const slice = current.slice(shown, shown + PAGE);
    if (slice.length) { grid.insertAdjacentHTML('beforeend', slice.map(card).join('')); fillIcons(grid); }
    shown += slice.length;
    const left = current.length - shown;
    moreWrap.hidden = left <= 0;
    moreBtn.textContent = t('itm.showMore', { n: Math.min(PAGE, left) });
    moreInfo.textContent = t('itm.shownOf', { a: fmtNum(shown, 0), b: fmtNum(current.length, 0) });
  }

  function syncUrl() {
    const sp = new URLSearchParams();
    if (search.value.trim()) sp.set('q', search.value.trim());
    if (typeSel.value) sp.set('type', typeSel.value);
    if (rarSel.value) sp.set('rar', rarSel.value);
    if (quick) sp.set('quick', quick);
    if (discSel.value) sp.set('disc', discSel.value);
    const s = sp.toString();
    history.replaceState(null, '', `#itens${s ? `?${s}` : ''}`);
  }

  function render() {
    const q = normalize(search.value.trim());
    const ty = typeSel.value ? types.indexOf(typeSel.value) : -1;
    const ra = rarSel.value ? rar.indexOf(rarSel.value) : -1;
    const bit = quick && quick !== 'chest' ? BIT[quick] : 0;
    const onlyChest = quick === 'chest' ? chestIds : null;
    const dv = discSel.value;
    const dmask = dv === 'forge' ? -1 : dv ? 1 << discs.findIndex((d) => d.toLowerCase() === dv) : 0;
    quickEl.querySelectorAll('[data-quick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quick === quick)));
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (ty >= 0 && r[2] !== ty) continue;
      if (ra >= 0 && r[3] !== ra) continue;
      if (bit && !(r[5] & bit)) continue;
      if (onlyChest && !onlyChest.has(r[0])) continue;
      if (dmask === -1 ? !(r[5] & BIT.forge) : dmask && !(r[6] & dmask)) continue;
      if (q && !keys[i].includes(q)) continue;
      out.push(r);
    }
    // nome que começa com a busca vem primeiro
    if (q) out.sort((a, b) => (normalize(a[1]).startsWith(q) ? 0 : 1) - (normalize(b[1]).startsWith(q) ? 0 : 1));
    current = out;
    shown = 0;
    count.textContent = tCount('itm.count', out.length).replace(String(out.length), fmtNum(out.length, 0));
    grid.innerHTML = out.length ? '' : `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
    moreWrap.hidden = true;
    showMore();
  }

  let debounce;
  search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => { syncUrl(); render(); }, 180); });
  typeSel.addEventListener('change', () => { syncUrl(); render(); });
  rarSel.addEventListener('change', () => { syncUrl(); render(); });
  discSel.addEventListener('change', () => { syncUrl(); render(); });
  quickEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick]');
    if (!b) return;
    quick = b.dataset.quick === quick ? '' : b.dataset.quick;
    syncUrl();
    render();
  });
  moreBtn.addEventListener('click', () => {
    const first = shown;
    showMore();
    grid.children[first]?.querySelector('button')?.focus({ preventScroll: true });
  });
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('[data-item-id]');
    if (c) { e.preventDefault(); openItemModal(c.dataset.itemId); }
  });
  render();
  if (params.get('item')) openItemModal(params.get('item'));
  return null;
}
