"""Aba Comerciantes (#comerciantes): todos os mercadores do jogo, onde ficam e o que vendem.

Fontes:
- O que cada mercador vende (item, quantidade, preço e moeda): as mesmas ofertas da Guild Wars 2 Wiki que
  tools/build_gw2_craft.py já lê (Semantic MediaWiki, cache em tools/.cache/wiki), sob a GFDL 1.3.
- Função e lugar do mercador: só campos estruturados da wiki (propriedades "Has service" e "Located in" da página do
  mercador; "Has sector id", "Has map id" e "Located in" da página da área/zona), também sob a GFDL 1.3, com link
  para a página de origem no site. Nenhum texto corrido nem imagem da wiki é copiado.
- Posição no mapa, nome do mapa e região, e o waypoint mais perto: a API oficial (continents/.../maps/<id>, com os
  setores e waypoints; os mesmos pedidos de build_gw2_pages.build_maps, já no cache). A posição é o centro da área
  (setor) onde o mercador fica, não o ponto exato dele: a wiki não guarda coordenadas dos NPCs.

Saída (assets/data/vend/), em partes para a aba não baixar tudo de uma vez:
  index.json  {maps: {id: [nome, região, continente]}, cur: {moeda: [nome, ícone]}, svc: [funções],
               v: [[página, função, [[área, mapa, x, y, waypoint], ...], [moedas], ofertas, sem_local], ...]}
              x/y = pixel no zoom 7 do mapa interativo (só Tyria); waypoint = código de chat
  items.json  [[item, nome, [índices dos mercadores]], ...]   (só para a busca por item; baixado ao buscar)
  d/<n>.json  {índice: [[item, qtd, [[valor, moeda], ...], aba], ...], items: {id: [nome, ícone, raridade]}}
              n = índice // CHUNK

Chamado por tools/build_gw2_pages.py (build_all), depois do build_craft. Sozinho:
    python tools/build_gw2_vendors.py
"""
import json
import math
import sys
import time
import urllib.error
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import DATA, clean, get, get_many, icon, write  # noqa: E402
from build_gw2_craft import WIKI, fetch_vendors, load_items, make_converter, wiki_get  # noqa: E402

OUT = DATA / 'vend'
CHUNK = 40          # mercadores por arquivo de detalhe
BATCH = 15          # páginas por pedido à wiki (a wiki recusa consultas com mais de ~20 condições)
MAP_TYPES = ('Public', 'Center', 'RedHome', 'BlueHome', 'GreenHome', 'EdgeOfTheMists')   # os mesmos do mapa interativo (cache)


def base_name(v: str) -> str:
    return v.split('/')[0]


def page_of(fulltext: str) -> str:
    return fulltext.split('#')[0].replace('_', ' ')


