# 🩰 Sala de Dança Bella

Sistema completo da escola de ballet **Sala de Dança Bella**:

- **Sistema da escola** (`/escola`): visão geral, alunas, matrícula, turmas, chamada, financeiro, evolução de turma, mural de avisos e configurações.
- **App dos pais**: aplicativo separado para Google Play e App Store, no repositório [`bemmartins/bella-app-pais`](https://github.com/bemmartins/bella-app-pais). Enquanto ele não está nas lojas, uma versão web fica disponível em `/app` para testes.
- **API REST** (`/api`) em Node.js + Express com banco SQLite.

Tudo em JavaScript, interface em português, valores em R$ e datas em dd/mm/aaaa.

---

## Instalar e rodar no Windows

1. **Instale o Node.js** (versão 20 ou mais nova, a "LTS"): https://nodejs.org. Siga o instalador e deixe as opções padrão marcadas.
2. **Abra a pasta do projeto no terminal**: no Explorador de Arquivos, abra a pasta, clique na barra de endereço, digite `cmd` e aperte Enter.
3. **Instale as dependências** (só na primeira vez):
   ```bash
   npm install
   ```
4. **Crie o banco com os dados de demonstração**:
   ```bash
   npm run seed
   ```
5. **Rode o sistema**:
   ```bash
   npm run dev
   ```
   O terminal mostra os endereços. No computador, abra:
   - Sistema da escola: http://localhost:3000/escola
   - App dos pais: http://localhost:3000/app

O `npm run dev` reinicia o servidor sozinho quando você altera um arquivo do servidor. Para parar, aperte `Ctrl + C` no terminal.

> Se o `npm install` der erro no `better-sqlite3`, confira se está usando o Node LTS (20 ou 22). Versões muito novas às vezes ainda não têm o pacote pronto para Windows.

---

## Abrir o app no celular (mesma rede Wi-Fi)

1. O computador e o celular precisam estar **no mesmo Wi-Fi**.
2. Rode `npm run dev`. O terminal mostra uma linha assim:
   ```
   No celular (Wi-Fi): http://192.168.0.15:3000/app
   ```
   (Para descobrir o IP de outro jeito: rode `ipconfig` e procure "Endereço IPv4".)
3. Digite esse endereço no navegador do celular.
4. Na primeira vez, o Windows pode perguntar se o Node.js pode usar a rede: marque **Redes privadas** e clique em **Permitir**. Se o celular não abrir a página, libere a porta 3000 no Firewall do Windows (Painel de Controle → Firewall do Windows → Configurações avançadas → Regras de entrada → Nova regra → Porta → TCP 3000).
5. **Instalar como app**:
   - **Android (Chrome):** menu ⋮ → "Adicionar à tela inicial" / "Instalar app".
   - **iPhone (Safari):** botão Compartilhar → "Adicionar à Tela de Início".

> O botão "Instalar" automático do Chrome e o service worker completo só funcionam em `localhost` ou com **HTTPS**. Pelo IP da rede o app abre normalmente e pode ser adicionado à tela inicial. Com o sistema publicado com HTTPS (ver "Próximos passos" no CLAUDE.md), ele vira um PWA completo.

---

## Testar no celular sem computador (Render, grátis)

1. Crie uma conta em https://render.com, entrando com o GitHub.
2. Abra https://render.com/deploy?repo=https://github.com/bemmartins/15 e clique em **Deploy Blueprint**. O arquivo `render.yaml` já tem toda a configuração.
3. Espere uns 3 minutos e abra o endereço que o Render mostrar (algo como `https://sala-danca-bella.onrender.com/app`).

No plano gratuito, o serviço "dorme" depois de 15 minutos sem uso. A primeira abertura depois disso leva uns 50 segundos, e **os dados voltam ao seed** a cada reinício. Serve para testar; para usar de verdade, veja "Deploy com HTTPS" no CLAUDE.md.

---

## Sistema privado (uso real)

O sistema é fechado: **não tem página pública nem cadastro aberto**. O endereço `/` leva direto ao login, os buscadores (Google etc.) são instruídos a não indexar nada, e só entra quem tem uma conta criada pela escola.

- **Contas da equipe:** em **Configurações → Equipe** a escola cria contas (Escola = acesso total, ou Professora), redefine senhas e **desativa** quem sair. A conta desativada perde o acesso na hora.
- **Responsáveis:** só entram no app com o telefone + código gerado na matrícula.
- **Trocar a própria senha:** menu **Minha conta**. Senhas precisam de 8+ caracteres, com letras e números.

### Começar sem os dados de demonstração

Os logins `bella123` abaixo existem **só no seed de teste**. Para usar de verdade, **não rode o seed**; crie a conta da escola:

```bash
npm run criar-admin -- "Direção Bella" direcao@seudominio.com.br SuaSenhaForte123
```

(O mesmo comando com um e-mail que já existe redefine a senha: serve para recuperar o acesso.) Em hospedagens sem terminal, defina as variáveis `ADMIN_NOME`, `ADMIN_EMAIL` e `ADMIN_SENHA`: se o banco não tiver nenhuma conta, o servidor cria essa ao iniciar. Com `NODE_ENV=production`, o servidor avisa no log se alguma conta ainda usa a senha de teste.

### Domínio próprio

No Render: serviço → **Settings → Custom Domains → Add**, digite o domínio (ex.: `sistema.salabella.com.br`) e crie no seu registrador (Registro.br, por exemplo) o registro **CNAME** que o Render mostrar. O HTTPS é automático. Depois, troque o endereço da API em `www/js/config.js` do app dos pais.

> Para uso real no Render é preciso um plano pago com **disco persistente** (o grátis apaga o banco a cada reinício) e tirar o `npm run seed` do `buildCommand` do `render.yaml`.

---

## Logins de teste (dados do `npm run seed`)

| Perfil | Onde entrar | Login | Senha / código |
|---|---|---|---|
| Escola (acesso total) | `/escola` | `admin@bella.com` | `bella123` |
| Professora Luana (Baby Class, Infantil I, Jazz Kids) | `/escola` | `luana@bella.com` | `bella123` |
| Professora Carla (Infantil II, Intermediário) | `/escola` | `carla@bella.com` | `bella123` |
| Responsável Juliana (mãe da Alice e da Cecília, CPF 529.982.247-25) | `/app` | telefone `(11) 98765-4321` | código `123456` |

Os outros responsáveis do seed têm códigos aleatórios. Para entrar com um deles, abra a ficha da aluna no sistema da escola e clique em **Gerar novo código do app**.

### Matrícula, CPF e número de matrícula

- Toda aluna recebe um **número de matrícula único** (ex.: `2026-0014`), que aparece na ficha, na lista e na busca.
- O **CPF do responsável é obrigatório** e o **da aluna é opcional**. O sistema confere se o CPF é válido e não deixa cadastrar o mesmo CPF duas vezes.
- Ao digitar o CPF de um responsável já cadastrado, o sistema encontra o responsável e vincula a nova filha a ele (irmãs).

### O que vem no seed

- 5 turmas: Baby Class (3 a 5), Ballet Infantil I (6 a 8), Ballet Infantil II (9 a 11), Ballet Intermediário (12+) e Jazz Kids (8 a 12). Evolução: Baby → Infantil I → Infantil II → Intermediário.
- 2 professoras e 18 alunas (uma trancada), incluindo as irmãs Alice e Cecília.
- 3 meses de aulas com chamadas. A chamada de **hoje** fica em aberto para você testar.
- Mensalidades dos últimos 3 meses: a maioria paga, algumas atrasadas, o mês atual em aberto.
- **Aptas a subir:** Sofia, Helena e Laura. **Quase lá:** Valentina (falta tempo), Manuela (falta frequência) e outras.

`npm run seed` **apaga tudo** e recria os dados de demonstração. Não rode depois de começar a usar com dados reais.

---

## Logo, ícones e fonte

- **Logo:** o arquivo que está em `public/assets/logo.jpg` é **provisório** (o `logo.jpg` não estava na pasta). Coloque o logo verdadeiro como `logo.jpg` na raiz do projeto e rode:
  ```bash
  npm run icones
  ```
  O script move o logo para `public/assets/` e gera os ícones do app (192 e 512 px) em `public/assets/icones/`.
- **Fonte dos títulos (Bright Sunshine):** exporte o arquivo da fonte e salve em `public/assets/fonts/` com o nome `BrightSunshine.ttf` (também aceita `.otf` ou `.woff2`). Enquanto não estiver lá, os títulos usam a "Yellowtail" do Google Fonts.

---

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Roda o servidor e reinicia quando o código muda |
| `npm start` | Roda o servidor (sem reiniciar sozinho) |
| `npm run seed` | Apaga e recria o banco com dados de demonstração |
| `npm run criar-admin -- "Nome" email senha` | Cria a conta da escola (ou redefine a senha dela) |
| `npm run icones` | Move o `logo.jpg` da raiz e gera os ícones do PWA |

Variáveis de ambiente (opcionais): `PORT` (padrão 3000), `CORS_ORIGENS` (origens extras liberadas para a API, separadas por vírgula), `JWT_SECRET` (se não tiver, um segredo é gerado em `data/.jwt-secret`), `DB_FILE` (padrão `data/bella.db`), `PAGAMENTOS_PROVEDOR` (padrão `demo`), `NODE_ENV=production` e `ADMIN_NOME`/`ADMIN_EMAIL`/`ADMIN_SENHA` (conta inicial num banco vazio).

## Estrutura

```
server/
  index.js            servidor Express (API + arquivos estáticos)
  db.js               conexão SQLite e criação das tabelas
  rules.js            regras de negócio (frequência, evolução, mensalidades, descontos)
  auth.js             JWT e middleware de perfis
  permissoes.js       professora só vê as turmas dela; responsável só as filhas dele
  utils.js            validação, datas e erros amigáveis
  seed.js             dados de demonstração
  routes/             auth.js, escola.js (escola + professora), app.js (responsáveis)
  services/
    pagamentos.js     camada de pagamento (Pix demo; pronta para Mercado Pago / Asaas)
public/
  css/tema.css        cores, fontes e componentes compartilhados
  js/comum.js         API, formatação, modais e avisos compartilhados
  escola/             sistema da escola
  app/                app dos pais (PWA: manifest.json, sw.js)
  assets/             logo, ícones e fontes
scripts/icones.js     gerador de ícones
scripts/criar-admin.js  cria a conta da escola em produção
data/                 banco SQLite (não vai para o git)
```
