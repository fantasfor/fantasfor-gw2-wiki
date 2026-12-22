"""Dados da aba Crafting que a API oficial não tem: receitas da Mystic Forge e mercadores (NPCs que vendem itens).

Fonte: a Guild Wars 2 Wiki oficial (https://wiki.guildwars2.com), pela API do Semantic MediaWiki (api.php?action=ask).
Só usamos DADOS (ids, quantidades, nome do mercador, moeda e preço), nunca textos nem imagens da wiki.

Licença: o conteúdo dos colaboradores da wiki está sob a GNU Free Documentation License 1.3 (GFDL). Por isso os
arquivos gerados aqui (assets/data/craft/forge.json e vendors.json) ficam sob a mesma GFDL 1.3, com o texto da
licença ao lado (assets/data/craft/LICENSE-GFDL-1.3.txt) e o crédito em assets/data/craft/README.txt, no rodapé do
site e na aba Crafting. Cada receita e cada mercador guarda a página de origem na wiki (link no site).
O resto do site continua com todos os direitos reservados (veja LICENSE).

Chamado por tools/build_gw2_pages.py (build_all), antes dos itens. Sozinho:
    python tools/build_gw2_craft.py            # usa o cache (tools/.cache/wiki)
    python tools/build_gw2_craft.py --fresh    # baixa da wiki de novo

Saída (assets/data/craft/):
  forge.json    {r: [[item, quantidade, [[ingrediente, qtd], ...], página na wiki], ...],
                 g: [mesmo formato; um ou mais ingredientes são o nome de um grupo, ex. "Exotic staff"],
                 items: {id: [nome, ícone, raridade]}}
  vendors.json  {v: {item: [[qtd, [[valor, moeda], ...], [mercadores], [lugares], total de mercadores], ...]},
                 cur: {moeda: [nome, ícone]}, items: {id: [nome, ícone, raridade]}}
                moeda = 'c<id>' (moeda da carteira, ex.: c1 = cobre, c23 = Spirit Shard) ou id de item (pago com itens)
  index.json    {forge: [itens feitos na Forja], vend: [itens vendidos por NPC], disc: {disciplina: [itens]}}
                (leve, para os filtros e o botão "Ver no Crafting" da aba Itens)
"""
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_gw2_data import CACHE, DATA, clean, get, get_many, icon, write  # noqa: E402

OUT = DATA / 'craft'
WIKI = 'https://wiki.guildwars2.com/'
WIKI_API = WIKI + 'api.php'
WIKI_CACHE = CACHE / 'wiki'
WIKI_UA = 'fantasfor-gw2-wiki-builder/1.0 (non-commercial fan site; data only, GFDL credited)'
FRESH = '--fresh' in sys.argv
PAGE = 200            # resultados por pedido
CAP = 4800            # acima disto a wiki pode cortar a lista: a busca é dividida em partes menores
PREFIXES = [chr(c) for c in range(ord('A'), ord('Z') + 1)] + [str(d) for d in range(10)] + ['"', "'", '(', '+', '[', '#', '.', '-', '&']
GFDL_URL = 'https://www.gnu.org/licenses/fdl-1.3.txt'


# ------------------------------------------------------------------ wiki (com cache e calma)
def wiki_get(params: dict) -> dict:
    url = WIKI_API + '?' + urllib.parse.urlencode({**params, 'format': 'json'})
    f = WIKI_CACHE / (hashlib.sha1(url.encode()).hexdigest()[:20] + '.json')
    # com --fresh a wiki só é lida de novo se a cópia tiver mais de 20 h (poupa a wiki quando o build roda duas vezes)
    if f.exists() and (not FRESH or time.time() - f.stat().st_mtime < 20 * 3600):
        return json.loads(f.read_text(encoding='utf-8'))
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': WIKI_UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read().decode('utf-8'))
            break
        except Exception as e:  # noqa: BLE001 (503 da wiki em buscas pesadas: espera e tenta de novo)
            print(f'  wiki: {e} — tentando de novo')
            time.sleep(5 + attempt * 5)
    else:
        raise SystemExit(f'Não consegui ler a wiki: {url}')
    WIKI_CACHE.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    time.sleep(0.6)
    return data


