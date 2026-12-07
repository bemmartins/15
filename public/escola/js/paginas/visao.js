import { api } from '../api.js';
import { esc, reais, pct, esqueletos } from '/js/comum.js';

export async function render(main) {
  main.innerHTML = `<div class="cab-pagina"><div><h1>Visão geral</h1><p class="suave">Carregando…</p></div></div>${esqueletos(3)}`;
  const d = await api.get('/dashboard');
  const ocupacaoTotal = d.turmas.reduce((s, t) => s + t.ocupadas, 0);
  const vagasTotal = d.turmas.reduce((s, t) => s + t.vagas, 0);

  main.innerHTML = `
    <div class="cab-pagina">
      <div><h1>Visão geral</h1><p class="suave">Resumo de ${esc(d.competencia_nome)}</p></div>
      <div class="acoes"><a class="btn" href="#/matricula">Nova matrícula</a><a class="btn btn-sec" href="#/chamada">Fazer chamada</a></div>
    </div>

    <div class="kpis">
      <div class="card kpi destaque"><p class="rotulo">Alunas ativas</p><div class="valor">${d.alunas_ativas}</div><div class="det">${ocupacaoTotal} de ${vagasTotal} vagas ocupadas</div></div>
      <div class="card kpi"><p class="rotulo">Recebido no mês</p><div class="valor">${reais(d.recebido_mes)}</div><div class="det">${d.pagamentos_mes} pagamento(s) · falta receber ${reais(d.a_receber_mes)}</div></div>
      <a class="card kpi ${d.atrasadas_qtd ? 'perigo' : ''}" href="#/financeiro" style="text-decoration:none;color:inherit"><p class="rotulo">Mensalidades em atraso</p><div class="valor">${d.atrasadas_qtd}</div><div class="det">${reais(d.atrasadas_valor)} em aberto</div></a>
      <div class="card kpi"><p class="rotulo">Frequência média</p><div class="valor">${pct(d.frequencia_media)}</div><div class="det">últimos 90 dias</div></div>
      <a class="card kpi" href="#/evolucao" style="text-decoration:none;color:inherit"><p class="rotulo">Aptas a subir de turma</p><div class="valor">${d.aptas.length}</div><div class="det">ver evolução →</div></a>
    </div>

    <div class="grade-2">
      <section class="card">
        <div class="secao-titulo"><h2>Ocupação das turmas</h2><a class="btn btn-texto btn-p" href="#/turmas">Ver turmas</a></div>
        <ul class="lista-simples">
          ${d.turmas.map((t) => {
            const p = t.vagas ? Math.round((t.ocupadas / t.vagas) * 100) : 0;
            return `<li><div class="ocupacao">
              <div class="ocupacao-linha"><span><strong>${esc(t.nome)}</strong> <span class="suave">· ${esc(t.dias_texto)} ${esc(t.horario_inicio)}</span></span><span>${t.ocupadas}/${t.vagas}</span></div>
              <div class="barra"><i style="width:${Math.min(p, 100)}%"></i></div>
            </div></li>`;
          }).join('')}
        </ul>
      </section>

      <div style="display:grid;gap:16px;align-content:start">
        <section class="card">
          <div class="secao-titulo"><h2>Aulas de hoje</h2></div>
          ${d.aulas_hoje.length ? `<ul class="lista-simples">${d.aulas_hoje.map((t) => `
            <li><div><strong>${esc(t.nome)}</strong><div class="sub-celula">${esc(t.horario_inicio)} · ${esc(t.professora || 'sem professora')}</div></div>
            ${t.chamada_feita ? '<span class="selo selo-ok">Chamada feita</span>' : `<a class="btn btn-suave btn-p" href="#/chamada/${t.id}">Fazer chamada</a>`}</li>`).join('')}</ul>`
            : '<p class="suave">Nenhuma aula hoje.</p>'}
        </section>

        <section class="card">
          <div class="secao-titulo"><h2>Prontas para subir</h2><a class="btn btn-texto btn-p" href="#/evolucao">Avaliar</a></div>
          ${d.aptas.length ? `<ul class="lista-simples">${d.aptas.map((a) => `
            <li><div><a href="#/alunas/${a.id}" class="nome-celula">${esc(a.nome)}</a><div class="sub-celula">${esc(a.turma)} → ${esc(a.turma_seguinte)}</div></div><span class="selo selo-rosa">Apta ✓</span></li>`).join('')}</ul>`
            : '<p class="suave">Nenhuma aluna cumpre todos os critérios ainda.</p>'}
        </section>
      </div>
    </div>`;
}
