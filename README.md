# Roteiros culturais de Natal, caminhando na sombra

> Projeto final de DCA3702 (Algoritmos e Estrutura de Dados II, UFRN). Roteiros a pé pelos pontos turísticos e culturais de Natal, com rotas que levam em conta a sombra e o horário do dia.

🔗 **Página interativa** → `https://matheusdm01.github.io/AED2-U3/` · 🎥 **Vídeo de apresentação (até 15 min)** → 

## Equipe

| Nome completo | Matrícula | Participação no trabalho |
| --- | --- | --- |
| Matheus Dantas Melo | 20260000860 | Grafo, algoritmos e testes |
| Larissa Soares de Souza | 20240078829 |Dados, sombra e página web |
| César Augusto Miranda Azevedo | 20240001224 | Documentação, resultados e vídeo |

## O problema

Natal enfrenta um processo contínuo de sucateamento da infraestrutura urbana. As calçadas são precárias e dificultam a circulação a pé, o espaço público é priorizado para os carros, o que agrava o trânsito, e o transporte coletivo segue negligenciado. Esse abandono também alcança os pontos turísticos e históricos da cidade, da orla de Ponta Negra ao Centro e à Ribeira, onde ficam marcos importantes da memória natalense que hoje são pouco valorizados e pouco ocupados pela população.

Diante desse cenário, este projeto propõe usar os algoritmos de grafos estudados em Algoritmos e Estruturas de Dados II para apoiar a visitação a pontos turísticos de Natal, gerando roteiros a pé. A intenção é incentivar o uso dos espaços públicos, tornar a cidade mais viva e fortalecer os laços sociais, enfraquecidos pela aceleração das rotinas.

Há, porém, um obstáculo concreto: caminhar sob o sol de Natal desestimula justamente quem poderia ocupar esses lugares. Por isso, o projeto modela as calçadas e os pontos de visitação como um grafo, atribuindo a cada trecho a sua exposição ao sol em cada horário, e busca responder a quatro perguntas:

1. Qual é a rota a pé mais curta entre dois pontos de visitação e qual é a mais sombreada, e como elas diferem ao longo do dia?
2. Quanto trabalho o A* economiza em relação ao Dijkstra para chegar à mesma resposta, e a heurística continua admissível com o custo de sombra?
3. Qual é o corredor cultural mínimo que conecta os pontos escolhidos, e quanto dele está exposto ao sol?
4. Quanto as rotas aumentam se só o corredor puder ser usado (fator de desvio)?

A rota existe entre pontos da **mesma zona**: pontos a mais de 2 km uns dos outros em cadeia ficam em zonas separadas, e não há caminhada entre zonas (veja Limitações).

## Como o grafo é modelado

- **Vértices:** nós da malha de pedestres do OpenStreetMap; cada ponto de visitação é ligado ao nó de calçada mais próximo.
- **Arestas:** trechos de calçada, com comprimento e uma exposição ao sol de 0 (sombra total) a 1 (sol pleno) para cada horário (9h, 12h e 16h).
- **Custo de cada aresta, em minutos:** `comprimento ÷ velocidade a pé (4,8 km/h) × (1 + α × exposição)`. O `α` e o horário são escolhidos na página; o horário é interpolado entre as horas calculadas. Com `α = 0` a rota é a mais curta; quanto maior o `α`, mais a rota troca distância por sombra.

## Como a sombra é estimada

`src/estimar_sombra.py` calcula a posição do sol (azimute e elevação) nos três horários para um dia de referência, projeta no chão a sombra de cada prédio e de cada árvore do OpenStreetMap, e mede em cada trecho a fração do comprimento que cai dentro de alguma sombra. É uma **estimativa**, com estas premissas:

