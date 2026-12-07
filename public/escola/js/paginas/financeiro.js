import { api } from '../api.js';
import { esc, reais, data, dataHora, seloSituacao, modal, confirmar, toast, esqueletos } from '/js/comum.js';

const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' };
let competencia = null;

function mudarMes(c, n) {
  const [a, m] = c.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function render(main) {
  if (!competencia) { const d = new Date(); competencia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
  main.innerHTML = `<div class="cab-pagina"><div><h1>Financeiro</h1></div></div>${esqueletos(4)}`;
  const r = await api.get(`/mensalidades?competencia=${competencia}`);
  const filtroSit = sessionStorage.getItem('bella_fin_sit') || '';
  const t = r.totais;

  main.innerHTML = `
    <div class="cab-pagina">
      <div><h1>Financeiro</h1><p class="suave">Mensalidades de ${esc(r.competencia_nome)}</p></div>
      <div class="acoes">
        <button class="btn btn-sec btn-p" id="mes-ant" aria-label="Mês anterior">←</button>
        <input type="month" id="mes" value="${r.competencia}" style="width:auto" aria-label="Mês">
        <button class="btn btn-sec btn-p" id="mes-prox" aria-label="Próximo mês">→</button>
      </div>
    </div>
    <div class="kpis">
      <div class="card kpi"><p class="rotulo">Previsto</p><div class="valor">${reais(t.previsto)}</div><div class="det">${r.mensalidades.length} mensalidades${t.descontos ? ` · ${reais(t.descontos)} em descontos` : ''}</div></div>
      <div class="card kpi"><p class="rotulo">Recebido</p><div class="valor" style="color:var(--ok)">${reais(t.recebido)}</div><div class="det">${t.qtd_pagas} paga(s)</div></div>
      <div class="card kpi"><p class="rotulo">Em aberto</p><div class="valor" style="color:var(--alerta)">${reais(t.aberto)}</div><div class="det">${t.qtd_abertas} a vencer</div></div>
      <div class="card kpi ${t.qtd_atrasadas ? 'perigo' : ''}"><p class="rotulo">Atrasadas</p><div class="valor">${reais(t.atrasado)}</div><div class="det">${t.qtd_atrasadas} atrasada(s)</div></div>
    </div>
    <div class="filtros">
      <input class="busca" type="search" id="f-busca" placeholder="Buscar aluna ou responsável" aria-label="Buscar">
      <select id="f-sit" aria-label="Situação">
        <option value="">Todas as situações</option>
        <option value="atrasada" ${filtroSit === 'atrasada' ? 'selected' : ''}>Atrasadas</option>
        <option value="aberta" ${filtroSit === 'aberta' ? 'selected' : ''}>Em aberto</option>
        <option value="paga" ${filtroSit === 'paga' ? 'selected' : ''}>Pagas</option>
      </select>
    </div>
    <div id="lista"></div>`;

  const lista = main.querySelector('#lista');
  const busca = main.querySelector('#f-busca');
  const sit = main.querySelector('#f-sit');

  function desenhar() {
    const b = busca.value.trim().toLowerCase();
    sessionStorage.setItem('bella_fin_sit', sit.value);
    const itens = r.mensalidades.filter((m) => (!sit.value || m.situacao === sit.value)
      && (!b || m.aluna.toLowerCase().includes(b) || m.responsavel.toLowerCase().includes(b)));
    if (!r.mensalidades.length) {
      lista.innerHTML = `<div class="card vazio"><span class="icone">R$</span>As mensalidades de ${esc(r.competencia_nome)} ainda não foram geradas.
        ${r.pode_gerar ? '<div style="margin-top:12px"><button class="btn" id="gerar">Gerar mensalidades do mês</button></div>' : ''}</div>`;
      lista.querySelector('#gerar')?.addEventListener('click', async () => {
        try { const x = await api.post('/mensalidades/gerar', { competencia }); toast(`${x.criadas} mensalidade(s) gerada(s).`, 'ok'); render(main); } catch (e) { toast(e.message, 'erro'); }
      });
      return;
    }
    if (!itens.length) {
      lista.innerHTML = '<div class="card vazio">Nenhuma mensalidade com esse filtro. <button class="btn btn-texto" id="limpar">Limpar filtros</button></div>';
      lista.querySelector('#limpar').addEventListener('click', () => { busca.value = ''; sit.value = ''; desenhar(); });
      return;
    }
    lista.innerHTML = `<div class="tabela-caixa"><table class="tabela-responsiva">
      <thead><tr><th>Aluna</th><th>Responsável</th><th>Vencimento</th><th class="num">Valor</th><th>Situação</th><th></th></tr></thead>
      <tbody>${itens.map((m) => `<tr>
        <td><a class="nome-celula" href="#/alunas/${m.aluna_id}">${esc(m.aluna)}</a><div class="sub-celula">${esc(m.turma || '')}</div></td>
        <td data-r="Responsável">${esc(m.responsavel)}<div class="sub-celula">${esc(m.telefone_formatado)}</div></td>
        <td data-r="Vencimento">${data(m.vencimento)}</td>
        <td class="num" data-r="Valor">${reais(m.valor)}${m.desconto ? `<div class="sub-celula">−${reais(m.desconto)} irmãs</div>` : ''}</td>
        <td>${seloSituacao(m.situacao)}${m.pago_em ? `<div class="sub-celula">${dataHora(m.pago_em)} · ${FORMAS[m.forma_pagamento] || ''}</div>` : ''}</td>
        <td class="num">${m.situacao === 'paga'
          ? `<button class="btn btn-texto btn-p" data-desfazer="${m.id}">Desfazer</button>`
          : `<button class="btn btn-suave btn-p" data-pagar="${m.id}">Marcar como paga</button>`}</td>
      </tr>`).join('')}</tbody></table></div>`;
    lista.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => pagar(r.mensalidades.find((m) => m.id === Number(b.dataset.pagar)))));
    lista.querySelectorAll('[data-desfazer]').forEach((b) => b.addEventListener('click', async () => {
      const m = r.mensalidades.find((x) => x.id === Number(b.dataset.desfazer));
      const ok = await confirmar({ titulo: 'Desfazer pagamento', mensagem: `Voltar a mensalidade de <strong>${esc(m.aluna)}</strong> para "em aberto"?`, textoOk: 'Desfazer pagamento', classeOk: 'btn-perigo' });
      if (!ok) return;
      try { await api.post(`/mensalidades/${m.id}/desfazer`); toast('Pagamento desfeito.'); render(main); } catch (e) { toast(e.message, 'erro'); }
    }));
  }

  function pagar(m) {
    modal({
      titulo: 'Registrar pagamento',
      corpo: `<p><strong>${esc(m.aluna)}</strong> · ${esc(m.competencia_nome)}</p>
        <p class="suave" style="margin-bottom:16px">Valor: <strong>${reais(m.valor)}</strong> · vencimento ${data(m.vencimento)}</p>
        <span class="rotulo">Forma de pagamento</span>
        <div class="chips">${Object.entries(FORMAS).map(([k, v], i) => `<label class="chip"><input type="radio" name="forma" value="${k}" ${i === 0 ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
        <p class="suave" style="margin-top:14px;font-size:.85rem">O responsável recebe a confirmação no app.</p>`,
      acoes: [
        { texto: 'Cancelar', classe: 'btn-sec' },
        { texto: 'Confirmar pagamento', classe: 'btn-ok', aoClicar: async ({ el }) => {
          await api.post(`/mensalidades/${m.id}/pagar`, { forma: el.querySelector('input[name=forma]:checked').value });
          toast('Pagamento registrado! 💖', 'ok');
          render(main);
        } },
      ],
    });
  }

  busca.addEventListener('input', desenhar);
  sit.addEventListener('change', desenhar);
  main.querySelector('#mes').addEventListener('change', (e) => { if (e.target.value) { competencia = e.target.value; render(main); } });
  main.querySelector('#mes-ant').addEventListener('click', () => { competencia = mudarMes(competencia, -1); render(main); });
  main.querySelector('#mes-prox').addEventListener('click', () => { competencia = mudarMes(competencia, 1); render(main); });
  desenhar();
}
