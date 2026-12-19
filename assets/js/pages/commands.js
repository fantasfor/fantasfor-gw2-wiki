// Comandos de chat (#comandos): comandos de "/" do jogo, com explicações escritas por nós, e a lista de emotes.
// Sem API: a lista fica aqui. Conferida com o jogo em dezembro de 2026.
// Endereço: #comandos?q=busca
import { t, getLang } from '../i18n.js?v=gw-c87419a1';
import { helpTip } from '../help-tip.js?v=gw-c87419a1';
import { esc, normalize } from '../data.js?v=gw-c87419a1';

// [comandos, atalhos, explicação PT, explicação EN]
const SECTIONS = [
  ['channels', [
    ['/say', '/s', 'Fala com quem está perto do seu personagem.', 'Talks to players close to your character.'],
    ['/map', '/m', 'Fala com todo mundo no mesmo mapa ou cidade.', 'Talks to everyone in the same map or city.'],
    ['/party', '/p', 'Fala com o seu grupo (ou o seu subgrupo, num esquadrão).', 'Talks to your party (or your subgroup, in a squad).'],
    ['/squad', '/d', 'Fala com o esquadrão inteiro.', 'Talks to the whole squad.'],
    ['/team', '/t', 'Fala com o seu time no PvP e no WvW.', 'Talks to your team in PvP and WvW.'],
    ['/guild', '/g', 'Fala com a guilda que você está representando.', 'Talks to the guild you are representing.'],
    ['/guild1 … /guild6', '/g1 … /g6', 'Fala com cada uma das suas guildas (1 a 6), mesmo sem representar.', 'Talks to each of your guilds (1 to 6), even if you are not representing it.'],
    ['/whisper [nome]', '/w', 'Mensagem particular para um jogador.', 'Private message to a player.'],
    ['/reply', '/r', 'Responde a última pessoa que mandou mensagem particular para você.', 'Replies to the last person who sent you a private message.'],
  ]],
  ['group', [
    ['/invite [nome]', '', 'Convida um jogador para o seu grupo.', 'Invites a player to your party.'],
    ['/join [nome]', '', 'Pede para entrar no grupo de um jogador.', "Asks to join a player's party."],
    ['/leave', '', 'Sai do grupo.', 'Leaves your party.'],
    ['/kick [nome]', '', 'Abre uma votação para tirar alguém do grupo.', 'Starts a vote to remove someone from the party.'],
    ['/squadjoin [nome]', '/sqjoin', 'Entra no esquadrão de um comandante (use o nome de qualquer membro).', "Joins a commander's squad (use any member's name)."],
    ['/squadleave', '/sqleave', 'Sai do esquadrão.', 'Leaves the squad.'],
    ['/squadinvite [nome]', '/sqinvite', 'Convida alguém para o esquadrão.', 'Invites someone to the squad.'],
    ['/resign', '/gg', 'Desiste da luta (o personagem cai). Só em raides, fractais e Super Adventure Box.', 'Gives up the fight (your character goes down). Only in raids, fractals and Super Adventure Box.'],
    ['/mentor', '', 'Liga ou desliga a marca de mentor em cima do personagem.', 'Turns the mentor tag above your character on or off.'],
  ]],
  ['social', [
    ['/friend [nome]', '', 'Adiciona o jogador aos seus contatos.', 'Adds the player to your contacts.'],
    ['/unfriend [nome]', '', 'Tira o jogador dos seus contatos.', 'Removes the player from your contacts.'],
    ['/block [nome]', '/ignore', 'Bloqueia todo contato do jogador com você.', 'Blocks the player from contacting you.'],
    ['/unblock [nome]', '/unignore', 'Desfaz o bloqueio.', 'Removes the block.'],
    ['/lfg', '', 'Abre o painel "Procurando grupo" e troca o seu status.', 'Opens the "Looking for Group" panel and switches your status.'],
    ['/ginvite [nome]', '', 'Convida o jogador para a guilda que você representa.', 'Invites the player to the guild you represent.'],
  ]],
  ['info', [
    ['/age', '', 'Mostra quanto tempo você jogou com o personagem e com a conta.', 'Shows how long you played on this character and on the account.'],
    ['/deaths', '', 'Mostra quantas vezes o personagem morreu.', 'Shows how many times the character died.'],
    ['/time', '', 'Mostra a hora atual de Tyria (o ciclo de dia e noite do jogo).', "Shows Tyria's current time (the game's day and night cycle)."],
    ['/inspect', '', 'Mostra as skins do personagem selecionado (ou as suas).', 'Shows the skins of the selected character (or your own).'],
    ['/emotelist', '', 'Lista todos os emotes no chat.', 'Lists every emote in the chat.'],
    ['/rank', '', 'Mostra um estandarte com o seu rank de PvP.', 'Shows a banner with your PvP rank.'],
    ['/ip', '', 'Mostra o endereço do servidor em que você está.', 'Shows the address of the server you are on.'],
    ['/stuck', '', 'Tira o personagem de um lugar onde ficou preso (só dentro de instâncias).', 'Frees your character when stuck (only inside instances).'],
    ['/bug', '/support', 'Abre o painel de suporte.', 'Opens the support panel.'],
    ['/wiki [termo]', '', 'Abre a wiki oficial do jogo no navegador já buscando o termo. Aceita códigos de chat.', "Opens the game's official wiki in the browser searching for the term. Accepts chat codes."],
    ['/squadinfo', '', 'Comandantes: mostra os suprimentos que cada membro do esquadrão carrega (WvW).', 'Commanders: shows the supply each squad member carries (WvW).'],
    ['/supplyinfo', '', 'Comandantes: mostra os suprimentos dos jogadores por perto (WvW).', 'Commanders: shows the supply of players nearby (WvW).'],
  ]],
];

