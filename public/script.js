
const botaoTema = document.getElementById('theme-toggle');

botaoTema.addEventListener('click', () => {
  const atual = document.documentElement.dataset.theme;
  const novo = atual === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = novo;

  try {
    localStorage.setItem('tema', novo);
  } catch (e) {
    
  }
});