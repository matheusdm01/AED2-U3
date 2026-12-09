# Pendências (arquivo interno do grupo; apague antes da entrega se quiser)

## Feito
- [x] Algoritmos, testes (Python e Node), estimativa de sombra, grafo real gerado, página interativa (docs/)
- [x] Repositório: https://github.com/matheusdm01/AED2-U3 (criado; falta subir)

## Agora (até 06/12)
- [ ] Subir o projeto no repositório e ativar o Pages (Settings → Pages → Deploy from a branch → `main` → `/docs`); abrir https://matheusdm01.github.io/AED2-U3/ e testar uma rota
- [x] `museu-if-cidade-alta` saiu; entrou o Museu de Minérios do RN (IFRN), com coordenada da planilha
- [ ] **Baixar de novo as malhas** (notebook 01, seções 2 e 3 e depois a 4): 5 pontos novos ou com coordenada nova ficam fora das malhas atuais e estão de fora do `grafo.json` (Parque das Dunas, Via Costeira, NAC UFRN, Museu de Ciências Morfológicas, Parque Ecológico de Capim Macio). Precisa de internet (Overpass); depois `python src/estimar_sombra.py` e `python src/gerar_grafo.py`
- [x] `gratuito` e textos das fichas em `data/pontos.csv` (vieram da planilha)
- [ ] `foto` e `foto_credito` de cada ponto (a planilha tem só os links de busca no Wikimedia Commons); fotos em `docs/img/`
- [ ] Conferir os itens "a confirmar" da planilha (horários, valores, qual unidade do Sesc) e as categorias em branco do Centro de Turismo
- [ ] Depois de mudar `pontos.csv`: `python src/gerar_grafo.py`, `python tests/test_grafo.py`, `pytest`, `npm test`, `npm run resultados` e atualizar os números do README
- [ ] Validar a sombra: 2 ou 3 trechos conhecidos, ver se a exposição às 16h faz sentido no mapa
- [ ] Testar a página no celular e em outro navegador

## Até 09/12
- [ ] README: nomes e matrículas, divisão do trabalho, créditos das fotos, data do download do OpenStreetMap, limitações, declaração de IA (inclusive o modelo que a colega usou) e como o grupo revisou
- [ ] Vídeo (todos de câmera aberta, começando pela identificação do grupo e pela divisão do trabalho)
- [ ] Entregar o link do repositório até 09/12, 23h59

## Para explicar na demonstração (07/12)
- Como a sombra de um prédio é calculada e por que às 9h e 12h quase não há sombra
- Por que a heurística do A* é admissível e por que ela enfraquece quando α cresce
- Como o Kruskal é usado (Dijkstra entre os pontos, grafo completo, aproximação de Steiner)
