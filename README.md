# Guild Wars 2 Fantasfor Wiki

Site estático da wiki do Guild Wars 2 (SPA com rotas `#`), com a mesma base e o mesmo visual das wikis irmãs de Soulmask e 7 Days to Die, nas cores do GW2. Pronto para o GitHub Pages.

> **Todos os direitos reservados.** Veja [LICENSE](LICENSE). Guild Wars 2 e seus nomes, dados, imagens e ícones pertencem à ArenaNet e à NCSOFT. Este é um site de fã, sem vínculo oficial. O aviso de marca da ArenaNet fica no rodapé.

## Páginas (versão 1.0.0)

- **Página inicial**: números dos dados, notícias do GW2 (Steam), vídeos do canal e notas de atualização
- **Profissões e builds** (`#profissoes`): 9 profissões, 81 especializações, traits Adept/Expert/Master, armas com habilidades 1–5, cura/utilitárias/elite, mecânica F1–F5 e lendas do Revenant; busca dentro da profissão
- **Lendárias** (`#lendarias`): itens do Arsenal Lendário, com filtros por categoria, tipo e peso
- **World bosses e eventos** (`#eventos`): world bosses e metaeventos dos mapas no fuso de quem abre, com contagem regressiva, tabela do dia, linha do tempo e código do waypoint
- **Wizard's Vault** (`#cofre`): temporada, todos os objetivos diários/semanais/especiais e a loja (os objetivos de hoje são de cada conta e precisam de chave; o site não pede chaves)
- **Conquistas** (`#conquistas`): grupos, categorias e conquistas com pontos, etapas e recompensas
- **Itens** (`#itens`): todos os itens da API, com filtros por tipo, raridade e "Fabricáveis por disciplina" (as receitas das 9 disciplinas e da Mystic Forge; os antigos links `#receitas` levam para cá), atalhos e o botão "Ver no Crafting"
- **Coleção** (`#colecao`): skins, tintas, minis, novidades, roupas, planadores, finalizadores, carteiros, skiffs, emotes, jadebots e quaggans (`assets/data/extra/colecao/`, de `tools/build_gw2_extra.py`)
- **História e instâncias** (`#historia`): temporadas, capítulos e missões com objetivos, masmorras, raids, world bosses, baús de mapa e crafting diário (`assets/data/extra/pve/`)
- **PvP e WvW** (`#pvp-wvw`): amuletos, ranks, temporadas, heróis; mapa esquemático do WvW, melhorias, habilidades e ranks (`assets/data/extra/pvpwvw/`)
- **Homestead e guilda** (`#homestead`): decorações, glifos, nós, gatos, melhorias de guilda, permissões e emblemas (`assets/data/extra/casa/`)
- **Build Maker** (`#build-maker`): monta a build (profissão, especializações e traits, armas e habilidades, equipamento com atributos, runa, sigils, relíquia e infusões), com total aproximado de atributos, código de chat `[&DQ...]` (importa e exporta), builds salvas no navegador (`gw2-builds`, rascunho `gw2-build-draft`), link `#build-maker?b=` e .json. Dados em `assets/data/builds.json` (`tools/build_gw2_builds.py`) + `assets/data/prof/`
- **Crafting** (`#crafting`): árvore completa de fabricação (bancadas e Mystic Forge) até os materiais básicos, com lista de compras: NPCs que vendem cada material (nome, moeda e preço), preço ao vivo do Trading Post e o custo total. Exemplo: a lendária Bolt
- **Mapa interativo** (`#mapas`): o mapa oficial de Tyria (Leaflet + tiles.guildwars2.com) com waypoints, corações, pontos de interesse, vistas, desafios de herói, pontos de maestria e world bosses; dados em `assets/data/map/` (`build_maps` e `tools/build_gw2_links.py`)
- **Montarias** (`#montarias`): resumo de cada montaria (texto nosso), habilidades e skins
- **Comandos de chat** (`#comandos`): comandos e emotes, com explicações escritas por nós (sem API; lista em `assets/js/pages/commands.js`)

## Estrutura

- `index.html`: entrada do site (CSP e SEO no `<head>`)
- `components/sidebar.html`: barra lateral
- `pages/*.html`: HTML de cada página
- `assets/js/main.js`: roteador, página inicial e rodapé
- `assets/js/i18n.js`: textos da interface em PT e EN
- `assets/js/data.js`: carregamento dos dados, ícones e cartão de habilidade/trait
- `assets/js/pages/*.js`: uma página por arquivo
- `assets/js/search.js`: busca da barra lateral (índice `assets/data/search-index.json`)
- `assets/js/analytics.js`: Google Analytics 4 (desligado até colar o ID)
- `assets/data/*.json`: dados do jogo, gerados por `tools/build_gw2_data.py` (que também roda `tools/build_gw2_pages.py` para cofre, conquistas, receitas, mapas e montarias)
- `assets/data/craft/`: receitas da Mystic Forge e mercadores, gerados por `tools/build_gw2_craft.py` a partir da Guild Wars 2 Wiki. **Licença diferente do resto:** GNU FDL 1.3 (o texto da licença e o crédito ficam na própria pasta; o crédito também aparece no rodapé e na aba Crafting). Só os dados entram, nenhum texto ou imagem da wiki
- `assets/data/updates.json`: notas de atualização do site (`added` / `changed` / `fixed`, em `pt` e `en`)

## Atualizar os dados (depois de um patch do jogo)

```bash
python tools/build_events.py
python tools/build_gw2_data.py --fresh
python tools/build_seo.py
```

O script lê a API oficial e pública do GW2 (`https://api.guildwars2.com/v2`, sem chave) e grava os JSON. Sem `--fresh`, ele reaproveita o que já baixou (pasta `tools/.cache`, fora do Git). A API não tem português: os nomes do jogo ficam em inglês e os textos do site são traduzidos no `i18n.js`. Os ícones são carregados do servidor de imagens oficial (`render.guildwars2.com`).

Os **horários dos eventos não estão na API**. Eles ficam em `tools/event_schedule.json` (um dia inteiro em minutos UTC, que se repete todo dia). Quando a ArenaNet mudar um horário ou lançar um mapa novo, edite esse arquivo e rode `python tools/build_events.py` (ele confere se não há horários sobrepostos) e depois `build_gw2_data.py` para atualizar a busca.

## Regras da ArenaNet para sites de fãs

As `Content Terms of Use` da ArenaNet pedem: uso não comercial, o aviso de marca exato no rodapé (`footer.game` em `i18n.js`, sem mudar o texto) e a palavra `fansite` no título da aba (`SITE_NAME` em `main.js` e `TITLE_SUFFIX` em `tools/build_seo.py`). Não use dados extraídos dos arquivos do jogo (`Gw2.dat`), só a API oficial.

## Rodar localmente

```bash
python tools/dev_server.py 8791
```

Depois abra http://localhost:8791.

## Google Analytics

Crie um fluxo de dados próprio no GA4 para esta wiki e cole o ID (`G-...`) em `GA_ID`, no `assets/js/analytics.js`.
