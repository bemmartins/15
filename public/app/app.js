// App dos pais da Sala de Dança Bella.
import {
  criarApi, esc, reais, data, quando, pct, seloSituacao, toast, modal, lerForm, telefoneMascara, classeFrequencia, esqueletos,
} from '/js/comum.js';

const api = criarApi('bella_app_token', () => mostrarLogin());
const $ = (s) => document.querySelector(s);
const ABAS = ['inicio', 'frequencia', 'pagamentos', 'avisos'];
let filhaSelecionada = Number(sessionStorage.getItem('bella_filha')) || null;
let abaAvisos = 'notificacoes';

// ---------------------------------------------------------------- PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {}));
}
let pedidoInstalacao = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pedidoInstalacao = e;
  $('#btn-instalar').hidden = false;
});
$('#btn-instalar').addEventListener('click', async () => {
  if (!pedidoInstalacao) return;
  pedidoInstalacao.prompt();
  await pedidoInstalacao.userChoice;
  pedidoInstalacao = null;
  $('#btn-instalar').hidden = true;
});

// ---------------------------------------------------------------- Login
function mostrarLogin() {
  $('#app').hidden = true;
  $('#tela-login').hidden = false;
}

const telInput = $('#login-tel');
telInput.addEventListener('input', () => { telInput.value = telefoneMascara(telInput.value); });
$('#login-cod').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erro = $('#login-erro');
  const botao = e.target.querySelector('button[type=submit]');
  erro.hidden = true;
  botao.disabled = true;
  botao.textContent = 'Entrando…';
  try {
    const { token } = await api.post('/auth/responsavel', lerForm(e.target));
    api.token.set(token);
    e.target.reset();
    iniciarApp();
  } catch (err) {
    erro.textContent = err.message;
    erro.hidden = false;
  } finally {
    botao.disabled = false;
    botao.textContent = 'Entrar';
  }
});

// ---------------------------------------------------------------- Navegação
function abaAtual() {
  const a = location.hash.replace('#', '');
  return ABAS.includes(a) ? a : 'inicio';
}

async function abrir({ silencioso = false } = {}) {
  if (!api.token.get()) return mostrarLogin();
  const aba = abaAtual();
  document.querySelectorAll('.abas a').forEach((a) => {
    const ativa = a.dataset.aba === aba;
    a.classList.toggle('ativa', ativa);
    if (ativa) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const tela = $('#tela');
  if (!silencioso) tela.innerHTML = esqueletos(3);
  try {
    await ({ inicio: telaInicio, frequencia: telaFrequencia, pagamentos: telaPagamentos, avisos: telaAvisos })[aba](tela);
  } catch (err) {
    if (!api.token.get()) return;
    tela.innerHTML = `<div class="card vazio"><span class="icone">🩰</span>${esc(err.message)}<div style="margin-top:12px"><button class="btn btn-sec" id="tentar">Tentar de novo</button></div></div>`;
    tela.querySelector('#tentar').addEventListener('click', () => abrir());
  }
}

async function atualizarBadge(n) {
  if (n === undefined) {
    try { n = (await api.get('/app/inicio')).nao_lidas; } catch { return; }
  }
  const b = $('#badge');
  b.hidden = !n;
  b.textContent = n > 9 ? '9+' : String(n);
}

window.addEventListener('hashchange', () => { abrir(); window.scrollTo(0, 0); });

$('#btn-atualizar').addEventListener('click', async (e) => {
  e.currentTarget.classList.add('girando');
  await abrir({ silencioso: true });
  await atualizarBadge();
  e.currentTarget.classList.remove('girando');
  toast('Tudo atualizado 💖');
});

// Sempre que o app volta para a tela, busca as novidades da escola.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && api.token.get() && !document.querySelector('dialog[open]')) {
    abrir({ silencioso: true });
    atualizarBadge();
  }
});

function iniciarApp() {
  $('#tela-login').hidden = true;
  $('#app').hidden = false;
  if (!location.hash) history.replaceState(null, '', '#inicio');
  abrir();
}

