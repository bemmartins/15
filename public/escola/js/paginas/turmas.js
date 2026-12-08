import { api } from '../api.js';
import { esc, reais, lerForm, modal, toast, telefoneMascara } from '/js/comum.js';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export async function render(main) {
  const [turmas, professoras] = await Promise.all([api.get('/turmas?todas=1'), api.get('/professoras')]);
  main.innerHTML = `
    <div class="cab-pagina">
      <div><h1>Turmas</h1><p class="suave">${turmas.filter((t) => t.ativa).length} turmas ativas</p></div>
      <div class="acoes"><button class="btn btn-sec" id="nova-prof">Cadastrar professora</button><button class="btn" id="nova-turma">Nova turma</button></div>
    </div>
    ${turmas.length ? `<div class="tabela-caixa"><table class="tabela-responsiva">
      <thead><tr><th>Turma</th><th>Dias e horário</th><th>Professora</th><th class="num">Alunas</th><th class="num">Mensalidade</th><th>Evolução</th><th></th></tr></thead>
      <tbody>${turmas.map((t) => `
        <tr>
          <td><div class="nome-celula">${esc(t.nome)} ${t.ativa ? '' : '<span class="selo selo-neutro">Inativa</span>'}</div><div class="sub-celula">${t.idade_min ?? '?'}${t.idade_max ? ` a ${t.idade_max}` : '+'} anos</div></td>
          <td data-r="Horário">${esc(t.dias_texto)} · ${esc(t.horario_inicio)}–${esc(t.horario_fim)}</td>
          <td data-r="Professora">${esc(t.professora || '—')}</td>
          <td class="num" data-r="Alunas">${t.ocupadas}/${t.vagas}</td>
          <td class="num" data-r="Mensalidade">${reais(t.mensalidade)}</td>
          <td data-r="Próxima turma">${t.turma_seguinte ? `→ ${esc(t.turma_seguinte)}` : '<span class="fraco">—</span>'}</td>
          <td class="num"><button class="btn btn-texto btn-p" data-editar="${t.id}">Editar</button></td>
        </tr>`).join('')}</tbody></table></div>`
    : '<div class="card vazio"><span class="icone">❀</span>Nenhuma turma cadastrada.<div style="margin-top:12px"><button class="btn" id="nova-turma-2">Cadastrar a primeira turma</button></div></div>'}`;

  const recarregar = () => render(main);
  const abrir = (t) => formTurma(t, turmas, professoras, recarregar);
  main.querySelector('#nova-turma').addEventListener('click', () => abrir(null));
  main.querySelector('#nova-turma-2')?.addEventListener('click', () => abrir(null));
  main.querySelector('#nova-prof').addEventListener('click', () => formProfessora(recarregar));
  main.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => abrir(turmas.find((t) => t.id === Number(b.dataset.editar)))));
}

function formTurma(t, turmas, professoras, aoSalvar) {
  const v = t || { dias: [], vagas: 12, ativa: 1 };
  modal({
    titulo: t ? 'Editar turma' : 'Nova turma',
    corpo: `<form novalidate>
      <div class="campo"><label for="t-nome">Nome da turma</label><input id="t-nome" name="nome" value="${esc(v.nome || '')}" placeholder="Ex.: Ballet Infantil I" required></div>
      <div class="grade-form">
        <div class="campo"><label for="t-imin">Idade mínima</label><input id="t-imin" name="idade_min" type="number" min="1" max="99" value="${v.idade_min ?? ''}"></div>
        <div class="campo"><label for="t-imax">Idade máxima</label><input id="t-imax" name="idade_max" type="number" min="1" max="99" value="${v.idade_max ?? ''}"><div class="dica">Deixe vazio para "ou mais"</div></div>
      </div>
      <div class="campo"><span class="rotulo">Dias da semana</span>
        <div class="chips">${DIAS.map((d, i) => `<label class="chip"><input type="checkbox" name="dias_semana" value="${i}" ${v.dias.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
      <div class="grade-form">
        <div class="campo"><label for="t-ini">Início</label><input id="t-ini" name="horario_inicio" type="time" value="${esc(v.horario_inicio || '')}" required></div>
        <div class="campo"><label for="t-fim">Término</label><input id="t-fim" name="horario_fim" type="time" value="${esc(v.horario_fim || '')}" required></div>
      </div>
      <div class="campo"><label for="t-prof">Professora</label><select id="t-prof" name="professora_id"><option value="">Sem professora</option>${professoras.map((p) => `<option value="${p.id}" ${p.id === v.professora_id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
      <div class="grade-form">
        <div class="campo"><label for="t-vagas">Vagas</label><input id="t-vagas" name="vagas" type="number" min="1" value="${v.vagas ?? 12}" required></div>
        <div class="campo"><label for="t-valor">Mensalidade (R$)</label><input id="t-valor" name="mensalidade" inputmode="decimal" value="${v.mensalidade ? (v.mensalidade / 100).toFixed(2).replace('.', ',') : ''}" placeholder="180,00" required></div>
      </div>
      <div class="campo"><label for="t-seg">Turma seguinte na evolução</label><select id="t-seg" name="turma_seguinte_id"><option value="">Nenhuma (fim da trilha)</option>${turmas.filter((x) => !t || x.id !== t.id).map((x) => `<option value="${x.id}" ${x.id === v.turma_seguinte_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>
      ${t ? `<label class="chip"><input type="checkbox" name="ativa" value="1" ${v.ativa ? 'checked' : ''}><span>Turma ativa</span></label>` : ''}
    </form>`,
    acoes: [
      { texto: 'Cancelar', classe: 'btn-sec' },
      {
        texto: t ? 'Salvar turma' : 'Criar turma',
        aoClicar: async ({ el }) => {
          const form = el.querySelector('form');
          const d = lerForm(form);
          d.dias_semana = [].concat(d.dias_semana || []);
          if (t) d.ativa = !!form.querySelector('[name=ativa]').checked;
          if (t) await api.put(`/turmas/${t.id}`, d); else await api.post('/turmas', d);
          toast(t ? 'Turma atualizada.' : 'Turma criada.', 'ok');
          aoSalvar();
        },
      },
    ],
  });
}

function formProfessora(aoSalvar) {
  modal({
    titulo: 'Nova professora',
    corpo: `<form novalidate>
      <div class="campo"><label for="p-nome">Nome</label><input id="p-nome" name="nome" required></div>
      <div class="campo"><label for="p-email">E-mail (login)</label><input id="p-email" name="email" type="email" required></div>
      <div class="grade-form">
        <div class="campo"><label for="p-senha">Senha inicial</label><input id="p-senha" name="senha" type="text" minlength="8" required><div class="dica">8+ caracteres, letras e números</div></div>
        <div class="campo"><label for="p-tel">Telefone</label><input id="p-tel" name="telefone" inputmode="tel"></div>
      </div>
    </form>`,
    aoAbrir: (el) => { const t = el.querySelector('#p-tel'); t.addEventListener('input', () => { t.value = telefoneMascara(t.value); }); },
    acoes: [
      { texto: 'Cancelar', classe: 'btn-sec' },
      { texto: 'Cadastrar professora', aoClicar: async ({ el }) => { await api.post('/professoras', lerForm(el.querySelector('form'))); toast('Professora cadastrada.', 'ok'); aoSalvar(); } },
    ],
  });
}