def ask_pages(names: list[str], prints: list[str]) -> dict:
    """Propriedades de várias páginas de uma vez ([[A||B||C]]), em lotes; com cache e calma (wiki_get)."""
    out = {}
    names = sorted({n for n in names if n and not any(ch in n for ch in '[]|{}')})

    def run(part):
        q = '[[' + '||'.join(part) + ']]' + ''.join(f'|?{p}' for p in prints) + f'|limit={len(part) * 3}'
        j = wiki_get({'action': 'ask', 'query': q})
        if 'error' in j:            # consulta grande demais para a wiki: divide em duas
            if len(part) > 1:
                run(part[:len(part) // 2])
                run(part[len(part) // 2:])
            return
        res = (j.get('query') or {}).get('results') or {}
        for subject, r in (res.items() if isinstance(res, dict) else []):
            out[page_of(subject)] = r.get('printouts') or {}

    for i in range(0, len(names), BATCH):
        run(names[i:i + BATCH])
    return out


def texts(p: dict, key: str) -> list[str]:
    vals = []
    for x in p.get(key) or []:
        vals.append(page_of(x['fulltext']) if isinstance(x, dict) else str(x))
    return vals


def first_num(p: dict, key: str):
    for x in p.get(key) or []:
        try:
            return int(float(x))
        except (TypeError, ValueError):
            continue
    return None


# ------------------------------------------------------------------ API: setores e waypoints de cada mapa
def api_maps():
    """mapa -> info; setor -> (mapa, centro); waypoints por mapa. Os mesmos pedidos do mapa interativo (cache)."""
    all_maps = get_many('maps', get('maps'))
    whole = {}
    for cont in (1, 2):
        for region in get(f'continents/{cont}/floors/1').get('regions', {}).values():
            for mm in region.get('maps', {}).values():
                whole.setdefault(mm['id'], mm)
    sectors, wps = {}, defaultdict(dict)
    for info in all_maps.values():
        if info.get('type') not in MAP_TYPES or not info.get('region_id') or not info.get('continent_id'):
            continue
        # cada andar traz só parte dos setores e waypoints (ex.: District Promenade só nos andares 0 e 1 de
        # Divinity's Reach): junta todos
        floors = [whole[info['id']]] if info['id'] in whole else []
        for fl in dict.fromkeys([info.get('default_floor', 1), *info.get('floors', [])]):
            try:
                floors.append(get(f"continents/{info['continent_id']}/floors/{fl}/regions/{info['region_id']}/maps/{info['id']}"))
            except urllib.error.HTTPError:
                continue
        for m in floors:
            for s in (m.get('sectors') or {}).values():
                if s.get('coord'):
                    lst = sectors.setdefault(s['id'], [])
                    if not any(x[0] == info['id'] for x in lst):
                        lst.append((info['id'], [round(s['coord'][0]), round(s['coord'][1])]))
            for p in (m.get('points_of_interest') or {}).values():
                if p.get('type') == 'waypoint' and p.get('coord') and p.get('chat_link'):
                    wps[info['id']][p['chat_link']] = (p['coord'][0], p['coord'][1], p['chat_link'], clean(p.get('name')))
    return all_maps, sectors, {k: list(v.values()) for k, v in wps.items()}


def make_resolver(allp: dict, all_maps: dict, sectors: dict, wps: dict, on_map: set, maps_by_name: dict):
    """Área da wiki (página com "Has sector id"/"Has map id"/"Located in") -> [área, mapa, x, y, waypoint] ou None.
    x/y = centro do setor (só quando o mapa está no mapa interativo); waypoint = o mais perto do centro."""
    def map_of_zone(name: str):
        p = allp.get(name)
        mid = first_num(p, 'Has map id') if p else None
        if mid in all_maps:
            return mid
        ids = maps_by_name.get(name.lower(), [])
        return min(ids, key=lambda i: (i not in on_map, all_maps[i].get('type') != 'Public', i)) if ids else None

    def resolve(area: str):
        p = allp.get(area, {})
        mid = first_num(p, 'Has map id')
        sid = first_num(p, 'Has sector id')
        zone_maps = [map_of_zone(z) for z in texts(p, 'Located in')]
        if mid is None:
            mid = next((m for m in zone_maps if m), None)
        if mid is None:
            mid = map_of_zone(area)
        if mid is not None and mid not in all_maps:
            mid = None
        xy = None
        if sid in sectors:
            cands = sectors[sid]
            pick = next((c for c in cands if c[0] == mid), None) or next((c for c in cands if c[0] in on_map), None) or cands[0]
            if mid is None or pick[0] == mid or mid not in on_map:
                mid, xy = pick
        if mid is None:
            return None
        wp = ''
        if xy and wps.get(mid):
            wp = min(wps[mid], key=lambda w: math.hypot(w[0] - xy[0], w[1] - xy[1]))[2]
        elif wps.get(mid) and len(wps[mid]) == 1:
            wp = wps[mid][0][2]
        draw = xy if (xy and mid in on_map) else None
        return [area, mid, draw[0] if draw else None, draw[1] if draw else None, wp]
    return resolve


def area_pages(areas) -> dict:
    """Páginas das áreas (e, sem mapa, das zonas onde ficam) com os campos de lugar da wiki."""
    apages = ask_pages(sorted(areas), ['Has sector id', 'Has map id', 'Has location type', 'Located in'])
    parents = {z for a in apages.values() if first_num(a, 'Has map id') is None for z in texts(a, 'Located in')}
    zpages = ask_pages(sorted(parents - set(apages)), ['Has map id', 'Has location type', 'Located in'])
    return apages, zpages


def build_vendors() -> dict:
    print('Comerciantes (wiki GFDL 1.3 + API oficial)...')
    offers = fetch_vendors()
    all_items = load_items()
    cost_of, cur_out, unknown = make_converter(all_items)

    # ---------------------------------------------------------------- ofertas por mercador (nome da página sem a subpágina)
    by_vendor = defaultdict(list)
    seen = set()
    places_of = defaultdict(Counter)
    for gid, qty, cost, vend, places in offers:
        if gid not in all_items:
            continue
        base = base_name(vend)
        tab = vend[len(base) + 1:] if '/' in vend else ''
        ck = cost_of(cost)
        key = (base, gid, qty, json.dumps(ck), tab)
        for pl in places:
            places_of[base][pl] += 1
        if key in seen:
            continue
        seen.add(key)
        by_vendor[base].append([gid, qty, ck, tab])
    names = sorted(by_vendor, key=lambda s: s.lower())
    print(f'    {len(names)} mercadores, {sum(len(v) for v in by_vendor.values())} ofertas')

    # ---------------------------------------------------------------- wiki: função e lugar (campos estruturados)
    vpages = ask_pages(names, ['Has service', 'Located in', 'Has context'])
    areas = set()
    for n in names:
        areas.update(texts(vpages.get(n, {}), 'Located in'))
        areas.update(places_of[n])
    # áreas sem mapa: a zona onde ficam (Located in) traz o mapa
    apages, zpages = area_pages(areas)
    allp = {**zpages, **apages}
    print(f'    wiki: {len(vpages)} páginas de mercador, {len(apages)} áreas, {len(zpages)} zonas')

    # ---------------------------------------------------------------- API: mapa, centro do setor e waypoint mais perto
    all_maps, sectors, wps = api_maps()
    pts = json.loads((DATA / 'map' / 'points.json').read_text(encoding='utf-8'))
    on_map = {m[0] for m in pts['maps']}         # mapas que o mapa interativo desenha (Tyria)
    maps_by_name = defaultdict(list)
    for m in all_maps.values():
        maps_by_name[clean(m['name']).lower()].append(m['id'])

    resolve = make_resolver(allp, all_maps, sectors, wps, on_map, maps_by_name)

    # ---------------------------------------------------------------- montagem
    svc_list, used_maps = [], set()
    index_rows, item_vendors = [], defaultdict(set)
    detail = defaultdict(dict)
    with_loc = with_xy = 0
    for i, n in enumerate(names):
        vp = vpages.get(n, {})
        svc = (texts(vp, 'Has service') or [''])[0]
        if svc and svc not in svc_list:
            svc_list.append(svc)
        # lugares: os da página do mercador e os das ofertas (mais citados primeiro), sem repetir
        cand = list(dict.fromkeys(texts(vp, 'Located in') + [p for p, _ in places_of[n].most_common()]))
        locs, seen_loc = [], set()
        for a in cand:
            r = resolve(a)
            if not r:
                continue
            k = (r[1], r[2], r[3])
            if k in seen_loc:
                continue
            seen_loc.add(k)
            locs.append(r)
            used_maps.add(r[1])
            if len(locs) >= 8:
                break
        if locs:
            with_loc += 1
        if any(l[2] is not None for l in locs):
            with_xy += 1
        rows = sorted(by_vendor[n], key=lambda o: (o[3], clean(all_items[o[0]].get('name')).lower()))
        curs = sorted({c for o in rows for _, c in o[2]}, key=str)
        unplaced = [a for a in cand if not any(l[0] == a for l in locs)][:3]
        index_rows.append([n, svc_list.index(svc) if svc else -1, locs, curs, len(rows), unplaced])
        detail[i // CHUNK][str(i)] = rows
        for o in rows:
            item_vendors[o[0]].add(i)

    # moedas usadas (carteira e itens usados como moeda)
    cur_keys = Counter(c for r in index_rows for c in r[3])
    cur_idx = {}
    for k in cur_keys:
        if isinstance(k, int) and k in all_items:
            cur_idx[str(k)] = [clean(all_items[k].get('name')), icon(all_items[k].get('icon'))]
        elif isinstance(k, str) and k in cur_out:
            cur_idx[k] = cur_out[k]
    maps_out = {str(m): [clean(all_maps[m]['name']), clean(all_maps[m].get('region_name', '')), all_maps[m].get('continent_id', 1)]
                for m in sorted(used_maps)}

    OUT.mkdir(parents=True, exist_ok=True)
    for old in (OUT / 'd').glob('*.json') if (OUT / 'd').exists() else []:
        old.unlink()
    write(OUT / 'index.json', {'source': WIKI, 'license': 'GFDL-1.3', 'chunk': CHUNK, 'maps': maps_out, 'cur': cur_idx,
                               'svc': svc_list, 'v': index_rows})
    for k, rows in detail.items():
        need = {o[0] for rs in rows.values() for o in rs} | {c for rs in rows.values() for o in rs for _, c in o[2] if isinstance(c, int)}
        minis = {str(i): [clean(all_items[i].get('name')), icon(all_items[i].get('icon')), all_items[i].get('rarity', '')]
                 for i in sorted(need) if i in all_items}
        write(OUT / 'd' / f'{k}.json', {**rows, 'items': minis})
    write(OUT / 'items.json', sorted(([i, clean(all_items[i].get('name')), sorted(v)] for i, v in item_vendors.items()),
                                     key=lambda r: r[1].lower()))
    # licença e crédito ao lado dos dados (a mesma GFDL 1.3 da pasta craft/)
    lic = DATA / 'craft' / 'LICENSE-GFDL-1.3.txt'
    if lic.exists():
        (OUT / 'LICENSE-GFDL-1.3.txt').write_bytes(lic.read_bytes())
    (OUT / 'README.txt').write_text(
        'Dados da aba Comerciantes derivados da Guild Wars 2 Wiki (https://wiki.guildwars2.com), por seus colaboradores.\n'
        'Vendors tab data derived from the Guild Wars 2 Wiki (https://wiki.guildwars2.com), by its contributors.\n\n'
        'index.json, items.json e d/*.json: mercadores, o que vendem (item, quantidade, moeda e preço), função e área\n'
        f'(campos estruturados da wiki), lidos por tools/build_gw2_vendors.py em {time.strftime("%Y-%m-%d")}.\n'
        'Cada mercador aponta para a sua página de origem na wiki (link na ficha do site).\n'
        'Mapa, região, posição (centro do setor) e waypoint: API oficial do Guild Wars 2 (não estão sob a GFDL).\n\n'
        'Licença dos dados da wiki: GNU Free Documentation License 1.3 (veja LICENSE-GFDL-1.3.txt).\n'
        'Nenhum texto nem imagem da wiki foi copiado. Nomes, ícones e dados do jogo pertencem à ArenaNet/NCSOFT.\n'
        'O resto deste site: todos os direitos reservados (veja LICENSE na raiz).\n', encoding='utf-8')
    no_loc = len(names) - with_loc
    print(f'    {with_loc} com local ({with_xy} com ponto no mapa interativo), {no_loc} sem local; '
          f'{len(item_vendors)} itens; {len(detail)} partes de detalhe')
    return {'vendors': len(names), 'vendors_located': with_loc, 'vendors_on_map': with_xy, 'vendors_no_location': no_loc}


if __name__ == '__main__':
    print(build_vendors())
