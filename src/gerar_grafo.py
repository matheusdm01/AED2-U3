"""Gera docs/data/grafo.json a partir dos dados em data/.

Entradas
  data/grafos/*.graphml     malha de pedestres de cada zona (baixada pelo notebook 01)
  data/pontos.csv           pontos de visitação, já com lat/lon (preenchidos pelo notebook 01)
  data/linhas_onibus.csv    paradas e tempos das linhas de ônibus escolhidas (opcional)
  data/sombra_trechos.csv   exposição ao sol por trecho e horário (gerado por src/estimar_sombra.py)

Saída
  docs/data/grafo.json      lido pela página e pelos testes

Uso:  python src/gerar_grafo.py

O custo de cada aresta é guardado como  base (minutos) × (1 + alfa × sol[horário]).
Sem data/sombra_trechos.csv, sol = 0 em todo trecho e o custo é só o tempo a pé (o script avisa).

Tipos de aresta:  0 calçada · 1 ônibus entre paradas · 2 embarque (calçada -> parada, com a
espera) · 3 desembarque (parada -> calçada). Embarque e desembarque têm sentido.
"""

from __future__ import annotations

import csv
import json
import math
from datetime import date
from pathlib import Path

import networkx as nx

RAIZ = Path(__file__).resolve().parent.parent
HORARIOS = [9, 12, 16]          # horas do dia para as quais há exposição ao sol
VEL_PE_M_MIN = 80.0             # 4,8 km/h
SOL_PADRAO = 0.0                # sem data/sombra_trechos.csv, a sombra fica desligada (exposição 0 em todo trecho)
TIPO_CALCADA, TIPO_ONIBUS, TIPO_EMBARQUE, TIPO_DESEMBARQUE = 0, 1, 2, 3
DESEMBARQUE_MIN = 0.1           # tempo mínimo para descer e voltar à calçada
LIMITE_PONTO_M = 300.0          # além disso o ponto fica de fora do grafo (a malha da zona não o cobre; rode o notebook 01)


def ler_csv(caminho: Path) -> list[dict]:
    if not caminho.exists():
        return []
    with caminho.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def carregar_malha(pasta: Path) -> nx.Graph:
    """Junta os .graphml das zonas num grafo simples não direcionado (maior componente de cada zona)."""
    total = nx.Graph()
    for arq in sorted(pasta.glob("*.graphml")):
        g = nx.read_graphml(arq)
        simples = nx.Graph()
        for n, d in g.nodes(data=True):
            simples.add_node(str(n), x=float(d["x"]), y=float(d["y"]))
        for u, v, d in g.edges(data=True):
            c = float(d["length"])
            u, v = str(u), str(v)
            if u == v:
                continue
            if simples.has_edge(u, v):
                c = min(c, simples[u][v]["length"])
            simples.add_edge(u, v, length=c)
        maior = max(nx.connected_components(simples), key=len)
        total = nx.compose(total, simples.subgraph(maior).copy())
    return total


def projetar(lat: float, lon: float, lat0: float, lon0: float) -> tuple[float, float]:
    """Projeção equiretangular, em metros, boa para uma cidade."""
    return ((lon - lon0) * 111_320 * math.cos(math.radians(lat0)), (lat - lat0) * 110_540)


def mais_proximo(xy: tuple[float, float], nos: dict[str, tuple[float, float]]) -> tuple[str, float]:
    melhor = min(nos, key=lambda n: (nos[n][0] - xy[0]) ** 2 + (nos[n][1] - xy[1]) ** 2)
    return melhor, math.hypot(nos[melhor][0] - xy[0], nos[melhor][1] - xy[1])


