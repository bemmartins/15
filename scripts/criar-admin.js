// npm run criar-admin -- "Nome" email@escola.com.br SenhaForte123
// Cria a conta da escola (acesso total) num banco vazio, sem dados de demonstração.
// Se o e-mail já existe, redefine a senha e reativa a conta (serve para recuperar o acesso).
const bcrypt = require('bcryptjs');
const { db } = require('../server/db');
const { validar } = require('../server/utils');
const { validarSenhaNova } = require('../server/routes/auth');

const [nomeArg, emailArg, senhaArg] = process.argv.slice(2);
const nome = nomeArg || process.env.ADMIN_NOME;
const email = emailArg || process.env.ADMIN_EMAIL;
const senha = senhaArg || process.env.ADMIN_SENHA;

try {
  if (!nome || !email || !senha) throw new Error('Use: npm run criar-admin -- "Nome" email@escola.com.br SenhaForte123');
  const n = validar.texto(nome, 'Nome', { max: 80 });
  const e = validar.email(email);
  const hash = bcrypt.hashSync(validarSenhaNova(senha), 10);
  const existe = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(e);
  if (existe) {
    db.prepare("UPDATE usuarios SET senha_hash = ?, ativo = 1, perfil = 'escola' WHERE id = ?").run(hash, existe.id);
    console.log(`✔ Senha de ${e} redefinida (conta ativa, acesso total).`);
  } else {
    db.prepare("INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, 'escola')").run(n, e, hash);
    console.log(`✔ Conta da escola criada: ${e}`);
  }
} catch (err) {
  console.error(`✖ ${err.message}`);
  process.exit(1);
}
