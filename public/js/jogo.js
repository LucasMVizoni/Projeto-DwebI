// Página de um jogo: dados do IGDB, nota da comunidade, listas e avaliações.
// Tudo que vem de fora entra na página como texto (textContent), nunca como HTML.

// Quantas avaliações mostrar por página.
const POR_PAGINA = 10;

// Id do jogo vem da URL (jogo.html?id=123).
const idJogo = Number(new URLSearchParams(window.location.search).get('id'));

const estado = document.getElementById('jogo-estado');
const caixaErro = document.getElementById('jogo-erro');
const textoErro = document.getElementById('jogo-erro-texto');
const botaoTentar = document.getElementById('jogo-tentar');
const artigo = document.getElementById('jogo');
const listaAvaliacoes = document.getElementById('avaliacoes');
const statusAvaliacoes = document.getElementById('avaliacoes-status');
const botaoMais = document.getElementById('avaliacoes-mais');

// Estado da página: usuário logado, paginação das avaliações e a função que atualiza a minha avaliação.
let sessao = null;           // usuário logado, ou null
let avaliacoesCarregadas = 0;
let avaliacoesTotal = 0;
let aoMudarMinhaAvaliacao = () => {};

// --- utilidades ---------------------------------------------------------

// Atalho para criar elementos com classe e texto (sempre via textContent).
function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// Chamada à API: envia JSON, devolve { status, dados } sem lançar erro em respostas 4xx/5xx.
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
    // sem corpo (204)
  }
  return { status: resposta.status, dados };
}

// Link para a página de login que volta para esta página depois de entrar.
function linkEntrar() {
  const voltar = encodeURIComponent(window.location.pathname + window.location.search);
  const a = el('a', 'botao-link', 'Entrar');
  a.href = `/login.html?voltar=${voltar}`;
  return a;
}

// Converte o código HTTP em mensagem amigável.
function mensagemDeErro(status) {
  if (status === 503) return 'O catálogo ainda não está configurado (faltam as credenciais do IGDB).';
  if (status === 502) return 'Não foi possível falar com o IGDB agora.';
  if (status === 401) return 'Sua sessão expirou. Entre de novo.';
  return 'Algo deu errado. Tente novamente.';
}

// Converte AAAA-MM-DD para DD/MM/AAAA.
function formatarData(iso) {
  return new Date(iso).toLocaleDateString('pt-BR');
}

// Mostra uma mensagem de aviso (erro, sucesso ou info) dentro do container indicado.
function mostrarAviso(container, texto, tipo) {
  let aviso = container.querySelector('.aviso');
  if (!aviso) {
    aviso = el('p', 'aviso');
    container.prepend(aviso);
  }
  aviso.className = `aviso ${tipo === 'ok' ? 'msg-ok' : 'auth-msg'}`;
  aviso.setAttribute('role', tipo === 'ok' ? 'status' : 'alert');
  aviso.textContent = texto;
}

// Esconde o aviso.
function limparAviso(container) {
  container.querySelector('.aviso')?.remove();
}

// --- jogo ---------------------------------------------------------------

// Preenche a página com os dados do jogo (capa, título, gêneros, descrição, etc.).
function mostrarJogo(jogo) {
  document.title = `${jogo.titulo} | GamerIndex BR`;
  document.getElementById('jogo-titulo').textContent = jogo.titulo;

  const capa = document.getElementById('jogo-capa');
  capa.replaceChildren();
  if (jogo.capa_url) {
    const img = document.createElement('img');
    img.src = jogo.capa_url;
    img.alt = `Capa de ${jogo.titulo}`;
    img.width = 264;
    img.height = 374;
    capa.append(img);
  } else {
    capa.classList.add('sem-capa');
    capa.append(el('span', '', 'Sem capa'));
  }

  const meta = [];
  if (jogo.lancamento) {
    const [ano, mes, dia] = jogo.lancamento.split('-');
    meta.push(`Lançamento: ${dia}/${mes}/${ano}`);
  }
  document.getElementById('jogo-meta').textContent = meta.join(' · ');

  const chips = document.getElementById('jogo-chips');
  chips.replaceChildren();
  for (const nome of [...jogo.generos, ...jogo.plataformas]) {
    chips.append(el('li', 'chip', nome));
  }

  document.getElementById('nota-igdb').textContent =
    jogo.nota_igdb !== null ? `★ ${jogo.nota_igdb.toFixed(1)}` : '—';

  const descricao = document.getElementById('jogo-descricao');
  descricao.textContent = jogo.descricao || 'Sem descrição disponível.';
  // Sem tradução (sem chave do DeepL ou cota esgotada) o texto fica em inglês
  descricao.lang = jogo.descricao_idioma === 'en' ? 'en' : 'pt-BR';
}

