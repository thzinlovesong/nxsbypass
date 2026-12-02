# Nxs Bypass

API de keys (a key é o **Discord ID**) + painel local para gerar keys e baixar o header C++ (`nxs_auth_<plano>.hpp`), no estilo KeyAuth.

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
| `APP_SECRET` | 32+ caracteres aleatórios. Assina as respostas da API e vai embutido no header |
| `SESSION_SECRET` | 32+ caracteres aleatórios, diferente do `APP_SECRET`. Só é usado se você hospedar o painel (seção 7) |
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

## 6. Hospedar o painel (opcional)
Por padrão o painel (`frontend/index.html` e `dashboard.html`) roda só no seu computador: ele não é enviado a lugar nenhum, só fala com a API. Se quiser acessá-lo de outro lugar (celular, outro PC), a própria API consegue servir esses arquivos, com proteções a mais que o modo local não tem:

- **Sessão com cookie:** a Master Key só é enviada uma vez, no login. Depois disso, um cookie assinado (`SESSION_SECRET`) e protegido contra JavaScript (`HttpOnly`) mantém você conectado por 12h.
- **Bloqueio por tentativas:** 5 tentativas erradas (login ou qualquer rota de admin) travam o IP por 15 minutos.
- **CSRF:** o cookie só funciona em pedidos que carimbam um cabeçalho que só o próprio painel consegue enviar, então um site malicioso não consegue usar sua sessão escondido numa aba.
- **Logout de verdade:** clicar em Sair invalida a sessão no servidor (não só apaga o cookie do navegador). Detalhe: como existe apenas um admin, sair derruba *todas* as sessões abertas (se você estiver logado no celular e no PC ao mesmo tempo, sair de um desloga o outro também).
- **Caminho menos óbvio + robots.txt:** o painel fica em `/ADMIN_PATH` (não na raiz do site) e pede para buscadores não indexarem.
- **Lista de IPs (opcional):** se você sempre acessa do mesmo lugar, pode travar o painel para só aceitar esse IP.

### Como ativar
1. No Render, crie a variável `SESSION_SECRET` (32+ caracteres aleatórios, diferente do `APP_SECRET`).
2. (Opcional) Crie `ADMIN_PATH` com um nome difícil de adivinhar, por exemplo `ADMIN_PATH=painel-7x2k9`. Se não criar, o padrão é `/admin`.
3. (Opcional, mais forte) Descubra seu IP público (pesquise "qual meu ip") e crie `ADMIN_IP_ALLOWLIST` com esse valor. Se seu provedor trocar seu IP de vez em quando, você precisa atualizar essa variável quando o painel parar de abrir. Deixe em branco para aceitar de qualquer lugar (ainda protegido por login).
4. Edite `frontend/config.js` e deixe `API_URL: ''` (vazio — isso ativa o modo de sessão por cookie).
5. Suba essa mudança para o GitHub (o Render faz o redeploy sozinho).
6. Acesse `https://SEU-SERVICO.onrender.com/ADMIN_PATH/` (troque pelo valor que você usou, ou `admin` se não criou a variável) e entre normalmente com `MASTER_EMAIL` / `MASTER_KEY`.

O modo local (abrir `index.html` direto do seu PC, com `API_URL` apontando para a URL do Render) continua funcionando exatamente como antes, e você pode alternar entre os dois a qualquer momento só trocando o `config.js`.

> `SESSION_SECRET` nunca deve ser igual ao `APP_SECRET`: o primeiro autentica você no painel, o segundo vai embutido nos headers `.hpp` que seus clientes baixam.

## 7. Usar no seu projeto (estilo KeyAuth)
No dashboard, baixe `nxs_auth_basic.hpp`, `nxs_auth_advanced.hpp` ou `nxs_auth_private.hpp`, ponha ao lado do seu código e **não troque o seu `main()`**:

```cpp
#include "nxs_auth_advanced.hpp"
nxs::Auth NxsApp;

int main() {
    NxsApp.init();
    if (!NxsApp.response.success) return 0;

    NxsApp.license(key);                 // key = Discord ID digitado pelo usuário
    if (!NxsApp.response.success) return 0;

    NxsApp.startHeartbeat();             // Advanced/Private: revalida em segundo plano
    // ... seu programa ...
}
```
`NxsApp.data.plan`, `.expiry` (unix, 0 = lifetime) e `.lifetime` ficam disponíveis depois do `license()`.

