const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { gerarToken, exigir } = require('../auth');
const { erro, validar } = require('../utils');

const router = express.Router();

// Pequena proteção contra tentativas repetidas de senha/código.
const tentativas = new Map();
function limitarTentativas(chave) {
  const agora = Date.now();
  const t = tentativas.get(chave) || { n: 0, desde: agora };
  if (agora - t.desde > 10 * 60 * 1000) { t.n = 0; t.desde = agora; }
  t.n++;
  tentativas.set(chave, t);
  if (t.n > 10) throw erro('Muitas tentativas. Aguarde alguns minutos e tente novamente.', 429);
}

// Login da escola e das professoras
router.post('/login', (req, res) => {
  const email = validar.email(req.body.email, 'E-mail', { obrigatorio: true });
  const senha = validar.texto(req.body.senha, 'Senha', { max: 100 });
  limitarTentativas(`u:${email}:${req.ip}`);
  const u = db.prepare('SELECT * FROM usuarios WHERE email = ? AND ativo = 1').get(email);
  if (!u || !bcrypt.compareSync(senha, u.senha_hash)) throw erro('E-mail ou senha incorretos.', 401);
  tentativas.delete(`u:${email}:${req.ip}`);
  const usuario = { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil };
  res.json({ token: gerarToken(usuario), usuario });
});

// Login do responsável no app (telefone + código de acesso)
router.post('/responsavel', (req, res) => {
  const telefone = validar.telefone(req.body.telefone);
  const codigo = String(req.body.codigo || '').replace(/\D/g, '');
  if (codigo.length !== 6) throw erro('O código de acesso tem 6 números. Confira o código que a escola passou.');
  limitarTentativas(`r:${telefone}:${req.ip}`);
  const r = db.prepare('SELECT * FROM responsaveis WHERE telefone = ?').get(telefone);
  if (!r || !bcrypt.compareSync(codigo, r.codigo_hash)) {
    throw erro('Telefone ou código incorretos. Se precisar, peça um novo código na secretaria.', 401);
  }
  tentativas.delete(`r:${telefone}:${req.ip}`);
  const usuario = { id: r.id, nome: r.nome, perfil: 'responsavel' };
  res.json({ token: gerarToken(usuario), usuario });
});

router.get('/eu', exigir(), (req, res) => res.json({ usuario: req.usuario }));

// Escola e professoras trocam a própria senha.
router.put('/senha', exigir('escola', 'professora'), (req, res) => {
  const atual = validar.texto(req.body.senha_atual, 'Senha atual', { max: 100 });
  const nova = validarSenhaNova(req.body.nova_senha);
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.usuario.id);
  if (!bcrypt.compareSync(atual, u.senha_hash)) throw erro('A senha atual não confere.');
  if (atual === nova) throw erro('A nova senha precisa ser diferente da atual.');
  db.prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?').run(bcrypt.hashSync(nova, 10), u.id);
  res.json({ ok: true });
});

function validarSenhaNova(valor) {
  const s = validar.texto(valor, 'Nova senha', { max: 100 });
  if (s.length < 8) throw erro('A senha precisa ter pelo menos 8 caracteres.');
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw erro('A senha precisa ter letras e números.');
  return s;
}
router.validarSenhaNova = validarSenhaNova;

module.exports = router;
