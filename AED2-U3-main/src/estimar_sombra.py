"""Estima a exposição ao sol de cada trecho de calçada e grava data/sombra_trechos.csv.

Para cada zona em data/grafos/*.graphml:
  1. baixa do OpenStreetMap os prédios, as árvores e as matas da área (OSMnx, precisa de internet);
  2. calcula a posição do sol (azimute e elevação) nos horários de gerar_grafo.HORARIOS;
  3. projeta a sombra de cada prédio e de cada árvore no chão;
  4. mede, em cada trecho, que fração do comprimento cai dentro de alguma sombra.

A exposição de um trecho vai de 0 (sombra total) a 1 (sol pleno). Ela é uma ESTIMATIVA, feita com
as premissas abaixo, e não uma simulação de sombra. Premissas (as mesmas vão para o README):

  - Prédios: altura do tag `height`; senão `building:levels` × 3 m; senão 6 m.
  - Árvores mapeadas (`natural=tree`): copa de raio `diameter_crown`/2, senão 3 m; altura `height`,
    senão 7 m; a copa vai de 40% da altura até o topo.
  - Matas (`natural=wood`, `landuse=forest`): sombra total dentro do polígono.
  - Só valem os elementos que estão no OpenStreetMap: árvores e marquises não mapeadas não geram sombra.
  - Um único dia de referência (DIA_REFERENCIA), no horário local (UTC-3, sem horário de verão), sem nuvens.

Uso:  python src/estimar_sombra.py
"""

from __future__ import annotations

import csv
import math
import re
import sys
from datetime import date
from pathlib import Path

import networkx as nx
import numpy as np
import shapely
from shapely import wkt
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gerar_grafo as gg  # noqa: E402  (HORARIOS e a projeção usada em todo o projeto)

RAIZ = Path(__file__).resolve().parent.parent
DIA_REFERENCIA = date(2026, 12, 7)   # semana do check-list; o sol de Natal varia pouco ao longo do ano
FUSO_HORAS = -3.0
ALTURA_PREDIO_PADRAO_M = 6.0
ALTURA_ANDAR_M = 3.0
COPA_RAIO_PADRAO_M = 3.0
ARVORE_ALTURA_PADRAO_M = 7.0
COPA_BASE_FRACAO = 0.4
ELEVACAO_MINIMA_GRAUS = 3.0          # com o sol mais baixo que isso a sombra é longa demais; limita-se o comprimento
MARGEM_GRAUS = 0.002                 # margem ao redor da zona para pegar prédios e árvores vizinhos


def posicao_solar(lat: float, lon: float, dia: date, hora_local: float, fuso: float = FUSO_HORAS) -> tuple[float, float]:
    """Azimute (graus a partir do norte, no sentido horário) e elevação (graus) do sol.

    Fórmulas aproximadas da NOAA (erro de décimos de grau, suficiente para sombras de rua).
    """
    n = dia.timetuple().tm_yday
    g = 2 * math.pi / 365 * (n - 1 + (hora_local - 12) / 24)
    equacao_tempo = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g)
                              - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    tempo_solar = hora_local * 60 + equacao_tempo + 4 * lon - 60 * fuso      # minutos
    angulo_horario = math.radians(tempo_solar / 4 - 180)
    phi = math.radians(lat)
    cos_zenite = math.sin(phi) * math.sin(decl) + math.cos(phi) * math.cos(decl) * math.cos(angulo_horario)
    elevacao = 90 - math.degrees(math.acos(max(-1.0, min(1.0, cos_zenite))))
    azimute = math.degrees(math.atan2(math.sin(angulo_horario),
                                      math.cos(angulo_horario) * math.sin(phi) - math.tan(decl) * math.cos(phi))) + 180
    return azimute % 360, elevacao


def deslocamento_da_sombra(azimute: float, elevacao: float, altura: float) -> tuple[float, float]:
    """(dx, dy) em metros, com x para leste e y para norte, da sombra de um ponto a `altura` metros do chão."""
    elev = max(elevacao, ELEVACAO_MINIMA_GRAUS)
    comprimento = altura / math.tan(math.radians(elev))
    a = math.radians(azimute)
    return -math.sin(a) * comprimento, -math.cos(a) * comprimento     # a sombra cai do lado oposto ao sol


