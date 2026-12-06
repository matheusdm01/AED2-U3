# Pendências (arquivo interno do grupo; apague antes da entrega se quiser)

## Feito
- [x] Algoritmos, testes (Python e Node), estimativa de sombra, grafo real gerado, página interativa (docs/)
- [x] Repositório: https://github.com/matheusdm01/AED2-U3 (criado; falta subir)

## Agora (até 06/12)
- [ ] Subir o projeto no repositório e ativar o Pages (Settings → Pages → Deploy from a branch → `main` → `/docs`); abrir https://matheusdm01.github.io/AED2-U3/ e testar uma rota
- [ ] `museu-if-cidade-alta`: coordenada ou tirar o ponto (hoje ele fica de fora do grafo)
- [ ] `gratuito` (sim/nao) e `foto` de cada ponto em `data/pontos.csv`; fotos em `docs/img/` (o filtro "Só gratuitos" da página fica desligado até alguém preencher)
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
