# Agenda do Salão

PWA mobile para agendamento em salão de beleza. Admins configuram serviços, equipe, jornadas e folgas. Clientes escolhem serviço → profissional → dia → horário e reservam.

```
web/   Angular 22 (PWA, standalone, signals)  → hospedado no Vercel
api/   Node 24 + Express 5 + PostgreSQL        → roda na sua máquina
       └─ exposto à internet por um túnel (Cloudflare Tunnel)
```

O túnel publica **apenas a API**. O banco fica preso em `127.0.0.1:5434` e nunca é exposto.

## Rodar localmente

Pré-requisitos: Node 24+, Docker Desktop.

```bash
# 1. Banco
docker compose up -d

# 2. API  (o .env já foi criado a partir do .env.example, com JWT_SECRET aleatório)
cd api
npm install
npm run migrate      # cria as tabelas
npm run seed         # cria o admin do .env + serviços/profissional de exemplo
npm run dev          # http://localhost:3333

# 3. Frontend (outro terminal)
cd web
npm install
npm start            # http://localhost:4300
```

Login inicial: `admin@salao.com` / `admin123` (troque em `api/.env` **antes** do `seed` ou mude a senha depois).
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

Use um **túnel nomeado** com domínio fixo. O "quick tunnel" (`cloudflared tunnel --url`) muda de URL a cada execução e quebraria o frontend.

```bash
cloudflared tunnel login                         # precisa de um domínio na Cloudflare
cloudflared tunnel create salao-api
cloudflared tunnel route dns salao-api api.seudominio.com
cloudflared tunnel run --url http://localhost:3333 salao-api
```

Para subir junto com o Windows: `cloudflared service install` (veja a documentação da Cloudflare).

### 2. Frontend no Vercel

1. Em `web/src/environments/environment.ts`, coloque a URL do túnel em `apiUrl` (ex.: `https://api.seudominio.com`).
2. Em `api/.env`, adicione o domínio do Vercel em `CORS_ORIGINS` e reinicie a API.
3. No Vercel, importe o repositório com **Root Directory = `web`**. O `web/vercel.json` já define build, saída e rewrites de SPA.

### 3. Login com Google (opcional)

1. No Google Cloud Console → APIs e serviços → Credenciais → *ID do cliente OAuth* do tipo **Aplicativo Web**.
2. Em *Origens JavaScript autorizadas*, adicione `http://localhost:4300` e o domínio do Vercel.
3. Coloque o Client ID em `GOOGLE_CLIENT_ID` no `api/.env` e reinicie a API. O botão aparece sozinho nas telas de login e cadastro.

## Em produção

- A API precisa estar rodando (e o túnel conectado) para o app funcionar. Se o PC desligar, o app fica fora do ar.
- Faça backup do banco: `docker exec salao-db pg_dump -U salao salao > backup.sql`
- Troque a senha do Postgres em `docker-compose.yml` e `DATABASE_URL`.
- Para rodar a API sem `tsx`: `npm run build && npm start` (ou use `pm2`).
