import { api } from '../api.js';
import { esc, data, reais, pct, seloSituacao, dataHora, esqueletos, modal, confirmar, lerForm, toast, telefoneMascara, cpfMascara, classeFrequencia } from '/js/comum.js';

export async function render(main, [id]) {
  if (id) return renderFicha(main, Number(id));
  return renderLista(main);
}

// ---------------------------------------------------------------- Lista
async function renderLista(main) {
  const turmas = await api.get('/turmas');
  const filtro = JSON.parse(sessionStorage.getItem('bella_filtro_alunas') || '{}');
  main.innerHTML = `
    <div class="cab-pagina">
      <div><h1>Alunas</h1><p class="suave" id="contagem"> </p></div>
      <a class="btn" href="#/matricula">Nova matrícula</a>
    </div>
    <div class="filtros">
      <input class="busca" type="search" id="f-busca" placeholder="Buscar por nome, nº de matrícula, CPF ou telefone" aria-label="Buscar" value="${esc(filtro.busca || '')}">
      <select id="f-turma" aria-label="Filtrar por turma">
        <option value="">Todas as turmas</option>
        ${turmas.map((t) => `<option value="${t.id}" ${String(filtro.turma) === String(t.id) ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}
      </select>
      <select id="f-status" aria-label="Situação da matrícula">
        <option value="ativa">Matrículas ativas</option>
        <option value="trancada" ${filtro.status === 'trancada' ? 'selected' : ''}>Trancadas</option>
        <option value="todas" ${filtro.status === 'todas' ? 'selected' : ''}>Todas</option>
      </select>
    </div>
    <div id="lista">${esqueletos(4)}</div>`;

  const busca = main.querySelector('#f-busca');
  const turma = main.querySelector('#f-turma');
  const status = main.querySelector('#f-status');
  let espera;

  async function carregar() {
    const f = { busca: busca.value.trim(), turma: turma.value, status: status.value };
    sessionStorage.setItem('bella_filtro_alunas', JSON.stringify(f));
    const qs = new URLSearchParams({ busca: f.busca, turma_id: f.turma, status: f.status });
    const lista = await api.get(`/alunas?${qs}`);
    main.querySelector('#contagem').textContent = `${lista.length} aluna(s)`;
    const alvo = main.querySelector('#lista');
    if (!lista.length) {
      alvo.innerHTML = `<div class="card vazio"><span class="icone">🩰</span>${f.busca || f.turma ? 'Nenhuma aluna encontrada com esses filtros.' : 'Nenhuma aluna cadastrada ainda.'}
        <div style="margin-top:12px">${f.busca || f.turma ? '<button class="btn btn-sec" id="limpar">Limpar filtros</button>' : '<a class="btn" href="#/matricula">Fazer a primeira matrícula</a>'}</div></div>`;
      alvo.querySelector('#limpar')?.addEventListener('click', () => { busca.value = ''; turma.value = ''; carregar(); });
      return;
    }
    alvo.innerHTML = `<div class="tabela-caixa"><table class="tabela-responsiva">
      <thead><tr><th>Aluna</th><th>Turma</th><th>Responsável</th><th class="num">Frequência</th><th>Situação</th></tr></thead>
      <tbody>${lista.map((a) => `
        <tr class="clicavel" data-id="${a.id}" tabindex="0">
          <td><div class="nome-celula">${esc(a.nome)}</div><div class="sub-celula">Nº ${esc(a.numero_matricula)} · ${a.idade} anos</div></td>
          <td data-r="Turma">${esc(a.turma || '—')}</td>
          <td data-r="Responsável">${esc(a.responsavel)}<div class="sub-celula">${esc(a.telefone_formatado)}</div></td>
          <td class="num" data-r="Frequência"><span class="${classeFrequencia(a.frequencia) === 'baixa' ? 'selo selo-perigo' : ''}">${pct(a.frequencia)}</span></td>
          <td>${a.status === 'trancada' ? '<span class="selo selo-neutro">Trancada</span>'
            : a.atrasadas ? `<span class="selo selo-atrasada">${a.atrasadas} em atraso</span>` : '<span class="selo selo-ok">Em dia</span>'}</td>
        </tr>`).join('')}</tbody></table></div>`;
    alvo.querySelectorAll('tr[data-id]').forEach((tr) => {
      const abrir = () => { location.hash = `#/alunas/${tr.dataset.id}`; };
      tr.addEventListener('click', abrir);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir(); });
    });
  }

  busca.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(carregar, 250); });
  turma.addEventListener('change', carregar);
  status.addEventListener('change', carregar);
  await carregar();
}

// ---------------------------------------------------------------- Ficha
const MOTIVOS = { matricula: 'Matrícula', promocao: 'Promoção', troca: 'Troca de turma' };
const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };

