"""Camadas de serviços do Mapa interativo: masmorras, fractais, raides, bancadas, banco, Trading Post, reparo,
registro de guilda, treinadores de profissão e Mystic Forge.

Fontes (nesta ordem):
1) API oficial: os pontos "unlock" de continents/.../maps/<id> (entradas de masmorra, de fractais e de raide), com
   a posição exata. O tipo vem do ícone do ponto, comparado aos ícones de /v2/files (map_dungeon, map_fractal,
   map_raid_entrance), sem lista colada à mão.
2) Guild Wars 2 Wiki (Semantic MediaWiki), sob a GFDL 1.3: só campos estruturados. Os NPCs com a propriedade
   "Has service" de cada serviço (Account vault, Trading Post, Repairs, Guild Registrar, treinadores, Mystic Forge e
   os mestres de cada disciplina, que ficam nas bancadas) e o "Located in" deles; a área vira posição pelo mesmo
   caminho da aba Comerciantes ("Has sector id" -> centro do setor da API). Por isso a posição desses é aproximada
   (centro da área). Nenhum texto nem imagem da wiki é copiado; cada ponto guarda a página de origem para o link.
   Pedidos devagar e com cache (wiki_get de build_gw2_craft.py).

Saída: assets/data/map/services.json
  { "source": wiki, "license": "GFDL-1.3",
    "pts": { camada: [[x, y, nome, área, mapa(índice em points.json), waypoint, aproximado(0/1), disciplina, páginas], ...] } }
  x/y = pixel no zoom 7 do mapa interativo (só Tyria). páginas = páginas de origem na wiki ("" para a API).

Uso: python tools/build_gw2_map_services.py   (também roda dentro de build_gw2_pages.py build_all, depois dos comerciantes)
"""
from __future__ import annotations

import json
import math
import sys
import urllib.error
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import DATA, clean, get, write  # noqa: E402
from build_gw2_craft import WIKI, ask  # noqa: E402
from build_gw2_vendors import MAP_TYPES, api_maps, area_pages, make_resolver, page_of, texts  # noqa: E402

# camada -> serviços da wiki ("Has service")
SERVICES = {
    'bank': ['Account vault'],
    'tp': ['Trading Post'],
    'repair': ['Repairs'],
    'guild': ['Guild Registrar'],
    'trainer': ['Trainer', 'Guardian trainer', 'Warrior trainer', 'Engineer trainer', 'Ranger trainer', 'Thief trainer',
                'Elementalist trainer', 'Mesmer trainer', 'Necromancer trainer', 'Revenant trainer'],
    'forge': ['Mystic Forge'],
}
# bancadas: serviço do mestre da disciplina -> disciplina (o ícone é map_crafting_<disciplina>, "Chef" usa map_crafting_cook)
CRAFT = {'Armorsmith': 'armorsmith', 'Artificer': 'artificer', 'Chef': 'cook', 'Huntsman': 'huntsman', 'Jeweler': 'jeweler',
         'Leatherworker': 'leatherworker', 'Scribe': 'scribe', 'Tailor': 'tailor', 'Weaponsmith': 'weaponsmith'}
# camadas da API -> ícone em /v2/files
UNLOCK = {'dungeon': 'map_dungeon', 'fractal': 'map_fractal', 'raid': 'map_raid_entrance'}


def unlock_points(all_maps: dict) -> list:
    """Pontos "unlock" de todos os andares de cada mapa (o mesmo pedido do mapa interativo, já no cache)."""
    files = {f['icon']: f['id'] for f in get('files?ids=all') if f.get('icon')}
    kind_of = {icon: k for k, fid in UNLOCK.items() for icon, f in files.items() if f == fid}
    out, seen = [], set()
    for info in all_maps.values():
        if info.get('type') not in MAP_TYPES or info.get('continent_id') != 1 or not info.get('region_id'):
            continue
        for fl in dict.fromkeys([info.get('default_floor', 1), *info.get('floors', [])]):
            try:
                m = get(f"continents/1/floors/{fl}/regions/{info['region_id']}/maps/{info['id']}")
            except urllib.error.HTTPError:
                continue
            for p in (m.get('points_of_interest') or {}).values():
                k = kind_of.get(p.get('icon'))
                if p.get('type') != 'unlock' or not k or not p.get('coord'):
                    continue
                xy = (round(p['coord'][0]), round(p['coord'][1]))
                if (k, xy) in seen:
                    continue
                seen.add((k, xy))
                # alguns pontos da API vêm sem nome ("Raid—Forsaken Thicket" vem com um separador próprio): fica o nome limpo
                name = clean((p.get('name') or '').replace('\u2014', ' — ').replace('\ufffd', ' — '))
                out.append((k, xy, name, info['id']))
    return out


