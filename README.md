# GamerIndex BR

Rede social e catálogo de videogames em português. Usuários poderão avaliar
jogos, comentar, criar listas e participar de comunidades. Os dados dos jogos
(capas, títulos, descrições) virão da API do IGDB. O site não vende jogos.

Projeto da disciplina de Desenvolvimento Web I.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Backend | Node.js + Express |
| Banco de dados | PostgreSQL 16 (Docker) |
| Autenticação | JWT em cookie HttpOnly, senhas com bcrypt (`bcryptjs`) |
| Frontend | HTML, CSS e JavaScript puros, com tema claro/escuro |
| HTTPS | Certificados locais com mkcert |

## Estrutura

```
gamerindex-br/
├── public/                 Frontend (servido pelo Express)
│   ├── index.html          Página inicial
│   ├── login.html          Entrar / Criar conta
│   ├── style.css
│   ├── script.js           Tema claro/escuro e estado da sessão no cabeçalho
│   └── auth.js             Formulários de login e cadastro (fetch na API)
├── src/
│   ├── server.js           Sobe o servidor HTTPS
│   ├── app.js              Configura o Express (middlewares e rotas)
│   ├── routes/             auth.js, admin.js, games.js
│   ├── services/           igdb.js (cliente do IGDB: token, consultas, cache)
│   ├── middlewares/        auth.js (requireAuth, requireAdmin), asyncHandler.js
│   └── db/                 pool.js, schema.sql, seed.sql
├── docker-compose.yml      Banco PostgreSQL
├── .env.example            Modelo das variáveis de ambiente
└── README.md
```

## Como rodar (desenvolvimento)

Pré-requisitos: Node.js, Docker com Docker Compose e mkcert.

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Gere os certificados locais (na raiz do projeto):
   ```bash
   mkcert -install
   mkdir -p certs
   mkcert -key-file certs/server-key.pem -cert-file certs/server-cert.pem localhost 127.0.0.1 ::1
   ```
3. Crie o `.env` a partir do modelo e preencha os valores:
   ```bash
   cp .env.example .env
   openssl rand -hex 48     # copie o resultado para JWT_SECRET
   ```
   Defina também `DB_PASSWORD` e, para a busca de jogos, `TWITCH_CLIENT_ID` e
   `TWITCH_CLIENT_SECRET` (veja "Integração com o IGDB"). Sem essas duas últimas, o
   site funciona normalmente, mas `/api/games/...` responde 503. O `.env` nunca vai
   para o Git.
4. Suba o banco. Na primeira vez, o PostgreSQL executa `schema.sql` e `seed.sql`
   sozinho:
   ```bash
   docker compose up -d
   ```
5. Inicie o servidor:
   ```bash
   npm run dev
   ```
6. Acesse `https://localhost:3000`.

Para recriar o banco do zero (apaga todos os dados e roda o schema e o seed de novo):

```bash
docker compose down -v
docker compose up -d
```

> **WSL:** se o navegador roda no Windows e o projeto no WSL, o Windows precisa
> confiar na CA do mkcert. Copie `$(mkcert -CAROOT)/rootCA.pem` para o Windows e
> importe em "Autoridades de Certificação Raiz Confiáveis".

### Usuários de exemplo (seed)

Todos usam a senha `senha123`. Troque ou remova antes de qualquer deploy.

| E-mail | Perfil |
|---|---|
| `admin@gamerindex.br` | admin |
| `lucas@exemplo.com` | user |
| `marina@exemplo.com` | user |

## Banco de dados

Oito tabelas: `users`, `games`, `reviews`, `lists`, `list_items`, `communities`,
`community_members` e `posts`. O esquema completo está em `src/db/schema.sql`.

Decisões de modelagem:

- `users.email` é `UNIQUE`: o erro `23505` do PostgreSQL vira **409** no cadastro.
- `users.role` aceita apenas `user` ou `admin` (`CHECK`).
- `games` é um cache dos dados do IGDB; `igdb_id` é `UNIQUE` para não duplicar.
- `reviews` tem `UNIQUE (user_id, game_id)`: cada usuário avalia um jogo uma vez.
  A nota é limitada de 0 a 10 por `CHECK`.
- As chaves estrangeiras usam `ON DELETE CASCADE`: apagar um usuário apaga suas
  avaliações, listas e posts.

## Autenticação e perfis de acesso

- **Cadastro** valida os dados, gera o hash da senha com bcrypt e grava o usuário
  sempre com perfil `user`. O perfil nunca vem do corpo da requisição; um `admin`
  só existe se for criado direto no banco.
- **Login** compara a senha com o hash e devolve um JWT (válido por 2 horas) em um
  cookie `HttpOnly`, `Secure` e `SameSite=Lax`. O JavaScript da página não consegue
  ler o token, e ele só trafega por HTTPS.
