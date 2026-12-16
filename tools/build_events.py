"""Gera assets/data/events.json: world bosses e metaeventos com horário fixo (página #eventos).

Os horários NÃO vêm da API do GW2 (ela só lista os ids dos world bosses). Eles ficam em
tools/event_schedule.json, uma agenda de um dia inteiro em minutos UTC, conferida com o horário
do jogo e com o timer público da comunidade. Formato de cada grupo:
    {"id", "cat", "name", "segs": {"n": [nome do evento, código do waypoint]}, "tl": [[início, duração, n], ...]}
  - início e duração em minutos a partir de 00:00 UTC; a agenda se repete todo dia igual.
  - o código do waypoint ([&B...]) colado no chat do jogo vira o link do ponto de teleporte.

Quando a ArenaNet mudar algum horário (ou lançar um mapa novo), edite tools/event_schedule.json e rode:
    python tools/build_events.py
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(__file__).resolve().parent / 'event_schedule.json'
OUT = ROOT / 'assets' / 'data' / 'events.json'

# categoria do grupo (chave usada no site) e ordem dos filtros
CATS = ['core', 'lw', 'hot', 'pof', 'ibs', 'eod', 'soto', 'jw', 'voe', 'public']
CAT_OF = {
    'Core Tyria': 'core', 'Living World Season 2': 'lw', 'Living World Season 3': 'lw', 'Living World Season 4': 'lw',
    'Heart of Thorns': 'hot', 'Path of Fire': 'pof', 'The Icebrood Saga': 'ibs', 'End of Dragons': 'eod',
    'Secrets of the Obscure': 'soto', 'Janthir Wilds': 'jw', 'Visions of Eternity': 'voe', 'Public Instances': 'public',
}

# mapa (zona) de cada grupo; None = o nome do trecho já é o mapa (Anomalia da Linha Ley)
ZONE = {
    'core-la': None, 'core-dn': '', 'lws2-dt': 'Dry Top', 'hot-vb': 'Verdant Brink', 'hot-ab': 'Auric Basin',
    'hot-td': 'Tangled Depths', 'hot-ds': "Dragon's Stand", 'lws3-ld': 'Lake Doric', 'pof-co': 'Crystal Oasis',
    'pof-dh': 'Desert Highlands', 'pof-er': 'Elon Riverlands', 'pof-td': 'The Desolation', 'pof-dv': 'Domain of Vabbi',
    'lws4-di': 'Domain of Istan', 'lws4-jb': 'Jahai Bluffs', 'lws4-tp': 'Thunderhead Peaks',
    'lws5-gv': 'Grothmar Valley', 'lws5-bm': 'Bjora Marches', 'eod-sp': 'Seitung Province',
    'eod-nkc': 'New Kaineng City', 'eod-ew': 'The Echovald Wilds', 'eod-de': "Dragon's End",
    'soto-sa': 'Skywatch Archipelago', 'soto-wt': "Wizard's Tower", 'soto-am': 'Amnytas', 'jw-js': 'Janthir Syntri',
    'jw-bn': 'Bava Nisos', 'voe-ss': 'Shipwreck Strand', 'voe-sw': 'Starlit Weald', 'voe-eg': "Eternity's Garden",
    'voe-lh': 'Leyspring Hollows', 'public-eotn': 'Eye of the North', 'public-con': 'Convergence',
}

# world bosses: mapa e nível do evento
BOSS = {
    'Svanir Shaman Chief': ('Wayfarer Foothills', 10), 'Fire Elemental': ('Metrica Province', 15),
    'Shadow Behemoth': ('Queensdale', 15), 'Great Jungle Wurm': ('Caledon Forest', 15),
    'Modniir Ulgoth': ('Harathi Hinterlands', 43), 'Admiral Taidha Covington': ('Bloodtide Coast', 50),
    'The Shatterer': ('Blazeridge Steppes', 50), 'Megadestroyer': ('Mount Maelstrom', 66),
    'Golem Mark II': ('Mount Maelstrom', 68), 'Claw of Jormag': ('Frostgorge Sound', 80),
    'Triple Trouble': ('Bloodtide Coast', 55), 'Tequatl the Sunless': ('Sparkfly Fen', 65),
    'Karka Queen': ('Southsun Cove', 80),
}

# nome do grupo em português (o resto fica como no jogo)
NAME_PT = {
    'core-wb': 'World bosses', 'core-hwb': 'World bosses difíceis', 'core-la': 'Anomalia da Linha Ley',
    'core-dn': 'Dia e noite em Tyria', 'public-eotn': 'Instâncias públicas (Eye of the North)',
    'public-con': 'Convergências',
}
NAME_EN = {'core-hwb': 'Hardcore world bosses', 'core-dn': 'Tyria day and night',
           'public-eotn': 'Public instances (Eye of the North)', 'public-con': 'Convergences'}

KIND = {'core-wb': 'boss', 'core-hwb': 'boss', 'core-dn': 'cycle'}


def main() -> None:
    groups = json.loads(SRC.read_text(encoding='utf-8'))
    out = []
    for g in groups:
        gid = g['id']
        segs = {}
        for k, (name, wp) in g['segs'].items():
            seg = {'name': name}
            if wp:
                seg['wp'] = wp
            if name in BOSS:
                seg['zone'], seg['level'] = BOSS[name]
            elif ZONE.get(gid, '') is None:
                seg['zone'] = name
            segs[k] = seg
        # confere a agenda: dentro do dia e sem sobreposição
        last = 0
        for start, dur, r in g['tl']:
            assert 0 <= start < 1440 and dur > 0, (gid, start)
            assert start >= last, f'{gid}: horários sobrepostos em {start}'
            assert str(r) in segs, f'{gid}: trecho {r} sem nome'
            last = start + dur
        out.append({
            'id': gid, 'cat': CAT_OF[g['cat']], 'kind': KIND.get(gid, 'meta'),
            'name_pt': NAME_PT.get(gid, g['name']), 'name_en': NAME_EN.get(gid, g['name']),
            'zone': ZONE.get(gid) or '', 'hard': gid == 'core-hwb', 'segs': segs, 'tl': g['tl'],
        })
    OUT.write_text(json.dumps({'cats': CATS, 'groups': out}, ensure_ascii=False, separators=(',', ':')),
                   encoding='utf-8', newline='\n')
    n = sum(len(g['tl']) for g in out)
    print(f'OK: {len(out)} grupos, {n} horários por dia -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