def sombra_de_predio(poligono: Polygon, altura: float, azimute: float, elevacao: float) -> Polygon:
    """Sombra no chão: a base do prédio mais um paralelogramo por aresta, varrido pelo deslocamento."""
    dx, dy = deslocamento_da_sombra(azimute, elevacao, altura)
    partes = [poligono]
    pts = list(poligono.exterior.coords)
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        quad = Polygon([(x1, y1), (x2, y2), (x2 + dx, y2 + dy), (x1 + dx, y1 + dy)])
        if quad.is_valid and quad.area > 0:
            partes.append(quad)
    return unary_union(partes)


def sombra_de_arvore(x: float, y: float, raio: float, altura: float, azimute: float, elevacao: float) -> Polygon:
    """Sombra da copa: envoltória dos círculos da base e do topo da copa, cada um deslocado pela sua altura."""
    (bx, by) = deslocamento_da_sombra(azimute, elevacao, altura * COPA_BASE_FRACAO)
    (tx, ty) = deslocamento_da_sombra(azimute, elevacao, altura)
    base = Point(x + bx, y + by).buffer(raio)
    topo = Point(x + tx, y + ty).buffer(raio)
    return unary_union([base, topo]).convex_hull


def exposicao_dos_trechos(trechos: dict, predios: list, arvores: list, matas: list, sois: list) -> dict:
    """Exposição ao sol (0 a 1) de cada trecho em cada posição do sol.

    trechos: {(u, v): LineString em metros};  predios: [(Polygon, altura)];  arvores: [(x, y, raio, altura)];
    matas: [Polygon];  sois: [(azimute, elevacao)].  Devolve {(u, v): [exposição por sol]}.
    """
    saida = {k: [] for k in trechos}
    chaves = list(trechos)
    for azimute, elevacao in sois:
        sombras = [sombra_de_predio(p, h, azimute, elevacao) for p, h in predios]
        sombras += [sombra_de_arvore(x, y, r, h, azimute, elevacao) for x, y, r, h in arvores]
        sombras += list(matas)
        indice = STRtree(sombras) if sombras else None
        for k in chaves:
            linha = trechos[k]
            if indice is None or linha.length == 0:
                saida[k].append(1.0)
                continue
            candidatas = [sombras[i] for i in indice.query(linha)]
            if not candidatas:
                saida[k].append(1.0)
                continue
            coberto = linha.intersection(unary_union(candidatas)).length
            saida[k].append(round(max(0.0, 1.0 - coberto / linha.length), 3))
    return saida


# ----------------------------------------------------------------------------- leitura dos dados

def _numero(valor) -> float | None:
    """Lê '12', '12.5' ou '12 m'. Devolve None se não for número."""
    if valor is None or (isinstance(valor, float) and math.isnan(valor)):
        return None
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)", str(valor))
    return float(m.group(1).replace(",", ".")) if m else None


def altura_do_predio(tags) -> float:
    h = _numero(tags.get("height"))
    if h:
        return h
    andares = _numero(tags.get("building:levels"))
    return andares * ALTURA_ANDAR_M if andares else ALTURA_PREDIO_PADRAO_M


def projetar_geometria(geom, para_metros):
    """Aplica a projeção (lon, lat) -> (x, y) em metros a todas as coordenadas de uma geometria."""
    def converter(coords):
        x, y = para_metros(coords[:, 0], coords[:, 1])
        return np.column_stack([x, y])
    return shapely.transform(geom, converter)


