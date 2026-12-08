// Rotas do sistema da escola (perfil "escola" e, em parte, "professora").
const express = require('express');
const bcrypt = require('bcryptjs');
const { db, getConfig, setConfig, proximoNumeroMatricula } = require('../db');
const { exigir } = require('../auth');
const rules = require('../rules');
const { garantirAcessoTurma, garantirAcessoAluna } = require('../permissoes');
const {
  erro, validar, hoje, competenciaAtual, competenciaValida, addDias, idade, formatarTelefone, formatarCpf, nomeCompetencia,
} = require('../utils');

const router = express.Router();
const escola = exigir('escola');
const equipe = exigir('escola', 'professora');

// ------------------------------------------------------------------ helpers
function horario(valor, campo) {
  const v = validar.texto(valor, campo, { max: 5 });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw erro(`O campo "${campo}" precisa estar no formato HH:MM.`);
  return v;
}

function montarTurma(t) {
  return {
    ...t,
    dias: rules.diasDaTurma(t),
    dias_texto: rules.descreverDias(t),
    ocupadas: rules.vagasOcupadas(t.id),
    mensalidade_reais: t.mensalidade / 100,
  };
}

const SQL_TURMAS = `
  SELECT t.*, u.nome AS professora, s.nome AS turma_seguinte
  FROM turmas t
  LEFT JOIN usuarios u ON u.id = t.professora_id
  LEFT JOIN turmas s ON s.id = t.turma_seguinte_id`;

// CPF é único por pessoa: não se repete entre alunas nem entre responsáveis.
function garantirCpfLivre(tabela, cpf, excetoId = null) {
  if (!cpf) return;
  const aluna = db.prepare('SELECT nome FROM alunas WHERE cpf = ? AND id IS NOT ?').get(cpf, tabela === 'alunas' ? excetoId : null);
  if (aluna) throw erro(`Este CPF já está cadastrado para a aluna ${aluna.nome}.`);
  const resp = db.prepare('SELECT nome FROM responsaveis WHERE cpf = ? AND id IS NOT ?').get(cpf, tabela === 'responsaveis' ? excetoId : null);
  if (resp) throw erro(`Este CPF já está cadastrado para o responsável ${resp.nome}.`);
}

function mensalidadeComStatus(m) {
  return { ...m, situacao: rules.statusMensalidade(m), competencia_nome: nomeCompetencia(m.competencia) };
}

// ------------------------------------------------------------------ Visão geral
router.get('/dashboard', escola, (req, res) => {
  const cfg = getConfig();
  const comp = competenciaAtual();
  rules.gerarMensalidades(comp, cfg);
  const dataHoje = hoje();

  const ativas = db.prepare(`SELECT * FROM alunas WHERE status = 'ativa'`).all();
  const recebido = db.prepare(`SELECT COALESCE(SUM(valor),0) v, COUNT(*) n FROM mensalidades WHERE status = 'paga' AND substr(pago_em,1,7) = ?`).get(comp);
  const atraso = db.prepare(`SELECT COALESCE(SUM(valor),0) v, COUNT(*) n FROM mensalidades WHERE status = 'aberta' AND vencimento < ?`).get(dataHoje);
  const aReceber = db.prepare(`SELECT COALESCE(SUM(valor),0) v, COUNT(*) n FROM mensalidades WHERE status = 'aberta' AND competencia = ? AND vencimento >= ?`).get(comp, dataHoje);

  const desde = addDias(dataHoje, -90);
  const freq = db.prepare(`
    SELECT COUNT(*) total, COALESCE(SUM(p.presente),0) presentes
    FROM presencas p JOIN aulas a ON a.id = p.aula_id JOIN alunas al ON al.id = p.aluna_id
    WHERE a.data >= ? AND al.status = 'ativa'`).get(desde);

  const aptas = ativas.map((a) => ({ a, ev: rules.avaliarEvolucao(a, cfg) }))
    .filter((x) => x.ev.apta)
    .map((x) => ({ id: x.a.id, nome: x.a.nome, turma: x.ev.turma.nome, turma_seguinte: x.ev.turma_seguinte.nome }));

  const turmas = db.prepare(`${SQL_TURMAS} WHERE t.ativa = 1 ORDER BY t.nome`).all().map(montarTurma)
    .map((t) => ({ id: t.id, nome: t.nome, ocupadas: t.ocupadas, vagas: t.vagas, professora: t.professora, dias_texto: t.dias_texto, horario_inicio: t.horario_inicio }));

  const aulasHoje = turmas.filter((t) => {
    const full = db.prepare('SELECT * FROM turmas WHERE id = ?').get(t.id);
    return rules.diasDaTurma(full).includes(new Date().getDay());
  }).map((t) => ({ ...t, chamada_feita: !!db.prepare('SELECT 1 FROM aulas WHERE turma_id = ? AND data = ?').get(t.id, dataHoje) }));

  res.json({
    competencia: comp,
    competencia_nome: nomeCompetencia(comp),
    alunas_ativas: ativas.length,
    recebido_mes: recebido.v,
    pagamentos_mes: recebido.n,
    a_receber_mes: aReceber.v,
    atrasadas_qtd: atraso.n,
    atrasadas_valor: atraso.v,
    frequencia_media: freq.total ? Math.round((freq.presentes / freq.total) * 1000) / 10 : null,
    aptas,
    turmas,
    aulas_hoje: aulasHoje,
  });
});

