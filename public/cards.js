// Componente "card de jogo". Recebe um jogo no formato da API do GamerIndex e
// devolve um <li> pronto para entrar na grade. Usa só textContent/atributos
// (nunca innerHTML), então dados vindos de fora não conseguem injetar HTML.
//
// jogo = { igdb_id, titulo, capa_url, descricao, lancamento, generos[],
//          plataformas[], nota_igdb }

function elemento(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

export function criarCard(jogo) {
  const li = elemento('li', 'card');
  li.dataset.igdbId = String(jogo.igdb_id);

  const artigo = elemento('article', 'card-corpo');

  // Capa (a proporção fixa evita que a grade "pule" quando a imagem carrega)
  const capa = elemento('div', 'card-capa');
  if (jogo.capa_url) {
    const img = document.createElement('img');
    img.src = jogo.capa_url;
    img.alt = `Capa de ${jogo.titulo}`;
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

  artigo.append(capa, info);
  li.append(artigo);
  return li;
}

// Cartão de "carregando", mostrado enquanto a próxima página não chega
export function criarEsqueleto() {
  const li = elemento('li', 'card esqueleto');
  li.setAttribute('aria-hidden', 'true');
  li.append(elemento('div', 'card-capa'), elemento('div', 'card-info esqueleto-linhas'));
  return li;
}