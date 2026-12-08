# Agenda do Salão

PWA mobile para agendamento em salão de beleza. Admins configuram serviços, equipe, jornadas e folgas. Clientes escolhem serviço → profissional → dia → horário e reservam.

```
web/   Angular 22 (PWA, standalone, signals)  → hospedado na Cloudflare (Workers com arquivos estáticos)
api/   Node 24 + Express 5 + PostgreSQL        → roda na sua máquina
       └─ exposto à internet por um túnel (Cloudflare Tunnel)
```

O túnel publica **apenas a API**. O banco fica preso em `127.0.0.1:5434` e nunca é exposto.

## Rodar localmente

Pré-requisitos: Node 24+, Docker Desktop.

```bash
# 1. Banco
docker compose up -d

# 2. API  (crie o .env.local a partir do .env.example)
cd api
npm install
npm run dev          # http://localhost:3334 (cria o banco de teste, as tabelas e as contas)

# 3. Frontend (outro terminal)
cd web
npm install
npm start            # http://localhost:4300
```

Login local: `dona@example.com` ou `cliente@example.com`, senha `Teste1234`.
Clientes se cadastram pela tela de cadastro. Para promover alguém a admin, use **Clientes → Tornar admin**.

## Como funciona a agenda

| Conceito | Onde configurar |
|---|---|
| Serviços (nome, duração, preço) | Admin → Serviços |
| Profissionais e quais serviços fazem | Admin → Equipe |
| Jornada semanal (vários intervalos/dia, ex.: pausa de almoço) | Admin → Equipe → profissional |
| Folgas, férias, bloqueios | Admin → Equipe → profissional |
| Intervalo entre horários, antecedência mínima, dias abertos, prazo de cancelamento | Admin → Ajustes |

Os horários livres são calculados no Postgres (`api/src/availability.ts`): jornada − agendamentos − bloqueios − antecedência. A reserva é revalidada no servidor, e uma *exclusion constraint* (`no_overlap`) no banco impede duas reservas sobrepostas para o mesmo profissional, mesmo com cliques simultâneos.

## Publicar

### 1. API pela internet (Cloudflare Tunnel)

A API fica em `https://api.silguedes.com.br` por um túnel **gerenciado pelo painel** da Cloudflare
(Networking → Tunnels → `salao-api`), com a rota pública `api.silguedes.com.br → http://localhost:3333`.

Neste PC o túnel roda como o serviço do Windows **`CloudflaredSalao`** (liga junto com o Windows e
reinicia sozinho se cair). O token fica em `C:\ProgramData\cloudflared-salao\token`. Para instalar de novo
(PowerShell como administrador):

```powershell
New-Service -Name CloudflaredSalao -DisplayName 'Cloudflared - Salao (silguedes)' -StartupType Automatic `
  -BinaryPathName '"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --no-autoupdate run --token-file C:\ProgramData\cloudflared-salao\token'
sc.exe failure CloudflaredSalao reset= 86400 actions= restart/5000/restart/5000/restart/5000
Start-Service CloudflaredSalao
```

Não use `cloudflared service install`: ele cria um serviço chamado `Cloudflared`, que já é usado por outro
túnel nesta máquina.

### 2. Frontend no Cloudflare (Workers, só arquivos estáticos)

1. `web/src/environments/environment.ts` já aponta `apiUrl` para `https://api.silguedes.com.br`.
2. `CORS_ORIGINS` no `.env.prod` precisa ter `https://silguedes.com.br` e `https://www.silguedes.com.br`.
3. No Cloudflare: Workers & Pages → Create → importar este repositório do GitHub:
   - Build command: `npm run build` · Deploy command: `npx wrangler deploy`
   - Advanced settings → Path (root directory): `web`
   - `web/wrangler.jsonc` publica `dist/web/browser` como SPA (rotas desconhecidas voltam para o `index.html`).