// ---------------------------------------------------------------- Componentes
function anel(p, { grande = false, rotulo = 'presença' } = {}) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = p == null ? 0 : Math.max(0, Math.min(100, p));
  return `<div class="anel ${grande ? 'grande' : ''} ${classeFrequencia(p)}" role="img" aria-label="Frequência ${pct(p)}">
    <svg viewBox="0 0 100 100"><circle class="trilho" cx="50" cy="50" r="${r}" fill="none" stroke-width="9"/>
      <circle class="progresso" cx="50" cy="50" r="${r}" fill="none" stroke-width="9" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}"/></svg>
    <div class="rotulo-anel"><div><b>${p == null ? '—' : `${Math.round(p)}%`}</b><small>${rotulo}</small></div></div>
  </div>`;
}

function textoMensalidade(m) {
  if (!m) return { t: 'Sem mensalidade neste mês', classe: '' };
  if (m.situacao === 'paga') return { t: `${m.competencia_nome}: paga ✓`, classe: 'selo-paga' };
  if (m.situacao === 'atrasada') return { t: `Venceu em ${data(m.vencimento)}`, classe: 'selo-atrasada' };
  return { t: `${reais(m.valor)} · vence ${data(m.vencimento)}`, classe: 'selo-aberta' };
}

// ---------------------------------------------------------------- Início
async function telaInicio(tela) {
  const d = await api.get('/app/inicio');
  $('#topo-ola').textContent = `Olá, ${d.responsavel.primeiro_nome}!`;
  atualizarBadge(d.nao_lidas);
  if (!d.filhas.length) {
    tela.innerHTML = '<h1>Início</h1><div class="card vazio"><span class="icone">🩰</span>Nenhuma aluna com matrícula ativa vinculada a este telefone. Fale com a secretaria.</div>';
    return;
  }
  tela.innerHTML = `
    <h1>${d.filhas.length > 1 ? 'Suas bailarinas' : 'Sua bailarina'}</h1>
    <p class="sub">Tudo o que a escola lança aparece aqui.</p>
    ${d.filhas.map((f) => {
      const m = textoMensalidade(f.mensalidade_atual);
      return `<article class="card filha">
        <div class="filha-topo">
          ${anel(f.frequencia)}
          <div>
            <div class="filha-nome">${esc(f.primeiro_nome)}</div>
            <div class="filha-turma">${esc(f.turma || 'Sem turma')} · ${f.idade} anos</div>
            ${f.apta ? '<span class="selo selo-rosa" style="margin-top:6px">Pronta para subir de turma ✨</span>' : ''}
          </div>
        </div>
        <div class="filha-corpo">
          <div class="linha-info">
            <span class="ico" aria-hidden="true">🩰</span>
            <div><div class="t1">Próxima aula</div><div class="t2">${f.proxima_aula ? `${esc(f.proxima_aula.rotulo)}${f.proxima_aula.rotulo === 'Hoje' || f.proxima_aula.rotulo === 'Amanhã' ? '' : ` (${data(f.proxima_aula.data).slice(0, 5)})`}, ${esc(f.proxima_aula.horario)}` : '—'}</div>
              <div class="t1">${esc(f.dias_texto)} · ${esc(f.horario)}${f.professora ? ` · Prof. ${esc(f.professora.split(' ')[0])}` : ''}</div></div>
          </div>
          <div class="linha-info">
            <span class="ico" aria-hidden="true">R$</span>
            <div><div class="t1">Mensalidade</div><div class="t2"><span class="selo ${m.classe}">${esc(m.t)}</span></div>
              ${f.atrasadas_qtd ? `<div class="t1" style="color:var(--perigo);margin-top:4px">${f.atrasadas_qtd} mensalidade(s) em atraso · ${reais(f.atrasadas_valor)}</div>` : ''}</div>
            ${f.mensalidade_atual && f.mensalidade_atual.situacao !== 'paga' ? `<button class="btn btn-p dir" data-pagar="${f.mensalidade_atual.id}">Pagar</button>` : ''}
          </div>
          <a class="btn btn-sec btn-p" href="#frequencia" data-filha="${f.id}">Ver frequência e evolução</a>
        </div>
      </article>`;
    }).join('')}`;
  tela.querySelectorAll('[data-filha]').forEach((a) => a.addEventListener('click', () => { filhaSelecionada = Number(a.dataset.filha); sessionStorage.setItem('bella_filha', filhaSelecionada); }));
  tela.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => pagarPix(Number(b.dataset.pagar))));
}

