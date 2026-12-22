"""Dados das páginas Cofre do Mago, Conquistas, Receitas, Mapas e Montarias (API oficial do GW2).

Chamado por tools/build_gw2_data.py (não precisa rodar sozinho). Usa o mesmo cache e as mesmas funções.
Arquivos gerados em assets/data/:
    vault.json                       temporada, objetivos e loja do Wizard's Vault
    ach/index.json, ach/<cat>.json   grupos e categorias; conquistas de cada categoria
    rec/index.json, rec/<disc>.json  disciplinas e onde cada item é criado; receitas de cada disciplina
    maps.json                        mapas com waypoints, corações, pontos de interesse, vistas e desafios
    mounts.json                      montarias, habilidades e skins
"""
from __future__ import annotations

from build_gw2_data import DATA, RENDER, clean, get, get_many, home_icon, icon, skill_row, write


def aid_of(a):
    """Nas categorias, cada conquista vem como número ou como {id, required_access...}."""
    return a['id'] if isinstance(a, dict) else a


def item_mini(it: dict) -> list:
    """[nome, ícone, raridade] de um item (o site usa para mostrar ingredientes e recompensas)."""
    return [clean(it.get('name')), icon(it.get('icon')), it.get('rarity', '')]


# ------------------------------------------------------------------ Wizard's Vault
def build_vault() -> dict:
    print("Wizard's Vault...")
    season = get('wizardsvault')
    objectives = get('wizardsvault/objectives?ids=all')
    listings = get('wizardsvault/listings?ids=all')
    items = get_many('items', [l['item_id'] for l in listings])
    cur = next((c for c in get('currencies?ids=all') if c.get('name') == 'Astral Acclaim'), {})
    out = {
        'season': {'title': season.get('title', ''), 'start': season.get('start', ''), 'end': season.get('end', '')},
        'acclaim_icon': icon(cur.get('icon')),
        'objectives': sorted(([o['id'], clean(o['title']), o['track'], o['acclaim']] for o in objectives),
                             key=lambda o: (o[2], o[3], o[1])),
        'listings': [],
    }
    for l in sorted(listings, key=lambda l: ({'Featured': 0, 'Normal': 1, 'Legacy': 2}.get(l.get('type'), 3), -l['cost'])):
        it = items.get(l['item_id'])
        if not it:
            continue
        out['listings'].append({'id': l['id'], 'item': l['item_id'], 'name': clean(it.get('name')),
                                'icon': icon(it.get('icon')), 'rarity': it.get('rarity', ''), 'n': l.get('item_count', 1),
                                'type': l.get('type', ''), 'cost': l['cost'], 'limit': l.get('purchase_limit') or 0,
                                'desc': clean(it.get('description')), 'chat': it.get('chat_link', '')})
    write(DATA / 'vault.json', out)
    if cur.get('icon'):
        home_icon('cofre', cur['icon'])
    print(f"  {len(out['objectives'])} objetivos, {len(out['listings'])} itens na loja")
    return {'vault_objectives': len(out['objectives']), 'vault_listings': len(out['listings'])}