async function renderFicha(main, id) {
  main.innerHTML = esqueletos(4);
  const f = await api.get(`/alunas/${id}`);
  const a = f.aluna;
  const iniciais = a.nome.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('');
  const ev = f.evolucao;

  main.innerHTML = `
    <a href="#/alunas" class="voltar">← Alunas</a>
    <div class="cab-pagina">
      <div class="ficha-cab">
        <div class="avatar" aria-hidden="true">${esc(iniciais)}</div>
        <div>
          <h1>${esc(a.nome)}</h1>
          <p class="suave">Matrícula nº <strong>${esc(a.numero_matricula)}</strong> · ${a.idade} anos · ${esc(f.turma?.nome || 'sem turma')} ${a.status === 'trancada' ? '· <span class="selo selo-neutro">Matrícula trancada</span>' : ''}</p>
        </div>
      </div>
      <div class="acoes">
        <button class="btn btn-sec" id="btn-editar">Editar dados</button>
        ${a.status === 'ativa' ? '<button class="btn btn-perigo" id="btn-trancar">Trancar matrícula</button>' : '<button class="btn" id="btn-reativar">Reativar matrícula</button>'}
      </div>
    </div>

    <div class="grade-2">
      <section class="card">
        <h2 style="margin-bottom:14px">Dados da aluna</h2>
        <div class="dados">
          <div class="dado"><p class="rotulo">Nº de matrícula</p><div class="v">${esc(a.numero_matricula)}</div></div>
          <div class="dado"><p class="rotulo">CPF</p><div class="v">${esc(a.cpf_formatado || '—')}</div></div>
          <div class="dado"><p class="rotulo">Nascimento</p><div class="v">${data(a.data_nascimento)}</div></div>
          <div class="dado"><p class="rotulo">Matrícula</p><div class="v">${data(a.data_matricula)}</div></div>
          <div class="dado"><p class="rotulo">Turma</p><div class="v">${esc(f.turma?.nome || '—')}</div></div>
          <div class="dado"><p class="rotulo">Horário</p><div class="v">${f.turma ? `${esc(f.turma.dias_texto)} · ${esc(f.turma.horario_inicio)}` : '—'}</div></div>
          <div class="dado"><p class="rotulo">Na turma desde</p><div class="v">${data(a.data_entrada_turma)}</div></div>
          <div class="dado"><p class="rotulo">Professora</p><div class="v">${esc(f.turma?.professora || '—')}</div></div>
        </div>
        ${a.observacoes ? `<p class="suave" style="margin-top:14px"><strong>Observações:</strong> ${esc(a.observacoes)}</p>` : ''}
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">Responsável</h2>
        <div class="dados">
          <div class="dado"><p class="rotulo">Nome</p><div class="v">${esc(f.responsavel.nome)}</div></div>
          <div class="dado"><p class="rotulo">CPF</p><div class="v">${esc(f.responsavel.cpf_formatado || '—')}</div></div>
          <div class="dado"><p class="rotulo">Telefone</p><div class="v">${esc(f.responsavel.telefone_formatado)}</div></div>
          <div class="dado"><p class="rotulo">E-mail</p><div class="v">${esc(f.responsavel.email || '—')}</div></div>
          <div class="dado"><p class="rotulo">Irmãs</p><div class="v">${f.irmas.length ? f.irmas.map((i) => `<a href="#/alunas/${i.id}">${esc(i.nome.split(' ')[0])}</a>`).join(', ') : '—'}</div></div>
        </div>
        <button class="btn btn-suave btn-p" id="btn-codigo" style="margin-top:16px">Gerar novo código do app</button>
      </section>

      <section class="card">
        <div class="secao-titulo"><h2>Frequência</h2></div>
        <div class="dados" style="margin-bottom:14px">
          <div class="dado"><p class="rotulo">Na turma atual</p><div class="v">${pct(f.frequencia_turma?.percentual)} <span class="suave">(${f.frequencia_turma?.presencas ?? 0}/${f.frequencia_turma?.total ?? 0} aulas)</span></div></div>
          <div class="dado"><p class="rotulo">Geral</p><div class="v">${pct(f.frequencia_geral.percentual)} <span class="suave">(${f.frequencia_geral.faltas} faltas)</span></div></div>
        </div>
        <div class="barra ${classeFrequencia(f.frequencia_turma?.percentual)}"><i style="width:${f.frequencia_turma?.percentual || 0}%"></i></div>
        <p class="rotulo" style="margin-top:16px">Últimas faltas</p>
        ${f.faltas.length ? `<p>${f.faltas.slice(0, 12).map((x) => data(x.data)).join(' · ')}</p>` : '<p class="suave">Nenhuma falta registrada. 💖</p>'}
      </section>

      ${ev ? `<section class="card">
        <div class="secao-titulo"><h2>Evolução</h2>${ev.apta ? '<span class="selo selo-rosa">Apta a subir ✓</span>' : `<span class="selo selo-neutro">${ev.cumpridos}/3 critérios</span>`}</div>
        ${ev.criterios.map((c) => `<div class="criterio ${c.ok ? 'ok' : 'nao'}"><span class="marca">${c.ok ? '✓' : '✗'}</span><div><strong>${esc(c.nome)}</strong><div class="suave">${esc(c.texto)}</div></div></div>`).join('')}
        <p class="suave" style="margin-top:6px">${ev.turma_seguinte ? `Próxima turma: <strong>${esc(ev.turma_seguinte.nome)}</strong>` : 'Esta é a última turma da trilha.'}</p>
        ${ev.apta ? `<button class="btn" id="btn-promover" style="margin-top:12px">Promover para ${esc(ev.turma_seguinte.nome)}</button>` : ''}
      </section>` : ''}
    </div>

    <section class="card" style="margin-top:16px">
      <h2 style="margin-bottom:14px">Histórico de pagamentos</h2>
      ${f.mensalidades.length ? `<div class="tabela-caixa" style="box-shadow:none"><table class="tabela-responsiva">
        <thead><tr><th>Mês</th><th>Vencimento</th><th class="num">Valor</th><th>Situação</th><th>Pagamento</th></tr></thead>
        <tbody>${f.mensalidades.map((m) => `<tr>
          <td><strong>${esc(m.competencia_nome)}</strong></td>
          <td data-r="Vencimento">${data(m.vencimento)}</td>
          <td class="num" data-r="Valor">${reais(m.valor)}${m.desconto ? `<div class="sub-celula">desconto irmãs ${reais(m.desconto)}</div>` : ''}</td>
          <td>${seloSituacao(m.situacao)}</td>
          <td data-r="Pagamento">${m.pago_em ? `${dataHora(m.pago_em)} · ${FORMAS[m.forma_pagamento] || ''}` : '—'}</td>
        </tr>`).join('')}</tbody></table></div>` : '<p class="suave">Nenhuma mensalidade gerada ainda.</p>'}
    </section>

    <div class="grade-2" style="margin-top:16px">
      <section class="card">
        <h2 style="margin-bottom:14px">Histórico de turmas</h2>
        <ul class="lista-simples">${f.historico.map((h) => `<li><div><strong>${esc(h.turma)}</strong><div class="sub-celula">${data(h.data_inicio)} até ${h.data_fim ? data(h.data_fim) : 'hoje'}</div></div><span class="selo ${h.motivo === 'promocao' ? 'selo-rosa' : 'selo-neutro'}">${MOTIVOS[h.motivo] || esc(h.motivo)}</span></li>`).join('')}</ul>
      </section>
      <section class="card">
        <h2 style="margin-bottom:14px">Avaliações</h2>
        ${f.avaliacoes.length ? `<ul class="lista-simples">${f.avaliacoes.map((v) => `<li><div><strong>Nota ${v.nota}</strong> <span class="suave">· ${esc(v.turma)} · ${data(v.data)}</span>${v.comentario ? `<div class="sub-celula">${esc(v.comentario)}</div>` : ''}</div></li>`).join('')}</ul>` : '<p class="suave">Ainda sem avaliações.</p>'}
      </section>
    </div>`;

  const recarregar = () => renderFicha(main, id);

  main.querySelector('#btn-editar').addEventListener('click', () => editar(f, recarregar));
  main.querySelector('#btn-codigo').addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Novo código', mensagem: `Gerar um novo código de acesso para ${esc(f.responsavel.nome)}? O código antigo deixa de funcionar.`, textoOk: 'Gerar código' });
    if (!ok) return;
    try {
      const r = await api.post(`/responsaveis/${f.responsavel.id}/novo-codigo`);
      modal({ titulo: 'Código do app', corpo: `<p>Repasse para <strong>${esc(r.nome)}</strong>:</p><p class="suave">Telefone: ${esc(r.telefone)}</p><div class="codigo-acesso">${esc(r.codigo)}</div><p class="suave">Ele entra em <strong>${location.origin}/app</strong> com o telefone e este código.</p>`, acoes: [{ texto: 'Pronto' }] });
    } catch (e) { toast(e.message, 'erro'); }
  });
  main.querySelector('#btn-trancar')?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Trancar matrícula', mensagem: `Trancar a matrícula de <strong>${esc(a.nome)}</strong>? Ela sai da turma e as mensalidades que ainda não venceram deixam de ser cobradas.`, textoOk: `Trancar matrícula de ${a.nome.split(' ')[0]}`, classeOk: 'btn-perigo' });
    if (!ok) return;
    try { await api.post(`/alunas/${id}/trancar`); toast('Matrícula trancada.', 'ok'); recarregar(); } catch (e) { toast(e.message, 'erro'); }
  });
  main.querySelector('#btn-reativar')?.addEventListener('click', () => reativar(f, recarregar));
  main.querySelector('#btn-promover')?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Promover aluna', mensagem: `Promover <strong>${esc(a.nome)}</strong> de ${esc(ev.turma.nome)} para <strong>${esc(ev.turma_seguinte.nome)}</strong>? O responsável será avisado no app.`, textoOk: 'Promover' });
    if (!ok) return;
    try { await api.post(`/alunas/${id}/promover`); toast(`${a.nome.split(' ')[0]} agora está em ${ev.turma_seguinte.nome}! 🩰`, 'ok'); recarregar(); } catch (e) { toast(e.message, 'erro'); }
  });
}

