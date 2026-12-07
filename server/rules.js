// Regras de negócio da Sala de Dança Bella.
// Tudo que envolve cálculo (frequência, evolução, mensalidades, descontos)
// fica aqui, para as rotas só validarem a entrada e chamarem estas funções.
const crypto = require('crypto');
const { db, getConfig } = require('./db');
const { erro, hoje, parseISO, isoLocal, addDias, formatarData, nomeCompetencia, formatarReais } = require('./utils');

const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function diasDaTurma(turma) {
  return String(turma.dias_semana || '').split(',').filter(Boolean).map(Number);
}

function descreverDias(turma) {
  return diasDaTurma(turma).map((d) => DIAS_CURTOS[d]).join(' e ');
}

// ---------------------------------------------------------------- Frequência
// Frequência de uma aluna. Se turmaId/desde forem passados, considera só as
// aulas daquela turma a partir daquela data (é o que vale para a evolução).
function frequencia(alunaId, { turmaId = null, desde = null, ate = null } = {}) {
  const filtros = ['p.aluna_id = ?'];
  const params = [alunaId];
  if (turmaId) { filtros.push('a.turma_id = ?'); params.push(turmaId); }
  if (desde) { filtros.push('a.data >= ?'); params.push(desde); }
  if (ate) { filtros.push('a.data <= ?'); params.push(ate); }
  const r = db.prepare(`
    SELECT COUNT(*) AS total, COALESCE(SUM(p.presente), 0) AS presencas
    FROM presencas p JOIN aulas a ON a.id = p.aula_id
    WHERE ${filtros.join(' AND ')}
  `).get(...params);
  const faltas = r.total - r.presencas;
  return {
    total: r.total,
    presencas: r.presencas,
    faltas,
    percentual: r.total ? Math.round((r.presencas / r.total) * 1000) / 10 : null,
  };
}

function faltasDaAluna(alunaId, limite = 50) {
  return db.prepare(`
    SELECT a.data, t.nome AS turma
    FROM presencas p JOIN aulas a ON a.id = p.aula_id JOIN turmas t ON t.id = a.turma_id
    WHERE p.aluna_id = ? AND p.presente = 0
    ORDER BY a.data DESC LIMIT ?
  `).all(alunaId, limite);
}

// Meses completos entre duas datas ISO.
function mesesEntre(inicio, fim = hoje()) {
  const a = parseISO(inicio);
  const b = parseISO(fim);
  let meses = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) meses--;
  return Math.max(0, meses);
}

function ultimaAvaliacao(alunaId, turmaId) {
  return db.prepare(`
    SELECT av.*, u.nome AS professora
    FROM avaliacoes av LEFT JOIN usuarios u ON u.id = av.professora_id
    WHERE av.aluna_id = ? AND av.turma_id = ?
    ORDER BY av.data DESC, av.id DESC LIMIT 1
  `).get(alunaId, turmaId) || null;
}

// ---------------------------------------------------------------- Evolução
// Avalia os 3 critérios para subir de turma.
function avaliarEvolucao(aluna, cfg = getConfig()) {
  const turma = aluna.turma_id ? db.prepare('SELECT * FROM turmas WHERE id = ?').get(aluna.turma_id) : null;
  const seguinte = turma && turma.turma_seguinte_id
    ? db.prepare('SELECT id, nome FROM turmas WHERE id = ?').get(turma.turma_seguinte_id)
    : null;

  const meses = mesesEntre(aluna.data_entrada_turma);
  const freq = frequencia(aluna.id, { turmaId: aluna.turma_id, desde: aluna.data_entrada_turma });
  const aval = aluna.turma_id ? ultimaAvaliacao(aluna.id, aluna.turma_id) : null;

  const criterios = [
    {
      chave: 'tempo',
      nome: 'Tempo na turma',
      ok: meses >= cfg.meses_minimos,
      valor: meses,
      meta: cfg.meses_minimos,
      texto: `${meses} ${meses === 1 ? 'mês' : 'meses'} de ${cfg.meses_minimos} necessários`,
      falta: meses >= cfg.meses_minimos ? null
        : `Faltam ${cfg.meses_minimos - meses} ${cfg.meses_minimos - meses === 1 ? 'mês' : 'meses'} na turma`,
    },
    {
      chave: 'frequencia',
      nome: 'Frequência',
      ok: freq.percentual !== null && freq.percentual >= cfg.frequencia_minima,
      valor: freq.percentual,
      meta: cfg.frequencia_minima,
      texto: freq.percentual === null ? 'Ainda sem aulas registradas'
        : `${String(freq.percentual).replace('.', ',')}% (mínimo ${cfg.frequencia_minima}%)`,
      falta: freq.percentual !== null && freq.percentual >= cfg.frequencia_minima ? null
        : `Frequência precisa chegar a ${cfg.frequencia_minima}%`,
    },
    {
      chave: 'avaliacao',
      nome: 'Avaliação da professora',
      ok: !!aval && aval.nota >= cfg.nota_minima,
      valor: aval ? aval.nota : null,
      meta: cfg.nota_minima,
      texto: aval ? `Nota ${aval.nota} de 5 (mínimo ${cfg.nota_minima})` : 'Ainda não avaliada',
      falta: aval && aval.nota >= cfg.nota_minima ? null
        : aval ? `Avaliação precisa ser ${cfg.nota_minima} ou mais` : 'Aguardando avaliação da professora',
    },
  ];

  const cumpridos = criterios.filter((c) => c.ok).length;
  return {
    turma: turma ? { id: turma.id, nome: turma.nome } : null,
    turma_seguinte: seguinte,
    criterios,
    cumpridos,
    total_criterios: criterios.length,
    apta: cumpridos === criterios.length && !!seguinte,
    cumpre_regras: cumpridos === criterios.length,
    frequencia: freq,
    avaliacao: aval,
    meses_na_turma: meses,
  };
}