// ------------------------------------------------------------------ Professoras
router.get('/professoras', escola, (req, res) => {
  res.json(db.prepare(`SELECT id, nome, email, telefone FROM usuarios WHERE perfil = 'professora' AND ativo = 1 ORDER BY nome`).all());
});

router.post('/professoras', escola, (req, res) => {
  const nome = validar.texto(req.body.nome, 'Nome', { max: 120 });
  const email = validar.email(req.body.email, 'E-mail', { obrigatorio: true });
  const senha = validarSenhaNova(req.body.senha);
  const telefone = req.body.telefone ? validar.telefone(req.body.telefone) : null;
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) throw erro('Já existe um usuário com este e-mail.');
  const r = db.prepare(`INSERT INTO usuarios (nome, email, senha_hash, perfil, telefone) VALUES (?, ?, ?, 'professora', ?)`)
    .run(nome, email, bcrypt.hashSync(senha, 10), telefone);
  res.status(201).json({ id: r.lastInsertRowid, nome, email });
});

// ------------------------------------------------------------------ Equipe (contas de acesso)
const { validarSenhaNova } = require('./auth');

router.get('/usuarios', escola, (req, res) => {
  res.json(db.prepare(`SELECT id, nome, email, perfil, telefone, ativo FROM usuarios ORDER BY ativo DESC, perfil, nome`).all()
    .map((u) => ({ ...u, ativo: !!u.ativo, eu: u.id === req.usuario.id })));
});

router.post('/usuarios', escola, (req, res) => {
  const nome = validar.texto(req.body.nome, 'Nome', { max: 120 });
  const email = validar.email(req.body.email, 'E-mail', { obrigatorio: true });
  const senha = validarSenhaNova(req.body.senha);
  const perfil = req.body.perfil === 'escola' ? 'escola' : 'professora';
  const telefone = req.body.telefone ? validar.telefone(req.body.telefone) : null;
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) throw erro('Já existe uma conta com este e-mail.');
  const r = db.prepare('INSERT INTO usuarios (nome, email, senha_hash, perfil, telefone) VALUES (?, ?, ?, ?, ?)')
    .run(nome, email, bcrypt.hashSync(senha, 10), perfil, telefone);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/usuarios/:id/senha', escola, (req, res) => {
  const u = db.prepare('SELECT id FROM usuarios WHERE id = ?').get(Number(req.params.id));
  if (!u) throw erro('Conta não encontrada.', 404);
  const senha = validarSenhaNova(req.body.senha);
  db.prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?').run(bcrypt.hashSync(senha, 10), u.id);
  res.json({ ok: true });
});

