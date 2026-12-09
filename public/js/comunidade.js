// Página de comunidades: explorar, criar/editar grupos (públicos ou particulares),
// gerenciar gêneros e jogos do grupo, pedidos, convites, membros e publicações.
// Tudo que vem de fora entra no DOM como texto (textContent), nunca como HTML.
import { criarCard } from './cards.js';

const POR_PAGINA = 20;

const $ = (id) => document.getElementById(id);

const aviso = $('comunidade-aviso');
const secaoExplorar = $('comunidades-explorar');
const secaoDetalhe = $('comunidade-detalhe');

// Formulário criar/editar
const painelForm = $('form-comunidade-painel');
const tituloForm = $('form-comunidade-titulo');
const formComunidade = $('form-comunidade');
const inputNome = $('com-nome');
const inputDescricao = $('com-descricao');
const caixaGeneros = $('com-generos');
const inputJogoBusca = $('com-jogo-busca');
const btnJogoBuscar = $('com-jogo-buscar');
const statusJogoBusca = $('com-jogo-status');
const resultadosJogos = $('com-jogo-resultados');
const listaJogosSelecionados = $('com-jogos-selecionados');
const btnFormSalvar = $('form-comunidade-salvar');

// Explorar
const btnNova = $('btn-nova-comunidade');
const linkLoginCriar = $('link-login-criar');
const formFiltro = $('form-filtro-comunidades');
const filtroQ = $('filtro-q');
const filtroGenero = $('filtro-genero');
const blocoEscopo = $('filtro-escopo');
const tabTodas = $('escopo-todas');
const tabMinhas = $('escopo-minhas');
const formConviteRapido = $('form-convite-rapido');
const inputConviteRapido = $('convite-codigo-input');
const listaComunidades = $('comunidades-lista');
const statusComunidades = $('comunidades-status');
const btnMaisComunidades = $('comunidades-mais');

// Detalhe
const detalheRestrito = $('detalhe-restrito');
const detalheConteudo = $('detalhe-conteudo');
const formConviteDetalhe = $('form-convite-detalhe');
const inputConviteDetalhe = $('detalhe-codigo-convite');
const painelDono = $('painel-dono');
const pedidosVazio = $('pedidos-vazio');
const pedidosLista = $('pedidos-lista');
const convitesVazio = $('convites-vazio');
const convitesLista = $('convites-lista');
const btnGerarConvite = $('btn-gerar-convite');
const detalheMembros = $('detalhe-membros');
const formPost = $('form-post');
const postConteudo = $('post-conteudo');
const postsAvisoEntrar = $('posts-aviso-entrar');
const detalhePosts = $('detalhe-posts');
const postsStatus = $('posts-status');
const btnMaisPosts = $('posts-mais');

let sessao = null;
let generosDisponiveis = [];

// Estado da listagem
let filtroEscopo = 'todas';
let comunidadesCarregadas = 0;
let comunidadesTotal = 0;
let carregandoLista = false;
let tokenLista = 0;

// Estado do formulário criar/editar
let editandoId = null;
let jogosSelecionados = []; // [{ igdb_id, titulo }]

// Estado do detalhe
let comunidadeAtual = null;
let postsCarregados = 0;
let postsTotal = 0;
let carregandoPosts = false;
let tokenDetalhe = 0;

// --- utilidades ---------------------------------------------------------

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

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

function mostrarAviso(texto, tipo = 'erro') {
  if (!texto) {
    aviso.textContent = '';
    aviso.hidden = true;
    return;
  }
  aviso.className = `aviso ${tipo === 'ok' ? 'msg-ok' : 'auth-msg'}`;
  aviso.setAttribute('role', tipo === 'ok' ? 'status' : 'alert');
  aviso.textContent = texto;
  aviso.hidden = false;
}

function mensagemDeErro(r) {
  if (r.dados?.detalhes?.length) return r.dados.detalhes.join('; ');
  if (r.dados?.erro) return r.dados.erro;
  if (r.status === 401) return 'Sua sessão expirou. Entre de novo.';
  if (r.status === 403) return 'Você não tem permissão para esta ação.';
  return 'Algo deu errado. Tente novamente.';
}

function formatarData(iso) {
  return new Date(iso).toLocaleDateString('pt-BR');
}

function lerParametrosUrl() {
  const params = new URLSearchParams(window.location.search);
  const idRaw = Number(params.get('id'));
  const id = Number.isInteger(idRaw) && idRaw > 0 ? idRaw : null;
  const convite = params.get('convite')?.trim() || null;
  return { id, convite };
}

