"""Dados do Build Maker (#build-maker) -> assets/data/builds.json

Tudo da API oficial (api.guildwars2.com/v2):
- códigos do código de chat de build ([&DQ...]): código de cada profissão, paleta de habilidades
  (skills_by_palette, esquema 2019-12-19), código das lendas do Revenant e ids dos pets do Ranger;
- combinações de atributos (/v2/itemstats); o total aproximado usa uma tabela fixa do equipamento ascendido
  (buildmaker.js, ASC), porque a API usa ids de atributos diferentes em cada parte;
- runas, sigils, relíquias e infusões de atributo (/v2/items).
As habilidades e traits de cada profissão já estão em assets/data/prof/<id>.json (build_gw2_data.py).

    python tools/build_gw2_builds.py           (usa o cache de tools/.cache)
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import DATA, PROF_ORDER, clean, get, get_many, icon, write  # noqa: E402

SCHEMA_OLD = '2019-12-19T00:00:00.000Z'   # esquema com "code" e "skills_by_palette"
ATTRS = ['Power', 'Precision', 'Toughness', 'Vitality', 'CritDamage', 'ConditionDamage', 'Healing',
         'BoonDuration', 'ConditionDuration']


def effect_icons() -> dict:
    """Ícone de cada efeito (bênção, condição, controle, aura...) tirado dos "facts" das habilidades e traits
    em assets/data/prof/*.json (já vindos da API). O Build Maker mostra o resumo como ícones acesos/apagados."""
    import collections
    import json
    seen: dict = collections.defaultdict(collections.Counter)

    def walk(x):
        if isinstance(x, dict):
            for f in x.get('facts') or []:
                if f.get('k') in ('Buff', 'PrefixedBuff', 'Number', 'Time', 'Distance', 'NoData', 'Unblockable') and f.get('t') and f.get('i'):
                    seen[f['t']][f['i']] += 1
                elif f.get('k') == 'StunBreak' and f.get('i'):
                    seen['StunBreak'][f['i']] += 1
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    for p in sorted((DATA / 'prof').glob('*.json')):
        walk(json.loads(p.read_text(encoding='utf-8')))
    want = {'Aegis', 'Alacrity', 'Fury', 'Might', 'Protection', 'Quickness', 'Regeneration', 'Resistance', 'Resolution',
            'Stability', 'Swiftness', 'Vigor', 'Bleeding', 'Blinded', 'Burning', 'Chilled', 'Confusion', 'Crippled',
            'Immobile', 'Poisoned', 'Slow', 'Torment', 'Vulnerability', 'Weakness', 'Stun', 'Daze', 'Knockdown',
            'Knockback', 'Launch', 'Pull', 'Float', 'Sink', 'Fear', 'Taunt', 'Stealth', 'Superspeed', 'Distortion',
            'Evade', 'Unblockable', 'Barrier', 'StunBreak'}
    return {name: c.most_common(1)[0][0] for name, c in sorted(seen.items())
            if c and (name in want or name.endswith(' Aura'))}


WEAPON_TYPES = {'Axe': 'Axe', 'Dagger': 'Dagger', 'Mace': 'Mace', 'Pistol': 'Pistol', 'Scepter': 'Scepter',
                'Sword': 'Sword', 'Focus': 'Focus', 'Shield': 'Shield', 'Torch': 'Torch', 'Warhorn': 'Warhorn',
                'Greatsword': 'Greatsword', 'Hammer': 'Hammer', 'LongBow': 'Longbow', 'Rifle': 'Rifle',
                'ShortBow': 'Shortbow', 'Staff': 'Staff', 'Harpoon': 'Spear', 'Trident': 'Trident',
                'Speargun': 'Speargun'}


def weapon_icons(items: dict) -> dict:
    """Ícone do ITEM de cada tipo de arma (nome do tipo como no Build Maker -> {id, name, icon}).
    Usa as armas iniciais do jogo: o conjunto "Mighty <tipo>" de raridade Basic e nível 0, que tem todos os
    tipos (inclusive as aquáticas); se faltar algum, a arma Basic/Fine de menor nível e menor id."""
    best: dict = {}
    for it in items.values():
        if it.get('type') != 'Weapon' or it.get('rarity') not in ('Basic', 'Fine'):
            continue
        name = clean(it.get('name'))
        key = WEAPON_TYPES.get((it.get('details') or {}).get('type'))
        if not key or not name or not it.get('icon') or (it.get('level') or 0) > 5:
            continue
        rank = (0 if it['rarity'] == 'Basic' and name.startswith('Mighty ') else 1, it.get('level') or 0, it['id'])
        if key not in best or rank < best[key][0]:
            best[key] = (rank, {'id': it['id'], 'name': name, 'icon': icon(it.get('icon'))})
    return {k: best[k][1] for k in WEAPON_TYPES.values() if k in best}


def build_builds() -> dict:
    print('Build Maker...')
    out_prof = {}
    for pid in PROF_ORDER:
        p = get(f'professions/{pid}', SCHEMA_OLD)
        out_prof[pid] = {'code': p['code'], 'palette': {str(sid): pal for pal, sid in p.get('skills_by_palette', [])}}
    legends = get('legends?ids=all', SCHEMA_OLD)
    leg = {lg['id']: lg.get('code') for lg in legends}
    # Revenant: a paleta da API não traz as habilidades das lendas (vem com ids de outras habilidades), então o código
    # de chat leva só as lendas; no jogo cada lenda já tem as próprias habilidades
    out_prof['Revenant']['palette'] = {}
    pets = get('pets?ids=all')
    pets_out = [{'id': x['id'], 'name': clean(x['name']), 'icon': icon(x.get('icon'))} for x in sorted(pets, key=lambda x: x['name'])]

    # combinações de atributos: uma por nome (a de maiores multiplicadores, que é a do equipamento de nível 80)
    stats = get('itemstats?ids=all')
    best = {}
    for s in stats:
        at = [a for a in s.get('attributes', []) if a.get('attribute') in ATTRS]
        name = clean(s.get('name'))
        if not name or len(at) < 2:
            continue
        key = name
        score = (len(at), sum(a.get('multiplier', 0) for a in at))
        if key not in best or score > best[key][0]:
            best[key] = (score, {'id': s['id'], 'name': name,
                                 'a': [[a['attribute'], a.get('multiplier', 0), a.get('value', 0)] for a in at]})
    combos = sorted((v[1] for v in best.values()), key=lambda c: c['name'])

    all_ids = get('items')
    items = get_many('items', all_ids)
    runes, sigils, relics, infusions = [], [], [], {}
    foods, utils = {}, {}
    for it in items.values():
        d = it.get('details') or {}
        ty, rar, name = it.get('type'), it.get('rarity'), clean(it.get('name'))
        if not name:
            continue
        # comida e utilitário (pedra de afiar, óleo, cristal...) de nível 80: um por efeito (o de menor id)
        if ty == 'Consumable' and d.get('type') in ('Food', 'Utility') and it.get('level') == 80:
            desc = clean(d.get('description') or '')
            if desc and ('+' in desc or 'Gain ' in desc):
                bucket = foods if d['type'] == 'Food' else utils
                if desc not in bucket or it['id'] < bucket[desc]['id']:
                    bucket[desc] = {'id': it['id'], 'name': name, 'icon': icon(it.get('icon')), 'd': desc}
        if ty == 'UpgradeComponent' and rar == 'Exotic' and name.startswith('Superior '):
            row = {'id': it['id'], 'name': name, 'icon': icon(it.get('icon'))}
            if d.get('type') == 'Rune':
                row['b'] = [clean(b) for b in d.get('bonuses', [])]
                runes.append(row)
            elif d.get('type') == 'Sigil':
                row['d'] = clean((d.get('infix_upgrade') or {}).get('buff', {}).get('description') or it.get('description'))
                sigils.append(row)
        if ty == 'Relic' and rar in ('Exotic', 'Legendary') and name != 'Legendary Relic':   # "Legendary Relic" = espaço vazio
            relics.append({'id': it['id'], 'name': name, 'icon': icon(it.get('icon')),
                           'd': clean(it.get('description') or (d.get('infix_upgrade') or {}).get('buff', {}).get('description'))})
        # infusões de atributo (+5 num atributo): uma por atributo, a de menor id
        if ty == 'UpgradeComponent' and 'Infusion' in (d.get('infusion_upgrade_flags') or []):
            at = (d.get('infix_upgrade') or {}).get('attributes') or []
            at = [a for a in at if a.get('attribute') in ATTRS]
            if len(at) == 1 and at[0].get('modifier') == 5:
                k = at[0]['attribute']
                if k not in infusions or it['id'] < infusions[k]['id']:
                    infusions[k] = {'id': it['id'], 'name': name, 'icon': icon(it.get('icon')), 'attr': k, 'v': 5}
    # relíquias: uma por nome (a API tem cópias para o Arsenal Lendário)
    seen, relics_u = set(), []
    for r in sorted(relics, key=lambda r: (r['name'], r['id'])):
        if r['name'] not in seen:
            seen.add(r['name'])
            relics_u.append(r)
    # amuletos do PvP (no PvP o equipamento é só amuleto + runa + sigils)
    amulets = [{'id': a['id'], 'name': clean(a['name']), 'icon': icon(a.get('icon')),
                'a': {k: v for k, v in (a.get('attributes') or {}).items() if k in ATTRS}}
               for a in get('pvp/amulets?ids=all')]
    by_name = lambda rows: sorted(rows, key=lambda r: (r['name'], r['id']))   # noqa: E731
    out = {
        'effects': effect_icons(),
        'weapons': weapon_icons(items),
        'prof': out_prof, 'legends': leg, 'pets': pets_out, 'stats': combos,
        'runes': sorted(runes, key=lambda r: r['name']), 'sigils': sorted(sigils, key=lambda r: r['name']),
        'relics': relics_u, 'infusions': [infusions[a] for a in ATTRS if a in infusions],
        'food': by_name(foods.values()), 'util': by_name(utils.values()),
        'amulets': by_name([a for a in amulets if a['a']]),
    }
    write(DATA / 'builds.json', out)
    print(f'  {len(combos)} combinações de atributos, {len(out["runes"])} runas, {len(out["sigils"])} sigils, '
          f'{len(relics_u)} relíquias, {len(out["infusions"])} infusões, {len(pets_out)} pets, '
          f'{len(out["food"])} comidas, {len(out["util"])} utilitários, {len(out["amulets"])} amuletos de PvP')
    return {'build_stats': len(combos), 'runes': len(out['runes']), 'sigils': len(out['sigils']), 'relics': len(relics_u)}


if __name__ == '__main__':
    print(build_builds())
