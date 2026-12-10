// Cliente do IGDB. Roda só no servidor: o Client Secret nunca chega ao navegador.
//
// Fluxo: o servidor troca o Client ID + Client Secret da Twitch por um token de
// aplicação (client credentials), guarda esse token em memória e o renova quando
// está perto de expirar. Cada consulta ao IGDB leva o Client-ID e o token.

import { traduzirGenero } from './traducao.js';

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const IGDB_URL = 'https://api.igdb.com/v4';

const MARGEM_TOKEN_S = 60;       // renova o token 1 minuto antes de expirar
const INTERVALO_MS = 260;        // espaço mínimo entre consultas (o IGDB limita requisições por segundo)
const TIMEOUT_MS = 8000;         // tempo máximo de espera por qualquer chamada externa
const CACHE_BUSCA_MS = 10 * 60 * 1000;   // buscas e listas ficam 10 minutos em cache
const CACHE_DETALHE_MS = 60 * 60 * 1000; // detalhe de um jogo fica 1 hora em cache
const CACHE_MAX = 500;                   // máximo de entradas no cache

// Campos que pedimos ao IGDB em cada consulta (a sintaxe é a Apicalypse)
const CAMPOS = 'name, summary, first_release_date, cover.image_id, genres.name, platforms.name, total_rating';

// Erro quando TWITCH_CLIENT_ID ou TWITCH_CLIENT_SECRET faltam. Vira 503 em app.js.
export class IgdbNaoConfiguradoError extends Error {
  constructor() {
    super('TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET não estão definidos no .env');
    this.name = 'IgdbNaoConfiguradoError';
  }
}

// Erro de comunicação com a Twitch ou com o IGDB. Vira 502 em app.js.
export class IgdbError extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'IgdbError';
  }
}

// Lê as credenciais do ambiente. Se faltar alguma, lança IgdbNaoConfiguradoError.
function credenciais() {
  const id = process.env.TWITCH_CLIENT_ID;
  const secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) throw new IgdbNaoConfiguradoError();
  return { id, secret };
}

// --- Token ---------------------------------------------------------------

let token = null;            // { valor, expiraEm }: o token atual e até quando vale
let tokenEmAndamento = null; // evita pedir vários tokens ao mesmo tempo

// Devolve um token válido. Pede um novo à Twitch quando não há token, quando ele venceu,
// ou quando forcarNovo é true (usado depois de um 401 do IGDB).
async function obterToken(forcarNovo = false) {
  const { id, secret } = credenciais();

  if (!forcarNovo && token && Date.now() < token.expiraEm) return token.valor;

  // Se outra chamada já está pedindo o token, espera por ela em vez de pedir de novo
  if (!tokenEmAndamento) {
    tokenEmAndamento = (async () => {
      let resposta;
      try {
        resposta = await fetch(TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: id,
            client_secret: secret,
            grant_type: 'client_credentials',
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new IgdbError('Sem resposta da Twitch ao pedir o token');
      }

      if (!resposta.ok) {
        // Não repetimos o corpo da resposta nem as credenciais na mensagem
        throw new IgdbError(`A Twitch recusou as credenciais (HTTP ${resposta.status})`);
      }

      const dados = await resposta.json();
      // expires_in vem em segundos; descontamos a margem para renovar antes de vencer
      token = {
        valor: dados.access_token,
        expiraEm: Date.now() + (dados.expires_in - MARGEM_TOKEN_S) * 1000,
      };
      return token.valor;
    })().finally(() => {
      tokenEmAndamento = null;
    });
  }

  return tokenEmAndamento;
}

// --- Limite de requisições ----------------------------------------------

let fila = Promise.resolve(); // cadeia de promises: uma consulta por vez
let ultimaConsulta = 0;       // instante (ms) da última consulta enviada

// Espera a sua vez na fila e garante pelo menos INTERVALO_MS entre duas consultas.
// Assim o servidor não passa do limite de requisições por segundo do IGDB.
function esperarVez() {
  const minhaVez = fila.then(async () => {
    const espera = ultimaConsulta + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((resolve) => setTimeout(resolve, espera));
    ultimaConsulta = Date.now();
  });
  fila = minhaVez.catch(() => {}); // um erro não derruba a fila das próximas consultas
  return minhaVez;
}

// --- Consulta ao IGDB ----------------------------------------------------

// Envia uma consulta Apicalypse ao endpoint (ex.: 'games') e devolve o JSON.
// Se o IGDB responder 401 (token vencido ou revogado), renova o token e tenta de novo uma vez.
async function consultar(endpoint, corpo, jaRenovou = false) {
  const valorToken = await obterToken(jaRenovou);
  const { id } = credenciais();

  await esperarVez();

  let resposta;
  try {
    resposta = await fetch(`${IGDB_URL}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Client-ID': id,
        Authorization: `Bearer ${valorToken}`,
        Accept: 'application/json',
        'Content-Type': 'text/plain',
      },
      body: corpo,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new IgdbError('Sem resposta do IGDB');
  }

  // Token revogado ou vencido antes da hora: pede outro e tenta uma única vez
  if (resposta.status === 401 && !jaRenovou) {
    return consultar(endpoint, corpo, true);
  }
  if (!resposta.ok) {
    throw new IgdbError(`O IGDB respondeu HTTP ${resposta.status}`);
  }
  return resposta.json();
}

// --- Dados no formato do GamerIndex --------------------------------------

// Converte o jogo do formato do IGDB para o formato usado pelo site.
// Os nomes dos campos em português são os que o frontend espera.
function normalizar(jogo) {
  return {
    igdb_id: jogo.id,
    titulo: jogo.name,
    // URL da capa em tamanho grande, montada a partir do image_id
    capa_url: jogo.cover?.image_id
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${jogo.cover.image_id}.jpg`
      : null,
    descricao: jogo.summary ?? null,
    // first_release_date é um timestamp em segundos; guardamos só a data (AAAA-MM-DD)
    lancamento: jogo.first_release_date
      ? new Date(jogo.first_release_date * 1000).toISOString().slice(0, 10)
      : null,
    generos: (jogo.genres ?? []).map((g) => traduzirGenero(g.name)),
    plataformas: (jogo.platforms ?? []).map((p) => p.name),
    // total_rating vai de 0 a 100; aqui usamos a mesma escala 0 a 10 das avaliações
    nota_igdb: jogo.total_rating != null ? Math.round(jogo.total_rating) / 10 : null,
  };
}

// --- Cache simples em memória --------------------------------------------

const cache = new Map(); // chave -> { valor, expiraEm }

// Devolve o valor guardado, ou undefined se não existir ou se já venceu.
function lerCache(chave) {
  const item = cache.get(chave);
  if (!item) return undefined;
  if (Date.now() > item.expiraEm) {
    cache.delete(chave);
    return undefined;
  }
  return item.valor;
}

// Guarda um valor pelo tempo indicado. Quando o cache enche, descarta a entrada mais antiga.
function gravarCache(chave, valor, duracaoMs) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); // descarta o mais antigo
  cache.set(chave, { valor, expiraEm: Date.now() + duracaoMs });
}