function urlVoltarAtual() {
  return encodeURIComponent(window.location.pathname + window.location.search);
}

// --- gêneros e formulário criar/editar ----------------------------------

async function carregarGeneros() {
  const r = await api('/api/communities/genres');
  if (r.status !== 200 || !Array.isArray(r.dados)) return;
  generosDisponiveis = r.dados;

  filtroGenero.replaceChildren(el('option', '', 'Todos os gêneros'));
  filtroGenero.firstChild.value = '';
  for (const g of generosDisponiveis) {
    const opt = el('option', '', g);
    opt.value = g;
    filtroGenero.append(opt);
  }

  desenharCheckboxesGeneros([]);
}

function desenharCheckboxesGeneros(selecionados) {
  const marcados = new Set(selecionados);
  caixaGeneros.replaceChildren();
  for (const g of generosDisponiveis) {
    const label = el('label', 'genero-opcao');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = g;
    cb.checked = marcados.has(g);
    label.append(cb, el('span', '', g));
    caixaGeneros.append(label);
  }
}

function generosMarcados() {
  return [...caixaGeneros.querySelectorAll('input:checked')].map((cb) => cb.value);
}

function desenharJogosSelecionados() {
  listaJogosSelecionados.replaceChildren();
  for (const j of jogosSelecionados) {
    const li = el('li', 'chip chip-removivel');
    const span = el('span', '', j.titulo);
    const btn = el('button', 'chip-remover', '×');
    btn.type = 'button';
    btn.setAttribute('aria-label', `Remover ${j.titulo}`);
    btn.addEventListener('click', () => {
      jogosSelecionados = jogosSelecionados.filter((item) => item.igdb_id !== j.igdb_id);
      desenharJogosSelecionados();
    });
    li.append(span, btn);
    listaJogosSelecionados.append(li);
  }
}

function abrirFormulario(comunidade = null) {
  mostrarAviso('');
  editandoId = comunidade ? comunidade.id : null;
  tituloForm.textContent = comunidade ? `Editar "${comunidade.nome}"` : 'Nova comunidade';
  btnFormSalvar.textContent = comunidade ? 'Salvar alterações' : 'Criar comunidade';

  inputNome.value = comunidade ? comunidade.nome : '';
  inputDescricao.value = comunidade?.descricao || '';

  const privadaValor = comunidade?.privada ? 'true' : 'false';
  for (const radio of formComunidade.querySelectorAll('input[name="privada"]')) {
    radio.checked = radio.value === privadaValor;
  }

  desenharCheckboxesGeneros(comunidade?.generos || []);

  jogosSelecionados = (comunidade?.jogos || []).map((item) => ({
    igdb_id: item.igdb_id,
    titulo: item.jogo?.titulo || `Jogo #${item.igdb_id}`,
  }));
  desenharJogosSelecionados();

  inputJogoBusca.value = '';
  statusJogoBusca.textContent = '';
  resultadosJogos.replaceChildren();

  painelForm.hidden = false;
  inputNome.focus();
}

function fecharFormulario() {
  painelForm.hidden = true;
  editandoId = null;
}

async function buscarJogosParaGrupo() {
  const q = inputJogoBusca.value.trim();
  resultadosJogos.replaceChildren();
  if (q.length < 2) {
    statusJogoBusca.textContent = 'Digite pelo menos 2 caracteres para buscar um jogo.';
    return;
  }
  statusJogoBusca.textContent = 'Buscando no IGDB...';
  btnJogoBuscar.disabled = true;
  const r = await api(`/api/games/search?q=${encodeURIComponent(q)}&limit=6`);
  btnJogoBuscar.disabled = false;

  if (r.status === 503 || r.status === 502) {
    statusJogoBusca.textContent = 'Busca de jogos no IGDB indisponível no momento.';
    return;
  }
  if (r.status !== 200) {
    statusJogoBusca.textContent = mensagemDeErro(r);
    return;
  }
  if (r.dados.length === 0) {
    statusJogoBusca.textContent = 'Nenhum jogo encontrado.';
    return;
  }

  statusJogoBusca.textContent = '';
  for (const j of r.dados) {
    const li = el('li', 'jogo-busca-item');
    const ano = j.lancamento ? ` (${j.lancamento.slice(0, 4)})` : '';
    const nome = el('span', '', `${j.titulo}${ano}`);
    const jaTem = jogosSelecionados.some((s) => s.igdb_id === j.igdb_id);
    const btn = el('button', 'botao-secundario', jaTem ? 'Adicionado' : '+ Adicionar');
    btn.type = 'button';
    btn.disabled = jaTem;
    btn.addEventListener('click', () => {
      if (jogosSelecionados.length >= 20) {
        statusJogoBusca.textContent = 'Limite de 20 jogos por grupo.';
        return;
      }
      if (!jogosSelecionados.some((s) => s.igdb_id === j.igdb_id)) {
        jogosSelecionados.push({ igdb_id: j.igdb_id, titulo: j.titulo });
        desenharJogosSelecionados();
      }
      btn.textContent = 'Adicionado';
      btn.disabled = true;
    });
    li.append(nome, btn);
    resultadosJogos.append(li);
  }
}

