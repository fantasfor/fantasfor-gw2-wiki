// Links internos para as "páginas de origem" dos baús (o evento, o mapa, o baú, a missão...) e os baús que saem
// de cada evento da agenda. Dados: assets/data/chest/src.json (tools/build_gw2_internal_links.py), feito só com os
// dados que o site já tem. Nada de link de conteúdo para outros sites: o que não tem página nossa vira texto.
import { loadData, esc } from './data.js?v=gw-2d92e0ae';

let srcP = null;
let src = { src: {}, ev: {} };

// carrega uma vez (as funções abaixo respondem na hora depois disso)
export function loadSrcLinks() {
  if (!srcP) {
    srcP = loadData('chest/src').then((d) => { src = { src: d.src || {}, ev: d.ev || {} }; return src; })
      .catch(() => { srcP = null; return src; });
  }
  return srcP;
}

// endereço do nosso site para uma página de origem ('' = não temos)
export const srcHref = (page) => src.src[page] || '';

// a página de origem como link interno, ou só o nome
export function srcLink(page, cls = 'chest-src-link') {
  const href = srcHref(page);
  return href ? `<a class="${cls}" href="${esc(href)}">${esc(page)}</a>` : `<span class="${cls} is-plain">${esc(page)}</span>`;
}

// baús e sacolas que saem de um evento da agenda: [[id, nome, ícone, raridade], ...]
export const eventRewards = (name) => src.ev[name] || [];