# ------------------------------------------------------------------ conquistas
def build_achievements() -> dict:
    print('Conquistas...')
    groups = get('achievements/groups?ids=all')
    cats = {c['id']: c for c in get('achievements/categories?ids=all')}
    ach_ids = [aid_of(a) for c in cats.values() for a in c.get('achievements', [])]
    achs = get_many('achievements', ach_ids)
    titles = {t['id']: t['name'] for t in get('titles?ids=all')}
    reward_items = {r['id'] for a in achs.values() for r in a.get('rewards', []) if r.get('type') == 'Item'}
    bit_items = {b['id'] for a in achs.values() for b in a.get('bits', []) if b.get('type') == 'Item' and b.get('id')}
    items = get_many('items', reward_items | bit_items)
    (DATA / 'ach').mkdir(parents=True, exist_ok=True)
    index, total, total_pts = [], 0, 0
    for g in sorted(groups, key=lambda g: g.get('order', 0)):
        gcats = []
        for cid in g.get('categories', []):
            c = cats.get(cid)
            if not c:
                continue
            rows, used = [], {}
            for aid in map(aid_of, c.get('achievements', [])):
                a = achs.get(aid)
                if not a or not a.get('name'):
                    continue
                pts = sum(t.get('points', 0) for t in a.get('tiers', []))
                row = {'id': aid, 'name': clean(a['name']), 'desc': clean(a.get('description')),
                       'req': clean(a.get('requirement')).replace('  ', ' '), 'pts': pts,
                       'tiers': [[t.get('count', 0), t.get('points', 0)] for t in a.get('tiers', [])]}
                if a.get('icon'):
                    row['icon'] = icon(a['icon'])
                flags = [f for f in a.get('flags', []) if f in ('Repeatable', 'Hidden', 'CategoryDisplay', 'Daily', 'Weekly', 'Monthly', 'Permanent', 'IgnoreNearlyComplete')]
                if flags:
                    row['flags'] = flags
                if a.get('point_cap'):
                    row['cap'] = a['point_cap']
                rew = []
                for r in a.get('rewards', []):
                    if r['type'] == 'Item' and r['id'] in items:
                        rew.append(['i', r['id'], r.get('count', 1)])
                        used[r['id']] = item_mini(items[r['id']])
                    elif r['type'] == 'Mastery':
                        rew.append(['m', r.get('region', '')])
                    elif r['type'] == 'Title' and r['id'] in titles:
                        rew.append(['t', clean(titles[r['id']])])
                    elif r['type'] == 'Coins':
                        rew.append(['c', r.get('count', 0)])
                if rew:
                    row['rew'] = rew
                bits = []
                for b in a.get('bits', []):
                    if b.get('type') == 'Text' and b.get('text'):
                        bits.append(clean(b['text']))
                    elif b.get('type') == 'Item' and b.get('id') in items:
                        bits.append(clean(items[b['id']].get('name')))
                if bits:
                    row['bits'] = bits
                if a.get('prerequisites'):
                    row['pre'] = a['prerequisites']
                rows.append(row)
            if not rows:
                continue
            pts = sum(r['pts'] for r in rows)
            write(DATA / 'ach' / f'{cid}.json', {'id': cid, 'name': clean(c['name']), 'desc': clean(c.get('description')),
                                                  'icon': icon(c.get('icon')), 'items': used, 'a': rows})
            gcats.append({'id': cid, 'name': clean(c['name']), 'icon': icon(c.get('icon')), 'n': len(rows), 'pts': pts,
                          'order': c.get('order', 0)})
            total += len(rows)
            total_pts += pts
        gcats.sort(key=lambda c: c.pop('order'))
        if gcats:
            index.append({'id': g['id'], 'name': clean(g['name']), 'desc': clean(g.get('description')), 'cats': gcats})
    write(DATA / 'ach' / 'index.json', index)
    print(f'  {total} conquistas em {sum(len(g["cats"]) for g in index)} categorias')
    return {'achievements': total}


# ------------------------------------------------------------------ receitas
DISCIPLINES = ['Armorsmith', 'Artificer', 'Chef', 'Huntsman', 'Jeweler', 'Leatherworker', 'Scribe', 'Tailor',
               'Weaponsmith']


def ing_id(i: dict):
    """Ingrediente: 'id' no formato novo da API, 'item_id' no antigo."""
    return i.get('id', i.get('item_id'))


