"""Ícones oficiais do mapa (Mapa interativo): lista gerada a partir de /v2/files da API oficial.

A API dá os ícones do mapa do jogo (map_waypoint, map_heart_empty, map_vendor...) em render.guildwars2.com,
de uso permitido. Este script lê /v2/files?ids=all, guarda todos os ícones "map_*" e diz qual ícone cada camada
do Mapa interativo usa. Nenhum endereço é colado à mão: tudo vem da API.

Saída: assets/data/map/icons.json
  { "files": { "map_waypoint": "<caminho em render.guildwars2.com/file/>", ... },
    "layers": { "wp": "map_waypoint", ... } }

Uso: python tools/build_gw2_map_icons.py   (também roda dentro de build_gw2_pages.py build_all)
"""
from __future__ import annotations

from build_gw2_data import DATA, get, icon, write

# camada do Mapa interativo -> ícone oficial (sem equivalente no jogo, a camada continua com o ponto colorido)
LAYER_ICON = {
    'ev': 'map_special_event',     # world bosses e metaeventos
    'wp': 'map_waypoint',
    'poi': 'map_poi',
    'vista': 'map_vista',
    'heart': 'map_heart_empty',
    'hc': 'map_heropoint',         # desafios de herói (skill challenge)
    'vend': 'map_vendor',          # Comerciantes
    # camadas de serviços (tools/build_gw2_map_services.py); as bancadas usam map_crafting_<disciplina> em cada ponto
    'dungeon': 'map_dungeon',
    'fractal': 'map_fractal',
    'raid': 'map_raid_entrance',
    'craft': 'map_crafting_weaponsmith',
    'bank': 'map_bank',
    'tp': 'map_trading_post',
    'repair': 'map_repair',
    'guild': 'map_guild_registrar',
    'trainer': 'map_profession_trainer',
    'forge': 'map_vendor_mystic_forge',
    # 'mastery': não há ícone de ponto de maestria em /v2/files
}


def build_map_icons() -> dict:
    files = {f['id']: icon(f['icon']) for f in get('files?ids=all') if f.get('id', '').startswith('map_') and f.get('icon')}
    layers = {k: v for k, v in LAYER_ICON.items() if v in files}
    missing = sorted(set(LAYER_ICON.values()) - set(files))
    write(DATA / 'map' / 'icons.json', {'files': dict(sorted(files.items())), 'layers': layers})
    if missing:
        print('Ícones que a API não tem mais:', ', '.join(missing))
    return {'map_icons': len(files), 'map_icon_layers': len(layers)}


if __name__ == '__main__':
    print(build_map_icons())