- altura dos prédios: `height` do OSM; senão `building:levels` × 3 m; senão 6 m;
- árvores mapeadas: copa de raio `diameter_crown`/2 (padrão 3 m), altura `height` (padrão 7 m), copa a partir de 40% da altura;
- matas (`natural=wood`, `landuse=forest`): sombra total;
- só o que está no OpenStreetMap gera sombra: árvores, marquises e toldos não mapeados não contam;
- um único dia de referência (07/12/2026), horário local (UTC−3), sem nuvens.

## Algoritmos

- **Heap (fila de prioridade):** base do Dijkstra, do A* e das buscas do Kruskal.
- **Dijkstra:** menor custo entre dois pontos. Com `α = 0`, é a rota mais curta; com `α > 0`, a mais sombreada. Também roda de uma origem para todos os nós (usado no Kruskal).
- **A\*:** a heurística é a distância em linha reta dividida pela maior velocidade que o grafo permite. Como o custo de cada aresta é `comprimento ÷ velocidade × (1 + α × exposição)` e `α × exposição ≥ 0`, nenhuma aresta custa menos que sua distância em linha reta dividida por essa velocidade; assim a heurística é admissível e consistente, e o resultado é ótimo. Se a sombra entrasse como **desconto** (fator menor que 1), a heurística deixaria de ser admissível, a menos que fosse dividida pela velocidade efetiva máxima. A página só aceita `α ≥ 0`. Com `α` grande a heurística fica fraca e o A* perde a vantagem (veja Resultados). Uma heurística mais forte, como a de pontos de referência (ALT), seria uma extensão natural.
- **Kruskal:** Dijkstra a partir de cada ponto marcado dá os custos pela rede, que formam um grafo completo; o Kruskal escolhe as ligações e cada uma volta a ser um caminho de calçadas no mapa. É o "corredor cultural" mínimo e mostra quais trechos precisariam de sombra ou calçada prioritária. Ligar um subconjunto de pontos por dentro de uma rede é o problema da árvore de Steiner, e esse procedimento é a aproximação clássica, com custo no máximo o dobro do ótimo.

## O que a página permite

A página publicada em `docs/` roda inteira no navegador, sem servidor. Os cálculos ficam em `docs/js/algoritmos.js` e `docs/js/rotas.js`; a interface, em `docs/js/app.js`.

| Recurso | O que o visitante faz | Conteúdo da disciplina |
| --- | --- | --- |
| Horário e peso da sombra | Move os controles e vê o custo mudar; com "Mostrar as calçadas coloridas" ligado, vê os trechos mudarem de cor, do verde (sombra) ao âmbar (sol) | Efeito do peso nas arestas |
| Menor caminho | Clica em dois pontos e compara a rota mais curta com a mais sombreada (distância, tempo e % de sol) | Dijkstra |
| Dijkstra × A* | Compara o custo e os nós visitados e vê no mapa os nós explorados por cada algoritmo | A* e heurística admissível |
| Só gratuitos | Filtra os pontos pela coluna `gratuito` do `pontos.csv` | Restrições no grafo |
| Corredor cultural | Calcula o corredor mínimo e acompanha o Kruskal ligação por ligação (aceita ou descartada por fechar ciclo), com o sol e o fator de desvio | Dijkstra e Kruskal encadeados |

## Resultados

Os números abaixo são os do grafo publicado e podem ser reproduzidos com `npm run resultados`.

| Medida | Valor |
| --- | --- |
| Nós e arestas de calçada | 3.520 nós e 4.964 arestas |
| Pontos de visitação no grafo | 13 |
| Áreas caminháveis com pontos | zona-1 (8 pontos), zona-2 (3), zona-3 (1), zona-4 (1) |
| Exposição média ao sol (todos os trechos) | 9h: 0,96 · 12h: 0,97 · 16h: 0,82 |
| Rota Museu da Imprensa → Forte dos Reis Magos (16h, α = 4) | mais curta: 4,08 km, 51 min, 73% de sol; mais sombreada: 4,31 km, 54 min, 64% de sol |
| Corredor da zona-1 (16h, α = 4) | 28 ligações examinadas, 7 aceitas e 21 descartadas por fecharem ciclo; 9,63 km de calçada a cobrir, 74% de sol, fator de desvio 1,04× |

