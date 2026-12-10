// Página "Minhas listas": menu com as listas do usuário e, ao lado, os jogos da
// lista escolhida (?id=). Os dados dos jogos vêm do IGDB via API; o banco guarda
// só quais jogos estão em cada lista. Tudo entra na página como texto.
import { criarCard, criarEsqueleto } from './cards.js';

// Quantos jogos carregar por vez na lista aberta.
const POR_PAGINA = 20;

// Atalho para document.getElementById.
const $ = (id) => document.getElementById(id);
const blocoLogin = $('listas-login');
const blocoApp = $('listas-app');
const menu = $('listas-menu');
const vazio = $('listas-vazio');
const formNova = $('form-nova-lista');
const inputNova = $('nova-lista-nome');
const aviso = $('listas-aviso');
const escolha = $('listas-escolha');
const aberta = $('lista-aberta');
const gradeJogos = $('lista-jogos');
const statusLista = $('lista-status');
const botaoMais = $('lista-mais');

// Estado: listas do usuário, lista aberta no momento e controle de paginação/carregamento.
let listas = [];
let listaAtual = null;     // { id, nome, descricao, total }
let carregados = 0;
let carregando = false;
// tokenCarga muda a cada troca de lista; respostas de uma lista antiga são descartadas.
let tokenCarga = 0;        // descarta respostas de uma lista que já não está aberta

// Atalho para criar elementos com classe e texto (sempre via textContent).
function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// Chamada à API: envia JSON e devolve { status, dados }.
async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const resposta = await fetch(caminho, {
    method: metodo,
    headers: corpo !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await resposta.json();
  } catch (e) {
    // 204 não tem corpo
  }
  return { status: resposta.status, dados };
}

// Mostra uma mensagem de aviso no topo da página de listas.
function mostrarAviso(texto) {
  aviso.textContent = texto || '';
  aviso.hidden = !texto;
}

// Converte a resposta de erro da API em uma mensagem para o usuário.
function mensagemDeErro(r) {
  if (r.dados && r.dados.erro) return r.dados.erro;
  if (r.status === 401) return 'Sua sessão expirou. Entre de novo.';
  return 'Algo deu errado. Tente novamente.';
}

// Lê o id da lista pela URL (?id=...).
function idDaUrl() {
  const n = Number(new URLSearchParams(window.location.search).get('id'));
  return Number.isInteger(n) && n > 0 ? n : null;
}

// --- menu ---------------------------------------------------------------

// Desenha o menu lateral com as listas do usuário e marca a que está aberta.
function desenharMenu() {
  menu.replaceChildren();
  vazio.hidden = listas.length > 0;
  for (const l of listas) {
    const li = el('li');
    const a = el('a', 'lista-link');
    a.href = `/listas.html?id=${l.id}`;
    a.append(el('span', 'lista-link-nome', l.nome), el('span', 'lista-link-total', String(l.total)));
    if (listaAtual && listaAtual.id === l.id) a.setAttribute('aria-current', 'page');
    a.addEventListener('click', (ev) => {
      ev.preventDefault();
      abrirLista(l.id, true);
    });
    li.append(a);
    menu.append(li);
  }
}

// Busca as listas do usuário na API e desenha o menu.
async function carregarListas() {
  const r = await api('/api/lists');
  if (r.status === 401) return false;
  if (r.status !== 200) {
    mostrarAviso(mensagemDeErro(r));
    return true;
  }
  listas = r.dados;
  desenharMenu();
  return true;
}

// --- lista aberta -------------------------------------------------------

// Volta ao estado sem lista aberta.
function fecharLista() {
  tokenCarga++;
  listaAtual = null;
  aberta.hidden = true;
  escolha.hidden = false;
  desenharMenu();
}

// Mostra nome e descrição da lista aberta, com a contagem de jogos.
function atualizarCabecalho() {
  $('lista-nome').textContent = listaAtual.nome;
  $('lista-descricao').textContent = listaAtual.descricao || '';
  $('lista-descricao').hidden = !listaAtual.descricao;
  $('lista-total').textContent =
    `${listaAtual.total} ${listaAtual.total === 1 ? 'jogo' : 'jogos'}`;
}

// Abre uma lista: zera a grade, carrega a primeira página e atualiza a URL (?id=).
// empurrarHistorico = false quando a mudança veio do botão Voltar, para não duplicar entradas.
async function abrirLista(id, empurrarHistorico) {
  mostrarAviso('');
  const token = ++tokenCarga;
  carregados = 0;
  carregando = false;
  gradeJogos.replaceChildren();
  statusLista.textContent = 'Carregando...';
  botaoMais.hidden = true;
  escolha.hidden = true;
  aberta.hidden = false;

  const resumo = listas.find((l) => l.id === id);
  listaAtual = resumo ? { ...resumo } : { id, nome: '', descricao: null, total: 0 };
  atualizarCabecalho();
  desenharMenu();

  if (empurrarHistorico) history.pushState(null, '', `/listas.html?id=${id}`);

  await carregarPagina(token);
}