function promoverAluna(alunaId) {
  const aluna = db.prepare('SELECT * FROM alunas WHERE id = ?').get(alunaId);
  if (!aluna) throw erro('Aluna não encontrada.', 404);
  if (aluna.status !== 'ativa') throw erro('Só é possível promover alunas com matrícula ativa.');
  const ev = avaliarEvolucao(aluna);
  if (!ev.turma_seguinte) throw erro('A turma atual não tem uma turma seguinte cadastrada na evolução.');
  if (!ev.apta) throw erro('A aluna ainda não cumpre todos os critérios para subir de turma.');

  const dataHoje = hoje();
  const tx = db.transaction(() => {
    db.prepare('UPDATE historico_turmas SET data_fim = ? WHERE aluna_id = ? AND data_fim IS NULL').run(dataHoje, alunaId);
    db.prepare('INSERT INTO historico_turmas (aluna_id, turma_id, data_inicio, motivo) VALUES (?, ?, ?, ?)')
      .run(alunaId, ev.turma_seguinte.id, dataHoje, 'promocao');
    db.prepare('UPDATE alunas SET turma_id = ?, data_entrada_turma = ? WHERE id = ?')
      .run(ev.turma_seguinte.id, dataHoje, alunaId);
    notificar(aluna.responsavel_id, alunaId, 'promocao',
      `${primeiroNome(aluna.nome)} subiu de turma! 🩰`,
      `Parabéns! ${aluna.nome} foi promovida de ${ev.turma.nome} para ${ev.turma_seguinte.nome}. A partir de agora ela faz parte da nova turma.`,
      `promocao:${alunaId}:${dataHoje}`);
  });
  tx();
  return { de: ev.turma, para: ev.turma_seguinte };
}

// Muda a turma manualmente (troca, não é promoção). Guarda no histórico.
function trocarTurma(alunaId, novaTurmaId) {
  const aluna = db.prepare('SELECT * FROM alunas WHERE id = ?').get(alunaId);
  if (!aluna || aluna.turma_id === novaTurmaId) return;
  const dataHoje = hoje();
  db.prepare('UPDATE historico_turmas SET data_fim = ? WHERE aluna_id = ? AND data_fim IS NULL').run(dataHoje, alunaId);
  db.prepare('INSERT INTO historico_turmas (aluna_id, turma_id, data_inicio, motivo) VALUES (?, ?, ?, ?)')
    .run(alunaId, novaTurmaId, dataHoje, 'troca');
  db.prepare('UPDATE alunas SET turma_id = ?, data_entrada_turma = ? WHERE id = ?').run(novaTurmaId, dataHoje, alunaId);
}

// ---------------------------------------------------------------- Ocupação
function vagasOcupadas(turmaId, excetoAlunaId = null) {
  return db.prepare(`SELECT COUNT(*) AS n FROM alunas WHERE turma_id = ? AND status = 'ativa' AND id IS NOT ?`)
    .get(turmaId, excetoAlunaId).n;
}

function garantirVaga(turmaId, excetoAlunaId = null) {
  const turma = db.prepare('SELECT * FROM turmas WHERE id = ?').get(turmaId);
  if (!turma || !turma.ativa) throw erro('Turma não encontrada.');
  if (vagasOcupadas(turmaId, excetoAlunaId) >= turma.vagas) {
    throw erro(`A turma ${turma.nome} está lotada (${turma.vagas} vagas). Aumente as vagas ou escolha outra turma.`);
  }
  return turma;
}

