"""Baús e containers: o que vem dentro e onde se consegue cada um (aba Itens e Crafting).

A API oficial não lista o conteúdo dos containers nem de onde eles saem. Por isso os dados vêm da Guild Wars 2 Wiki
(https://wiki.guildwars2.com), pela API do Semantic MediaWiki, sob a GNU Free Documentation License 1.3 (GFDL).
Só campos estruturados (subobjetos), nunca texto corrido nem imagens:
  - "Container item":  Contained in, Contains item (+ Has game id), Has contained item quantity/chance
  - "Dropped item":    Dropped by, Drops item, Has dropped item id/chance, Located in, Is dropped during event
  - "Rewarded item":   Rewarded by (+ Has context, Located in), Rewards item, Has rewarded item id/quantity/chance
  - "Gathered item":   Gathered from, Gathered item
Cada fonte guarda a página de origem (link no site). Pedidos devagar e com cache (wiki_get de build_gw2_craft.py).
O lugar (área) vira ponto do mapa interativo pelo mesmo caminho dos comerciantes e das camadas de serviço
(make_resolver: centro do setor da API, posição aproximada, e o waypoint mais perto). NUNCA lê a pasta do jogo.

Saída (assets/data/chest/), dividida em partes por faixa de ids (até ~110 KB cada), para não baixar MBs de uma vez:
  index.json   {parts: [[primeiro id, nome da parte], ...] em ordem, n: {containers, comLugar, materiais}}
  ids.json     {ids: [containers com conteúdo ou origem]}  (filtro "Baús e containers" da aba Itens)
  <parte>.json {id: {c: [[item, qtd, chance], ...]  conteúdo (só baús),
                     ct: total do conteúdo (quando cortado),
                     s:  [[tipo, página, [[área, mapa, x, y, waypoint], ...]], ...]  de onde vem (só baús),
                     i:  [[baú, qtd, chance], ...]  "Sai de" (baús que dão este item),
                     it: total de "i" (quando cortado),
                     p:  página do baú na wiki},
                items: {id: [nome, ícone, raridade]},  maps: {mapa: [nome, índice em map/points.json ou -1]}}
  tipo: drop | event | story | adventure | location | npc | heart | object | item | gather | reward
  chance: Guaranteed | Chance | Choice | Rare | ... (texto da wiki, traduzido no site)

Uso: python tools/build_gw2_chests.py   (também roda dentro de build_gw2_pages.py build_all, depois dos comerciantes)
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import DATA, clean, write  # noqa: E402
from build_gw2_craft import WIKI, ask, ask_split, item_mini, load_items, num  # noqa: E402
from build_gw2_vendors import api_maps, area_pages, make_resolver, page_of, texts  # noqa: E402

OUT = DATA / 'chest'
MAX_C = 80      # itens do conteúdo por baú
MAX_I = 40      # baús por item em "Sai de"
MAX_S = 30      # fontes por baú
MAX_LOC = 6     # lugares por fonte
CTX = {'Story': 'story', 'Event': 'event', 'Adventure': 'adventure', 'Location': 'location', 'NPC': 'npc',
       'Renown heart': 'heart', 'Object': 'object', 'Item': 'item'}
CHANCE_ORDER = {'Guaranteed': 0, 'Choice': 1, 'Chance': 2, 'Uncommon': 3, 'Rare': 4}


def first(p: dict, key: str):
    v = p.get(key) or []
    return v[0] if v else None


def ids_of(p: dict, key: str) -> list[int]:
    out = []
    for x in p.get(key) or []:
        try:
            out.append(int(float(x)))
        except (TypeError, ValueError):
            pass
    return out


def build_chests() -> dict:
    print('Baús e containers (wiki GFDL 1.3 + API oficial)...')
    all_items = load_items()
    api_ids = set(all_items)
    # nome único da API -> id (para as páginas da wiki sem "Has game id")
    by_name = defaultdict(list)
    for i, it in all_items.items():
        by_name[clean(it.get('name')).lower()].append(i)

    # ---------------------------------------------------------------- 1) páginas de containers -> ids
    print('  containers da wiki...')
    cont_page = defaultdict(list)
    for subject, r in ask_split('[[Has item type::Container]]', 'Has canonical name', ['Has game id']):
        pg = page_of(subject)
        cont_page[pg] += [i for i in ids_of(r.get('printouts') or {}, 'Has game id') if i in api_ids]
    page_ids_cache = {}

    def page_ids(pg: str, hint: list[int] | None = None) -> list[int]:
        if hint:
            got = [i for i in hint if i in api_ids]
            if got:
                return got
        if pg in cont_page and cont_page[pg]:
            return cont_page[pg]
        if pg not in page_ids_cache:
            cands = by_name.get(pg.lower(), [])
            page_ids_cache[pg] = cands if len(cands) == 1 else []
        return page_ids_cache[pg]

    # ---------------------------------------------------------------- 2) conteúdo
    print('  conteúdo dos containers...')
    contents = defaultdict(dict)   # baú -> item -> [qtd, chance]
    pages = {}
    for subject, r in ask_split('[[Has context::Container item]]', 'Contained in',
                                ['Contained in', 'Contains item', 'Contains item.Has game id',
                                 'Has contained item quantity', 'Has contained item chance']):
        p = r.get('printouts') or {}
        box = texts(p, 'Contained in')
        item = texts(p, 'Contains item')
        if not box or not item:
            continue
        cids = page_ids(box[0])
        iids = page_ids(item[0], ids_of(p, 'Has game id'))
        if not cids or not iids:
            continue
        qty = num(first(p, 'Has contained item quantity') or 1) or 1
        ch = str(first(p, 'Has contained item chance') or '')
        for c in cids:
            pages[c] = box[0]
            for i in iids[:1]:
                contents[c].setdefault(i, [qty, ch])

    # ---------------------------------------------------------------- 3) de onde vem
    print('  de onde vem cada container...')
    sources = defaultdict(list)   # baú -> [(tipo, página, [áreas])]
    for subject, r in ask_split('[[Has context::Dropped item]][[Drops item.Has item type::Container]]', 'Dropped by',
                                ['Dropped by', 'Drops item', 'Has dropped item id', 'Located in', 'Is dropped during event']):
        p = r.get('printouts') or {}
        item = texts(p, 'Drops item')
        who = texts(p, 'Dropped by')
        if not item or not who:
            continue
        ev = texts(p, 'Is dropped during event')
        for c in page_ids(item[0], ids_of(p, 'Has dropped item id')):
            pages.setdefault(c, item[0])
            if ev:
                sources[c] += [('event', e, []) for e in ev]
            sources[c].append(('drop', who[0], texts(p, 'Located in')))
    for subject, r in ask('[[Has context::Rewarded item]][[Rewards item.Has item type::Container]]',
                          ['Rewarded by', 'Rewards item', 'Has rewarded item id']):
        p = r.get('printouts') or {}
        item = texts(p, 'Rewards item')
        who = texts(p, 'Rewarded by')
        if not item or not who:
            continue
        # o tipo (evento, história...) e o lugar vêm da página de origem, logo abaixo
        for c in page_ids(item[0], ids_of(p, 'Has rewarded item id')):
            pages.setdefault(c, item[0])
            sources[c].append(('reward', who[0], []))
    # tipo e lugar das páginas que dão recompensa (evento, história, aventura, coração...)
    from build_gw2_vendors import ask_pages  # noqa: E402
    givers = {pg for lst in sources.values() for k, pg, _ in lst if k in ('reward', 'event')}
    gp = ask_pages(sorted(givers), ['Has context', 'Located in'])
    for c, lst in sources.items():
        fixed = []
        for k, pg, areas in lst:
            if k in ('reward', 'event'):
                info = gp.get(pg) or {}
                ctx = str(first(info, 'Has context') or '')
                k = CTX.get(ctx, 'event' if k == 'event' else 'reward')
                areas = texts(info, 'Located in')
            fixed.append((k, pg, areas))
        sources[c] = fixed
    for subject, r in ask('[[Gathered item.Has item type::Container]]', ['Gathered from', 'Gathered item']):
        p = r.get('printouts') or {}
        item = texts(p, 'Gathered item')
        who = texts(p, 'Gathered from')
        if item and who:
            for c in page_ids(item[0]):
                pages.setdefault(c, item[0])
                sources[c].append(('gather', who[0], []))

    # ---------------------------------------------------------------- 4) lugares -> mapa interativo
    print('  lugares...')
    all_maps, sectors, wps = api_maps()
    pts = json.loads((DATA / 'map' / 'points.json').read_text(encoding='utf-8'))
    mi_of = {m[0]: i for i, m in enumerate(pts['maps'])}
    maps_by_name = defaultdict(list)
    for m in all_maps.values():
        maps_by_name[clean(m['name']).lower()].append(m['id'])
    areas = {a for lst in sources.values() for _, _, aa in lst for a in aa[:MAX_LOC]}
    apages, zpages = area_pages(areas)
    resolve = make_resolver({**zpages, **apages}, all_maps, sectors, wps, set(mi_of), maps_by_name)
    used_maps = {}

    def place(a):
        r = resolve(a)
        if not r:
            return [a, None, None, None, '']
        used_maps[r[1]] = [clean(all_maps[r[1]]['name']), mi_of.get(r[1], -1)]
        return r

    # ---------------------------------------------------------------- 5) montagem por partes
    ents = {}                 # id -> entrada (baú e/ou material)
    refs = defaultdict(set)   # id -> itens citados na entrada (nome/ícone vão junto na parte)
    inv = defaultdict(list)   # item -> [[baú, qtd, chance]]
    boxes = set(contents) | set(sources)
    with_place = 0
    for c in boxes:
        e = {}
        cl = sorted(contents.get(c, {}).items(), key=lambda kv: (CHANCE_ORDER.get(kv[1][1], 9), kv[0]))
        if cl:
            e['c'] = [[i, q, ch] for i, (q, ch) in cl[:MAX_C]]
            if len(cl) > MAX_C:
                e['ct'] = len(cl)
            for i, (q, ch) in cl:
                inv[i].append([c, q, ch])
        src, seen = [], set()
        for k, pg, aa in sources.get(c, []):
            if (k, pg) in seen:
                continue
            seen.add((k, pg))
            src.append([k, pg, [place(a) for a in aa[:MAX_LOC]]])
        if src:
            src.sort(key=lambda s: (not any(x[2] is not None for x in s[2]), s[0], s[1]))
            e['s'] = src[:MAX_S]
            if any(x[1] is not None for s in src for x in s[2]):
                with_place += 1
        e['p'] = pages.get(c, '')
        ents[c] = e
        refs[c].update(i for i, *_ in e.get('c', []))
    for i, lst in inv.items():
        lst.sort(key=lambda x: (CHANCE_ORDER.get(x[2], 9), x[0]))
        e = ents.setdefault(i, {})
        e['i'] = lst[:MAX_I]
        if len(lst) > MAX_I:
            e['it'] = len(lst)
        refs[i].update(b for b, *_ in lst[:MAX_I])
    # um container que sai de outro container aparece no "Sai de" dele (o baú de cima, com link)
    # partes por faixa de ids, cada uma com no máximo ~PART_MAX bytes (nada de baixar MBs de uma vez)
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.json'):
        old.unlink()
    PART_MAX = 110_000
    index_parts, cur, cur_size = [], [], 0

    def flush(chunk):
        if not chunk:
            return
        ids = set().union(*(refs[x] for x in chunk)) | set(chunk)
        mids = {pl[1] for x in chunk for s in ents[x].get('s', []) for pl in s[2] if pl[1] is not None}
        name = f'p{len(index_parts)}'
        write(OUT / f'{name}.json', {**{str(x): ents[x] for x in chunk},
                                     'items': {str(i): item_mini(all_items[i]) for i in sorted(ids) if i in all_items},
                                     'maps': {str(m): used_maps[m] for m in sorted(mids) if m in used_maps}})
        index_parts.append([chunk[0], name])

    for x in sorted(ents):
        size = len(json.dumps(ents[x], ensure_ascii=False)) + 70 * len(refs[x])
        if cur and cur_size + size > PART_MAX:
            flush(cur)
            cur, cur_size = [], 0
        cur.append(x)
        cur_size += size
    flush(cur)
    used = {x for x, e in ents.items() if 'i' in e}
    mats = sum(1 for i in used if all_items.get(i, {}).get('type') == 'CraftingMaterial')
    stats = {'containers': len(boxes), 'withContents': len(contents), 'withSource': len(sources), 'withPlace': with_place,
             'fromChest': len(used), 'materials': mats}
    write(OUT / 'index.json', {'parts': index_parts, 'n': stats})
    # lista dos baús com dados (filtro "Baús e containers" da aba Itens)
    write(OUT / 'ids.json', {'ids': sorted(boxes)})
    lic = DATA / 'craft' / 'LICENSE-GFDL-1.3.txt'
    if lic.exists():
        (OUT / 'LICENSE-GFDL-1.3.txt').write_bytes(lic.read_bytes())
    (OUT / 'README.txt').write_text(
        'Baús e containers: conteúdo e de onde vêm / Containers: contents and where they come from.\n\n'
        'Derivado da Guild Wars 2 Wiki (https://wiki.guildwars2.com), por seus colaboradores, sob a GNU Free\n'
        'Documentation License 1.3 (veja LICENSE-GFDL-1.3.txt). Só campos estruturados ("Contained in", "Contains item",\n'
        '"Dropped by", "Rewarded by", "Gathered from", "Located in"); cada baú e cada fonte guardam a página de origem,\n'
        'com link no site. Nenhum texto nem imagem da wiki foi copiado. Lugares: centro da área (setor) da API oficial,\n'
        'posição aproximada. Nomes, ícones e dados do jogo pertencem à ArenaNet/NCSOFT.\n', encoding='utf-8')
    print('    ', stats)
    return {'chests': len(boxes)}


if __name__ == '__main__':
    print(build_chests())
