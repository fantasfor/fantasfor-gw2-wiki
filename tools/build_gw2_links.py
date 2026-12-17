"""Liga conquistas, mapas e eventos (depois de build_maps, build_achievements e build_events).

- Em cada conquista (assets/data/ach/<categoria>.json) entra "loc" quando o texto dela cita um mapa ou um evento
  conhecido: {"m": [ids dos mapas], "ev": [nomes dos eventos]}. A página Conquistas mostra "Onde fica" com o link
  para o Mapa interativo.
- assets/data/map/links.json:
    ev: {nome do evento: [[id da conquista, id da categoria, nome], ...]}  (conquistas ligadas a cada evento)
    photos: {slug do boss: arquivo}  (fotos em assets/img/bosses/, tiradas no jogo pelo dono do site)
    onmap: [nomes dos eventos que têm marcador no Mapa interativo]
Só nomes inteiros contam (com fronteira de palavra), para não ligar coisas por acaso.
"""
import json
import re

from build_gw2_data import DATA, ROOT, write

PHOTOS = ROOT / 'assets' / 'img' / 'bosses'
SKIP_GROUPS = {'Daily', 'Weekly'}     # diárias trocam todo dia: não valem como "conquista do boss"
MAX_PER_EVENT = 8
# nomes de evento que são palavras comuns nos textos das conquistas (ligariam coisa errada)
GENERIC = {'Challenges', 'Preparations', 'Effigy', 'Sandstorm', 'Aspenwood', 'Gang War', 'Iron', 'Doomlore Shrine'}


def slug(name: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def aliases(name: str, boss: bool) -> list[str]:
    """Formas do nome do evento que as conquistas usam: "Tequatl the Sunless" também vale como "Tequatl"."""
    out = [name]
    if ' the ' in name:
        head = name.split(' the ')[0].strip()
        if len(head) >= 6 and ' ' not in head:
            out.append(head)
    if name.startswith('The '):
        out.append(name[4:])
    return out


def build_links() -> dict:
    print('Ligações (conquistas x mapas x eventos)...')
    pts = json.loads((DATA / 'map' / 'points.json').read_text(encoding='utf-8'))
    events = json.loads((DATA / 'events.json').read_text(encoding='utf-8'))
    index = json.loads((DATA / 'ach' / 'index.json').read_text(encoding='utf-8'))

    # mapas: nome único com pelo menos 6 letras (nomes curtos como "Arena" ligariam coisa demais)
    names = {}
    for mid, name, *_ in pts['maps']:
        if len(name) >= 6:
            names.setdefault(name, mid)
    map_re = re.compile(r'\b(' + '|'.join(re.escape(n) for n in sorted(names, key=len, reverse=True)) + r')\b')
    # eventos com waypoint conhecido no mapa interativo
    wps = {w[3] for w in pts['wp']}
    ev_names = {}
    for g in events['groups']:
        if g['kind'] == 'cycle':
            continue
        for s in g['segs'].values():
            if s.get('wp') in wps and s['name'] not in names and s['name'] not in GENERIC:
                for a in aliases(s['name'], g['kind'] == 'boss'):
                    ev_names.setdefault(a, s['name'])
    ev_re = re.compile(r'\b(' + '|'.join(re.escape(n) for n in sorted(ev_names, key=len, reverse=True)) + r')\b')

    links = {}
    n_loc = 0
    for grp in index:
        for cat in grp['cats']:
            f = DATA / 'ach' / f"{cat['id']}.json"
            if not f.exists():
                continue
            data = json.loads(f.read_text(encoding='utf-8'))
            changed = False
            for a in data['a']:
                text = ' '.join([a.get('name', ''), a.get('req', ''), a.get('desc', ''), *(a.get('bits') or [])])
                ms = list(dict.fromkeys(names[m] for m in map_re.findall(text)))[:3]
                evs = list(dict.fromkeys(ev_names[e] for e in ev_re.findall(text)))[:3]
                loc = {}
                if ms:
                    loc['m'] = ms
                if evs:
                    loc['ev'] = evs
                if loc != a.get('loc', {}):
                    changed = True
                    if loc:
                        a['loc'] = loc
                    else:
                        a.pop('loc', None)
                if loc:
                    n_loc += 1
                if evs and grp['name'] not in SKIP_GROUPS and not re.match(r'\(?(Daily|Weekly|Repeatable)', a['name']):
                    for e in evs:
                        lst = links.setdefault(e, [])
                        if len(lst) < MAX_PER_EVENT and all(x[0] != a['id'] for x in lst):
                            lst.append([a['id'], cat['id'], a['name']])
            if changed:
                write(f, data)

    photos = {}
    if PHOTOS.exists():
        for p in sorted(PHOTOS.iterdir()):
            if p.suffix.lower() in ('.webp', '.jpg', '.jpeg', '.png'):
                photos[p.stem] = p.name
    # eventos que aparecem no Mapa interativo (o waypoint deles está nos pontos do mapa)
    onmap = sorted({s['name'] for g in events['groups'] if g['kind'] != 'cycle' for s in g['segs'].values() if s.get('wp') in wps})
    write(DATA / 'map' / 'links.json', {'ev': links, 'photos': photos, 'onmap': onmap})
    print(f'  {n_loc} conquistas com local, {len(links)} eventos com conquistas, {len(photos)} fotos de boss')
    return {'ach_loc': n_loc, 'ev_links': len(links), 'boss_photos': len(photos)}


if __name__ == '__main__':
    print(build_links())
