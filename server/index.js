// Servidor da Sala de Dança Bella.
const path = require('path');
const os = require('os');
const express = require('express');
require('./db');
const rules = require('./rules');
const pagamentos = require('./services/pagamentos');
const { competenciaAtual } = require('./utils');

const app = express();
const PORTA = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');

app.disable('x-powered-by');

// Sistema privado: buscadores não indexam nada e não há página pública.
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
app.use(express.json({ limit: '200kb' }));

// CORS: o app dos pais (repositório bella-app-pais) roda no celular com origem própria
// e chama esta API. Origens extras podem ser liberadas em CORS_ORIGENS (separadas por vírgula).
const ORIGENS_APP = new Set([
  'capacitor://localhost', // iOS
  'https://localhost', // Android
  'http://localhost',
  ...String(process.env.CORS_ORIGENS || '').split(',').map((o) => o.trim()).filter(Boolean),
]);
app.use('/api', (req, res, next) => {
  const origem = req.headers.origin;
  const permitida = origem && (ORIGENS_APP.has(origem) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origem));
  if (permitida) {
    res.setHeader('Access-Control-Allow-Origin', origem);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(permitida ? 204 : 403);
  next();
});

// ---------------- API
app.get('/api/saude', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/app', require('./routes/app'));
app.post('/api/webhooks/pagamentos/:provedor', (req, res) => {
  // O modo demo não aceita chamadas externas: a simulação passa pelo app, com login.
  if (req.params.provedor === 'demo') return res.status(404).json({ erro: 'Rota não encontrada.' });
  res.json(pagamentos.processarWebhook(req.params.provedor, req.body, req.headers));
});
app.use('/api', require('./routes/escola'));
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// ---------------- Páginas
app.use('/assets', express.static(path.join(PUBLIC, 'assets'), { maxAge: '7d' }));
app.use('/css', express.static(path.join(PUBLIC, 'css')));
app.use('/js', express.static(path.join(PUBLIC, 'js')));
app.use('/escola', express.static(path.join(PUBLIC, 'escola')));
app.use('/app', express.static(path.join(PUBLIC, 'app'), {
  setHeaders(res, arquivo) {
    if (arquivo.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/app/');
    }
  },
}));
app.get('/', (req, res) => res.redirect('/escola/'));

// ---------------- Erros (mensagens amigáveis em português)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.amigavel) return res.status(err.status || 400).json({ erro: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'Os dados enviados estão em um formato inválido.' });
  if (String(err.code || '').startsWith('SQLITE_CONSTRAINT')) {
    return res.status(400).json({ erro: 'Não foi possível salvar: os dados conflitam com um registro existente.' });
  }
  console.error(err);
  res.status(500).json({ erro: 'Ops! Algo deu errado do nosso lado. Tente novamente em instantes.' });
});

// Gera as mensalidades do mês ao iniciar e confere a cada hora (vira o mês sozinho).
function gerarMesAtual() {
  try {
    const n = rules.gerarMensalidades(competenciaAtual());
    if (n) console.log(`💰 ${n} mensalidade(s) de ${competenciaAtual()} gerada(s).`);
  } catch (e) { console.error('Erro ao gerar mensalidades:', e.message); }
}

function enderecosNaRede() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

// Produção sem dados de demonstração: se o banco não tem nenhuma conta, cria a da escola
// a partir de ADMIN_NOME / ADMIN_EMAIL / ADMIN_SENHA (útil em hospedagens sem terminal).
function contaInicial() {
  const { db } = require('./db');
  if (db.prepare('SELECT COUNT(*) n FROM usuarios').get().n) {
    if (process.env.NODE_ENV === 'production') {
      const bcrypt = require('bcryptjs');
      const fracas = db.prepare('SELECT email, senha_hash FROM usuarios WHERE ativo = 1').all()
        .filter((u) => bcrypt.compareSync('bella123', u.senha_hash));
      if (fracas.length) console.warn(`⚠ Contas com a senha de teste "bella123": ${fracas.map((u) => u.email).join(', ')}. Troque ou desative antes de usar de verdade.`);
    }
    return;
  }
  const { ADMIN_NOME, ADMIN_EMAIL, ADMIN_SENHA } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_SENHA) {
    console.warn('⚠ Nenhuma conta cadastrada. Rode: npm run criar-admin -- "Nome" email senha');
    return;
  }
  const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'criar-admin.js'), ADMIN_NOME || 'Escola', ADMIN_EMAIL, ADMIN_SENHA], { stdio: 'inherit' });
  if (r.status) console.warn('⚠ Não foi possível criar a conta inicial com as variáveis ADMIN_*.');
}

if (require.main === module) {
  contaInicial();
  gerarMesAtual();
  setInterval(gerarMesAtual, 60 * 60 * 1000).unref();
  app.listen(PORTA, '0.0.0.0', () => {
    console.log('\n🩰 Sala de Dança Bella no ar!\n');
    console.log(`   Sistema da escola:  http://localhost:${PORTA}/escola`);
    console.log(`   App dos pais:       http://localhost:${PORTA}/app`);
    for (const ip of enderecosNaRede()) console.log(`   No celular (Wi-Fi): http://${ip}:${PORTA}/app`);
    console.log(`   Pagamentos: modo ${pagamentos.PROVEDOR}\n`);
  });
}

module.exports = app;
