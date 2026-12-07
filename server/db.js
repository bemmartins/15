// Conexão com o SQLite e criação das tabelas.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const PASTA_DADOS = path.join(__dirname, '..', 'data');
const ARQUIVO_BANCO = process.env.DB_FILE || path.join(PASTA_DADOS, 'bella.db');

fs.mkdirSync(path.dirname(ARQUIVO_BANCO), { recursive: true });

const db = new Database(ARQUIVO_BANCO);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const CONFIG_PADRAO = {
  dia_vencimento: '10',
  desconto_irmas: '10', // % a partir da segunda filha
  meses_minimos: '6',
  frequencia_minima: '85',
  nota_minima: '4',
  chave_pix: 'pix@salabella.com.br',
  nome_escola: 'Sala de Dança Bella',
};

function criarTabelas() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS configuracoes (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      senha_hash TEXT NOT NULL,
      perfil TEXT NOT NULL CHECK (perfil IN ('escola','professora')),
      telefone TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS turmas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      idade_min INTEGER,
      idade_max INTEGER,
      dias_semana TEXT NOT NULL,          -- ex.: "2,4" (0=domingo ... 6=sábado)
      horario_inicio TEXT NOT NULL,       -- "HH:MM"
      horario_fim TEXT NOT NULL,
      professora_id INTEGER REFERENCES usuarios(id),
      vagas INTEGER NOT NULL DEFAULT 12,
      mensalidade INTEGER NOT NULL,       -- em centavos
      turma_seguinte_id INTEGER REFERENCES turmas(id),
      ativa INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS responsaveis (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      telefone TEXT NOT NULL UNIQUE,      -- só dígitos, com DDD
      email TEXT,
      codigo_hash TEXT NOT NULL,          -- código de acesso ao app (bcrypt)
      criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS alunas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      data_nascimento TEXT NOT NULL,
      responsavel_id INTEGER NOT NULL REFERENCES responsaveis(id),
      turma_id INTEGER REFERENCES turmas(id),
      status TEXT NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','trancada')),
      data_matricula TEXT NOT NULL,
      data_entrada_turma TEXT NOT NULL,
      observacoes TEXT
    );

    CREATE TABLE IF NOT EXISTS historico_turmas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      aluna_id INTEGER NOT NULL REFERENCES alunas(id) ON DELETE CASCADE,
      turma_id INTEGER NOT NULL REFERENCES turmas(id),
      data_inicio TEXT NOT NULL,
      data_fim TEXT,
      motivo TEXT NOT NULL                -- matricula | promocao | troca
    );

    CREATE TABLE IF NOT EXISTS aulas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      turma_id INTEGER NOT NULL REFERENCES turmas(id),
      data TEXT NOT NULL,
      registrada_por INTEGER REFERENCES usuarios(id),
      UNIQUE (turma_id, data)
    );

    CREATE TABLE IF NOT EXISTS presencas (
      aula_id INTEGER NOT NULL REFERENCES aulas(id) ON DELETE CASCADE,
      aluna_id INTEGER NOT NULL REFERENCES alunas(id) ON DELETE CASCADE,
      presente INTEGER NOT NULL,
      PRIMARY KEY (aula_id, aluna_id)
    );

    CREATE TABLE IF NOT EXISTS avaliacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      aluna_id INTEGER NOT NULL REFERENCES alunas(id) ON DELETE CASCADE,
      turma_id INTEGER NOT NULL REFERENCES turmas(id),
      professora_id INTEGER REFERENCES usuarios(id),
      nota INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
      comentario TEXT,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mensalidades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      aluna_id INTEGER NOT NULL REFERENCES alunas(id) ON DELETE CASCADE,
      competencia TEXT NOT NULL,          -- "AAAA-MM"
      valor_original INTEGER NOT NULL,    -- centavos
      desconto INTEGER NOT NULL DEFAULT 0,
      valor INTEGER NOT NULL,
      vencimento TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','paga')),
      pago_em TEXT,
      forma_pagamento TEXT CHECK (forma_pagamento IN ('pix','dinheiro','cartao')),
      UNIQUE (aluna_id, competencia)
    );

    CREATE TABLE IF NOT EXISTS cobrancas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mensalidade_id INTEGER NOT NULL REFERENCES mensalidades(id) ON DELETE CASCADE,
      provedor TEXT NOT NULL,             -- demo | mercadopago | asaas
      txid TEXT NOT NULL UNIQUE,
      copia_cola TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente', -- pendente | paga | cancelada
      criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      pago_em TEXT
    );

    CREATE TABLE IF NOT EXISTS notificacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      responsavel_id INTEGER NOT NULL REFERENCES responsaveis(id) ON DELETE CASCADE,
      aluna_id INTEGER REFERENCES alunas(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL,                 -- falta | promocao | pagamento
      titulo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      referencia TEXT,                    -- ex.: "presenca:12:5" para evitar duplicadas
      lida INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS avisos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      turma_id INTEGER REFERENCES turmas(id) ON DELETE CASCADE, -- NULL = escola toda
      autor_id INTEGER REFERENCES usuarios(id),
      criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS avisos_lidos (
      aviso_id INTEGER NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
      responsavel_id INTEGER NOT NULL REFERENCES responsaveis(id) ON DELETE CASCADE,
      PRIMARY KEY (aviso_id, responsavel_id)
    );

    CREATE INDEX IF NOT EXISTS idx_alunas_turma ON alunas(turma_id);
    CREATE INDEX IF NOT EXISTS idx_alunas_resp ON alunas(responsavel_id);
    CREATE INDEX IF NOT EXISTS idx_presencas_aluna ON presencas(aluna_id);
    CREATE INDEX IF NOT EXISTS idx_mens_comp ON mensalidades(competencia);
    CREATE INDEX IF NOT EXISTS idx_notif_resp ON notificacoes(responsavel_id);
  `);

  migrar();

  const inserir = db.prepare('INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, ?)');
  for (const [chave, valor] of Object.entries(CONFIG_PADRAO)) inserir.run(chave, valor);
}

// Migrações idempotentes: rodam em bancos antigos sem perder dados.
function temColuna(tabela, coluna) {
  return db.prepare(`PRAGMA table_info(${tabela})`).all().some((c) => c.name === coluna);
}

function migrar() {
  // dez/2026: CPF (responsável e aluna) e número de matrícula único
  if (!temColuna('responsaveis', 'cpf')) db.exec('ALTER TABLE responsaveis ADD COLUMN cpf TEXT');
  if (!temColuna('alunas', 'cpf')) db.exec('ALTER TABLE alunas ADD COLUMN cpf TEXT');
  if (!temColuna('alunas', 'numero_matricula')) db.exec('ALTER TABLE alunas ADD COLUMN numero_matricula TEXT');
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS ux_responsaveis_cpf ON responsaveis(cpf);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_alunas_cpf ON alunas(cpf);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_alunas_matricula ON alunas(numero_matricula);
  `);
  numerarMatriculas();
}