- O login responde a mesma mensagem para "e-mail inexistente" e "senha errada", e
  gasta o mesmo tempo nos dois casos, para não revelar quais e-mails estão
  cadastrados.
- **Middlewares:** `requireAuth` responde **401** (sem login, token inválido ou
  expirado); `requireAdmin`, usado depois dele, responde **403** (logado, mas sem
  permissão).
- O perfil (`role`) fica dentro do token. Se um admin for rebaixado no banco, ele
  mantém o acesso até o token expirar (no máximo 2 horas).

## API

Todas as respostas são JSON. Erros têm o formato `{ "erro": "mensagem" }`.

| Método | Rota | Acesso | Sucesso | Erros |
|---|---|---|---|---|
| GET | `/api/health` | público | 200 | |
| GET | `/api/health/db` | público | 200 | 500 |
| POST | `/api/auth/register` | público | 201 | 400, 409 |
| POST | `/api/auth/login` | público | 200 | 400, 401 |
| POST | `/api/auth/logout` | público | 204 | |
| GET | `/api/auth/me` | logado | 200 | 401 |
| GET | `/api/admin/users` | admin | 200 | 401, 403 |
| GET | `/api/games/search?q=&limit=` | público | 200 | 400, 502, 503 |
| GET | `/api/games/:igdbId` | público | 200 | 400, 404, 502, 503 |

Códigos usados: **200** leitura/ação, **201** criação, **204** sem conteúdo,
**400** dados inválidos ou JSON malformado, **401** sem autenticação, **403** sem
permissão, **404** rota `/api/...` inexistente ou jogo não encontrado, **409**
conflito (e-mail já cadastrado), **500** erro interno, **502** falha no IGDB ou na
Twitch, **503** integração com o IGDB não configurada.

Exemplo:

```bash
curl -i -c cookies.txt -X POST https://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"lucas@exemplo.com","senha":"senha123"}'

curl -b cookies.txt https://localhost:3000/api/auth/me
```

## Integração com o IGDB

Os dados dos jogos vêm da API do IGDB, que usa a autenticação da Twitch.

**Configuração:** registre um app em [dev.twitch.tv/console](https://dev.twitch.tv/console)
(a conta precisa de 2FA) com tipo de cliente **Confidential**, e copie o Client ID e o
Client Secret para `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET` no `.env`.

**Como funciona:**

- O navegador nunca fala com o IGDB. Ele chama `/api/games/...` no nosso servidor, que
  funciona como proxy. Assim o Client Secret fica só no servidor.
- O servidor troca o Client ID e o Secret por um token de aplicação (fluxo *client
  credentials* da Twitch), guarda esse token em memória e o renova antes de expirar.
  Se o IGDB recusar o token (401), o servidor pede outro e repete a consulta uma vez.
- Várias requisições ao mesmo tempo compartilham um único pedido de token.
- As consultas ao IGDB são espaçadas (mínimo de 260 ms entre elas) para respeitar o
  limite de requisições por segundo, e os resultados ficam em cache na memória
  (buscas por 10 minutos, detalhes por 1 hora).
- O termo de busca é limpo (aspas e barras) antes de entrar na consulta, e o `limit`
  e o `igdbId` são validados.
- Cada jogo volta no formato do GamerIndex: `igdb_id`, `titulo`, `capa_url`,
  `descricao`, `lancamento`, `generos`, `plataformas` e `nota_igdb` (escala de 0 a 10).
- A tabela `games` guarda só os jogos que alguém avaliar ou colocar em uma lista; os
  dados dela são copiados do IGDB nesse momento.

## Frontend

- Tema claro e escuro: segue o tema do sistema na primeira visita e a escolha do
  usuário fica salva no navegador.
- `login.html` tem duas abas (Entrar e Criar conta). Os erros da API (400, 401 e
  409) aparecem como mensagens na própria página.
- Quando há sessão ativa, o botão LOGIN do cabeçalho mostra o nome do usuário e
  aparece o link "sair".

## Status

- [x] Servidor Express com HTTPS
- [x] Frontend base (tema claro/escuro)
- [x] Banco de dados (PostgreSQL com schema e seed)
- [x] Autenticação (cadastro, login, logout, perfis user/admin)
- [x] Página de login e cadastro
- [x] Integração com IGDB (busca e detalhe de jogos pelo servidor)
- [ ] Catálogo de jogos na página inicial (busca e resultados)
- [ ] API REST dos recursos (avaliações, listas, comunidades)
- [ ] Docker (aplicação + banco; hoje o compose só sobe o banco)
- [ ] Testes automatizados
- [ ] Deploy