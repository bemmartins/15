// Sistema da escola: login, menu e navegação entre páginas.
import { api, usuarioAtual } from './api.js';
import { esc, lerForm, toast } from '/js/comum.js';

const PAGINAS = {
  visao: { titulo: 'Visão geral', ico: '✿', perfis: ['escola'], carregar: () => import('./paginas/visao.js') },
  alunas: { titulo: 'Alunas', ico: '🩰', perfis: ['escola'], carregar: () => import('./paginas/alunas.js') },
  matricula: { titulo: 'Nova matrícula', ico: '＋', perfis: ['escola'], carregar: () => import('./paginas/matricula.js') },
  turmas: { titulo: 'Turmas', ico: '❀', perfis: ['escola'], carregar: () => import('./paginas/turmas.js') },
  chamada: { titulo: 'Chamada', ico: '✓', perfis: ['escola', 'professora'], carregar: () => import('./paginas/chamada.js') },
  financeiro: { titulo: 'Financeiro', ico: 'R$', perfis: ['escola'], carregar: () => import('./paginas/financeiro.js') },
  evolucao: { titulo: 'Evolução de turma', ico: '↑', perfis: ['escola', 'professora'], carregar: () => import('./paginas/evolucao.js') },
  avisos: { titulo: 'Mural de avisos', ico: '✉', perfis: ['escola'], carregar: () => import('./paginas/avisos.js') },
  configuracoes: { titulo: 'Configurações', ico: '⚙', perfis: ['escola'], carregar: () => import('./paginas/configuracoes.js') },
  conta: { titulo: 'Minha conta', ico: '☺', perfis: ['escola', 'professora'], carregar: () => import('./paginas/conta.js') },
};

const $ = (s) => document.querySelector(s);

function paginaInicial(perfil) { return perfil === 'professora' ? 'chamada' : 'visao'; }

// ---------------- Login
function mostrarLogin() {
  $('#sistema').hidden = true;
  $('#tela-login').hidden = false;
  $('#login-email').focus();
}

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erro = $('#login-erro');
  const botao = e.target.querySelector('button[type=submit]');
  erro.hidden = true;
  botao.disabled = true;
  botao.textContent = 'Entrando…';
  try {
    const { token, usuario } = await api.post('/auth/login', lerForm(e.target));
    api.token.set(token);
    localStorage.setItem('bella_escola_usuario', JSON.stringify(usuario));
    location.hash = `#/${paginaInicial(usuario.perfil)}`;
    iniciarSistema();
  } catch (err) {
    erro.textContent = err.message;
    erro.hidden = false;
  } finally {
    botao.disabled = false;
    botao.textContent = 'Entrar';
  }
});

// ---------------- Sistema
function montarMenu(usuario) {
  $('#menu-perfil').textContent = usuario.perfil === 'escola' ? 'Escola' : 'Professora';
  $('#menu-usuario').textContent = usuario.nome;
  $('#nav').innerHTML = Object.entries(PAGINAS)
    .filter(([, p]) => p.perfis.includes(usuario.perfil))
    .map(([id, p]) => `<a href="#/${id}" data-pagina="${id}"><span class="ico" aria-hidden="true">${p.ico}</span>${esc(p.titulo)}</a>`)
    .join('');
}

function abrirMenu(abrir) {
  $('#menu').classList.toggle('aberto', abrir);
  $('#menu-fundo').classList.toggle('aberto', abrir);
  $('#btn-menu').setAttribute('aria-expanded', String(abrir));
}
$('#btn-menu').addEventListener('click', () => abrirMenu(true));
$('#menu-fundo').addEventListener('click', () => abrirMenu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrirMenu(false); });

$('#btn-sair').addEventListener('click', () => {
  api.token.limpar();
  localStorage.removeItem('bella_escola_usuario');
  location.hash = '';
  mostrarLogin();
});

let renderizacao = 0;
async function navegar() {
  const usuario = usuarioAtual();
  if (!usuario || !api.token.get()) return mostrarLogin();
  const [, id = '', ...params] = location.hash.split('/');
  const pagina = PAGINAS[id];
  if (!pagina || !pagina.perfis.includes(usuario.perfil)) {
    location.replace(`#/${paginaInicial(usuario.perfil)}`);
    return;
  }
  abrirMenu(false);
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('ativo', a.dataset.pagina === id));
  document.title = `${pagina.titulo} · Sala de Dança Bella`;
  const atual = ++renderizacao;
  const main = $('#pagina');
  try {
    const modulo = await pagina.carregar();
    if (atual !== renderizacao) return;
    main.innerHTML = '';
    await modulo.render(main, params.map(decodeURIComponent));
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (err) {
    console.error(err);
    toast(err.message, 'erro');
    main.innerHTML = `<div class="card vazio"><span class="icone">🩰</span>Não foi possível abrir esta página.<br><small>${esc(err.message)}</small></div>`;
  }
}

function iniciarSistema() {
  const usuario = usuarioAtual();
  $('#tela-login').hidden = true;
  $('#sistema').hidden = false;
  montarMenu(usuario);
  navegar();
}

window.addEventListener('hashchange', navegar);

if (usuarioAtual() && api.token.get()) {
  // Confere se o token ainda vale antes de abrir o sistema.
  api.get('/auth/eu').then(iniciarSistema).catch(mostrarLogin);
} else {
  mostrarLogin();
}
