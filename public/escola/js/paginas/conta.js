import { api, usuarioAtual } from '../api.js';
import { esc, lerForm, toast } from '/js/comum.js';

export async function render(main) {
  const u = usuarioAtual();
  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Minha conta</h1><p class="suave">${esc(u.nome)} · ${esc(u.email)}</p></div></div>
    <form id="form-senha" class="card" novalidate style="max-width:480px">
      <h2 style="margin-bottom:16px">Trocar senha</h2>
      <div class="campo"><label for="s-atual">Senha atual</label><input id="s-atual" name="senha_atual" type="password" autocomplete="current-password" required></div>
      <div class="campo"><label for="s-nova">Nova senha</label><input id="s-nova" name="nova_senha" type="password" autocomplete="new-password" minlength="8" required>
        <div class="dica">Pelo menos 8 caracteres, com letras e números.</div></div>
      <div class="campo"><label for="s-conf">Repita a nova senha</label><input id="s-conf" name="confirmar" type="password" autocomplete="new-password" required></div>
      <p id="s-erro" class="erro-form" role="alert" hidden></p>
      <button class="btn btn-bloco" type="submit">Salvar nova senha</button>
    </form>`;
  const form = main.querySelector('#form-senha');
  const erro = main.querySelector('#s-erro');
  form.addEventListener('input', () => { erro.hidden = true; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(form);
    if (d.nova_senha !== d.confirmar) { erro.textContent = 'As duas senhas novas não são iguais.'; erro.hidden = false; return; }
    try {
      await api.put('/auth/senha', { senha_atual: d.senha_atual, nova_senha: d.nova_senha });
      form.reset();
      toast('Senha alterada! Use a nova senha no próximo login.', 'ok');
    } catch (err) { erro.textContent = err.message; erro.hidden = false; }
  });
}