def build_recipes() -> dict:
    print('Receitas...')
    ids = get('recipes')
    recipes = get_many('recipes', ids)
    item_ids = set()
    for r in recipes.values():
        item_ids.add(r['output_item_id'])
        item_ids.update(ing_id(i) for i in r.get('ingredients', []) if i.get('type', 'Item') == 'Item')
    items = get_many('items', item_ids)
    (DATA / 'rec').mkdir(parents=True, exist_ok=True)
    made_in = {}   # item -> [disciplina, receita] (para pular de um ingrediente para a receita dele)
    per_disc = {d: [] for d in DISCIPLINES}
    for r in sorted(recipes.values(), key=lambda r: r.get('min_rating', 0)):
        out = items.get(r['output_item_id'])
        if not out:
            continue
        ing = []
        for i in r.get('ingredients', []):
            if i.get('type', 'Item') == 'Item' and ing_id(i) in items:
                ing.append([ing_id(i), i['count']])
            elif i.get('type') == 'Currency':
                ing.append(['c' + str(ing_id(i)), i['count']])
        row = {'id': r['id'], 'out': r['output_item_id'], 'n': r.get('output_item_count', 1), 'type': r.get('type', ''),
               'lv': r.get('min_rating', 0), 'disc': [d for d in r.get('disciplines', []) if d in per_disc],
               'ing': ing, 'chat': r.get('chat_link', '')}
        if 'LearnedFromItem' in r.get('flags', []):
            row['learn'] = 1
        if r.get('guild_ingredients'):
            row['guild'] = 1
        for d in row['disc']:
            per_disc[d].append(row)
        if row['disc'] and r['output_item_id'] not in made_in:
            made_in[r['output_item_id']] = [row['disc'][0], r['id']]
    counts = {}
    for d, rows in per_disc.items():
        used = {}
        for row in rows:
            for iid in [row['out']] + [i[0] for i in row['ing'] if isinstance(i[0], int)]:
                if iid in items:
                    used[iid] = item_mini(items[iid])
        write(DATA / 'rec' / f'{d.lower()}.json', {'disc': d, 'items': used, 'r': rows})
        counts[d] = len(rows)
    currencies = {c['id']: [c['name'], icon(c.get('icon'))] for c in get('currencies?ids=all')}
    write(DATA / 'rec' / 'index.json', {'counts': counts, 'made': made_in, 'cur': currencies})
    # todas as receitas juntas, só o necessário para a janela do item ("como fabricar" e "usado para fabricar")
    # e para a árvore de fabricação: [id, item, quantidade, nível, disciplinas (índices), ingredientes, tipo, código, aprendida]
    rows_all, used_all = [], {}
    seen = set()
    for rows in per_disc.values():
        for row in rows:
            if row['id'] in seen:
                continue
            seen.add(row['id'])
            rows_all.append([row['id'], row['out'], row['n'], row['lv'], [DISCIPLINES.index(d) for d in row['disc']],
                             row['ing'], row['type'], row['chat'], row.get('learn', 0)])
            for iid in [row['out']] + [i[0] for i in row['ing'] if isinstance(i[0], int)]:
                used_all[iid] = item_mini(items[iid])
    rows_all.sort(key=lambda x: x[0])
    write(DATA / 'rec' / 'all.json', {'disc': DISCIPLINES, 'items': used_all, 'r': rows_all})
    # receitas de itens lendários e ascended entram na busca da barra lateral
    top = []
    for item_id, (disc, rid) in made_in.items():
        it = items[item_id]
        if it.get('rarity') in ('Legendary', 'Ascended'):
            top.append([clean(it.get('name')), icon(it.get('icon')), disc, rid, it.get('rarity'), item_id])
    write(DATA / 'rec' / 'search.json', top)
    print(f'  {len(recipes)} receitas, {len(made_in)} itens criáveis')
    return {'recipes': len(recipes)}


# ------------------------------------------------------------------ mapas
MAP_TYPES = ('Public', 'Center', 'RedHome', 'BlueHome', 'GreenHome', 'EdgeOfTheMists')


