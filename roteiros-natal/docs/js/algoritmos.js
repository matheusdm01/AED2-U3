// Algoritmos de grafos da unidade: Dijkstra, A* e Kruskal, com custo em minutos.
//
// Adaptado do repositório modelo da disciplina (licença MIT): a fila de prioridade e a
// estrutura do Kruskal vêm de lá. O que muda aqui é o custo das arestas, que agora é
// tempo (caminhada com sombra, espera e viagem de ônibus), e a heurística do A*.
//
// Este módulo não depende da página. Por isso ele também roda no Node, e é assim que
// os testes em tests/ conferem os resultados com os do NetworkX.

/** Tipos de aresta. Embarque e desembarque têm sentido (a -> b); os demais são de mão dupla. */
export const TIPO = { CALCADA: 0, ONIBUS: 1, EMBARQUE: 2, DESEMBARQUE: 3 };
const COM_SENTIDO = (tipo) => tipo === TIPO.EMBARQUE || tipo === TIPO.DESEMBARQUE;
const E_TRANSPORTE = (tipo) => tipo !== TIPO.CALCADA;

/** Número de valores por aresta no vetor compacto: a, b, tipo, base_min, compr_m, sol[0..2]. */
export const PASSO_ARESTA = 8;

/** Fila de prioridade mínima (heap binário) com pares [prioridade, valor]. */
export class FilaMinima {
  constructor() { this.itens = []; }
  get tamanho() { return this.itens.length; }

  inserir(prioridade, valor) {
    const h = this.itens;
    h.push([prioridade, valor]);
    let i = h.length - 1;
    while (i > 0) {
      const pai = (i - 1) >> 1;
      if (h[pai][0] <= h[i][0]) break;
      [h[pai], h[i]] = [h[i], h[pai]];
      i = pai;
    }
  }

  remover() {
    const h = this.itens;
    const topo = h[0];
    const ultimo = h.pop();
    if (h.length > 0) {
      h[0] = ultimo;
      let i = 0;
      for (;;) {
        const e = 2 * i + 1, d = e + 1;
        let menor = i;
        if (e < h.length && h[e][0] < h[menor][0]) menor = e;
        if (d < h.length && h[d][0] < h[menor][0]) menor = d;
        if (menor === i) break;
        [h[menor], h[i]] = [h[i], h[menor]];
        i = menor;
      }
    }
    return topo;
  }
}

/**
 * Monta o grafo a partir dos vetores compactos do grafo.json.
 * nos: [x0, y0, x1, y1, ...] em metros.
 * arestas: [a, b, tipo, base_min, compr_m, sol0, sol1, sol2, ...] (PASSO_ARESTA valores por aresta).
 */
export function construirGrafo(nos, arestas) {
  const n = nos.length / 2;
  const adj = Array.from({ length: n }, () => []);
  const lista = [];
  for (let k = 0; k < arestas.length; k += PASSO_ARESTA) {
    const [a, b, tipo, base, compr] = arestas.slice(k, k + 5);
    const sol = arestas.slice(k + 5, k + PASSO_ARESTA);
    const id = lista.length;
    lista.push({ a, b, tipo, base, compr, sol });
    adj[a].push({ para: b, id });
    if (!COM_SENTIDO(tipo)) adj[b].push({ para: a, id });
  }
  return { n, nos, adj, arestas: lista };
}

/** Exposição ao sol (0 a 1) de uma aresta no horário h, que pode ser fracionário (interpola). */
export function solEm(aresta, h) {
  const s = aresta.sol;
  const i = Math.min(Math.max(Math.floor(h), 0), s.length - 1);
  const j = Math.min(i + 1, s.length - 1);
  const t = Math.min(Math.max(h - i, 0), 1);
  return s[i] * (1 - t) + s[j] * t;
}

/**
 * Custo da aresta em minutos: base × (1 + alfa × sol).
 * Para calçadas, base é o tempo a pé. Para ônibus, é o tempo de viagem. No embarque,
 * é metade do intervalo entre ônibus, e a exposição ao sol da parada encarece a espera.
 */
export function custoAresta(aresta, { alfa = 0, hora = 0 } = {}) {
  return aresta.base * (1 + alfa * solEm(aresta, hora));
}