def ask(query: str, prints: list[str]) -> list[tuple[str, dict]]:
    out, off = [], 0
    while True:
        q = query + ''.join(f'|?{p}' for p in prints) + f'|limit={PAGE}|offset={off}'
        j = wiki_get({'action': 'ask', 'query': q})
        res = (j.get('query') or {}).get('results') or {}
        if isinstance(res, dict):
            out.extend(res.items())
        nxt = j.get('query-continue-offset')
        if not nxt or nxt <= off:
            return out
        off = nxt


def ask_split(cond: str, prop: str, prints: list[str], prefix: str = '') -> list[tuple[str, dict]]:
    """Busca grande dividida pelo começo do nome (A, B, ... e, se ainda for grande, Aa, Ab, ...)."""
    rows = []
    for p in ([prefix + c for c in PREFIXES] if not prefix else [prefix + c for c in 'abcdefghijklmnopqrstuvwxyz0123456789 \'-:(']):
        part = ask(f'{cond}[[{prop}::~{p}*]]', prints)
        if len(part) >= CAP and len(p) < 3:
            part = ask_split(cond, prop, prints, p)
        rows.extend(part)
    return rows


def num(v):
    try:
        f = float(str(v).replace(',', ''))
        return int(f) if f.is_integer() else f
    except ValueError:
        return None


def page_of(subject: str) -> str:
    return subject.split('#')[0]


# ------------------------------------------------------------------ Mystic Forge
def fetch_forge():
    print('  Mystic Forge (wiki)...')
    rows = ask('[[Has recipe source::Mystic forge]]', ['Has output game id', 'Has output quantity', 'Has ingredient with id'])
    recipes, generic, skipped = [], [], 0
    seen = set()
    for subject, r in rows:
        p = r['printouts']
        out = p.get('Has output game id') or []
        ings = p.get('Has ingredient with id') or []
        if not out or not ings:
            skipped += 1   # (na wiki, as trocas de atributo das infusões não têm item nem ingredientes nos dados)
            continue
        ing = []
        ok = True
        is_generic = False
        for rec in sorted(ings, key=lambda x: (x.get('Has ingredient index', {}).get('item') or [0])[0]):
            iid = (rec.get('Has ingredient id', {}).get('item') or [None])[0]
            qty = (rec.get('Has ingredient quantity', {}).get('item') or [None])[0]
            nm = ((rec.get('Has ingredient name', {}).get('item') or [{}])[0] or {}).get('fulltext')
            if iid is None and nm and qty is not None:
                # ingrediente "qualquer um do grupo" (ex.: Exotic staff, Charm): fica só o nome do grupo
                ing.append([re.sub(r'\s*\(ingredient\)$', '', nm), num(qty)])
                is_generic = True
                continue
            if iid is None or qty is None:
                ok = False
                break
            ing.append([int(iid), num(qty)])
        if not ok:
            skipped += 1
            continue
        n = (p.get('Has output quantity') or [1])[0]
        key = (int(out[0]), json.dumps(ing))
        if key in seen:
            continue
        seen.add(key)
        (generic if is_generic else recipes).append([int(out[0]), num(n) or 1, ing, page_of(subject)])
    recipes.sort(key=lambda x: (x[0], len(x[2])))
    generic.sort(key=lambda x: (x[0], len(x[2])))
    print(f'    {len(recipes)} receitas da Forja, mais {len(generic)} com ingrediente genérico '
          f'({skipped} sem ids nos dados da wiki ficaram de fora)')
    return recipes, generic


# ------------------------------------------------------------------ mercadores
def fetch_vendors():
    print('  Mercadores (wiki)...')
    rows = ask_split('[[Is historical::false]]', 'Sells item',
                     ['Sells item.Has game id', 'Sells item', 'Has vendor', 'Has item cost', 'Has item quantity', 'Located in'])
    offers = []
    for subject, r in rows:
        p = r['printouts']
        gid = p.get('Has game id') or []
        vend = [v['fulltext'] for v in p.get('Has vendor') or []]
        if not gid or not vend:
            continue
        cost = []
        for c in p.get('Has item cost') or []:
            val = (c.get('Has item value', {}).get('item') or [None])[0]
            cur = (c.get('Has item currency', {}).get('item') or [None])[0]
            if val is not None and cur:
                cost.append([num(val), cur])
        if not cost:
            continue
        qty = num((p.get('Has item quantity') or [1])[0]) or 1
        places = [x['fulltext'] for x in p.get('Located in') or []]
        offers.append((int(gid[0]), qty, cost, vend[0], places))
    print(f'    {len(offers)} ofertas de {len({o[0] for o in offers})} itens, {len({o[3] for o in offers})} mercadores')
    return offers