router.put('/usuarios/:id/ativo', escola, (req, res) => {
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(Number(req.params.id));
  if (!u) throw erro('Conta não encontrada.', 404);
  const ativo = !!req.body.ativo;
  if (!ativo && u.id === req.usuario.id) throw erro('Você não pode desativar a sua própria conta.');
  if (!ativo && u.perfil === 'escola') {
    const outras = db.prepare(`SELECT COUNT(*) n FROM usuarios WHERE perfil = 'escola' AND ativo = 1 AND id != ?`).get(u.id).n;
    if (!outras) throw erro('É preciso manter pelo menos uma conta da escola ativa.');
  }
  db.prepare('UPDATE usuarios SET ativo = ? WHERE id = ?').run(ativo ? 1 : 0, u.id);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Turmas
router.get('/turmas', equipe, (req, res) => {
  const filtros = [];
  const params = [];
  if (!req.query.todas) filtros.push('t.ativa = 1');
  if (req.usuario.perfil === 'professora') { filtros.push('t.professora_id = ?'); params.push(req.usuario.id); }
  const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
  res.json(db.prepare(`${SQL_TURMAS} ${where} ORDER BY t.ativa DESC, t.nome`).all(...params).map(montarTurma));
});

function lerTurma(body, idAtual = null) {
  const nome = validar.texto(body.nome, 'Nome da turma', { max: 80 });
  const idade_min = validar.inteiro(body.idade_min, 'Idade mínima', { min: 1, max: 99, obrigatorio: false });
  const idade_max = validar.inteiro(body.idade_max, 'Idade máxima', { min: 1, max: 99, obrigatorio: false });
  if (idade_min != null && idade_max != null && idade_max < idade_min) throw erro('A idade máxima não pode ser menor que a mínima.');
  let dias = Array.isArray(body.dias_semana) ? body.dias_semana : String(body.dias_semana || '').split(',');
  dias = [...new Set(dias.filter((d) => d !== '' && d != null).map(Number))].sort();
  if (!dias.length || dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw erro('Escolha pelo menos um dia da semana.');
  const horario_inicio = horario(body.horario_inicio, 'Início');
  const horario_fim = horario(body.horario_fim, 'Término');
  if (horario_fim <= horario_inicio) throw erro('O horário de término precisa ser depois do início.');
  const professora_id = validar.inteiro(body.professora_id, 'Professora', { min: 1, obrigatorio: false });
  if (professora_id && !db.prepare(`SELECT 1 FROM usuarios WHERE id = ? AND perfil = 'professora'`).get(professora_id)) {
    throw erro('Professora não encontrada.');
  }
  const vagas = validar.inteiro(body.vagas, 'Vagas', { min: 1, max: 200 });
  const mensalidade = validar.reaisParaCentavos(body.mensalidade, 'Mensalidade');
  if (mensalidade <= 0) throw erro('A mensalidade precisa ser maior que zero.');
  const turma_seguinte_id = validar.inteiro(body.turma_seguinte_id, 'Turma seguinte', { min: 1, obrigatorio: false });
  if (turma_seguinte_id) {
    if (turma_seguinte_id === idAtual) throw erro('A turma seguinte não pode ser a própria turma.');
    if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(turma_seguinte_id)) throw erro('Turma seguinte não encontrada.');
  }
  const ativa = body.ativa === undefined ? 1 : body.ativa ? 1 : 0;
  return { nome, idade_min, idade_max, dias_semana: dias.join(','), horario_inicio, horario_fim, professora_id, vagas, mensalidade, turma_seguinte_id, ativa };
}

router.post('/turmas', escola, (req, res) => {
  const t = lerTurma(req.body);
  const r = db.prepare(`
    INSERT INTO turmas (nome, idade_min, idade_max, dias_semana, horario_inicio, horario_fim, professora_id, vagas, mensalidade, turma_seguinte_id, ativa)
    VALUES (@nome, @idade_min, @idade_max, @dias_semana, @horario_inicio, @horario_fim, @professora_id, @vagas, @mensalidade, @turma_seguinte_id, @ativa)`).run(t);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/turmas/:id', escola, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(id)) throw erro('Turma não encontrada.', 404);
  const t = lerTurma(req.body, id);
  if (!t.ativa && rules.vagasOcupadas(id) > 0) throw erro('Não é possível desativar uma turma que ainda tem alunas ativas. Mude as alunas de turma primeiro.');
  if (t.vagas < rules.vagasOcupadas(id)) throw erro(`A turma já tem ${rules.vagasOcupadas(id)} alunas ativas. O número de vagas não pode ser menor.`);
  db.prepare(`
    UPDATE turmas SET nome=@nome, idade_min=@idade_min, idade_max=@idade_max, dias_semana=@dias_semana, horario_inicio=@horario_inicio,
      horario_fim=@horario_fim, professora_id=@professora_id, vagas=@vagas, mensalidade=@mensalidade, turma_seguinte_id=@turma_seguinte_id, ativa=@ativa
    WHERE id=@id`).run({ ...t, id });
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Alunas
router.get('/alunas', escola, (req, res) => {
  const filtros = [];
  const params = [];
  const status = req.query.status || 'ativa';
  if (status !== 'todas') { filtros.push('a.status = ?'); params.push(status); }
  if (req.query.turma_id) { filtros.push('a.turma_id = ?'); params.push(Number(req.query.turma_id)); }
  if (req.query.busca) {
    const b = `%${String(req.query.busca).trim()}%`;
    const dig = String(req.query.busca).replace(/\D/g, '');
    filtros.push(`(a.nome LIKE ? OR r.nome LIKE ? OR a.numero_matricula LIKE ?${dig.length >= 3 ? ' OR r.telefone LIKE ? OR r.cpf LIKE ? OR a.cpf LIKE ?' : ''})`);
    params.push(b, b, b);
    if (dig.length >= 3) params.push(`%${dig}%`, `%${dig}%`, `%${dig}%`);
  }
  const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
  const dataHoje = hoje();
  const lista = db.prepare(`
    SELECT a.*, t.nome AS turma, r.nome AS responsavel, r.telefone,
      (SELECT COUNT(*) FROM mensalidades m WHERE m.aluna_id = a.id AND m.status = 'aberta' AND m.vencimento < ?) AS atrasadas
    FROM alunas a
    LEFT JOIN turmas t ON t.id = a.turma_id
    JOIN responsaveis r ON r.id = a.responsavel_id
    ${where}
    ORDER BY a.nome`).all(dataHoje, ...params);
  const desde = addDias(dataHoje, -90);
  res.json(lista.map((a) => ({
    ...a,
    idade: idade(a.data_nascimento),
    telefone_formatado: formatarTelefone(a.telefone),
    frequencia: rules.frequencia(a.id, { desde }).percentual,
  })));
});

router.get('/alunas/:id', escola, (req, res) => {
  const aluna = garantirAcessoAluna(req.usuario, Number(req.params.id));
  const turma = aluna.turma_id ? db.prepare(`${SQL_TURMAS} WHERE t.id = ?`).get(aluna.turma_id) : null;
  const responsavel = db.prepare('SELECT id, nome, cpf, telefone, email, criado_em FROM responsaveis WHERE id = ?').get(aluna.responsavel_id);
  const irmas = db.prepare(`
    SELECT a.id, a.nome, a.status, t.nome AS turma FROM alunas a LEFT JOIN turmas t ON t.id = a.turma_id
    WHERE a.responsavel_id = ? AND a.id != ? ORDER BY a.nome`).all(aluna.responsavel_id, aluna.id);
  const mensalidades = db.prepare('SELECT * FROM mensalidades WHERE aluna_id = ? ORDER BY competencia DESC').all(aluna.id).map(mensalidadeComStatus);
  const historico = db.prepare(`
    SELECT h.*, t.nome AS turma FROM historico_turmas h JOIN turmas t ON t.id = h.turma_id
    WHERE h.aluna_id = ? ORDER BY h.data_inicio DESC, h.id DESC`).all(aluna.id);
  const avaliacoes = db.prepare(`
    SELECT av.*, t.nome AS turma, u.nome AS professora FROM avaliacoes av
    JOIN turmas t ON t.id = av.turma_id LEFT JOIN usuarios u ON u.id = av.professora_id
    WHERE av.aluna_id = ? ORDER BY av.data DESC, av.id DESC`).all(aluna.id);
  res.json({
    aluna: { ...aluna, idade: idade(aluna.data_nascimento), cpf_formatado: formatarCpf(aluna.cpf) },
    turma: turma ? montarTurma(turma) : null,
    responsavel: { ...responsavel, telefone_formatado: formatarTelefone(responsavel.telefone), cpf_formatado: formatarCpf(responsavel.cpf) },
    irmas,
    frequencia_geral: rules.frequencia(aluna.id),
    frequencia_turma: aluna.turma_id ? rules.frequencia(aluna.id, { turmaId: aluna.turma_id, desde: aluna.data_entrada_turma }) : null,
    faltas: rules.faltasDaAluna(aluna.id, 30),
    mensalidades,
    historico,
    avaliacoes,
    evolucao: aluna.status === 'ativa' ? rules.avaliarEvolucao(aluna) : null,
  });
});

router.put('/alunas/:id', escola, (req, res) => {
  const aluna = garantirAcessoAluna(req.usuario, Number(req.params.id));
  const nome = validar.texto(req.body.nome, 'Nome da aluna', { max: 120 });
  const data_nascimento = validar.data(req.body.data_nascimento, 'Data de nascimento');
  if (data_nascimento > hoje()) throw erro('A data de nascimento não pode ser no futuro.');
  const observacoes = validar.texto(req.body.observacoes, 'Observações', { obrigatorio: false, max: 1000 });
  const turma_id = validar.inteiro(req.body.turma_id, 'Turma', { min: 1 });
  const cpfAluna = validar.cpf(req.body.cpf, 'CPF da aluna', { obrigatorio: false });
  garantirCpfLivre('alunas', cpfAluna, aluna.id);

  db.transaction(() => {
    if (turma_id !== aluna.turma_id) {
      if (aluna.status === 'ativa') rules.garantirVaga(turma_id, aluna.id);
      rules.trocarTurma(aluna.id, turma_id);
    }
    db.prepare('UPDATE alunas SET nome = ?, data_nascimento = ?, observacoes = ?, cpf = ? WHERE id = ?').run(nome, data_nascimento, observacoes || null, cpfAluna, aluna.id);
    if (req.body.responsavel) {
      const r = req.body.responsavel;
      const rnome = validar.texto(r.nome, 'Nome do responsável', { max: 120 });
      const rtel = validar.telefone(r.telefone, 'Telefone do responsável');
      const remail = validar.email(r.email, 'E-mail do responsável');
      const rcpf = validar.cpf(r.cpf, 'CPF do responsável');
      garantirCpfLivre('responsaveis', rcpf, aluna.responsavel_id);
      const outro = db.prepare('SELECT id FROM responsaveis WHERE telefone = ? AND id != ?').get(rtel, aluna.responsavel_id);
      if (outro) throw erro('Este telefone já pertence a outro responsável cadastrado.');
      db.prepare('UPDATE responsaveis SET nome = ?, cpf = ?, telefone = ?, email = ? WHERE id = ?').run(rnome, rcpf, rtel, remail, aluna.responsavel_id);
    }
  })();
  res.json({ ok: true });
});

router.post('/alunas/:id/trancar', escola, (req, res) => {
  const aluna = garantirAcessoAluna(req.usuario, Number(req.params.id));
  if (aluna.status === 'trancada') throw erro('A matrícula desta aluna já está trancada.');
  db.transaction(() => {
    db.prepare(`UPDATE alunas SET status = 'trancada' WHERE id = ?`).run(aluna.id);
    db.prepare(`UPDATE historico_turmas SET data_fim = ? WHERE aluna_id = ? AND data_fim IS NULL`).run(hoje(), aluna.id);
    // Mensalidades futuras/do mês ainda não vencidas deixam de ser cobradas.
    db.prepare(`DELETE FROM mensalidades WHERE aluna_id = ? AND status = 'aberta' AND vencimento >= ?`).run(aluna.id, hoje());
  })();
  res.json({ ok: true });
});

router.post('/alunas/:id/reativar', escola, (req, res) => {
  const aluna = garantirAcessoAluna(req.usuario, Number(req.params.id));
  if (aluna.status === 'ativa') throw erro('Esta aluna já está com a matrícula ativa.');
  const turmaId = validar.inteiro(req.body.turma_id || aluna.turma_id, 'Turma', { min: 1 });
  rules.garantirVaga(turmaId);
  db.transaction(() => {
    db.prepare(`UPDATE alunas SET status = 'ativa', turma_id = ?, data_entrada_turma = ? WHERE id = ?`).run(turmaId, hoje(), aluna.id);
    db.prepare(`INSERT INTO historico_turmas (aluna_id, turma_id, data_inicio, motivo) VALUES (?, ?, ?, 'matricula')`).run(aluna.id, turmaId, hoje());
  })();
  rules.gerarMensalidades(competenciaAtual());
  res.json({ ok: true });
});

router.post('/alunas/:id/promover', escola, (req, res) => {
  const resultado = rules.promoverAluna(Number(req.params.id));
  res.json({ ok: true, ...resultado });
});

// ------------------------------------------------------------------ Matrícula / responsáveis
// Procura responsável já cadastrado pelo CPF (preferência) ou pelo telefone.
router.get('/responsaveis', escola, (req, res) => {
  const cpf = String(req.query.cpf || '').replace(/\D/g, '');
  const telefone = String(req.query.telefone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  let r = null;
  if (cpf.length === 11) r = db.prepare('SELECT id, nome, cpf, telefone, email FROM responsaveis WHERE cpf = ?').get(cpf);
  if (!r && telefone.length >= 10) r = db.prepare('SELECT id, nome, cpf, telefone, email FROM responsaveis WHERE telefone = ?').get(telefone);
  if (!r) return res.json(null);
  // CPF de uma pessoa e telefone de outra: avisa em vez de vincular.
  if (cpf.length === 11 && r.cpf && r.cpf !== cpf) return res.json({ conflito: true, nome: r.nome });
  if (telefone.length >= 10 && r.telefone !== telefone) {
    const donoTel = db.prepare('SELECT nome FROM responsaveis WHERE telefone = ? AND id != ?').get(telefone, r.id);
    if (donoTel) return res.json({ conflito: true, nome: donoTel.nome });
  }
  const filhas = db.prepare(`SELECT a.id, a.nome, a.status, t.nome AS turma FROM alunas a LEFT JOIN turmas t ON t.id = a.turma_id WHERE a.responsavel_id = ?`).all(r.id);
  res.json({ ...r, telefone_formatado: formatarTelefone(r.telefone), cpf_formatado: formatarCpf(r.cpf), filhas });
});

router.post('/responsaveis/:id/novo-codigo', escola, (req, res) => {
  const r = db.prepare('SELECT * FROM responsaveis WHERE id = ?').get(Number(req.params.id));
  if (!r) throw erro('Responsável não encontrado.', 404);
  const codigo = rules.gerarCodigoAcesso();
  db.prepare('UPDATE responsaveis SET codigo_hash = ? WHERE id = ?').run(bcrypt.hashSync(codigo, 8), r.id);
  res.json({ codigo, telefone: formatarTelefone(r.telefone), nome: r.nome });
});

router.post('/matriculas', escola, (req, res) => {
  const a = req.body.aluna || {};
  const r = req.body.responsavel || {};
  const nome = validar.texto(a.nome, 'Nome da aluna', { max: 120 });
  const data_nascimento = validar.data(a.data_nascimento, 'Data de nascimento');
  if (data_nascimento > hoje()) throw erro('A data de nascimento não pode ser no futuro.');
  const turma_id = validar.inteiro(a.turma_id, 'Turma', { min: 1 });
  const rnome = validar.texto(r.nome, 'Nome do responsável', { max: 120 });
  const rtel = validar.telefone(r.telefone, 'Telefone do responsável');
  const remail = validar.email(r.email, 'E-mail do responsável');
  const rcpf = validar.cpf(r.cpf, 'CPF do responsável');
  const cpfAluna = validar.cpf(a.cpf, 'CPF da aluna', { obrigatorio: false });
  if (cpfAluna && cpfAluna === rcpf) throw erro('O CPF da aluna não pode ser igual ao do responsável.');
  garantirCpfLivre('alunas', cpfAluna);

  const turma = rules.garantirVaga(turma_id);
  const idadeAluna = idade(data_nascimento);
  const avisoIdade = (turma.idade_min && idadeAluna < turma.idade_min) || (turma.idade_max && idadeAluna > turma.idade_max)
    ? `Atenção: a aluna tem ${idadeAluna} anos e a turma ${turma.nome} é para ${turma.idade_min}${turma.idade_max ? ` a ${turma.idade_max}` : '+'} anos.`
    : null;

  const resultado = db.transaction(() => {
    // O responsável é identificado pelo CPF; o telefone é o login do app.
    const porCpf = db.prepare('SELECT * FROM responsaveis WHERE cpf = ?').get(rcpf);
    const porTel = db.prepare('SELECT * FROM responsaveis WHERE telefone = ?').get(rtel);
    if (porCpf && porTel && porCpf.id !== porTel.id) {
      throw erro(`Este telefone já pertence a outro responsável (${porTel.nome}). Confira o telefone ou o CPF.`);
    }
    if (!porCpf && porTel && porTel.cpf) {
      throw erro(`Este telefone já está cadastrado para ${porTel.nome}, com outro CPF. Confira os dados.`);
    }
    let responsavel = porCpf || porTel;
    if (!porCpf) garantirCpfLivre('responsaveis', rcpf, responsavel ? responsavel.id : null);
    let codigo = null;
    const existente = !!responsavel;
    if (!responsavel) {
      codigo = rules.gerarCodigoAcesso();
      const ins = db.prepare('INSERT INTO responsaveis (nome, cpf, telefone, email, codigo_hash) VALUES (?, ?, ?, ?, ?)')
        .run(rnome, rcpf, rtel, remail, bcrypt.hashSync(codigo, 8));
      responsavel = { id: ins.lastInsertRowid, nome: rnome, telefone: rtel };
    } else {
      if (!responsavel.cpf) db.prepare('UPDATE responsaveis SET cpf = ? WHERE id = ?').run(rcpf, responsavel.id);
      if (remail && !responsavel.email) db.prepare('UPDATE responsaveis SET email = ? WHERE id = ?').run(remail, responsavel.id);
    }
    const dataHoje = hoje();
    const numero = proximoNumeroMatricula(dataHoje.slice(0, 4));
    const alunaId = db.prepare(`
      INSERT INTO alunas (nome, data_nascimento, cpf, numero_matricula, responsavel_id, turma_id, data_matricula, data_entrada_turma)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(nome, data_nascimento, cpfAluna, numero, responsavel.id, turma_id, dataHoje, dataHoje).lastInsertRowid;
    db.prepare(`INSERT INTO historico_turmas (aluna_id, turma_id, data_inicio, motivo) VALUES (?, ?, ?, 'matricula')`).run(alunaId, turma_id, dataHoje);
    const irmas = db.prepare(`SELECT nome FROM alunas WHERE responsavel_id = ? AND id != ?`).all(responsavel.id, alunaId).map((x) => x.nome);
    return { aluna_id: alunaId, numero_matricula: numero, responsavel, codigo, existente, irmas };
  })();

  rules.gerarMensalidades(competenciaAtual());
  const mensalidade = db.prepare('SELECT * FROM mensalidades WHERE aluna_id = ? AND competencia = ?').get(resultado.aluna_id, competenciaAtual());

  res.status(201).json({
    aluna_id: resultado.aluna_id,
    numero_matricula: resultado.numero_matricula,
    aluna: nome,
    turma: turma.nome,
    responsavel: { id: resultado.responsavel.id, nome: resultado.responsavel.nome, telefone: formatarTelefone(resultado.responsavel.telefone) },
    responsavel_existente: resultado.existente,
    irmas: resultado.irmas,
    codigo: resultado.codigo,
    mensalidade: mensalidade ? mensalidadeComStatus(mensalidade) : null,
    aviso_idade: avisoIdade,
  });
});

// ------------------------------------------------------------------ Chamada
router.get('/chamada', equipe, (req, res) => {
  const turmaId = validar.inteiro(req.query.turma_id, 'Turma', { min: 1 });
  const data = validar.data(req.query.data, 'Data');
  const turma = garantirAcessoTurma(req.usuario, turmaId);
  const diaDeAula = rules.diasDaTurma(turma).includes(new Date(`${data}T12:00:00`).getDay());
  res.json({ turma: { id: turma.id, nome: turma.nome, dias_texto: rules.descreverDias(turma), horario_inicio: turma.horario_inicio }, data, dia_de_aula: diaDeAula, ...rules.alunasDaChamada(turmaId, data) });
});

router.post('/chamada', equipe, (req, res) => {
  const turmaId = validar.inteiro(req.body.turma_id, 'Turma', { min: 1 });
  const data = validar.data(req.body.data, 'Data');
  garantirAcessoTurma(req.usuario, turmaId);
  if (!Array.isArray(req.body.presencas) || !req.body.presencas.length) throw erro('Nenhuma aluna na chamada.');
  const presencas = req.body.presencas.map((p) => ({ aluna_id: Number(p.aluna_id), presente: !!p.presente }));
  res.json(rules.registrarChamada(turmaId, data, presencas, req.usuario.id));
});

// ------------------------------------------------------------------ Evolução e avaliações
router.get('/evolucao', equipe, (req, res) => {
  const cfg = getConfig();
  const filtros = [`a.status = 'ativa'`];
  const params = [];
  if (req.query.turma_id) {
    garantirAcessoTurma(req.usuario, Number(req.query.turma_id));
    filtros.push('a.turma_id = ?'); params.push(Number(req.query.turma_id));
  }
  if (req.usuario.perfil === 'professora') { filtros.push('t.professora_id = ?'); params.push(req.usuario.id); }
  const alunas = db.prepare(`
    SELECT a.* FROM alunas a JOIN turmas t ON t.id = a.turma_id
    WHERE ${filtros.join(' AND ')} ORDER BY t.nome, a.nome`).all(...params);
  const lista = alunas.map((a) => ({ id: a.id, nome: a.nome, idade: idade(a.data_nascimento), data_entrada_turma: a.data_entrada_turma, ...rules.avaliarEvolucao(a, cfg) }));
  lista.sort((x, y) => (y.apta - x.apta) || (y.cumpridos - x.cumpridos) || x.nome.localeCompare(y.nome));
  res.json({ config: { meses_minimos: cfg.meses_minimos, frequencia_minima: cfg.frequencia_minima, nota_minima: cfg.nota_minima }, alunas: lista });
});

router.post('/avaliacoes', equipe, (req, res) => {
  const alunaId = validar.inteiro(req.body.aluna_id, 'Aluna', { min: 1 });
  const nota = validar.inteiro(req.body.nota, 'Nota', { min: 1, max: 5 });
  const comentario = validar.texto(req.body.comentario, 'Comentário', { obrigatorio: false, max: 500 });
  const aluna = garantirAcessoAluna(req.usuario, alunaId);
  if (!aluna.turma_id || aluna.status !== 'ativa') throw erro('Só é possível avaliar alunas ativas em uma turma.');
  db.prepare('INSERT INTO avaliacoes (aluna_id, turma_id, professora_id, nota, comentario, data) VALUES (?, ?, ?, ?, ?, ?)')
    .run(aluna.id, aluna.turma_id, req.usuario.perfil === 'professora' ? req.usuario.id : null, nota, comentario || null, hoje());
  res.status(201).json({ ok: true, evolucao: rules.avaliarEvolucao(aluna) });
});

// ------------------------------------------------------------------ Financeiro
router.get('/mensalidades', escola, (req, res) => {
  const comp = req.query.competencia || competenciaAtual();
  if (!competenciaValida(comp)) throw erro('Mês inválido.');
  if (comp === competenciaAtual()) rules.gerarMensalidades(comp);
  const lista = db.prepare(`
    SELECT m.*, a.nome AS aluna, a.status AS aluna_status, t.nome AS turma, r.nome AS responsavel, r.telefone
    FROM mensalidades m JOIN alunas a ON a.id = m.aluna_id JOIN responsaveis r ON r.id = a.responsavel_id
    LEFT JOIN turmas t ON t.id = a.turma_id
    WHERE m.competencia = ? ORDER BY a.nome`).all(comp).map(mensalidadeComStatus)
    .map((m) => ({ ...m, telefone_formatado: formatarTelefone(m.telefone) }));
  const soma = (f) => lista.filter(f).reduce((s, m) => s + m.valor, 0);
  const conta = (f) => lista.filter(f).length;
  res.json({
    competencia: comp,
    competencia_nome: nomeCompetencia(comp),
    gerada: lista.length > 0,
    pode_gerar: comp <= competenciaAtual() || comp === nextComp(),
    totais: {
      previsto: soma(() => true),
      recebido: soma((m) => m.situacao === 'paga'), qtd_pagas: conta((m) => m.situacao === 'paga'),
      aberto: soma((m) => m.situacao === 'aberta'), qtd_abertas: conta((m) => m.situacao === 'aberta'),
      atrasado: soma((m) => m.situacao === 'atrasada'), qtd_atrasadas: conta((m) => m.situacao === 'atrasada'),
      descontos: lista.reduce((s, m) => s + m.desconto, 0),
    },
    mensalidades: lista,
  });
});

function nextComp() {
  const [a, m] = competenciaAtual().split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

router.post('/mensalidades/gerar', escola, (req, res) => {
  const comp = req.body.competencia;
  if (!competenciaValida(comp)) throw erro('Mês inválido.');
  if (comp > nextComp()) throw erro('Só é possível gerar mensalidades até o próximo mês.');
  res.json({ criadas: rules.gerarMensalidades(comp) });
});

router.post('/mensalidades/:id/pagar', escola, (req, res) => {
  const r = rules.confirmarPagamento(Number(req.params.id), req.body.forma);
  if (r.ja_paga) throw erro('Esta mensalidade já está paga.');
  res.json({ ok: true });
});

router.post('/mensalidades/:id/desfazer', escola, (req, res) => {
  const m = db.prepare('SELECT * FROM mensalidades WHERE id = ?').get(Number(req.params.id));
  if (!m) throw erro('Mensalidade não encontrada.', 404);
  if (m.status !== 'paga') throw erro('Esta mensalidade não está paga.');
  db.prepare(`UPDATE mensalidades SET status = 'aberta', pago_em = NULL, forma_pagamento = NULL WHERE id = ?`).run(m.id);
  db.prepare(`DELETE FROM notificacoes WHERE referencia = ?`).run(`pagamento:${m.id}`);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Mural de avisos
router.get('/avisos', equipe, (req, res) => {
  res.json(db.prepare(`
    SELECT av.*, t.nome AS turma, u.nome AS autor,
      (SELECT COUNT(*) FROM avisos_lidos l WHERE l.aviso_id = av.id) AS leituras
    FROM avisos av LEFT JOIN turmas t ON t.id = av.turma_id LEFT JOIN usuarios u ON u.id = av.autor_id
    ORDER BY av.criado_em DESC, av.id DESC`).all());
});

router.post('/avisos', escola, (req, res) => {
  const titulo = validar.texto(req.body.titulo, 'Título', { max: 120 });
  const mensagem = validar.texto(req.body.mensagem, 'Mensagem', { max: 2000 });
  const turma_id = validar.inteiro(req.body.turma_id, 'Turma', { min: 1, obrigatorio: false });
  if (turma_id && !db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(turma_id)) throw erro('Turma não encontrada.');
  const r = db.prepare(`INSERT INTO avisos (titulo, mensagem, turma_id, autor_id, criado_em) VALUES (?, ?, ?, ?, datetime('now','localtime'))`)
    .run(titulo, mensagem, turma_id, req.usuario.id);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.delete('/avisos/:id', escola, (req, res) => {
  const r = db.prepare('DELETE FROM avisos WHERE id = ?').run(Number(req.params.id));
  if (!r.changes) throw erro('Aviso não encontrado.', 404);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Configurações
router.get('/configuracoes', escola, (req, res) => res.json(getConfig()));

router.put('/configuracoes', escola, (req, res) => {
  const b = req.body;
  const valores = {
    dia_vencimento: validar.inteiro(b.dia_vencimento, 'Dia de vencimento', { min: 1, max: 28 }),
    desconto_irmas: validar.inteiro(b.desconto_irmas, 'Desconto para irmãs (%)', { min: 0, max: 100 }),
    meses_minimos: validar.inteiro(b.meses_minimos, 'Meses mínimos na turma', { min: 0, max: 60 }),
    frequencia_minima: validar.inteiro(b.frequencia_minima, 'Frequência mínima (%)', { min: 0, max: 100 }),
    nota_minima: validar.inteiro(b.nota_minima, 'Nota mínima', { min: 1, max: 5 }),
    chave_pix: validar.texto(b.chave_pix, 'Chave Pix', { max: 120 }),
  };
  db.transaction(() => { for (const [k, v] of Object.entries(valores)) setConfig(k, v); })();
  res.json(getConfig());
});

module.exports = router;