def build_maps() -> dict:
    """Um pedido por mapa (no andar padrão dele): o piso inteiro de um continente não traz todos os mapas."""
    print('Mapas...')
    import urllib.error
    all_maps = get_many('maps', get('maps'))
    # segunda opção: o andar 1 inteiro de cada continente (já no cache), procurando o mapa em qualquer região
    whole = {}
    for cont in (1, 2):
        for region in get(f'continents/{cont}/floors/1').get('regions', {}).values():
            for mm in region.get('maps', {}).values():
                whole.setdefault(mm['id'], mm)
    rows = {}
    for info in all_maps.values():
        if info.get('type') not in MAP_TYPES or not info.get('region_id') or not info.get('continent_id'):
            continue
        # o mapa só aparece em alguns andares (os do Path of Fire não estão no andar 1): tenta o padrão e depois os outros
        # cada andar pode ter só parte dos pontos: fica o andar com mais conteúdo
        weight = lambda mm: len(mm.get('points_of_interest') or {}) + len(mm.get('tasks') or {}) if mm else -1  # noqa: E731
        m = whole.get(info['id'])
        # pontos de maestria: juntados de todos os andares (cada andar pode trazer só parte deles), sem repetir o id
        mast = {s['id']: s for s in ((m or {}).get('mastery_points') or []) if s.get('coord')}
        for fl in dict.fromkeys([info.get('default_floor', 1), *info.get('floors', [])]):
            try:
                got = get(f"continents/{info['continent_id']}/floors/{fl}/regions/{info['region_id']}/maps/{info['id']}")
            except urllib.error.HTTPError:
                continue
            for s in got.get('mastery_points') or []:
                if s.get('coord'):
                    mast.setdefault(s['id'], s)
            if weight(got) > weight(m):
                m = got
        if not m:
            continue
        pois = list((m.get('points_of_interest') or {}).values())
        tasks = list((m.get('tasks') or {}).values())
        wps = sorted([[clean(p.get('name')) or '—', p.get('chat_link', '')] for p in pois if p.get('type') == 'waypoint'])
        if not wps and not tasks and not mast:
            continue
        row = {
            'id': info['id'], 'name': clean(info['name']), 'region': clean(info.get('region_name')),
            'type': info['type'], 'lv': [info.get('min_level', 0), info.get('max_level', 0)], 'wp': wps,
            'poi': sum(1 for p in pois if p.get('type') == 'landmark'),
            'vista': sum(1 for p in pois if p.get('type') == 'vista'),
            'hp': len(m.get('skill_challenges') or []),
            'mastery': len(mast),
            'hearts': sorted([[clean(t.get('objective')), t.get('level', 0), t.get('chat_link', '')] for t in tasks],
                             key=lambda t: t[1]),
        }
        # posições no continente (mapa interativo): só Tyria (continente 1); o WvW (continente 2) tem outro desenho
        if info['continent_id'] == 1:
            xy = lambda c: [round(c[0]), round(c[1])]  # noqa: E731
            row['_pts'] = {
                'rect': info.get('continent_rect'), 'label': xy(m['label_coord']) if m.get('label_coord') else None,
                'wp': [[*xy(p['coord']), clean(p.get('name')) or '—', p.get('chat_link', '')] for p in pois if p.get('type') == 'waypoint' and p.get('coord')],
                'poi': [[*xy(p['coord']), clean(p.get('name')) or '—', p.get('chat_link', '')] for p in pois if p.get('type') == 'landmark' and p.get('coord')],
                'vista': [xy(p['coord']) for p in pois if p.get('type') == 'vista' and p.get('coord')],
                'heart': [[*xy(t['coord']), clean(t.get('objective')), t.get('level', 0), t.get('chat_link', '')] for t in tasks if t.get('coord')],
                'hc': [xy(s['coord']) for s in (m.get('skill_challenges') or []) if s.get('coord')],
                'mastery': [[*xy(s['coord']), s.get('region', ''), s['id']] for s in mast.values()],
            }
        # o mesmo mapa às vezes existe em várias cópias (eventos antigos): fica a mais completa com o mesmo nome
        key = (row['name'], row['region'])
        size = lambda r: len(r['wp']) + len(r['hearts']) + r['poi'] + r['vista']  # noqa: E731
        if key not in rows or size(row) > size(rows[key]):
            # a cópia que sai pode ter pontos de maestria que a que fica não tem: passam para a que fica
            if key in rows and rows[key].get('_pts') and row.get('_pts'):
                ids = {p[3] for p in row['_pts']['mastery']}
                row['_pts']['mastery'] += [p for p in rows[key]['_pts']['mastery'] if p[3] not in ids]
                row['mastery'] = len(row['_pts']['mastery'])
            rows[key] = row
        elif row.get('_pts') and rows[key].get('_pts'):
            ids = {p[3] for p in rows[key]['_pts']['mastery']}
            rows[key]['_pts']['mastery'] += [p for p in row['_pts']['mastery'] if p[3] not in ids]
            rows[key]['mastery'] = len(rows[key]['_pts']['mastery'])
    out = sorted(rows.values(), key=lambda r: (r['region'], r['lv'][0], r['name']))
    # mapa interativo: um arquivo com os pontos de todos os mapas de Tyria (posição = pixel no zoom 7 dos blocos oficiais)
    pts = {'maps': [], 'wp': [], 'poi': [], 'vista': [], 'heart': [], 'hc': [], 'mastery': []}
    for r in out:
        p = r.pop('_pts', None)
        if not p or not p['rect']:
            continue
        mi = len(pts['maps'])
        pts['maps'].append([r['id'], r['name'], r['region'], r['lv'], p['rect'], p['label']])
        for k in ('wp', 'poi', 'vista', 'heart', 'hc'):
            pts[k].extend([*row, mi] for row in p[k])
        pts['mastery'].extend([x, y, region, mi] for x, y, region, _id in p['mastery'])   # o id só servia para não repetir
    write(DATA / 'maps.json', out)
    write(DATA / 'map' / 'points.json', pts)
    print(f'  {len(out)} mapas, {sum(len(r["wp"]) for r in out)} waypoints; no mapa interativo: '
          + ', '.join(f'{k} {len(v)}' for k, v in pts.items()))
    return {'maps': len(out)}