/** A aresta pode ser usada nessas opções? (modo só a pé; trechos de calçada com sol demais) */
function permitida(aresta, { permitirOnibus = true, solMaxima = Infinity, hora = 0 } = {}) {
  if (!permitirOnibus && E_TRANSPORTE(aresta.tipo)) return false;
  if (aresta.tipo === TIPO.CALCADA && solEm(aresta, hora) > solMaxima) return false;
  return true;
}

function distanciaReta(nos, u, v) {
  return Math.hypot(nos[2 * u] - nos[2 * v], nos[2 * u + 1] - nos[2 * v + 1]);
}

/**
 * Maior velocidade (metros por minuto) que o grafo permite, em linha reta, com as opções dadas.
 * É o maior valor de (distância em linha reta entre as pontas) / (custo) entre as arestas
 * permitidas. Com ela, distância_reta / velocidade nunca superestima o tempo restante,
 * e a heurística do A* é admissível e consistente.
 */
export function velocidadeMaxima(grafo, opcoes = {}) {
  let vmax = 0;
  for (const e of grafo.arestas) {
    if (!permitida(e, opcoes)) continue;
    const c = custoAresta(e, opcoes);
    if (c > 0) vmax = Math.max(vmax, distanciaReta(grafo.nos, e.a, e.b) / c);
  }
  return vmax;
}

function reconstruir(anterior, origem, destino) {
  if (origem !== destino && anterior[destino] === -1) return [];
  const caminho = [destino];
  while (caminho[caminho.length - 1] !== origem) caminho.push(anterior[caminho[caminho.length - 1]]);
  return caminho.reverse();
}

/**
 * Busca de caminho mínimo com fila de prioridade.
 * Com heuristica nula é o Dijkstra; com uma heurística admissível é o A*.
 * Devolve o custo (minutos), o caminho (nós), as arestas usadas e a ordem de fechamento dos nós.
 */
function buscar(grafo, origem, destino, opcoes, heuristica) {
  const dist = new Float64Array(grafo.n).fill(Infinity);
  const anterior = new Int32Array(grafo.n).fill(-1);
  const arestaAnterior = new Int32Array(grafo.n).fill(-1);
  const fechado = new Uint8Array(grafo.n);
  const visitados = [];
  const fila = new FilaMinima();
  dist[origem] = 0;
  fila.inserir(heuristica ? heuristica(origem) : 0, origem);

  while (fila.tamanho > 0) {
    const [, u] = fila.remover();
    if (fechado[u]) continue;            // entrada antiga da fila, já superada
    fechado[u] = 1;
    visitados.push(u);
    if (u === destino) break;
    for (const { para: v, id } of grafo.adj[u]) {
      const e = grafo.arestas[id];
      if (fechado[v] || !permitida(e, opcoes)) continue;
      const nova = dist[u] + custoAresta(e, opcoes);
      if (nova < dist[v]) {
        dist[v] = nova;
        anterior[v] = u;
        arestaAnterior[v] = id;
        fila.inserir(nova + (heuristica ? heuristica(v) : 0), v);
      }
    }
  }
  const caminho = reconstruir(anterior, origem, destino);
  const arestas = [];
  for (let v = destino; caminho.length > 1 && v !== origem; v = anterior[v]) arestas.push(arestaAnterior[v]);
  return { custo: dist[destino], caminho, arestas: arestas.reverse(), visitados };
}

/** Dijkstra de uma origem a um destino. opcoes: { alfa, hora, permitirOnibus, solMaxima }. */
export function dijkstra(grafo, origem, destino, opcoes = {}) {
  return buscar(grafo, origem, destino, opcoes, null);
}

/**
 * A* com a heurística distância em linha reta / velocidade máxima do grafo.
 * Cada aresta custa pelo menos (distância em linha reta entre as pontas) / vmax, então a
 * heurística nunca superestima o custo restante. Com ônibus no grafo, vmax é a velocidade
 * do ônibus e a heurística fica mais fraca, e o A* visita mais nós do que só a pé.
 * Se alfa fosse negativo (sombra como desconto), a conta acima ainda vale porque vmax é
 * recalculado com o custo usado, mas a página só aceita alfa >= 0.
 */