btnJogoBuscar.addEventListener('click', buscarJogosParaGrupo);
inputJogoBusca.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    buscarJogosParaGrupo();
  }
});

$('form-comunidade-cancelar').addEventListener('click', fecharFormulario);

formComunidade.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  mostrarAviso('');

  const nome = inputNome.value.trim();
  const descricao = inputDescricao.value.trim();
  const privada = formComunidade.querySelector('input[name="privada"]:checked')?.value === 'true';
  const generos = generosMarcados();
  const jogos = jogosSelecionados.map((j) => j.igdb_id);

  if (nome.length < 2) {
    mostrarAviso('O nome do grupo deve ter pelo menos 2 caracteres.');
    inputNome.focus();
    return;
  }
  if (generos.length > 10) {
    mostrarAviso('Selecione no máximo 10 gêneros.');
    return;
  }

  const corpo = { nome, descricao: descricao || null, privada, generos, jogos };
  btnFormSalvar.disabled = true;
  const r = editandoId
    ? await api(`/api/communities/${editandoId}`, { metodo: 'PATCH', corpo })
    : await api('/api/communities', { metodo: 'POST', corpo });
  btnFormSalvar.disabled = false;

  if (r.status !== 201 && r.status !== 200) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  const idSalvo = r.dados.id;
  const foiEdicao = Boolean(editandoId);
  fecharFormulario();
  await abrirComunidade(idSalvo, !foiEdicao);
  mostrarAviso(foiEdicao ? 'Comunidade atualizada!' : 'Comunidade criada!', 'ok');
});

// --- listagem de comunidades --------------------------------------------

function cardComunidade(c) {
  const li = el('li', 'comunidade-card');

  const topo = el('div', 'comunidade-card-topo');
  const badges = el('div', 'comunidade-badges');
  badges.append(el('span', `badge ${c.privada ? 'badge-privada' : 'badge-publica'}`, c.privada ? 'Particular' : 'Pública'));
  if (c.sou_dono) {
    badges.append(el('span', 'badge badge-dono', 'Dono'));
  } else if (c.sou_membro) {
    badges.append(el('span', 'badge badge-membro', 'Membro'));
  } else if (c.pedido_pendente) {
    badges.append(el('span', 'badge badge-pendente', 'Pedido pendente'));
  }

  const titulo = el('h2', 'comunidade-card-titulo', c.nome);
  topo.append(badges, titulo);

  const desc = el('p', 'comunidade-card-desc', c.descricao || 'Sem descrição.');

  const chips = el('ul', 'chips');
  for (const g of c.generos || []) {
    chips.append(el('li', 'chip', g));
  }

  const rodape = el('div', 'comunidade-card-rodape');
  const membrosTexto = `${c.total_membros} ${c.total_membros === 1 ? 'membro' : 'membros'}`;
  const jogosTexto = `${c.total_jogos} ${c.total_jogos === 1 ? 'jogo' : 'jogos'}`;
  const meta = el('span', 'jogo-meta', `${membrosTexto} · ${jogosTexto} · por ${c.criador_nome}`);

  const link = el('a', 'botao-link', 'Abrir');
  link.href = `/comunidade.html?id=${c.id}`;
  link.addEventListener('click', (ev) => {
    ev.preventDefault();
    abrirComunidade(c.id, true);
  });

  rodape.append(meta, link);
  li.append(topo, desc);
  if (c.generos?.length) li.append(chips);
  li.append(rodape);
  return li;
}

