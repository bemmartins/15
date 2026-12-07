import { api } from '../api.js';
import { esc, data, hojeISO, toast, esqueletos } from '/js/comum.js';

export async function render(main, [turmaParam]) {
  const turmas = await api.get('/turmas');
  if (!turmas.length) {
    main.innerHTML = '<div class="cab-pagina"><h1>Chamada</h1></div><div class="card vazio"><span class="icone">✓</span>Você ainda não tem turmas.</div>';
    return;
  }
  const hoje = hojeISO();
  const diaHoje = new Date().getDay();
  const padrao = turmaParam || turmas.find((t) => t.dias.includes(diaHoje))?.id || turmas[0].id;

  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Chamada</h1><p class="suave">Todas começam como presentes. Toque em "Falta" para quem não veio.</p></div></div>
    <div class="filtros">
      <select id="c-turma" aria-label="Turma">${turmas.map((t) => `<option value="${t.id}" ${String(t.id) === String(padrao) ? 'selected' : ''}>${esc(t.nome)} · ${esc(t.dias_texto)} ${esc(t.horario_inicio)}</option>`).join('')}</select>
      <input id="c-data" type="date" value="${hoje}" max="${hoje}" aria-label="Data da aula">
    </div>
    <div id="c-area">${esqueletos(4)}</div>`;

  const selTurma = main.querySelector('#c-turma');
  const inpData = main.querySelector('#c-data');
  selTurma.addEventListener('change', carregar);
  inpData.addEventListener('change', carregar);
  await carregar();

  async function carregar() {
    const area = main.querySelector('#c-area');
    area.innerHTML = esqueletos(4);
    const c = await api.get(`/chamada?turma_id=${selTurma.value}&data=${inpData.value}`);
    if (!c.alunas.length) {
      area.innerHTML = '<div class="card vazio"><span class="icone">🩰</span>Nenhuma aluna ativa nesta turma.</div>';
      return;
    }
    const estado = new Map(c.alunas.map((a) => [a.id, a.presente]));
    area.innerHTML = `
      ${!c.dia_de_aula ? `<div class="card card-suave" style="margin-bottom:12px">⚠ ${data(c.data)} não é dia de aula desta turma (${esc(c.turma.dias_texto)}). Confira a data antes de salvar.</div>` : ''}
      ${c.aula_registrada ? `<div class="card card-suave" style="margin-bottom:12px">A chamada de ${data(c.data)} já foi feita. Você pode corrigir e salvar de novo.</div>` : ''}
      <div class="chamada-lista">${c.alunas.map((a) => `
        <div class="chamada-item" data-id="${a.id}">
          <strong>${esc(a.nome)}</strong>
          <div class="alternar" role="group" aria-label="Presença de ${esc(a.nome)}">
            <button type="button" class="p" data-v="1">Presente</button>
            <button type="button" class="f" data-v="0">Falta</button>
          </div>
        </div>`).join('')}</div>
      <div class="card resumo-chamada">
        <span id="c-resumo"></span>
        <button class="btn" id="c-salvar">${c.aula_registrada ? 'Salvar correção' : 'Salvar chamada'}</button>
      </div>`;

    function pintar() {
      area.querySelectorAll('.chamada-item').forEach((item) => {
        const presente = estado.get(Number(item.dataset.id));
        item.classList.toggle('falta', !presente);
        item.querySelector('.p').setAttribute('aria-pressed', String(presente));
        item.querySelector('.f').setAttribute('aria-pressed', String(!presente));
      });
      const faltas = [...estado.values()].filter((v) => !v).length;
      area.querySelector('#c-resumo').innerHTML = `<strong>${estado.size - faltas}</strong> presentes · <strong>${faltas}</strong> falta(s)`;
    }
    area.querySelectorAll('.chamada-item button').forEach((b) => b.addEventListener('click', () => {
      estado.set(Number(b.closest('.chamada-item').dataset.id), b.dataset.v === '1');
      pintar();
    }));
    pintar();

    area.querySelector('#c-salvar').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const r = await api.post('/chamada', {
          turma_id: Number(selTurma.value), data: inpData.value,
          presencas: [...estado].map(([aluna_id, presente]) => ({ aluna_id, presente })),
        });
        toast(`Chamada salva! ${r.presentes} presentes, ${r.faltas} falta(s).${r.notificacoes ? ` ${r.notificacoes} responsável(is) avisado(s) no app.` : ''}`, 'ok');
        carregar();
      } catch (err) {
        toast(err.message, 'erro');
        e.target.disabled = false;
      }
    });
  }
}