def construir(malha: nx.Graph, pontos: list[dict], linhas: list[dict],
              sombra: dict[tuple[str, str], list[float]] | None = None) -> dict:
    """Monta o dicionário do grafo.json. Não lê nem escreve arquivos (os testes usam esta função)."""
    ids = sorted(malha.nodes)
    lat0 = sum(malha.nodes[n]["y"] for n in ids) / len(ids)
    lon0 = sum(malha.nodes[n]["x"] for n in ids) / len(ids)
    xy = {n: projetar(malha.nodes[n]["y"], malha.nodes[n]["x"], lat0, lon0) for n in ids}
    indice = {n: i for i, n in enumerate(ids)}
    coords = [(malha.nodes[n]["y"], malha.nodes[n]["x"]) for n in ids]
    nos = [v for n in ids for v in xy[n]]
    arestas: list[list[float]] = []
    avisos: list[str] = []

    def sol_do_trecho(u: str, v: str) -> list[float]:
        if sombra is None:
            return [SOL_PADRAO] * len(HORARIOS)
        return sombra.get((u, v)) or sombra.get((v, u)) or [SOL_PADRAO] * len(HORARIOS)

    for u, v, d in malha.edges(data=True):
        c = d["length"]
        arestas.append([indice[u], indice[v], TIPO_CALCADA, c / VEL_PE_M_MIN, c, *sol_do_trecho(u, v)])

    def sol_do_no(n: str) -> list[float]:
        vizinhos = [sol_do_trecho(n, m) for m in malha[n]]
        return [sum(s[h] for s in vizinhos) / len(vizinhos) for h in range(len(HORARIOS))]

    # pontos de visitação -> nó mais próximo da malha
    saida_pontos = []
    for p in pontos:
        if not p.get("lat") or not p.get("lon"):
            avisos.append(f"ponto sem coordenadas, ignorado: {p['id']}")
            continue
        lat, lon = float(p["lat"]), float(p["lon"])
        n, dist = mais_proximo(projetar(lat, lon, lat0, lon0), xy)
        if dist > LIMITE_PONTO_M:
            avisos.append(f"ponto fora da malha, ignorado: {p['id']} está a {dist:.0f} m da calçada mais próxima "
                          "(baixe a malha da zona de novo: notebook 01, seções 2 e 3)")
            continue
        saida_pontos.append({
            "id": p["id"], "nome": p["nome"], "categoria": p.get("categoria", ""),
            "gratuito": {"sim": True, "nao": False}.get((p.get("gratuito") or "").strip().lower()),
            "zona": p.get("zona", ""), "lat": lat, "lon": lon, "foto": p.get("foto", ""),
            "foto_credito": p.get("foto_credito", ""),
            "descricao": p.get("descricao", ""), "o_que_fazer": p.get("o_que_fazer", ""),
            "horario": p.get("horario", ""), "valor": p.get("valor", ""), "fonte_info": p.get("fonte_info", ""),
            "no": indice[n], "distancia_a_malha_m": round(dist, 1),
        })

    # linhas de ônibus: um nó por (linha, parada); o embarque paga metade do intervalo
    por_linha: dict[str, list[dict]] = {}
    for r in linhas:
        por_linha.setdefault(r["linha"], []).append(r)
    saida_paradas = []
    for nome_linha, paradas in por_linha.items():
        paradas.sort(key=lambda r: int(r["ordem"]))
        anterior = None
        for r in paradas:
            lat, lon = float(r["lat"]), float(r["lon"])
            x, y = projetar(lat, lon, lat0, lon0)
            calcada, dist = mais_proximo((x, y), xy)
            if dist > LIMITE_PONTO_M:
                avisos.append(f"parada {nome_linha}/{r['parada']} a {dist:.0f} m da malha")
            i = len(nos) // 2
            nos.extend([x, y])
            coords.append((lat, lon))
            andar = dist / VEL_PE_M_MIN
            espera = float(r["intervalo_min"]) / 2
            arestas.append([indice[calcada], i, TIPO_EMBARQUE, espera + andar, dist, *sol_do_no(calcada)])
            arestas.append([i, indice[calcada], TIPO_DESEMBARQUE, DESEMBARQUE_MIN + andar, dist, 0, 0, 0])
            if anterior is not None:
                (ia, xa, ya) = anterior
                compr = math.hypot(x - xa, y - ya)
                arestas.append([ia, i, TIPO_ONIBUS, float(r["min_desde_anterior"]), compr, 0, 0, 0])
            anterior = (i, x, y)
            saida_paradas.append({"no": i, "linha": nome_linha, "nome": r["parada"], "lat": lat, "lon": lon})

    return {
        "meta": {
            "horarios": HORARIOS, "vel_pe_m_min": VEL_PE_M_MIN,
            "sombra": "desligada" if sombra is None else "arquivo",
            "gerado_em": date.today().isoformat(),
            "nos_de_calcada": len(ids), "avisos": avisos,
        },
        "grafo": {
            "nos": [round(v, 2) for v in nos],
            "coords": [[round(a, 6), round(b, 6)] for a, b in coords],
            "arestas": [round(v, 4) if isinstance(v, float) else v for a in arestas for v in a],
        },
        "pontos": saida_pontos,
        "paradas": saida_paradas,
    }


def ler_sombra(caminho: Path) -> dict[tuple[str, str], list[float]] | None:
    """data/sombra_trechos.csv: colunas u, v (ids OSM dos nós) e uma coluna s_<hora> por horário."""
    linhas = ler_csv(caminho)
    if not linhas:
        return None
    return {(r["u"], r["v"]): [float(r[f"s_{h}"]) for h in HORARIOS] for r in linhas}


def main() -> None:
    malha = carregar_malha(RAIZ / "data" / "grafos")
    if malha.number_of_nodes() == 0:
        raise SystemExit("Nenhum .graphml em data/grafos/. Rode antes o notebook notebooks/01_obter_dados.ipynb.")
    pontos = ler_csv(RAIZ / "data" / "pontos.csv")
    linhas = ler_csv(RAIZ / "data" / "linhas_onibus.csv")
    sombra = ler_sombra(RAIZ / "data" / "sombra_trechos.csv")
    saida = construir(malha, pontos, linhas, sombra)
    destino = RAIZ / "docs" / "data" / "grafo.json"
    destino.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    m = saida["meta"]
    print(f"{destino.relative_to(RAIZ)}: {len(saida['grafo']['nos']) // 2} nós, "
          f"{len(saida['grafo']['arestas']) // 8} arestas, {len(saida['pontos'])} pontos, {len(saida['paradas'])} paradas")
    if m["sombra"] == "desligada":
        print("ATENÇÃO: sem data/sombra_trechos.csv; exposição 0 em todo trecho, então as rotas ainda não "
              "refletem a sombra. Rode antes: python src/estimar_sombra.py")
    for a in m["avisos"]:
        print("aviso:", a)


if __name__ == "__main__":
    main()
