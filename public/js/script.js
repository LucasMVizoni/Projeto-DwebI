// Botão de tema claro/escuro. A escolha fica salva no localStorage (chave 'tema').
const botaoTema = document.getElementById('theme-toggle');

// Mantém --header-h atualizado para a barra de busca grudar logo abaixo do menu fixo
// Mantém --header-h atualizado para a barra de busca grudar logo abaixo do menu fixo.
const cabecalho = document.querySelector('.header');
if (cabecalho) {
  const atualizarAlturaHeader = () => {
    document.documentElement.style.setProperty('--header-h', `${cabecalho.offsetHeight}px`);
  };
  atualizarAlturaHeader();
  window.addEventListener('resize', atualizarAlturaHeader);
}

botaoTema.addEventListener('click', () => {
  const atual = document.documentElement.dataset.theme;
  const novo = atual === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = novo;

  try {
    localStorage.setItem('tema', novo);
  } catch (e) {
    // sem localStorage: o tema vale só nesta visita
  }
});

// Sessão: pergunta ao servidor quem está logado (o cookie vai sozinho).
// Resolve com o usuário, ou null se não houver login.
// Sessão: pergunta ao servidor quem está logado (o cookie vai sozinho).
// Resolve com o usuário, ou null se não houver login.
async function carregarSessao() {
  try {
    const resposta = await fetch('/api/auth/me');
    return resposta.ok ? await resposta.json() : null;
  } catch (e) {
    return null;
  }
}

// Outros scripts (como o auth.js) esperam por esta promessa
// Outros scripts (como o auth.js) esperam por esta promessa.
window.sessaoPromise = carregarSessao();

// Se houver usuário logado, o botão LOGIN mostra o nome e aparece "sair"
// Se houver usuário logado, o botão LOGIN mostra o nome e aparece 'sair'.
window.sessaoPromise.then((usuario) => {
  if (!usuario) return;

  const botaoLogin = document.getElementById('login-btn');
  botaoLogin.querySelector('span').textContent = usuario.nome.split(' ')[0];
  botaoLogin.removeAttribute('href');
  botaoLogin.classList.add('logado');

  const botaoSair = document.createElement('button');
  botaoSair.type = 'button';
  botaoSair.className = 'logout-btn';
  botaoSair.textContent = 'sair';
  botaoSair.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  });
  botaoLogin.after(botaoSair);

  // Atalho para as listas do usuário, só no menu de quem está logado
  const linkListas = document.createElement('a');
  linkListas.href = '/listas.html';
  linkListas.textContent = 'minhas listas';
  if (window.location.pathname === '/listas.html') linkListas.setAttribute('aria-current', 'page');
  document.querySelector('.nav').append(linkListas);
});