# ------------------------------------------------------------------ montarias
MOUNT_ORDER = ['raptor', 'springer', 'skimmer', 'jackal', 'griffon', 'roller_beetle', 'warclaw', 'skyscale', 'turtle']


def build_mounts() -> dict:
    print('Montarias...')
    types = get('mounts/types?ids=all')
    skins = get_many('mounts/skins', [s for t in types for s in t.get('skins', [])])
    skills = get_many('skills', [s['id'] for t in types for s in t.get('skills', [])])
    out = []
    for t in sorted(types, key=lambda t: MOUNT_ORDER.index(t['id']) if t['id'] in MOUNT_ORDER else 99):
        default = skins.get(t.get('default_skin'), {})
        sk = []
        for s in t.get('skills', []):
            if s['id'] in skills:
                row = skill_row(skills[s['id']])
                row['mslot'] = s.get('slot', '')
                sk.append(row)
        out.append({'id': t['id'], 'name': clean(t['name']), 'icon': icon(default.get('icon')),
                     'skills': sk,
                     'skins': sorted([[clean(skins[s]['name']), icon(skins[s].get('icon'))] for s in t.get('skins', []) if s in skins])})
    write(DATA / 'mounts.json', out)
    print(f'  {len(out)} montarias, {sum(len(m["skins"]) for m in out)} skins')
    return {'mounts': len(out), 'mount_skins': sum(len(m['skins']) for m in out)}


# ------------------------------------------------------------------ maestrias
# montaria -> trilhas de maestria dela (os níveis descrevem as habilidades que a montaria ganha)
MOUNT_MASTERIES = {'raptor': [14], 'springer': [17], 'skimmer': [15, 47], 'jackal': [18], 'griffon': [16],
                   'roller_beetle': [20], 'warclaw': [43], 'skyscale': [21], 'turtle': [30]}


def build_masteries() -> dict:
    print('Maestrias...')
    rows = []
    for m in sorted(get('masteries?ids=all'), key=lambda m: (m.get('region', ''), m.get('order', 0), m['id'])):
        rows.append({'id': m['id'], 'name': clean(m['name']), 'req': clean(m.get('requirement', '')), 'order': m.get('order', 0),
                     'region': m.get('region', ''), 'bg': icon(m.get('background')),
                     'levels': [{'name': clean(lv['name']), 'desc': clean(lv.get('description', '')),
                                 'instr': clean(lv.get('instruction', '')), 'icon': icon(lv.get('icon')),
                                 'pts': lv.get('point_cost', 0), 'xp': lv.get('exp_cost', 0)} for lv in m.get('levels', [])]})
    write(DATA / 'masteries.json', {'mounts': MOUNT_MASTERIES, 'm': rows})
    print(f'  {len(rows)} trilhas, {sum(len(m["levels"]) for m in rows)} níveis')
    return {'masteries': len(rows), 'mastery_levels': sum(len(m['levels']) for m in rows)}


