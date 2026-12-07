// Regras de quem pode ver o quê.
const { db } = require('./db');
const { erro } = require('./utils');

// Professora só acessa as turmas dela; a escola acessa todas.
function garantirAcessoTurma(usuario, turmaId) {
  const turma = db.prepare('SELECT * FROM turmas WHERE id = ?').get(turmaId);
  if (!turma) throw erro('Turma não encontrada.', 404);
  if (usuario.perfil === 'professora' && turma.professora_id !== usuario.id) {
    throw erro('Esta turma não é sua. Você só pode acessar as suas turmas.', 403);
  }
  return turma;
}

function garantirAcessoAluna(usuario, alunaId) {
  const aluna = db.prepare('SELECT * FROM alunas WHERE id = ?').get(alunaId);
  if (!aluna) throw erro('Aluna não encontrada.', 404);
  if (usuario.perfil === 'professora') {
    const turma = aluna.turma_id && db.prepare('SELECT professora_id FROM turmas WHERE id = ?').get(aluna.turma_id);
    if (!turma || turma.professora_id !== usuario.id) throw erro('Esta aluna não é de uma turma sua.', 403);
  }
  if (usuario.perfil === 'responsavel' && aluna.responsavel_id !== usuario.id) {
    throw erro('Aluna não encontrada.', 404);
  }
  return aluna;
}

module.exports = { garantirAcessoTurma, garantirAcessoAluna };