async function carregarLista({ reiniciar = false } = {}) {
  if (reiniciar) {
    tokenLista++;
    comunidadesCarregadas = 0;
    comunidadesTotal = 0;
    carregandoLista = false;
    listaComunidades.replaceChildren();
    btnMaisComunidades.hidden = true;
  }
  if (carregandoLista) return;

  const token = tokenLista;
  carregandoLista = true;
  statusComunidades.textContent = 'Carregando comunidades...';
  btnMaisComunidades.hidden = true;

  const params = new URLSearchParams({
    limit: String(POR_PAGINA),
    offset: String(comunidadesCarregadas),
  });
  const q = filtroQ.value.trim();
  const genero = filtroGenero.value;
  if (q) params.set('q', q);
  if (genero) params.set('genero', genero);
  if (filtroEscopo === 'minhas') params.set('filtro', 'minhas');

  const r = await api(`/api/communities?${params}`);
  if (token !== tokenLista) return;
  carregandoLista = false;

  if (r.status !== 200) {
    statusComunidades.textContent = '';
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  comunidadesTotal = r.dados.total;
  for (const c of r.dados.comunidades) {
    listaComunidades.append(cardComunidade(c));
  }
  comunidadesCarregadas += r.dados.comunidades.length;

  if (comunidadesTotal === 0) {
    statusComunidades.textContent = filtroEscopo === 'minhas'
      ? 'Você ainda não participa de nenhuma comunidade.'
      : 'Nenhuma comunidade encontrada.';
  } else {
    statusComunidades.textContent = '';
  }
  btnMaisComunidades.hidden = comunidadesCarregadas >= comunidadesTotal;
}

formFiltro.addEventListener('submit', (ev) => {
  ev.preventDefault();
  mostrarAviso('');
  carregarLista({ reiniciar: true });
});

filtroGenero.addEventListener('change', () => {
  mostrarAviso('');
  carregarLista({ reiniciar: true });
});

tabTodas.addEventListener('click', () => {
  filtroEscopo = 'todas';
  tabTodas.setAttribute('aria-selected', 'true');
  tabMinhas.setAttribute('aria-selected', 'false');
  carregarLista({ reiniciar: true });
});

tabMinhas.addEventListener('click', () => {
  filtroEscopo = 'minhas';
  tabTodas.setAttribute('aria-selected', 'false');
  tabMinhas.setAttribute('aria-selected', 'true');
  carregarLista({ reiniciar: true });
});

btnMaisComunidades.addEventListener('click', () => carregarLista());

btnNova.addEventListener('click', () => abrirFormulario(null));

formConviteRapido.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const codigo = inputConviteRapido.value.trim();
  if (!codigo) {
    mostrarAviso('Informe um código de convite.');
    return;
  }
  await aceitarConvite(codigo);
});

// --- detalhe da comunidade ----------------------------------------------

function mostrarExplorar(empurrarHistorico = false) {
  tokenDetalhe++;
  comunidadeAtual = null;
  secaoDetalhe.hidden = true;
  secaoExplorar.hidden = false;
  document.title = 'Comunidades | GamerIndex BR';
  if (empurrarHistorico) history.pushState(null, '', '/comunidade.html');
  carregarLista({ reiniciar: true });
}

$('btn-voltar-comunidades').addEventListener('click', (ev) => {
  ev.preventDefault();
  fecharFormulario();
  mostrarAviso('');
  mostrarExplorar(true);
});

async function abrirComunidade(id, empurrarHistorico = false) {
  const token = ++tokenDetalhe;
  secaoExplorar.hidden = true;
  secaoDetalhe.hidden = false;
  detalheRestrito.hidden = true;
  detalheConteudo.hidden = true;
  formConviteDetalhe.hidden = true;

  if (empurrarHistorico) history.pushState(null, '', `/comunidade.html?id=${id}`);

  const r = await api(`/api/communities/${id}`);
  if (token !== tokenDetalhe) return;

  if (r.status === 404) {
    mostrarExplorar(false);
    history.replaceState(null, '', '/comunidade.html');
    mostrarAviso('Comunidade não encontrada.');
    return;
  }
  if (r.status !== 200) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  comunidadeAtual = r.dados;
  desenharDetalhe(token);
}