// --- API do serviço ------------------------------------------------------

// Aspas e barras dentro do termo quebrariam a consulta (Apicalypse)
function limparTermo(termo) {
  return termo.replace(/[\\"]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Busca por nome. offset e limite permitem paginar (rolagem infinita).
export async function buscarJogos(termo, limite = 12, offset = 0) {
  const limpo = limparTermo(termo);
  const chave = `busca:${limpo.toLowerCase()}:${limite}:${offset}`;

  const guardado = lerCache(chave);
  if (guardado) return guardado;

  const lista = await consultar(
    'games',
    `search "${limpo}"; fields ${CAMPOS}; limit ${limite}; offset ${offset};`
  );
  const jogos = lista.map(normalizar);

  gravarCache(chave, jogos, CACHE_BUSCA_MS);
  return jogos;
}

// Jogos conhecidos (com capa e boa quantidade de avaliações), dos mais avaliados
// para os menos. É o que aparece na página inicial quando não há busca.
export async function listarPopulares(limite = 20, offset = 0) {
  const chave = `populares:${limite}:${offset}`;

  const guardado = lerCache(chave);
  if (guardado) return guardado;

  const lista = await consultar(
    'games',
    `fields ${CAMPOS}; where cover != null & total_rating_count > 30; ` +
      `sort total_rating_count desc; limit ${limite}; offset ${offset};`
  );
  const jogos = lista.map(normalizar);

  gravarCache(chave, jogos, CACHE_BUSCA_MS);
  return jogos;
}

// Devolve o jogo, ou null se o IGDB não o conhece
export async function obterJogo(igdbId) {
  const chave = `jogo:${Number(igdbId)}`;

  const guardado = lerCache(chave);
  if (guardado) return guardado;

  const lista = await consultar('games', `fields ${CAMPOS}; where id = ${Number(igdbId)}; limit 1;`);
  if (lista.length === 0) return null;

  const jogo = normalizar(lista[0]);
  gravarCache(chave, jogo, CACHE_DETALHE_MS);
  return jogo;
}

// Vários jogos de uma vez (listas, avaliações). Devolve um Map igdb_id -> jogo.
// Ids que o IGDB não conhece ficam de fora do Map. Usa o cache e, para o que
// falta, faz uma consulta por bloco de 50 ids.
export async function obterJogos(ids) {
  const unicos = [...new Set(ids.map(Number))];
  const encontrados = new Map();
  const faltando = [];

  // Primeiro tenta o cache; o que não está lá vai para a lista de faltando
  for (const id of unicos) {
    const guardado = lerCache(`jogo:${id}`);
    if (guardado) encontrados.set(id, guardado);
    else faltando.push(id);
  }

  // Busca o que falta em blocos de 50 ids (limite da consulta do IGDB)
  for (let i = 0; i < faltando.length; i += 50) {
    const bloco = faltando.slice(i, i + 50);
    const lista = await consultar(
      'games',
      `fields ${CAMPOS}; where id = (${bloco.join(',')}); limit ${bloco.length};`
    );
    for (const item of lista) {
      const jogo = normalizar(item);
      gravarCache(`jogo:${jogo.igdb_id}`, jogo, CACHE_DETALHE_MS);
      encontrados.set(jogo.igdb_id, jogo);
    }
  }

  return encontrados;
}
