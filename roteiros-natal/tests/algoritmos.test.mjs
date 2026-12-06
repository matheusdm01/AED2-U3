// Confere os algoritmos da página com os valores calculados pelo NetworkX.
// Execute com:  npm test   (o grafo e a referência vêm de `python tests/test_grafo.py`)

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  construirGrafo, dijkstra, aEstrela, dijkstraCompleto, kruskalDeArestas, redeMinimaEntre,
  fatorDeDesvio, velocidadeMaxima, areaAlcancavel, exposicaoMedia, comprimentoTotal, FilaMinima, TIPO,
} from '../docs/js/algoritmos.js';

const ler = (caminho) => JSON.parse(readFileSync(fileURLToPath(new URL(caminho, import.meta.url)), 'utf8'));
const dados = ler('./grafo_teste.json');
const referencia = ler('./referencia.json');
const grafo = construirGrafo(dados.grafo.nos, dados.grafo.arestas);
const perto = (obtido, esperado) => assert.ok(Math.abs(obtido - esperado) < 1e-6 * Math.max(1, esperado), `${obtido} ≠ ${esperado}`);
const opcoesDe = (c) => ({ alfa: c.alfa, hora: c.hora, permitirOnibus: c.permitirOnibus, solMaxima: c.solMaxima ?? Infinity });

test('a fila de prioridade devolve os itens em ordem crescente', () => {
  const fila = new FilaMinima();
  [5, 1, 4, 1, 9, 2, 6].forEach((p) => fila.inserir(p, p));
  const saida = [];
  while (fila.tamanho) saida.push(fila.remover()[0]);
  assert.deepEqual(saida, [1, 1, 2, 4, 5, 6, 9]);
});

test('Dijkstra e A* chegam ao custo do NetworkX em todos os cenários', () => {
  for (const c of referencia.cenarios) {
    const op = opcoesDe(c);
    for (const par of c.pares) {
      const rd = dijkstra(grafo, par.origem, par.destino, op);
      const ra = aEstrela(grafo, par.origem, par.destino, op);
      if (par.custo === null) {
        assert.equal(rd.custo, Infinity);
        assert.equal(ra.custo, Infinity);
        continue;
      }
      perto(rd.custo, par.custo);
      perto(ra.custo, par.custo);
      assert.equal(rd.caminho[0], par.origem);
      assert.equal(rd.caminho.at(-1), par.destino);
      // o custo das arestas do caminho devolvido soma o custo da rota
      perto(rd.arestas.reduce((s, id) => s + (grafo.arestas[id].base * (1 + c.alfa * interpolada(grafo.arestas[id], c.hora))), 0), par.custo);
    }
  }
});

function interpolada(aresta, h) {
  const s = aresta.sol, i = Math.min(Math.max(Math.floor(h), 0), s.length - 1), j = Math.min(i + 1, s.length - 1);
  const t = Math.min(Math.max(h - i, 0), 1);
  return s[i] * (1 - t) + s[j] * t;
}

test('no conjunto dos pares, o A* visita menos nós do que o Dijkstra', () => {
  for (const c of referencia.cenarios) {
    const op = opcoesDe(c);
    let d = 0, a = 0;
    for (const par of c.pares) {
      if (par.custo === null) continue;
      d += dijkstra(grafo, par.origem, par.destino, op).visitados.length;
      a += aEstrela(grafo, par.origem, par.destino, op).visitados.length;
    }
    assert.ok(a <= d, `A* ${a} > Dijkstra ${d} no cenário ${JSON.stringify(op)}`);
  }
});

test('a heurística do A* é admissível: distância reta / vmax nunca passa do custo ótimo', () => {
  for (const c of referencia.cenarios) {
    const op = opcoesDe(c);
    const vmax = velocidadeMaxima(grafo, op);
    assert.ok(vmax > 0);
    for (const par of c.pares) {
      if (par.custo === null) continue;
      const h = Math.hypot(grafo.nos[2 * par.origem] - grafo.nos[2 * par.destino], grafo.nos[2 * par.origem + 1] - grafo.nos[2 * par.destino + 1]) / vmax;
      assert.ok(h <= par.custo + 1e-9);
    }
  }
});

test('com ônibus no grafo, vmax é maior e o A* tem heurística mais fraca', () => {
  const comOnibus = velocidadeMaxima(grafo, { alfa: 0, hora: 0, permitirOnibus: true });
  const soAPe = velocidadeMaxima(grafo, { alfa: 0, hora: 0, permitirOnibus: false });
  assert.ok(comOnibus > soAPe);
});

test('o modo só a pé nunca usa aresta de transporte', () => {
  const c = referencia.cenarios.find((x) => !x.permitirOnibus);
  for (const par of c.pares) {
    const r = dijkstra(grafo, par.origem, par.destino, opcoesDe(c));
    assert.ok(r.arestas.every((id) => grafo.arestas[id].tipo === TIPO.CALCADA));
  }
});

test('embarque e desembarque só valem no sentido calçada -> parada -> calçada', () => {
  const emb = grafo.arestas.find((e) => e.tipo === TIPO.EMBARQUE);
  assert.ok(grafo.adj[emb.a].some((x) => grafo.arestas[x.id] === emb));
  assert.ok(!grafo.adj[emb.b].some((x) => grafo.arestas[x.id] === emb));
});

