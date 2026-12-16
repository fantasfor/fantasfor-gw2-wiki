// Montarias (#montarias): cada montaria com um resumo escrito por nós (de onde vem e para que serve)
// e a galeria de skins. As habilidades de montaria não estão no /v2/skills hoje; se um dia vierem, aparecem sozinhas.
// Dados: assets/data/mounts.json (tools/build_gw2_pages.py). Endereço: #montarias?m=griffon
import { t, tCount } from '../i18n.js';
import { loadData, esc, gwIcon, skillCard, moreBlock } from '../data.js';
import { copyLinkButton } from '../share.js';

const SLOT_ORDER = ['Weapon_1', 'Weapon_2', 'Weapon_3', 'Weapon_4', 'Weapon_5', 'Elite', 'Utility_1', 'Utility_2', 'Utility_3', 'Heal'];

export async function initMountsPage(root, params) {
  const navEl = root.querySelector('#mounts-nav');
  const list = root.querySelector('#mounts-list');
  let mounts;
  try {
    mounts = await loadData('mounts');
  } catch (e) {
    list.innerHTML = `<div class="items-error">${esc(t('common.errorLoading', { msg: e.message }))}</div>`;
    return null;
  }
  navEl.innerHTML = mounts.map((m) => `<a class="mounts-jump" href="#montarias?m=${esc(m.id)}">${gwIcon(m.icon, 'mounts-jump-icon', '', 40)}<span>${esc(m.name)}</span></a>`).join('');

  list.innerHTML = mounts.map((m) => {
    const skills = [...m.skills].sort((a, b) => SLOT_ORDER.indexOf(a.mslot) - SLOT_ORDER.indexOf(b.mslot));
    const skins = m.skins.length ? moreBlock(`<ul class="mounts-skins">${m.skins.map(([name, icon]) => `<li>${gwIcon(icon, 'mounts-skin-icon', '', 64)}<span>${esc(name)}</span></li>`).join('')}</ul>`) : '';
    return `<article class="gp-card mounts-card" id="mount-${esc(m.id)}">
      <header>
        ${gwIcon(m.icon, 'mounts-icon', '', 72)}
        <div class="gp-title"><h2>${esc(m.name)}</h2><span class="gp-sub">${esc(t(`mount.${m.id}.from`))}</span></div>
      </header>
      <p class="gp-desc">${esc(t(`mount.${m.id}.what`))}</p>
      ${skills.length ? `<h3 class="maps-sub">${esc(t('mount.skills'))}</h3>
      <div class="mounts-skills">${skills.map((s) => skillCard(s, { tags: [{ text: t(`mount.slot.${s.mslot}`) === `mount.slot.${s.mslot}` ? s.mslot : t(`mount.slot.${s.mslot}`) }] })).join('')}</div>` : ''}
      <h3 class="maps-sub">${esc(tCount('mount.skins', m.skins.length))}</h3>
      ${skins}
      <footer>${copyLinkButton(`#montarias?m=${m.id}`)}</footer>
    </article>`;
  }).join('');

  const focus = params?.get('m');
  if (focus) {
    const el = list.querySelector(`#mount-${CSS.escape(focus)}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'start' }); return { keepScroll: true }; }
  }
  return null;
}
