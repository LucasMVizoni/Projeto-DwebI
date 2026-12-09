const msg = document.getElementById('auth-msg');
const formLogin = document.getElementById('form-login');
const formCadastro = document.getElementById('form-cadastro');
const abaEntrar = document.getElementById('tab-entrar');
const abaCadastro = document.getElementById('tab-cadastro');

function mostrarErro(texto) {
  msg.textContent = texto;
  msg.hidden = false;
}

function limparErro() {
  msg.hidden = true;
  msg.textContent = '';
}

// Alterna entre "Entrar" e "Criar conta"
function mostrarAba(cadastro) {
  limparErro();
  formLogin.hidden = cadastro;
  formCadastro.hidden = !cadastro;
  abaEntrar.setAttribute('aria-selected', String(!cadastro));
  abaCadastro.setAttribute('aria-selected', String(cadastro));
  history.replaceState(null, '', cadastro ? '#cadastro' : '#');
}

abaEntrar.addEventListener('click', () => mostrarAba(false));
abaCadastro.addEventListener('click', () => mostrarAba(true));
if (location.hash === '#cadastro') mostrarAba(true);

// Chamada JSON à API. Sempre devolve { status, dados }.
async function chamarApi(caminho, corpo) {
  const resposta = await fetch(caminho, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  let dados = null;
  try {
    dados = await resposta.json();
  } catch (e) {
    // resposta sem corpo
  }
  return { status: resposta.status, dados };
}

// Mantém o botão desativado enquanto a requisição está em andamento
async function enviando(form, acao) {
  const botao = form.querySelector('button[type="submit"]');
  botao.disabled = true;
  try {
    await acao();
  } catch (e) {
    mostrarErro('Não foi possível falar com o servidor. Tente novamente.');
  } finally {
    botao.disabled = false;
  }
}

// Depois de entrar, volta para a página de onde o usuário veio (?voltar=/jogo.html?id=1).
// Só aceita caminhos do próprio site, para ninguém usar o login para redirecionar para fora.
function destinoApos() {
  const voltar = new URLSearchParams(window.location.search).get('voltar');
  return voltar && /^\/(?![\/\\])/.test(voltar) ? voltar : '/';
}

async function entrar(email, senha) {
  const { status, dados } = await chamarApi('/api/auth/login', { email, senha });

  if (status === 200) {
    window.location.href = destinoApos();
  } else if (status === 401) {
    mostrarErro('E-mail ou senha inválidos.');
  } else if (status === 400) {
    mostrarErro('Informe e-mail e senha.');
  } else {
    mostrarErro((dados && dados.erro) || 'Erro inesperado. Tente novamente.');
  }
}

formLogin.addEventListener('submit', (evento) => {
  evento.preventDefault();
  limparErro();
  const email = formLogin.email.value.trim();
  const senha = formLogin.senha.value;
  enviando(formLogin, () => entrar(email, senha));
});

formCadastro.addEventListener('submit', (evento) => {
  evento.preventDefault();
  limparErro();

  const nome = formCadastro.nome.value.trim();
  const email = formCadastro.email.value.trim();
  const senha = formCadastro.senha.value;

  if (senha !== formCadastro.senha2.value) {
    mostrarErro('As senhas não conferem.');
    return;
  }

  enviando(formCadastro, async () => {
    const { status, dados } = await chamarApi('/api/auth/register', { nome, email, senha });

    if (status === 201) {
      // Conta criada: já entra com os mesmos dados
      await entrar(email, senha);
    } else if (status === 409) {
      mostrarErro('Este e-mail já está cadastrado. Tente entrar.');
    } else if (status === 400 && dados && dados.detalhes) {
      mostrarErro('Corrija os dados: ' + dados.detalhes.join('; ') + '.');
    } else {
      mostrarErro((dados && dados.erro) || 'Erro inesperado. Tente novamente.');
    }
  });
});

// Quem já está logado não precisa ver esta página
window.sessaoPromise.then((usuario) => {
  if (usuario) window.location.href = destinoApos();
});