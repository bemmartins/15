import { api } from '../api.js';
import { esc, dataHora, lerForm, confirmar, toast } from '/js/comum.js';

export async function render(main) {
  const [avisos, turmas] = await Promise.all([api.get('/avisos'), api.get('/turmas')]);
  main.innerHTML = `
    <div class="cab-pagina"><div><h1>Mural de avisos</h1><p class="suave">Os avisos aparecem no app dos pais assim que eles abrirem ou atualizarem.</p></div></div>
    <div class="grade-2">
      <form class="card" id="form-aviso" novalidate style="align-self:start">
        <h2 style="margin-bottom:16px">Publicar aviso</h2>
        <div class="campo"><label for="a-para">Para quem</label><select id="a-para" name="turma_id"><option value="">Escola toda</option>${turmas.map((t) => `<option value="${t.id}">Só a turma ${esc(t.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label for="a-tit">Título</label><input id="a-tit" name="titulo" maxlength="120" required placeholder="Ex.: Ensaio extra no sábado"></div>
        <div class="campo"><label for="a-msg">Mensagem</label><textarea id="a-msg" name="mensagem" maxlength="2000" required></textarea></div>
        <button class="btn btn-bloco" type="submit">Publicar aviso</button>
      </form>
      <section class="card">
        <h2 style="margin-bottom:16px">Publicados</h2>
        ${avisos.length ? avisos.map((a) => `
          <div class="aviso-item">
            <div>
              <strong>${esc(a.titulo)}</strong> <span class="selo ${a.turma ? 'selo-rosa' : 'selo-neutro'}">${a.turma ? esc(a.turma) : 'Escola toda'}</span>
              <p class="aviso-texto">${esc(a.mensagem)}</p>
              <p class="sub-celula" style="margin-top:6px">${dataHora(a.criado_em)} · lido por ${a.leituras} responsável(is)</p>
            </div>
            <button class="btn btn-texto btn-p" data-apagar="${a.id}" aria-label="Apagar aviso ${esc(a.titulo)}">Apagar</button>
          </div>`).join('') : '<p class="suave">Nenhum aviso publicado ainda.</p>'}
      </section>
    </div>`;

  main.querySelector('#form-aviso').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api.post('/avisos', lerForm(e.target)); toast('Aviso publicado! 💌', 'ok'); render(main); } catch (err) { toast(err.message, 'erro'); }
  });
  main.querySelectorAll('[data-apagar]').forEach((b) => b.addEventListener('click', async () => {
    const a = avisos.find((x) => x.id === Number(b.dataset.apagar));
    const ok = await confirmar({ titulo: 'Apagar aviso', mensagem: `Apagar o aviso "<strong>${esc(a.titulo)}</strong>"? Ele some do app dos pais.`, textoOk: 'Apagar aviso', classeOk: 'btn-perigo' });
    if (!ok) return;
    try { await api.del(`/avisos/${a.id}`); toast('Aviso apagado.'); render(main); } catch (err) { toast(err.message, 'erro'); }
  }));
}
