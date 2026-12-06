"""Testes da estimativa de sombra com geometrias sintéticas (não precisam de internet)."""

import math
import sys
from datetime import date
from pathlib import Path

import pytest
from shapely.geometry import LineString, Point, Polygon, box

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
import estimar_sombra as es  # noqa: E402

RUA = LineString([(0, 0), (100, 0)])


def exposicao(predios=(), arvores=(), matas=(), sol=(0, 45)):
    return es.exposicao_dos_trechos({("a", "b"): RUA}, list(predios), list(arvores), list(matas), [sol])[("a", "b")][0]


def test_posicao_solar_no_meio_do_dia_em_dezembro():
    # Natal fica em -5,8°; em 21/12 a declinação é de -23,4°, então a elevação máxima do dia é 90 - |-5,8 + 23,4| ≈ 72,4°
    maxima = max(es.posicao_solar(-5.8, -35.2, date(2026, 12, 21), h / 60)[1] for h in range(10 * 60, 13 * 60))
    assert maxima == pytest.approx(72.4, abs=0.5)


def test_sol_nasce_a_leste_e_se_poe_a_oeste():
    az_manha, el_manha = es.posicao_solar(-5.8, -35.2, date(2026, 12, 7), 9)
    az_tarde, el_tarde = es.posicao_solar(-5.8, -35.2, date(2026, 12, 7), 16)
    assert 90 < az_manha < 140 and el_manha > 30
    assert 220 < az_tarde < 290 and 10 < el_tarde < 30


def test_sombra_cai_do_lado_oposto_ao_sol():
    dx, dy = es.deslocamento_da_sombra(azimute=90, elevacao=45, altura=10)   # sol a leste
    assert dx == pytest.approx(-10) and dy == pytest.approx(0, abs=1e-9)     # sombra para oeste
    dx, dy = es.deslocamento_da_sombra(azimute=0, elevacao=45, altura=10)    # sol ao norte
    assert dy == pytest.approx(-10)


def test_sol_a_pino_faz_sombra_curta():
    dx, dy = es.deslocamento_da_sombra(azimute=100, elevacao=89, altura=10)
    assert math.hypot(dx, dy) < 0.3


PREDIO_AO_NORTE = Polygon([(40, 5), (60, 5), (60, 15), (40, 15)])   # 10 m de altura, 5 m ao norte da rua


def test_predio_ao_norte_sombreia_a_rua_quando_o_sol_esta_ao_norte():
    # sol ao norte (azimute 0) a 45°: sombra de 10 m para o sul, de y=5 a y=-5, cobrindo a rua entre x=40 e x=60
    assert exposicao([(PREDIO_AO_NORTE, 10)], sol=(0, 45)) == pytest.approx(0.8, abs=1e-3)


def test_predio_ao_norte_nao_sombreia_com_sol_ao_sul():
    assert exposicao([(PREDIO_AO_NORTE, 10)], sol=(180, 45)) == pytest.approx(1.0)


def test_predio_baixo_nao_alcanca_a_rua():
    # 4 m de altura e sol a 45°: a sombra tem 4 m e não passa dos 5 m que separam o prédio da rua
    assert exposicao([(PREDIO_AO_NORTE, 4)], sol=(0, 45)) == pytest.approx(1.0)


def test_arvore_sobre_a_rua_com_sol_a_pino_sombreia_o_diametro_da_copa():
    e = exposicao(arvores=[(20, 0, 3, 7)], sol=(90, 89.9))
    assert e == pytest.approx(1 - 6 / 100, abs=0.01)


def test_mata_sombreia_por_completo_o_trecho_que_atravessa():
    assert exposicao(matas=[box(-10, -10, 110, 10)]) == 0.0
    assert exposicao(matas=[box(0, -10, 50, 10)]) == pytest.approx(0.5, abs=1e-3)


def test_sem_nada_ao_redor_o_trecho_fica_no_sol():
    assert exposicao() == 1.0


def test_a_exposicao_fica_entre_0_e_1_e_a_sombra_nao_conta_duas_vezes():
    # duas árvores sobrepostas: a sobreposição não pode somar mais de 100% do trecho
    e = exposicao(arvores=[(50, 0, 60, 7), (52, 0, 60, 7)], sol=(90, 89.9))
    assert 0.0 <= e <= 1.0


def test_altura_do_predio_segue_as_tags():
    assert es.altura_do_predio({"height": "12 m"}) == 12
    assert es.altura_do_predio({"building:levels": "4"}) == 12
    assert es.altura_do_predio({}) == es.ALTURA_PREDIO_PADRAO_M
    assert es.altura_do_predio({"height": "alto"}) == es.ALTURA_PREDIO_PADRAO_M


def test_projecao_para_metros_mantem_distancias():
    f = es.projecao_para_metros(-5.8, -35.2)
    linha = es.projetar_geometria(LineString([(-35.2, -5.8), (-35.2 + 0.001, -5.8)]), f)   # 0,001° de longitude
    assert linha.length == pytest.approx(0.001 * 111_320 * math.cos(math.radians(-5.8)), rel=1e-3)


def test_ler_trechos_de_um_graphml_do_osmnx(tmp_path):
    """Lê um .graphml no formato do OSMnx (com e sem geometria curva) e junta os dois sentidos de cada rua."""
    import networkx as nx
    g = nx.MultiDiGraph(crs="EPSG:4326")
    g.add_node(1, x=-35.20, y=-5.80)
    g.add_node(2, x=-35.19, y=-5.80)
    g.add_node(3, x=-35.19, y=-5.79)
    g.add_edge(1, 2, length=1100.0)
    g.add_edge(2, 1, length=1100.0)
    g.add_edge(2, 3, length=1100.0, geometry="LINESTRING (-35.19 -5.80, -35.191 -5.795, -35.19 -5.79)")
    nx.write_graphml(g, tmp_path / "z.graphml")
    trechos = es.ler_trechos(tmp_path / "z.graphml", es.projecao_para_metros(-5.795, -35.195))
    assert len(trechos) == 2
    assert all(t.length > 0 for t in trechos.values())
    curvo = trechos[("2", "3")]
    assert len(curvo.coords) == 3


def test_classificar_elementos_do_osmnx():
    """Separa prédios, árvores e matas de um GeoDataFrame no formato devolvido por ox.features_from_bbox."""
    gpd = pytest.importorskip("geopandas")
    import pandas as pd
    f = es.projecao_para_metros(-5.795, -35.195)
    gdf = gpd.GeoDataFrame({
        "building": ["yes", None, None, None],
        "natural": [None, "tree", "wood", None],
        "landuse": [None, None, None, "forest"],
        "height": ["12 m", "9", None, None],
        "diameter_crown": [None, "8", None, None],
        "building:levels": [None, None, None, None],
        "geometry": [box(-35.1951, -5.7951, -35.1950, -5.7950), Point(-35.1949, -5.7949),
                     box(-35.196, -5.796, -35.195, -5.795), box(-35.194, -5.794, -35.193, -5.793)],
    }, crs="EPSG:4326")
    predios, arvores, matas = es.classificar_elementos(gdf, f)
    assert len(predios) == 1 and predios[0][1] == 12
    assert len(arvores) == 1 and arvores[0][2] == 4 and arvores[0][3] == 9      # raio = diâmetro da copa / 2
    assert len(matas) == 2
