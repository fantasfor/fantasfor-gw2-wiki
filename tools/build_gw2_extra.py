"""Dados extras do Guild Wars 2 (pacotes 1 a 5), só da API oficial e pública (https://api.guildwars2.com/v2).

Grava tudo em assets/data/extra/ (arquivo único por assunto; divide em partes se passar de ~4 MB).
Não lê nada do cliente do jogo. Usa o mesmo download com cache de build_gw2_data.py (tools/.cache).

    python tools/build_gw2_extra.py            # usa o cache
    python tools/build_gw2_extra.py --fresh    # baixa tudo de novo (depois de um patch)
    python tools/build_gw2_extra.py colecao    # só um pacote: colecao, pve, pvpwvw, casa, extras, paginas

Pacotes e arquivos (o formato de cada um está em FORMATOS, no fim deste arquivo, e em extra/index.json):
  1 colecao  -> extra/colecao/*.json   (skins, tintas, minis, novidades, roupas, planadores, ...)
  2 pve      -> extra/pve/*.json       (masmorras, raids, world bosses, baús, histórias, missões)
  3 pvpwvw   -> extra/pvpwvw/*.json    (PvP: amuletos, heróis, ranks, temporadas; WvW: objetivos, ranks, ...)
  4 casa     -> extra/casa/*.json      (homestead, guilda, emblemas)
  5 extras   -> extra/extras/*.json    (todas as skills, pets, raças, backstory, títulos, moedas, materiais)
  6 paginas  -> extra/extras/pets-full, races-full e titles-full (recortes para as páginas; sem download)

Ícones: como no resto do site, guardamos só o final do endereço de render.guildwars2.com ("ASSINATURA/123.png").
Os nomes ficam em inglês (a API não tem português).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import get, get_many, clean, icon, skill_row, DATA  # noqa: E402

OUT = DATA / 'extra'
MAX_BYTES = 4 * 1024 * 1024     # abaixo do limite combinado de 5 MB
REPORT: dict = {}


# ------------------------------------------------------------------ utilidades
def dump(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def write(rel: str, data) -> None:
    """Grava extra/<rel>.json. Lista grande demais vira <rel>.1.json, <rel>.2.json ... + <rel>.json = {parts: n}."""
    path = OUT / f'{rel}.json'
    path.parent.mkdir(parents=True, exist_ok=True)
    for old in path.parent.glob(f'{Path(rel).name}.*.json'):
        old.unlink()
    text = dump(data)
    if len(text.encode()) <= MAX_BYTES or not isinstance(data, list):
        path.write_text(text, encoding='utf-8', newline='\n')
        REPORT[rel] = {'n': len(data) if isinstance(data, (list, dict)) else 1, 'kb': round(len(text.encode()) / 1024)}
        return
    parts, cur, size = [], [], 2
    for row in data:
        b = len(dump(row).encode()) + 1
        if cur and size + b > MAX_BYTES:
            parts.append(cur)
            cur, size = [], 2
        cur.append(row)
        size += b
    parts.append(cur)
    for i, p in enumerate(parts, 1):
        (path.parent / f'{Path(rel).name}.{i}.json').write_text(dump(p), encoding='utf-8', newline='\n')
    path.write_text(dump({'parts': len(parts), 'n': len(data)}), encoding='utf-8', newline='\n')
    REPORT[rel] = {'n': len(data), 'parts': len(parts),
                   'kb': round(sum(len(dump(p).encode()) for p in parts) / 1024)}


def all_of(endpoint: str, batch: int = 0) -> list:
    """Lista completa de um endpoint (pega os ids e busca em lotes de 200; `batch` menor para respostas pesadas)."""
    ids = get(endpoint)
    if not batch:
        return list(get_many(endpoint, ids).values())
    out = []
    for n in range(0, len(ids), batch):
        out += get(f'{endpoint}?ids=' + ','.join(str(i) for i in ids[n:n + batch]))
    return out


def prune(d: dict) -> dict:
    """Tira campos vazios ('' / [] / None / {}) para encolher o JSON."""
    return {k: v for k, v in d.items() if v not in ('', None, [], {})}


def by_order(rows, key='order'):
    return sorted(rows, key=lambda r: (r.get(key) if r.get(key) is not None else 1e9, r.get('name', ''), str(r['id'])))


# ------------------------------------------------------------------ 1. Coleção
def pkg_colecao() -> None:
    print('Coleção: skins...')
    skins = all_of('skins')
    groups: dict[str, list] = {}
    for s in skins:
        d = s.get('details') or {}
        row = prune({
            'id': s['id'], 'name': clean(s.get('name')), 'icon': icon(s.get('icon')), 'rarity': s.get('rarity'),
            'sub': d.get('type'), 'w': d.get('weight_class'), 'dmg': d.get('damage_type'),
            'desc': clean(s.get('description')),
            'flags': [f for f in s.get('flags', []) if f != 'ShowInWardrobe'],
            'wardrobe': 1 if 'ShowInWardrobe' in s.get('flags', []) else 0,
            'res': s.get('restrictions'),
            'dyes': len([x for x in ((d.get('dye_slots') or {}).get('default') or []) if x]),
        })
        groups.setdefault((s.get('type') or 'Other').lower(), []).append(row)
    for typ, rows in groups.items():
        rows.sort(key=lambda r: (r.get('sub', ''), r.get('w', ''), r.get('name', ''), r['id']))
        write(f'colecao/skins-{typ}', rows)

    print('Coleção: tintas...')
    rgb = lambda m: (m or {}).get('rgb')  # noqa: E731
    write('colecao/colors', sorted([prune({
        'id': c['id'], 'name': clean(c.get('name')), 'base': c.get('base_rgb'),
        'cloth': rgb(c.get('cloth')), 'leather': rgb(c.get('leather')), 'metal': rgb(c.get('metal')),
        'fur': rgb(c.get('fur')), 'item': c.get('item'), 'cat': c.get('categories'),
    }) for c in all_of('colors')], key=lambda r: r.get('name', '')))

    print('Coleção: minis, novidades, roupas, planadores...')
    write('colecao/minis', by_order([prune({
        'id': m['id'], 'name': clean(m.get('name')), 'icon': icon(m.get('icon')), 'order': m.get('order'),
        'item': m.get('item_id'), 'unlock': clean(m.get('unlock')),
    }) for m in all_of('minis')]))
    write('colecao/novelties', sorted([prune({
        'id': n['id'], 'name': clean(n.get('name')), 'desc': clean(n.get('description')), 'icon': icon(n.get('icon')),
        'slot': n.get('slot'), 'items': n.get('unlock_item'),
    }) for n in all_of('novelties')], key=lambda r: (r.get('slot', ''), r.get('name', ''))))
    write('colecao/outfits', sorted([prune({
        'id': o['id'], 'name': clean(o.get('name')), 'icon': icon(o.get('icon')), 'items': o.get('unlock_items'),
    }) for o in all_of('outfits')], key=lambda r: r.get('name', '')))
    write('colecao/gliders', by_order([prune({
        'id': g['id'], 'name': clean(g.get('name')), 'desc': clean(g.get('description')), 'icon': icon(g.get('icon')),
        'order': g.get('order'), 'dyes': g.get('default_dyes'), 'items': g.get('unlock_items'),
    }) for g in all_of('gliders')]))
    write('colecao/mailcarriers', by_order([prune({
        'id': m['id'], 'name': clean(m.get('name')), 'icon': icon(m.get('icon')), 'order': m.get('order'),
        'items': m.get('unlock_items'), 'flags': m.get('flags'),
    }) for m in all_of('mailcarriers')]))
    write('colecao/finishers', by_order([prune({
        'id': f['id'], 'name': clean(f.get('name')), 'icon': icon(f.get('icon')), 'order': f.get('order'),
        'unlock': clean(f.get('unlock_details')), 'items': f.get('unlock_items'),
    }) for f in all_of('finishers')]))
    write('colecao/emotes', sorted([prune({
        'id': e['id'], 'cmd': e.get('commands', [None])[0], 'items': e.get('unlock_items'),
    }) for e in all_of('emotes')], key=lambda r: r['id']))
    write('colecao/jadebots', sorted([prune({
        'id': j['id'], 'name': clean(j.get('name')), 'desc': clean(j.get('description')), 'icon': icon(j.get('icon')),
        'item': j.get('unlock_item'),
    }) for j in all_of('jadebots')], key=lambda r: r['id']))
    write('colecao/skiffs', sorted([prune({
        'id': s['id'], 'name': clean(s.get('name')), 'icon': icon(s.get('icon')),
        'dyes': [d.get('color_id') for d in s.get('dye_slots') or [] if d],
    }) for s in all_of('skiffs')], key=lambda r: r.get('name', '')))
    write('colecao/quaggans', sorted([{'id': q['id'], 'icon': icon(q.get('url'))} for q in all_of('quaggans')],
                                     key=lambda r: r['id']))


# ------------------------------------------------------------------ 2. PvE e história
def pkg_pve() -> None:
    print('PvE: masmorras, raids, world bosses, baús...')
    write('pve/dungeons', [{'id': d['id'], 'paths': [prune({'id': p['id'], 'type': p.get('type')}) for p in d.get('paths', [])]}
                           for d in all_of('dungeons')])
    write('pve/raids', [{'id': r['id'], 'wings': [{'id': w['id'], 'events': [prune({'id': e['id'], 'type': e.get('type')})
                                                                         for e in w.get('events', [])]}
                                              for w in r.get('wings', [])]} for r in all_of('raids')])
    write('pve/worldbosses', get('worldbosses'))
    write('pve/mapchests', get('mapchests'))
    write('pve/dailycrafting', get('dailycrafting'))

    print('PvE: histórias e missões...')
    seasons = by_order([prune({'id': s['id'], 'name': clean(s.get('name')), 'order': s.get('order'),
                               'stories': s.get('stories')}) for s in all_of('stories/seasons')])
    stories = by_order([prune({
        'id': s['id'], 'season': s.get('season'), 'name': clean(s.get('name')), 'desc': clean(s.get('description')),
        'time': s.get('timeline'), 'level': s.get('level'), 'order': s.get('order'), 'races': s.get('races'),
        'flags': s.get('flags'), 'chapters': [clean(c.get('name')) for c in s.get('chapters', [])],
    }) for s in all_of('stories')])
    quests = sorted([prune({
        'id': q['id'], 'name': clean(q.get('name')), 'level': q.get('level'), 'story': q.get('story'),
        'goals': [prune({'a': clean(g.get('active')), 'c': clean(g.get('complete'))}) for g in q.get('goals', [])],
    }) for q in all_of('quests')], key=lambda r: (r.get('story', 0), r['id']))
    write('pve/story-seasons', seasons)
    write('pve/stories', stories)
    write('pve/quests', quests)


# ------------------------------------------------------------------ 3. PvP e WvW
def pkg_pvpwvw() -> None:
    print('PvP...')
    write('pvpwvw/pvp-amulets', sorted([prune({'id': a['id'], 'name': clean(a.get('name')), 'icon': icon(a.get('icon')),
                                               'attr': a.get('attributes')}) for a in all_of('pvp/amulets')],
                                       key=lambda r: r.get('name', '')))
    write('pvpwvw/pvp-heroes', [prune({
        'id': h['id'], 'name': clean(h.get('name')), 'desc': clean(h.get('description')), 'type': h.get('type'),
        'stats': h.get('stats'), 'overlay': icon(h.get('overlay')), 'underlay': icon(h.get('underlay')),
        'skins': [prune({'id': s['id'], 'name': clean(s.get('name')), 'icon': icon(s.get('icon')),
                         'default': 1 if s.get('default') else 0, 'items': s.get('unlock_items')}) for s in h.get('skins', [])],
    }) for h in all_of('pvp/heroes')])
    write('pvpwvw/pvp-ranks', sorted([prune({
        'id': r['id'], 'name': clean(r.get('name')), 'icon': icon(r.get('icon')), 'finisher': r.get('finisher_id'),
        'min': r.get('min_rank'), 'max': r.get('max_rank'), 'levels': len(r.get('levels', [])),
    }) for r in all_of('pvp/ranks')], key=lambda r: r.get('min', 0)))
    write('pvpwvw/pvp-seasons', sorted([prune({
        'id': s['id'], 'name': clean(s.get('name')), 'start': s.get('start'), 'end': s.get('end'),
        'active': 1 if s.get('active') else 0,
        'div': [prune({'name': d.get('name'), 'flags': d.get('flags'), 'icon': icon(d.get('large_icon')),
                       'small': icon(d.get('small_icon')), 'tiers': len(d.get('tiers', []))}) for d in s.get('divisions', [])],
    }) for s in all_of('pvp/seasons', 10)], key=lambda r: r.get('start', ''), reverse=True))

    print('WvW...')
    write('pvpwvw/wvw-objectives', sorted([prune({
        'id': o['id'], 'name': clean(o.get('name')), 'type': o.get('type'), 'map': o.get('map_type'),
        'map_id': o.get('map_id'), 'sector': o.get('sector_id'), 'upgrade': o.get('upgrade_id'),
        'coord': [round(x) for x in o.get('coord') or []], 'icon': icon(o.get('marker')), 'chat': o.get('chat_link'),
    }) for o in all_of('wvw/objectives')], key=lambda r: (r.get('map', ''), r.get('type', ''), r.get('name', ''))))
    write('pvpwvw/wvw-ranks', sorted([{'id': r['id'], 'title': clean(r.get('title')), 'min': r.get('min_rank')}
                                      for r in all_of('wvw/ranks')], key=lambda r: r['min'] or 0))
    write('pvpwvw/wvw-upgrades', [{'id': u['id'], 'tiers': [prune({
        'name': t.get('name'), 'yaks': t.get('yaks_required'),
        'up': [prune({'name': clean(x.get('name')), 'desc': clean(x.get('description')), 'icon': icon(x.get('icon'))})
               for x in t.get('upgrades', [])]}) for t in u.get('tiers', [])]} for u in all_of('wvw/upgrades')])
    write('pvpwvw/wvw-abilities', sorted([prune({
        'id': a['id'], 'name': clean(a.get('name')), 'desc': clean(a.get('description')), 'icon': icon(a.get('icon')),
        'ranks': [prune({'cost': r.get('cost'), 'effect': clean(r.get('effect'))}) for r in a.get('ranks', [])],
    }) for a in all_of('wvw/abilities')], key=lambda r: r.get('name', '')))


# ------------------------------------------------------------------ 4. Homestead e guilda
def pkg_casa() -> None:
    print('Homestead...')
    write('casa/decoration-categories', sorted([{'id': c['id'], 'name': clean(c.get('name'))}
                                                for c in all_of('homestead/decorations/categories')], key=lambda r: r.get('name', '')))
    write('casa/decorations', sorted([prune({
        'id': d['id'], 'name': clean(d.get('name')), 'desc': clean(d.get('description')), 'icon': icon(d.get('icon')),
        'cat': d.get('categories'), 'max': d.get('max_count'),
    }) for d in all_of('homestead/decorations')], key=lambda r: r.get('name', '')))
    write('casa/glyphs', sorted([prune({'id': g['id'], 'item': g.get('item_id'), 'slot': g.get('slot')})
                                 for g in all_of('homestead/glyphs')], key=lambda r: (r.get('slot', ''), r['id'])))
    write('casa/home-nodes', sorted(get('home/nodes')))
    write('casa/home-cats', sorted([prune({'id': c['id'], 'hint': c.get('hint')}) for c in all_of('home/cats')],
                                   key=lambda r: r['id']))

    print('Guilda...')
    write('casa/guild-upgrades', sorted([prune({
        'id': u['id'], 'name': clean(u.get('name')), 'desc': clean(u.get('description')), 'icon': icon(u.get('icon')),
        'type': u.get('type'), 'time': u.get('build_time'), 'level': u.get('required_level'), 'xp': u.get('experience'),
        'pre': u.get('prerequisites'), 'bag': u.get('bag_max_items'), 'deco': u.get('bag_max_coins'),
        'cost': [prune({'type': c.get('type'), 'name': clean(c.get('name')), 'n': c.get('count'), 'item': c.get('item_id')})
                 for c in u.get('costs', [])],
    }) for u in all_of('guild/upgrades')], key=lambda r: (r.get('type', ''), r.get('level', 0), r.get('name', ''))))
    write('casa/guild-permissions', [prune({'id': p['id'], 'name': clean(p.get('name')), 'desc': clean(p.get('description'))})
                                     for p in all_of('guild/permissions')])
    write('casa/emblem-foregrounds', [{'id': e['id'], 'layers': [icon(x) for x in e.get('layers', [])]}
                                      for e in all_of('emblem/foregrounds')])
    write('casa/emblem-backgrounds', [{'id': e['id'], 'layers': [icon(x) for x in e.get('layers', [])]}
                                      for e in all_of('emblem/backgrounds')])


# ------------------------------------------------------------------ 5. Extras
def pkg_extras() -> None:
    print('Extras: todas as skills...')
    skills = sorted(all_of('skills'), key=lambda s: s['id'])
    rows = []
    for s in skills:
        r = skill_row(s)
        for k in ('professions', 'weapon_type', 'attunement', 'specialization', 'categories', 'flip_skill',
                  'next_chain', 'prev_chain', 'toolbelt_skill', 'bundle_skills', 'transform_skills'):
            if s.get(k) not in (None, [], ''):
                r[k] = [x['id'] if isinstance(x, dict) else x for x in s[k]] if k in ('bundle_skills', 'transform_skills') else s[k]
        rows.append(prune(r))
    write('extras/skills', rows)

    print('Extras: pets, raças, backstory, títulos, moedas, materiais...')
    write('extras/pets', sorted([prune({
        'id': p['id'], 'name': clean(p.get('name')), 'desc': clean(p.get('description')), 'icon': icon(p.get('icon')),
        'skills': [x['id'] for x in p.get('skills', [])],
    }) for p in all_of('pets')], key=lambda r: r.get('name', '')))
    write('extras/races', [{'id': r['id'], 'skills': r.get('skills', [])} for r in all_of('races')])
    write('extras/backstory-questions', by_order([prune({
        'id': q['id'], 'title': clean(q.get('title')), 'desc': clean(q.get('description')), 'answers': q.get('answers'),
        'order': q.get('order'), 'races': q.get('races'), 'prof': q.get('professions'),
    }) for q in all_of('backstory/questions')]))
    write('extras/backstory-answers', sorted([prune({
        'id': a['id'], 'title': clean(a.get('title')), 'desc': clean(a.get('description')), 'journal': clean(a.get('journal')),
        'q': a.get('question'), 'races': a.get('races'), 'prof': a.get('professions'),
    }) for a in all_of('backstory/answers')], key=lambda r: (r.get('q', 0), r['id'])))
    write('extras/titles', sorted([prune({
        'id': t['id'], 'name': clean(t.get('name')), 'ach': t.get('achievements') or ([t['achievement']] if t.get('achievement') else []),
        'ap': t.get('ap_required'),
    }) for t in all_of('titles')], key=lambda r: r.get('name', '')))
    write('extras/currencies', by_order([prune({
        'id': c['id'], 'name': clean(c.get('name')), 'desc': clean(c.get('description')), 'icon': icon(c.get('icon')),
        'order': c.get('order'),
    }) for c in all_of('currencies')]))
    write('extras/materials', by_order([prune({
        'id': m['id'], 'name': clean(m.get('name')), 'order': m.get('order'), 'items': m.get('items'),
    }) for m in all_of('materials')]))


# ------------------------------------------------------------------ 6. Recortes para as páginas do site
def pkg_paginas() -> None:
    """Arquivos pequenos tirados dos pacotes já gravados (sem baixar nada): as skills completas dos pets e das
    raças, para as abas Profissões e Personagem não baixarem as 4.700 skills (3,3 MB)."""
    def read(rel):
        d = json.loads((OUT / f'{rel}.json').read_text(encoding='utf-8'))
        if isinstance(d, dict) and d.get('parts'):
            d = [r for i in range(1, d['parts'] + 1)
                 for r in json.loads((OUT / f'{rel}.{i}.json').read_text(encoding='utf-8'))]
        return d
    skills = {s['id']: s for s in read('extras/skills')}
    full = lambda ids: [skills[i] for i in ids if i in skills]
    print('Recortes: pets e raças com as skills completas...')
    write('extras/pets-full', [{**p, 'skills': full(p.get('skills', []))} for p in read('extras/pets')])
    write('extras/races-full', [{**r, 'skills': full(r.get('skills', []))} for r in read('extras/races')])
    # títulos com a conquista que dá cada um (nome e categoria, para o link #conquistas?cat=..&a=..)
    ach = {}
    for f in (DATA / 'ach').glob('*.json'):
        if f.stem == 'index':
            continue
        cat = json.loads(f.read_text(encoding='utf-8'))
        for a in cat.get('a', []):
            ach.setdefault(a['id'], (a['name'], cat['id'], cat['name']))
    write('extras/titles-full', [prune({'id': t['id'], 'name': t.get('name'), 'ap': t.get('ap'),
                                        'ach': [[i, *ach[i]] for i in t.get('ach', []) if i in ach]})
                                 for t in read('extras/titles') if t.get('name')])


PACKAGES = {'colecao': pkg_colecao, 'pve': pkg_pve, 'pvpwvw': pkg_pvpwvw, 'casa': pkg_casa, 'extras': pkg_extras,
            'paginas': pkg_paginas}

# Formato resumido de cada arquivo (vai para extra/index.json, para quem montar as páginas)
FORMATOS = {
    'colecao/skins-<tipo>': 'lista {id,name,icon,rarity,sub (subtipo),w (peso),dmg,desc,flags,wardrobe(1/0),res (raças),dyes (nº de canais)}',
    'colecao/colors': 'lista {id,name,base[rgb],cloth,leather,metal,fur [r,g,b],item (id do item da tinta),cat [tom,material,raridade]}',
    'colecao/minis': 'lista {id,name,icon,order,item,unlock}',
    'colecao/novelties': 'lista {id,name,desc,icon,slot,items[]}',
    'colecao/outfits|gliders|mailcarriers|finishers|jadebots|skiffs': '{id,name,icon,...,items[] (itens que desbloqueiam)}',
    'colecao/emotes': 'lista {id,cmd ("/bless"),items[]}',
    'colecao/quaggans': 'lista {id,icon}',
    'pve/dungeons': 'lista {id,paths[{id,type Story/Explorable}]}',
    'pve/raids': 'lista {id,wings[{id,events[{id,type Boss/Checkpoint}]}]}',
    'pve/worldbosses|mapchests|dailycrafting': 'lista de ids (texto)',
    'pve/story-seasons': 'lista {id,name,order,stories[ids]}',
    'pve/stories': 'lista {id,season,name,desc,time,level,order,races,flags,chapters[nomes]}',
    'pve/quests': 'lista {id,name,level,story,goals[{a: objetivo ativo, c: concluído}]}',
    'pvpwvw/pvp-amulets': 'lista {id,name,icon,attr{Atributo: valor}}',
    'pvpwvw/pvp-heroes': 'lista {id,name,desc,type,stats{offense,defense,speed},overlay,underlay,skins[{id,name,icon,default,items}]}',
    'pvpwvw/pvp-ranks': 'lista {id,name,icon,finisher,min,max,levels}',
    'pvpwvw/pvp-seasons': 'lista (mais recente primeiro) {id,name,start,end,active,div[{name,flags,icon,small,tiers}]}',
    'pvpwvw/wvw-objectives': 'lista {id "38-6",name,type,map (Center/RedHome...),map_id,sector,upgrade,coord[x,y,z] (mesmas coords do mapa),icon,chat}',
    'pvpwvw/wvw-ranks': 'lista {id,title,min}',
    'pvpwvw/wvw-upgrades': 'lista {id,tiers[{name,yaks,up[{name,desc,icon}]}]}',
    'pvpwvw/wvw-abilities': 'lista {id,name,desc,icon,ranks[{cost,effect}]}',
    'casa/decorations': 'lista {id,name,desc,icon,cat[ids de decoration-categories],max}',
    'casa/decoration-categories': 'lista {id,name}',
    'casa/glyphs': 'lista {id,item,slot}',
    'casa/home-nodes': 'lista de ids (texto)', 'casa/home-cats': 'lista {id,hint}',
    'casa/guild-upgrades': 'lista {id,name,desc,icon,type,time,level,xp,pre[ids],bag,cost[{type,name,n,item}]}',
    'casa/guild-permissions': 'lista {id,name,desc}',
    'casa/emblem-foregrounds|backgrounds': 'lista {id,layers[ícones]}',
    'extras/skills': 'lista (pode ter partes skills.N.json; skills.json = {parts,n}) {id,name,icon,desc,type,slot,facts[],chat,professions,...}',
    'extras/pets': 'lista {id,name,desc,icon,skills[ids em extras/skills]}',
    'extras/races': 'lista {id,skills[ids]}',
    'extras/backstory-questions': 'lista {id,title,desc,answers[ids],order,races,prof}',
    'extras/backstory-answers': 'lista {id,title,desc,journal,q,races,prof}',
    'extras/titles': 'lista {id,name,ach[ids de conquistas],ap}',
    'extras/currencies': 'lista {id,name,desc,icon,order}',
    'extras/materials': 'lista {id,name,order,items[ids]}',
    'extras/pets-full|races-full': 'como pets/races, mas skills[] com a skill completa (formato de extras/skills)',
    'extras/titles-full': 'lista {id,name,ap,ach[[id da conquista, nome, id da categoria, nome da categoria]]} (só títulos com nome)',
}


def main() -> None:
    chosen = [a for a in sys.argv[1:] if not a.startswith('--')] or list(PACKAGES)
    for name in chosen:
        PACKAGES[name]()
    idx_path = OUT / 'index.json'
    old = json.loads(idx_path.read_text(encoding='utf-8')).get('files', {}) if idx_path.exists() else {}
    old.update(REPORT)
    build = get('build')
    idx = {'build': build.get('id') if isinstance(build, dict) else build,
           'source': 'Guild Wars 2 API (api.guildwars2.com/v2) — © ArenaNet',
           'icon_base': 'https://render.guildwars2.com/file/', 'files': dict(sorted(old.items())), 'formats': FORMATOS}
    idx_path.write_text(dump(idx), encoding='utf-8', newline='\n')
    total = sum(v['kb'] for v in old.values())
    for k, v in sorted(REPORT.items()):
        print(f'  {k}: {v["n"]} registros, {v["kb"]} KB' + (f' em {v["parts"]} partes' if v.get('parts') else ''))
    print(f'Total em extra/: {total} KB')


if __name__ == '__main__':
    main()