// --- resumo da comunidade e lista de avaliações -------------------------

// Mostra a nota média da comunidade e o total de avaliações.
function mostrarResumo({ media, total }) {
  const alvo = document.getElementById('nota-comunidade');
  if (total === 0) {
    alvo.textContent = 'Sem avaliações';
  } else {
    alvo.textContent = `★ ${media.toFixed(1)} (${total} ${total === 1 ? 'avaliação' : 'avaliações'})`;
  }
}

// Monta o item de uma avaliação (nota, texto, autor e data).
function criarAvaliacao(av) {
  const li = el('li', 'avaliacao');

  const cabeca = el('div', 'avaliacao-cabeca');
  cabeca.append(el('strong', 'avaliacao-autor', av.autor));
  cabeca.append(el('span', 'avaliacao-nota', `★ ${av.nota}/10`));
  const data = el('time', 'avaliacao-data', formatarData(av.criado_em));
  data.dateTime = av.criado_em;
  cabeca.append(data);
  li.append(cabeca);

  if (av.comentario) li.append(el('p', 'avaliacao-texto', av.comentario));

  // O autor e o admin podem apagar
  if (sessao && (sessao.id === av.user_id || sessao.role === 'admin')) {
    const apagar = el('button', 'botao-perigo', 'Apagar');
    apagar.type = 'button';
    apagar.addEventListener('click', async () => {
      if (!window.confirm('Apagar esta avaliação?')) return;
      apagar.disabled = true;
      const { status } = await api(`/api/reviews/${av.id}`, { metodo: 'DELETE' });
      if (status === 204) {
        if (sessao.id === av.user_id) aoMudarMinhaAvaliacao(null);
        await carregarAvaliacoes(true);
      } else {
        apagar.disabled = false;
        statusAvaliacoes.textContent = mensagemDeErro(status);
      }
    });
    li.append(apagar);
  }
  return li;
}

// Carrega a próxima página de avaliações. 'recomecar' apaga a lista e volta para a primeira página.
async function carregarAvaliacoes(recomecar) {
  if (recomecar) {
    avaliacoesCarregadas = 0;
    listaAvaliacoes.replaceChildren();
  }
  botaoMais.disabled = true;

  const { status, dados } = await api(
    `/api/games/${idJogo}/reviews?limit=${POR_PAGINA}&offset=${avaliacoesCarregadas}`
  );
  botaoMais.disabled = false;

  if (status !== 200) {
    statusAvaliacoes.textContent = 'Não foi possível carregar as avaliações.';
    return;
  }

  mostrarResumo(dados.resumo);
  avaliacoesTotal = dados.resumo.total;
  for (const av of dados.avaliacoes) listaAvaliacoes.append(criarAvaliacao(av));
  avaliacoesCarregadas += dados.avaliacoes.length;

  botaoMais.hidden = avaliacoesCarregadas >= avaliacoesTotal;
  statusAvaliacoes.textContent = avaliacoesTotal === 0 ? 'Ninguém avaliou este jogo ainda.' : '';
}

// Botão 'Ver mais' das avaliações.
botaoMais.addEventListener('click', () => carregarAvaliacoes(false));

// --- minha avaliação ----------------------------------------------------

