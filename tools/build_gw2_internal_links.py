"""Links internos para as fontes dos baús e recompensas dos eventos (nada de link de conteúdo para outros sites).

Lê só os dados que o site já tem (nenhum texto novo da wiki): os baús (assets/data/chest, GFDL 1.3), os itens
(assets/data/items, API oficial), as conquistas (assets/data/ach), a agenda dos eventos (assets/data/events.json),
o mapa (assets/data/map/points.json), a história (assets/data/extra/pve) e acha, para cada "página de origem" de um
baú (o evento, o mapa, o baú, a missão...), a página do NOSSO site que mostra aquilo:

  item / baú     -> #itens?item=<id>
  evento         -> #eventos?g=<grupo>      (agenda dos metas e world bosses)
  mapa           -> #mapas?m=<id>
  missão         -> #historia?tab=story&q=<nome>
  raid / chefe   -> #historia?tab=raids
  conquista      -> #conquistas?cat=<cat>&a=<id>
  coração, ponto de interesse ou waypoint -> #mapas?q=<nome> (a busca do mapa acha)

O que não tem página nossa (ex.: o nome de um monstro) fica sem link; os lugares de onde vem continuam com
"Ver no mapa". Itens citados pelos baús que faltarem no índice de itens são conferidos na API oficial (/v2/items).

Saída: assets/data/chest/src.json
  {"src": {página: endereço}, "ev": {evento da agenda: [[id do baú, nome, ícone, raridade], ...]}}
Uso: python tools/build_gw2_internal_links.py
"""
import glob
import hashlib
import json
import re
import unicodedata
import urllib.request

from build_gw2_data import CACHE, DATA, FRESH, UA, get_many, write

RAR = ['Junk', 'Basic', 'Fine', 'Masterwork', 'Rare', 'Exotic', 'Ascended', 'Legendary']


def norm(s: str) -> str:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = s.replace('’', "'")
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def bases(page: str):
    """Variações do nome de uma página: inteira, sem a subpágina (/historical) e sem o parêntese final."""
    out = [page]
    p = page.split('/')[0]
    out.append(p)
    out.append(re.sub(r'\s*\([^)]*\)\s*$', '', p))
    seen = []
    for x in out:
        n = norm(x)
        if n and n not in seen:
            seen.append(n)
    return seen


def get_v1(path: str):
    """API oficial v1 (só para event_details), com o mesmo cache dos outros scripts."""
    url = 'https://api.guildwars2.com/v1/' + path
    f = CACHE / f'{hashlib.sha1(url.encode()).hexdigest()[:20]}.json'
    if f.exists() and not FRESH:
        return json.loads(f.read_text(encoding='utf-8'))
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = json.loads(r.read().decode('utf-8'))
    CACHE.mkdir(exist_ok=True)
    f.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    return data


def load(path):
    return json.load(open(DATA / path, encoding='utf-8'))