// Alunas sem número recebem um, na ordem da matrícula.
function numerarMatriculas() {
  const semNumero = db.prepare('SELECT id, data_matricula FROM alunas WHERE numero_matricula IS NULL ORDER BY data_matricula, id').all();
  for (const a of semNumero) {
    db.prepare('UPDATE alunas SET numero_matricula = ? WHERE id = ?').run(proximoNumeroMatricula(a.data_matricula.slice(0, 4)), a.id);
  }
}

// Número de matrícula no formato AAAA-NNNN (sequencial por ano).
function proximoNumeroMatricula(ano) {
  const ultimo = db.prepare(`SELECT numero_matricula n FROM alunas WHERE numero_matricula LIKE ? ORDER BY numero_matricula DESC LIMIT 1`).get(`${ano}-%`);
  const seq = ultimo ? Number(ultimo.n.split('-')[1]) + 1 : 1;
  return `${ano}-${String(seq).padStart(4, '0')}`;
}

criarTabelas();

function getConfig() {
  const linhas = db.prepare('SELECT chave, valor FROM configuracoes').all();
  const cfg = { ...CONFIG_PADRAO };
  for (const l of linhas) cfg[l.chave] = l.valor;
  return {
    dia_vencimento: Number(cfg.dia_vencimento),
    desconto_irmas: Number(cfg.desconto_irmas),
    meses_minimos: Number(cfg.meses_minimos),
    frequencia_minima: Number(cfg.frequencia_minima),
    nota_minima: Number(cfg.nota_minima),
    chave_pix: cfg.chave_pix,
    nome_escola: cfg.nome_escola,
  };
}

function setConfig(chave, valor) {
  db.prepare('INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor')
    .run(chave, String(valor));
}

module.exports = { db, getConfig, setConfig, criarTabelas, proximoNumeroMatricula, numerarMatriculas, ARQUIVO_BANCO };
