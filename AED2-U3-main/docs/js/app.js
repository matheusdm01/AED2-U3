// Interface da página: mapa (Leaflet), controles e resultados.
// Os cálculos ficam em rotas.js e algoritmos.js; este arquivo só liga tudo ao DOM e ao mapa.
/* global L */

import { solEm } from './algoritmos.js';
import { prepararDados, indiceDeHorario, filtrarPontos, compararRotas, corredor } from './rotas.js';

const $ = (id) => document.getElementById(id);
const numero = (x, casas = 1) => x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const porcento = (x) => `${Math.round(x * 100)}%`;
const textoMetros = (m) => (m >= 1000 ? `${numero(m / 1000, 2)} km` : `${Math.round(m)} m`);
const textoMin = (min) => `${numero(min, min < 10 ? 1 : 0)} min`;
const textoHora = (h) => {
  const hh = Math.floor(h);
  return `${hh}:${String(Math.round((h - hh) * 60)).padStart(2, '0')}`;
};

const estado = {
  dados: null, area: null,
  origem: null, destino: null, fichaDe: null,
  hora: 16, alfa: 4,
  soGratuitos: false, mostrarSombra: false, mostrarExplorados: true, algoritmo: 'dijkstra',
  linhas: [], marcadores: new Map(),
  resultado: null,
  corredorAtivo: false, corredor: null, passo: 0,
};

let mapa, renderer;
const camada = {};
let temporizador = null;

/* ------------------------------------------------------------------ cores */