function desenharDetalhe(token) {
  const c = comunidadeAtual;
  document.title = `${c.nome} | Comunidades | GamerIndex BR`;

  const vis = $('detalhe-visibilidade');
  vis.className = `badge ${c.privada ? 'badge-privada' : 'badge-publica'}`;
  vis.textContent = c.privada ? 'Particular' : 'Pública';

  const papel = $('detalhe-papel');
  if (c.sou_dono) {
    papel.className = 'badge badge-dono';
    papel.textContent = 'Dono';
    papel.hidden = false;
  } else if (c.sou_membro) {
    papel.className = 'badge badge-membro';
    papel.textContent = 'Membro';
    papel.hidden = false;
  } else if (c.pedido_pendente) {
    papel.className = 'badge badge-pendente';
    papel.textContent = 'Pedido pendente';
    papel.hidden = false;
  } else {
    papel.hidden = true;
  }

  $('detalhe-nome').textContent = c.nome;
  const mTxt = `${c.total_membros} ${c.total_membros === 1 ? 'membro' : 'membros'}`;
  const jTxt = `${c.total_jogos} ${c.total_jogos === 1 ? 'jogo' : 'jogos'}`;
  $('detalhe-meta').textContent = `Criado por ${c.criador_nome} em ${formatarData(c.criado_em)} · ${mTxt} · ${jTxt}`;

  const chips = $('detalhe-generos');
  chips.replaceChildren();
  for (const g of c.generos || []) {
    chips.append(el('li', 'chip', g));
  }
  chips.hidden = !c.generos?.length;

  const descEl = $('detalhe-descricao');
  descEl.textContent = c.descricao || 'Sem descrição.';

  desenharAcoesDetalhe();

  formConviteDetalhe.hidden = !(c.privada && !c.sou_membro && sessao);

  if (c.acesso_restrito) {
    detalheRestrito.hidden = false;
    detalheConteudo.hidden = true;
    return;
  }

  detalheRestrito.hidden = true;
  detalheConteudo.hidden = false;

  desenharJogosGrupo();
  desenharMembros();

  if (c.sou_dono && c.privada) {
    painelDono.hidden = false;
    carregarPainelDono(token);
  } else {
    painelDono.hidden = true;
  }

  formPost.hidden = !c.sou_membro;
  postsAvisoEntrar.hidden = c.sou_membro;
  postsAvisoEntrar.textContent = sessao ? 'Entre no grupo para publicar.' : 'Entre na sua conta e participe do grupo para publicar.';

  carregarPosts(token, { reiniciar: true });
}

function desenharAcoesDetalhe() {
  const c = comunidadeAtual;
  const acoes = $('detalhe-acoes');
  acoes.replaceChildren();

  if (!sessao) {
    const a = el('a', 'botao-link', 'Entrar para participar');
    a.href = `/login.html?voltar=${urlVoltarAtual()}`;
    acoes.append(a);
    return;
  }

  if (c.sou_dono) {
    const btnEditar = el('button', 'botao-secundario', 'Editar grupo');
    btnEditar.type = 'button';
    btnEditar.addEventListener('click', () => abrirFormulario(c));

    const btnApagar = el('button', 'botao-perigo', 'Apagar grupo');
    btnApagar.type = 'button';
    btnApagar.addEventListener('click', apagarGrupo);

    acoes.append(btnEditar, btnApagar);
    return;
  }

  if (c.sou_membro) {
    const btnSair = el('button', 'botao-secundario', 'Sair do grupo');
    btnSair.type = 'button';
    btnSair.addEventListener('click', sairDoGrupo);
    acoes.append(btnSair);
    return;
  }

  if (c.privada && c.pedido_pendente) {
    const btnCancelar = el('button', 'botao-secundario', 'Cancelar pedido');
    btnCancelar.type = 'button';
    btnCancelar.addEventListener('click', cancelarMeuPedido);
    acoes.append(btnCancelar);
    return;
  }

  const textoBtn = c.privada ? 'Pedir para entrar' : 'Participar do grupo';
  const btnEntrar = el('button', 'auth-submit', textoBtn);
  btnEntrar.type = 'button';
  btnEntrar.addEventListener('click', () => entrarNoGrupo());
  acoes.append(btnEntrar);
}

function desenharJogosGrupo() {
  const grade = $('detalhe-jogos');
  const vazioJogos = $('detalhe-jogos-vazio');
  grade.replaceChildren();

  if (!comunidadeAtual.jogos || comunidadeAtual.jogos.length === 0) {
    vazioJogos.hidden = false;
    return;
  }
  vazioJogos.hidden = true;

  for (const item of comunidadeAtual.jogos) {
    const jogo = item.jogo || {
      igdb_id: item.igdb_id,
      titulo: `Jogo #${item.igdb_id}`,
      capa_url: null,
      lancamento: null,
      generos: [],
      nota_igdb: null,
    };
    grade.append(criarCard(jogo));
  }
}

