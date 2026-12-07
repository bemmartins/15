// Rotas do app dos pais (perfil "responsavel"). Cada responsável só vê as próprias filhas.
const express = require('express');
const { db, getConfig } = require('../db');
const { exigir } = require('../auth');
const rules = require('../rules');
const pagamentos = require('../services/pagamentos');
const { garantirAcessoAluna } = require('../permissoes');
const { erro, hoje, competenciaAtual, idade, nomeCompetencia } = require('../utils');

const router = express.Router();
router.use(exigir('responsavel'));

function filhasDo(responsavelId) {
  return db.prepare(`
    SELECT a.*, t.nome AS turma, t.horario_inicio, t.horario_fim, t.dias_semana, u.nome AS professora
    FROM alunas a LEFT JOIN turmas t ON t.id = a.turma_id LEFT JOIN usuarios u ON u.id = t.professora_id
    WHERE a.responsavel_id = ? AND a.status = 'ativa' ORDER BY a.data_nascimento DESC`).all(responsavelId);
}

function contarNaoLidas(responsavelId, turmas) {
  const notif = db.prepare('SELECT COUNT(*) n FROM notificacoes WHERE responsavel_id = ? AND lida = 0').get(responsavelId).n;
  const marcadores = turmas.map(() => '?').join(',');
  const mural = db.prepare(`
    SELECT COUNT(*) n FROM avisos av
    WHERE (av.turma_id IS NULL ${turmas.length ? `OR av.turma_id IN (${marcadores})` : ''})
      AND NOT EXISTS (SELECT 1 FROM avisos_lidos l WHERE l.aviso_id = av.id AND l.responsavel_id = ?)`).get(...turmas, responsavelId).n;
  return notif + mural;
}

