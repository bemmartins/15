import { api, ehEscola } from '../api.js';
import { esc, data, modal, confirmar, toast, esqueletos } from '/js/comum.js';

export async function render(main) {
  const turmas = await api.get('/turmas');
  const turmaSel = sessionStorage.getItem('bella_evo_turma') || '';
  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Evolução de turma</h1><p class="suave" id="regras"></p></div>
      ${ehEscola() ? '<a class="btn btn-sec btn-p" href="#/configuracoes">Ajustar regras</a>' : ''}</div>
    <div class="filtros">
      <select id="e-turma" aria-label="Turma"><option value="">Todas as ${ehEscola() ? '' : 'minhas '}turmas</option>${turmas.map((t) => `<option value="${t.id}" ${String(t.id) === turmaSel ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>
      <select id="e-filtro" aria-label="Mostrar"><option value="">Todas as alunas</option><option value="aptas">Só as aptas</option><option value="quase">Quase lá (2 de 3)</option></select>
    </div>
    <div id="e-lista">${esqueletos(3)}</div>`;

  const selTurma = main.querySelector('#e-turma');
  const selFiltro = main.querySelector('#e-filtro');
  selTurma.addEventListener('change', () => { sessionStorage.setItem('bella_evo_turma', selTurma.value); carregar(); });
  selFiltro.addEventListener('change', carregar);
  await carregar();

  async function carregar() {
    const r = await api.get(`/evolucao${selTurma.value ? `?turma_id=${selTurma.value}` : ''}`);
    main.querySelector('#regras').textContent = `Para subir: ${r.config.meses_minimos}+ meses na turma, frequência de ${r.config.frequencia_minima}% ou mais e avaliação ${r.config.nota_minima} ou mais (de 1 a 5).`;
    let alunas = r.alunas;
    if (selFiltro.value === 'aptas') alunas = alunas.filter((a) => a.apta);
    if (selFiltro.value === 'quase') alunas = alunas.filter((a) => !a.apta && a.cumpridos === 2);
    const alvo = main.querySelector('#e-lista');
    if (!alunas.length) { alvo.innerHTML = '<div class="card vazio"><span class="icone">↑</span>Nenhuma aluna para mostrar com esse filtro.</div>'; return; }
    alvo.innerHTML = `<div class="evo-grade">${alunas.map((a) => `
      <article class="card evo-card ${a.apta ? 'apta' : ''}">
        <div class="evo-topo">
          <div><h3>${ehEscola() ? `<a href="#/alunas/${a.id}">${esc(a.nome)}</a>` : esc(a.nome)}</h3><div class="sub-celula">${a.idade} anos · ${esc(a.turma.nome)} desde ${data(a.data_entrada_turma)}</div></div>
          ${a.apta ? '<span class="selo selo-rosa">Apta ✓</span>' : `<span class="selo selo-neutro">${a.cumpridos}/3</span>`}
        </div>
        <div>${a.criterios.map((c) => `<div class="criterio ${c.ok ? 'ok' : 'nao'}"><span class="marca" aria-label="${c.ok ? 'cumprido' : 'não cumprido'}">${c.ok ? '✓' : '✗'}</span><div><strong>${esc(c.nome)}</strong> <span class="suave">· ${esc(c.texto)}</span></div></div>`).join('')}</div>
        <div class="sub-celula">${a.turma_seguinte ? `Próxima turma: ${esc(a.turma_seguinte.nome)}` : 'Última turma da trilha'}${a.cumpre_regras && !a.turma_seguinte ? ' · cumpre todas as regras' : ''}</div>
        <div class="evo-acoes">
          <button class="btn btn-sec btn-p" data-avaliar="${a.id}">${a.avaliacao ? 'Nova avaliação' : 'Avaliar'}</button>
          ${a.apta && ehEscola() ? `<button class="btn btn-p" data-promover="${a.id}">Promover</button>` : ''}
        </div>
      </article>`).join('')}</div>`;

    alvo.querySelectorAll('[data-avaliar]').forEach((b) => b.addEventListener('click', () => avaliar(alunas.find((a) => a.id === Number(b.dataset.avaliar)))));
    alvo.querySelectorAll('[data-promover]').forEach((b) => b.addEventListener('click', async () => {
      const a = alunas.find((x) => x.id === Number(b.dataset.promover));
      const ok = await confirmar({ titulo: 'Promover aluna', mensagem: `Promover <strong>${esc(a.nome)}</strong> de ${esc(a.turma.nome)} para <strong>${esc(a.turma_seguinte.nome)}</strong>?<br><span class="suave">A turma muda a partir de hoje, fica no histórico e o responsável é avisado no app.</span>`, textoOk: `Promover ${a.nome.split(' ')[0]}` });
      if (!ok) return;
      try { await api.post(`/alunas/${a.id}/promover`); toast(`${a.nome.split(' ')[0]} subiu para ${a.turma_seguinte.nome}! 🩰`, 'ok'); carregar(); } catch (e) { toast(e.message, 'erro'); }
    }));
  }

  function avaliar(a) {
    modal({
      titulo: 'Avaliação',
      corpo: `<p style="margin-bottom:14px"><strong>${esc(a.nome)}</strong> · ${esc(a.turma.nome)}</p>
        ${a.avaliacao ? `<p class="suave" style="margin-bottom:14px">Última nota: ${a.avaliacao.nota} em ${data(a.avaliacao.data)}</p>` : ''}
        <span class="rotulo">Nota (1 a 5)</span>
        <div class="estrelas" role="radiogroup" aria-label="Nota">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="nota" value="${n}" ${a.avaliacao?.nota === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
        <div class="campo" style="margin-top:16px"><label for="av-com">Comentário <span class="fraco">(opcional)</span></label><textarea id="av-com" placeholder="Pontos fortes, o que treinar…"></textarea></div>`,
      acoes: [
        { texto: 'Cancelar', classe: 'btn-sec' },
        { texto: 'Salvar avaliação', aoClicar: async ({ el }) => {
          const nota = el.querySelector('input[name=nota]:checked');
          if (!nota) { toast('Escolha uma nota de 1 a 5.', 'erro'); return false; }
          const r = await api.post('/avaliacoes', { aluna_id: a.id, nota: nota.value, comentario: el.querySelector('#av-com').value });
          toast(r.evolucao.apta ? `Avaliação salva. ${a.nome.split(' ')[0]} está apta a subir! ✓` : 'Avaliação salva.', 'ok');
          carregar();
        } },
      ],
    });
  }
}