// ---------------------------------------------------------------- Mensalidades
function statusMensalidade(m, dataRef = hoje()) {
  if (m.status === 'paga') return 'paga';
  return m.vencimento < dataRef ? 'atrasada' : 'aberta';
}

function vencimentoDa(competencia, cfg = getConfig()) {
  const [a, m] = competencia.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  const dia = Math.min(Math.max(1, cfg.dia_vencimento), ultimo);
  return `${competencia}-${String(dia).padStart(2, '0')}`;
}

// Desconto de irmãs: a primeira filha (por data de matrícula) paga cheio;
// da segunda em diante recebe o percentual configurado.
function posicaoEntreIrmas(aluna) {
  const irmas = db.prepare(`
    SELECT id FROM alunas WHERE responsavel_id = ? AND status = 'ativa'
    ORDER BY data_matricula, id
  `).all(aluna.responsavel_id);
  const pos = irmas.findIndex((i) => i.id === aluna.id);
  return pos === -1 ? irmas.length : pos;
}

function calcularMensalidade(aluna, turma, cfg = getConfig()) {
  const original = turma.mensalidade;
  const pos = posicaoEntreIrmas(aluna);
  const desconto = pos >= 1 ? Math.round(original * (cfg.desconto_irmas / 100)) : 0;
  return { valor_original: original, desconto, valor: original - desconto };
}