router.get('/inicio', (req, res) => {
  const cfg = getConfig();
  const comp = competenciaAtual();
  rules.gerarMensalidades(comp, cfg);
  const filhas = filhasDo(req.usuario.id).map((a) => {
    const ev = rules.avaliarEvolucao(a, cfg);
    const atual = db.prepare('SELECT * FROM mensalidades WHERE aluna_id = ? AND competencia = ?').get(a.id, comp);
    const atrasadas = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(valor),0) v FROM mensalidades WHERE aluna_id = ? AND status = 'aberta' AND vencimento < ?`).get(a.id, hoje());
    return {
      id: a.id,
      nome: a.nome,
      primeiro_nome: rules.primeiroNome(a.nome),
      idade: idade(a.data_nascimento),
      turma: a.turma,
      professora: a.professora,
      dias_texto: a.dias_semana ? rules.descreverDias(a) : '',
      horario: a.horario_inicio ? `${a.horario_inicio} às ${a.horario_fim}` : '',
      proxima_aula: a.horario_inicio ? rules.proximaAula(a) : null,
      frequencia: ev.frequencia.percentual,
      apta: ev.apta,
      criterios_cumpridos: ev.cumpridos,
      mensalidade_atual: atual ? { id: atual.id, valor: atual.valor, vencimento: atual.vencimento, situacao: rules.statusMensalidade(atual), competencia_nome: nomeCompetencia(comp) } : null,
      atrasadas_qtd: atrasadas.n,
      atrasadas_valor: atrasadas.v,
    };
  });
  const turmas = [...new Set(filhasDo(req.usuario.id).map((f) => f.turma_id).filter(Boolean))];
  res.json({ responsavel: { nome: req.usuario.nome, primeiro_nome: rules.primeiroNome(req.usuario.nome) }, filhas, nao_lidas: contarNaoLidas(req.usuario.id, turmas) });
});

router.get('/filhas/:id/frequencia', (req, res) => {
  const aluna = garantirAcessoAluna(req.usuario, Number(req.params.id));
  if (aluna.status !== 'ativa') throw erro('Aluna não encontrada.', 404);
  const ev = rules.avaliarEvolucao(aluna);
  res.json({
    aluna: { id: aluna.id, nome: aluna.nome, primeiro_nome: rules.primeiroNome(aluna.nome) },
    turma: ev.turma,
    turma_seguinte: ev.turma_seguinte,
    frequencia: ev.frequencia,
    frequencia_geral: rules.frequencia(aluna.id),
    faltas: rules.faltasDaAluna(aluna.id, 50),
    evolucao: {
      criterios: ev.criterios.map((c) => ({ chave: c.chave, nome: c.nome, ok: c.ok, texto: c.texto, falta: c.falta })),
      cumpridos: ev.cumpridos,
      total: ev.total_criterios,
      apta: ev.apta,
      ultima_turma: !ev.turma_seguinte,
    },
  });
});

router.get('/mensalidades', (req, res) => {
  rules.gerarMensalidades(competenciaAtual());
  const lista = db.prepare(`
    SELECT m.*, a.nome AS aluna FROM mensalidades m JOIN alunas a ON a.id = m.aluna_id
    WHERE a.responsavel_id = ? ORDER BY m.competencia DESC, a.nome`).all(req.usuario.id)
    .map((m) => ({ ...m, situacao: rules.statusMensalidade(m), competencia_nome: nomeCompetencia(m.competencia), primeiro_nome: rules.primeiroNome(m.aluna) }));
  const pendentes = lista.filter((m) => m.situacao !== 'paga');
  res.json({ mensalidades: lista, total_pendente: pendentes.reduce((s, m) => s + m.valor, 0), qtd_pendentes: pendentes.length });
});

function mensalidadeDoResponsavel(req, id) {
  const m = db.prepare('SELECT m.* FROM mensalidades m JOIN alunas a ON a.id = m.aluna_id WHERE m.id = ? AND a.responsavel_id = ?').get(id, req.usuario.id);
  if (!m) throw erro('Mensalidade não encontrada.', 404);
  return m;
}

router.post('/mensalidades/:id/pix', async (req, res) => {
  const m = mensalidadeDoResponsavel(req, Number(req.params.id));
  res.json(await pagamentos.criarCobrancaPix(m.id));
});

router.post('/pagamentos/:txid/simular', (req, res) => {
  const cobranca = db.prepare(`
    SELECT c.* FROM cobrancas c JOIN mensalidades m ON m.id = c.mensalidade_id JOIN alunas a ON a.id = m.aluna_id
    WHERE c.txid = ? AND a.responsavel_id = ?`).get(req.params.txid, req.usuario.id);
  if (!cobranca) throw erro('Cobrança não encontrada.', 404);
  res.json(pagamentos.simularPagamento(cobranca.txid));
});

// Situação de uma cobrança (o app consulta depois de mostrar o Pix).
router.get('/pagamentos/:txid', (req, res) => {
  const c = db.prepare(`
    SELECT c.status FROM cobrancas c JOIN mensalidades m ON m.id = c.mensalidade_id JOIN alunas a ON a.id = m.aluna_id
    WHERE c.txid = ? AND a.responsavel_id = ?`).get(req.params.txid, req.usuario.id);
  if (!c) throw erro('Cobrança não encontrada.', 404);
  res.json({ status: c.status });
});

router.get('/avisos', (req, res) => {
  const turmas = [...new Set(filhasDo(req.usuario.id).map((f) => f.turma_id).filter(Boolean))];
  const notificacoes = db.prepare(`
    SELECT n.*, a.nome AS aluna FROM notificacoes n LEFT JOIN alunas a ON a.id = n.aluna_id
    WHERE n.responsavel_id = ? ORDER BY n.criado_em DESC, n.id DESC LIMIT 100`).all(req.usuario.id)
    .map((n) => ({ ...n, lida: !!n.lida }));
  const marcadores = turmas.map(() => '?').join(',');
  const mural = db.prepare(`
    SELECT av.id, av.titulo, av.mensagem, av.criado_em, t.nome AS turma,
      EXISTS (SELECT 1 FROM avisos_lidos l WHERE l.aviso_id = av.id AND l.responsavel_id = ?) AS lida
    FROM avisos av LEFT JOIN turmas t ON t.id = av.turma_id
    WHERE av.turma_id IS NULL ${turmas.length ? `OR av.turma_id IN (${marcadores})` : ''}
    ORDER BY av.criado_em DESC, av.id DESC LIMIT 50`).all(req.usuario.id, ...turmas)
    .map((a) => ({ ...a, lida: !!a.lida }));
  res.json({ notificacoes, mural });
});

router.post('/notificacoes/:id/lida', (req, res) => {
  db.prepare('UPDATE notificacoes SET lida = 1 WHERE id = ? AND responsavel_id = ?').run(Number(req.params.id), req.usuario.id);
  res.json({ ok: true });
});

router.post('/avisos/:id/lido', (req, res) => {
  const aviso = db.prepare('SELECT id FROM avisos WHERE id = ?').get(Number(req.params.id));
  if (!aviso) throw erro('Aviso não encontrado.', 404);
  db.prepare('INSERT OR IGNORE INTO avisos_lidos (aviso_id, responsavel_id) VALUES (?, ?)').run(aviso.id, req.usuario.id);
  res.json({ ok: true });
});

router.post('/avisos/ler-tudo', (req, res) => {
  const turmas = [...new Set(filhasDo(req.usuario.id).map((f) => f.turma_id).filter(Boolean))];
  const marcadores = turmas.map(() => '?').join(',');
  db.transaction(() => {
    db.prepare('UPDATE notificacoes SET lida = 1 WHERE responsavel_id = ?').run(req.usuario.id);
    db.prepare(`
      INSERT OR IGNORE INTO avisos_lidos (aviso_id, responsavel_id)
      SELECT id, ? FROM avisos WHERE turma_id IS NULL ${turmas.length ? `OR turma_id IN (${marcadores})` : ''}`).run(req.usuario.id, ...turmas);
  })();
  res.json({ ok: true });
});

module.exports = router;