4. Em Settings → Domains & Routes do Worker, adicione `silguedes.com.br` e `www.silguedes.com.br`.

`web/public/_headers` impede que o service worker do PWA fique preso no cache. A versão do Node do build
vem de `web/.node-version`.

### 3. Login com Google (opcional)

1. No Google Cloud Console → APIs e serviços → Credenciais → *ID do cliente OAuth* do tipo **Aplicativo Web**.
2. Em *Origens JavaScript autorizadas*, adicione `http://localhost:4300`, `https://silguedes.com.br` e `https://www.silguedes.com.br`.
3. Coloque o Client ID em `GOOGLE_CLIENT_ID` no `.env.prod` e rode `npm run publicar`. O botão aparece sozinho nas telas de login e cadastro.

## Em produção

### API em pasta própria

A produção não roda desta pasta. Ela fica em `C:\Users\<você>\salao-producao`, com uma subpasta por versão
publicada, e só muda com `npm run publicar`. Mexer no código aqui (ou reiniciar o PC) não afeta o site.

```
salao-producao/
  .env.prod       chaves e banco de produção
  atual.txt       versão no ar (anterior.txt: a de antes)
  versoes/        código compilado de cada versão
  logs/api.log    log da API (publicar.log: última publicação)
  backups/        cópia do banco antes de cada publicação (10 últimas)
```

A tarefa **`Salao API`** do Agendador de Tarefas do Windows sobe a API ao entrar no Windows, em segundo plano e
sem janela, aplicando antes as migrações do banco. Se a API cair, sobe de novo em 5 s.

```powershell
# publicar (em api/): primeiro envie para o GitHub; o site é publicado pela Cloudflare no push
git push origin evolucao-app
npm run publicar
# deu problema: volta para a versão anterior da API (o banco não volta)
npm run publicar -- -Voltar
```

A versão nova é montada com a antiga no ar; se não responder, a anterior volta sozinha.

Instalar em outro PC: crie a pasta com o `.env.prod`, rode `npm run publicar -- -SoPreparar`, depois
`powershell -ExecutionPolicy Bypass -File scripts\install-service.ps1` e por fim `npm run publicar`.
Mudou o `.env.prod`? Rode `npm run publicar` de novo para reiniciar a API.

### Ambiente local (validar antes de publicar)

Banco `salao_teste` separado da agenda real, sem envio de e-mails. Rode `npm run dev` em `api/` (porta 3334) e
`npm start` em `web/` (http://localhost:4300). Contas: `dona@example.com` e `cliente@example.com`, senha `Teste1234`.

| | Local | Produção |
|---|---|---|
| Arquivo | `api/.env.local` | `salao-producao/.env.prod` |
| Banco | `salao_teste` | `salao` |
| API | porta 3334 (`npm run dev`) | porta 3333 (tarefa `Salao API`) |
| Tela | `http://localhost:4300` | `https://silguedes.com.br` |
| E-mails | não envia | envia |

`npm run popular` (em `api/`) refaz os dados de teste: contas `admin@local.com` (senha `admin`),
`dona@example.com` e `cliente@example.com` (senha `Teste1234`), clientes fictícias e agendamentos. **Apaga os agendamentos do banco local.**
Com a conta admin, o Perfil tem "Ver o app como" (admin, dona ou cliente), só no local.

`npm run comprovantes -- 80` (em `api/`) cria em `api/mocks/` um comprovante que confere e um que não, com a data de hoje
e o valor pedido, para testar o envio do Pix.

A API se recusa a iniciar se o local apontar para o banco real (ou o contrário). `npm run migrate` mexe só no
banco local; no real, a tarefa migra sozinha ao iniciar.

- A API precisa estar rodando (e o túnel conectado) para o app funcionar. Se o PC desligar, o app fica fora do ar.
- Faça backup do banco: `docker exec salao-db pg_dump -U salao salao > backup.sql`
- Troque a senha do Postgres em `docker-compose.yml` e `DATABASE_URL`.