function desenharMembros() {
  detalheMembros.replaceChildren();
  const c = comunidadeAtual;

  for (const m of c.membros || []) {
    const li = el('li', 'membro-item');
    const info = el('div', 'membro-info');
    info.append(el('strong', '', m.nome));
    if (m.dono) {
      info.append(el('span', 'badge badge-dono', 'Dono'));
    }
    info.append(el('span', 'jogo-meta', `entrou em ${formatarData(m.entrou_em)}`));

    li.append(info);

    // Apenas o dono do grupo vê e pode usar o botão Expulsar, e não para si mesmo
    if (c.sou_dono && !m.dono) {
      const btnExpulsar = el('button', 'botao-perigo', 'Expulsar');
      btnExpulsar.type = 'button';
      btnExpulsar.addEventListener('click', () => expulsarMembro(m));
      li.append(btnExpulsar);
    }
    detalheMembros.append(li);
  }
}

// --- ações de participação / dono ---------------------------------------

async function entrarNoGrupo(codigo = null) {
  if (!comunidadeAtual) return;
  mostrarAviso('');
  const id = comunidadeAtual.id;
  const r = await api(`/api/communities/${id}/join`, {
    metodo: 'POST',
    corpo: codigo ? { codigo } : {},
  });

  if (r.status !== 200 && r.status !== 201 && r.status !== 202) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  if (r.status === 202) {
    mostrarAviso('Pedido enviado ao dono do grupo!', 'ok');
  } else {
    mostrarAviso('Você entrou na comunidade!', 'ok');
  }
  await abrirComunidade(id, false);
}

formConviteDetalhe.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const codigo = inputConviteDetalhe.value.trim();
  if (!codigo) {
    mostrarAviso('Cole o código de convite.');
    return;
  }
  await entrarNoGrupo(codigo);
  inputConviteDetalhe.value = '';
});

async function aceitarConvite(codigo) {
  mostrarAviso('');
  const r = await api(`/api/communities/invites/${encodeURIComponent(codigo)}/accept`, {
    metodo: 'POST',
  });
  if (r.status !== 200 && r.status !== 201) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  inputConviteRapido.value = '';
  await abrirComunidade(r.dados.community_id, true);
  mostrarAviso(`Você entrou em "${r.dados.nome}"!`, 'ok');
}

async function cancelarMeuPedido() {
  if (!comunidadeAtual || !sessao) return;
  mostrarAviso('');
  const id = comunidadeAtual.id;
  const r = await api(`/api/communities/${id}/requests/${sessao.id}`, { metodo: 'DELETE' });
  if (r.status !== 204 && r.status !== 404) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await abrirComunidade(id, false);
}

async function sairDoGrupo() {
  if (!comunidadeAtual) return;
  if (!window.confirm(`Sair da comunidade "${comunidadeAtual.nome}"?`)) return;
  mostrarAviso('');
  const id = comunidadeAtual.id;
  const r = await api(`/api/communities/${id}/members/me`, { metodo: 'DELETE' });
  if (r.status !== 204) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await abrirComunidade(id, false);
  mostrarAviso('Você saiu da comunidade.', 'ok');
}

async function expulsarMembro(membro) {
  if (!comunidadeAtual) return;
  if (!window.confirm(`Expulsar ${membro.nome} do grupo "${comunidadeAtual.nome}"?`)) return;
  mostrarAviso('');
  const id = comunidadeAtual.id;
  const r = await api(`/api/communities/${id}/members/${membro.id}`, { metodo: 'DELETE' });
  if (r.status !== 204) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await abrirComunidade(id, false);
  mostrarAviso(`${membro.nome} foi expulso do grupo.`, 'ok');
}

async function apagarGrupo() {
  if (!comunidadeAtual) return;
  if (!window.confirm(`Apagar permanentemente o grupo "${comunidadeAtual.nome}" e todas as publicações?`)) return;
  mostrarAviso('');
  const r = await api(`/api/communities/${comunidadeAtual.id}`, { metodo: 'DELETE' });
  if (r.status !== 204) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  fecharFormulario();
  mostrarExplorar(true);
  mostrarAviso('Comunidade apagada.', 'ok');
}

// --- pedidos e convites (dono) ------------------------------------------

async function carregarPainelDono(token) {
  const id = comunidadeAtual.id;
  const [reqRes, invRes] = await Promise.all([
    api(`/api/communities/${id}/requests`),
    api(`/api/communities/${id}/invites`),
  ]);
  if (token !== tokenDetalhe) return;

  if (reqRes.status === 200) desenharPedidos(reqRes.dados);
  if (invRes.status === 200) desenharConvites(invRes.dados);
}