// ---------------------------------------------------------------- Frequência
async function telaFrequencia(tela) {
  const inicio = await api.get('/app/inicio');
  atualizarBadge(inicio.nao_lidas);
  if (!inicio.filhas.length) { tela.innerHTML = '<h1>Frequência</h1><div class="card vazio">Nenhuma aluna ativa.</div>'; return; }
  if (!inicio.filhas.some((f) => f.id === filhaSelecionada)) filhaSelecionada = inicio.filhas[0].id;
  const d = await api.get(`/app/filhas/${filhaSelecionada}/frequencia`);
  const ev = d.evolucao;
  tela.innerHTML = `
    <h1>Frequência</h1>
    <p class="sub">${esc(d.turma?.nome || '')}</p>
    ${inicio.filhas.length > 1 ? `<div class="seletor-filhas chips" role="tablist">${inicio.filhas.map((f) => `<label class="chip"><input type="radio" name="filha" value="${f.id}" ${f.id === filhaSelecionada ? 'checked' : ''}><span>${esc(f.primeiro_nome)}</span></label>`).join('')}</div>` : ''}

    <section class="card">
      <div class="freq-resumo">
        ${anel(d.frequencia.percentual, { grande: true })}
        <div class="freq-numeros">
          <div><strong>${d.frequencia.presencas}</strong> presenças</div>
          <div><strong>${d.frequencia.faltas}</strong> falta(s)</div>
          <div class="suave" style="font-size:.82rem">${d.frequencia.total} aulas na turma atual</div>
        </div>
      </div>
    </section>

    <section class="card secao">
      <h2>${ev.ultima_turma ? 'Evolução' : `Rumo à ${esc(d.turma_seguinte.nome)}`}</h2>
      ${ev.ultima_turma ? '<p class="suave">Esta é a turma mais avançada da trilha. 🌟</p>' : `
        <p class="suave" style="font-size:.88rem">${ev.apta ? `${esc(d.aluna.primeiro_nome)} já cumpre todos os critérios! A escola vai avaliar a mudança de turma. ✨` : `${ev.cumpridos} de ${ev.total} critérios cumpridos`}</p>
        <div class="barra progresso-turma" style="margin:10px 0 6px"><i style="width:${(ev.cumpridos / ev.total) * 100}%"></i></div>`}
      ${ev.criterios.map((c) => `<div class="criterio ${c.ok ? 'ok' : 'nao'}"><span class="marca">${c.ok ? '✓' : '✗'}</span><div><strong>${esc(c.nome)}</strong><div class="suave" style="font-size:.85rem">${esc(c.texto)}${c.falta ? ` · <em>${esc(c.falta)}</em>` : ''}</div></div></div>`).join('')}
    </section>

    <section class="card secao">
      <h2>Faltas</h2>
      ${d.faltas.length ? `<ul class="lista">${d.faltas.map((f) => `<li><span>${data(f.data)}</span><span class="suave" style="font-size:.85rem">${esc(f.turma)}</span></li>`).join('')}</ul>` : '<p class="suave">Nenhuma falta. Que orgulho! 💖</p>'}
    </section>`;
  tela.querySelectorAll('input[name=filha]').forEach((r) => r.addEventListener('change', () => {
    filhaSelecionada = Number(r.value);
    sessionStorage.setItem('bella_filha', filhaSelecionada);
    abrir();
  }));
}