async function editar(f, aoSalvar) {
  const turmas = await api.get('/turmas');
  const a = f.aluna;
  modal({
    titulo: 'Editar dados',
    corpo: `<form id="form-editar" novalidate>
      <div class="campo"><label for="e-nome">Nome da aluna</label><input id="e-nome" name="nome" value="${esc(a.nome)}" required></div>
      <div class="grade-form">
        <div class="campo"><label for="e-cpf">CPF da aluna <span class="fraco">(opcional)</span></label><input id="e-cpf" name="cpf" inputmode="numeric" value="${esc(a.cpf_formatado || '')}"></div>
        <div class="campo"><label for="e-nasc">Data de nascimento</label><input id="e-nasc" name="data_nascimento" type="date" value="${esc(a.data_nascimento)}" required></div>
        <div class="campo"><label for="e-turma">Turma</label><select id="e-turma" name="turma_id">${turmas.map((t) => `<option value="${t.id}" ${t.id === a.turma_id ? 'selected' : ''}>${esc(t.nome)} (${t.ocupadas}/${t.vagas})</option>`).join('')}</select>
          <div class="dica">Para subir de turma por evolução, use o botão Promover.</div></div>
      </div>
      <div class="campo"><label for="e-obs">Observações</label><textarea id="e-obs" name="observacoes" placeholder="Ex.: alergias, autorizações…">${esc(a.observacoes || '')}</textarea></div>
      <h3 style="margin:8px 0 12px">Responsável</h3>
      <div class="grade-form">
        <div class="campo"><label for="e-rnome">Nome</label><input id="e-rnome" name="r_nome" value="${esc(f.responsavel.nome)}" required></div>
        <div class="campo"><label for="e-rcpf">CPF</label><input id="e-rcpf" name="r_cpf" inputmode="numeric" value="${esc(f.responsavel.cpf_formatado || '')}" required></div>
      </div>
      <div class="grade-form">
        <div class="campo"><label for="e-rtel">Telefone</label><input id="e-rtel" name="r_telefone" inputmode="tel" value="${esc(f.responsavel.telefone_formatado)}" required></div>
        <div class="campo"><label for="e-remail">E-mail</label><input id="e-remail" name="r_email" type="email" value="${esc(f.responsavel.email || '')}"></div>
      </div>
    </form>`,
    aoAbrir: (el) => {
      const t = el.querySelector('#e-rtel'); t.addEventListener('input', () => { t.value = telefoneMascara(t.value); });
      for (const id of ['#e-cpf', '#e-rcpf']) { const c = el.querySelector(id); c.addEventListener('input', () => { c.value = cpfMascara(c.value); }); }
    },
    acoes: [
      { texto: 'Cancelar', classe: 'btn-sec' },
      {
        texto: 'Salvar alterações',
        aoClicar: async ({ el }) => {
          const d = lerForm(el.querySelector('form'));
          await api.put(`/alunas/${a.id}`, { nome: d.nome, cpf: d.cpf, data_nascimento: d.data_nascimento, turma_id: d.turma_id, observacoes: d.observacoes, responsavel: { nome: d.r_nome, cpf: d.r_cpf, telefone: d.r_telefone, email: d.r_email } });
          toast('Dados salvos.', 'ok');
          aoSalvar();
        },
      },
    ],
  });
}

async function reativar(f, aoSalvar) {
  const turmas = await api.get('/turmas');
  modal({
    titulo: 'Reativar matrícula',
    corpo: `<div class="campo"><label for="r-turma">Turma</label><select id="r-turma">${turmas.map((t) => `<option value="${t.id}" ${t.id === f.aluna.turma_id ? 'selected' : ''}>${esc(t.nome)} (${t.ocupadas}/${t.vagas})</option>`).join('')}</select></div>`,
    acoes: [
      { texto: 'Cancelar', classe: 'btn-sec' },
      { texto: 'Reativar matrícula', aoClicar: async ({ el }) => { await api.post(`/alunas/${f.aluna.id}/reativar`, { turma_id: el.querySelector('#r-turma').value }); toast('Matrícula reativada.', 'ok'); aoSalvar(); } },
    ],
  });
}
