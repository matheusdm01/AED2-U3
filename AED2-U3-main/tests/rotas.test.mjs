// Testa a lógica da página (docs/js/rotas.js) com o grafo publicado em docs/data/grafo.json.
// Execute com:  npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepararDados, indiceDeHorario, filtrarPontos, compararRotas, corredor } from '../docs/js/rotas.js';

const ler = (c) => JSON.parse(readFileSync(fileURLToPath(new URL(c, import.meta.url)), 'utf8'));
const json = ler('../docs/data/grafo.json');
const dados = prepararDados(json);
const maior = dados.areas[0];
const perto = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test('cada área reúne só pontos que se alcançam a pé', () => {
  assert.ok(dados.areas.length >= 1);
  for (const area of dados.areas) {
    assert.ok(area.pontos.length >= 1 && area.arestas.length >= 1);
    assert.ok(area.pontos.every((p) => p.comp === area.comp));
  }
  // as áreas não compartilham pontos
  const ids = dados.areas.flatMap((a) => a.pontos.map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, json.pontos.length);
});

test('a hora vira índice fracionário entre os horários calculados', () => {
  const h = [9, 12, 16];
  assert.equal(indiceDeHorario(8, h), 0);
  assert.equal(indiceDeHorario(9, h), 0);
  assert.equal(indiceDeHorario(12, h), 1);
  assert.equal(indiceDeHorario(16, h), 2);
  assert.equal(indiceDeHorario(18, h), 2);
  perto(indiceDeHorario(10.5, h), 0.5);
  perto(indiceDeHorario(14, h), 1.5);
});

test('o filtro de gratuitos só deixa passar quem está marcado como gratuito', () => {
  const ps = [{ gratuito: true }, { gratuito: false }, { gratuito: null }];
  assert.equal(filtrarPontos(ps, { soGratuitos: true }).length, 1);
  assert.equal(filtrarPontos(ps, { soGratuitos: false }).length, 3);
});

const cenarios = [[0, 16], [3, 16], [8, 16], [5, 12], [5, 9], [4, 14]];   // [alfa, hora do relógio]

test('em todos os pares de pontos, Dijkstra e A* têm o mesmo custo e a sombreada nunca tem mais minutos de sol', () => {
  let visD = 0, visA = 0, pares = 0;
  for (const area of dados.areas) {
    for (const [alfa, hora] of cenarios) {
      const indice = indiceDeHorario(hora, dados.horarios);
      for (let i = 0; i < area.pontos.length; i++) {
        for (let j = i + 1; j < area.pontos.length; j++) {
          const r = compararRotas(dados, area.pontos[i].no, area.pontos[j].no, { indice, alfa });
          assert.ok(r.sombreada.alcancavel && r.curta.alcancavel, 'pontos da mesma área devem se alcançar');
          perto(r.aEstrela.custo, r.sombreada.custo);
          // a mais curta é a de menor tempo; a sombreada troca tempo por sombra, mas nunca por mais sol
          assert.ok(r.curta.tempo <= r.sombreada.tempo + 1e-9);
          assert.ok(r.sombreada.minutosDeSol <= r.curta.minutosDeSol + 1e-9);
          if (alfa === 0) perto(r.sombreada.tempo, r.curta.tempo);
          visD += r.sombreada.visitados.length; visA += r.aEstrela.visitados.length; pares++;
        }
      }
    }
  }
  assert.ok(pares > 0);
  assert.ok(visA < visD, `A* ${visA} deveria visitar menos nós que Dijkstra ${visD}`);
});

test('a rota do A* começa na origem e termina no destino', () => {
  const [a, b] = [maior.pontos[0], maior.pontos[maior.pontos.length - 1]];
  const r = compararRotas(dados, a.no, b.no, { indice: 2, alfa: 4 });
  assert.equal(r.aEstrela.caminho[0], a.no);
  assert.equal(r.aEstrela.caminho.at(-1), b.no);
  assert.ok(r.velocidadeMaxima > 0);
});

test('o corredor da maior área liga todos os pontos, com n-1 ligações aceitas', () => {
  const n = maior.pontos.length;
  const c = corredor(dados, maior.pontos, { indice: 2, alfa: 4 });
  const nTerminais = new Set(maior.pontos.map((p) => p.no)).size;
  assert.equal(c.aceitas, nTerminais - 1);
  assert.equal(c.aceitas + c.descartadas, nTerminais * (nTerminais - 1) / 2);
  assert.ok(c.completo);
  assert.ok(c.comprimento > 0 && c.exposicao >= 0 && c.exposicao <= 1);
  assert.ok(c.fatorDeDesvio >= 1 - 1e-9, `fator ${c.fatorDeDesvio}`);
  assert.ok(c.tempoCoberto <= c.somaDasLigacoes + 1e-6);
  assert.ok(c.passos.every((p) => p.de && p.para));
  assert.ok(n >= 2);
});

test('o corredor devolve nulo com menos de dois pontos', () => {
  assert.equal(corredor(dados, maior.pontos.slice(0, 1), { indice: 0, alfa: 0 }), null);
  assert.equal(corredor(dados, [], { indice: 0, alfa: 0 }), null);
});

test('só com distância (alfa = 0) o A* economiza bastante; a sombra reduz essa vantagem', () => {
  const soma = (alfa) => {
    let d = 0, a = 0;
    const indice = indiceDeHorario(16, dados.horarios);
    for (let i = 0; i < maior.pontos.length; i++) {
      for (let j = i + 1; j < maior.pontos.length; j++) {
        const r = compararRotas(dados, maior.pontos[i].no, maior.pontos[j].no, { indice, alfa });
        d += r.semSombra.dijkstra; a += r.semSombra.aEstrela;
        if (alfa > 0) { d = d - r.semSombra.dijkstra + r.sombreada.visitados.length; a = a - r.semSombra.aEstrela + r.aEstrela.visitados.length; }
      }
    }
    return a / d;
  };
  const semSombra = soma(0), comSombra = soma(8);
  assert.ok(semSombra < 0.7, `com alfa = 0 o A* deveria visitar bem menos nós (razão ${semSombra})`);
  assert.ok(comSombra > semSombra, 'com sombra a heurística fica mais fraca e a razão aumenta');
  assert.ok(comSombra <= 1 + 1e-9);
});