export function aEstrela(grafo, origem, destino, opcoes = {}) {
  const vmax = velocidadeMaxima(grafo, opcoes);
  const heuristica = vmax > 0 ? (v) => distanciaReta(grafo.nos, v, destino) / vmax : null;
  return buscar(grafo, origem, destino, opcoes, heuristica);
}

/** Dijkstra sem destino: custo da origem a todos os nós, com predecessores para reconstruir caminhos. */
export function dijkstraCompleto(grafo, origem, opcoes = {}) {
  const dist = new Float64Array(grafo.n).fill(Infinity);
  const anterior = new Int32Array(grafo.n).fill(-1);
  const arestaAnterior = new Int32Array(grafo.n).fill(-1);
  const fechado = new Uint8Array(grafo.n);
  const fila = new FilaMinima();
  dist[origem] = 0;
  fila.inserir(0, origem);
  while (fila.tamanho > 0) {
    const [, u] = fila.remover();
    if (fechado[u]) continue;
    fechado[u] = 1;
    for (const { para: v, id } of grafo.adj[u]) {
      const e = grafo.arestas[id];
      if (fechado[v] || !permitida(e, opcoes)) continue;
      const nova = dist[u] + custoAresta(e, opcoes);
      if (nova < dist[v]) {
        dist[v] = nova;
        anterior[v] = u;
        arestaAnterior[v] = id;
        fila.inserir(nova, v);
      }
    }
  }
  return { dist, anterior, arestaAnterior };
}

/**
 * Algoritmo de Kruskal sobre uma lista de arestas {a, b, peso} com n vértices.
 * Usa união e busca (union-find) para detectar ciclos.
 * Devolve as arestas na ordem em que foram examinadas, cada uma marcada como
 * aceita ou descartada, para que a página consiga mostrar o passo a passo.
 */
export function kruskalDeArestas(n, arestas) {
  const pai = Int32Array.from({ length: n }, (_, i) => i);
  const posto = new Uint8Array(n);
  const achar = (x) => {
    while (pai[x] !== x) { pai[x] = pai[pai[x]]; x = pai[x]; }   // compressão de caminho
    return x;
  };

  const ordem = arestas.map((_, id) => id).sort((p, q) => arestas[p].peso - arestas[q].peso || p - q);
  const passos = [];
  let peso = 0, aceitas = 0;
  for (const id of ordem) {
    const { a, b, peso: w } = arestas[id];
    const ra = achar(a), rb = achar(b);
    const aceita = ra !== rb;
    if (aceita) {
      if (posto[ra] < posto[rb]) pai[ra] = rb;
      else if (posto[ra] > posto[rb]) pai[rb] = ra;
      else { pai[rb] = ra; posto[ra]++; }
      peso += w;
      aceitas++;
    }
    passos.push({ id, aceita });
  }
  return { passos, peso, aceitas, descartadas: passos.length - aceitas };
}

/**
 * Corredor mínimo que liga um conjunto de nós (os pontos de visitação escolhidos).
 *
 * 1. Dijkstra a partir de cada ponto dá o tempo pela rede (a pé e de ônibus) até os outros.
 * 2. Esses tempos formam um grafo completo só com os pontos.
 * 3. Kruskal escolhe as ligações desse grafo completo.
 * 4. Cada ligação aceita volta a ser um caminho de arestas do grafo original,
 *    com o tipo de cada trecho (a pé, ônibus) para a página colorir.
 *
 * O problema exato (árvore de Steiner) é difícil. Este procedimento é a aproximação
 * clássica, e o custo obtido é no máximo o dobro do ótimo.
 * Pares sem caminho entre si (peso infinito) ficam de fora do Kruskal.
 */