// ---------------------------------------------------------------- Pagamentos
async function telaPagamentos(tela) {
  const d = await api.get('/app/mensalidades');
  const pendentes = d.mensalidades.filter((m) => m.situacao !== 'paga');
  const pagas = d.mensalidades.filter((m) => m.situacao === 'paga');
  const item = (m) => `
    <div class="mensalidade">
      <div class="info">
        <div><strong>${esc(m.competencia_nome)}</strong> · ${esc(m.primeiro_nome)}</div>
        <div class="suave" style="font-size:.82rem">${m.situacao === 'paga' ? `Paga em ${data(m.pago_em)}` : `Vence em ${data(m.vencimento)}`}${m.desconto ? ` · desconto irmãs ${reais(m.desconto)}` : ''}</div>
        <div style="margin-top:4px">${seloSituacao(m.situacao)}</div>
      </div>
      <div style="text-align:right;display:grid;gap:6px;justify-items:end">
        <span class="valor">${reais(m.valor)}</span>
        ${m.situacao !== 'paga' ? `<button class="btn btn-p" data-pagar="${m.id}">Pagar com Pix</button>` : ''}
      </div>
    </div>`;
  tela.innerHTML = `
    <h1>Pagamentos</h1>
    <p class="sub">Mensalidades com vencimento todo mês.</p>
    ${pendentes.length ? `
      <section class="card total-pendente"><div class="suave">Total pendente</div><div class="grande">${reais(d.total_pendente)}</div><div class="suave" style="font-size:.85rem">${d.qtd_pendentes} mensalidade(s)</div></section>
      <section class="card secao"><h2>A pagar</h2>${pendentes.map(item).join('')}</section>`
      : '<section class="card vazio"><span class="icone">💖</span>Tudo em dia! Nenhuma mensalidade pendente.</section>'}
    ${pagas.length ? `<section class="card secao"><h2>Pagas</h2>${pagas.map(item).join('')}</section>` : ''}`;
  tela.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => pagarPix(Number(b.dataset.pagar))));
}

async function pagarPix(mensalidadeId) {
  let pix;
  try {
    pix = await api.post(`/app/mensalidades/${mensalidadeId}/pix`);
  } catch (e) { toast(e.message, 'erro'); return; }

  let pago = false;
  const m = modal({
    titulo: 'Pagar com Pix',
    corpo: `
      ${pix.demonstracao ? '<div class="demo-aviso">⚠ Modo de demonstração: este código Pix não cobra de verdade.</div>' : ''}
      <p style="text-align:center">Valor: <strong>${reais(pix.valor)}</strong></p>
      <img class="pix-qr" src="${pix.qr_code}" alt="QR Code Pix">
      <label for="pix-cc">Pix copia e cola</label>
      <textarea id="pix-cc" class="pix-codigo" readonly>${esc(pix.copia_cola)}</textarea>
      <div style="display:grid;gap:8px;margin-top:12px">
        <button class="btn" id="pix-copiar" type="button">Copiar código</button>
        ${pix.demonstracao ? '<button class="btn btn-sec" id="pix-simular" type="button">Simular pagamento</button>' : ''}
      </div>
      <p class="suave" style="font-size:.8rem;margin-top:12px;text-align:center">Abra o app do seu banco, escolha Pix copia e cola e cole o código. A confirmação aparece aqui automaticamente.</p>`,
  });

  const el = m.el;
  el.querySelector('#pix-copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(pix.copia_cola); toast('Código copiado!', 'ok'); } catch {
      el.querySelector('#pix-cc').select(); toast('Selecione e copie o código.');
    }
  });

  const concluir = () => {
    if (pago) return;
    pago = true;
    el.querySelector('.modal-corpo').innerHTML = '<div class="sucesso"><span class="grande-ico">💖</span><h2 style="margin:8px 0 4px">Pagamento confirmado!</h2><p class="suave">Obrigada! A escola já recebeu.</p><button class="btn" style="margin-top:16px" id="pix-ok" type="button">Voltar</button></div>';
    el.querySelector('#pix-ok').addEventListener('click', () => m.fechar());
    atualizarBadge();
  };

  el.querySelector('#pix-simular')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await api.post(`/app/pagamentos/${pix.txid}/simular`); concluir(); } catch (err) { toast(err.message, 'erro'); e.target.disabled = false; }
  });

  // Confere a cada 4 segundos se o pagamento caiu (webhook do gateway).
  const timer = setInterval(async () => {
    try { const s = await api.get(`/app/pagamentos/${pix.txid}`); if (s.status === 'paga') concluir(); } catch { /* tenta de novo */ }
  }, 4000);
  el.addEventListener('close', () => { clearInterval(timer); abrir({ silencioso: true }); });
}