// Carrega a próxima página de jogos da lista aberta. Ignora a resposta se a lista já mudou (token).
async function carregarPagina(token) {
  if (carregando) return;
  carregando = true;
  botaoMais.hidden = true;
  const esqueleto = [criarEsqueleto(), criarEsqueleto(), criarEsqueleto()];
  gradeJogos.append(...esqueleto);

  const id = listaAtual.id;
  const r = await api(`/api/lists/${id}?limit=${POR_PAGINA}&offset=${carregados}`);
  if (token !== tokenCarga) return;   // o usuário já abriu outra lista
  carregando = false;
  esqueleto.forEach((e) => e.remove());

  if (r.status === 404 || r.status === 403) {
    fecharLista();
    mostrarAviso('Lista não encontrada.');
    history.replaceState(null, '', '/listas.html');
    return;
  }
  if (r.status !== 200) {
    statusLista.textContent = '';
    mostrarAviso(mensagemDeErro(r));
    if (carregados > 0) botaoMais.hidden = false;
    return;
  }

  const d = r.dados;
  listaAtual = { id: d.id, nome: d.nome, descricao: d.descricao, total: d.total };
  atualizarCabecalho();

  for (const item of d.itens) {
    gradeJogos.append(criarItem(item));
  }
  carregados += d.itens.length;

  statusLista.textContent = d.total === 0 ? 'Esta lista está vazia. Adicione jogos pela página de cada jogo.' : '';
  botaoMais.hidden = carregados >= d.total || d.itens.length === 0;
}

// Monta o card de um jogo da lista, com botão para remover.
function criarItem(item) {
  // O IGDB pode ter falhado para este jogo: mostramos um cartão básico com
  // o mesmo botão de remover, assim o usuário não fica preso a um item "fantasma".
  const jogo = item.jogo || {
    igdb_id: item.igdb_id,
    titulo: `Jogo #${item.igdb_id}`,
    capa_url: null,
    lancamento: null,
    generos: [],
    nota_igdb: null,
  };
  return criarCard(jogo, {
    acao: {
      rotulo: 'Remover',
      aoClicar: (j, li, botao) => removerJogo(item.igdb_id, li, botao),
    },
  });
}

// Remove um jogo da lista na API e tira o card da tela.
async function removerJogo(igdbId, li, botao) {
  if (!listaAtual) return;
  const id = listaAtual.id;
  botao.disabled = true;
  mostrarAviso('');
  const r = await api(`/api/lists/${id}/items/${igdbId}`, { metodo: 'DELETE' });
  if (!listaAtual || listaAtual.id !== id) return;
  if (r.status !== 204 && r.status !== 404) {
    botao.disabled = false;
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  li.remove();
  carregados = Math.max(0, carregados - 1);
  listaAtual.total = Math.max(0, listaAtual.total - 1);
  const resumo = listas.find((l) => l.id === id);
  if (resumo) resumo.total = listaAtual.total;
  atualizarCabecalho();
  desenharMenu();
  if (listaAtual.total === 0) {
    statusLista.textContent = 'Esta lista está vazia. Adicione jogos pela página de cada jogo.';
  }
}

// --- ações da lista -----------------------------------------------------

// Cria uma lista nova a partir do campo de nome.
formNova.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  mostrarAviso('');
  const nome = inputNova.value.trim();
  if (!nome) {
    mostrarAviso('Dê um nome para a lista.');
    inputNova.focus();
    return;
  }
  const botao = formNova.querySelector('button');
  botao.disabled = true;
  const r = await api('/api/lists', { metodo: 'POST', corpo: { nome } });
  botao.disabled = false;
  if (r.status !== 201) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  inputNova.value = '';
  listas.push({ ...r.dados, total: 0 });
  await abrirLista(r.dados.id, true);
});

$('lista-renomear').addEventListener('click', async () => {
  if (!listaAtual) return;
  const id = listaAtual.id;
  const novo = window.prompt('Novo nome da lista:', listaAtual.nome);
  if (novo === null) return;
  const nome = novo.trim();
  if (!nome || nome === listaAtual.nome) return;
  mostrarAviso('');
  const r = await api(`/api/lists/${id}`, { metodo: 'PATCH', corpo: { nome } });
  if (r.status !== 200) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  const resumo = listas.find((l) => l.id === id);
  if (resumo) resumo.nome = nome;
  if (listaAtual && listaAtual.id === id) {
    listaAtual.nome = nome;
    atualizarCabecalho();
  }
  desenharMenu();
});

$('lista-excluir').addEventListener('click', async () => {
  if (!listaAtual) return;
  const id = listaAtual.id;
  if (!window.confirm(`Excluir a lista "${listaAtual.nome}"? Os jogos não são apagados do catálogo.`)) return;
  mostrarAviso('');
  const r = await api(`/api/lists/${id}`, { metodo: 'DELETE' });
  if (r.status !== 204 && r.status !== 404) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  listas = listas.filter((l) => l.id !== id);
  fecharLista();
  history.pushState(null, '', '/listas.html');
});

// Botão 'Carregar mais' da lista aberta.
botaoMais.addEventListener('click', () => {
  if (listaAtual) carregarPagina(tokenCarga);
});

// Botão Voltar/Avançar do navegador: reabre a lista indicada na URL.
window.addEventListener('popstate', () => {
  const id = idDaUrl();
  if (id) abrirLista(id, false);
  else fecharLista();
});

// --- início -------------------------------------------------------------

// Verifica o login: sem sessão mostra o aviso de login; com sessão carrega o menu e a lista pedida na URL.
async function iniciar() {
  await window.sessaoPromise;
  const ok = await carregarListas();
  if (!ok) {
    const voltar = encodeURIComponent('/listas.html' + window.location.search);
    $('listas-entrar').href = `/login.html?voltar=${voltar}`;
    blocoLogin.hidden = false;
    return;
  }
  blocoApp.hidden = false;
  const id = idDaUrl();
  if (id) abrirLista(id, false);
}

// Começa ao carregar o script.
iniciar();