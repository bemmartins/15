// npm run seed — apaga e recria o banco com dados fictícios de demonstração.
const bcrypt = require('bcryptjs');
const { db, criarTabelas, numerarMatriculas } = require('./db');
const { hoje, addDias, addMeses, competenciaAtual, isoLocal } = require('./utils');
const rules = require('./rules');

// Gerador pseudoaleatório com semente fixa: o seed gera sempre os mesmos dados.
let semente = 20261207;
function aleatorio() {
  semente |= 0; semente = (semente + 0x6D2B79F5) | 0;
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const sortear = (lista) => lista[Math.floor(aleatorio() * lista.length)];
function embaralhar(lista) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(aleatorio() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

// CPF fictício, mas com dígitos verificadores válidos.
function gerarCpf() {
  const n = Array.from({ length: 9 }, () => Math.floor(aleatorio() * 10));
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += n[i] * (t + 1 - i);
    n.push(((soma * 10) % 11) % 10);
  }
  return n.join('');
}

console.log('🩰 Recriando o banco da Sala de Dança Bella...');

// 1) Apaga tudo (sem apagar o arquivo, para funcionar mesmo com o servidor aberto no Windows)
db.pragma('foreign_keys = OFF');
const tabelas = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all();
db.transaction(() => { for (const t of tabelas) db.exec(`DROP TABLE IF EXISTS "${t.name}"`); })();
db.pragma('foreign_keys = ON');
criarTabelas();

const HOJE = hoje();
const SENHA = bcrypt.hashSync('bella123', 10);

db.transaction(() => {
  // 2) Usuários
  const insUsuario = db.prepare('INSERT INTO usuarios (nome, email, senha_hash, perfil, telefone) VALUES (?, ?, ?, ?, ?)');
  insUsuario.run('Bella (Direção)', 'admin@bella.com', SENHA, 'escola', '11999990000');
  const luana = insUsuario.run('Luana Ferraz', 'luana@bella.com', SENHA, 'professora', '11999991111').lastInsertRowid;
  const carla = insUsuario.run('Carla Menezes', 'carla@bella.com', SENHA, 'professora', '11999992222').lastInsertRowid;

  // 3) Turmas
  const insTurma = db.prepare(`
    INSERT INTO turmas (nome, idade_min, idade_max, dias_semana, horario_inicio, horario_fim, professora_id, vagas, mensalidade)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const T = {};
  T.baby = insTurma.run('Baby Class', 3, 5, '2,4', '09:00', '09:45', luana, 10, 16000).lastInsertRowid;
  T.inf1 = insTurma.run('Ballet Infantil I', 6, 8, '1,3', '14:00', '15:00', luana, 12, 18000).lastInsertRowid;
  T.inf2 = insTurma.run('Ballet Infantil II', 9, 11, '2,4', '15:30', '16:30', carla, 12, 19000).lastInsertRowid;
  T.inter = insTurma.run('Ballet Intermediário', 12, null, '1,3,5', '17:00', '18:30', carla, 12, 23000).lastInsertRowid;
  T.jazz = insTurma.run('Jazz Kids', 8, 12, '6', '10:00', '11:00', luana, 15, 15000).lastInsertRowid;
  const seguinte = db.prepare('UPDATE turmas SET turma_seguinte_id = ? WHERE id = ?');
  seguinte.run(T.inf1, T.baby);
  seguinte.run(T.inf2, T.inf1);
  seguinte.run(T.inter, T.inf2);

  // 4) Responsáveis (o primeiro é o login de teste do app)
  const insResp = db.prepare('INSERT INTO responsaveis (nome, cpf, telefone, email, codigo_hash) VALUES (?, ?, ?, ?, ?)');
  const resp = (nome, tel, email, codigo, cpf) =>
    insResp.run(nome, cpf || gerarCpf(), tel, email, bcrypt.hashSync(codigo || rules.gerarCodigoAcesso(), 8)).lastInsertRowid;

  const juliana = resp('Juliana Pereira Gomes', '11987654321', 'juliana.gomes@exemplo.com', '123456', '52998224725');

  // 5) Alunas
  // meses = há quantos meses está na turma atual; freq = presença desejada; nota = última avaliação (null = sem avaliação)
  const ALUNAS = [
    // Baby Class
    { nome: 'Sofia Almeida Ribeiro', idade: 5, turma: 'baby', meses: 8, freq: 0.95, nota: 5, resp: ['Patrícia Almeida Ribeiro', '11991230001'] },          // apta
    { nome: 'Valentina Rocha Lima', idade: 4, turma: 'baby', meses: 4, freq: 0.96, nota: 4, resp: ['Renata Rocha Lima', '11991230002'] },                 // quase: falta tempo
    { nome: 'Cecília Pereira Gomes', idade: 4, turma: 'baby', meses: 3, freq: 0.75, nota: null, resp: 'juliana' },                                       // irmã
    { nome: 'Maria Clara Duarte', idade: 5, turma: 'baby', meses: 5, freq: 0.88, nota: 3, resp: ['Fernanda Duarte', '11991230004'] },
    { nome: 'Lívia Moreira Campos', idade: 3, turma: 'baby', meses: 2, freq: 0.9, nota: null, resp: ['Camila Moreira Campos', '11991230005'] },
    // Ballet Infantil I
    { nome: 'Helena Costa Martins', idade: 7, turma: 'inf1', meses: 10, freq: 0.92, nota: 4, antes: 'baby', resp: ['Aline Costa Martins', '11991230006'] }, // apta
    { nome: 'Manuela Oliveira Santos', idade: 8, turma: 'inf1', meses: 9, freq: 0.78, nota: 5, resp: ['Rodrigo Oliveira Santos', '11991230007'] },      // quase: falta frequência
    { nome: 'Beatriz Nogueira Prado', idade: 7, turma: 'inf1', meses: 6, freq: 0.82, nota: 4, resp: ['Tatiane Nogueira Prado', '11991230008'] },
    { nome: 'Antonella Freitas Dias', idade: 6, turma: 'inf1', meses: 3, freq: 0.93, nota: 4, resp: ['Vanessa Freitas Dias', '11991230009'] },
    { nome: 'Lorena Teixeira Barros', idade: 8, turma: 'inf1', meses: 8, freq: 0.7, nota: 3, resp: ['Simone Teixeira Barros', '11991230010'] },
    // Ballet Infantil II
    { nome: 'Laura Fernandes Souza', idade: 10, turma: 'inf2', meses: 7, freq: 0.9, nota: 5, antes: 'inf1', resp: ['Mariana Fernandes Souza', '11991230011'] }, // apta
    { nome: 'Alice Pereira Gomes', idade: 9, turma: 'inf2', meses: 5, freq: 0.91, nota: 4, resp: 'juliana' },                                           // irmã
    { nome: 'Isadora Cardoso Vieira', idade: 11, turma: 'inf2', meses: 12, freq: 0.86, nota: 3, resp: ['Luciana Cardoso Vieira', '11991230013'] },
    { nome: 'Yasmin Araújo Mendes', idade: 10, turma: 'inf2', meses: 7, freq: 0.79, nota: 4, resp: ['Débora Araújo Mendes', '11991230014'] },
    // Ballet Intermediário
    { nome: 'Giovanna Barbosa Lopes', idade: 13, turma: 'inter', meses: 24, freq: 0.95, nota: 5, resp: ['Cristina Barbosa Lopes', '11991230015'] },
    { nome: 'Rafaela Monteiro Pires', idade: 12, turma: 'inter', meses: 14, freq: 0.84, nota: 4, resp: ['Adriana Monteiro Pires', '11991230016'] },
    // Jazz Kids
    { nome: 'Lara Cavalcanti Reis', idade: 9, turma: 'jazz', meses: 6, freq: 0.89, nota: 4, resp: ['Priscila Cavalcanti Reis', '11991230017'] },
    { nome: 'Isabela Castro Farias', idade: 10, turma: 'jazz', meses: 5, freq: 0.8, nota: null, trancada: true, resp: ['Eduardo Castro Farias', '11991230018'] },
  ];

  const insAluna = db.prepare(`
    INSERT INTO alunas (nome, data_nascimento, cpf, responsavel_id, turma_id, status, data_matricula, data_entrada_turma)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insHist = db.prepare('INSERT INTO historico_turmas (aluna_id, turma_id, data_inicio, data_fim, motivo) VALUES (?, ?, ?, ?, ?)');

  for (const a of ALUNAS) {
    const responsavelId = a.resp === 'juliana' ? juliana
      : resp(a.resp[0], a.resp[1], `${a.resp[0].split(' ')[0].toLowerCase()}@exemplo.com`);
    const nascimento = addDias(addMeses(HOJE, -12 * a.idade), -Math.floor(aleatorio() * 300) - 20);
    const entrada = addDias(addMeses(HOJE, -a.meses), -Math.floor(aleatorio() * 10));
    const matricula = a.antes ? addMeses(entrada, -9) : entrada;
    const cpfAluna = a.idade >= 8 ? gerarCpf() : null; // as maiores já têm CPF
    a.id = insAluna.run(a.nome, nascimento, cpfAluna, responsavelId, T[a.turma], a.trancada ? 'trancada' : 'ativa', matricula, entrada).lastInsertRowid;
    a.responsavel_id = responsavelId;
    a.entrada = entrada;
    if (a.antes) {
      insHist.run(a.id, T[a.antes], matricula, entrada, 'matricula');
      insHist.run(a.id, T[a.turma], entrada, null, 'promocao');
    } else {
      insHist.run(a.id, T[a.turma], matricula, a.trancada ? addDias(HOJE, -20) : null, 'matricula');
    }
  }

  numerarMatriculas();

  // 6) Aulas e chamadas dos últimos 3 meses (até ontem; a chamada de hoje fica para você testar)
  const inicio = addMeses(HOJE, -3);
  const ontem = addDias(HOJE, -1);
  const insAula = db.prepare('INSERT INTO aulas (turma_id, data, registrada_por) VALUES (?, ?, ?)');
  const insPres = db.prepare('INSERT INTO presencas (aula_id, aluna_id, presente) VALUES (?, ?, ?)');
  const turmas = db.prepare('SELECT * FROM turmas').all();
  const aulasPorTurma = {};
  for (const t of turmas) {
    aulasPorTurma[t.id] = rules.datasDeAula(t, inicio, ontem).map((d) => ({ data: d, id: insAula.run(t.id, d, t.professora_id).lastInsertRowid }));
  }
  const fimTrancada = addDias(HOJE, -20);
  for (const a of ALUNAS) {
    const aulas = aulasPorTurma[T[a.turma]].filter((x) => x.data >= a.entrada && (!a.trancada || x.data < fimTrancada));
    const nFaltas = Math.round(aulas.length * (1 - a.freq));
    const faltas = new Set(embaralhar(aulas.map((x) => x.id)).slice(0, nFaltas));
    for (const aula of aulas) insPres.run(aula.id, a.id, faltas.has(aula.id) ? 0 : 1);
    a.aulas = aulas.map((x) => ({ ...x, falta: faltas.has(x.id) }));
  }

  // 7) Avaliações da professora (há ~3 semanas)
  const insAval = db.prepare('INSERT INTO avaliacoes (aluna_id, turma_id, professora_id, nota, comentario, data) VALUES (?, ?, ?, ?, ?, ?)');
  const comentarios = {
    5: 'Excelente postura e musicalidade. Pronta para novos desafios!',
    4: 'Muito dedicada, evoluiu bastante nos pliés e no equilíbrio.',
    3: 'Está progredindo; precisa reforçar a postura e a atenção na aula.',
  };
  for (const a of ALUNAS) {
    if (a.nota == null) continue;
    const turma = turmas.find((t) => t.id === T[a.turma]);
    insAval.run(a.id, turma.id, turma.professora_id, a.nota, comentarios[a.nota] || '', addDias(HOJE, -21));
  }

  // 8) Notificações de falta dos últimos 30 dias (as mais antigas já lidas)
  for (const a of ALUNAS) {
    const turma = turmas.find((t) => t.id === T[a.turma]);
    for (const aula of a.aulas.filter((x) => x.falta && x.data >= addDias(HOJE, -30))) {
      const ref = `falta:${aula.id}:${a.id}`;
      rules.notificar(a.responsavel_id, a.id, 'falta', `Falta registrada: ${rules.primeiroNome(a.nome)}`,
        `${a.nome} não compareceu à aula de ${turma.nome} em ${aula.data.split('-').reverse().join('/')}. Se foi engano, fale com a escola.`, ref);
      if (aula.data < addDias(HOJE, -7)) db.prepare('UPDATE notificacoes SET lida = 1 WHERE referencia = ?').run(ref);
    }
  }

  // 9) Mural de avisos
  const insAviso = db.prepare('INSERT INTO avisos (titulo, mensagem, turma_id, autor_id, criado_em) VALUES (?, ?, ?, 1, ?)');
  insAviso.run('Festival de Fim de Ano 🎄',
    'Nosso festival "O Quebra-Nozes da Bella" será no dia 19/12, às 16h, no Teatro Municipal. Os figurinos serão entregues na semana do dia 14/12.',
    null, `${addDias(HOJE, -5)} 10:00:00`);
  insAviso.run('Recesso de fim de ano',
    'Não haverá aulas entre 22/12 e 11/01. As aulas voltam normalmente no dia 12/01. Boas festas!',
    null, `${addDias(HOJE, -2)} 09:30:00`);
  insAviso.run('Baby Class: tragam a sapatilha cor-de-rosa',
    'Na próxima aula vamos ensaiar a coreografia do festival. Lembrem de trazer a sapatilha e o cabelo preso em coque. 🩰',
    T.baby, `${addDias(HOJE, -1)} 18:00:00`);
})();

// 10) Mensalidades dos últimos 3 meses (geradas pela regra oficial, com desconto de irmãs)
const comp0 = competenciaAtual();
const comp1 = addMeses(`${comp0}-01`, -1).slice(0, 7);
const comp2 = addMeses(`${comp0}-01`, -2).slice(0, 7);
// A aluna trancada ainda estava ativa nos meses anteriores
const trancada = db.prepare(`SELECT id FROM alunas WHERE status = 'trancada'`).get();
db.prepare(`UPDATE alunas SET status = 'ativa' WHERE id = ?`).run(trancada.id);
rules.gerarMensalidades(comp2);
rules.gerarMensalidades(comp1);
db.prepare(`UPDATE alunas SET status = 'trancada' WHERE id = ?`).run(trancada.id);
rules.gerarMensalidades(comp0);

const formas = ['pix', 'pix', 'pix', 'dinheiro', 'cartao'];
const pagar = db.prepare(`UPDATE mensalidades SET status = 'paga', forma_pagamento = ?, pago_em = ? WHERE id = ?`);
const atrasadasMes2 = new Set(['Lorena Teixeira Barros']);
const atrasadasMes1 = new Set(['Lorena Teixeira Barros', 'Yasmin Araújo Mendes', 'Isabela Castro Farias']);
const pagasCedoMes0 = new Set(['Giovanna Barbosa Lopes', 'Helena Costa Martins', 'Laura Fernandes Souza']);

db.transaction(() => {
  const todas = db.prepare(`SELECT m.*, a.nome FROM mensalidades m JOIN alunas a ON a.id = m.aluna_id`).all();
  for (const m of todas) {
    let paga = false;
    if (m.competencia === comp2) paga = !atrasadasMes2.has(m.nome);
    else if (m.competencia === comp1) paga = !atrasadasMes1.has(m.nome);
    else paga = pagasCedoMes0.has(m.nome);
    if (!paga) continue;
    const dia = Math.min(3 + Math.floor(aleatorio() * 8), 28);
    let dataPg = `${m.competencia}-${String(dia).padStart(2, '0')}`;
    if (dataPg > HOJE) dataPg = HOJE;
    pagar.run(sortear(formas), `${dataPg} ${String(9 + Math.floor(aleatorio() * 9)).padStart(2, '0')}:${String(Math.floor(aleatorio() * 60)).padStart(2, '0')}:00`, m.id);
  }
})();

// Resumo
const cfg = require('./db').getConfig();
const ativas = db.prepare(`SELECT * FROM alunas WHERE status = 'ativa'`).all();
const aptas = ativas.filter((a) => rules.avaliarEvolucao(a, cfg).apta).map((a) => a.nome);
const quase = ativas.filter((a) => { const e = rules.avaliarEvolucao(a, cfg); return !e.apta && e.cumpridos === 2 && e.turma_seguinte; }).map((a) => a.nome);

console.log(`✔ ${db.prepare('SELECT COUNT(*) n FROM turmas').get().n} turmas, ${db.prepare('SELECT COUNT(*) n FROM alunas').get().n} alunas, ${db.prepare('SELECT COUNT(*) n FROM aulas').get().n} aulas, ${db.prepare('SELECT COUNT(*) n FROM mensalidades').get().n} mensalidades`);
console.log(`✔ Aptas a subir: ${aptas.join(', ')}`);
console.log(`✔ Quase lá (2 de 3 critérios): ${quase.join(', ')}`);
console.log(`
Logins de teste:
  Escola ........ admin@bella.com / bella123
  Professora .... luana@bella.com / bella123  (também carla@bella.com)
  App dos pais .. telefone (11) 98765-4321 / código 123456  (Juliana, CPF 529.982.247-25, mãe da Alice e da Cecília)
Data de referência: ${isoLocal(new Date()).split('-').reverse().join('/')}
`);