def main() -> None:
    # --- baús: páginas de origem, página de cada baú e quem dá o quê
    parts = {}
    for f in sorted(glob.glob(str(DATA / 'chest' / 'p*.json'))):
        parts[f] = json.load(open(f, encoding='utf-8'))
    pages = {}                 # página -> {tipos}
    page_item = {}             # página do baú -> id do item
    ev_items = {}              # nome do evento (normalizado) -> [ids]
    chest_names = {}           # id -> [nome, ícone, raridade]
    cited = set()
    for part in parts.values():
        for iid, row in (part.get('items') or {}).items():
            chest_names[int(iid)] = row
        for k, e in part.items():
            if k in ('items', 'maps'):
                continue
            cid = int(k)
            cited.add(cid)
            for lst in ('c', 'i'):
                cited.update(int(x[0]) for x in e.get(lst, []))
            if e.get('p'):
                page_item.setdefault(norm(e['p']), cid)
            for s in e.get('s', []):
                pages.setdefault(s[1], set()).add(s[0])
                if s[0] == 'event':
                    for b in bases(s[1]):
                        ev_items.setdefault(b, [])
                        if cid not in ev_items[b]:
                            ev_items[b].append(cid)

    # --- itens do site (todos os da API)
    idx = load('items/index.json')
    rar_names = idx.get('rar', [])
    item_by_name = {}
    item_row = {}
    for r in idx['r']:
        item_row[r[0]] = r
        item_by_name.setdefault(norm(r[1]), r[0])
    missing = sorted(i for i in cited if i not in item_row)
    found_api = get_many('items', missing) if missing else {}
    for iid, it in found_api.items():
        item_by_name.setdefault(norm(it.get('name', '')), int(iid))

    # --- agenda de eventos
    evd = load('events.json')
    ev_group = {}
    for g in evd['groups']:
        if g.get('kind') == 'cycle':
            continue
        for s in g['segs'].values():
            for b in bases(s['name']):
                ev_group.setdefault(b, g['id'])

    # --- mapa: mapas, corações, pontos de interesse e waypoints
    pts = load('map/points.json')
    map_by_name = {norm(m[1]): m[0] for m in pts['maps']}
    try:
        for m in load('maps.json') if isinstance(load('maps.json'), list) else load('maps.json').get('maps', []):
            if isinstance(m, dict) and m.get('name') and m.get('id'):
                map_by_name.setdefault(norm(m['name']), m['id'])
    except Exception:  # formato diferente: fica só com os mapas do points.json
        pass
    on_map = set()
    for key in ('heart', 'poi', 'wp'):
        for p in pts.get(key, []):
            if len(p) > 2 and isinstance(p[2], str):
                on_map.add(norm(p[2]))
    names_on_map = {}
    for key in ('heart', 'poi', 'wp'):
        for p in pts.get(key, []):
            if len(p) > 2 and isinstance(p[2], str):
                names_on_map.setdefault(norm(p[2]), p[2])

    # --- eventos dinâmicos fora da agenda: nome e posição da API oficial (v1/event_details, a única que tem os
    #     eventos com o lugar); a posição vira coordenada do continente com o map_rect/continent_rect de /v2/maps
    ev_spot = {}
    try:
        evs = get_v1('event_details.json').get('events', {})
        mids = {v['map_id'] for v in evs.values() if v.get('map_id')}
        mp = get_many('maps', mids)
        for v in evs.values():
            m = mp.get(v.get('map_id')) or mp.get(str(v.get('map_id')))
            c = (v.get('location') or {}).get('center')
            if not m or not c or m.get('continent_id') != 1:
                continue
            (mx0, my0), (mx1, my1) = m['map_rect']
            (cx0, cy0), (cx1, cy1) = m['continent_rect']
            if mx1 == mx0 or my1 == my0:
                continue
            x = round(cx0 + (c[0] - mx0) / (mx1 - mx0) * (cx1 - cx0))
            y = round(cy0 + (my1 - c[1]) / (my1 - my0) * (cy1 - cy0))
            for b in bases(v['name']):
                ev_spot.setdefault(b, (x, y, v['map_id'], v['name']))
    except Exception as err:  # sem rede: segue sem as posições
        print('aviso: eventos v1 indisponíveis:', err)

    # --- história: missões e capítulos; raids e chefes
    quests = {norm(q['name']): q['name'] for q in load('extra/pve/quests.json') if q.get('name')}
    try:
        st = load('extra/pve/stories.json')
        for s in (st if isinstance(st, list) else []):
            if isinstance(s, dict) and s.get('name'):
                quests.setdefault(norm(s['name']), s['name'])
    except FileNotFoundError:
        pass
    raid_bosses = set()
    for r in load('extra/pve/raids.json'):
        for w in r.get('wings', []):
            raid_bosses.add(norm(w['id'].replace('_', ' ')))
            for e in w.get('events', []):
                raid_bosses.add(norm(e['id'].replace('_', ' ')))

    # --- conquistas
    ach_by_name = {}
    for f in glob.glob(str(DATA / 'ach' / '*.json')):
        if f.endswith('index.json'):
            continue
        c = json.load(open(f, encoding='utf-8'))
        for a in c.get('a', []):
            ach_by_name.setdefault(norm(a['name']), (c['id'], a['id']))

    def resolve(page: str, kinds: set) -> str:
        bs = bases(page)
        for b in bs:
            if b in page_item:
                return f'#itens?item={page_item[b]}'
        if kinds & {'event', 'heart', 'adventure'} or True:
            for b in bs:
                if b in ev_group:
                    return f'#eventos?g={ev_group[b]}'
        if kinds & {'event', 'adventure', 'heart'}:
            for b in bs:
                if b in ev_spot:
                    x, y, mid, name = ev_spot[b]
                    return f'#mapas?at={x},{y}&m={mid}&t={name}'
        for b in bs:
            if b in map_by_name:
                return f'#mapas?m={map_by_name[b]}'
        if 'story' in kinds:
            for b in bs:
                if b in quests:
                    return f'#historia?tab=story&q={quests[b]}'
        for b in bs:
            if b in raid_bosses:
                return '#historia?tab=raids'
        for b in bs:
            if b in ach_by_name:
                cat, aid = ach_by_name[b]
                return f'#conquistas?cat={cat}&a={aid}'
        for b in bs:
            if b in item_by_name and kinds & {'gather', 'drop', 'reward', 'location'}:
                return f'#itens?item={item_by_name[b]}'
        for b in bs:
            if b in names_on_map:
                return f'#mapas?q={names_on_map[b]}'
        for b in bs:
            if b in quests:
                return f'#historia?tab=story&q={quests[b]}'
        return ''

    src = {}
    by_kind = {}
    for page, kinds in sorted(pages.items()):
        href = resolve(page, kinds)
        if href:
            src[page] = href
        k = sorted(kinds)[0]
        ok, tot = by_kind.get(k, (0, 0))
        by_kind[k] = (ok + (1 if href else 0), tot + 1)

    # recompensas dos eventos da agenda: baús que saem de cada evento (pelo nome do evento)
    ev_out = {}
    for g in evd['groups']:
        if g.get('kind') == 'cycle':
            continue
        for s in g['segs'].values():
            ids = []
            for b in bases(s['name']):
                for cid in ev_items.get(b, []):
                    if cid not in ids:
                        ids.append(cid)
            rows = []
            seen_names = set()
            for cid in ids:
                r = item_row.get(cid)
                nm, ic, ra = (chest_names.get(cid) or [None, '', ''])[:3]
                if r:
                    nm = r[1]
                    ra = rar_names[r[3]] if isinstance(r[3], int) and r[3] < len(rar_names) else ra
                if nm and nm not in seen_names:   # um de cada nome (há várias "Bag of Rare Gear")
                    seen_names.add(nm)
                    rows.append([cid, nm, ic or '', ra or ''])
            # baús primeiro (o "Hero's Choice Chest" e companhia), depois sacolas e o resto; no máximo 8
            rows.sort(key=lambda x: (0 if 'chest' in x[1].lower() else 1 if 'bag' in x[1].lower() else 2, x[1]))
            rows = rows[:8]
            if rows:
                ev_out[s['name']] = rows

    write(DATA / 'chest' / 'src.json', {'src': src, 'ev': ev_out})
    total = len(pages)
    print(f'páginas de origem: {total}, com página nossa: {len(src)}')
    for k, (ok, tot) in sorted(by_kind.items()):
        print(f'  {k}: {ok}/{tot}')
    print(f'eventos da agenda com baús ligados: {len(ev_out)}')
    print(f'itens citados pelos baús: {len(cited)}, fora do índice de itens: {len(missing)}, achados na API: {len(found_api)}')


if __name__ == '__main__':
    main()
