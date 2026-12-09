// Imprime os números do grafo publicado em docs/data/grafo.json, para colar no README.
// Execute com:  npm run resultados
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepararDados, indiceDeHorario, compararRotas, corredor } from '../docs/js/rotas.js';
import { dijkstra, aEstrela, exposicaoMedia } from '../docs/js/algoritmos.js';

const json = JSON.parse(readFileSync(fileURLToPath(new URL('../docs/data/grafo.json', import.meta.url)), 'utf8'));
const dados = prepararDados(json);
const { grafo } = dados;
const f = (x, c = 1) => x.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const maior = dados.areas[0];
const HORA = 16, ALFA = 4;
const indice = indiceDeHorario(HORA, dados.horarios);

console.log(`Grafo gerado em ${json.meta.gerado_em} (sombra: ${json.meta.sombra})\n`);
console.log('| Medida | Valor |\n| --- | --- |');
console.log(`| Nós e arestas de calçada | ${grafo.n} nós e ${grafo.arestas.length} arestas |`);
console.log(`| Pontos de visitação no grafo | ${dados.pontos.length} |`);
console.log(`| Áreas caminháveis com pontos | ${dados.areas.map((a) => `${a.nome} (${a.pontos.length})`).join(', ')} |`);
const expo = dados.horarios.map((h, i) => `${h}h: ${f(exposicaoMedia(grafo, grafo.arestas.map((_, id) => id), i), 2)}`);
console.log(`| Exposição média ao sol (todos os trechos) | ${expo.join(' · ')} |`);

const a = maior.pontos[0], b = maior.pontos[maior.pontos.length - 1];
const r = compararRotas(dados, a.no, b.no, { indice, alfa: ALFA });
console.log(`| Rota ${a.nome} → ${b.nome} (${HORA}h, α = ${ALFA}) | mais curta: ${f(r.curta.comprimento / 1000, 2)} km, ${f(r.curta.tempo, 0)} min, ${Math.round(r.curta.exposicao * 100)}% de sol; mais sombreada: ${f(r.sombreada.comprimento / 1000, 2)} km, ${f(r.sombreada.tempo, 0)} min, ${Math.round(r.sombreada.exposicao * 100)}% de sol |`);

const c = corredor(dados, maior.pontos, { indice, alfa: ALFA });
console.log(`| Corredor de ${maior.nome} (${HORA}h, α = ${ALFA}) | ${c.passos.length} ligações examinadas, ${c.aceitas} aceitas e ${c.descartadas} descartadas por fecharem ciclo; ${f(c.comprimento / 1000, 2)} km de calçada a cobrir, ${Math.round(c.exposicao * 100)}% de sol, fator de desvio ${f(c.fatorDeDesvio, 2)}× |`);

console.log(`\nA* em relação ao Dijkstra, média sobre todos os pares de pontos de ${maior.nome} (${HORA}h):\n`);
console.log('| α | Dijkstra (nós) | A* (nós) | A* / Dijkstra |\n| --- | --- | --- | --- |');
for (const alfa of [0, 1, 2, 4, 10]) {
  let d = 0, ae = 0, n = 0;
  for (let i = 0; i < maior.pontos.length; i++) for (let j = i + 1; j < maior.pontos.length; j++) {
    const op = { alfa, hora: indice, permitirOnibus: false };
    d += dijkstra(grafo, maior.pontos[i].no, maior.pontos[j].no, op).visitados.length;
    ae += aEstrela(grafo, maior.pontos[i].no, maior.pontos[j].no, op).visitados.length;
    n++;
  }
  console.log(`| ${alfa} | ${Math.round(d / n)} | ${Math.round(ae / n)} | ${Math.round((100 * ae) / d)}% |`);
}
