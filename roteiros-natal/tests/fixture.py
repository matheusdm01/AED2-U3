"""Grafo sintético usado nos testes: uma grade 6x6 com sombra variada, 5 pontos e uma linha de ônibus.

Não são dados de Natal. Serve só para conferir os algoritmos sem depender de download.
"""

import math
import random
import sys
from pathlib import Path

import networkx as nx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
import gerar_grafo as gg  # noqa: E402

LAT0, LON0 = -5.78, -35.20
PASSO_M = 100.0
N = 6


def grade() -> nx.Graph:
    g = nx.Graph()
    dlat = PASSO_M / 110_540
    dlon = PASSO_M / (111_320 * math.cos(math.radians(LAT0)))
    for i in range(N):
        for j in range(N):
            g.add_node(f"n{i}_{j}", x=LON0 + j * dlon, y=LAT0 + i * dlat)
    for i in range(N):
        for j in range(N):
            if i + 1 < N:
                g.add_edge(f"n{i}_{j}", f"n{i + 1}_{j}", length=PASSO_M)
            if j + 1 < N:
                g.add_edge(f"n{i}_{j}", f"n{i}_{j + 1}", length=PASSO_M)
    return g


def pontos(g: nx.Graph) -> list[dict]:
    celulas = [(0, 0), (0, 5), (5, 5), (3, 2), (5, 0)]
    return [{"id": f"p{k}", "nome": f"Ponto {k}", "categoria": "teste", "gratuito": "sim" if k % 2 == 0 else "nao",
             "zona": "teste", "lat": g.nodes[f"n{i}_{j}"]["y"], "lon": g.nodes[f"n{i}_{j}"]["x"], "foto": ""}
            for k, (i, j) in enumerate(celulas)]


def linhas(g: nx.Graph) -> list[dict]:
    """Linha fictícia ao longo da borda da grade: 1 minuto a cada 500 m, ônibus a cada 10 minutos."""
    percurso = [(0, 0), (0, 5), (5, 5), (5, 0)]
    return [{"linha": "TESTE", "ordem": str(k), "parada": f"Parada {k}", "lat": g.nodes[f"n{i}_{j}"]["y"],
             "lon": g.nodes[f"n{i}_{j}"]["x"], "min_desde_anterior": "0" if k == 0 else "1.5", "intervalo_min": "10"}
            for k, (i, j) in enumerate(percurso)]


def sombra(g: nx.Graph) -> dict:
    r = random.Random(7)
    return {(u, v): [round(r.random(), 3) for _ in gg.HORARIOS] for u, v in g.edges}


def gerar() -> dict:
    g = grade()
    return gg.construir(g, pontos(g), linhas(g), sombra(g))
