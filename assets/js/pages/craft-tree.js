// Árvore de fabricação (aba da página Receitas), no formato da Bancada de trabalho da wiki do Soulmask:
// o item escolhido no topo, os ingredientes embaixo ligados por linhas, até os materiais básicos;
// à esquerda, os materiais básicos já somados para a quantidade escolhida.
// No GW2 a "bancada" é a disciplina de crafting (e o nível que a receita pede).
import { t } from '../i18n.js?v=gw-c92f238e';
import { esc, normalize, gwIcon, fmtNum } from '../data.js?v=gw-c92f238e';
import { loadCraft, itemOf, rarLabel, treeHash } from '../crafting.js?v=gw-c92f238e';

const MAX_DEPTH = 9;
const DEFAULT_ITEM = 46738;   // Deldrimor Steel Ingot: aberto quando o endereço não traz item

export async function initCraftTree(root, params) {
  const search = root.querySelector('#wb-search');
  const suggest = root.querySelector('#wb-suggest');
  const qtyEl = root.querySelector('#wb-qty');
  const out = root.querySelector('#wb-result');          // materiais totais (coluna da esquerda)
  const treeArea = root.querySelector('#wb-tree-area');  // árvore (coluna da direita)
  const main = root.querySelector('#wb-main');
  const titleEl = root.querySelector('#wb-tree-title');
  const hintEl = root.querySelector('#wb-hint');

  // no PC, as duas colunas ocupam a altura que sobra na tela (sem rolar a página); no celular, empilham
  function fitHeight() {
    if (!main.isConnected) { window.removeEventListener('resize', fitHeight); return; }
    const top = main.getBoundingClientRect().top + window.scrollY;
    main.style.setProperty('--wb-h', `${Math.max(460, window.innerHeight - top - 16)}px`);
  }
  window.addEventListener('resize', fitHeight);

  let g;
  try {
    g = await loadCraft();
  } catch (e) {
    treeArea.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  const craftable = [...g.byOut.keys()].map((id) => ({ id, it: itemOf(g, id), hay: normalize(itemOf(g, id)[0]) }));
  const choice = {};      // item -> índice da receita escolhida (quando há mais de uma)
  let current = null;

  const name = (id) => itemOf(g, id)[0];
  const rarCls = (id) => { const r = itemOf(g, id)[2]; return r ? ` rar-${esc(r)}` : ''; };
  const benchName = (r) => `${r.disc.join(', ') || t('wb.noDisc')} · ${t('craft.level', { n: fmtNum(r.lv, 0) })}`;
  const recipeOf = (id) => {
    const rs = g.byOut.get(id) || [];
    const ri = Math.min(choice[id] || 0, Math.max(0, rs.length - 1));
    return { rs, ri, r: rs[ri] };
  };

  // árvore de cima para baixo: o produto no topo, os materiais embaixo ligados por linhas
  const totals = new Map();   // materiais básicos somados
  function expand(id, qty, depth, path) {
    const { r } = typeof id === 'number' ? recipeOf(id) : {};
    if (!r || depth >= MAX_DEPTH || path.has(id)) {
      totals.set(id, (totals.get(id) || 0) + qty);
      return '';
    }
    const crafts = Math.ceil(qty / (r.n || 1));
    const next = new Set(path); next.add(id);
    const kids = r.ing.map(([iid, n]) => `<li class="wb-node">${itemNode(iid, crafts * n, depth + 1, next)}</li>`).join('');
    return `<ul class="wb-branch">${kids}</ul>`;
  }

  function itemNode(id, qty, depth, path) {
    const isItem = typeof id === 'number';
    const { rs, ri, r } = isItem ? recipeOf(id) : { rs: [] };
    const icon = gwIcon(itemOf(g, id)[1], 'wb-icon', '', 44);
    const frame = isItem
      ? `<button type="button" class="wb-frame${r ? '' : ' wb-frame-leaf'}${rarCls(id)}" data-item-link="${esc(id)}" title="${esc(name(id))}">${icon}</button>`
      : `<span class="wb-frame wb-frame-leaf" title="${esc(name(id))}">${icon}</span>`;
    return `<div class="wb-card">
        <span class="wb-frames">${frame}</span>
        <span class="wb-name${rarCls(id)}">${esc(name(id))}</span>
        <span class="wb-n">×${esc(fmtNum(qty, 0))}</span>
        ${r ? `<span class="wb-bench"><span>${esc(benchName(r))}</span></span>` : ''}
        ${rs.length > 1 ? `<select class="wb-alt" data-alt="${esc(id)}" aria-label="${esc(t('wb.otherRecipe'))}">${rs.map((x, i) => `<option value="${i}" ${i === ri ? 'selected' : ''}>${esc(t('wb.recipeN', { n: i + 1 }))} (${esc(x.disc[0] || '')})</option>`).join('')}</select>` : ''}
      </div>${expand(id, qty, depth, path)}`;
  }

  function render() {
    if (!current) return;
    totals.clear();
    const qty = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    const tree = `<ul class="wb-branch wb-root"><li class="wb-node">${itemNode(current, qty, 0, new Set())}</li></ul>`;
    // moedas (carma etc.) no fim; itens em ordem alfabética
    const base = [...totals.entries()].sort((a, b) => (typeof a[0] === 'number' ? 0 : 1) - (typeof b[0] === 'number' ? 0 : 1)
      || name(a[0]).localeCompare(name(b[0])));
    titleEl.textContent = name(current);
    titleEl.className = rarCls(current).trim();
    hintEl.textContent = t('wb.treeHint');
    treeArea.innerHTML = `<div class="wb-tree-scroll"><div class="wb-tree">${tree}</div></div>`;
    out.innerHTML = `
      <h3 class="wb-base-title">${esc(t('wb.baseTitle'))}</h3>
      <p class="wb-side-hint">${esc(t('wb.baseHint'))}</p>
      <div class="wb-base">${base.map(([id, n]) => {
        const it = itemOf(g, id);
        const inner = `${gwIcon(it[1], 'wb-icon', '', 34)}<span class="wb-name${rarCls(id)}">${esc(it[0])}</span><span class="wb-n">×${esc(fmtNum(n, 0))}</span>`;
        return `<div class="wb-base-row">${typeof id === 'number'
          ? `<button type="button" class="wb-item" data-item-link="${esc(id)}">${inner}</button>`
          : `<span class="wb-item">${inner}</span>`}
          ${it[2] ? `<span class="wb-base-src">${esc(rarLabel(it[2]))}</span>` : ''}
        </div>`;
      }).join('')}</div>`;
    fitHeight();
    const sc = treeArea.querySelector('.wb-tree-scroll');
    if (sc) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2;   // árvore larga começa centrada no produto
  }

  function syncUrl() {
    const q = Math.max(1, Math.min(999, Number(qtyEl.value) || 1));
    history.replaceState(null, '', `${treeHash(current)}${q > 1 ? `&qty=${q}` : ''}`);
  }

  function pickItem(id) {
    if (!g.byOut.has(id)) return;
    current = id;
    search.value = name(id);
    suggest.hidden = true;
    syncUrl();
    render();
  }

  search.addEventListener('input', () => {
    const q = normalize(search.value.trim());
    if (q.length < 2) { suggest.hidden = true; return; }
    const list = craftable.filter((x) => x.hay.includes(q))
      .sort((a, b) => (a.hay.startsWith(q) ? 0 : 1) - (b.hay.startsWith(q) ? 0 : 1) || a.it[0].localeCompare(b.it[0]))
      .slice(0, 12);
    suggest.innerHTML = list.length ? list.map(({ id, it }) => `<li><button type="button" data-pick="${esc(id)}">${gwIcon(it[1], 'wb-icon', '', 34)}<span class="${rarCls(id).trim()}">${esc(it[0])}</span></button></li>`).join('')
      : `<li class="wb-suggest-none">${esc(t('wb.noMatch'))}</li>`;
    suggest.hidden = false;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = suggest.querySelector('[data-pick]'); if (first) pickItem(Number(first.dataset.pick)); }
    if (e.key === 'Escape') suggest.hidden = true;
  });
  suggest.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) pickItem(Number(b.dataset.pick)); });
  document.addEventListener('click', (e) => { if (suggest.isConnected && !e.target.closest('.wb-pick')) suggest.hidden = true; });
  qtyEl.addEventListener('input', () => { render(); syncUrl(); });
  main.addEventListener('change', (e) => {
    const s = e.target.closest('[data-alt]');
    if (s) { choice[s.dataset.alt] = Number(s.value); render(); }
  });

  // arrastar a árvore com o mouse, como num mapa (no celular o dedo já rola a área sozinho).
  // Só vira arrasto depois de mover alguns pixels; assim clicar num item continua normal.
  let drag = null;
  let justDragged = false;
  main.addEventListener('pointerdown', (e) => {
    const sc = e.target.closest('.wb-tree-scroll');
    if (!sc || e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('select, input, textarea')) return;
    drag = { sc, id: e.pointerId, x: e.clientX, y: e.clientY, left: sc.scrollLeft, top: sc.scrollTop, moving: false };
  });
  main.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      drag.moving = true;
      drag.sc.classList.add('is-dragging');
      try { drag.sc.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    }
    e.preventDefault();
    drag.sc.scrollLeft = drag.left - dx;
    drag.sc.scrollTop = drag.top - dy;
  });
  const endDrag = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (drag.moving) {
      justDragged = true;   // o clique que vem logo depois do arrasto é ignorado
      setTimeout(() => { justDragged = false; }, 0);
      drag.sc.classList.remove('is-dragging');
    }
    drag = null;
  };
  main.addEventListener('pointerup', endDrag);
  main.addEventListener('pointercancel', endDrag);
  main.addEventListener('lostpointercapture', endDrag);
  main.addEventListener('click', (e) => {
    if (justDragged) { e.preventDefault(); e.stopPropagation(); justDragged = false; }
  }, true);
  main.addEventListener('dragstart', (e) => { if (e.target.closest('.wb-tree-scroll')) e.preventDefault(); });

  main.addEventListener('click', (e) => {
    const link = e.target.closest('[data-item-link]');
    if (link && window.openItemModal) { e.preventDefault(); window.openItemModal(link.dataset.itemLink); }
  });

  const want = Number(params?.get('item'));
  const qty = Number(params?.get('qty'));
  if (qty > 1) qtyEl.value = String(Math.min(999, qty));
  pickItem(g.byOut.has(want) ? want : DEFAULT_ITEM);
  if (!current) pickItem(craftable[0]?.id);
  return null;
}
