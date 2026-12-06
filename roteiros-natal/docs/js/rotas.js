// Lógica da página: prepara o grafo, compara rotas e calcula o corredor cultural.
// Não toca no DOM nem no mapa. Por isso roda no Node e é testada em tests/rotas.test.mjs.

import {
  construirGrafo, dijkstra, aEstrela, redeMinimaEntre, fatorDeDesvio,
  exposicaoMedia, comprimentoTotal, velocidadeMaxima,
} from './algoritmos.js';

/** Componentes conexos do grafo (união e busca). Devolve, para cada nó, o número do seu componente. */
function componentes(grafo) {
  const pai = Int32Array.from({ length: grafo.n }, (_, i) => i);
  const achar = (x) => {
    while (pai[x] !== x) { pai[x] = pai[pai[x]]; x = pai[x]; }
    return x;
  };
  for (const e of grafo.arestas) pai[achar(e.a)] = achar(e.b);
  return Int32Array.from({ length: grafo.n }, (_, i) => achar(i));
}

/**
 * Lê o grafo.json. Cada "área" é um conjunto de calçadas ligadas entre si que contém ao menos um ponto:
 * só existe rota a pé entre pontos da mesma área.
 */
export function prepararDados(json) {
  const grafo = construirGrafo(json.grafo.nos, json.grafo.arestas);
  const comp = componentes(grafo);
  const pontos = json.pontos.map((p, i) => ({ ...p, comp: comp[p.no], indice: i }));

  const arestasDaArea = new Map();
  grafo.arestas.forEach((e, id) => {
    const c = comp[e.a];
    if (!arestasDaArea.has(c)) arestasDaArea.set(c, []);
    arestasDaArea.get(c).push(id);
  });

  const grupos = new Map();
  for (const p of pontos) {
    if (!grupos.has(p.comp)) grupos.set(p.comp, []);
    grupos.get(p.comp).push(p);
  }
  const areas = [...grupos.entries()].map(([c, ps]) => {
    const nomes = [...new Set(ps.map((p) => p.zona).filter(Boolean))];
    return { comp: c, nome: nomes.join(' + ') || `área ${c}`, pontos: ps, arestas: arestasDaArea.get(c) ?? [] };
  }).sort((a, b) => b.pontos.length - a.pontos.length || a.nome.localeCompare(b.nome, 'pt-BR'));

  return { grafo, coords: json.grafo.coords, pontos, areas, horarios: json.meta.horarios, meta: json.meta };
}

/** Posição fracionária da hora (em horas do relógio) no vetor de horários em que há exposição calculada. */
export function indiceDeHorario(hora, horarios) {
  if (hora <= horarios[0]) return 0;
  const ult = horarios.length - 1;
  if (hora >= horarios[ult]) return ult;
  let i = 0;
  while (horarios[i + 1] <= hora) i++;
  return i + (hora - horarios[i]) / (horarios[i + 1] - horarios[i]);
}

/** Só os pontos gratuitos, quando o filtro está ligado. Pontos sem informação de gratuidade ficam de fora. */
export function filtrarPontos(pontos, { soGratuitos = false } = {}) {
  return soGratuitos ? pontos.filter((p) => p.gratuito === true) : pontos;
}

/** Comprimento (m), tempo a pé (min), exposição média ao sol (0 a 1) e minutos de sol de um caminho. */
function metricas(grafo, r, indice) {
  if (!Number.isFinite(r.custo)) return { alcancavel: false };
  const comprimento = r.arestas.reduce((s, id) => s + grafo.arestas[id].compr, 0);
  const tempo = r.arestas.reduce((s, id) => s + grafo.arestas[id].base, 0);
  const exposicao = r.arestas.length ? exposicaoMedia(grafo, r.arestas, indice) : 0;
  return {
    alcancavel: true, comprimento, tempo, exposicao,
    minutosDeSol: r.arestas.reduce((s, id) => {
      const e = grafo.arestas[id];
      return s + e.base * solInterpolado(e, indice);
    }, 0),
  };
}

function solInterpolado(aresta, h) {
  const s = aresta.sol;
  const i = Math.min(Math.max(Math.floor(h), 0), s.length - 1);
  const j = Math.min(i + 1, s.length - 1);
  const t = Math.min(Math.max(h - i, 0), 1);
  return s[i] * (1 - t) + s[j] * t;
}

/**
 * Compara, entre dois nós:
 *   curta      Dijkstra com alfa = 0 (só distância)
 *   sombreada  Dijkstra com o alfa escolhido
 *   aEstrela   A* com o mesmo custo da sombreada (chega ao mesmo custo, visitando menos nós)
 *   semSombra  nós visitados por Dijkstra e A* quando alfa = 0, para comparar
 */
export function compararRotas(dados, origem, destino, { indice, alfa }) {
  const { grafo } = dados;
  const opSombra = { alfa, hora: indice, permitirOnibus: false };
  const curta = dijkstra(grafo, origem, destino, { alfa: 0, hora: indice, permitirOnibus: false });
  const sombreada = dijkstra(grafo, origem, destino, opSombra);
  const aEstrelaR = aEstrela(grafo, origem, destino, opSombra);
  // mesma consulta só com distância (alfa = 0), para mostrar o que a sombra faz com a heurística do A*
  const aEstrelaCurta = aEstrela(grafo, origem, destino, { alfa: 0, hora: indice, permitirOnibus: false });
  const mesmoCaminho = curta.arestas.length === sombreada.arestas.length
    && curta.arestas.every((id, k) => id === sombreada.arestas[k]);
  return {
    curta: { ...curta, ...metricas(grafo, curta, indice) },
    sombreada: { ...sombreada, ...metricas(grafo, sombreada, indice) },
    aEstrela: { ...aEstrelaR, ...metricas(grafo, aEstrelaR, indice) },
    mesmoCaminho,
    semSombra: { dijkstra: curta.visitados.length, aEstrela: aEstrelaCurta.visitados.length },
    velocidadeMaxima: velocidadeMaxima(grafo, opSombra),
  };
}

/**
 * Corredor cultural: Dijkstra entre os pontos dados, grafo completo e Kruskal.
 * Devolve os passos do Kruskal com os nomes dos pontos e as medidas do corredor.
 */
export function corredor(dados, pontos, { indice, alfa }) {
  const { grafo } = dados;
  const op = { alfa, hora: indice, permitirOnibus: false };
  const terminais = [], nomes = [];
  for (const p of pontos) {
    const k = terminais.indexOf(p.no);
    if (k === -1) { terminais.push(p.no); nomes.push([p.nome]); } else nomes[k].push(p.nome);
  }
  if (terminais.length < 2) return null;
  const rede = redeMinimaEntre(grafo, terminais, op);
  const passos = rede.passos.map((s) => ({ ...s, de: nomes[s.a].join(' / '), para: nomes[s.b].join(' / ') }));
  return {
    terminais,
    passos,
    aceitas: rede.aceitas,
    descartadas: rede.descartadas,
    somaDasLigacoes: rede.somaDasLigacoes,
    tempoCoberto: rede.tempoCoberto,
    arestasCobertas: rede.arestasCobertas,
    comprimento: comprimentoTotal(grafo, rede.arestasCobertas),
    exposicao: rede.arestasCobertas.length ? exposicaoMedia(grafo, rede.arestasCobertas, indice) : 0,
    fatorDeDesvio: fatorDeDesvio(grafo, terminais, rede.arestasCobertas, op),
    completo: rede.aceitas === terminais.length - 1,
  };
}
