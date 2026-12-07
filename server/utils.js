// Utilidades: erros amigáveis, validação e datas.

class ErroAmigavel extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
    this.amigavel = true;
  }
}

const erro = (msg, status) => new ErroAmigavel(msg, status);

// ---------- Datas (sempre no fuso local, formato ISO AAAA-MM-DD) ----------
function isoLocal(d = new Date()) {
  const a = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${a}-${m}-${dia}`;
}
const hoje = () => isoLocal(new Date());
const competenciaAtual = () => hoje().slice(0, 7);

function parseISO(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

function addDias(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
}

function addMeses(iso, n) {
  const d = parseISO(iso);
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimo));
  return isoLocal(d);
}

function dataValida(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = parseISO(iso);
  return isoLocal(d) === iso;
}

function competenciaValida(c) {
  return typeof c === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(c);
}

function formatarData(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

function formatarReais(centavos) {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const NOMES_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function nomeCompetencia(c) {
  const [a, m] = c.split('-').map(Number);
  return `${NOMES_MESES[m - 1]}/${a}`;
}

function idade(dataNascimento, referencia = hoje()) {
  const n = parseISO(dataNascimento);
  const r = parseISO(referencia);
  let i = r.getFullYear() - n.getFullYear();
  if (r.getMonth() < n.getMonth() || (r.getMonth() === n.getMonth() && r.getDate() < n.getDate())) i--;
  return i;
}

// ---------- Validação ----------
function texto(valor, campo, { obrigatorio = true, max = 200 } = {}) {
  const v = typeof valor === 'string' ? valor.trim() : valor == null ? '' : String(valor).trim();
  if (obrigatorio && !v) throw erro(`Preencha o campo "${campo}".`);
  if (v.length > max) throw erro(`O campo "${campo}" pode ter no máximo ${max} caracteres.`);
  return v;
}

function inteiro(valor, campo, { min = -Infinity, max = Infinity, obrigatorio = true } = {}) {
  if (valor === '' || valor == null) {
    if (obrigatorio) throw erro(`Preencha o campo "${campo}".`);
    return null;
  }
  const n = Number(valor);
  if (!Number.isInteger(n)) throw erro(`O campo "${campo}" precisa ser um número inteiro.`);
  if (n < min || n > max) throw erro(`O campo "${campo}" precisa estar entre ${min} e ${max}.`);
  return n;
}

// Aceita "180,00", "180.00", "180" ou número; devolve centavos.
function reaisParaCentavos(valor, campo) {
  if (valor === '' || valor == null) throw erro(`Preencha o campo "${campo}".`);
  let s = String(valor).trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) throw erro(`O campo "${campo}" precisa ser um valor em reais válido.`);
  return Math.round(n * 100);
}

function data(valor, campo, { obrigatorio = true } = {}) {
  if (!valor) {
    if (obrigatorio) throw erro(`Preencha o campo "${campo}".`);
    return null;
  }
  if (!dataValida(valor)) throw erro(`O campo "${campo}" tem uma data inválida.`);
  return valor;
}

function telefone(valor, campo = 'Telefone') {
  const t = String(valor || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (t.length < 10 || t.length > 11) throw erro(`O ${campo.toLowerCase()} precisa ter DDD + número (10 ou 11 dígitos).`);
  return t;
}

function email(valor, campo = 'E-mail', { obrigatorio = false } = {}) {
  const v = texto(valor, campo, { obrigatorio, max: 120 }).toLowerCase();
  if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw erro(`O ${campo.toLowerCase()} informado não parece válido.`);
  return v || null;
}

// CPF: guarda só os 11 dígitos e confere os dígitos verificadores.
function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(c[i]) * (t + 1 - i);
    const dv = ((soma * 10) % 11) % 10;
    if (dv !== Number(c[t])) return false;
  }
  return true;
}

function cpf(valor, campo = 'CPF', { obrigatorio = true } = {}) {
  const c = String(valor || '').replace(/\D/g, '');
  if (!c) {
    if (obrigatorio) throw erro(`Preencha o campo "${campo}".`);
    return null;
  }
  if (!cpfValido(c)) throw erro(`O ${campo} informado não é válido. Confira os números.`);
  return c;
}

function formatarCpf(c) {
  if (!c || c.length !== 11) return c || '';
  return `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
}

function formatarTelefone(t) {
  if (!t) return '';
  if (t.length === 11) return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`;
  if (t.length === 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`;
  return t;
}

module.exports = {
  ErroAmigavel, erro,
  hoje, competenciaAtual, isoLocal, parseISO, addDias, addMeses, dataValida, competenciaValida,
  formatarData, formatarReais, nomeCompetencia, idade, formatarTelefone, formatarCpf, cpfValido,
  validar: { texto, inteiro, reaisParaCentavos, data, telefone, email, cpf },
};
