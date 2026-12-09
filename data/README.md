# Dados

| Arquivo | O que é | Como foi obtido |
| --- | --- | --- |
| `pontos.csv` | Pontos de visitação (museus, bibliotecas, parques, patrimônio, orla) | Planilha de fichas do grupo (dez/2026). Coordenadas copiadas do Google Maps (`fonte_coord = manual`). `gratuito` é `sim` ou `nao` (o detalhe, como o ingresso de R$ 1 do Parque das Dunas, fica em `valor`); `zona` é calculada pelo notebook 01; `descricao`, `o_que_fazer`, `horario`, `valor`, `fonte_info` e `foto_credito` aparecem na ficha do ponto na página. Onde a planilha diz "a confirmar", o texto foi mantido |
| `grafos/*.graphml` | Malha de pedestres de cada zona | OSMnx (`network_type="walk"`), API Overpass, pelo notebook `notebooks/01_obter_dados.ipynb` |
| `sombra_trechos.csv` | Exposição ao sol (0 a 1) de cada trecho de calçada às 9h, 12h e 16h | `python src/estimar_sombra.py` (premissas no README e no começo do script) |

`docs/data/grafo.json` é derivado destes arquivos e não deve ser editado à mão. Para atualizá-lo, rode `python src/gerar_grafo.py`.

## Formato de `sombra_trechos.csv`

`u,v,s_9,s_12,s_16`: `u` e `v` são os ids OSM dos nós das pontas do trecho e `s_<hora>` é a exposição ao sol, de 0 (sombra total) a 1 (sol pleno). Sem o arquivo, `gerar_grafo.py` usa exposição 0 em todo trecho e avisa.

## Fotos

Coloque em `docs/img/` e escreva na coluna `foto` do `pontos.csv` o caminho a partir de `docs/` (por exemplo `img/pinacoteca.jpg`). Prefira fotos tiradas pelo grupo ou do Wikimedia Commons, e registre autor e licença no README.

## Licenças

Os dados do [OpenStreetMap](https://www.openstreetmap.org/copyright) estão sob a licença ODbL. Quem reutilizar estes arquivos precisa manter o crédito aos colaboradores do OpenStreetMap.
