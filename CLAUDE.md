# Sala de Dança Bella: contexto do projeto

Sistema de uma escola de ballet: gestão da escola (web) e API. A dona continua o projeto com o Claude em várias sessões; leia isto antes de mudar algo.

**O app dos pais é um produto separado**, no repositório `bemmartins/bella-app-pais` (Capacitor, para Google Play e App Store). Ele consome a API deste servidor (`/api/auth/responsavel` e `/api/app/*`). O servidor libera CORS para as origens do app (`capacitor://localhost`, `https://localhost`, `http://localhost:*`, mais `CORS_ORIGENS`). A versão web em `public/app` (`/app`) é **temporária**, só até o app estar nas lojas: mudanças de tela do app vão no outro repositório. Ao mexer na API `/api/app/*`, mantenha compatibilidade com o app publicado.

## Stack
- Node.js 20+ e Express 5, banco SQLite com `better-sqlite3` (síncrono). Arquivo em `data/bella.db`.
- Login: senhas com `bcryptjs`, sessão com JWT (`Authorization: Bearer`). Escola/professora: 12 h. Responsável: 90 dias.
- Front-end em HTML, CSS e JS puro (ES modules, sem build). A escola é uma SPA com hash (`#/alunas/12`). O app usa hash por aba (`#inicio`).
- `npm run dev` = `node --watch server/index.js`. `npm run seed` recria o banco. `npm run icones` gera os ícones do PWA a partir do logo (usa `jimp`).
- QR Code do Pix: pacote `qrcode`.

## Convenções
- Código, mensagens e interface em **português do Brasil**.
- Dinheiro sempre em **centavos (inteiro)** no banco e na API; formata como R$ só na tela (`reais()` em `public/js/comum.js`).
- Datas guardadas em ISO `AAAA-MM-DD` (fuso local do servidor); mostradas como dd/mm/aaaa. Competência da mensalidade = `AAAA-MM`.
- Telefone guardado só com dígitos (DDD + número, 10 ou 11 dígitos).
- Erros: lance `erro('mensagem amigável', status)` de `server/utils.js`. O handler em `server/index.js` devolve `{ erro }`. Valide tudo no servidor com `validar.*`.
- Regras de negócio ficam em `server/rules.js`; as rotas só validam e chamam.
- Permissões: `exigir('escola')`, `exigir('escola','professora')` ou `exigir('responsavel')` + `server/permissoes.js`.
- Front: nunca interpolar texto do usuário sem `esc()`. Modais e confirmações via `modal()`/`confirmar()` de `comum.js`. Botões com verbo ("Salvar turma", não "OK").

## Identidade visual
- Rosa claro `#FFDCF1` (fundos/áreas suaves), rosa médio `#FF7DBC` (destaques), pink `#F954A4` (cor principal, botões, ícones). Texto vinho (`--texto: #4A1832`), nunca preto puro.
- Títulos: "Bright Sunshine" (`@font-face` em `public/css/tema.css`, arquivo em `public/assets/fonts/BrightSunshine.*`), com "Yellowtail" (Google Fonts) como alternativa. Textos: Poppins.
- Logo em `public/assets/logo.jpg` (o atual é **provisório**; o real vai na raiz como `logo.jpg` e depois `npm run icones`).
- Visual delicado: cantos arredondados, muito branco e rosa claro, sombras suaves. Tudo precisa funcionar a partir de 375 px de largura.
- As variáveis CSS estão em `public/css/tema.css` (compartilhado). Estilos específicos: `public/escola/escola.css` e `public/app/app.css`.

## Sistema privado
- Sem página pública e sem autocadastro: `/` redireciona para `/escola/` (login). Cabeçalho `X-Robots-Tag: noindex` em tudo e `/robots.txt` com `Disallow: /`. Não crie páginas públicas nem rotas abertas sem a dona pedir.
- Contas da equipe só pela escola: `Configurações → Equipe` (`/api/usuarios`: criar, redefinir senha, ativar/desativar; não desativa a si mesma nem a última conta escola). Conta desativada perde o acesso na hora (`exigir()` confere `ativo` a cada requisição).
- Cada um troca a própria senha em "Minha conta" (`PUT /api/auth/senha`). Regra de senha: `validarSenhaNova()` em `routes/auth.js` (8+, letras e números).
- Produção: **não rodar o seed** (senhas `bella123`). Conta inicial com `npm run criar-admin -- "Nome" email senha` ou pelas variáveis `ADMIN_NOME/ADMIN_EMAIL/ADMIN_SENHA` (só se o banco não tiver contas). Saúde: `GET /api/saude`.

## Perfis
1. **escola**: acesso total.
2. **professora**: Chamada e Evolução (avaliar) só das turmas dela. Não promove, não vê financeiro.
3. **responsavel**: entra no app com telefone + código de 6 dígitos (gerado na matrícula, guardado com hash; a secretaria pode gerar outro na ficha). Vê só as filhas dele.