# ------------------------------------------------------------------ Trading Post
def build_tp() -> dict:
    """Índice leve dos itens vendáveis no Trading Post: [id, nome, raridade, nível].
    Preços e ícones não ficam aqui: a página pede ao vivo em api.guildwars2.com (commerce/prices e items),
    só para os itens que estão na tela."""
    print('Trading Post...')
    ids = get('commerce/prices')
    items = get_many('items', ids)
    rows = sorted(([i, clean(it.get('name')), it.get('rarity', ''), it.get('level', 0)]
                   for i, it in items.items() if it.get('name')), key=lambda r: r[1].lower())
    write(DATA / 'tp' / 'index.json', rows)
    coin = next((c for c in get('currencies?ids=1') if c.get('icon')), None)
    if coin:
        home_icon('mercado', coin['icon'])
    print(f'  {len(rows)} itens vendáveis')
    return {'tp_items': len(rows)}


def build_home_icons() -> dict:
    """Ícones oficiais dos atalhos da página inicial (categorias de conquistas, moedas e ícones do mapa do jogo)."""
    cats = {c['id']: c for c in get('achievements/categories?ids=5,6,7,10,13,496')}
    for name, cid in (('mapas', 5), ('conquistas', 7), ('comandos', 10), ('colecao', 6), ('historia', 496), ('pvp-wvw', 13)):
        if cats.get(cid, {}).get('icon'):
            home_icon(name, cats[cid]['icon'])
    # Atalhos com ícone de fundo transparente, para encaixar no losango da grade (ícones de item vêm num quadrado
    # opaco e ficavam "um quadrado dentro do losango"). Gravados sempre (force), por isso só são definidos aqui.
    more = {c['id']: c for c in get('achievements/categories?ids=2,4,108,110,114')}
    for name, cid in (('personagem', 2),       # Hero
                      ('receitas', 4),         # Tradesman (atalho de Crafting)
                      ('maestrias', 108),      # Mastery Insights
                      ('build-maker', 110),    # Specializations
                      ('lendarias', 114)):     # Legendary Weapons (atalho de Itens)
        if more.get(cid, {}).get('icon'):
            home_icon(name, more[cid]['icon'], force=True)
    files = {f['id']: f['icon'] for f in get('files?ids=map_vendor_mystic_forge')}
    if files.get('map_vendor_mystic_forge'):    # o ícone da Mystic Forge no mapa do jogo
        home_icon('forja', files['map_vendor_mystic_forge'], force=True, fill=True)
    guild = next((c for c in get('currencies?ids=16') if c.get('icon')), None)   # Guild Commendation
    if guild:
        home_icon('homestead', guild['icon'], force=True)
    # Montarias: a API não tem ícone transparente de montaria; o ícone do Griffon vai recortado num círculo suave
    griffon = get('mounts/types/griffon')
    skin = get(f"mounts/skins?ids={griffon['default_skin']}") if griffon and griffon.get('default_skin') else []
    if skin and skin[0].get('icon'):
        home_icon('montarias', skin[0]['icon'], force=True, round_mask=True)
    karma = next((c for c in get('currencies?ids=2') if c.get('icon')), None)   # Karma (atalho da aba Comerciantes)
    if karma:
        home_icon('comerciantes', karma['icon'])
    return {}


def build_all() -> dict:
    stats = {}
    from build_gw2_craft import build_craft   # Mystic Forge e mercadores (wiki, GFDL): depois das receitas
    from build_gw2_vendors import build_vendors   # aba Comerciantes: depois do crafting e dos mapas
    from build_gw2_builds import build_builds   # Build Maker: códigos do código de chat, atributos, runas, sigils...
    from build_gw2_items import build_items   # depois das receitas e do crafting (usa rec/all.json e craft/index.json)
    from build_gw2_links import build_links   # por último: usa mapas, conquistas e eventos
    from build_gw2_map_icons import build_map_icons   # ícones oficiais do Mapa interativo (/v2/files)
    from build_gw2_map_services import build_map_services   # masmorras, bancadas, banco...: depois dos mapas e comerciantes
    from build_gw2_chests import build_chests   # baús e containers (wiki, GFDL): depois dos mapas e comerciantes
    for fn in (build_vault, build_achievements, build_recipes, build_maps, build_map_icons, build_mounts, build_masteries, build_tp,
               build_craft, build_vendors, build_map_services, build_chests, build_items, build_builds, build_home_icons, build_links):
        stats.update(fn())
    return stats


if __name__ == '__main__':
    import json
    print(json.dumps(build_all()))