export function redeMinimaEntre(grafo, terminais, opcoes = {}) {
  const buscas = terminais.map((t) => dijkstraCompleto(grafo, t, opcoes));
  const pares = [];
  for (let i = 0; i < terminais.length; i++) {
    for (let j = i + 1; j < terminais.length; j++) {
      const peso = buscas[i].dist[terminais[j]];
      if (Number.isFinite(peso)) pares.push({ a: i, b: j, peso });
    }
  }
  const arvore = kruskalDeArestas(terminais.length, pares);

  const cobertas = new Set();
  const passos = arvore.passos.map(({ id, aceita }) => {
    const { a, b, peso } = pares[id];
    const arestas = [];
    if (aceita) {
      // volta do ponto b até o ponto a pelos predecessores da busca que partiu de a
      for (let v = terminais[b]; v !== terminais[a]; v = buscas[a].anterior[v]) {
        arestas.push(buscas[a].arestaAnterior[v]);
        cobertas.add(buscas[a].arestaAnterior[v]);
      }
    }
    return { a, b, peso, aceita, arestas };
  });
  const tempoCoberto = [...cobertas].reduce((s, id) => s + custoAresta(grafo.arestas[id], opcoes), 0);
  const aPe = [...cobertas].filter((id) => grafo.arestas[id].tipo === TIPO.CALCADA).length;
  return {
    passos,
    somaDasLigacoes: arvore.peso,
    aceitas: arvore.aceitas,
    descartadas: arvore.descartadas,
    arestasCobertas: [...cobertas],
    trechosAPe: aPe,
    trechosDeTransporte: cobertas.size - aPe,
    tempoCoberto,
  };
}

/**
 * Fator de desvio: quanto as rotas pela rede restrita às arestas dadas (por exemplo, o
 * corredor do Kruskal) custam a mais do que as rotas pelo grafo completo.
 * Devolve a média de custo_restrito / custo_livre sobre os pares de pontos alcançáveis nos dois casos.
 */
export function fatorDeDesvio(grafo, terminais, arestasPermitidas, opcoes = {}) {
  const livre = terminais.map((t) => dijkstraCompleto(grafo, t, opcoes));
  const ok = new Set(arestasPermitidas);
  const restrito = terminais.map((t) => dijkstraCompleto(
    { ...grafo, arestas: grafo.arestas.map((e, id) => (ok.has(id) ? e : { ...e, tipo: -1, base: Infinity })) },
    t, { ...opcoes, permitirOnibus: true }));
  let soma = 0, n = 0;
  for (let i = 0; i < terminais.length; i++) {
    for (let j = i + 1; j < terminais.length; j++) {
      const l = livre[i].dist[terminais[j]], r = restrito[i].dist[terminais[j]];
      if (Number.isFinite(l) && Number.isFinite(r) && l > 0) { soma += r / l; n++; }
    }
  }
  return n ? soma / n : NaN;
}

/**
 * Área alcançável: nós a até `limiteMin` minutos da origem (a pé e de ônibus, conforme as opções).
 * Um único Dijkstra da origem serve para qualquer limite, como 15 e 30 minutos.
 * Devolve cada nó alcançável com o tempo até ele, em ordem crescente de tempo.
 */
export function areaAlcancavel(grafo, origem, limiteMin, opcoes = {}) {
  const { dist } = dijkstraCompleto(grafo, origem, opcoes);
  const nos = [];
  for (let v = 0; v < grafo.n; v++) if (dist[v] <= limiteMin) nos.push({ no: v, minutos: dist[v] });
  return nos.sort((a, b) => a.minutos - b.minutos);
}

/**
 * Exposição média ao sol (0 a 1) de um conjunto de arestas no horário h, ponderada pelo comprimento
 * e contando só as calçadas. Serve para dizer o quanto do corredor do Kruskal está no sol.
 */
export function exposicaoMedia(grafo, idsArestas, h) {
  let comprimento = 0, exposto = 0;
  for (const id of idsArestas) {
    const e = grafo.arestas[id];
    if (e.tipo !== TIPO.CALCADA) continue;
    comprimento += e.compr;
    exposto += e.compr * solEm(e, h);
  }
  return comprimento > 0 ? exposto / comprimento : NaN;
}

/** Comprimento total, em metros, das calçadas de um conjunto de arestas (cada aresta conta uma vez). */
export function comprimentoTotal(grafo, idsArestas) {
  return [...new Set(idsArestas)].reduce((s, id) => s + (grafo.arestas[id].tipo === TIPO.CALCADA ? grafo.arestas[id].compr : 0), 0);
}
