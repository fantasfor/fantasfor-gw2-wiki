// Mystic Forge (#forja): guia escrito por nós com os usos mais comuns da Forja Mística.
// Não há lista completa de receitas: a API oficial não traz as receitas da Forja, e a base aberta da comunidade
// (gw2efficiency recipe-nesting) foi retirada do ar em 2026. Os itens citados em cada uso vêm do índice local
// (assets/data/items/index.json, achados pelo nome) e o preço vem ao vivo do Trading Post (api.guildwars2.com).
import { t } from '../i18n.js?v=gw-c085c1bb';
import { esc, fmtNum } from '../data.js?v=gw-c085c1bb';
import { loadItemIndex, BIT, fillIcons } from './items.js?v=gw-c085c1bb';
import { rarLabel } from '../crafting.js?v=gw-c085c1bb';

const API = 'https://api.guildwars2.com/v2/';

// cada uso: chave do texto (forge.<k>.title / .text) e os itens que ele cita (nome em inglês, como na API)
const USES = [
  { k: 'clover', items: ['Mystic Clover', 'Mystic Coin', 'Glob of Ectoplasm', 'Obsidian Shard'] },
  { k: 'promote', items: ['Philosopher\'s Stone', 'Pile of Crystalline Dust', 'Vial of Powerful Blood', 'Vial of Potent Blood'] },
  { k: 'legendary', items: ['Gift of Fortune', 'Gift of Mastery', 'Mystic Clover', 'Glob of Ectoplasm'] },
  { k: 'gamble', items: [] },
  { k: 'upgrades', items: [] },
  { k: 'gemstones', items: ['Amalgamated Gemstone', 'Mystic Coin'] }
];

function coins(v) {
  if (v == null) return '—';
  const g = Math.floor(v / 10000);
  const s = Math.floor((v % 10000) / 100);
  const c = v % 100;
  const parts = [];
  if (g) parts.push(`<span class="coin coin-g">${fmtNum(g, 0)}</span>`);
  if (s) parts.push(`<span class="coin coin-s">${s}</span>`);
  if (c || !parts.length) parts.push(`<span class="coin coin-c">${c}</span>`);
  return `<span class="coins">${parts.join('')}</span>`;
}

export async function initForgePage(root) {
  const list = root.querySelector('#forge-list');
  const updated = root.querySelector('#forge-updated');
  let idx = null;
  try {
    idx = await loadItemIndex();
  } catch (e) {
    idx = null;   // sem o índice a página ainda mostra os textos
  }
  // nome -> linha do índice (o primeiro vendável, senão o de menor id)
  const byName = new Map();
  if (idx) {
    for (const r of idx.r) {
      const old = byName.get(r[1]);
      if (!old || (!(old[5] & BIT.tp) && (r[5] & BIT.tp))) byName.set(r[1], r);
    }
  }
  const rowsOf = (names) => names.map((n) => byName.get(n)).filter(Boolean);

  const chip = (r) => {
    const rar = idx.rar[r[3]];
    return `<li class="forge-item rar-${esc(rar)}">
        <a href="#itens?item=${r[0]}" class="forge-item-link" data-item-link="${r[0]}"><img class="forge-icon" data-icon-id="${r[0]}" alt="" width="36" height="36" referrerpolicy="no-referrer" />
          <span><strong>${esc(r[1])}</strong><small>${esc(rarLabel(rar))}</small></span></a>
        <span class="forge-price" data-price="${r[0]}">${r[5] & BIT.tp ? '<span class="tp-wait"></span>' : esc(t('forge.notTradable'))}</span>
      </li>`;
  };

  list.innerHTML = USES.map((u) => {
    const rows = rowsOf(u.items);
    return `<article class="gp-card forge-card">
        <header><div class="gp-title"><h2>${esc(t(`forge.${u.k}.title`))}</h2></div></header>
        <p class="gp-desc">${esc(t(`forge.${u.k}.text`))}</p>
        ${rows.length ? `<ul class="forge-items">${rows.map(chip).join('')}</ul>` : ''}
      </article>`;
  }).join('');

  fillIcons(list);
  list.addEventListener('click', (e) => {
    const a = e.target.closest('[data-item-link]');
    if (!a || !window.openItemModal) return;
    e.preventDefault();
    window.openItemModal(a.dataset.itemLink);
  });

  // preço ao vivo (menor oferta de venda) dos itens vendáveis citados
  const ids = [...new Set([...list.querySelectorAll('[data-price]')].filter((el) => el.querySelector('.tp-wait'))
    .map((el) => Number(el.dataset.price)))];
  if (!ids.length) return null;
  try {
    const r = await fetch(`${API}commerce/prices?ids=${ids.join(',')}`, { credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const prices = new Map((await r.json()).map((p) => [p.id, p]));
    list.querySelectorAll('[data-price]').forEach((el) => {
      const p = prices.get(Number(el.dataset.price));
      if (p) el.innerHTML = `<small>${esc(t('tp.colSell'))}</small>${coins(p.sells?.unit_price || null)}`;
    });
    updated.textContent = t('tp.updated', { time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  } catch (e) {
    list.querySelectorAll('[data-price] .tp-wait').forEach((el) => { el.parentElement.textContent = '—'; });
    updated.textContent = t('tp.apiError');
  }
  return null;
}
