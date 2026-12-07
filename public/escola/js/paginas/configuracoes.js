import { api } from '../api.js';
import { esc, lerForm, toast } from '/js/comum.js';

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
    </form>`;
  main.querySelector('#form-config').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api.put('/configuracoes', lerForm(e.target)); toast('Configurações salvas.', 'ok'); } catch (err) { toast(err.message, 'erro'); }
  });
}
