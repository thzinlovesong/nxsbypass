# Nxs Bypass

API de keys (a key é o **Discord ID**) + painel local para gerar keys e baixar o cliente C++ de cada plano.

```
nxs-bypass/
├─ backend/          API Node/Express + Postgres  → hospedada no Render (grátis)
│  ├─ sql/schema.sql tabelas (criadas sozinhas ao iniciar)
│  └─ src/           config, db, models, routes, middleware, keepalive
├─ frontend/         login + dashboard → abertos LOCALMENTE (não hospedar)
│  └─ config.js      único lugar onde fica o endereço da API
├─ render.yaml       blueprint do Render
└─ .github/workflows/keepalive.yml   ping a cada 10 min
```

## 1. Banco de dados (Neon, grátis e permanente)
O Postgres grátis do Render **expira em 30 dias**, por isso use o Neon.
1. Crie conta em https://neon.com e um projeto.
2. Copie a **connection string** (`postgresql://...`). Ela será o `DATABASE_URL`.

## 2. API no Render
1. Suba este repositório no GitHub (passo 4).
2. Render → **New → Web Service** → escolha o repositório.
   - Root Directory: `backend` · Build: `npm install` · Start: `npm start` · Plan: **Free**
   (ou **New → Blueprint**, que lê o `render.yaml`).
3. Em **Environment** crie:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | connection string do Neon |
| `MASTER_EMAIL` | seu e-mail de login do painel |
| `MASTER_KEY` | senha longa e aleatória |
| `ALLOWED_ORIGIN` | `*` |

4. Depois do deploy, abra `https://SEU-SERVICO.onrender.com/health` → `{"ok":true,...}`.

As credenciais **não ficam no código**: só nas variáveis de ambiente.

## 3. Keep-alive (não hibernar)
O plano grátis do Render dorme após 15 min sem tráfego. Use **pelo menos um** ping externo:

- **cron-job.org** (recomendado): novo cron → `GET https://SEU-SERVICO.onrender.com/health` a cada **10 minutos**.
- **GitHub Actions** (já incluso): no repositório, *Settings → Secrets and variables → Actions → New secret* `API_URL` = `https://SEU-SERVICO.onrender.com`. O workflow roda a cada 10 min (o GitHub pode atrasar e desativa agendamentos de repositórios públicos sem atividade por 60 dias).
- **Self-ping** (já no código): a API chama o próprio `/health` a cada 10 min enquanto está acordada.

Um serviço 24h consome ~720 das 750 horas grátis do mês, então só cabe **um** serviço grátis. Se o Render reiniciar o serviço, a primeira chamada pode levar até ~1 min.

> Não pingue `/health/db`: manteria o Neon sempre acordado e gastaria as horas de computação grátis. A API já usa cache e grava os contadores em lote para deixar o banco dormir.

## 4. GitHub
```bash
cd nxs-bypass
git init
git add .
git commit -m "Nxs Bypass: API + painel"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/nxs-bypass.git
git push -u origin main
```
Confira que **não** subiu nenhum `.env` (o `.gitignore` já bloqueia).

## 5. Gerar keys (local)
1. Coloque o `logo.png` dentro de `frontend/`.
2. Edite `frontend/config.js` com a URL do Render.
3. Abra `frontend/index.html` no navegador, entre com `MASTER_EMAIL` / `MASTER_KEY` e use o dashboard.

## Testar a API na sua máquina
```bash
cd backend
cp .env.example .env     # preencha DATABASE_URL, MASTER_EMAIL, MASTER_KEY
npm install
npm start                # http://localhost:3000
```
(`frontend/config.js` já aponta para `http://localhost:3000` por padrão.)

## Rotas
| Método | Rota | Acesso |
|---|---|---|
| GET | `/health` | público (keep-alive) |
| GET / POST | `/api/keys` | admin (`x-identifier` + `x-master-key`) |
| DELETE | `/api/keys/:id` | admin (revoga) |
| PATCH | `/api/keys/:id/reset-hwid` | admin (libera para outro PC) |
| POST | `/api/validate` | público, usado pelos `.cpp` gerados |