def classificar_elementos(gdf, para_metros) -> tuple[list, list, list]:
    """Separa o GeoDataFrame do OSMnx em prédios, árvores e matas, já em metros."""
    predios, arvores, matas = [], [], []
    for _, linha in gdf.iterrows():
        geom = linha.geometry
        if geom is None or geom.is_empty:
            continue
        geom = projetar_geometria(geom, para_metros)
        e_arvore = linha.get("natural") == "tree"
        e_mata = linha.get("natural") == "wood" or linha.get("landuse") == "forest"
        if e_arvore and isinstance(geom, Point):
            raio = (_numero(linha.get("diameter_crown")) or 2 * COPA_RAIO_PADRAO_M) / 2
            arvores.append((geom.x, geom.y, raio, _numero(linha.get("height")) or ARVORE_ALTURA_PADRAO_M))
        elif isinstance(geom, (Polygon, MultiPolygon)):
            partes = list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom]
            if e_mata:
                matas.extend(partes)
            elif isinstance(linha.get("building"), str):
                predios.extend((p, altura_do_predio(linha)) for p in partes)
    return predios, arvores, matas


def ler_trechos(caminho: Path, para_metros) -> dict:
    """Trechos de uma malha .graphml em metros, como linhas retas ou com a geometria curva do OSM."""
    g = nx.read_graphml(caminho)
    trechos = {}
    for u, v, d in g.edges(data=True):
        u, v = str(u), str(v)
        if u == v or (v, u) in trechos or (u, v) in trechos:
            continue
        if d.get("geometry"):
            linha = wkt.loads(d["geometry"])
        else:
            linha = LineString([(float(g.nodes[u]["x"]), float(g.nodes[u]["y"])),
                                (float(g.nodes[v]["x"]), float(g.nodes[v]["y"]))])
        trechos[(u, v)] = projetar_geometria(linha, para_metros)
    return trechos


def projecao_para_metros(lat0: float, lon0: float):
    """Função (lon, lat) -> (x, y) em metros para usar com shapely.ops.transform."""
    def f(lon, lat, z=None):
        return gg.projetar(lat, lon, lat0, lon0)
    return f


def main() -> None:
    import osmnx as ox      # só aqui, para os testes não dependerem dele

    arquivos = sorted((RAIZ / "data" / "grafos").glob("*.graphml"))
    if not arquivos:
        raise SystemExit("Nenhum .graphml em data/grafos/. Rode antes o notebook 01_obter_dados.")
    todos = {}
    for arq in arquivos:
        g = nx.read_graphml(arq)
        lons = [float(d["x"]) for _, d in g.nodes(data=True)]
        lats = [float(d["y"]) for _, d in g.nodes(data=True)]
        lat0, lon0 = sum(lats) / len(lats), sum(lons) / len(lons)
        para_metros = projecao_para_metros(lat0, lon0)
        bbox = (min(lons) - MARGEM_GRAUS, min(lats) - MARGEM_GRAUS, max(lons) + MARGEM_GRAUS, max(lats) + MARGEM_GRAUS)
        gdf = ox.features_from_bbox(bbox, {"building": True, "natural": ["tree", "wood"], "landuse": "forest"})
        predios, arvores, matas = classificar_elementos(gdf, para_metros)
        sois = [posicao_solar(lat0, lon0, DIA_REFERENCIA, h) for h in gg.HORARIOS]
        trechos = ler_trechos(arq, para_metros)
        print(f"{arq.name}: {len(trechos)} trechos, {len(predios)} prédios, {len(arvores)} árvores, {len(matas)} matas")
        for h, (az, el) in zip(gg.HORARIOS, sois):
            print(f"  {h}h: sol a {az:.0f}° de azimute e {el:.0f}° de elevação")
        todos.update(exposicao_dos_trechos(trechos, predios, arvores, matas, sois))

    destino = RAIZ / "data" / "sombra_trechos.csv"
    with destino.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["u", "v", *[f"s_{h}" for h in gg.HORARIOS]])
        for (u, v), s in todos.items():
            w.writerow([u, v, *s])
    print(f"{destino.relative_to(RAIZ)}: {len(todos)} trechos")
    for i, h in enumerate(gg.HORARIOS):
        media = sum(s[i] for s in todos.values()) / len(todos)
        sombreados = sum(1 for s in todos.values() if s[i] < 0.5) / len(todos)
        print(f"  {h}h: exposição média {media:.2f}; {sombreados:.0%} dos trechos com mais da metade na sombra")


if __name__ == "__main__":
    main()