// [comando, livre?]  (os outros vêm de tomos de emote, quase sempre da loja de gemas)
const EMOTES = [
  ['/beckon', 1], ['/bow', 1], ['/cheer', 1], ['/cower', 1], ['/crossarms', 1], ['/cry', 1], ['/dance', 1], ['/facepalm', 1],
  ['/kneel', 1], ['/laugh', 1], ['/no', 1], ['/point', 1], ['/ponder', 1], ['/sad', 1], ['/salute', 1], ['/shrug', 1],
  ['/sit', 1], ['/sleep', 1], ['/surprised', 1], ['/talk', 1], ['/thanks', 1], ['/threaten', 1], ['/wave', 1], ['/yes', 1],
  ['/barbecue', 0], ['/bless', 0], ['/boogie', 0], ['/blowkiss', 0], ['/breakdance', 0], ['/channel', 0], ['/clap', 0],
  ['/crabdance', 0], ['/drink', 0], ['/fingerguns', 0], ['/geargrind', 0], ['/heroic', 0], ['/happydance', 0], ['/hiss', 0],
  ['/lean', 0], ['/magicjuggle', 0], ['/magictrick', 0], ['/masterpiece', 0], ['/paper', 0], ['/rock', 0], ['/scissors', 0],
  ['/petalthrow', 0], ['/playdead', 0], ['/posecover', 0], ['/poseheart', 0], ['/posehigh', 0], ['/poselow', 0],
  ['/posepeace', 0], ['/posesassy', 0], ['/poseshy', 0], ['/posetwist', 0], ['/possessed', 0], ['/readbook', 0],
  ['/rockout', 0], ['/serve', 0], ['/shiver', 0], ['/shiverplus', 0], ['/shocked', 0], ['/shuffle', 0], ['/sipcoffee', 0],
  ['/step', 0], ['/stretch', 0], ['/thumbsup', 0], ['/thumbsdown', 0], ['/transform', 0], ['/unleash', 0],
];

const KEYS = [
  ['Enter', 'Começa e envia uma mensagem no canal atual.', 'Starts and sends a message in the current channel.'],
  ['Shift + clique', 'Coloca no chat o link de um item, habilidade, waypoint, ponto de interesse ou build, para editar antes de enviar.', 'Puts a link to an item, skill, waypoint, point of interest or build in the chat, so you can edit before sending.'],
  ['Ctrl + clique', 'Envia na hora o link do que você clicou.', 'Sends the link of what you clicked right away.'],
  ['Tab', 'Troca de aba no painel de chat.', 'Switches tabs in the chat panel.'],
];

export async function initCommandsPage(root, params) {
  const input = root.querySelector('#cmd-search');
  const list = root.querySelector('#cmd-list');
  const en = getLang() === 'en';
  if (params?.get('q')) input.value = params.get('q');
  const cmdText = (c) => (en ? c.replace('[nome]', '[name]').replace('[termo]', '[term]') : c);

  function render() {
    const words = normalize(input.value).split(/\s+/).filter(Boolean);
    const ok = (...s) => words.every((w) => normalize(s.join(' ')).includes(w));
    const sections = SECTIONS.map(([key, rows]) => [key, rows.filter((r) => ok(...r))]).filter(([, r]) => r.length);
    const emotes = EMOTES.filter(([c]) => ok(c, 'emote'));
    const keys = KEYS.filter((k) => ok(...k));
    list.innerHTML = [
      ...sections.map(([key, rows]) => `<section class="gp-group"><h2>${esc(t(`cmd.sec.${key}`))}</h2>
        <dl class="cmd-list">${rows.map(([c, alias, pt, enText]) => `<div class="cmd-row"><dt><code>${esc(cmdText(c))}</code>${alias ? `<small>${esc(t('cmd.alias'))} <code>${esc(alias)}</code></small>` : ''}</dt><dd>${esc(en ? enText : pt)}</dd></div>`).join('')}</dl></section>`),
      keys.length ? `<section class="gp-group"><h2>${esc(t('cmd.sec.keys'))}</h2><dl class="cmd-list">${keys.map(([k, pt, enText]) => `<div class="cmd-row"><dt><kbd>${esc(k)}</kbd></dt><dd>${esc(en ? enText : pt)}</dd></div>`).join('')}</dl></section>` : '',
      emotes.length ? `<section class="gp-group"><h2>${esc(t('cmd.sec.emotes'))}${helpTip('cmd.emotesHint')}</h2>
        <div class="cmd-emotes">${emotes.map(([c, free]) => `<code class="${free ? '' : 'is-tome'}" title="${esc(t(free ? 'cmd.free' : 'cmd.tome'))}">${esc(c)}</code>`).join('')}</div></section>` : ''
    ].join('') || `<div class="items-no-results">${esc(t('common.noResults'))}</div>`;
    const q = input.value.trim();
    history.replaceState(null, '', `#comandos${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  }
  input.addEventListener('input', render);
  render();
  return null;
}

export const COMMAND_LIST = SECTIONS.flatMap(([, rows]) => rows.map((r) => r[0]));