// ---------------------------------------------------------------- Avisos
const ICONES = { falta: '🩰', promocao: '🌟', pagamento: '💖' };

async function telaAvisos(tela) {
  const d = await api.get('/app/avisos');
  const naoLidasN = d.notificacoes.filter((n) => !n.lida).length;
  const naoLidasM = d.mural.filter((n) => !n.lida).length;
  atualizarBadge(naoLidasN + naoLidasM);
  const lista = abaAvisos === 'notificacoes' ? d.notificacoes : d.mural;

  tela.innerHTML = `
    <h1>Avisos</h1>
    <p class="sub">Faltas, mudanças de turma, pagamentos e recados da escola.</p>
    <div class="segmentos" role="tablist">
      <button role="tab" aria-selected="${abaAvisos === 'notificacoes'}" data-seg="notificacoes">Para você${naoLidasN ? ` (${naoLidasN})` : ''}</button>
      <button role="tab" aria-selected="${abaAvisos === 'mural'}" data-seg="mural">Mural da escola${naoLidasM ? ` (${naoLidasM})` : ''}</button>
    </div>
    ${naoLidasN + naoLidasM ? '<div style="text-align:right;margin:-6px 0 10px"><button class="btn btn-texto btn-p" id="ler-tudo">Marcar tudo como lido</button></div>' : ''}
    <div id="lista-avisos">
      ${lista.length ? lista.map((n) => `
        <button class="card aviso ${n.lida ? '' : 'nao-lida'} ${esc(n.tipo || 'mural')}" data-id="${n.id}" data-lida="${n.lida}" type="button">
          <span class="ico" aria-hidden="true">${abaAvisos === 'mural' ? '📌' : ICONES[n.tipo] || '✉'}</span>
          <span class="corpo">
            <span class="tit">${n.lida ? '' : '<span class="ponto" aria-label="não lida"></span>'}${esc(n.titulo)}</span>
            <span class="msg" style="display:block">${esc(n.mensagem)}</span>
            <span class="quando" style="display:block">${quando(n.criado_em)}${n.turma ? ` · ${esc(n.turma)}` : abaAvisos === 'mural' ? ' · Escola toda' : ''}</span>
          </span>
        </button>`).join('')
      : `<div class="card vazio"><span class="icone">✉</span>${abaAvisos === 'notificacoes' ? 'Nenhuma notificação por enquanto.' : 'Nenhum aviso no mural.'}</div>`}
    </div>`;

  tela.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => { abaAvisos = b.dataset.seg; telaAvisos(tela); }));
  tela.querySelector('#ler-tudo')?.addEventListener('click', async () => {
    await api.post('/app/avisos/ler-tudo').catch((e) => toast(e.message, 'erro'));
    telaAvisos(tela);
  });
  tela.querySelectorAll('.aviso[data-lida="false"]').forEach((b) => b.addEventListener('click', async () => {
    const url = abaAvisos === 'notificacoes' ? `/app/notificacoes/${b.dataset.id}/lida` : `/app/avisos/${b.dataset.id}/lido`;
    try {
      await api.post(url);
      b.classList.remove('nao-lida');
      b.dataset.lida = 'true';
      b.querySelector('.ponto')?.remove();
      atualizarBadge();
    } catch (e) { toast(e.message, 'erro'); }
  }, { once: true }));
}

// ---------------------------------------------------------------- Início do app
if (api.token.get()) iniciarApp(); else mostrarLogin();
