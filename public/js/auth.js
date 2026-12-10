// Elementos da página de login/cadastro usados pelo script.
const msg = document.getElementById('auth-msg');
const formLogin = document.getElementById('form-login');
const formCadastro = document.getElementById('form-cadastro');
const abaEntrar = document.getElementById('tab-entrar');
const abaCadastro = document.getElementById('tab-cadastro');

// Mostra uma mensagem de erro acima do formulário.
function mostrarErro(texto) {
  msg.textContent = texto;
  msg.hidden = false;
}

// Esconde a mensagem de erro.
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

// Os botões de aba trocam entre o formulário de entrar e o de cadastro.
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
// Desativa o botão de envio enquanto a ação roda, para evitar envios duplicados.
// Recebe a função 'acao' (uma Promise) e reativa o botão ao final, mesmo com erro.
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
// Depois de entrar, volta para a página de onde o usuário veio (?voltar=/jogo.html?id=1).
// Só aceita caminhos do próprio site, para ninguém usar o login para redirecionar para fora.
function destinoApos() {
  const voltar = new URLSearchParams(window.location.search).get('voltar');
  return voltar && /^\/(?![\/\\])/.test(voltar) ? voltar : '/';
}

// Envia e-mail e senha para a API. Em caso de sucesso, o servidor grava o cookie e redirecionamos.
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

// Envio do formulário de entrar: valida o preenchimento e chama entrar().
formLogin.addEventListener('submit', (evento) => {
  evento.preventDefault();
  limparErro();
  const email = formLogin.email.value.trim();
  const senha = formLogin.senha.value;
  enviando(formLogin, () => entrar(email, senha));
});

// Envio do formulário de cadastro: valida nome, e-mail, senha e confirmação antes de chamar a API.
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
// Quem já está logado não precisa ver esta página: redireciona para a inicial.
window.sessaoPromise.then((usuario) => {
  if (usuario) window.location.href = destinoApos();
});