- **Sem logs:** o header não imprime nada (sem `cout`, `printf` ou janelas). O servidor também não grava falhas de validação, a menos que você ligue `LOG_VALIDATIONS=true`.
- **Respostas assinadas:** o cliente só aceita a resposta se ela vier assinada (HMAC-SHA256 com `APP_SECRET` sobre um nonce de cada requisição). Um servidor falso não consegue fingir "valid".
- **Plano Private:** endereço da API e secret ficam ofuscados (XOR) no binário e há detecção de debugger.
- O header precisa ser **gerado depois** de definir `APP_SECRET` e a URL real em `frontend/config.js`.
- Compilação: Windows (MSVC) sem extras; MinGW `-lwinhttp`; Linux `-lcurl -pthread`.

> Limite honesto: o `APP_SECRET` precisa estar dentro do executável para ser verificado, então um cracker experiente pode extraí-lo. Isso barra servidor falso e edição simples, mas não substitui um packer/protetor de binário. Se o segredo vazar, troque `APP_SECRET` e gere os headers de novo.

### Por que uma key "válida" às vezes é recusada
Toda key trava na primeira máquina que ela validar (`hwid`), para impedir que a mesma key seja compartilhada em vários PCs. Se você testar a mesma key em uma segunda máquina (ou reinstalar o Windows), ela será recusada lá até você clicar em **Reset HWID**, ao lado da key, no dashboard. O header informa o motivo em `NxsApp.response.message`:
- `"invalid"` — a key não existe, está revogada, ou o plano não bate com o header usado.
- `"expired"` — a data de expiração passou.
- `"hwid_mismatch"` — a key já está presa a outra máquina. É aqui que entra o Reset HWID.
- `"invalid response"` — a resposta do servidor não bateu com a assinatura esperada (sinal de adulteração ou `APP_SECRET` desatualizado no header).

## 8. Testar a API na sua máquina
```bash
cd backend
cp .env.example .env     # preencha DATABASE_URL, MASTER_EMAIL, MASTER_KEY, APP_SECRET, SESSION_SECRET
npm install
npm start                # http://localhost:3000
```
(`frontend/config.js` já aponta para `http://localhost:3000` por padrão.)

## Rotas
| Método | Rota | Acesso |
|---|---|---|
| GET | `/health` | público (keep-alive) |
| POST | `/api/auth/login` | público, cria a sessão (painel hospedado) |
| POST | `/api/auth/logout` | encerra a sessão |
| GET / POST | `/api/keys` | admin (cookie de sessão **ou** `x-identifier` + `x-master-key`) |
| DELETE | `/api/keys/:id` | admin (revoga) |
| PATCH | `/api/keys/:id/reset-hwid` | admin (libera para outro PC) |
| GET | `/api/app-config` | admin (usado pelo dashboard para gerar o header) |
| POST | `/api/validate` | público, usado pelo header `nxs_auth_*.hpp` (resposta assinada) |

## 9. Bot do Discord (opcional)
Pasta `bot/`: um bot com comandos para criar key, resetar HWID com botão, e um carrinho de compra com Pix + QR code. Ele fala com a MESMA API, usando as MESMAS credenciais (`MASTER_EMAIL`/`MASTER_KEY`) que o dashboard já usa — não precisa de nenhuma variável nova no Render.

### Criar o bot no Discord
1. Vá em https://discord.com/developers/applications → **New Application**.
2. Na aba **Bot**, clique em **Reset Token** e copie o token (isso é `DISCORD_TOKEN`).
3. Em **OAuth2 → URL Generator**, marque os scopes `bot` e `applications.commands`, e nas permissões marque pelo menos: Send Messages, Embed Links, Attach Files, Use Slash Commands. Abra o link gerado e adicione o bot ao seu servidor.
4. Em **General Information**, copie o **Application ID** (isso é `CLIENT_ID`).

