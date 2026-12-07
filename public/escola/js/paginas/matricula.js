import { api } from '../api.js';
import { esc, reais, data, lerForm, modal, telefoneMascara, toast } from '/js/comum.js';

function idadeEm(nasc) {
  if (!nasc) return null;
  const n = new Date(`${nasc}T12:00:00`);
  const h = new Date();
  let i = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--;
  return i;
}

export async function render(main) {
  const turmas = await api.get('/turmas');
  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Nova matrícula</h1><p class="suave">Cadastre a aluna e o responsável. O código de acesso ao app é gerado na hora.</p></div></div>
    <form id="form-matricula" class="grade-2" novalidate>
      <section class="card">
        <h2 style="margin-bottom:16px">Aluna</h2>
        <div class="campo"><label for="m-nome">Nome completo</label><input id="m-nome" name="nome" autocomplete="off" required></div>
        <div class="campo"><label for="m-nasc">Data de nascimento</label><input id="m-nasc" name="data_nascimento" type="date" max="${new Date().toISOString().slice(0, 10)}" required>
          <div class="dica" id="m-idade"></div></div>
        <div class="campo"><label for="m-turma">Turma</label>
          <select id="m-turma" name="turma_id" required>
            <option value="">Escolha a turma</option>
            ${turmas.map((t) => `<option value="${t.id}" data-min="${t.idade_min ?? ''}" data-max="${t.idade_max ?? ''}" ${t.ocupadas >= t.vagas ? 'disabled' : ''}>${esc(t.nome)} · ${t.idade_min ?? '?'}${t.idade_max ? `–${t.idade_max}` : '+'} anos · ${esc(t.dias_texto)} ${esc(t.horario_inicio)} · ${reais(t.mensalidade)} ${t.ocupadas >= t.vagas ? '(lotada)' : `(${t.vagas - t.ocupadas} vagas)`}</option>`).join('')}
          </select>
          <div class="dica" id="m-turma-dica"></div>
        </div>
      </section>

      <section class="card">
        <h2 style="margin-bottom:16px">Responsável</h2>
        <div class="campo"><label for="m-rtel">Telefone (WhatsApp)</label><input id="m-rtel" name="r_telefone" inputmode="tel" placeholder="(11) 98765-4321" autocomplete="off" required>
          <div class="dica">É com este telefone que o responsável entra no app.</div></div>
        <div id="m-existente" hidden></div>
        <div id="m-dados-resp">
          <div class="campo"><label for="m-rnome">Nome completo</label><input id="m-rnome" name="r_nome" autocomplete="off" required></div>
          <div class="campo"><label for="m-remail">E-mail <span class="fraco">(opcional)</span></label><input id="m-remail" name="r_email" type="email" autocomplete="off"></div>
        </div>
        <p id="m-erro" class="erro-form" role="alert" hidden></p>
        <button class="btn btn-bloco" type="submit">Matricular aluna</button>
      </section>
    </form>`;

  const form = main.querySelector('#form-matricula');
  const tel = main.querySelector('#m-rtel');
  const nasc = main.querySelector('#m-nasc');
  const turma = main.querySelector('#m-turma');
  const caixaExistente = main.querySelector('#m-existente');
  const dadosResp = main.querySelector('#m-dados-resp');
  let existente = null;
  let espera;

  function conferirIdade() {
    const i = idadeEm(nasc.value);
    main.querySelector('#m-idade').textContent = i != null && i >= 0 ? `${i} anos` : '';
    const op = turma.selectedOptions[0];
    const dica = main.querySelector('#m-turma-dica');
    dica.textContent = '';
    if (i == null || !op || !op.value) return;
    const min = op.dataset.min ? Number(op.dataset.min) : null;
    const max = op.dataset.max ? Number(op.dataset.max) : null;
    if ((min != null && i < min) || (max != null && i > max)) dica.textContent = `⚠ A idade (${i} anos) está fora da faixa desta turma. Você pode matricular mesmo assim.`;
  }
  nasc.addEventListener('change', conferirIdade);
  turma.addEventListener('change', conferirIdade);

  tel.addEventListener('input', () => {
    tel.value = telefoneMascara(tel.value);
    clearTimeout(espera);
    espera = setTimeout(async () => {
      const digitos = tel.value.replace(/\D/g, '');
      existente = digitos.length >= 10 ? await api.get(`/responsaveis?telefone=${digitos}`).catch(() => null) : null;
      if (existente) {
        caixaExistente.hidden = false;
        caixaExistente.innerHTML = `<div class="card card-suave" style="margin-bottom:16px">
          <strong>Responsável já cadastrado 💖</strong>
          <p>${esc(existente.nome)}${existente.filhas.length ? ` · responsável por ${existente.filhas.map((f) => esc(f.nome.split(' ')[0])).join(', ')}` : ''}</p>
          <p class="suave" style="font-size:.85rem;margin-top:4px">A nova aluna será vinculada a este responsável (irmãs) e ele continua usando o mesmo código do app. O desconto de irmãs é aplicado automaticamente.</p></div>`;
        dadosResp.hidden = true;
      } else {
        caixaExistente.hidden = true;
        dadosResp.hidden = false;
      }
    }, 300);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const erro = main.querySelector('#m-erro');
    erro.hidden = true;
    const d = lerForm(form);
    const botao = form.querySelector('button[type=submit]');
    botao.disabled = true;
    try {
      const r = await api.post('/matriculas', {
        aluna: { nome: d.nome, data_nascimento: d.data_nascimento, turma_id: d.turma_id },
        responsavel: existente ? { nome: existente.nome, telefone: d.r_telefone, email: existente.email || '' } : { nome: d.r_nome, telefone: d.r_telefone, email: d.r_email },
      });
      mostrarResultado(r);
      form.reset();
      existente = null;
      caixaExistente.hidden = true;
      dadosResp.hidden = false;
      main.querySelector('#m-idade').textContent = '';
    } catch (err) {
      erro.textContent = err.message;
      erro.hidden = false;
    } finally {
      botao.disabled = false;
    }
  });
}

function mostrarResultado(r) {
  const nome = r.aluna.split(' ')[0];
  const corpo = `
    <p><strong>${esc(r.aluna)}</strong> foi matriculada em <strong>${esc(r.turma)}</strong>.</p>
    ${r.aviso_idade ? `<p class="suave" style="margin-top:6px">${esc(r.aviso_idade)}</p>` : ''}
    ${r.mensalidade ? `<p class="suave" style="margin-top:6px">Mensalidade de ${esc(r.mensalidade.competencia_nome)}: <strong>${reais(r.mensalidade.valor)}</strong>${r.mensalidade.desconto ? ` (com ${reais(r.mensalidade.desconto)} de desconto de irmãs)` : ''}, vence em ${data(r.mensalidade.vencimento)}.</p>` : ''}
    <hr style="border:none;border-top:1px solid var(--borda);margin:16px 0">
    ${r.codigo ? `
      <p>Repasse para <strong>${esc(r.responsavel.nome)}</strong> o acesso ao app:</p>
      <p class="suave">Telefone: <strong>${esc(r.responsavel.telefone)}</strong></p>
      <div class="codigo-acesso" aria-label="Código de acesso">${esc(r.codigo)}</div>
      <p class="suave" style="font-size:.85rem">Endereço do app: <strong>${location.origin}/app</strong>. Anote o código agora: por segurança ele não fica visível depois (dá para gerar outro na ficha da aluna).</p>`
    : `<p><strong>${esc(r.responsavel.nome)}</strong> já usa o app${r.irmas.length ? ` (responsável por ${r.irmas.map((i) => esc(i.split(' ')[0])).join(', ')})` : ''}. ${esc(nome)} já aparece lá com o mesmo telefone e código.</p>`}`;
  modal({
    titulo: 'Matrícula feita!',
    corpo,
    acoes: [
      { texto: 'Ver ficha', classe: 'btn-sec', aoClicar: () => { location.hash = `#/alunas/${r.aluna_id}`; } },
      ...(r.codigo ? [{ texto: 'Copiar mensagem', classe: 'btn-sec', aoClicar: async () => {
        const msg = `Olá, ${r.responsavel.nome.split(' ')[0]}! A matrícula de ${nome} na Sala de Dança Bella está confirmada 🩰\nBaixe nosso app: ${location.origin}/app\nTelefone: ${r.responsavel.telefone}\nCódigo de acesso: ${r.codigo}`;
        try { await navigator.clipboard.writeText(msg); toast('Mensagem copiada! Cole no WhatsApp.', 'ok'); } catch { toast('Não foi possível copiar. Anote o código.', 'erro'); }
        return false;
      } }] : []),
      { texto: 'Nova matrícula' },
    ],
  });
}
