// Catálogo da página inicial: jogos em destaque, busca e rolagem infinita.
// O servidor entrega os jogos em páginas (limit/offset); aqui montamos os cards
// só quando o usuário se aproxima do fim da lista.

import { criarCard, criarEsqueleto } from './cards.js';

// Quantos jogos pedir por vez à API.
const POR_PAGINA = 20;
const OFFSET_MAX = 1000;   // o servidor não aceita offset maior que isso
const ATRASO_DIGITACAO_MS = 450;

const grade = document.getElementById('jogos');
const titulo = document.getElementById('catalogo-titulo');
const status = document.getElementById('catalogo-status');
const sentinela = document.getElementById('sentinela');
const caixaErro = document.getElementById('catalogo-erro');
const textoErro = document.getElementById('catalogo-erro-texto');
const botaoRepetir = document.getElementById('tentar-novamente');
const formBusca = document.getElementById('form-busca');
const campoBusca = document.getElementById('busca-input');

// Estado da listagem atual. "geracao" muda a cada nova busca, para descartar
// respostas atrasadas de buscas anteriores.
// Estado inicial: busca vazia (lista de populares).
let estado = novoEstado('');

// Cria o estado de uma nova listagem: termo buscado, página (offset), e se já acabou.
function novoEstado(termo, geracaoAnterior = 0) {
  return {
    termo,
    offset: 0,
    carregando: false,
    fim: false,
    erro: false,
    geracao: geracaoAnterior + 1,
    controle: null,
  };
}

// Monta a URL da API para a próxima página: /api/games/popular ou /api/games/search?q=...
function urlDaPagina() {
  const params = new URLSearchParams({ limit: POR_PAGINA, offset: estado.offset });
  if (estado.termo) {
    params.set('q', estado.termo);
    return `/api/games/search?${params}`;
  }
  return `/api/games?${params}`;
}

// Converte o código HTTP em uma mensagem amigável para o usuário.
function mensagemDeErro(statusHttp) {
  if (statusHttp === 503) return 'O catálogo ainda não está configurado (faltam as credenciais do IGDB).';
  if (statusHttp === 502) return 'Não foi possível falar com o IGDB agora.';
  return 'Não foi possível carregar os jogos.';
}

// Mostra cards de carregamento no fim da grade.
function mostrarEsqueletos(quantidade = 8) {
  for (let i = 0; i < quantidade; i++) grade.append(criarEsqueleto());
}

// Remove os cards de carregamento.
function removerEsqueletos() {
  grade.querySelectorAll('.esqueleto').forEach((el) => el.remove());
}

// Quando a página carregada não enche a tela, o observador não dispara de novo
// (o elemento continua visível). Reobservar força uma nova checagem.
// Quando a página carregada não enche a tela, o observador não dispara de novo
// (o elemento continua visível). Reobservar força uma nova checagem.
function reobservar() {
  observador.unobserve(sentinela);
  observador.observe(sentinela);
}

// Busca a próxima página e adiciona os cards na grade.
// Descarta a resposta se, nesse meio-tempo, o usuário já começou outra busca (geracao diferente).
async function carregarMais() {
  if (estado.carregando || estado.fim || estado.erro) return;

  const meu = estado;
  meu.carregando = true;
  meu.controle = new AbortController();
  caixaErro.hidden = true;
  mostrarEsqueletos();

  try {
    const resposta = await fetch(urlDaPagina(), { signal: meu.controle.signal });
    if (!resposta.ok) {
      const falha = new Error('HTTP ' + resposta.status);
      falha.statusHttp = resposta.status;
      throw falha;
    }
    const jogos = await resposta.json();
    if (meu !== estado) return; // chegou depois de uma nova busca

    removerEsqueletos();
    for (const jogo of jogos) grade.append(criarCard(jogo));
    meu.offset += jogos.length;

    if (jogos.length < POR_PAGINA || meu.offset > OFFSET_MAX) meu.fim = true;

    if (grade.childElementCount === 0) {
      status.textContent = meu.termo
        ? `Nenhum jogo encontrado para "${meu.termo}".`
        : 'Nenhum jogo para mostrar.';
    } else if (meu.fim) {
      status.textContent = 'Fim da lista.';
    } else {
      status.textContent = '';
    }
  } catch (erro) {
    if (erro.name === 'AbortError' || meu !== estado) return;
    removerEsqueletos();
    meu.erro = true;
    textoErro.textContent = mensagemDeErro(erro.statusHttp);
    caixaErro.hidden = false;
  } finally {
    if (meu === estado) {
      meu.carregando = false;
      if (!meu.fim && !meu.erro) reobservar();
    }
  }
}

// Zera a grade e começa a listagem de um novo termo (vazio = populares).
function iniciarListagem(termo) {
  if (estado.controle) estado.controle.abort();
  estado = novoEstado(termo, estado.geracao);

  grade.replaceChildren();
  caixaErro.hidden = true;
  status.textContent = '';
  titulo.textContent = termo ? `Resultados para "${termo}"` : 'Em destaque';
  window.scrollTo({ top: 0 });

  carregarMais();
}

// --- Rolagem infinita ---

// Observa a sentinela no fim da grade. Quando ela aparece na tela, carrega a próxima página.
const observador = new IntersectionObserver(
  (entradas) => {
    if (entradas[0].isIntersecting) carregarMais();
  },
  { rootMargin: '600px 0px' } // começa a carregar antes de o usuário chegar ao fim
);

// Botão 'Tentar novamente' exibido quando a última requisição falhou.
botaoRepetir.addEventListener('click', () => {
  estado.erro = false;
  carregarMais();
});

// --- Busca ---

// Dispara uma nova busca com o texto digitado.
function buscar(texto) {
  const termo = texto.replace(/\s+/g, ' ').trim();
  if (termo.length === 1) return;       // espera pelo menos 2 caracteres
  if (termo === estado.termo) return;   // já é a lista que está na tela
  iniciarListagem(termo);
}

// Enquanto o usuário digita, espera um pouco antes de buscar (evita uma requisição por tecla).
let temporizador = null;
campoBusca.addEventListener('input', () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => buscar(campoBusca.value), ATRASO_DIGITACAO_MS);
});

// Enter no formulário faz a busca imediatamente, sem esperar o atraso.
formBusca.addEventListener('submit', (evento) => {
  evento.preventDefault();
  clearTimeout(temporizador);
  buscar(campoBusca.value);
});

// Primeira página
// Primeira página ao abrir o site.
iniciarListagem('');