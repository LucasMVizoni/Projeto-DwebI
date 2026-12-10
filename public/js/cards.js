// Componente "card de jogo". Recebe um jogo no formato da API do GamerIndex e
// devolve um <li> pronto para entrar na grade. Usa só textContent/atributos
// (nunca innerHTML), então dados vindos de fora não conseguem injetar HTML.
//
// jogo = { igdb_id, titulo, capa_url, descricao, lancamento, generos[],
//          plataformas[], nota_igdb }
//
// opcoes.acao (opcional) = { rotulo, aoClicar(jogo, li, botao) } adiciona um botão
// abaixo do card (por exemplo "Remover" nas listas).

// Atalho para criar um elemento HTML com classe e texto (sempre via textContent).
function elemento(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

// Monta o <li> de um jogo: capa, título, ano, gêneros, nota e (se houver) o botão de ação.
export function criarCard(jogo, { acao } = {}) {
  const li = elemento('li', 'card');
  li.dataset.igdbId = String(jogo.igdb_id);

  // O card inteiro leva à página do jogo
  const link = elemento('a', 'card-corpo');
  link.href = `/jogo.html?id=${encodeURIComponent(jogo.igdb_id)}`;

  // Capa (a proporção fixa evita que a grade "pule" quando a imagem carrega).
  // O texto do título já está dentro do link, então a imagem é decorativa (alt vazio).
  const capa = elemento('div', 'card-capa');
  if (jogo.capa_url) {
    const img = document.createElement('img');
    img.src = jogo.capa_url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 264;
    img.height = 374;
    capa.append(img);
  } else {
    capa.classList.add('sem-capa');
    capa.append(elemento('span', '', 'Sem capa'));
  }

  if (jogo.nota_igdb !== null && jogo.nota_igdb !== undefined) {
    const nota = elemento('span', 'card-nota', `★ ${jogo.nota_igdb.toFixed(1)}`);
    nota.title = 'Nota do IGDB (0 a 10)';
    capa.append(nota);
  }

  // Informações
  const info = elemento('div', 'card-info');
  info.append(elemento('h2', 'card-titulo', jogo.titulo));

  const detalhes = [];
  if (jogo.lancamento) detalhes.push(jogo.lancamento.slice(0, 4));
  if (jogo.generos && jogo.generos.length > 0) detalhes.push(jogo.generos[0]);
  if (detalhes.length > 0) {
    info.append(elemento('p', 'card-meta', detalhes.join(' · ')));
  }

  link.append(capa, info);
  li.append(link);

  if (acao) {
    const botao = elemento('button', 'card-acao', acao.rotulo);
    botao.type = 'button';
    botao.addEventListener('click', () => acao.aoClicar(jogo, li, botao));
    li.append(botao);
  }

  return li;
}

// Cartão de "carregando", mostrado enquanto a próxima página não chega
// Cria um card vazio animado (esqueleto) usado enquanto os jogos carregam.
export function criarEsqueleto() {
  const li = elemento('li', 'card esqueleto');
  li.setAttribute('aria-hidden', 'true');
  li.append(elemento('div', 'card-capa'), elemento('div', 'card-info esqueleto-linhas'));
  return li;
}