// Tradução para português do Brasil.
//  - Descrições: DeepL API (gratuita, 500 mil caracteres/mês). Só traduz quando alguém
//    abre a página de um jogo e guarda o resultado em cache; se a chave não existir
//    ou o DeepL falhar, devolve null e a página mostra o texto original em inglês.
//  - Gêneros: dicionário fixo (não gasta cota). Plataformas são nomes de marca e ficam como estão.

const GENEROS = {
  'Point-and-click': 'Point-and-click',
  Fighting: 'Luta',
  Shooter: 'Tiro',
  Music: 'Música',
  Platform: 'Plataforma',
  Puzzle: 'Quebra-cabeça',
  Racing: 'Corrida',
  'Real Time Strategy (RTS)': 'Estratégia em tempo real',
  'Role-playing (RPG)': 'RPG',
  Simulator: 'Simulação',
  Sport: 'Esporte',
  Strategy: 'Estratégia',
  'Turn-based strategy (TBS)': 'Estratégia por turnos',
  Tactical: 'Tático',
  "Hack and slash/Beat 'em up": "Hack and slash / Beat 'em up",
  'Quiz/Trivia': 'Quiz',
  Pinball: 'Pinball',
  Adventure: 'Aventura',
  Indie: 'Indie',
  Arcade: 'Arcade',
  'Visual Novel': 'Visual novel',
  'Card & Board Game': 'Cartas e tabuleiro',
  MOBA: 'MOBA',
};

export const LISTA_GENEROS = Object.values(GENEROS);
export const GENEROS_SET = new Set(LISTA_GENEROS);

export function traduzirGenero(nome) {
  return GENEROS[nome] ?? nome;
}

// --- DeepL ---------------------------------------------------------------

const DURACAO_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 1000;
const TIMEOUT_MS = 6000;
const PAUSA_APOS_ERRO_MS = 60 * 60 * 1000; // chave inválida ou cota esgotada: para de tentar por 1 h

const cache = new Map();        // igdbId -> { valor, expiraEm }
const emAndamento = new Map();  // igdbId -> Promise (evita traduzir o mesmo jogo duas vezes ao mesmo tempo)
let pausadoAte = 0;

function endpoint(chave) {
  return chave.endsWith(':fx')
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate';
}

async function chamarDeepL(texto, chave) {
  const resposta = await fetch(endpoint(chave), {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${chave}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: [texto], source_lang: 'EN', target_lang: 'PT-BR' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (resposta.status === 403 || resposta.status === 456 || resposta.status === 429) {
    pausadoAte = Date.now() + PAUSA_APOS_ERRO_MS;
    console.warn(`[traducao] DeepL respondeu ${resposta.status}; traduções pausadas por 1 hora`);
    return null;
  }
  if (!resposta.ok) {
    console.warn(`[traducao] DeepL respondeu ${resposta.status}`);
    return null;
  }
  const dados = await resposta.json();
  const traduzido = dados?.translations?.[0]?.text;
  return typeof traduzido === 'string' && traduzido.trim() ? traduzido : null;
}

// Devolve o texto em português ou null (sem chave, pausado, erro ou texto vazio).
export async function traduzirDescricao(igdbId, texto) {
  const chave = process.env.DEEPL_API_KEY;
  if (!chave || !texto || Date.now() < pausadoAte) return null;

  const id = String(igdbId);
  const guardado = cache.get(id);
  if (guardado) {
    if (guardado.expiraEm > Date.now()) return guardado.valor;
    cache.delete(id);
  }
  if (emAndamento.has(id)) return emAndamento.get(id);

  const tarefa = (async () => {
    try {
      const valor = await chamarDeepL(texto, chave);
      if (valor) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(id, { valor, expiraEm: Date.now() + DURACAO_CACHE_MS });
      }
      return valor;
    } catch (e) {
      console.warn('[traducao] falha ao falar com o DeepL:', e.message);
      return null;
    } finally {
      emAndamento.delete(id);
    }
  })();
  emAndamento.set(id, tarefa);
  return tarefa;
}