# ------------------------------------------------------------------ montagem
def item_mini(it: dict) -> list:
    return [clean(it.get('name')), icon(it.get('icon')), it.get('rarity', '')]


def load_items() -> dict:
    return get_many('items', get('items'))


def make_converter(all_items: dict):
    """Troca os nomes de moeda da wiki pelas chaves do site. Devolve (cost_of, cur_out, unknown).
    Usado aqui e em tools/build_gw2_vendors.py (aba Comerciantes)."""
    # moedas da carteira: nome -> 'c<id>'; "Coin" = cobre
    currencies = get('currencies?ids=all')
    cur_by_name = {c['name'].lower(): c for c in currencies}
    cur_by_name['coin'] = next((c for c in currencies if c['id'] == 1), None)
    by_name = defaultdict(list)
    for it in all_items.values():
        nm = clean(it.get('name')).lower()
        if nm:
            by_name[nm].append(it['id'])

    cur_out, unknown = {}, defaultdict(int)

    ALIAS = {'ectoplasm': 'glob of ectoplasm', 'bloodstone dust': 'pile of bloodstone dust'}

    def variants(low: str):
        """o nome como a wiki escreve e as formas que a API usa: plural/singular, "+7 Agony Infusion", sem "(...)"""
        base = re.sub(r'\s*\([^)]*\)$', '', low).strip()
        out = [low, base, ALIAS.get(base, base)]
        for w in (base,):
            words = w.split(' ')
            out += [w.rstrip('s'), w + 's']
            for i, x in enumerate(words):   # plural/singular de cada palavra ("tale of..." -> "tales of...")
                for y in (x + 's', x[:-1] if x.endswith('s') else None):
                    if y:
                        out.append(' '.join(words[:i] + [y] + words[i + 1:]))
            if re.match(r'^\d+ ', w):
                out.append('+' + w)
        return out

    def cur_key(name: str):
        low = name.lower()
        for v in variants(low):
            c = cur_by_name.get(v)
            if c:
                k = f'c{c["id"]}'
                cur_out[k] = [c['name'], icon(c.get('icon'))]
                return k
        for v in variants(low):
            ids = by_name.get(v)
            if ids:
                return min(ids)
        unknown[name] += 1
        return name   # sem correspondência: fica o nome (o site mostra o texto)

    def cost_of(cost):
        """[[valor, moeda]] com as moedas já trocadas; "Gold" vira cobre (1 ouro = 10000) e os cobres se somam"""
        out = []
        for v, c in cost:
            if c.lower() == 'gold' and isinstance(v, (int, float)):
                v, k = int(round(v * 10000)), 'c1'
                cur_out.setdefault('c1', [cur_by_name['coin']['name'], icon(cur_by_name['coin'].get('icon'))])
            else:
                k = cur_key(c)
            same = next((x for x in out if x[1] == k and isinstance(x[0], (int, float))), None)
            if same and isinstance(v, (int, float)):
                same[0] += v
            else:
                out.append([v, k])
        return out

    return cost_of, cur_out, unknown