def build_map_services() -> dict:
    print('Camadas de serviços do mapa (API oficial + wiki GFDL 1.3)...')
    all_maps, sectors, wps = api_maps()
    pts = json.loads((DATA / 'map' / 'points.json').read_text(encoding='utf-8'))
    mi_of = {m[0]: i for i, m in enumerate(pts['maps'])}
    on_map = set(mi_of)
    maps_by_name = defaultdict(list)
    for m in all_maps.values():
        maps_by_name[clean(m['name']).lower()].append(m['id'])

    def near_wp(mid, xy):
        lst = wps.get(mid) or []
        return min(lst, key=lambda w: math.hypot(w[0] - xy[0], w[1] - xy[1]))[2] if lst else ''

    layers = defaultdict(dict)   # camada -> (x, y, disciplina) -> linha
    # ---------------------------------------------------------------- 1) API: masmorras, fractais, raides (posição exata)
    for k, xy, name, mid in unlock_points(all_maps):
        if mid not in on_map:
            continue
        layers[k][(xy, '')] = [xy[0], xy[1], name or '', '', mi_of[mid], near_wp(mid, xy), 0, '', []]

    # ---------------------------------------------------------------- 2) wiki: NPCs de cada serviço e onde ficam
    want = {s: (k, '') for k, ss in SERVICES.items() for s in ss}
    want.update({s: ('craft', d) for s, d in CRAFT.items()})
    npcs = []   # (camada, disciplina, página, [áreas])
    for svc, (k, disc) in want.items():
        for subject, r in ask(f'[[Has service::{svc}]]', ['Located in']):
            npcs.append((k, disc, page_of(subject), texts(r.get('printouts') or {}, 'Located in')))
    apages, zpages = area_pages({a for *_, areas in npcs for a in areas})
    resolve = make_resolver({**zpages, **apages}, all_maps, sectors, wps, on_map, maps_by_name)
    no_place = defaultdict(int)
    for k, disc, page, areas in npcs:
        placed = False
        for a in areas:
            r = resolve(a)
            if not r or r[2] is None:
                continue
            placed = True
            key = ((r[2], r[3]), disc)
            row = layers[k].get(key)
            if row:   # vários NPCs na mesma área: um ponto só, com todas as páginas de origem
                if page not in row[8]:
                    row[8].append(page)
                continue
            layers[k][key] = [r[2], r[3], '', r[0], mi_of[r[1]], r[4], 1, disc, [page]]
        if not placed:
            no_place[k] += 1

    out = {k: sorted(v.values(), key=lambda row: (row[4], row[1], row[0])) for k, v in layers.items()}
    write(DATA / 'map' / 'services.json', {'source': WIKI, 'license': 'GFDL-1.3', 'pts': out})
    # licença e crédito ao lado dos dados (a mesma GFDL 1.3 das pastas craft/ e vend/)
    lic = DATA / 'craft' / 'LICENSE-GFDL-1.3.txt'
    if lic.exists():
        (DATA / 'map' / 'LICENSE-GFDL-1.3.txt').write_bytes(lic.read_bytes())
    (DATA / 'map' / 'README-services.txt').write_text(
        'services.json: camadas de serviços do Mapa interativo / service layers of the Interactive map.\n\n'
        'Masmorras, fractais e raides: API oficial do Guild Wars 2 (pontos "unlock" de continents/.../maps).\n'
        'Bancadas, banco, Trading Post, reparo, registro de guilda, treinadores e Mystic Forge: derivados da\n'
        'Guild Wars 2 Wiki (https://wiki.guildwars2.com), por seus colaboradores, sob a GNU Free Documentation\n'
        'License 1.3 (veja LICENSE-GFDL-1.3.txt). Só campos estruturados ("Has service", "Located in", "Has sector id",\n'
        '"Has map id"); cada ponto guarda as páginas de origem, com link no site. Nenhum texto nem imagem da wiki foi\n'
        'copiado. Posição desses pontos: centro da área (setor) da API oficial, aproximada.\n'
        'Nomes, ícones e dados do jogo pertencem à ArenaNet/NCSOFT.\n', encoding='utf-8')
    stats = {k: [len(v), sum(r[6] for r in v)] for k, v in out.items()}
    print('    pontos (total, aproximados):', stats)
    print('    NPCs da wiki sem lugar no mapa interativo:', dict(no_place))
    return {'map_services': sum(len(v) for v in out.values())}


if __name__ == '__main__':
    print(build_map_services())