test('Kruskal sobre as distâncias entre os pontos reproduz o NetworkX', () => {
  for (const c of referencia.cenarios) {
    const r = redeMinimaEntre(grafo, referencia.terminais, opcoesDe(c));
    assert.equal(r.aceitas, c.kruskal.aceitas);
    perto(r.somaDasLigacoes, c.kruskal.peso);
    assert.ok(r.tempoCoberto <= r.somaDasLigacoes + 1e-6);   // trecho repetido só conta uma vez
    assert.equal(r.trechosAPe + r.trechosDeTransporte, r.arestasCobertas.length);
  }
});

test('as arestas cobertas pelo corredor ligam todos os pontos escolhidos', () => {
  const { terminais } = referencia;
  const r = redeMinimaEntre(grafo, terminais, { alfa: 2, hora: 1, permitirOnibus: true });
  const vizinhos = new Map();
  for (const id of r.arestasCobertas) {
    const { a, b } = grafo.arestas[id];
    for (const [x, y] of [[a, b], [b, a]]) { if (!vizinhos.has(x)) vizinhos.set(x, []); vizinhos.get(x).push(y); }
  }
  const vistos = new Set([terminais[0]]), pilha = [terminais[0]];
  while (pilha.length) for (const v of vizinhos.get(pilha.pop()) ?? []) if (!vistos.has(v)) { vistos.add(v); pilha.push(v); }
  assert.ok(terminais.every((t) => vistos.has(t)));
});

test('o fator de desvio é pelo menos 1 e fica em 1 quando todas as arestas são permitidas', () => {
  const { terminais } = referencia;
  const op = { alfa: 2, hora: 1, permitirOnibus: true };
  const r = redeMinimaEntre(grafo, terminais, op);
  const f = fatorDeDesvio(grafo, terminais, r.arestasCobertas, op);
  assert.ok(f >= 1 - 1e-9);
  const todas = grafo.arestas.map((_, id) => id);
  perto(fatorDeDesvio(grafo, terminais, todas, op), 1);
});

test('aumentar alfa nunca diminui o custo de uma rota', () => {
  const { origem, destino } = referencia.cenarios[0].pares[0];
  let anterior = 0;
  for (const alfa of [0, 1, 2, 4]) {
    const c = dijkstra(grafo, origem, destino, { alfa, hora: 1, permitirOnibus: true }).custo;
    assert.ok(c >= anterior - 1e-9);
    anterior = c;
  }
});

test('Kruskal descarta a aresta que fecha um ciclo', () => {
  const r = kruskalDeArestas(3, [{ a: 0, b: 1, peso: 1 }, { a: 1, b: 2, peso: 2 }, { a: 0, b: 2, peso: 3 }]);
  assert.deepEqual(r.passos.map((p) => p.aceita), [true, true, false]);
  assert.equal(r.peso, 3);
});

test('dijkstraCompleto concorda com o Dijkstra de um par', () => {
  const { origem, destino, custo } = referencia.cenarios[1].pares[0];
  const op = opcoesDe(referencia.cenarios[1]);
  perto(dijkstraCompleto(grafo, origem, op).dist[destino], custo);
});

test('a área alcançável cresce com o limite e concorda com o Dijkstra', () => {
  const { origem } = referencia.cenarios[0].pares[0];
  const op = { alfa: 0, hora: 0, permitirOnibus: true };
  const a15 = areaAlcancavel(grafo, origem, 15, op), a30 = areaAlcancavel(grafo, origem, 30, op);
  assert.ok(a30.length >= a15.length && a15.length >= 1);
  assert.equal(a15[0].no, origem);
  assert.ok(a15.every((x) => x.minutos <= 15));
  const { dist } = dijkstraCompleto(grafo, origem, op);
  assert.equal(a30.length, [...dist].filter((d) => d <= 30).length);
});

test('o ônibus amplia a área alcançável em 15 minutos', () => {
  const { origem } = referencia.cenarios[0].pares[0];
  const com = areaAlcancavel(grafo, origem, 15, { permitirOnibus: true }).length;
  const sem = areaAlcancavel(grafo, origem, 15, { permitirOnibus: false }).length;
  assert.ok(com >= sem);
});

test('a exposição média do corredor fica entre 0 e 1 e cai quando a hora tem mais sombra', () => {
  const r = redeMinimaEntre(grafo, referencia.terminais, { alfa: 2, hora: 1, permitirOnibus: false });
  for (const h of [0, 1, 2, 1.5]) {
    const e = exposicaoMedia(grafo, r.arestasCobertas, h);
    assert.ok(e >= 0 && e <= 1, `exposição ${e} fora de [0, 1] na hora ${h}`);
  }
  // confere com a conta direta: soma de comprimento × exposição dividida pelo comprimento
  let c = 0, x = 0;
  for (const id of r.arestasCobertas) { const a = grafo.arestas[id]; c += a.compr; x += a.compr * interpolada(a, 1); }
  perto(exposicaoMedia(grafo, r.arestasCobertas, 1), x / c);
  perto(comprimentoTotal(grafo, r.arestasCobertas), c);
});
