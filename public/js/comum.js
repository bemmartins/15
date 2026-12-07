// Funções compartilhadas entre o sistema da escola e o app dos pais.

// ---------- API ----------
export function criarApi(chaveToken, aoSair) {
  const token = {
    get: () => localStorage.getItem(chaveToken),
    set: (t) => localStorage.setItem(chaveToken, t),
    limpar: () => localStorage.removeItem(chaveToken),
  };

  async function chamar(metodo, url, corpo) {
    const opcoes = { method: metodo, headers: {} };
    const t = token.get();
    if (t) opcoes.headers.Authorization = `Bearer ${t}`;
    if (corpo !== undefined) {
      opcoes.headers['Content-Type'] = 'application/json';
      opcoes.body = JSON.stringify(corpo);
    }
    let resp;
    try {
      resp = await fetch(`/api${url}`, opcoes);
    } catch {
      throw new Error('Sem conexão com o servidor. Confira a internet/Wi-Fi e tente de novo.');
    }
    let dados = null;
    try { dados = await resp.json(); } catch { /* resposta sem corpo */ }
    if (resp.status === 401 && t) {
      token.limpar();
      aoSair?.();
    }
    if (!resp.ok) throw new Error(dados?.erro || 'Não foi possível concluir. Tente novamente.');
    return dados;
  }

  return {
    token,
    get: (url) => chamar('GET', url),
    post: (url, corpo = {}) => chamar('POST', url, corpo),
    put: (url, corpo = {}) => chamar('PUT', url, corpo),
    del: (url) => chamar('DELETE', url),
  };
}

// ---------- Formatação ----------
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const reais = (centavos) => (Number(centavos || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function data(iso) {
  if (!iso) return '—';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

export function dataHora(iso) {
  if (!iso) return '—';
  return `${data(iso)} às ${String(iso).slice(11, 16)}`;
}

export function quando(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).replace(' ', 'T'));
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'agora';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 2) return 'ontem';
  if (diff < 86400 * 7) return `há ${Math.floor(diff / 86400)} dias`;
  return data(iso);
}

export const pct = (v) => (v == null ? '—' : `${String(v).replace('.', ',')}%`);

export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function telefoneMascara(valor) {
  const d = String(valor).replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function cpfMascara(valor) {
  const d = String(valor).replace(/\D/g, '').slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
}

export const SITUACAO = {
  paga: { rotulo: 'Paga', classe: 'selo-paga' },
  aberta: { rotulo: 'Em aberto', classe: 'selo-aberta' },
  atrasada: { rotulo: 'Atrasada', classe: 'selo-atrasada' },
};
export const seloSituacao = (s) => `<span class="selo ${SITUACAO[s]?.classe || 'selo-neutro'}">${SITUACAO[s]?.rotulo || esc(s)}</span>`;

export function classeFrequencia(p) {
  if (p == null) return '';
  if (p < 75) return 'baixa';
  if (p < 85) return 'media';
  return '';
}

// ---------- Interface ----------
export function toast(mensagem, tipo = '') {
  let caixa = document.querySelector('.toasts');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.className = 'toasts';
    caixa.setAttribute('role', 'status');
    caixa.setAttribute('aria-live', 'polite');
    document.body.appendChild(caixa);
  }
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.textContent = mensagem;
  caixa.appendChild(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 5000 : 3200);
}

// Abre um modal. `corpo` é HTML; `acoes` é uma lista de botões.
// Devolve { el, fechar }. O foco volta para quem abriu ao fechar.
export function modal({ titulo, corpo, acoes = [], aoAbrir }) {
  const anterior = document.activeElement;
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  dlg.innerHTML = `
    <div class="modal-cab"><h2>${esc(titulo)}</h2><button type="button" class="btn-fechar" aria-label="Fechar" data-fechar>×</button></div>
    <div class="modal-corpo">${corpo}</div>
    ${acoes.length ? '<div class="modal-rodape"></div>' : ''}`;
  const rodape = dlg.querySelector('.modal-rodape');
  const fechar = () => { dlg.close(); };
  dlg.addEventListener('close', () => { dlg.remove(); anterior?.focus?.(); });
  dlg.querySelector('[data-fechar]').addEventListener('click', fechar);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) fechar(); });
  for (const a of acoes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${a.classe || ''}`;
    b.textContent = a.texto;
    b.addEventListener('click', async () => {
      if (!a.aoClicar) return fechar();
      b.disabled = true;
      try {
        const r = await a.aoClicar({ el: dlg, fechar });
        if (r !== false) fechar();
      } catch (e) {
        toast(e.message, 'erro');
      } finally {
        b.disabled = false;
      }
    });
    rodape.appendChild(b);
  }
  document.body.appendChild(dlg);
  dlg.showModal();
  aoAbrir?.(dlg);
  return { el: dlg, fechar };
}

export function confirmar({ titulo, mensagem, textoOk, classeOk = '' }) {
  return new Promise((resolve) => {
    let ok = false;
    const m = modal({
      titulo,
      corpo: `<p>${mensagem}</p>`,
      acoes: [
        { texto: 'Cancelar', classe: 'btn-sec' },
        { texto: textoOk, classe: classeOk, aoClicar: () => { ok = true; } },
      ],
    });
    m.el.addEventListener('close', () => resolve(ok));
  });
}

// Lê os campos de um formulário como objeto.
export function lerForm(form) {
  const dados = {};
  for (const [k, v] of new FormData(form).entries()) {
    if (k in dados) dados[k] = [].concat(dados[k], v);
    else dados[k] = v;
  }
  return dados;
}

export const esqueletos = (n = 3) => `<div class="carregando">${'<div class="esqueleto"></div>'.repeat(n)}</div>`;