function desenharPedidos(pedidos) {
  pedidosLista.replaceChildren();
  pedidosVazio.hidden = pedidos.length > 0;
  for (const p of pedidos) {
    const li = el('li', 'avaliacao pedido-item');
    const info = el('div', 'avaliacao-cabeca');
    info.append(
      el('strong', '', p.nome),
      el('span', 'avaliacao-data', formatarData(p.criado_em))
    );

    const botoes = el('div', 'lista-botoes');
    const btnAprovar = el('button', 'auth-submit btn-pequeno', 'Aprovar');
    btnAprovar.type = 'button';
    btnAprovar.addEventListener('click', () => responderPedido(p.user_id, true));

    const btnRecusar = el('button', 'botao-perigo btn-pequeno', 'Recusar');
    btnRecusar.type = 'button';
    btnRecusar.addEventListener('click', () => responderPedido(p.user_id, false));

    botoes.append(btnAprovar, btnRecusar);
    li.append(info, botoes);
    pedidosLista.append(li);
  }
}

async function responderPedido(userId, aprovar) {
  if (!comunidadeAtual) return;
  mostrarAviso('');
  const id = comunidadeAtual.id;
  const r = aprovar
    ? await api(`/api/communities/${id}/requests/${userId}/approve`, { metodo: 'POST' })
    : await api(`/api/communities/${id}/requests/${userId}`, { metodo: 'DELETE' });

  if (r.status !== 200 && r.status !== 204) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await abrirComunidade(id, false);
}

function desenharConvites(convites) {
  convitesLista.replaceChildren();
  convitesVazio.hidden = convites.length > 0;
  for (const c of convites) {
    const li = el('li', 'avaliacao convite-item');
    const linkConvite = `${window.location.origin}/comunidade.html?id=${comunidadeAtual.id}&convite=${c.codigo}`;

    const topo = el('div', 'avaliacao-cabeca');
    const codigoEl = el('code', 'convite-codigo', c.codigo);
    topo.append(codigoEl, el('span', 'avaliacao-data', formatarData(c.criado_em)));

    const botoes = el('div', 'lista-botoes');
    const btnCopiar = el('button', 'botao-secundario btn-pequeno', 'Copiar link');
    btnCopiar.type = 'button';
    btnCopiar.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(linkConvite);
        btnCopiar.textContent = 'Copiado!';
        setTimeout(() => { btnCopiar.textContent = 'Copiar link'; }, 2000);
      } catch {
        window.prompt('Copie o link de convite:', linkConvite);
      }
    });

    const btnRevogar = el('button', 'botao-perigo btn-pequeno', 'Revogar');
    btnRevogar.type = 'button';
    btnRevogar.addEventListener('click', () => revogarConvite(c.id));

    botoes.append(btnCopiar, btnRevogar);
    li.append(topo, botoes);
    convitesLista.append(li);
  }
}

btnGerarConvite.addEventListener('click', async () => {
  if (!comunidadeAtual) return;
  mostrarAviso('');
  btnGerarConvite.disabled = true;
  const r = await api(`/api/communities/${comunidadeAtual.id}/invites`, { metodo: 'POST' });
  btnGerarConvite.disabled = false;
  if (r.status !== 201) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await carregarPainelDono(tokenDetalhe);
});

async function revogarConvite(inviteId) {
  if (!comunidadeAtual) return;
  mostrarAviso('');
  const r = await api(`/api/communities/${comunidadeAtual.id}/invites/${inviteId}`, { metodo: 'DELETE' });
  if (r.status !== 204) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  await carregarPainelDono(tokenDetalhe);
}

// --- publicações (posts) ------------------------------------------------

function criarPostItem(p) {
  const li = el('li', 'avaliacao');
  const cabeca = el('div', 'avaliacao-cabeca');
  cabeca.append(
    el('strong', '', p.autor),
    el('span', 'avaliacao-data', formatarData(p.criado_em))
  );
  const texto = el('p', 'avaliacao-texto', p.conteudo);
  li.append(cabeca, texto);

  if (sessao && (p.user_id === sessao.id || comunidadeAtual?.sou_dono)) {
    const btnApagar = el('button', 'botao-perigo btn-pequeno', 'Apagar');
    btnApagar.type = 'button';
    btnApagar.addEventListener('click', () => apagarPost(p.id, li, btnApagar));
    li.append(btnApagar);
  }
  return li;
}

