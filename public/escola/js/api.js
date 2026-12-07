// Instância da API do sistema da escola (token guardado no navegador).
import { criarApi } from '/js/comum.js';

export const api = criarApi('bella_escola_token', () => {
  localStorage.removeItem('bella_escola_usuario');
  location.hash = '';
  location.reload();
});

export function usuarioAtual() {
  try { return JSON.parse(localStorage.getItem('bella_escola_usuario')); } catch { return null; }
}

export const ehEscola = () => usuarioAtual()?.perfil === 'escola';
