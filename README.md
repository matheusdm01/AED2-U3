# Roteiros culturais de Natal, caminhando na sombra

> Projeto final de DCA3702 (Algoritmos e Estrutura de Dados II, UFRN). Roteiros a pé pelos pontos turísticos e culturais de Natal, com rotas que levam em conta a sombra e o horário do dia.

**Página interativa** → `` · **Vídeo de apresentação (até 15 min)** → `https://youtu.be/LINK-DO-VIDEO`
Aplicação: [abrir mapa interativo](https://matheusdm01.github.io/AED2-U3/)
Vídeo de apresentação: link a inserir após a publicação.

Como executar
A página é estática, mas precisa ser servida por HTTP para carregar o arquivo de dados docs/data/grafo.json. Não abra index.html diretamente pelo gerenciador de arquivos.

Com Python 3 instalado:
git clone https://github.com/matheusdm01/AED2-U3.git
cd AED2-U3
python3 -m http.server 8000 --directory docs

Abra http://localhost:8000 no navegador. Para encerrar o servidor, pressione Ctrl+C no terminal.
O que é possível explorar
- Escolher uma área caminhável e um horário entre 9h e 16h.
- Comparar a rota mais curta com a rota que considera a exposição ao sol.
- Ajustar o peso da sombra (α) e observar como ele altera o custo das arestas.
- Comparar Dijkstra e A* pelo custo e pelo número de nós visitados.
- Calcular um corredor cultural usando Kruskal.
- Filtrar pontos gratuitos quando a informação estiver preenchida em data/pontos.csv.

## Equipe

| Nome completo | Matrícula | Participação no trabalho |
| --- | --- | --- |
| Matheus Dantas Melo | 20260000860 | A preencher |
| Larissa Soares de Souza | 20240078829 | A preencher |
| César Augusto Miranda Azevedo | 20240001224 | A preencher |

## O problema

Natal tem calçadas ruins, transporte público pouco valorizado e um patrimônio histórico (Ribeira, Cidade Alta, orla) pouco visitado, e andar a pé sob o sol de Natal desestimula quem poderia ocupar esses lugares. Este projeto modela as calçadas e os pontos de visitação como um grafo, com a exposição ao sol de cada trecho em cada horário, e responde a quatro perguntas:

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
| Área | Escolhe uma das áreas caminháveis (grupos de calçadas ligadas entre si que contêm pontos) | Modelagem do problema |
| Horário e peso da sombra | Move os controles e vê os trechos mudarem de cor, do verde (sombra) ao âmbar (sol), e o custo mudar | Efeito do peso nas arestas |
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
│   ├── img/                 fotos dos pontos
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

## Como publicar a página

1. Envie o repositório para o GitHub.
2. Abra **Settings → Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**, o ramo `main` e a pasta `/docs`.
4. Aguarde cerca de um minuto e acesse o endereço mostrado na mesma tela.
5. Atualize o link da página no topo deste README.

## Dados e licenças

| Item | Origem | Licença |
| --- | --- | --- |
| Malha de pedestres, prédios e árvores | [OpenStreetMap](https://www.openstreetmap.org/copyright), baixados pelo OSMnx (API Overpass) | ODbL |
| Coordenadas dos pontos | Nominatim (OpenStreetMap) e conferência manual | ODbL / autores |
| Fotos dos pontos | *A preencher: autor e licença de cada uma* | |
| Mapa da página | [Leaflet](https://leafletjs.com) 1.9.4, copiado para `docs/vendor/leaflet/` | BSD-2-Clause |
| Algoritmos e testes | Adaptados do repositório modelo da disciplina | MIT |
| Código deste repositório | Autores | MIT |

## Limitações

*A preencher. Pontos já conhecidos:*

- A exposição ao sol é uma estimativa com as premissas acima, e não uma simulação de sombra. Onde o OpenStreetMap tem poucas árvores e prédios mapeados, a sombra é subestimada.
- Só há caminhada: pontos de zonas diferentes (por exemplo, centro e Ponta Negra) não se ligam, e a página trata cada zona separadamente.
- Cada ponto é ligado ao nó de calçada mais próximo, e não à porta de entrada.
- O terreno é plano: o relevo não entra no custo.
- A qualidade da calçada (buracos, obstáculos, largura) não entra no custo.

## Declaração de uso de IA

O uso de IA é permitido no projeto, desde que declarado.

| Modelo | Etapa | Como foi usado | Como o resultado foi revisado |
| --- | --- | --- | --- |
| Claude (Anthropic), modelo Sonnet 5.5 | Planejamento e esqueleto do repositório | Pedido de um plano a partir do enunciado e do repositório modelo, e de um esqueleto com `pontos.csv`, notebook, `gerar_grafo.py`, algoritmos e testes | A preencher: como o grupo leu, executou e corrigiu |
| Claude (Anthropic), modelo Sonnet 5.5 | Algoritmos (`docs/js/algoritmos.js`) | Adaptação dos algoritmos do repositório modelo para custo em minutos com exposição ao sol | Testes contra o NetworkX (`pytest` e `npm test`); A preencher: demais conferências |
| Claude (Anthropic), modelo Sonnet 5.5 | Estimativa de sombra (`src/estimar_sombra.py`) | Pedido de um script que projeta a sombra de prédios e árvores do OSM nos trechos de calçada | Testes com geometrias sintéticas; A preencher: conferência com a realidade (por exemplo, comparar com fotos ou com a sombra no mapa em um horário) |

*Acrescente uma linha para cada nova etapa (página web, textos, vídeo) e para cada modelo usado.*

## Lista de conferência da entrega

- [ ] README com nome completo dos integrantes e a divisão do trabalho
- [ ] Link da página web funcionando
- [ ] Link do vídeo de até 15 minutos, com todos os integrantes e a câmera aberta
- [ ] Declaração de uso de IA preenchida
- [ ] Instruções para reproduzir os resultados
- [ ] Submissão feita com o link deste repositório
