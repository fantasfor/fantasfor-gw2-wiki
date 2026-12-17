"""Dados da aba Itens: todos os itens do jogo (API oficial /v2/items), divididos em partes.

Chamado por tools/build_gw2_pages.py (build_all). Usa o mesmo cache e as mesmas funções de build_gw2_data.py.

Saída (assets/data/items/):
  index.json      lista leve para a busca e a grade:
                  {types: [...], rar: [...], disc: [...], r: [[id, nome, tipo, raridade, nível, bits, disciplinas]]}
                  (sem ícone: 74 mil ícones pesariam mais de 700 KB; os cartões na tela pedem os ícones à API)
                  bits: 1 = vendável no Trading Post, 2 = Arsenal Lendário, 4 = tem receita, 8 = usado em receitas,
                        16 = feito na Mystic Forge, 32 = vendido por NPC (os dois da wiki: tools/build_gw2_craft.py)
                  disciplinas: máscara de bits na ordem de "disc" (0 = nenhuma)
  d/<id//1000>.json  ficha completa de cada item (descrição, atributos, defesa, dano, encaixes, bônus, vínculo...),
                  só baixada quando alguém abre o item.
  stats.json      nomes dos conjuntos de atributos (itemstats), para "escolha de atributos".
"""
import json
from collections import defaultdict

from build_gw2_data import DATA, get, get_many, clean, icon, write

OUT = DATA / 'items'
BUCKET = 1000

# vínculo e outras marcas que interessam a quem joga (o resto das flags fica de fora)
FLAGS = ['AccountBound', 'AccountBindOnUse', 'SoulbindOnAcquire', 'SoulBindOnUse', 'NoSell', 'NoSalvage', 'NoMysticForge',
         'Unique', 'NoUnderwater', 'HideSuffix', 'DeleteWarning', 'MonsterOnly']


def detail_row(it: dict, stat_names: dict) -> dict:
    d = it.get('details') or {}
    row = {'n': clean(it.get('name')), 'ic': icon(it.get('icon')), 'ty': it.get('type', ''), 'rar': it.get('rarity', ''),
           'lv': it.get('level', 0)}
    if d.get('type'):
        row['st'] = d['type']
    desc = clean(it.get('description'))
    if desc:
        row['desc'] = desc
    fl = [f for f in it.get('flags', []) if f in FLAGS]
    if fl:
        row['fl'] = fl
    if it.get('vendor_value'):
        row['vv'] = it['vendor_value']
    if it.get('chat_link'):
        row['chat'] = it['chat_link']
    if it.get('restrictions'):
        row['rs'] = it['restrictions']
    if d.get('weight_class'):
        row['wc'] = d['weight_class']
    if d.get('defense'):
        row['def'] = d['defense']
    if d.get('min_power'):
        row['pw'] = [d['min_power'], d.get('max_power')]
        if d.get('damage_type') and d['damage_type'] != 'Physical':
            row['dt'] = d['damage_type']
    inf = d.get('infix_upgrade') or {}
    if inf.get('attributes'):
        row['at'] = [[a['attribute'], a['modifier']] for a in inf['attributes']]
    if inf.get('id') and stat_names.get(inf['id']):
        row['sn'] = stat_names[inf['id']]
    buff = clean((inf.get('buff') or {}).get('description'))
    if buff:
        row['buff'] = buff
    if d.get('stat_choices'):
        row['sc'] = d['stat_choices']
    if d.get('infusion_slots'):
        row['inf'] = len(d['infusion_slots'])
    if d.get('suffix_item_id'):
        row['sfx'] = d['suffix_item_id']
    if d.get('bonuses'):
        row['bon'] = [clean(b) for b in d['bonuses']]
    if it.get('type') == 'Consumable':
        if d.get('description'):
            row['use'] = clean(d['description'])
        if d.get('duration_ms'):
            row['dur'] = d['duration_ms']
        if d.get('apply_count'):
            row['ac'] = d['apply_count']
    if it.get('type') == 'Bag' and d.get('size'):
        row['size'] = d['size']
    if it.get('type') == 'Gathering' and d.get('type'):
        row['st'] = d['type']
    if d.get('charges'):
        row['ch'] = d['charges']
    if it.get('type') == 'Container' and d.get('type'):
        row['st'] = d['type']
    return row


def build_items() -> dict:
    print('Itens (todos)...')
    ids = get('items')
    items = get_many('items', ids)
    stats = get('itemstats?ids=all')
    stat_names = {s['id']: clean(s.get('name')) for s in stats if s.get('name')}

    tp = set(get('commerce/prices'))
    armory = {a['id'] for a in get('legendaryarmory?ids=all')}
    # receitas: quem tem receita e quem é ingrediente (usa o mesmo arquivo da aba Receitas)
    crafted, used = set(), set()
    disc_names, disc_mask = [], defaultdict(int)
    rec_file = DATA / 'rec' / 'all.json'
    if rec_file.exists():
        rec = json.loads(rec_file.read_text(encoding='utf-8'))
        disc_names = rec['disc']
        for r in rec['r']:
            crafted.add(r[1])
            for d in r[4]:
                disc_mask[r[1]] |= 1 << d
            for ing in r[5]:
                if isinstance(ing[0], int):
                    used.add(ing[0])
    # Mystic Forge e mercadores (wiki): quem sai da Forja, quem é ingrediente dela e quem tem mercador
    forge_out, vend = set(), set()
    craft_dir = DATA / 'craft'
    if (craft_dir / 'forge.json').exists():
        for out, _n, ing, _page in json.loads((craft_dir / 'forge.json').read_text(encoding='utf-8'))['r']:
            forge_out.add(out)
            used.update(i[0] for i in ing)
    if (craft_dir / 'index.json').exists():
        vend = set(json.loads((craft_dir / 'index.json').read_text(encoding='utf-8')).get('vend', []))

    types, rars = [], []
    idx = lambda lst, v: lst.index(v) if v in lst else (lst.append(v) or len(lst) - 1)  # noqa: E731
    rows = []
    buckets = defaultdict(dict)
    for i, it in items.items():
        name = clean(it.get('name'))
        if not name:
            continue
        bits = ((1 if i in tp else 0) | (2 if i in armory else 0) | (4 if i in crafted else 0) | (8 if i in used else 0)
                | (16 if i in forge_out else 0) | (32 if i in vend else 0))
        rows.append([i, name, idx(types, it.get('type', '')), idx(rars, it.get('rarity', '')), it.get('level', 0), bits,
                     disc_mask.get(i, 0)])
        det = detail_row(it, stat_names)
        if bits:
            det['b'] = bits
        buckets[i // BUCKET][i] = det
    rows.sort(key=lambda r: (r[1].lower(), r[0]))
    write(OUT / 'index.json', {'types': types, 'rar': rars, 'disc': disc_names, 'bucket': BUCKET, 'r': rows})
    for b, data in buckets.items():
        write(OUT / 'd' / f'{b}.json', {str(k): v for k, v in sorted(data.items())})
    write(OUT / 'stats.json', {str(k): v for k, v in sorted(stat_names.items())})
    print(f'  {len(rows)} itens com nome ({len(items) - len(rows)} sem nome na API ficaram de fora), {len(buckets)} partes')
    return {'items': len(rows), 'item_parts': len(buckets)}


if __name__ == '__main__':
    print(build_items())
