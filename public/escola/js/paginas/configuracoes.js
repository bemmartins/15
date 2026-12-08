import { api } from '../api.js';
import { esc, lerForm, toast, modal, confirmar, telefoneMascara } from '/js/comum.js';

export async function render(main) {
  const c = await api.get('/configuracoes');
  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Configurações</h1><p class="suave">Regras da escola. As mudanças valem a partir de agora.</p></div></div>
    <form id="form-config" novalidate class="grade-2">
      <section class="card">
        <h2 style="margin-bottom:6px">Evolução de turma</h2>
        <p class="suave" style="margin-bottom:16px;font-size:.88rem">A aluna fica apta a subir quando cumpre as três regras.</p>
        <div class="campo"><label for="c-meses">Meses mínimos na turma atual</label><input id="c-meses" name="meses_minimos" type="number" min="0" max="60" value="${c.meses_minimos}"></div>
        <div class="campo"><label for="c-freq">Frequência mínima (%)</label><input id="c-freq" name="frequencia_minima" type="number" min="0" max="100" value="${c.frequencia_minima}"></div>
        <div class="campo"><label for="c-nota">Nota mínima da professora (1 a 5)</label><input id="c-nota" name="nota_minima" type="number" min="1" max="5" value="${c.nota_minima}"></div>
      </section>
      <section class="card">
        <h2 style="margin-bottom:6px">Financeiro</h2>
        <p class="suave" style="margin-bottom:16px;font-size:.88rem">Valem para as próximas mensalidades geradas; as já geradas não mudam.</p>
        <div class="campo"><label for="c-venc">Dia de vencimento</label><input id="c-venc" name="dia_vencimento" type="number" min="1" max="28" value="${c.dia_vencimento}"></div>
        <div class="campo"><label for="c-desc">Desconto para irmãs (%)</label><input id="c-desc" name="desconto_irmas" type="number" min="0" max="100" value="${c.desconto_irmas}"><div class="dica">Aplicado da segunda filha em diante.</div></div>
        <div class="campo"><label for="c-pix">Chave Pix da escola</label><input id="c-pix" name="chave_pix" value="${esc(c.chave_pix)}"></div>
        <button class="btn btn-bloco" type="submit">Salvar configurações</button>
      </section>
    </form>
    <section class="card" style="margin-top:16px">
      <div class="secao-titulo"><div><h2>Equipe</h2><p class="suave" style="font-size:.88rem">Só quem está aqui consegue entrar no sistema. Desative a conta de quem sair da escola.</p></div>
        <button class="btn btn-p" id="nova-conta" type="button">Nova conta</button></div>
      <div id="equipe"></div>
    </section>`;
  carregarEquipe(main);
  main.querySelector('#nova-conta').addEventListener('click', () => novaConta(main));
  main.querySelector('#form-config').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api.put('/configuracoes', lerForm(e.target)); toast('Configurações salvas.', 'ok'); } catch (err) { toast(err.message, 'erro'); }
  });
}

const PERFIS = { escola: 'Escola', professora: 'Professora' };

async function carregarEquipe(main) {
  const contas = await api.get('/usuarios');
  const alvo = main.querySelector('#equipe');
  alvo.innerHTML = `<ul class="lista-simples">${contas.map((u) => `
    <li>
      <div><strong>${esc(u.nome)}</strong> ${u.eu ? '<span class="selo selo-rosa">você</span>' : ''} ${u.ativo ? '' : '<span class="selo selo-neutro">Desativada</span>'}
        <div class="sub-celula">${esc(u.email)} · ${PERFIS[u.perfil]}</div></div>
      <div class="acoes">
        <button class="btn btn-texto btn-p" data-senha="${u.id}" type="button">Redefinir senha</button>
        ${u.eu ? '' : `<button class="btn ${u.ativo ? 'btn-perigo' : 'btn-sec'} btn-p" data-ativo="${u.id}" type="button">${u.ativo ? 'Desativar' : 'Reativar'}</button>`}
      </div>
    </li>`).join('')}</ul>`;
  alvo.querySelectorAll('[data-senha]').forEach((b) => b.addEventListener('click', () => {
    const u = contas.find((x) => x.id === Number(b.dataset.senha));
    modal({
      titulo: 'Redefinir senha',
      corpo: `<p style="margin-bottom:14px">Nova senha para <strong>${esc(u.nome)}</strong>:</p>
        <div class="campo"><label for="r-senha">Nova senha</label><input id="r-senha" type="text" autocomplete="off"><div class="dica">8+ caracteres, letras e números. Passe para a pessoa e peça que ela troque em "Minha conta".</div></div>`,
      acoes: [
        { texto: 'Cancelar', classe: 'btn-sec' },
        { texto: 'Salvar senha', aoClicar: async ({ el }) => { await api.put(`/usuarios/${u.id}/senha`, { senha: el.querySelector('#r-senha').value }); toast('Senha redefinida.', 'ok'); } },
      ],
    });
  }));
  alvo.querySelectorAll('[data-ativo]').forEach((b) => b.addEventListener('click', async () => {
    const u = contas.find((x) => x.id === Number(b.dataset.ativo));
    if (u.ativo) {
      const ok = await confirmar({ titulo: 'Desativar conta', mensagem: `Desativar a conta de <strong>${esc(u.nome)}</strong>? Ela perde o acesso ao sistema na hora.`, textoOk: 'Desativar conta', classeOk: 'btn-perigo' });
      if (!ok) return;
    }
    try { await api.put(`/usuarios/${u.id}/ativo`, { ativo: !u.ativo }); toast(u.ativo ? 'Conta desativada.' : 'Conta reativada.', 'ok'); carregarEquipe(main); } catch (e) { toast(e.message, 'erro'); }
  }));
}

function novaConta(main) {
  modal({
    titulo: 'Nova conta',
    corpo: `<form novalidate>
      <div class="campo"><label for="n-nome">Nome</label><input id="n-nome" name="nome" required></div>
      <div class="campo"><label for="n-email">E-mail (login)</label><input id="n-email" name="email" type="email" required></div>
      <div class="campo"><span class="rotulo">Acesso</span><div class="chips">
        <label class="chip"><input type="radio" name="perfil" value="professora" checked><span>Professora (chamada e avaliações das turmas dela)</span></label>
        <label class="chip"><input type="radio" name="perfil" value="escola"><span>Escola (acesso total)</span></label></div></div>
      <div class="grade-form">
        <div class="campo"><label for="n-senha">Senha inicial</label><input id="n-senha" name="senha" type="text" autocomplete="off" required><div class="dica">8+ caracteres, letras e números</div></div>
        <div class="campo"><label for="n-tel">Telefone <span class="fraco">(opcional)</span></label><input id="n-tel" name="telefone" inputmode="tel"></div>
      </div>
    </form>`,
    aoAbrir: (el) => { const t = el.querySelector('#n-tel'); t.addEventListener('input', () => { t.value = telefoneMascara(t.value); }); },
    acoes: [
      { texto: 'Cancelar', classe: 'btn-sec' },
      { texto: 'Criar conta', aoClicar: async ({ el }) => { await api.post('/usuarios', lerForm(el.querySelector('form'))); toast('Conta criada.', 'ok'); carregarEquipe(main); } },
    ],
  });
}