def build_craft() -> dict:
    print('Crafting (Mystic Forge e mercadores da wiki, GFDL 1.3)...')
    OUT.mkdir(parents=True, exist_ok=True)
    forge, generic = fetch_forge()
    offers = fetch_vendors()
    all_items = load_items()
    cost_of, cur_out, unknown = make_converter(all_items)

    # ofertas iguais (mesmo item, quantidade e preço) viram uma linha com a lista de mercadores
    group = {}
    for gid, qty, cost, vend, places in offers:
        ck = cost_of(cost)
        key = (gid, qty, json.dumps(ck))
        g = group.setdefault(key, [qty, ck, [], [], 0])
        if vend not in g[2]:
            g[4] += 1
            if len(g[2]) < 6:
                g[2].append(vend)
                for pl in places[:1]:
                    if pl not in g[3] and len(g[3]) < 6:
                        g[3].append(pl)
    vend = defaultdict(list)
    for (gid, _, _), g in group.items():
        vend[gid].append(g)
    for gid in vend:
        vend[gid].sort(key=lambda g: (-g[4], len(g[1])))

    need = {r[0] for r in forge + generic} | {i[0] for r in forge + generic for i in r[2]} | set(vend)
    need |= {c[1] for gs in vend.values() for g in gs for c in g[1] if isinstance(c[1], int)}
    minis = {i: item_mini(all_items[i]) for i in need if i in all_items}
    ok_ing = lambda i: i[0] in all_items or isinstance(i[0], str)  # noqa: E731
    forge = [r for r in forge if r[0] in all_items and all(i[0] in all_items for i in r[2])]
    generic = [r for r in generic if r[0] in all_items and all(ok_ing(i) for i in r[2])]
    used_ids = {r[0] for r in forge + generic} | {i[0] for r in forge + generic for i in r[2]}

    # r: receitas com todos os ids (entram na árvore do Crafting); g: receitas com um ingrediente genérico, em que o
    # ingrediente é o nome do grupo (texto) em vez do id (só aparecem na lista da aba Mystic Forge)
    write(OUT / 'forge.json', {'source': WIKI, 'license': 'GFDL-1.3', 'r': forge, 'g': generic,
                               'items': {str(k): v for k, v in sorted(minis.items()) if k in used_ids}})
    write(OUT / 'vendors.json', {'source': WIKI, 'license': 'GFDL-1.3', 'v': {str(k): v for k, v in sorted(vend.items()) if k in all_items},
                                 'cur': cur_out, 'items': {str(k): v for k, v in sorted(minis.items())}})

    # índice leve para a aba Itens: o que sai da Forja, o que tem mercador e o que cada disciplina fabrica
    disc = defaultdict(set)
    rec_file = DATA / 'rec' / 'all.json'
    if rec_file.exists():
        rec = json.loads(rec_file.read_text(encoding='utf-8'))
        for r in rec['r']:
            for d in r[4]:
                disc[rec['disc'][d]].add(r[1])
    write(OUT / 'index.json', {'forge': sorted({r[0] for r in forge}), 'vend': sorted(int(k) for k in vend if k in all_items),
                               'disc': {d: sorted(v) for d, v in sorted(disc.items())}})

    # licença e crédito ao lado dos dados
    lic = OUT / 'LICENSE-GFDL-1.3.txt'
    if not lic.exists() or FRESH:
        req = urllib.request.Request(GFDL_URL, headers={'User-Agent': WIKI_UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            lic.write_bytes(r.read())
    (OUT / 'README.txt').write_text(
        'Dados de crafting derivados da Guild Wars 2 Wiki (https://wiki.guildwars2.com), por seus colaboradores.\n'
        'Crafting data derived from the Guild Wars 2 Wiki (https://wiki.guildwars2.com), by its contributors.\n\n'
        'forge.json e vendors.json: receitas da Mystic Forge e mercadores (ids, quantidades, mercador, moeda e preço),\n'
        f'lidos pela API da wiki (Semantic MediaWiki) por tools/build_gw2_craft.py em {time.strftime("%Y-%m-%d")}.\n'
        'Cada receita/oferta guarda a página de origem na wiki.\n\n'
        'Licença destes dois arquivos: GNU Free Documentation License 1.3 (veja LICENSE-GFDL-1.3.txt),\n'
        'a mesma do conteúdo dos colaboradores da wiki. Nenhum texto nem imagem da wiki foi copiado.\n'
        'Nomes, ícones e dados do jogo pertencem à ArenaNet/NCSOFT e não estão sob a GFDL.\n'
        'O resto deste site: todos os direitos reservados (veja LICENSE na raiz).\n', encoding='utf-8')

    if unknown:
        top = sorted(unknown.items(), key=lambda x: -x[1])[:15]
        print('    moedas sem correspondência (mostradas como texto):', ', '.join(f'{k} ({v})' for k, v in top))
    print(f'    {len(forge)} receitas da Forja (+{len(generic)} com ingrediente genérico), {len(vend)} itens com mercador')
    # 'forge' = todas as receitas listadas na página Mystic Forge (completas + com ingrediente 'qualquer')
    return {'forge': len(forge) + len(generic), 'forge_complete': len(forge), 'forge_generic': len(generic), 'vendor_items': len(vend)}


if __name__ == '__main__':
    print(build_craft())