// Mostra o formulário para o usuário avaliar o jogo, ou a própria avaliação já feita, para editar ou remover.
async function montarFormularioAvaliacao() {
  const area = document.getElementById('avaliar-conteudo');
  area.replaceChildren();

  if (!sessao) {
    area.append(el('p', '', 'Entre para avaliar este jogo.'), linkEntrar());
    return;
  }

  const form = el('form', 'auth-form');
  form.noValidate = true;

  const campoNota = el('div', 'campo');
  const rotuloNota = el('label', '', 'Nota (0 a 10)');
  rotuloNota.htmlFor = 'av-nota';
  const selecao = document.createElement('select');
  selecao.id = 'av-nota';
  selecao.append(new Option('Escolha uma nota', ''));
  for (let n = 10; n >= 0; n--) selecao.append(new Option(String(n), String(n)));
  campoNota.append(rotuloNota, selecao);

  const campoTexto = el('div', 'campo');
  const rotuloTexto = el('label', '', 'Comentário (opcional)');
  rotuloTexto.htmlFor = 'av-comentario';
  const texto = document.createElement('textarea');
  texto.id = 'av-comentario';
  texto.rows = 4;
  texto.maxLength = 2000;
  const contador = el('small', '', '0/2000');
  texto.addEventListener('input', () => {
    contador.textContent = `${texto.value.length}/2000`;
  });
  campoTexto.append(rotuloTexto, texto, contador);

  const enviar = el('button', 'auth-submit', 'Salvar avaliação');
  enviar.type = 'submit';
  form.append(campoNota, campoTexto, enviar);
  area.append(form);

  function preencher(minha) {
    selecao.value = minha ? String(minha.nota) : '';
    texto.value = minha?.comentario ?? '';
    contador.textContent = `${texto.value.length}/2000`;
    enviar.textContent = minha ? 'Atualizar avaliação' : 'Salvar avaliação';
  }
  aoMudarMinhaAvaliacao = preencher;

  // Já avaliou? Preenche o formulário com a avaliação atual
  const { status, dados } = await api(`/api/games/${idJogo}/reviews/me`);
  preencher(status === 200 ? dados : null);

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    limparAviso(area);

    if (selecao.value === '') {
      mostrarAviso(area, 'Escolha uma nota de 0 a 10.', 'erro');
      return;
    }

    enviar.disabled = true;
    try {
      const resposta = await api(`/api/games/${idJogo}/reviews/me`, {
        metodo: 'PUT',
        corpo: { nota: Number(selecao.value), comentario: texto.value },
      });

      if (resposta.status === 201 || resposta.status === 200) {
        preencher(resposta.dados);
        mostrarAviso(area, resposta.status === 201 ? 'Avaliação salva.' : 'Avaliação atualizada.', 'ok');
        await carregarAvaliacoes(true);
      } else if (resposta.status === 400 && resposta.dados?.detalhes) {
        mostrarAviso(area, 'Corrija os dados: ' + resposta.dados.detalhes.join('; ') + '.', 'erro');
      } else {
        mostrarAviso(area, mensagemDeErro(resposta.status), 'erro');
      }
    } catch (e) {
      mostrarAviso(area, 'Não foi possível falar com o servidor.', 'erro');
    } finally {
      enviar.disabled = false;
    }
  });
}

// --- listas -------------------------------------------------------------