async function carregarPosts(token, { reiniciar = false } = {}) {
  if (!comunidadeAtual) return;
  if (reiniciar) {
    postsCarregados = 0;
    postsTotal = 0;
    carregandoPosts = false;
    detalhePosts.replaceChildren();
    btnMaisPosts.hidden = true;
  }
  if (carregandoPosts) return;

  carregandoPosts = true;
  postsStatus.textContent = 'Carregando publicações...';
  btnMaisPosts.hidden = true;

  const r = await api(`/api/communities/${comunidadeAtual.id}/posts?limit=${POR_PAGINA}&offset=${postsCarregados}`);
  if (token !== tokenDetalhe) return;
  carregandoPosts = false;

  if (r.status !== 200) {
    postsStatus.textContent = '';
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  postsTotal = r.dados.total;
  for (const p of r.dados.posts) {
    detalhePosts.append(criarPostItem(p));
  }
  postsCarregados += r.dados.posts.length;

  postsStatus.textContent = postsTotal === 0 ? 'Nenhuma publicação ainda. Seja o primeiro a conversar!' : '';
  btnMaisPosts.hidden = postsCarregados >= postsTotal;
}

btnMaisPosts.addEventListener('click', () => carregarPosts(tokenDetalhe));

formPost.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!comunidadeAtual) return;
  mostrarAviso('');

  const conteudo = postConteudo.value.trim();
  if (!conteudo) {
    mostrarAviso('Escreva algo antes de publicar.');
    postConteudo.focus();
    return;
  }

  const btn = formPost.querySelector('button[type="submit"]');
  btn.disabled = true;
  const r = await api(`/api/communities/${comunidadeAtual.id}/posts`, {
    metodo: 'POST',
    corpo: { conteudo },
  });
  btn.disabled = false;

  if (r.status !== 201) {
    mostrarAviso(mensagemDeErro(r));
    return;
  }

  postConteudo.value = '';
  detalhePosts.prepend(criarPostItem(r.dados));
  postsCarregados++;
  postsTotal++;
  postsStatus.textContent = '';
});

async function apagarPost(postId, li, btn) {
  if (!comunidadeAtual) return;
  btn.disabled = true;
  mostrarAviso('');
  const r = await api(`/api/communities/${comunidadeAtual.id}/posts/${postId}`, { metodo: 'DELETE' });
  if (r.status !== 204 && r.status !== 404) {
    btn.disabled = false;
    mostrarAviso(mensagemDeErro(r));
    return;
  }
  li.remove();
  postsCarregados = Math.max(0, postsCarregados - 1);
  postsTotal = Math.max(0, postsTotal - 1);
  if (postsTotal === 0) {
    postsStatus.textContent = 'Nenhuma publicação ainda. Seja o primeiro a conversar!';
  }
}

// --- histórico e início -------------------------------------------------

window.addEventListener('popstate', () => {
  fecharFormulario();
  mostrarAviso('');
  const { id } = lerParametrosUrl();
  if (id) abrirComunidade(id, false);
  else mostrarExplorar(false);
});

async function iniciar() {
  sessao = await window.sessaoPromise;

  if (sessao) {
    btnNova.hidden = false;
    blocoEscopo.hidden = false;
    formConviteRapido.hidden = false;
  } else {
    linkLoginCriar.href = `/login.html?voltar=${urlVoltarAtual()}`;
    linkLoginCriar.hidden = false;
  }

  await carregarGeneros();

  const { id, convite } = lerParametrosUrl();

  if (convite) {
    if (!sessao) {
      mostrarAviso('Você recebeu um convite! Entre na sua conta para participar do grupo.');
      if (id) await abrirComunidade(id, false);
      else await carregarLista({ reiniciar: true });
      return;
    }
    const r = await api(`/api/communities/invites/${encodeURIComponent(convite)}/accept`, {
      metodo: 'POST',
    });
    if (r.status === 200 || r.status === 201) {
      history.replaceState(null, '', `/comunidade.html?id=${r.dados.community_id}`);
      await abrirComunidade(r.dados.community_id, false);
      mostrarAviso(`Você entrou em "${r.dados.nome}" pelo convite!`, 'ok');
      return;
    }
    mostrarAviso(mensagemDeErro(r));
  }

  if (id) {
    await abrirComunidade(id, false);
  } else {
    await carregarLista({ reiniciar: true });
  }
}

iniciar();