// Cria as mensalidades da competência para cada aluna ativa (idempotente).
function gerarMensalidades(competencia, cfg = getConfig()) {
  const fimMes = isoLocal(new Date(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)), 0));
  const alunas = db.prepare(`
    SELECT a.* FROM alunas a
    WHERE a.status = 'ativa' AND a.turma_id IS NOT NULL AND a.data_matricula <= ?
      AND NOT EXISTS (SELECT 1 FROM mensalidades m WHERE m.aluna_id = a.id AND m.competencia = ?)
  `).all(fimMes, competencia);
  const vencimento = vencimentoDa(competencia, cfg);
  const inserir = db.prepare(`
    INSERT OR IGNORE INTO mensalidades (aluna_id, competencia, valor_original, desconto, valor, vencimento)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  let criadas = 0;
  db.transaction(() => {
    for (const aluna of alunas) {
      const turma = db.prepare('SELECT * FROM turmas WHERE id = ?').get(aluna.turma_id);
      if (!turma) continue;
      const v = calcularMensalidade(aluna, turma, cfg);
      criadas += inserir.run(aluna.id, competencia, v.valor_original, v.desconto, v.valor, vencimento).changes;
    }
  })();
  return criadas;
}

function confirmarPagamento(mensalidadeId, forma) {
  if (!['pix', 'dinheiro', 'cartao'].includes(forma)) throw erro('Escolha a forma de pagamento: Pix, dinheiro ou cartão.');
  const m = db.prepare(`
    SELECT m.*, a.nome AS aluna_nome, a.responsavel_id
    FROM mensalidades m JOIN alunas a ON a.id = m.aluna_id WHERE m.id = ?
  `).get(mensalidadeId);
  if (!m) throw erro('Mensalidade não encontrada.', 404);
  if (m.status === 'paga') return { ja_paga: true, mensalidade: m };

  const agora = new Date();
  const pagoEm = `${isoLocal(agora)} ${agora.toTimeString().slice(0, 8)}`;
  db.transaction(() => {
    db.prepare(`UPDATE mensalidades SET status = 'paga', pago_em = ?, forma_pagamento = ? WHERE id = ?`).run(pagoEm, forma, mensalidadeId);
    const formas = { pix: 'Pix', dinheiro: 'dinheiro', cartao: 'cartão' };
    notificar(m.responsavel_id, m.aluna_id, 'pagamento', 'Pagamento confirmado 💖',
      `Recebemos o pagamento da mensalidade de ${nomeCompetencia(m.competencia)} de ${m.aluna_nome} (${formatarReais(m.valor)}, via ${formas[forma]}). Obrigada!`,
      `pagamento:${mensalidadeId}`);
  })();
  return { ja_paga: false, mensalidade: db.prepare('SELECT * FROM mensalidades WHERE id = ?').get(mensalidadeId) };
}

// ---------------------------------------------------------------- Chamada
function alunasDaChamada(turmaId, data) {
  const aula = db.prepare('SELECT * FROM aulas WHERE turma_id = ? AND data = ?').get(turmaId, data);
  // Alunas ativas que já estavam na turma nessa data + quem já tem registro nessa aula.
  const alunas = db.prepare(`
    SELECT a.id, a.nome, a.data_nascimento, p.presente
    FROM alunas a
    LEFT JOIN presencas p ON p.aluna_id = a.id AND p.aula_id = ?
    WHERE (a.turma_id = ? AND a.status = 'ativa' AND a.data_matricula <= ?)
       OR p.aula_id IS NOT NULL
    ORDER BY a.nome
  `).all(aula ? aula.id : -1, turmaId, data);
  return {
    aula_registrada: !!aula,
    alunas: alunas.map((a) => ({ ...a, presente: a.presente === null ? true : !!a.presente })),
  };
}

function registrarChamada(turmaId, data, presencas, usuarioId) {
  const turma = db.prepare('SELECT * FROM turmas WHERE id = ?').get(turmaId);
  if (!turma) throw erro('Turma não encontrada.', 404);
  if (data > hoje()) throw erro('Não é possível fazer chamada de uma data futura.');

  const resultado = { faltas: 0, presentes: 0, notificacoes: 0 };
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO aulas (turma_id, data, registrada_por) VALUES (?, ?, ?)').run(turmaId, data, usuarioId);
    const aula = db.prepare('SELECT * FROM aulas WHERE turma_id = ? AND data = ?').get(turmaId, data);
    const salvar = db.prepare(`
      INSERT INTO presencas (aula_id, aluna_id, presente) VALUES (?, ?, ?)
      ON CONFLICT(aula_id, aluna_id) DO UPDATE SET presente = excluded.presente
    `);
    for (const p of presencas) {
      const aluna = db.prepare('SELECT * FROM alunas WHERE id = ?').get(p.aluna_id);
      if (!aluna) continue;
      const presente = p.presente ? 1 : 0;
      salvar.run(aula.id, aluna.id, presente);
      const ref = `falta:${aula.id}:${aluna.id}`;
      if (presente) {
        resultado.presentes++;
        // Se a falta foi corrigida, remove o aviso que ainda não foi lido.
        db.prepare('DELETE FROM notificacoes WHERE referencia = ? AND lida = 0').run(ref);
      } else {
        resultado.faltas++;
        const criada = notificar(aluna.responsavel_id, aluna.id, 'falta',
          `Falta registrada: ${primeiroNome(aluna.nome)}`,
          `${aluna.nome} não compareceu à aula de ${turma.nome} em ${formatarData(data)} (${DIAS_SEMANA[parseISO(data).getDay()].toLowerCase()}). Se foi engano, fale com a escola.`,
          ref);
        if (criada) resultado.notificacoes++;
      }
    }
  })();
  return resultado;
}

// ---------------------------------------------------------------- Próxima aula
function proximaAula(turma, agora = new Date()) {
  const dias = diasDaTurma(turma);
  if (!dias.length) return null;
  const [h, min] = turma.horario_inicio.split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + i, h, min);
    if (dias.includes(d.getDay()) && d > agora) {
      const iso = isoLocal(d);
      const rotulo = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DIAS_SEMANA[d.getDay()];
      return { data: iso, dia_semana: DIAS_SEMANA[d.getDay()], rotulo, horario: turma.horario_inicio, horario_fim: turma.horario_fim };
    }
  }
  return null;
}

// Datas de aula de uma turma num intervalo (usado no seed).
function datasDeAula(turma, inicio, fim) {
  const dias = diasDaTurma(turma);
  const out = [];
  for (let d = inicio; d <= fim; d = addDias(d, 1)) {
    if (dias.includes(parseISO(d).getDay())) out.push(d);
  }
  return out;
}

// ---------------------------------------------------------------- Notificações
// Cria uma notificação para o responsável. Se já existir uma com a mesma
// referência, não duplica. Retorna true se criou.
function notificar(responsavelId, alunaId, tipo, titulo, mensagem, referencia = null) {
  if (referencia) {
    const existe = db.prepare('SELECT 1 FROM notificacoes WHERE referencia = ?').get(referencia);
    if (existe) return false;
  }
  db.prepare(`INSERT INTO notificacoes (responsavel_id, aluna_id, tipo, titulo, mensagem, referencia) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(responsavelId, alunaId, tipo, titulo, mensagem, referencia);
  return true;
}

// ---------------------------------------------------------------- Diversos
// Código de 6 dígitos para o responsável entrar no app.
function gerarCodigoAcesso() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function primeiroNome(nome) {
  return String(nome).trim().split(/\s+/)[0];
}

module.exports = {
  DIAS_SEMANA, DIAS_CURTOS, diasDaTurma, descreverDias,
  frequencia, faltasDaAluna, mesesEntre, ultimaAvaliacao,
  avaliarEvolucao, promoverAluna, trocarTurma,
  vagasOcupadas, garantirVaga,
  statusMensalidade, vencimentoDa, calcularMensalidade, gerarMensalidades, confirmarPagamento,
  alunasDaChamada, registrarChamada,
  proximaAula, datasDeAula, notificar, gerarCodigoAcesso, primeiroNome,
};