### Configurar e rodar
```bash
cd bot
cp .env.example .env     # preencha DISCORD_TOKEN, CLIENT_ID, API_URL, MASTER_EMAIL, MASTER_KEY, OWNER_IDS
npm install
npm run deploy           # registra os comandos (/addkey, /comprar, etc). Com GUILD_ID preenchido, aparece na hora.
npm start
```

### Comandos
| Comando | Quem usa | O que faz |
|---|---|---|
| `/addkey` | staff | cria uma key para um Discord ID, escolhendo plano e duração |
| `/revogarkey` | staff | revoga a key ativa de um Discord ID |
| `/resetarhwid` | staff | libera uma key presa a outro PC |
| `/painelreset` | staff | posta o painel com o botão "Resetar HWID" no canal |
| `/configurar painel` | staff | muda título, descrição, banner, cor, emoji e texto do botão do painel, e o cargo de staff |
| `/configurar pix` | staff | define a chave Pix, nome e cidade usados no QR code |
| `/configurar preco` | staff | define o preço de um plano/período, ou o preço do **reset de HWID** daquele plano (escolha "Reset de HWID" no período) |
| `/precos` | todos | mostra a tabela de preços atual |
| `/comprar` | todos | gera o pedido com QR code Pix para pagamento |
| `/minhakey` | todos | mostra o status da própria key (ou de outro Discord ID) |

"Staff" = quem tem permissão de Administrador no servidor, está listado em `OWNER_IDS` no `.env`, ou tem o cargo definido em `/configurar painel cargo_staff`.

### Botão "Resetar HWID" do painel (`/painelreset`)
- **Staff que clica:** reseta de graça, na hora, perguntando o Discord ID num formulário (igual sempre foi).
- **Qualquer outra pessoa que clica:** o bot acha a key dela (pelo próprio Discord ID de quem clicou), olha o preço de reset configurado para o plano daquela key (`/configurar preco` → período "Reset de HWID"), e gera um carrinho com QR code Pix nesse valor. Depois que a pessoa paga e clica em "Já paguei", só quem é staff (ou dono) vê e pode clicar em "Confirmar pagamento" — só aí o HWID é liberado de verdade.

### Como funciona o pagamento por Pix
`/comprar` gera o payload oficial do Pix ("BR Code") com a chave configurada e o valor do pedido, e transforma isso num QR code. **Não há confirmação automática**: não existe aqui uma conta em um gateway de pagamento (Mercado Pago, PagSeguro etc.) para avisar quando o Pix cai na conta. O fluxo é manual: o comprador clica em "Já paguei" (avisa a staff), a staff confere no extrato do banco e clica em "Confirmar pagamento" — só aí a key é criada e enviada por DM. Se um dia você quiser automatizar isso, o lugar certo é trocar essa confirmação manual por um webhook do seu gateway, que chamaria a mesma lógica que o botão "Confirmar pagamento" já chama.

> O cálculo do checksum do Pix foi testado contra o vetor de teste oficial do CRC16, e a estrutura do payload foi validada campo a campo. O que não dá pra testar sem internet aqui é se o aplicativo do seu banco de fato lê o QR gerado — teste com um valor pequeno antes de divulgar para clientes.

### Hospedar o bot
Um bot de Discord precisa ficar conectado o tempo todo (diferente da API, que só responde quando chamada). Duas opções:
- **Seu PC ou um VPS que você já tenha**, rodando `npm start` continuamente. Mais simples, sem custo.
- **Render (grátis), com o mesmo truque do keep-alive**: o bot já sobe um `/health` (porta `PORT` do `.env`) só para isso. Crie um Web Service apontando para a pasta `bot` (Build: `npm install`, Start: `npm start`), e configure um cron em cron-job.org chamando `<url-do-bot>/health` a cada 10 minutos — sem esse ping, o Render coloca o serviço para dormir e o bot cai. (O Render não tem "Background Worker" gratuito; por isso o truque do Web Service + ping.)

### Atenção ao `ADMIN_IP_ALLOWLIST`
Se você configurou essa variável no Render (seção 6), o bot também precisa estar numa das IPs da lista, porque ele chama as mesmas rotas (`/api/keys`, `/api/settings`) que o painel. Se o bot rodar num lugar diferente do seu PC, adicione o IP de onde o bot roda nessa lista, ou deixe-a vazia.