## Regras de negócio (server/rules.js)
- **Identificação (feito em dez/2026, a pedido da dona):** cada aluna tem `numero_matricula` único no formato `AAAA-NNNN` (sequencial por ano, gerado por `proximoNumeroMatricula()` em `db.js`). CPF do **responsável é obrigatório**, o da **aluna é opcional**. O CPF é único por pessoa, entre alunas e responsáveis (`garantirCpfLivre()` em `routes/escola.js`), e os dígitos verificadores são conferidos (`validar.cpf`). A chave primária continua sendo o `id` interno (criança pode não ter CPF, e CPF digitado errado precisa ser corrigível). O login do app continua por telefone + código.
- **Matrícula:** o responsável é encontrado pelo CPF (ou pelo telefone, se o cadastro antigo não tiver CPF). Se o CPF é de uma pessoa e o telefone é de outra, a matrícula é recusada com aviso. Se o responsável já existe, a nova aluna é vinculada a ele (irmãs) e o código não muda. Se não existe, cria o responsável e devolve o código (só aparece uma vez). Verifica vagas e avisa se a idade está fora da faixa da turma.
- **Chamada:** todas começam presentes. Cada falta gera uma notificação (`tipo='falta'`, `referencia='falta:{aula}:{aluna}'`, sem duplicar). Corrigir para presente apaga a notificação ainda não lida. Não aceita data futura.
- **Mensalidades:** geradas automaticamente para cada aluna ativa (ao iniciar o servidor, a cada hora, e ao abrir o financeiro/app). Vencimento no dia configurado (padrão 10). Status guardado: `aberta`/`paga`; `atrasada` é calculado (aberta e vencimento < hoje). Desconto de irmãs (padrão 10%) da 2ª filha em diante, por ordem de matrícula. Mudanças de configuração valem só para mensalidades geradas depois. Trancar matrícula apaga as mensalidades em aberto ainda não vencidas.
- **Evolução:** apta quando cumpre os 3 critérios: meses na turma atual ≥ `meses_minimos` (6), frequência na turma atual desde a entrada ≥ `frequencia_minima` (85%), última avaliação da professora na turma atual ≥ `nota_minima` (4, escala 1 a 5). E a turma precisa ter `turma_seguinte_id`. A promoção é sempre manual (só perfil escola): muda a turma, zera a data de entrada, grava em `historico_turmas` e notifica o responsável.
- **Avisos:** mural para a escola toda (`turma_id NULL`) ou uma turma. Leitura por responsável em `avisos_lidos`.
- **Pagamentos:** `server/services/pagamentos.js`. Modo `demo` gera BR Code de demonstração e o app tem "Simular pagamento". Confirmação passa sempre por `rules.confirmarPagamento()`, que marca a mensalidade como paga e notifica.

## Banco (tabelas)
`configuracoes`, `usuarios` (escola/professora), `turmas`, `responsaveis` (com `cpf` único), `alunas` (com `numero_matricula` e `cpf` únicos), `historico_turmas`, `aulas`, `presencas`, `avaliacoes`, `mensalidades`, `cobrancas`, `notificacoes`, `avisos`, `avisos_lidos`. O schema fica em `server/db.js` (`CREATE TABLE IF NOT EXISTS`). Migrações: função `migrar()` em `db.js`, com `ALTER TABLE`/`CREATE UNIQUE INDEX` idempotentes (roda em todo start). Novas mudanças de tabela entram ali.

## Testes manuais rápidos
Depois de `npm run seed`: escola `admin@bella.com`/`bella123`, professora `luana@bella.com`/`bella123`, app `(11) 98765-4321`/`123456` (Juliana, CPF 529.982.247-25). Fluxos principais: matrícula (gera código) → chamada de hoje com falta → falta aparece em Avisos no app → Pagar com Pix → Simular → financeiro mostra paga → Evolução → Promover Sofia/Helena/Laura.

## Próximos passos
1. **Pagamento real com webhook:** escolher Mercado Pago ou Asaas. Implementar `criarCobranca()` e `interpretarWebhook()` do provedor em `services/pagamentos.js` (os TODOs mostram os endpoints), definir `PAGAMENTOS_PROVEDOR` e o token por variável de ambiente, cadastrar o webhook `POST /api/webhooks/pagamentos/{provedor}` e validar a assinatura. Desligar a simulação em produção.
2. **Notificação push no app das lojas:** Firebase Cloud Messaging (Android) e APNs (iOS) via `@capacitor/push-notifications` no `bella-app-pais`; aqui, tabela de tokens dos aparelhos e envio em `rules.notificar()`.
3. **Remover `public/app`** quando o app estiver publicado nas lojas.
4. **Deploy com HTTPS** (requisito para o PWA completo e o push): por exemplo Railway, Render ou uma VPS com Caddy. Disco persistente para `data/bella.db`, `JWT_SECRET` definido, backup diário do banco, domínio próprio (Custom Domains + CNAME), sem seed (usar `criar-admin`), `NODE_ENV=production`.
5. Trocar as turmas de exemplo pelas reais (tela Turmas) e colocar o logo e a fonte verdadeiros.
6. Ideias: cobrança por WhatsApp das atrasadas, relatórios em PDF, recuperar senha por e-mail.
