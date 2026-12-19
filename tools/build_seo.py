"""Gera o SEO do site (Google), igual às wikis de Soulmask e 7 Days to Die: uma página real por seção,
sitemap.xml e robots.txt.

O site usa rotas com "#" (index.html#mapa). O Google ignora tudo depois do "#", então para cada
seção existir na busca ela precisa de um endereço próprio. Este script cria, na raiz, um arquivo
por seção (profissoes.html, lendarias.html, ...) que é uma cópia do index.html com título, descrição e
endereço canônico próprios. Ao abrir, o main.js mostra a seção certa e troca o endereço para ./#mapa.

Rode depois de adicionar/renomear páginas ou mudar textos abaixo, e SEMPRE antes de publicar (ele troca a versão ?v=):
    python tools/build_seo.py
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE_URL = 'https://fantasfor.github.io/fantasfor-gw2-wiki/'
SITE_NAME = 'Guild Wars 2 Fantasfor Wiki'
OG_IMAGE_FILE = ROOT / 'assets' / 'img' / 'og-banner.jpg'   # opcional (1200x630)
OG_IMAGE = SITE_URL + 'assets/img/og-banner.jpg?v=2'
OG_IMAGE_SIZE = (1200, 630)

# Código de verificação do Google Search Console (só o valor de content="..."), quando houver.
GOOGLE_SITE_VERIFICATION = ''

ROOT_SITE = {'@type': 'WebSite', 'name': SITE_NAME, 'url': 'https://fantasfor.github.io/'}
# a ArenaNet exige o rótulo "fansite" no título da aba (Content Terms of Use II.4)
TITLE_SUFFIX = ' | Fantasfor Fansite'
MAX_TITLE, MAX_DESC = 60, 155

# página (pages/<nome>.html) -> (nome curto, título para o Google, descrição para o Google)
PAGES: dict[str, tuple[str, str, str]] = {
    'home': ('Início', 'GW2 Wiki PT-BR: profissões e builds',
             'Wiki de Guild Wars 2 em português: builds, lendárias, world bosses, Wizard\'s Vault, conquistas, '
             'receitas, mapas e montarias, com dados da API oficial.'),
    'profissoes': ('Profissões e builds', 'GW2 profissões, especializações e traits',
                   'As 9 profissões de Guild Wars 2 com especializações base e de elite, traits Adept, Expert e Master, '
                   'armas, habilidades e mecânica F1 a F5.'),
    'itens': ('Itens', 'GW2 itens: atributos, receitas e preços',
              'Todos os itens de Guild Wars 2 com atributos, efeitos, vínculo, receita, preço no Trading Post e o '
              'Arsenal Lendário completo.'),
    'forja': ('Mystic Forge', 'GW2 Mystic Forge: guia da Forja Mística',
              'Guia da Mystic Forge de Guild Wars 2: como funciona, trevos, promoção de materiais, lendárias e '
              'sorteios, com preço ao vivo dos itens.'),
    'eventos': ('World bosses e eventos', 'GW2 world bosses e eventos: horários',
                'Horário dos world bosses e metaeventos de Guild Wars 2 no seu fuso, com contagem regressiva, linha do '
                'tempo e código do waypoint.'),
    'cofre': ("Wizard's Vault (dailies)", "GW2 Wizard's Vault: dailies e loja",
              "Todos os objetivos diários, semanais e especiais do Wizard's Vault de Guild Wars 2 e a loja da "
              'temporada com preço em Astral Acclaim.'),
    'conquistas': ('Conquistas', 'GW2 conquistas e recompensas',
                   'Todas as conquistas de Guild Wars 2 por grupo e categoria, com pontos de cada nível, etapas das '
                   'coleções e recompensas.'),
    'colecao': ('Coleção', 'GW2 coleção: skins, tintas, minis e mais',
                'Coleção do Guild Wars 2: skins de armadura, arma e costas, tintas com as cores, minis, novidades, '
                'roupas, planadores, finalizadores, emotes e mais.'),
    'historia': ('História e instâncias', 'GW2 história, masmorras e raids',
                 'História do Guild Wars 2 por temporada com as missões e objetivos, masmorras e caminhos, raids com '
                 'alas e chefes, world bosses e baús de mapa.'),
    'pvp-wvw': ('PvP e WvW', 'GW2 PvP e WvW: amuletos, ranks e mapa',
                'PvP e WvW do Guild Wars 2: amuletos, ranks, temporadas e heróis do PvP; mapa do WvW com os objetivos, '
                'melhorias, habilidades e ranks.'),
    'homestead': ('Homestead e guilda', 'GW2 homestead e guilda: decorações',
                  'Homestead e guilda no Guild Wars 2: decorações por categoria, glifos, nós e gatos; melhorias do salão '
                  'de guilda com o custo, permissões e emblemas.'),
    'build-maker': ('Build Maker', 'GW2 Build Maker: monte sua build',
                    'Monte sua build de Guild Wars 2: profissão, traits, armas, habilidades e equipamento, com total de '
                    'atributos e código de chat para colar no jogo.'),
    'crafting': ('Crafting', 'GW2 crafting: árvore e Mystic Forge',
                 'Árvore de fabricação do Guild Wars 2, das bancadas e da Mystic Forge até os materiais, com os '
                 'NPCs que vendem cada um, moeda e preço. Ex.: lendária Bolt.'),
    'comerciantes': ('Comerciantes', 'GW2 comerciantes: onde comprar cada item',
                     'Todos os comerciantes (NPCs) de Guild Wars 2: onde ficam no mapa, waypoint mais perto e tudo o que '
                     'vendem, com preço em ouro, karma e moedas de mapa.'),
    'mapas': ('Mapa interativo', 'GW2 mapa interativo com world bosses',
              'Mapa interativo de Guild Wars 2: waypoints, corações, pontos de interesse, vistas, desafios de herói, '
              'pontos de maestria e world bosses.'),
    'montarias': ('Montarias', 'GW2 montarias e skins',
                  'As montarias de Guild Wars 2: como conseguir, habilidades, maestrias de cada uma e todas as skins.'),
    'mercado': ('Trading Post (preços)', 'GW2 Trading Post: preços ao vivo',
                'Preços ao vivo do Trading Post de Guild Wars 2: maior pedido de compra, menor oferta de venda, '
                'lucro após a taxa e câmbio de gemas, com busca.'),
    'maestrias': ('Maestrias', 'GW2 maestrias: níveis, pontos e XP',
                  'Todas as trilhas de maestria de Guild Wars 2 por expansão: o que cada nível libera e o custo '
                  'em pontos de maestria e experiência.'),
    'personagem': ('Personagem (chave de API)', 'GW2 personagem e conta pela chave de API',
                   'Veja sua conta, carteira e personagens de Guild Wars 2 com a sua chave de API: equipamento, build '
                   'e crafting. A chave fica só no seu navegador.'),
    'reportar': ('Reportar / Sugestão', 'Reportar problema ou enviar sugestão',
                 'Achou um erro na wiki de Guild Wars 2 ou tem uma ideia? Envie aqui, leva menos de um minuto.'),
    'comandos': ('Comandos de chat', 'GW2 comandos de chat e emotes',
                 'Os comandos de chat de Guild Wars 2 explicados em português: canais, grupo, esquadrão, contatos, '
                 'informações e emotes.'),
}

# Card das redes sociais (og:* e twitter:*): em inglês, para o público internacional
OG_EN: dict[str, tuple[str, str]] = {
    'home': ('Guild Wars 2 Wiki — Professions, Builds & Legendaries',
             'Free Guild Wars 2 wiki in English & Portuguese: professions, specializations, traits, skills and '
             'legendary items — straight from the official API.'),
    'profissoes': ('Guild Wars 2 Professions — Specializations, Traits & Skills',
                   'All 9 GW2 professions with core and elite specializations, every trait, weapon skill, utility '
                   'and the F1–F5 mechanic.'),
    'itens': ('Guild Wars 2 Items — Stats, Recipes & Prices',
              'Every GW2 item with stats, effects, binding, recipe, Trading Post price and the full Legendary Armory.'),
    'forja': ('Guild Wars 2 Mystic Forge Guide',
              'GW2 Mystic Forge guide: how it works, clovers, material promotion, legendaries and gambles, with '
              'live item prices.'),
    'eventos': ('Guild Wars 2 World Boss & Meta Event Timer',
                'GW2 world boss and meta event times in your own time zone, with countdowns, a timeline and '
                'waypoint codes.'),
    'cofre': ("Guild Wars 2 Wizard's Vault — Objectives & Shop",
              "Every GW2 Wizard's Vault daily, weekly and special objective and the season shop with Astral "
              'Acclaim prices.'),
    'conquistas': ('Guild Wars 2 Achievements — Categories & Rewards',
                   'Every GW2 achievement by group and category, with tier points, collection steps and rewards.'),
    'colecao': ('Guild Wars 2 Collection — Skins, Dyes, Minis & Outfits',
                'GW2 wardrobe: armor, weapon and back skins, dyes with their colors, minis, novelties, outfits, '
                'gliders, finishers, emotes and more.'),
    'historia': ('Guild Wars 2 Story, Dungeons & Raids — Quests and Objectives',
                 'GW2 story by season with every quest and objective, dungeons and paths, raids with wings and bosses, '
                 'world bosses and map chests.'),
    'pvp-wvw': ('Guild Wars 2 PvP & WvW — Amulets, Ranks, Seasons and WvW Map',
                'GW2 PvP amulets, ranks, seasons and Stronghold heroes; WvW map with objectives, upgrades, abilities '
                'and ranks.'),
    'homestead': ('Guild Wars 2 Homestead & Guild — Decorations, Upgrades, Emblems',
                  'GW2 homestead decorations by category, glyphs, nodes and cats; guild hall upgrades with costs, '
                  'permissions and emblems.'),
    'build-maker': ('Guild Wars 2 Build Maker — Build Editor & Chat Codes',
                    'Make your GW2 build: profession, traits, weapons, skills and gear, with stat totals and the '
                    'in-game build chat code to share.'),
    'crafting': ('Guild Wars 2 Crafting — Full Crafting Trees & Mystic Forge',
                 'Full GW2 crafting trees from the crafting stations and the Mystic Forge down to raw materials, with '
                 'vendors (NPC, currency and price) and Trading Post prices. E.g. the legendary Bolt.'),
    'comerciantes': ('Guild Wars 2 Vendors — Where to Buy Every Item',
                     'Every GW2 vendor (NPC): where it stands on the map, the nearest waypoint and everything it sells, '
                     'with prices in gold, karma and map currencies.'),
    'mapas': ('Guild Wars 2 Interactive Map — Waypoints, Hearts, Vistas & World Bosses',
              'GW2 interactive map of Tyria with waypoints, hearts, points of interest, vistas, hero challenges, '
              'mastery points and world bosses with their next time.'),
    'montarias': ('Guild Wars 2 Mounts & Skins',
                  'Every GW2 mount: how to get it, its skills, its masteries and all skins.'),
    'mercado': ('Guild Wars 2 Trading Post — Live Prices',
                'Live GW2 Trading Post prices: highest buy order, lowest sell listing, profit after tax and the '
                'gem exchange, with search.'),
    'maestrias': ('Guild Wars 2 Masteries — Levels, Points & XP',
                  'Every GW2 mastery track by expansion: what each level unlocks and its cost in mastery points '
                  'and experience.'),
    'personagem': ('Guild Wars 2 Character & Account Viewer (API key)',
                   'See your GW2 account, wallet and characters with your API key: equipment, build and crafting. '
                   'The key stays in your browser.'),
    'reportar': ('Guild Wars 2 Fantasfor Wiki — Report a problem or send a suggestion',
                 'Found a bug in the GW2 wiki or have an idea? Send it here, it takes less than a minute.'),
    'comandos': ('Guild Wars 2 Chat Commands & Emotes',
                 'GW2 chat commands explained: channels, party, squad, contacts, information and emotes.'),
}

PRIORITY = {'home': '1.0', 'profissoes': '0.9', 'itens': '0.9', 'forja': '0.7', 'eventos': '0.9', 'cofre': '0.8', 'conquistas': '0.8', 'crafting': '0.8', 'comerciantes': '0.8', 'build-maker': '0.8', 'colecao': '0.8', 'historia': '0.8', 'pvp-wvw': '0.8', 'homestead': '0.8',
            'mapas': '0.8', 'montarias': '0.8', 'comandos': '0.7', 'mercado': '0.8',
            'maestrias': '0.8', 'personagem': '0.6', 'reportar': '0.3'}

def page_url(page: str) -> str:
    return SITE_URL if page == 'home' else f'{SITE_URL}{page}.html'


def full_title(page: str) -> str:
    return PAGES[page][1] + TITLE_SUFFIX


def structured_data(page: str) -> dict:
    name, _title, desc = PAGES[page]
    url = page_url(page)
    webpage = {'@type': 'CollectionPage' if page == 'home' else 'WebPage', '@id': url + '#webpage', 'url': url,
               'name': full_title(page), 'description': desc, 'inLanguage': 'pt-BR', 'isPartOf': ROOT_SITE}
    if OG_IMAGE_FILE.exists():
        webpage['primaryImageOfPage'] = {'@type': 'ImageObject', 'url': OG_IMAGE}
    graph = [webpage]
    if page == 'home':
        graph.append({'@type': 'ItemList', '@id': url + '#sections', 'name': 'Seções da ' + SITE_NAME,
                      'itemListElement': [{'@type': 'SiteNavigationElement', 'position': i, 'name': PAGES[p][0],
                                           'description': PAGES[p][2], 'url': page_url(p)}
                                          for i, p in enumerate((p for p in PAGES if p != 'home'), start=1)]})
        webpage['mainEntity'] = {'@id': url + '#sections'}
    else:
        graph.append({'@type': 'BreadcrumbList', '@id': url + '#breadcrumb', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': SITE_NAME, 'item': SITE_URL},
            {'@type': 'ListItem', 'position': 2, 'name': name, 'item': url}]})
        webpage['breadcrumb'] = {'@id': url + '#breadcrumb'}
    return {'@context': 'https://schema.org', '@graph': graph}


def head_block(page: str) -> str:
    _name, _title, desc = PAGES[page]
    title = full_title(page)
    og_title, og_desc = OG_EN.get(page, (title, desc))
    url = page_url(page)
    e = lambda s: html.escape(s, quote=True)  # noqa: E731
    ld = json.dumps(structured_data(page), ensure_ascii=False).replace('</', '<\\/')
    lines = [
        f'<title>{e(title)}</title>',
        f'<meta name="description" content="{e(desc)}">',
        f'<link rel="canonical" href="{e(url)}">',
        '<meta name="robots" content="index,follow">',
    ]
    if GOOGLE_SITE_VERIFICATION:
        lines.append(f'<meta name="google-site-verification" content="{e(GOOGLE_SITE_VERIFICATION)}">')
    lines += [
        f'<meta property="og:site_name" content="{e(SITE_NAME)}">',
        f'<meta property="og:title" content="{e(og_title)}">',
        f'<meta property="og:description" content="{e(og_desc)}">',
        '<meta property="og:type" content="website">',
        f'<meta property="og:url" content="{e(url)}">',
        '<meta property="og:locale" content="pt_BR">',
        '<meta property="og:locale:alternate" content="en_US">',
        f'<meta name="twitter:card" content="{"summary_large_image" if OG_IMAGE_FILE.exists() else "summary"}">',
        f'<meta name="twitter:title" content="{e(og_title)}">',
        f'<meta name="twitter:description" content="{e(og_desc)}">',
    ]
    if OG_IMAGE_FILE.exists():
        lines += [
            f'<meta property="og:image" content="{e(OG_IMAGE)}">',
            '<meta property="og:image:type" content="image/jpeg">',
            f'<meta property="og:image:width" content="{OG_IMAGE_SIZE[0]}">',
            f'<meta property="og:image:height" content="{OG_IMAGE_SIZE[1]}">',
            f'<meta name="twitter:image" content="{e(OG_IMAGE)}">',
        ]
    lines.append(f'<script type="application/ld+json">{ld}</script>')
    return '\n'.join('  ' + ln for ln in lines)


def prerender_block(page: str) -> str:
    """Texto para os buscadores, já no HTML (invisível pelo CSS .seo-prerender; o main.js troca pela página)."""
    name, title, desc = PAGES[page]
    e = html.escape
    crumb = '' if page == 'home' else f'<p><a href="./">{e(SITE_NAME)}</a> › {e(name)}</p>'
    links = ''.join(f'<li><a href="{"./" if p == "home" else p + ".html"}">{e(PAGES[p][0])}</a></li>'
                    for p in PAGES if p != page)
    return (f'          <div class="view seo-prerender">{crumb}<h1>{e(title)}</h1>'
            f'<p>{e(desc)}</p><nav aria-label="{e(SITE_NAME)}"><ul>{links}</ul></nav></div>')


def lastmod(page: str) -> str:
    f = ROOT / ('assets/data/updates.json' if page == 'home' else f'pages/{page}.html')
    return _dt.date.fromtimestamp(f.stat().st_mtime).isoformat() if f.exists() else _dt.date.today().isoformat()


def replace_between(text: str, start: str, end: str, body: str) -> str:
    pat = re.compile(rf'(<!-- {start}[^>]*-->)(.*?)(\s*<!-- {end} -->)', re.S)
    if not pat.search(text):
        raise SystemExit(f'Marcador <!-- {start} --> não encontrado no index.html')
    return pat.sub(lambda m: f'{m.group(1)}\n{body}{m.group(3)}', text, count=1)


# endereços antigos de páginas que foram juntadas: arquivo pequeno que leva à página nova (já no filtro certo),
# com canonical apontando para ela e noindex (o Google passa a mostrar só a página nova)
REDIRECTS: dict[str, tuple[str, str]] = {
    'lendarias': ('itens', 'quick=armory'),   # a aba Lendárias virou o atalho "Arsenal Lendário" da aba Itens
    'receitas': ('crafting', ''),             # "Receitas e crafting" virou "Crafting"; as receitas por disciplina ficam na aba Itens
}


def redirect_html(old: str, new: str, query: str) -> str:
    url = page_url(new)
    target = f'./#{new}?{query}' if query else f'./#{new}'
    return ('<!DOCTYPE html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n'
            f'<title>{html.escape(full_title(new))}</title>\n'
            f'<link rel="canonical" href="{html.escape(url)}">\n'
            '<meta name="robots" content="noindex, follow">\n'
            f'<meta http-equiv="refresh" content="0; url={html.escape(target)}">\n'
            f'<script>location.replace({json.dumps(target)});</script>\n'
            f'</head>\n<body><p><a href="{html.escape(target)}">{html.escape(PAGES[new][0])}</a></p></body>\n</html>\n')


# ------------------------------------------------------------------ versão do site (?v=)
# Quem já tinha o site aberto pode ficar com arquivos antigos no cache. Para nunca misturar um arquivo antigo com um
# novo, TODOS levam a mesma versão no endereço: o main.js e o style.css no index.html e nas páginas de entrada, os
# imports entre os módulos .js, os @import do CSS e (pelo assets/js/site-version.js) as páginas, o menu e os dados.
# A versão é uma impressão digital do conteúdo (gw-xxxxxxxx): muda sozinha quando qualquer arquivo muda.
VERSION_DIRS = ('assets/js', 'assets/css', 'pages', 'components', 'assets/data')
JS_SPEC = re.compile(r"""(['"])(\.{1,2}/[^'"?\s]+\.js)(?:\?v=[^'"]*)?\1""")      # './x.js', '../pages/y.js'
CSS_IMPORT = re.compile(r"""(@import\s+url\(\s*["']?)([^"')?]+\.css)(?:\?v=[^"')]*)?""")
HTML_ASSET = re.compile(r"""((?:src|href)=["']assets/(?:js/main\.js|css/style\.css))(?:\?v=[^"']*)?""")


def stamp(text: str, suffix: str, ver: str) -> str:
    if suffix == '.js':
        return JS_SPEC.sub(lambda m: f'{m[1]}{m[2]}?v={ver}{m[1]}', text)
    if suffix == '.css':
        return CSS_IMPORT.sub(lambda m: f'{m[1]}{m[2]}?v={ver}', text)
    return text


def read_raw(p: Path) -> str:
    with open(p, encoding='utf-8', newline='') as f:   # newline='' mantém as quebras de linha do arquivo
        return f.read()


def site_version() -> str:
    h = hashlib.sha1()
    for d in VERSION_DIRS:
        for p in sorted((ROOT / d).rglob('*')):
            if not p.is_file():
                continue
            h.update(p.relative_to(ROOT).as_posix().encode())
            if p.suffix in ('.js', '.css'):
                h.update(stamp(read_raw(p), p.suffix, 'X').encode())   # sem a versão antiga, para não mudar à toa
            else:
                h.update(p.read_bytes())
    return 'gw-' + h.hexdigest()[:8]


def apply_version(ver: str) -> int:
    changed = 0
    for d, suffix in (('assets/js', '.js'), ('assets/css', '.css')):
        for p in sorted((ROOT / d).rglob(f'*{suffix}')):
            old = read_raw(p)
            new = stamp(old, suffix, ver)
            if new != old:
                with open(p, 'w', encoding='utf-8', newline='') as f:
                    f.write(new)
                changed += 1
    return changed


def render(template: str, page: str) -> str:
    out = replace_between(template, 'SEO:START', 'SEO:END', head_block(page))
    return replace_between(out, 'PRERENDER:START', 'PRERENDER:END', prerender_block(page))


def main() -> None:
    index = ROOT / 'index.html'
    template = index.read_text(encoding='utf-8-sig')
    for p in PAGES:
        t, d = full_title(p), PAGES[p][2]
        if len(t) > MAX_TITLE or len(d) > MAX_DESC:
            print(f'Aviso: {p}: título {len(t)}/{MAX_TITLE}, descrição {len(d)}/{MAX_DESC}')
    if len({full_title(p) for p in PAGES}) != len(PAGES):
        raise SystemExit('Há títulos repetidos em PAGES')
    missing = [p for p in PAGES if not (ROOT / 'pages' / f'{p}.html').exists()]
    if missing:
        raise SystemExit(f'Páginas sem arquivo em pages/: {missing}')
    extra = sorted(p.stem for p in (ROOT / 'pages').glob('*.html') if p.stem not in PAGES)
    if extra:
        print('Aviso: páginas sem título/descrição em PAGES (não entram no Google):', extra)

    ver = site_version()
    n = apply_version(ver)
    template = HTML_ASSET.sub(lambda m: f'{m[1]}?v={ver}', template)
    if template.count(f'?v={ver}') < 2:
        raise SystemExit('index.html sem o main.js ou o style.css com ?v=')
    print(f'Versão do site: {ver} ({n} arquivos .js/.css com a versão nova nos imports)')

    index.write_text(render(template, 'home'), encoding='utf-8', newline='\n')
    for page in PAGES:
        if page != 'home':
            (ROOT / f'{page}.html').write_text(render(template, page), encoding='utf-8', newline='\n')
    for old, (new, query) in REDIRECTS.items():
        (ROOT / f'{old}.html').write_text(redirect_html(old, new, query), encoding='utf-8', newline='\n')

    urls = '\n'.join(
        f'  <url><loc>{page_url(p)}</loc><lastmod>{lastmod(p)}</lastmod><priority>{PRIORITY.get(p, "0.6")}</priority></url>'
        for p in PAGES)
    # páginas de entrada extras (pastas com um .html por item), quando houver
    extra_pages = sorted(p for d in () for p in (ROOT / d).glob('*.html'))
    if extra_pages:
        urls += '\n' + '\n'.join(
            f'  <url><loc>{SITE_URL}{p.parent.name}/{p.name}</loc>'
            f'<lastmod>{_dt.date.fromtimestamp(p.stat().st_mtime).isoformat()}</lastmod><priority>0.5</priority></url>'
            for p in extra_pages)
    (ROOT / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f'{urls}\n</urlset>\n', encoding='utf-8', newline='\n')
    (ROOT / 'robots.txt').write_text(
        f'User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n', encoding='utf-8', newline='\n')
    print(f'OK: index.html + {len(PAGES) - 1} páginas, sitemap.xml e robots.txt gerados.')


if __name__ == '__main__':
    main()