**A sombra só importa no fim da tarde.** O sol de Natal em dezembro fica alto: às 9h e às 12h quase todo trecho está exposto (média de 0,96 e 0,97) e a rota mais sombreada praticamente coincide com a mais curta. Às 16h, com o sol a 19° de elevação, a sombra dos prédios chega a 17 m e a rota mais sombreada reduz o sol do trajeto de 73% para 64% ao custo de 235 m a mais.

**O A\* perde a vantagem quando a sombra pesa.** Média sobre todos os pares de pontos da zona-1, às 16h:

| α | Dijkstra (nós) | A* (nós) | A* / Dijkstra |
| --- | --- | --- | --- |
| 0 (só distância) | 1119 | 505 | 45% |
| 1 | 1088 | 790 | 73% |
| 2 | 1078 | 872 | 81% |
| 4 | 1070 | 934 | 87% |
| 10 | 1066 | 996 | 93% |

A heurística precisa ser admissível, então só pode assumir o trecho mais barato por metro (um trecho na sombra total, a 80 m/min). Quase todo trecho está ao sol e custa até (1 + α) vezes mais, de modo que a heurística subestima cada vez mais o custo restante e o A* explora quase tudo. O resultado continua ótimo, mas a economia some.

## Ferramentas e bibliotecas

| Ferramenta | Papel na solução |
| --- | --- |
| OSMnx | Baixa a malha de pedestres (`walk`), os prédios e as árvores do OpenStreetMap e geocodifica os pontos |
| NetworkX | Lê as malhas `.graphml` e é a referência dos testes (Dijkstra e árvore geradora mínima) |
| Shapely e GeoPandas | Geometrias da estimativa de sombra: sombra dos prédios e das árvores, interseção com os trechos |
| folium | Conferência dos pontos no notebook de dados |
| Leaflet | Mapa interativo da página |
| pytest e `node --test` | Testes do código Python e do JavaScript |

## Estrutura do repositório

```
.
├── README.md
├── data/                    dados brutos e a origem de cada um
│   ├── pontos.csv
│   ├── grafos/              malhas de pedestres (.graphml) baixadas pelo notebook
│   ├── sombra_trechos.csv   exposição ao sol por trecho, gerada por src/estimar_sombra.py
│   └── README.md
├── notebooks/
│   └── 01_obter_dados.ipynb
├── src/
│   ├── estimar_sombra.py    sombra dos trechos
│   └── gerar_grafo.py       transforma os dados em docs/data/grafo.json
├── docs/                    página publicada pelo GitHub Pages
│   ├── index.html
│   ├── css/estilo.css
│   ├── img/                 logo e fotos dos pontos
│   ├── js/algoritmos.js     Heap, Dijkstra, A* e Kruskal
│   ├── js/rotas.js          áreas, comparação de rotas e corredor
│   ├── js/app.js            mapa e interface
│   ├── vendor/leaflet/      Leaflet 1.9.4, copiado para a página não depender de CDN
│   └── data/grafo.json      gerado por src/gerar_grafo.py
├── scripts/resultados.mjs   imprime os números da seção Resultados
├── tests/                   conferência dos algoritmos com o NetworkX
├── requirements.txt
└── package.json
```

## Como reproduzir

```bash
# 1. Obter os dados, estimar a sombra e gerar o grafo (notebook; precisa de internet)
pip install -r requirements-dados.txt
jupyter notebook notebooks/01_obter_dados.ipynb
# (ou, com as malhas já em data/grafos/:  python src/estimar_sombra.py && python src/gerar_grafo.py)

# 2. Abrir a página no computador (precisa de um servidor, não abre por duplo clique)
python -m http.server 8000 --directory docs
# depois acesse http://localhost:8000

# 3. Rodar os testes
pip install -r requirements.txt
python tests/test_grafo.py     # regrava o grafo de teste e a referência calculada pelo NetworkX
pytest                         # confere o grafo, a referência e a estimativa de sombra
npm test                       # confere Dijkstra, A* e Kruskal da página com a referência e testa a lógica da página
npm run resultados             # imprime os números da seção Resultados
```

