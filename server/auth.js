// Autenticação por token JWT.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { erro } = require('./utils');

// Segredo do JWT: variável de ambiente ou um arquivo gerado na primeira execução.
function carregarSegredo() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const arquivo = path.join(__dirname, '..', 'data', '.jwt-secret');
  try {
    return fs.readFileSync(arquivo, 'utf8').trim();
  } catch {
    const s = crypto.randomBytes(48).toString('hex');
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, s);
    return s;
  }
}
const SEGREDO = carregarSegredo();

function gerarToken(dados) {
  const validade = dados.perfil === 'responsavel' ? '90d' : '12h';
  return jwt.sign(dados, SEGREDO, { expiresIn: validade });
}

// Middleware: exige login e (opcionalmente) um dos perfis informados.
function exigir(...perfis) {
  return (req, res, next) => {
    const cab = req.headers.authorization || '';
    const token = cab.startsWith('Bearer ') ? cab.slice(7) : null;
    if (!token) return next(erro('Faça login para continuar.', 401));
    try {
      req.usuario = jwt.verify(token, SEGREDO);
    } catch {
      return next(erro('Sua sessão expirou. Entre novamente.', 401));
    }
    // Conta da equipe desativada ou removida perde o acesso na hora, mesmo com token válido.
    if (req.usuario.perfil !== 'responsavel') {
      const { db } = require('./db');
      const u = db.prepare('SELECT ativo FROM usuarios WHERE id = ?').get(req.usuario.id);
      if (!u || !u.ativo) return next(erro('Seu acesso foi desativado. Fale com a escola.', 401));
    } else {
      const { db } = require('./db');
      if (!db.prepare('SELECT 1 FROM responsaveis WHERE id = ?').get(req.usuario.id)) return next(erro('Sua sessão expirou. Entre novamente.', 401));
    }
    if (perfis.length && !perfis.includes(req.usuario.perfil)) {
      return next(erro('Você não tem permissão para acessar esta área.', 403));
    }
    next();
  };
}

module.exports = { gerarToken, exigir };