// Monta a área 'Adicionar às listas': uma caixa para cada lista do usuário, marcada se o jogo já está nela.
async function montarListas() {
  const area = document.getElementById('listas-conteudo');
  area.replaceChildren();

  if (!sessao) {
    area.append(el('p', '', 'Entre para guardar este jogo nas suas listas.'), linkEntrar());
    return;
  }

  const { status, dados } = await api(`/api/lists?igdbId=${idJogo}`);
  if (status !== 200) {
    area.append(el('p', 'auth-msg', mensagemDeErro(status)));
    return;
  }

  if (dados.length === 0) {
    area.append(el('p', '', 'Você ainda não tem listas. Crie a primeira:'));
  } else {
    const grupo = el('fieldset', 'listas-grupo');
    grupo.append(el('legend', 'sr-only', 'Adicionar este jogo a uma lista'));
    for (const lista of dados) {
      const rotulo = el('label', 'lista-opcao');
      const caixa = document.createElement('input');
      caixa.type = 'checkbox';
      caixa.checked = lista.contem;
      caixa.addEventListener('change', async () => {
        const marcado = caixa.checked;
        caixa.disabled = true;
        limparAviso(area);
        const { status: resultado } = await api(`/api/lists/${lista.id}/items/${idJogo}`, {
          metodo: marcado ? 'PUT' : 'DELETE',
        });
        caixa.disabled = false;
        if (![200, 201, 204].includes(resultado)) {
          caixa.checked = !marcado; // desfaz
          mostrarAviso(area, mensagemDeErro(resultado), 'erro');
        } else {
          mostrarAviso(area, marcado ? `Adicionado a "${lista.nome}".` : `Removido de "${lista.nome}".`, 'ok');
        }
      });
      rotulo.append(caixa, el('span', '', lista.nome));
      grupo.append(rotulo);
    }
    area.append(grupo);
  }

  // Criar uma lista nova já com este jogo dentro
  const form = el('form', 'nova-lista');
  const rotulo = el('label', 'sr-only', 'Nome da nova lista');
  rotulo.htmlFor = 'nova-lista-nome';
  const campo = document.createElement('input');
  campo.id = 'nova-lista-nome';
  campo.maxLength = 80;
  campo.placeholder = 'Nova lista';
  campo.autocomplete = 'off';
  const botao = el('button', 'botao-secundario', 'Criar e adicionar');
  botao.type = 'submit';
  form.append(rotulo, campo, botao);
  area.append(form);
  const paragrafoLink = el('p', '');
  const linkListas = el('a', '', 'Ver minhas listas');
  linkListas.href = '/listas.html';
  paragrafoLink.append(linkListas);
  area.append(paragrafoLink);

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    limparAviso(area);
    const nome = campo.value.trim();
    if (!nome) {
      mostrarAviso(area, 'Dê um nome à lista.', 'erro');
      return;
    }
    botao.disabled = true;
    try {
      const criada = await api('/api/lists', { metodo: 'POST', corpo: { nome } });
      if (criada.status === 409) {
        mostrarAviso(area, 'Você já tem uma lista com esse nome.', 'erro');
      } else if (criada.status !== 201) {
        mostrarAviso(area, criada.dados?.erro || mensagemDeErro(criada.status), 'erro');
      } else {
        const adicionado = await api(`/api/lists/${criada.dados.id}/items/${idJogo}`, { metodo: 'PUT' });
        await montarListas();
        const nova = document.getElementById('listas-conteudo');
        mostrarAviso(
          nova,
          [200, 201].includes(adicionado.status)
            ? `Lista "${nome}" criada com este jogo.`
            : `Lista "${nome}" criada, mas não foi possível adicionar o jogo.`,
          [200, 201].includes(adicionado.status) ? 'ok' : 'erro'
        );
      }
    } catch (e) {
      mostrarAviso(area, 'Não foi possível falar com o servidor.', 'erro');
    } finally {
      botao.disabled = false;
    }
  });
}

// --- início -------------------------------------------------------------

// Carrega o jogo, a sessão do usuário e as seções da página. Também usado pelo botão 'Tentar novamente'.
async function iniciar() {
  caixaErro.hidden = true;
  artigo.hidden = true;

  if (!Number.isInteger(idJogo) || idJogo < 1) {
    estado.textContent = '';
    textoErro.textContent = 'Jogo inválido.';
    botaoTentar.hidden = true;
    caixaErro.hidden = false;
    return;
  }

  estado.textContent = 'Carregando jogo...';
  let resposta;
  try {
    resposta = await api(`/api/games/${idJogo}`);
  } catch (e) {
    resposta = { status: 0 };
  }

  estado.textContent = '';
  if (resposta.status === 404) {
    textoErro.textContent = 'Jogo não encontrado.';
    botaoTentar.hidden = true;
    caixaErro.hidden = false;
    return;
  }
  if (resposta.status !== 200) {
    textoErro.textContent = mensagemDeErro(resposta.status);
    botaoTentar.hidden = false;
    caixaErro.hidden = false;
    return;
  }

  mostrarJogo(resposta.dados);
  artigo.hidden = false;

  sessao = await window.sessaoPromise;
  await Promise.all([montarFormularioAvaliacao(), montarListas(), carregarAvaliacoes(true)]);
}

// Botão de recarregar quando algo falha ao abrir a página.
botaoTentar.addEventListener('click', iniciar);
// Começa a carregar a página assim que o script é lido.
iniciar();