## Dados e licenças

| Item | Origem | Licença |
| --- | --- | --- |
| Malha de pedestres, prédios e árvores | [OpenStreetMap](https://www.openstreetmap.org/copyright), baixados pelo OSMnx (API Overpass) | ODbL |
| Coordenadas dos pontos | Nominatim (OpenStreetMap) e conferência manual | ODbL / autores |
| Mapa da página | [Leaflet](https://leafletjs.com) 1.9.4, copiado para `docs/vendor/leaflet/` | BSD-2-Clause |
| Algoritmos e testes | Adaptados do repositório modelo da disciplina | MIT |
| Código deste repositório | Autores | MIT |

## Limitações

- A exposição ao sol é uma estimativa com as premissas acima, e não uma simulação de sombra. Onde o OpenStreetMap tem poucas árvores e prédios mapeados, a sombra é subestimada.
- Só há caminhada: pontos de zonas diferentes (por exemplo, centro e Ponta Negra) não se ligam, e a página trata cada zona separadamente.
- Cada ponto é ligado ao nó de calçada mais próximo, e não à porta de entrada.
- O terreno é plano: o relevo não entra no custo.
- A qualidade da calçada (buracos, obstáculos, largura) não entra no custo.

## Declaração de uso de IA

O uso de IA é permitido no projeto, desde que declarado.

| Modelo | Etapa | Como foi usado | Como o resultado foi revisado |
| --- | --- | --- | --- |
| Claude (Anthropic), modelo Sonnet 5.5 | Planejamento e esqueleto do repositório | Detalhamos o problema, catalogamos manualmente os locais a serem utilizados e enviamos o repositório modelo. Em seguida, pedimos um plano e um esqueleto com `pontos.csv`, notebook, `gerar_grafo.py`, algoritmos e testes | Conferimos se a estrutura atendia ao enunciado e se os testes executavam corretamente |
| Claude (Anthropic), modelos Fable 5.2 e Opus 5.5 | Notebook de obtenção dos dados | Pedido de um notebook para baixar os dados do OpenStreetMap das áreas de Natal e convertê-los em um grafo de pedestres | Executado no Colab, com correções a cada erro encontrado |
| Claude (Anthropic), modelo Sonnet 5.5 | Algoritmos (`docs/js/algoritmos.js`) | Adaptação dos algoritmos do repositório modelo para custo em minutos com exposição ao sol | Testes contra o NetworkX (`pytest` e `npm test`) |
| Claude (Anthropic), modelo Sonnet 5.5 | Página web e testes | Pedido de uma página interativa para escolher os locais, calcular os caminhos e montar as rotas turísticas | Resultados comparados com o NetworkX pelos testes em `tests/` e página conferida visualmente |
| Claude (Anthropic), modelo Sonnet 5.5 | Estimativa de sombra (`src/estimar_sombra.py`) | Pedido de um script que projeta a sombra de prédios e árvores do OSM nos trechos de calçada | Revisão qualitativa: integrantes do grupo visitaram alguns dos locais e confirmaram que o padrão de sombra por horário é condizente com o estimado. Limitação: o OSM não cobre todas as árvores, então a estimativa é aproximada |
| Claude (Anthropic), modelos Fable 5.2 e Sonnet 5.5 | Este README | Redação da primeira versão e revisão de trechos, como a seção do problema | Lido e ajustado pelos integrantes do grupo |
| Gemini (Google) | Logo da página | Criação da logo da página | Pedimos ajustes e conferimos visualmente se era condizente com os pontos turísticos reais |

