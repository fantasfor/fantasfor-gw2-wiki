"""Gera os dados do site a partir da API oficial e pública do Guild Wars 2 (https://api.guildwars2.com/v2).

O site NÃO chama a API ao vivo: este script baixa o que precisa e grava arquivos JSON em assets/data/.
Assim as páginas abrem rápido e continuam funcionando mesmo se a API estiver fora do ar.

    python tools/build_gw2_data.py            # usa o cache (tools/.cache) quando já baixou
    python tools/build_gw2_data.py --fresh    # baixa tudo de novo (depois de um patch do jogo)

Observações:
- A API não tem português (só en, es, de, fr, zh). Os nomes do jogo ficam em inglês, que é como aparecem
  para quem joga no Brasil; os textos do site (rótulos, explicações) são traduzidos em assets/js/i18n.js.
- Os ícones ficam no servidor de imagens oficial (render.guildwars2.com). Para economizar espaço, os JSON
  guardam só o final do endereço ("ASSINATURA/123.png"); o site monta o endereço completo.
- Uso permitido pela ArenaNet para sites de fãs (aviso de marca no rodapé do site).
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'assets' / 'data'
CACHE = Path(__file__).resolve().parent / '.cache'
HOME_ICONS = ROOT / 'assets' / 'img' / 'home-icons'
API = 'https://api.guildwars2.com/v2/'
RENDER = 'https://render.guildwars2.com/file/'
SCHEMA = '2022-03-23T19:00:00.000Z'   # versão do formato das respostas (fixa: o script não quebra com mudanças)
FRESH = '--fresh' in sys.argv
RUN_START = time.time()   # com --fresh, o que já foi baixado nesta mesma execução é reaproveitado
UA = 'fantasfor-gw2-wiki-builder/1.0 (fan site data script)'


# ------------------------------------------------------------------ download com cache
def get(path: str, schema: str = SCHEMA):
    url = API + path + ('&' if '?' in path else '?') + 'v=' + schema + '&lang=en'
    key = hashlib.sha1(url.encode()).hexdigest()[:20]
    f = CACHE / f'{key}.json'
    if f.exists() and (not FRESH or f.stat().st_mtime >= RUN_START):
        return json.loads(f.read_text(encoding='utf-8'))
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.loads(r.read().decode('utf-8'))
            break
        except urllib.error.HTTPError as e:
            if e.code == 206 or (400 <= e.code < 500 and e.code != 429):   # pedido inválido: tentar de novo não adianta
                raise
            print(f'  HTTP {e.code} em {path[:70]}... tentando de novo')
            time.sleep(2 + attempt * 3)
        except urllib.error.URLError as e:
            print(f'  erro de rede ({e.reason}) em {path[:70]}... tentando de novo')
            time.sleep(2 + attempt * 3)
    else:
        raise SystemExit(f'Não consegui baixar {url}')
    CACHE.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    time.sleep(0.25)   # gentil com a API (limite de ~300 pedidos por minuto)
    return data


def get_many(endpoint: str, ids) -> dict:
    """Busca vários ids em lotes de 200 (ids=1,2,3). Ids que não existem simplesmente não voltam."""
    ids = sorted({i for i in ids if i is not None}, key=lambda x: (str(type(x)), x))
    out = {}
    for n in range(0, len(ids), 200):
        chunk = ids[n:n + 200]
        try:
            res = get(f'{endpoint}?ids=' + ','.join(str(i) for i in chunk))
        except urllib.error.HTTPError as e:
            if e.code == 404:   # lote inteiro sem ids válidos
                continue
            raise
        for x in res:
            out[x['id']] = x
    return out


# ------------------------------------------------------------------ texto e ícones
TAG = re.compile(r'<c=@?([a-z]+)>(.*?)</c>', re.S | re.I)


def clean(text: str | None) -> str:
    """Tira as marcações do jogo (<c=@abilitytype>...</c>, <br>) e deixa texto puro (o site escapa ao mostrar)."""
    if not text:
        return ''
    s = TAG.sub(lambda m: m.group(2), text)
    s = re.sub(r'<br\s*/?>', '\n', s, flags=re.I)
    s = re.sub(r'</?c[^>]*>', '', s)
    s = re.sub(r'<[^>]+>', '', s)
    return re.sub(r'[ \t]+', ' ', s).strip()


def icon(url: str | None) -> str:
    if not url:
        return ''
    return url[len(RENDER):] if url.startswith(RENDER) else url


def num(v):
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return round(v, 3) if isinstance(v, float) else v


def fmt_time(sec) -> str:
    sec = num(sec)
    return f'{sec}s'


def fact(f: dict) -> dict | None:
    """Fato de habilidade/trait -> {t: rótulo (inglês do jogo; sem texto na API = o tipo), k: tipo,
    v: valor já formatado, i: ícone, a: atributo (AttributeAdjust: "Power"; BuffConversion: [origem, destino])}.
    O site (data.js, factLabel) troca o tipo e o atributo por texto legível em PT/EN."""
    k = f.get('type', '')
    t = f.get('text', '') or k
    v = ''
    a = None
    if k == 'BuffArray' and not f.get('text'):
        return None   # a API manda só o ícone, sem nenhum dado: não há o que mostrar
    if k in ('Recharge',):
        v = fmt_time(f.get('value', 0))
    elif k in ('Range', 'Number', 'AttributeAdjust', 'HealingAdjust'):
        v = str(num(f.get('value', 0))) if f.get('value') is not None else ''
        if k == 'AttributeAdjust' and f.get('target') and f['target'] != 'None':
            a = f['target']
    elif k == 'Distance' or k == 'Radius':
        v = str(num(f.get('distance', 0)))
    elif k == 'Damage':
        hits = f.get('hit_count', 1)
        v = f'×{hits}' if hits and hits > 1 else ''
        if f.get('dmg_multiplier') is not None:
            v = (v + ' ' if v else '') + f'(coef. {num(f["dmg_multiplier"])})'
    elif k in ('Percent',):
        v = f'{num(f.get("percent", 0))}%'
    elif k in ('Time', 'Duration'):
        v = fmt_time(f.get('duration', 0))
    elif k in ('Buff', 'PrefixedBuff'):
        st = f.get('status', '')
        cnt = f.get('apply_count', 1) or 1
        dur = f.get('duration')
        parts = []
        if cnt and cnt > 1:
            parts.append(f'{cnt}×')
        if dur:
            parts.append(fmt_time(dur))
        t = st or t
        v = ' '.join(parts)
        d = clean(f.get('description'))
        return {'t': t, 'k': k, 'v': v, 'i': icon(f.get('icon')), **({'d': d} if d else {})}
    elif k == 'BuffConversion':
        v = f'{num(f.get("percent", 0))}% {f.get("source", "")} → {f.get("target", "")}'
        if f.get('source') and f.get('target'):
            a = [f['source'], f['target']]
    elif k == 'ComboField':
        v = f.get('field_type', '')
    elif k == 'ComboFinisher':
        v = f.get('finisher_type', '') + (f' ({f["percent"]}%)' if f.get('percent') not in (None, 100) else '')
    elif k == 'StunBreak':
        v = ''
    elif k == 'Unblockable':
        v = ''
    elif k == 'NoData':
        v = ''
    else:
        v = str(f.get('value', '')) if f.get('value') is not None else ''
    return {'t': t, 'k': k, 'v': v, 'i': icon(f.get('icon')), **({'a': a} if a else {})}


def facts(lst) -> list:
    out = []
    seen = set()
    for f in lst or []:
        x = fact(f)
        if not x:
            continue
        sig = (x['t'], x['v'])
        if sig in seen:   # a API repete alguns fatos idênticos
            continue
        seen.add(sig)
        out.append(x)
    return out


def skill_row(s: dict) -> dict:
    row = {
        'id': s['id'], 'name': clean(s.get('name')), 'icon': icon(s.get('icon')),
        'desc': clean(s.get('description')), 'type': s.get('type', ''), 'slot': s.get('slot', ''),
        'facts': facts(s.get('facts')), 'chat': s.get('chat_link', ''),
    }
    for k in ('weapon_type', 'attunement', 'dual_attunement', 'dual_wield', 'specialization', 'categories', 'cost', 'initiative'):
        if s.get(k) not in (None, '', 'None', []):
            row[k] = s[k]
    return row


def trait_row(t: dict) -> dict:
    row = {
        'id': t['id'], 'name': clean(t.get('name')), 'icon': icon(t.get('icon')),
        'desc': clean(t.get('description')), 'tier': t.get('tier'), 'slot': t.get('slot'),
        'order': t.get('order'), 'facts': facts(t.get('facts')),
    }
    if t.get('skills'):   # habilidades que o trait concede (ex.: ataques extras)
        row['skills'] = [skill_row(s) for s in t['skills']]
    return row


# ------------------------------------------------------------------ profissões
PROF_ORDER = ['Guardian', 'Warrior', 'Revenant', 'Engineer', 'Ranger', 'Thief', 'Elementalist', 'Mesmer', 'Necromancer']
ARMOR = {'Guardian': 'Heavy', 'Warrior': 'Heavy', 'Revenant': 'Heavy', 'Engineer': 'Medium', 'Ranger': 'Medium',
         'Thief': 'Medium', 'Elementalist': 'Light', 'Mesmer': 'Light', 'Necromancer': 'Light'}


def build_professions() -> dict:
    print('Profissões...')
    profs = get('professions?ids=all')
    profs = sorted(profs, key=lambda p: PROF_ORDER.index(p['id']) if p['id'] in PROF_ORDER else 99)
    spec_ids = [s for p in profs for s in p['specializations']]
    specs = get_many('specializations', spec_ids)
    print(f'  {len(profs)} profissões, {len(specs)} especializações')

    trait_ids = {t for s in specs.values() for t in s['minor_traits'] + s['major_traits']}
    trait_ids |= {s.get('weapon_trait') for s in specs.values() if s.get('weapon_trait')}
    traits = get_many('traits', trait_ids)
    print(f'  {len(traits)} traits')

    legends = get('legends?ids=all')
    skill_ids = set()
    for p in profs:
        for w in p.get('weapons', {}).values():
            skill_ids |= {s['id'] for s in w.get('skills', [])}
        skill_ids |= {s['id'] for s in p.get('skills', [])}
        for tr in p.get('training', []):
            skill_ids |= {x['skill_id'] for x in tr.get('track', []) if x.get('skill_id')}
    for lg in legends:
        skill_ids |= {lg.get('swap'), lg.get('heal'), lg.get('elite'), *lg.get('utilities', [])}
    skill_ids.discard(None)
    skills = get_many('skills', skill_ids)
    print(f'  {len(skills)} habilidades')

    index = []
    totals = {'skills': 0, 'traits': 0, 'specs': 0}
    (DATA / 'prof').mkdir(parents=True, exist_ok=True)
    for p in profs:
        pid = p['id']
        p_specs = []
        for sid in p['specializations']:
            s = specs.get(sid)
            if not s:
                continue
            p_specs.append({
                'id': sid, 'name': s['name'], 'elite': s['elite'], 'icon': icon(s.get('icon')),
                'bg': icon(s.get('background')), 'pi': icon(s.get('profession_icon')),
                'pib': icon(s.get('profession_icon_big')),
                'minor': [trait_row(traits[t]) for t in s['minor_traits'] if t in traits],
                'major': [trait_row(traits[t]) for t in s['major_traits'] if t in traits],
                **({'wt': trait_row(traits[s['weapon_trait']])} if s.get('weapon_trait') in traits else {}),
            })
        # armas: cada uma com as habilidades 1-5 (e variações por atunamento/mão secundária)
        weapons = []
        for wname, w in sorted(p.get('weapons', {}).items()):
            ws = []
            for x in w.get('skills', []):
                sk = skills.get(x['id'])
                if not sk:
                    continue
                row = skill_row(sk)
                row['wslot'] = x.get('slot')
                for k in ('offhand', 'attunement'):
                    if x.get(k):
                        row[k] = x[k]
                ws.append(row)
            weapons.append({'name': wname, 'flags': w.get('flags', []), 'spec': w.get('specialization'), 'skills': ws})
        # utilitárias, cura, elite e mecânica da profissão (F1-F5)
        slot_skills = []
        seen = set()
        for x in p.get('skills', []):
            sk = skills.get(x['id'])
            if not sk or x['id'] in seen:
                continue
            seen.add(x['id'])
            row = skill_row(sk)
            row['pslot'] = x.get('slot')
            if x.get('source'):
                row['source'] = x['source']
            slot_skills.append(row)
        # habilidades liberadas no treinamento que não vieram na lista principal (ex.: mecânica de elites)
        for tr in p.get('training', []):
            for st in tr.get('track', []):
                sid = st.get('skill_id')
                if sid and sid not in seen and sid in skills:
                    sk = skills[sid]
                    if sk.get('slot') in ('Heal', 'Utility', 'Elite') or str(sk.get('slot', '')).startswith('Profession'):
                        seen.add(sid)
                        row = skill_row(sk)
                        row['pslot'] = sk.get('slot')
                        slot_skills.append(row)
        legends_out = []
        if pid == 'Revenant':
            for lg in legends:
                sw = skills.get(lg.get('swap'))
                if not sw:
                    continue
                legends_out.append({
                    'id': lg['id'], 'name': clean(sw.get('name')), 'icon': icon(sw.get('icon')),
                    'swap': skill_row(sw),
                    'skills': [skill_row(skills[i]) for i in [lg.get('heal'), *lg.get('utilities', []), lg.get('elite')]
                               if i in skills],
                })
        n_traits = sum(len(s['minor']) + len(s['major']) for s in p_specs)
        n_skills = sum(len(w['skills']) for w in weapons) + len(slot_skills) + sum(len(l['skills']) + 1 for l in legends_out)
        totals['skills'] += n_skills
        totals['traits'] += n_traits
        totals['specs'] += len(p_specs)
        detail = {'id': pid, 'name': p['name'], 'icon': icon(p.get('icon')), 'icon_big': icon(p.get('icon_big')),
                  'armor': ARMOR.get(pid, ''), 'specs': p_specs, 'weapons': weapons, 'skills': slot_skills,
                  'legends': legends_out}
        write(DATA / 'prof' / f'{pid.lower()}.json', detail)
        index.append({
            'id': pid, 'name': p['name'], 'icon': icon(p.get('icon')), 'icon_big': icon(p.get('icon_big')),
            'armor': ARMOR.get(pid, ''),
            'specs': [{'id': s['id'], 'name': s['name'], 'elite': s['elite'], 'icon': s['icon'],
                       'pi': s.get('pib') or s.get('pi')} for s in p_specs],
            'weapons': [w['name'] for w in weapons], 'nskills': n_skills, 'ntraits': n_traits,
        })
    write(DATA / 'professions.json', index)
    return totals


# ------------------------------------------------------------------ lendárias (arsenal lendário)
def build_legendaries() -> int:
    print('Lendárias...')
    armory = get('legendaryarmory?ids=all')
    max_count = {a['id']: a['max_count'] for a in armory}
    items = get_many('items', max_count.keys())
    stat_ids = {s for it in items.values() for s in (it.get('details') or {}).get('stat_choices', [])}
    stats = get_many('itemstats', stat_ids)
    stat_names = {sid: s['name'] for sid, s in stats.items() if s.get('name')}
    out = []
    for it in items.values():
        d = it.get('details') or {}
        row = {
            'id': it['id'], 'name': clean(it.get('name')), 'icon': icon(it.get('icon')),
            'type': it.get('type', ''), 'sub': d.get('type', ''), 'weight': d.get('weight_class', ''),
            'desc': clean(it.get('description')), 'level': it.get('level'), 'max': max_count.get(it['id'], 1),
            'chat': it.get('chat_link', ''),
        }
        if it.get('type') == 'Weapon':
            row['power'] = [d.get('min_power'), d.get('max_power')]
            if d.get('defense'):
                row['defense'] = d['defense']
        if it.get('type') == 'Armor' and d.get('defense'):
            row['defense'] = d['defense']
        if d.get('infusion_slots'):
            row['infusions'] = len(d['infusion_slots'])
        if d.get('stat_choices'):
            row['nstats'] = len(d['stat_choices'])
        if it.get('type') == 'UpgradeComponent':
            bonuses = (d.get('bonuses') or [])
            if bonuses:
                row['bonuses'] = [clean(b) for b in bonuses]
            buff = clean(((d.get('infix_upgrade') or {}).get('buff') or {}).get('description'))
            if buff:
                row['buff'] = buff
        out.append(row)
    out.sort(key=lambda r: (r['type'], r['sub'], r['weight'], r['name']))
    write(DATA / 'legendaries.json', {'items': out, 'stats': {str(k): v for k, v in sorted(stat_names.items())}})
    print(f'  {len(out)} itens lendários')
    return len(out)


# ------------------------------------------------------------------ ícones da página inicial
def home_icon(name: str, url: str, force: bool = False, round_mask: bool = False, fill: bool = False) -> None:
    """Baixa um ícone oficial para a grade da página inicial (assets/img/home-icons/<name>.png).

    force: grava mesmo se o arquivo já existe (os atalhos definidos em build_home_icons).
    round_mask: recorta um ícone de fundo quadrado num círculo de borda suave, para encaixar no losango da grade
    como os ícones de fundo transparente (usado só quando a API não tem um ícone transparente bom).
    fill: corta a sobra transparente em volta e aumenta o desenho até o tamanho dos outros ícones da grade.
    """
    HOME_ICONS.mkdir(parents=True, exist_ok=True)
    f = HOME_ICONS / f'{name}.png'
    if f.exists() and not FRESH and not force:
        return
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    if round_mask:
        import io
        from PIL import Image, ImageDraw, ImageFilter
        im = Image.open(io.BytesIO(data)).convert('RGBA')
        big = 4   # desenha a máscara maior e reduz: borda lisa
        w, h = im.size
        m = Image.new('L', (w * big, h * big), 0)
        pad = int(w * big * 0.05)
        ImageDraw.Draw(m).ellipse((pad, pad, w * big - pad, h * big - pad), fill=255)
        m = m.filter(ImageFilter.GaussianBlur(w * big * 0.035)).resize((w, h), Image.LANCZOS)
        a = im.getchannel('A')
        im.putalpha(Image.composite(a, Image.new('L', (w, h), 0), m) if a.getextrema() != (255, 255) else m)
        out = io.BytesIO()
        im.save(out, 'PNG', optimize=True)
        data = out.getvalue()
    if fill:
        import io
        from PIL import Image
        im = Image.open(io.BytesIO(data)).convert('RGBA')
        box = im.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
        if box:
            part = im.crop(box)
            side = max(part.size)
            sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
            sq.paste(part, ((side - part.width) // 2, (side - part.height) // 2))
            canvas = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
            canvas.paste(sq.resize((58, 58), Image.LANCZOS), (3, 3))
            out = io.BytesIO()
            canvas.save(out, 'PNG', optimize=True)
            data = out.getvalue()
    f.write_bytes(data)


# ------------------------------------------------------------------ índice da busca da barra lateral
# linhas: [tipo, nome pt, nome en, ícone, endereço, palavras-chave]  (assets/js/search.js)
SEARCH_TYPES = ['page', 'prof', 'spec', 'skill', 'trait', 'legendary', 'event', 'achcat', 'recipe', 'map', 'mount',
                'mastery', 'vendor']
PAGES = [('itens', 'Itens', 'Items', 'items itens legendary armory arsenal lendario lendarias atributos stats'),
         ('forja', 'Mystic Forge', 'Mystic Forge', 'forja mistica mystic forge clover trevo promocao'),
         ('eventos', 'World bosses e eventos', 'World bosses & events', 'timer horario meta event boss tequatl'),
         ('cofre', "Wizard's Vault (dailies)", "Wizard's Vault (dailies)", 'daily diarias semanais weekly astral acclaim cofre'),
         ('conquistas', 'Conquistas', 'Achievements', 'achievements ap pontos colecoes'),
         ('colecao', 'Coleção', 'Collection', 'colecao collection skins guarda-roupa wardrobe tintas dyes cores minis novidades novelties roupas outfits planadores gliders finalizadores finishers carteiros mail carriers skiffs emotes jadebots quaggans'),
    ('historia', 'História e instâncias', 'Story and instances', 'historia story missoes quests objetivos temporadas seasons living world masmorras dungeons raids alas chefes world bosses baus map chests crafting diario'),
    ('pvp-wvw', 'PvP e WvW', 'PvP and WvW', 'pvp wvw amuletos amulets ranks temporadas seasons ligas leagues stronghold herois heroes mapa map objetivos objectives castelo keep torre tower acampamento camp melhorias upgrades habilidades abilities world vs world'),
    ('homestead', 'Homestead e guilda', 'Homestead and guild', 'homestead casa decoracoes decorations glifos glyphs nos nodes gatos cats guilda guild salao hall melhorias upgrades permissoes permissions emblemas emblems'),
    ('build-maker', 'Build Maker', 'Build Maker', 'build maker editor montar build template codigo chat traits especializacao equipamento runas sigils reliquia atributos'),
    ('crafting', 'Crafting', 'Crafting', 'crafting receitas recipes disciplinas craft mystic forge forja arvore tree mercador vendor npc'),
    ('comerciantes', 'Comerciantes', 'Vendors', 'comerciantes mercadores vendors merchants npc comprar buy karma moedas currency onde fica waypoint'),
         ('mapas', 'Mapa interativo', 'Interactive map', 'mapa interativo interactive map maps waypoint coracoes hearts vistas exploracao bosses'),
         ('montarias', 'Montarias', 'Mounts', 'mounts skins griffon skyscale raptor'),
         ('comandos', 'Comandos de chat', 'Chat commands', 'chat commands emotes /wiki /squadjoin'),
         ('mercado', 'Trading Post (preços)', 'Trading Post (prices)', 'tp precos prices mercado comprar vender gemas gems'),
         ('maestrias', 'Maestrias', 'Masteries', 'masteries pontos de maestria mastery points xp'),
         ('personagem', 'Personagem (chave de API)', 'Character (API key)', 'personagem character conta account chave api key carteira wallet equipamento build')]


def build_search() -> None:
    rows = []
    add = lambda typ, pt, en, ic, href, kw='': rows.append([SEARCH_TYPES.index(typ), pt, en if en != pt else '', ic, href, kw])  # noqa: E731
    for page, pt, en, kw in PAGES:
        add('page', pt, en, '', f'#{page}', kw)
    profs = json.loads((DATA / 'professions.json').read_text(encoding='utf-8'))
    for p in profs:
        slug = p['id'].lower()
        d = json.loads((DATA / 'prof' / f'{slug}.json').read_text(encoding='utf-8'))
        add('prof', p['name'], p['name'], p['icon'], f'#build-maker?prof={slug}', p['armor'])
        seen = set()
        for s in d['specs']:
            add('spec', s['name'], s['name'], s['icon'], f'#build-maker?prof={slug}&spec={s["id"]}',
                p['name'] + (' elite' if s['elite'] else ''))
            for tr in ([s['wt']] if s.get('wt') else []) + s['minor'] + s['major']:
                add('trait', tr['name'], tr['name'], tr['icon'],
                    f'#build-maker?prof={slug}&spec={s["id"]}', f'{p["name"]} {s["name"]}')
        for w in d['weapons']:
            for sk in w['skills']:
                if sk['id'] in seen:
                    continue
                seen.add(sk['id'])
                add('skill', sk['name'], sk['name'], sk['icon'],
                    f'#build-maker?prof={slug}', f'{p["name"]} {w["name"]}')
        for sk in d['skills']:
            if sk['id'] in seen:
                continue
            seen.add(sk['id'])
            add('skill', sk['name'], sk['name'], sk['icon'], f'#build-maker?prof={slug}',
                f'{p["name"]} {sk.get("pslot", "")}')
        for lg in d.get('legends', []):
            for sk in [lg['swap'], *lg['skills']]:
                if sk['id'] in seen:
                    continue
                seen.add(sk['id'])
                add('skill', sk['name'], sk['name'], sk['icon'], f'#build-maker?prof={slug}',
                    f'{p["name"]} {lg["name"]}')
    leg = json.loads((DATA / 'legendaries.json').read_text(encoding='utf-8'))
    for it in leg['items']:
        add('legendary', it['name'], it['name'], it['icon'], f'#itens?quick=armory&item={it["id"]}',
            f'{it["type"]} {it["sub"]} {it["weight"]}')
    # eventos com horário (assets/data/events.json, gerado por tools/build_events.py)
    ev_file = DATA / 'events.json'
    if ev_file.exists():
        seen_ev = set()
        for g in json.loads(ev_file.read_text(encoding='utf-8'))['groups']:
            if g['kind'] == 'cycle':
                continue
            for seg in g['segs'].values():
                if seg['name'] in seen_ev:
                    continue
                seen_ev.add(seg['name'])
                add('event', seg['name'], seg['name'], '', f'#eventos?cat={g["cat"]}&g={g["id"]}',
                    f'{g["name_en"]} {seg.get("zone") or g["zone"]}')
    # páginas novas (assets/data gerado por tools/build_gw2_pages.py)
    ach_index = DATA / 'ach' / 'index.json'
    if ach_index.exists():
        for g in json.loads(ach_index.read_text(encoding='utf-8')):
            for cat in g['cats']:
                add('achcat', cat['name'], cat['name'], cat['icon'], f'#conquistas?cat={cat["id"]}', g['name'])
    rec_search = DATA / 'rec' / 'search.json'
    if rec_search.exists():
        for name, ic, disc, rid, rarity, *rest in json.loads(rec_search.read_text(encoding='utf-8')):
            href = f'#crafting?item={rest[0]}' if rest else f'#receitas?d={disc.lower()}&r={rid}'
            add('recipe', name, name, ic, href, f'{disc} {rarity}')
    maps_file = DATA / 'maps.json'
    if maps_file.exists():
        seen_maps = set()
        for m in json.loads(maps_file.read_text(encoding='utf-8')):
            if m['name'] in seen_maps or m['type'] not in ('Public', ''):
                continue
            seen_maps.add(m['name'])
            add('map', m['name'], m['name'], '', f'#mapas?m={m["id"]}', m['region'])
    mounts_file = DATA / 'mounts.json'
    if mounts_file.exists():
        for m in json.loads(mounts_file.read_text(encoding='utf-8')):
            add('mount', m['name'], m['name'], m['icon'], f'#montarias?m={m["id"]}', 'mount montaria')
    mast_file = DATA / 'masteries.json'
    if mast_file.exists():
        for m in json.loads(mast_file.read_text(encoding='utf-8'))['m']:
            ic = next((lv['icon'] for lv in m['levels'] if lv['icon']), '')
            add('mastery', m['name'], m['name'], ic, f'#maestrias?r={m["region"]}&m={m["id"]}', f'mastery maestria {m["region"]}')
    vend_file = DATA / 'vend' / 'index.json'   # aba Comerciantes (tools/build_gw2_vendors.py)
    if vend_file.exists():
        vi = json.loads(vend_file.read_text(encoding='utf-8'))
        for name, svc, locs, *_ in vi['v']:
            where = ' '.join(dict.fromkeys(vi['maps'].get(str(l[1]), [''])[0] for l in locs[:3]))
            add('vendor', name, name, '', f'#comerciantes?v={urllib.parse.quote(name)}',
                f'vendor merchant comerciante {vi["svc"][svc] if svc >= 0 else ""} {where}')
    write(DATA / 'search-index.json', {'types': SEARCH_TYPES, 'e': rows})
    print(f'  busca: {len(rows)} entradas')


def write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8', newline='\n')


def main() -> None:
    build = get('build')
    totals = build_professions()
    n_leg = build_legendaries()
    profs = json.loads((DATA / 'professions.json').read_text(encoding='utf-8'))
    leg = json.loads((DATA / 'legendaries.json').read_text(encoding='utf-8'))
    # ícone da categoria de conquistas "Bosses" (achievements/categories 16)
    boss_cat = get('achievements/categories?ids=16')[0]
    home_icon('eventos', boss_cat['icon'])
    stats = {'professions': len(profs), 'specs': totals['specs'], 'skills': totals['skills'],
             'traits': totals['traits'], 'legendaries': n_leg, 'build': build.get('id'),
             'generated': time.strftime('%Y-%m-%d')}
    import build_gw2_pages  # noqa: E402 (usa as funções deste arquivo)
    stats.update(build_gw2_pages.build_all())
    write(DATA / 'stats.json', stats)
    build_search()
    print('OK:', stats)


if __name__ == '__main__':
    main()
