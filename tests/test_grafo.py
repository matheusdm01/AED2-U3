"""Confere a geração do grafo e os resultados de referência do NetworkX.

Execute com:  pytest
Os valores de referência gravados em tests/referencia.json (e o grafo de teste em
tests/grafo_teste.json) também são usados por tests/algoritmos.test.mjs, para garantir que
os algoritmos da página chegam aos mesmos resultados do NetworkX.
Para regravar:  python tests/test_grafo.py
"""

import json
import sys
from itertools import combinations
from pathlib import Path

import networkx as nx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fixture  # noqa: E402

AQUI = Path(__file__).resolve().parent
GRAFO = AQUI / "grafo_teste.json"
REFERENCIA = AQUI / "referencia.json"
PASSO = 8
# Cenários: (alfa, índice fracionário do horário, permitir ônibus, sol máximo em calçadas)
CENARIOS = [(0.0, 0, True, None), (2.0, 1, True, None), (3.0, 1.5, True, None),
            (2.0, 2, False, None), (1.0, 0, True, 0.8)]


def interpolar(sol, h):
    i = min(max(int(h), 0), len(sol) - 1)
    j = min(i + 1, len(sol) - 1)
    t = min(max(h - i, 0), 1)
    return sol[i] * (1 - t) + sol[j] * t


def digrafo(dados, alfa, h, onibus, sol_max):
    """Grafo dirigido do NetworkX com o mesmo custo da página: base × (1 + alfa × sol)."""
    v = dados["grafo"]["arestas"]
    g = nx.DiGraph()
    g.add_nodes_from(range(len(dados["grafo"]["nos"]) // 2))
    for k in range(0, len(v), PASSO):
        a, b, tipo, base = int(v[k]), int(v[k + 1]), int(v[k + 2]), v[k + 3]
        sol = interpolar(v[k + 5:k + PASSO], h)
        if tipo != 0 and not onibus:
            continue
        if tipo == 0 and sol_max is not None and sol > sol_max:
            continue
        custo = base * (1 + alfa * sol)
        g.add_edge(a, b, weight=custo)
        if tipo in (0, 1):
            g.add_edge(b, a, weight=custo)
    return g


def referencia(dados):
    terminais = [p["no"] for p in dados["pontos"]]
    saida = {"terminais": terminais, "cenarios": []}
    for alfa, h, onibus, sol_max in CENARIOS:
        g = digrafo(dados, alfa, h, onibus, sol_max)
        pares = []
        for s, t in combinations(terminais, 2):
            try:
                d = nx.dijkstra_path_length(g, s, t)
            except nx.NetworkXNoPath:
                d = None
            pares.append({"origem": s, "destino": t, "custo": d})
        completo = nx.Graph()
        completo.add_nodes_from(range(len(terminais)))
        for (i, a), (j, b) in combinations(enumerate(terminais), 2):
            p = next(x for x in pares if x["origem"] == a and x["destino"] == b)
            if p["custo"] is not None:
                completo.add_edge(i, j, weight=p["custo"])
        agm = nx.minimum_spanning_tree(completo, algorithm="kruskal")
        saida["cenarios"].append({"alfa": alfa, "hora": h, "permitirOnibus": onibus,
                                  "solMaxima": sol_max, "pares": pares,
                                  "kruskal": {"aceitas": agm.number_of_edges(), "peso": agm.size(weight="weight")}})
    return saida


def test_grafo_de_teste_esta_atualizado():
    """Se falhar, rode `python tests/test_grafo.py` para regravar o grafo e a referência."""
    salvo = json.loads(GRAFO.read_text(encoding="utf-8"))
    atual = json.loads(json.dumps(fixture.gerar()))
    for d in (salvo, atual):
        d["meta"].pop("gerado_em")      # a data muda todo dia e não faz parte do que se confere
    assert atual == salvo


def test_referencia_esta_atualizada():
    salva = json.loads(REFERENCIA.read_text(encoding="utf-8"))
    atual = json.loads(json.dumps(referencia(json.loads(GRAFO.read_text(encoding="utf-8")))))
    assert atual == salva


def test_onibus_encurta_alguma_rota():
    """Sem isso, os testes não exercitariam embarque, viagem e desembarque."""
    ref = json.loads(REFERENCIA.read_text(encoding="utf-8"))
    com, sem = ref["cenarios"][1], ref["cenarios"][3]
    ganhos = [a["custo"] < b["custo"] - 1e-9 for a, b in zip(com["pares"], sem["pares"]) if b["custo"]]
    assert any(ganhos)


def test_todo_ponto_esta_ligado_a_malha():
    d = json.loads(GRAFO.read_text(encoding="utf-8"))
    assert all(p["distancia_a_malha_m"] < 1 for p in d["pontos"])
    assert d["meta"]["avisos"] == []


if __name__ == "__main__":
    dados = json.loads(json.dumps(fixture.gerar()))
    GRAFO.write_text(json.dumps(dados, separators=(",", ":")), encoding="utf-8")
    REFERENCIA.write_text(json.dumps(referencia(dados), indent=1), encoding="utf-8")
    print("Gravados", GRAFO.name, "e", REFERENCIA.name)