// 0 = sombra total (verde), 0,5 = intermediário, 1 = sol pleno (âmbar)
const PARADAS_COR = [[0, [21, 128, 61]], [0.5, [201, 184, 76]], [1, [233, 150, 45]]];
function corDoSol(s) {
  const x = Math.min(Math.max(s, 0), 1);
  for (let i = 1; i < PARADAS_COR.length; i++) {
    const [x1, c1] = PARADAS_COR[i];
    if (x <= x1) {
      const [x0, c0] = PARADAS_COR[i - 1];
      const t = (x - x0) / (x1 - x0);
      return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(',')})`;
    }
  }
  return `rgb(${PARADAS_COR.at(-1)[1].join(',')})`;
}

/* ------------------------------------------------------------------ início */

async function iniciar() {
  try {
    const resposta = await fetch('data/grafo.json');
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    estado.dados = prepararDados(await resposta.json());
  } catch (erro) {
    avisar([`Não foi possível carregar data/grafo.json (${erro.message}). Se abriu o arquivo direto do disco, use um servidor: python -m http.server 8000 --directory docs`]);
    return;
  }
  const { meta } = estado.dados;
  const avisos = [];
  if (meta.dados_sinteticos) avisos.push('Dados de teste: substitua docs/data/grafo.json pelo gerado com os dados de Natal.');
  if (meta.sombra === 'desligada') avisos.push('Sem estimativa de sombra: todo trecho está com exposição 0, então as rotas ignoram a sombra.');
  if (avisos.length) avisar(avisos);

  montarMapa();
  montarControles();
  usarTodosOsPontos();
}

function avisar(mensagens) {
  const el = $('aviso');
  el.hidden = false;
  el.replaceChildren(...mensagens.map((m) => Object.assign(document.createElement('p'), { textContent: m, style: 'margin:2px 0' })));
}

function montarMapa() {
  mapa = L.map('mapa', { zoomSnap: 0.25, preferCanvas: true });
  mapa.setView([-5.79, -35.2], 13);
  mapa.attributionControl.addAttribution('Dados © colaboradores do OpenStreetMap');
  renderer = L.canvas({ padding: 0.5 });
  camada.fundo = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  for (const nome of ['trechos', 'explorados', 'corredor', 'ligacoes', 'rota', 'pontos']) {
    camada[nome] = L.layerGroup().addTo(mapa);
  }
}

function montarControles() {
  const { pontos } = estado.dados;
  if (pontos.every((p) => p.gratuito === null || p.gratuito === undefined)) {
    $('soGratuitos').disabled = true;
    $('notaGratuitos').hidden = false;
    $('notaGratuitos').textContent = 'A gratuidade ainda não foi preenchida em data/pontos.csv, então o filtro está desligado.';
  }

  $('hora').addEventListener('input', (e) => { estado.hora = Number(e.target.value); aoMudarCusto(); });
  $('alfa').addEventListener('input', (e) => { estado.alfa = Number(e.target.value); aoMudarCusto(); });
  $('mostrarSombra').addEventListener('change', (e) => { estado.mostrarSombra = e.target.checked; desenharTrechos(); });
  $('fundo').addEventListener('change', (e) => {
    if (e.target.checked) { camada.fundo.addTo(mapa); camada.fundo.bringToBack(); } else camada.fundo.remove();
  });
  $('soGratuitos').addEventListener('change', (e) => { estado.soGratuitos = e.target.checked; atualizarPontos(); atualizarCorredor(); });
  $('origem').addEventListener('change', (e) => definirPonto('origem', e.target.value));
  $('destino').addEventListener('change', (e) => definirPonto('destino', e.target.value));
  $('inverter').addEventListener('click', () => {
    [estado.origem, estado.destino] = [estado.destino, estado.origem];
    aposSelecao(true);
  });
  $('limparRota').addEventListener('click', () => { estado.origem = null; estado.destino = null; aposSelecao(false); });
  $('mostrarExplorados').addEventListener('change', (e) => { estado.mostrarExplorados = e.target.checked; desenharExplorados(); });
  document.querySelectorAll('input[name="algo"]').forEach((el) => el.addEventListener('change', (e) => {
    estado.algoritmo = e.target.value;
    desenharExplorados();
  }));
  $('calcularCorredor').addEventListener('click', () => { estado.corredorAtivo = true; atualizarCorredor(true); });
  $('limparCorredor').addEventListener('click', () => { estado.corredorAtivo = false; atualizarCorredor(); });
  $('passo').addEventListener('input', (e) => { estado.passo = Number(e.target.value); desenharCorredor(); atualizarListaPassos(); });

  if ($('fundo').checked) { camada.fundo.addTo(mapa); camada.fundo.bringToBack(); }
  atualizarTextosDeCusto();
}

/* ------------------------------------------------------------------ área, trechos e pontos */

function indiceAtual() { return indiceDeHorario(estado.hora, estado.dados.horarios); }

/** A página não separa por zonas: mostra todos os pontos juntos. A rota só existe onde há calçada ligando os dois. */
function usarTodosOsPontos() {
  const { grafo, pontos } = estado.dados;
  estado.area = { pontos, arestas: grafo.arestas.map((_, id) => id) };
  estado.origem = null; estado.destino = null; estado.fichaDe = null;
  estado.corredorAtivo = false; estado.corredor = null;
  desenharTrechos();
  atualizarPontos();
  ajustarVistaDosPontos();
}

// Os trechos coloridos pela exposição ao sol só são desenhados quando o visitante pede (poluem o mapa).
function desenharTrechos() {
  camada.trechos.clearLayers();
  estado.linhas = [];
  if (!estado.mostrarSombra) return;
  const { grafo, coords } = estado.dados;
  for (const id of estado.area.arestas) {
    const e = grafo.arestas[id];
    const linha = L.polyline([coords[e.a], coords[e.b]], { renderer, weight: 2.6, opacity: 0.95, interactive: false });
    camada.trechos.addLayer(linha);
    estado.linhas.push({ e, linha });
  }
  recolorir();
}

function recolorir() {
  const indice = indiceAtual();
  for (const { e, linha } of estado.linhas) {
    linha.setStyle({ color: estado.mostrarSombra ? corDoSol(solEm(e, indice)) : '#9aa3ab' });
  }
}

function ajustarVistaDosPontos() {
  const limites = L.latLngBounds(estado.area.pontos.map((p) => [p.lat, p.lon]));
  mapa.fitBounds(limites, { padding: [30, 30], maxZoom: 17 });
}

function pontosVisiveis() { return filtrarPontos(estado.area.pontos, { soGratuitos: estado.soGratuitos }); }
function numeroDoPonto(p) { return estado.area.pontos.indexOf(p) + 1; }
function papelDoPonto(p) {
  if (estado.origem?.id === p.id) return 'origem';
  if (estado.destino?.id === p.id) return 'destino';
  return '';
}

function iconeDoPonto(p) {
  const papel = papelDoPonto(p);
  return L.divIcon({
    className: `pino ${papel}`.trim(), html: `<span>${numeroDoPonto(p)}</span>`, iconSize: [28, 28], iconAnchor: [14, 14],
  });
}

function atualizarPontos() {
  const { coords } = estado.dados;
  const visiveis = pontosVisiveis();
  if (estado.origem && !visiveis.includes(estado.origem)) estado.origem = null;
  if (estado.destino && !visiveis.includes(estado.destino)) estado.destino = null;
  if (estado.fichaDe && !visiveis.includes(estado.fichaDe)) estado.fichaDe = null;

  camada.pontos.clearLayers();
  camada.ligacoes.clearLayers();
  estado.marcadores.clear();
  for (const p of visiveis) {
    const marcador = L.marker([p.lat, p.lon], { icon: iconeDoPonto(p), title: p.nome, riseOnHover: true });
    marcador.bindTooltip(p.nome, { direction: 'top', offset: [0, -14] });
    marcador.on('click', () => clicarPonto(p));
    camada.pontos.addLayer(marcador);
    estado.marcadores.set(p.id, marcador);
    camada.ligacoes.addLayer(L.polyline([[p.lat, p.lon], coords[p.no]], {
      renderer, color: '#6b7785', weight: 1.5, dashArray: '3 4', interactive: false,
    }));
  }

  const lista = $('listaPontos');
  lista.replaceChildren(...visiveis.map((p) => {
    const li = document.createElement('li');
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.dataset.id = p.id;
    botao.append(
      Object.assign(document.createElement('span'), { className: 'num', textContent: String(numeroDoPonto(p)) }),
      document.createTextNode(p.nome),
      Object.assign(document.createElement('span'), { className: 'papel' }),
    );
    botao.addEventListener('click', () => clicarPonto(p));
    li.append(botao);
    return li;
  }));

  const preencher = (id, rotulo) => {
    const sel = $(id);
    sel.replaceChildren(
      Object.assign(document.createElement('option'), { value: '', textContent: rotulo }),
      ...visiveis.map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: p.nome })),
    );
  };
  preencher('origem', 'Escolha…');
  preencher('destino', 'Escolha…');

  const semInfo = estado.area.pontos.filter((p) => p.gratuito === null || p.gratuito === undefined).length;
  if (estado.soGratuitos && semInfo > 0) {
    $('notaGratuitos').hidden = false;
    $('notaGratuitos').textContent = `${semInfo} ${semInfo === 1 ? 'ponto sem' : 'pontos sem'} informação de gratuidade ficam de fora.`;
  } else if (!$('soGratuitos').disabled) {
    $('notaGratuitos').hidden = true;
  }
  aposSelecao(false);
}

/* ------------------------------------------------------------------ seleção de pontos */

function clicarPonto(p) {
  estado.fichaDe = p;
  if (!estado.origem || (estado.origem && estado.destino)) { estado.origem = p; estado.destino = null; }
  else if (p.id !== estado.origem.id) estado.destino = p;
  aposSelecao(true);
}

function definirPonto(qual, id) {
  const p = estado.area.pontos.find((x) => x.id === id) ?? null;
  estado[qual] = p;
  if (p) estado.fichaDe = p;
  aposSelecao(true);
}

function aposSelecao(ajustarVista) {
  for (const [id, marcador] of estado.marcadores) {
    const p = estado.area.pontos.find((x) => x.id === id);
    marcador.setIcon(iconeDoPonto(p));
  }
  document.querySelectorAll('#listaPontos li').forEach((li) => {
    const p = estado.area.pontos.find((x) => x.id === li.firstChild.dataset.id);
    const papel = papelDoPonto(p);
    li.className = papel;
    li.querySelector('.papel').textContent = papel === 'origem' ? 'Origem' : papel === 'destino' ? 'Destino' : '';
  });
  $('origem').value = estado.origem?.id ?? '';
  $('destino').value = estado.destino?.id ?? '';
  mostrarFicha();
  atualizarRota(ajustarVista);
  atualizarCorredor();
}

function mostrarFicha() {
  const p = estado.fichaDe;
  const el = $('ficha');
  if (!p) { el.hidden = true; return; }
  el.hidden = false;
  el.replaceChildren();
  if (p.foto) {
    const img = new Image();
    img.src = p.foto;
    img.alt = `Foto de ${p.nome}`;
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    el.append(img);
  }
  const selo = document.createElement('span');
  selo.className = `selo ${p.gratuito === true ? 'sim' : p.gratuito === false ? 'nao' : ''}`.trim();
  selo.textContent = p.gratuito === true ? 'Gratuito' : p.gratuito === false ? 'Pago' : 'Gratuidade não informada';
  const titulo = Object.assign(document.createElement('h3'), { textContent: p.nome });
  const categoria = Object.assign(document.createElement('p'), {
    textContent: p.categoria ? p.categoria.charAt(0).toUpperCase() + p.categoria.slice(1) : '',
  });
  const ligacao = Object.assign(document.createElement('p'), {
    textContent: `Ligado à calçada mais próxima a ${Math.round(p.distancia_a_malha_m)} m do ponto.`,
  });
  el.append(titulo, categoria, selo);
  if (p.descricao) el.append(Object.assign(document.createElement('p'), { textContent: p.descricao }));
  for (const [rotulo, texto] of [['O que fazer', p.o_que_fazer], ['Horário', p.horario], ['Valor', p.valor]]) {
    if (!texto) continue;
    const linha = document.createElement('p');
    linha.append(Object.assign(document.createElement('strong'), { textContent: `${rotulo}: ` }), texto);
    el.append(linha);
  }
  const links = (p.fonte_info || '').split(';').map((t) => t.trim().match(/^https?:\/\/\S+/)?.[0]).filter(Boolean);
  if (links.length) {
    const fontes = document.createElement('p');
    fontes.className = 'fontes';
    fontes.append('Fontes: ');
    links.forEach((url, i) => {
      if (i) fontes.append(' · ');
      fontes.append(Object.assign(document.createElement('a'), {
        href: url, textContent: new URL(url).hostname.replace(/^www\./, ''), target: '_blank', rel: 'noopener noreferrer',
      }));
    });
    el.append(fontes);
  }
  if (p.foto && p.foto_credito) el.append(Object.assign(document.createElement('p'), { textContent: `Foto: ${p.foto_credito}` }));
  el.append(ligacao);
}

/* ------------------------------------------------------------------ custo (horário e peso da sombra) */

function atualizarTextosDeCusto() {
  $('horaTexto').textContent = textoHora(estado.hora);
  $('alfaTexto').textContent = numero(estado.alfa, 1);
  $('notaAlfa').textContent = estado.alfa === 0
    ? 'Com α = 0 a rota considera só a distância.'
    : `Um minuto andando no sol pesa ${numero(1 + estado.alfa, 1)} vezes um minuto na sombra.`;
}

function aoMudarCusto() {
  atualizarTextosDeCusto();
  recolorir();
  atualizarRota(false);
  clearTimeout(temporizador);
  temporizador = setTimeout(() => atualizarCorredor(), 150);
}

/* ------------------------------------------------------------------ menor caminho */

function latlngsDoCaminho(caminho) { return caminho.map((n) => estado.dados.coords[n]); }

function atualizarRota(ajustarVista) {
  camada.rota.clearLayers();
  camada.explorados.clearLayers();
  const { origem, destino } = estado;
  if (!origem || !destino) {
    estado.resultado = null;
    $('resultadoRota').hidden = true;
    $('dicaRota').textContent = origem
      ? `Origem: ${origem.nome}. Agora escolha o destino.`
      : 'Clique em dois pontos no mapa ou na lista, ou escolha abaixo.';
    return;
  }
  $('dicaRota').textContent = 'Clique em outro ponto para começar uma nova rota.';

  const r = compararRotas(estado.dados, origem.no, destino.no, { indice: indiceAtual(), alfa: estado.alfa });
  estado.resultado = r;
  const el = $('resultadoRota');
  el.hidden = false;
  if (!r.sombreada.alcancavel) {
    $('textoRota').textContent = 'Não há caminho a pé entre esses dois pontos: nenhuma calçada do mapa baixado liga os dois.';
    return;
  }

  camada.rota.addLayer(L.polyline(latlngsDoCaminho(r.sombreada.caminho), { renderer, color: '#7c3aed', weight: 6, opacity: 0.9, lineCap: 'round', interactive: false }));
  camada.rota.addLayer(L.polyline(latlngsDoCaminho(r.curta.caminho), { renderer, color: '#1d4ed8', weight: 4, opacity: 1, dashArray: '1 9', lineCap: 'round', interactive: false }));

  $('curtaDist').textContent = textoMetros(r.curta.comprimento);
  $('curtaTempo').textContent = textoMin(r.curta.tempo);
  $('curtaSol').textContent = porcento(r.curta.exposicao);
  $('sombDist').textContent = textoMetros(r.sombreada.comprimento);
  $('sombTempo').textContent = textoMin(r.sombreada.tempo);
  $('sombSol').textContent = porcento(r.sombreada.exposicao);

  const maisMetros = Math.max(0, r.sombreada.comprimento - r.curta.comprimento);
  const maisMinutos = Math.max(0, r.sombreada.tempo - r.curta.tempo);
  $('textoRota').textContent = r.mesmoCaminho
    ? 'A rota mais curta já é a mais sombreada neste horário e com este peso.'
    : porcento(r.sombreada.exposicao) === porcento(r.curta.exposicao)
      ? `A rota mais sombreada tem ${textoMetros(maisMetros)} a mais, mas quase não reduz o sol do trajeto (${porcento(r.curta.exposicao)}).`
      : `A rota mais sombreada tem ${textoMetros(maisMetros)} a mais (${textoMin(maisMinutos)} de caminhada) e reduz o sol do trajeto de ${porcento(r.curta.exposicao)} para ${porcento(r.sombreada.exposicao)}.`;

  const visD = r.sombreada.visitados.length;
  const visA = r.aEstrela.visitados.length;
  $('dijCusto').textContent = textoMin(r.sombreada.custo);
  $('aesCusto').textContent = textoMin(r.aEstrela.custo);
  $('dijNos').textContent = String(visD);
  $('aesNos').textContent = `${visA} (${Math.round((100 * visA) / visD)}%)`;
  const sem = r.semSombra;
  $('notaAstar').textContent = `Custo em minutos equivalentes. A heurística do A* é a distância em linha reta dividida por ${numero(r.velocidadeMaxima, 0)} m/min, a maior velocidade que o grafo permite; ela é admissível, então o custo é o mesmo do Dijkstra. Só com distância (α = 0), o A* visitaria ${sem.aEstrela} nós contra ${sem.dijkstra} do Dijkstra (${Math.round((100 * sem.aEstrela) / sem.dijkstra)}%).${estado.alfa === 0 ? ' Aumente o peso da sombra (α) para ver a vantagem do A* encolher.' : ` Com sombra, um trecho ao sol custa até ${numero(1 + estado.alfa, 1)} vezes mais, a heurística subestima mais e a vantagem do A* encolhe.`}`;

  desenharExplorados();
  ordenarCamadas();
  if (ajustarVista) {
    const limites = L.latLngBounds(latlngsDoCaminho(r.sombreada.caminho).concat(latlngsDoCaminho(r.curta.caminho)));
    mapa.fitBounds(limites, { padding: [60, 60], maxZoom: 17 });
  }
}

function desenharExplorados() {
  camada.explorados.clearLayers();
  const r = estado.resultado;
  if (!r || !r.sombreada.alcancavel || !estado.mostrarExplorados) return;
  const visitados = estado.algoritmo === 'dijkstra' ? r.sombreada.visitados : r.aEstrela.visitados;
  for (const n of visitados) {
    camada.explorados.addLayer(L.circleMarker(estado.dados.coords[n], {
      renderer, radius: 2.6, stroke: false, fillColor: '#475569', fillOpacity: 0.55, interactive: false,
    }));
  }
  ordenarCamadas();
}

/* ------------------------------------------------------------------ corredor cultural */

function atualizarCorredor(ajustarVista = false) {
  camada.corredor.clearLayers();
  const raiz = $('resultadoCorredor');
  if (!estado.corredorAtivo) { estado.corredor = null; raiz.hidden = true; return; }
  raiz.hidden = false;

  const c = corredor(estado.dados, pontosVisiveis(), { indice: indiceAtual(), alfa: estado.alfa });
  estado.corredor = c;
  const controlePasso = $('passo').parentElement;
  if (!c) {
    controlePasso.hidden = true;
    $('listaPassos').replaceChildren();
    $('medidasCorredor').replaceChildren(Object.assign(document.createElement('dt'), { textContent: 'São necessários ao menos dois pontos.' }));
    return;
  }
  controlePasso.hidden = false;
  estado.passo = c.passos.length;
  $('passo').max = String(c.passos.length);
  $('passo').value = String(estado.passo);

  const linhas = [
    ['Ligações examinadas', String(c.passos.length)],
    ['Aceitas / descartadas', `${c.aceitas} / ${c.descartadas}`],
    ['Soma das ligações', textoMin(c.somaDasLigacoes)],
    ['Custo do corredor (trecho repetido conta uma vez)', textoMin(c.tempoCoberto)],
    ['Calçada a cobrir', textoMetros(c.comprimento)],
    ['Sol no corredor', porcento(c.exposicao)],
    ...(c.terminais.length - c.aceitas > 1 ? [['Grupos de pontos sem calçada em comum', String(c.terminais.length - c.aceitas)]] : []),
    ['Fator de desvio das rotas pelo corredor', Number.isFinite(c.fatorDeDesvio) ? `${numero(c.fatorDeDesvio, 2)}×` : '—'],
  ];
  $('medidasCorredor').replaceChildren(...linhas.flatMap(([nome, valor]) => [
    Object.assign(document.createElement('dt'), { textContent: nome }),
    Object.assign(document.createElement('dd'), { textContent: valor }),
  ]));
  desenharCorredor();
  atualizarListaPassos();
  if (ajustarVista && c.arestasCobertas.length) {
    const { grafo, coords } = estado.dados;
    const nos = c.arestasCobertas.flatMap((id) => [grafo.arestas[id].a, grafo.arestas[id].b]);
    mapa.fitBounds(L.latLngBounds(nos.map((n) => coords[n])), { padding: [50, 50], maxZoom: 17 });
  }
}

function desenharCorredor() {
  camada.corredor.clearLayers();
  const c = estado.corredor;
  if (!c) return;
  const { grafo, coords } = estado.dados;
  const total = c.passos.length;
  c.passos.slice(0, estado.passo).forEach((s, i) => {
    const atual = estado.passo < total && i === estado.passo - 1;
    if (s.aceita) {
      for (const id of s.arestas) {
        const e = grafo.arestas[id];
        camada.corredor.addLayer(L.polyline([coords[e.a], coords[e.b]], {
          renderer, color: atual ? '#ea580c' : '#f5b301', weight: atual ? 9 : 7, opacity: 0.95, lineCap: 'round', interactive: false,
        }));
      }
    } else {
      camada.corredor.addLayer(L.polyline([coords[c.terminais[s.a]], coords[c.terminais[s.b]]], {
        renderer, color: '#dc2626', weight: atual ? 3 : 2, opacity: atual ? 1 : 0.55, dashArray: '6 6', interactive: false,
      }));
    }
  });
  ordenarCamadas();
}

function atualizarListaPassos() {
  const c = estado.corredor;
  const lista = $('listaPassos');
  if (!c) return;
  $('passoTexto').textContent = `${estado.passo} de ${c.passos.length}`;
  lista.replaceChildren(...c.passos.map((s, i) => {
    const li = document.createElement('li');
    li.className = [s.aceita ? 'aceita' : 'descartada', i >= estado.passo ? 'futuro' : '', i === estado.passo - 1 ? 'atual' : ''].filter(Boolean).join(' ');
    const esquerda = Object.assign(document.createElement('span'), { textContent: `${i + 1}. ${s.de} ↔ ${s.para}` });
    const direita = document.createElement('span');
    direita.append(`${textoMin(s.peso)} · `, Object.assign(document.createElement('span'), { className: 'estado', textContent: s.aceita ? 'aceita' : 'descartada (ciclo)' }));
    li.append(esquerda, direita);
    return li;
  }));
  const atual = lista.querySelector('li.atual');
  if (atual) lista.scrollTop = atual.offsetTop - lista.clientHeight / 2;
}

/* ------------------------------------------------------------------ ordem de desenho no canvas */

function ordenarCamadas() {
  for (const nome of ['explorados', 'corredor', 'ligacoes', 'rota']) {
    camada[nome].eachLayer((l) => l.bringToFront());
  }
}

iniciar();
