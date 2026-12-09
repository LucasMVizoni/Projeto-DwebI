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
│   ├── index.html          Página inicial (busca fixa + catálogo)
│   ├── login.html          Entrar / Criar conta
│   ├── jogo.html           Página de um jogo (?id=): detalhes, listas e avaliações
│   ├── listas.html         Minhas listas (?id= abre uma lista)
│   ├── comunidade.html     Comunidades (?id= abre um grupo; ?convite= aceita convite)
│   ├── sobre.html          Sobre o projeto
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── script.js       Tema claro/escuro e estado da sessão no cabeçalho
│       ├── auth.js         Formulários de login e cadastro (fetch na API)
│       ├── cards.js        Componente "card de jogo" (reutilizável)
│       ├── catalogo.js     Feed, busca e rolagem infinita da página inicial
│       ├── jogo.js         Lógica da página do jogo
│       ├── listas.js       Lógica da página de listas
│       └── comunidade.js   Lógica de comunidades, convites, membros e posts
├── src/
│   ├── server.js           Sobe o servidor HTTPS
│   ├── app.js              Configura o Express (middlewares e rotas)
│   ├── routes/             auth.js, admin.js, games.js, reviews.js, lists.js, communities.js
│   ├── services/           igdb.js (cliente do IGDB), traducao.js (DeepL e gêneros)
│   ├── middlewares/        auth.js (requireAuth, requireAdmin, optionalAuth), asyncHandler.js, params.js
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

Os usuários comuns de exemplo (`lucas@exemplo.com` e `marina@exemplo.com`) usam a senha
`senha123`. O administrador (`admin@gamerindex.br`) é criado/atualizado ao iniciar o
servidor usando a variável `SENHA_ADMIN` do `.env`.

## Banco de dados

Onze tabelas: `users`, `reviews`, `lists`, `list_items`, `communities`, `community_genres`,
`community_games`, `community_members`, `community_requests`, `community_invites` e `posts`.
O esquema completo está em `src/db/schema.sql`.

O banco guarda só o que é do GamerIndex: usuários, notas, comentários, listas e
comunidades. **Os dados dos jogos (título, capa, descrição etc.) não ficam no banco:**
vêm sempre do IGDB, e o banco referencia cada jogo apenas pelo `igdb_id`.

Decisões de modelagem:

- `users.email` é `UNIQUE`: o erro `23505` do PostgreSQL vira **409** no cadastro.
- `users.role` aceita apenas `user` ou `admin` (`CHECK`).
- `reviews`, `list_items` e `community_games` usam `igdb_id` (`CHECK (igdb_id > 0)`) em vez
  de uma chave para uma tabela de jogos. Médias e contagens de notas por jogo saem direto do banco.
- `reviews` tem `UNIQUE (user_id, igdb_id)`: cada usuário avalia um jogo uma vez.
  A nota é limitada de 0 a 10 por `CHECK`.
- `communities.privada` define se o grupo é público (`false`) ou particular (`true`).
  Grupos particulares controlam a entrada por `community_requests` (pedidos) e
  `community_invites` (códigos/links de convite).
- Consequência: para mostrar o título ou a capa de um jogo de uma lista, avaliação ou
  comunidade, o servidor consulta o IGDB (com cache) a partir do `igdb_id`.
- As chaves estrangeiras usam `ON DELETE CASCADE`: apagar um usuário ou uma comunidade
  remove automaticamente seus vínculos, pedidos, convites e posts.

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
| GET | `/api/games?limit=&offset=` | público | 200 | 400, 502, 503 |
| GET | `/api/games/search?q=&limit=&offset=` | público | 200 | 400, 502, 503 |
| GET | `/api/games/:igdbId` | público | 200 | 400, 404, 502, 503 |
| GET | `/api/games/:igdbId/reviews?limit=&offset=` | público | 200 | 400 |
| GET | `/api/games/:igdbId/reviews/me` | logado | 200 | 401, 404 |
| PUT | `/api/games/:igdbId/reviews/me` | logado | 201 (criou) / 200 (atualizou) | 400, 401, 404, 502, 503 |
| DELETE | `/api/reviews/:id` | autor ou admin | 204 | 401, 403, 404 |
| GET | `/api/lists?igdbId=` | logado | 200 | 400, 401 |
| POST | `/api/lists` | logado | 201 | 400, 401, 409 |
| GET | `/api/lists/:id?limit=&offset=` | dono | 200 | 400, 401, 403, 404 |
| PATCH | `/api/lists/:id` | dono | 200 | 400, 401, 403, 404, 409 |
| DELETE | `/api/lists/:id` | dono | 204 | 401, 403, 404 |
| PUT | `/api/lists/:id/items/:igdbId` | dono | 201 (adicionou) / 200 (já estava) | 400, 401, 403, 404, 502, 503 |
| DELETE | `/api/lists/:id/items/:igdbId` | dono | 204 | 401, 403, 404 |
| GET | `/api/communities/genres` | público | 200 | |
| GET | `/api/communities?q=&genero=&filtro=&limit=&offset=` | público (`filtro=minhas` exige login) | 200 | 400, 401 |
| POST | `/api/communities` | logado | 201 | 400, 401, 404, 409, 502, 503 |
| GET | `/api/communities/:id` | público (detalhes completos só para membros se particular) | 200 | 400, 404 |
| PATCH | `/api/communities/:id` | dono do grupo | 200 | 400, 401, 403, 404, 409, 502, 503 |
| DELETE | `/api/communities/:id` | dono do grupo | 204 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/join` | logado | 201 (entrou) / 202 (pedido) / 200 (já membro) | 400, 401, 403, 404 |
| POST | `/api/communities/invites/:codigo/accept` | logado | 201 (entrou) / 200 (já membro) | 400, 401, 404 |
| DELETE | `/api/communities/:id/members/me` | membro (exceto dono) | 204 | 400, 401, 404 |
| DELETE | `/api/communities/:id/members/:userId` | dono do grupo | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/requests` | dono do grupo | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/requests/:userId/approve` | dono do grupo | 200 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/requests/:userId` | dono ou solicitante | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/invites` | dono do grupo | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/invites` | dono do grupo | 201 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/invites/:inviteId` | dono do grupo | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/posts?limit=&offset=` | público (membro se particular) | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/posts` | membro | 201 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/posts/:postId` | autor ou dono do grupo | 204 | 400, 401, 403, 404 |

Notas sobre avaliações, listas e comunidades:

- Cada usuário tem **uma** avaliação por jogo (nota inteira de 0 a 10 e comentário de
  até 2000 caracteres). Enviar de novo atualiza a avaliação.
- A lista pública de avaliações traz o resumo (`total` e `media`) e **não** expõe e-mails.
- Antes de gravar uma avaliação, item de lista ou jogo de comunidade, o servidor confirma no IGDB que o
  jogo existe (404 se não existir). As listas são privadas: outro usuário recebe 403.
- Ao abrir uma lista ou comunidade, os dados dos jogos são buscados no IGDB em lote. Se o IGDB falhar
  para algum jogo, o item vem com `jogo: null` e continua podendo ser removido.
- Limites: 50 listas por usuário; nome de lista único por usuário (409 se repetir); até 10 gêneros, 20 jogos e 10 convites ativos por comunidade.
- **Comunidades:** podem ser públicas (qualquer usuário logado entra na hora) ou particulares (entrada mediante código de convite ou pedido aprovado pelo dono). Apenas o dono do grupo pode editar o grupo, apagá-lo, gerenciar pedidos/convites e expulsar membros daquele grupo (outro usuário recebe 403).

Códigos usados: **200** leitura/ação, **201** criação, **202** pedido pendente, **204** sem conteúdo,
**400** dados inválidos ou JSON malformado, **401** sem autenticação, **403** sem
permissão, **404** rota `/api/...` inexistente ou jogo não encontrado, **409**
conflito (e-mail ou nome de lista já existente), **500** erro interno, **502** falha no IGDB ou na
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
- O termo de busca é limpo (aspas e barras) antes de entrar na consulta, e `limit`
  (1 a 20), `offset` (0 a 1000) e `igdbId` são validados.
- `GET /api/games` devolve os jogos em destaque: com capa e mais de 30 avaliações no
  IGDB, dos mais avaliados para os menos. Tanto ele quanto a busca são paginados com
  `limit` e `offset`, o que sustenta a rolagem infinita. Uma lista com menos itens que
  o `limit` indica o fim.
- Cada jogo volta no formato do GamerIndex: `igdb_id`, `titulo`, `capa_url`,
  `descricao`, `lancamento`, `generos`, `plataformas` e `nota_igdb` (escala de 0 a 10).

## Tradução para português

O IGDB só tem descrições em inglês. O servidor traduz a descrição com a API do DeepL
(`src/services/traducao.js`) quando alguém abre a página de um jogo e guarda o resultado
em cache por 7 dias (500 mil caracteres/mês no plano gratuito). Os gêneros usam um
dicionário fixo.

- Coloque a chave no `.env`: `DEEPL_API_KEY=...` (chaves gratuitas terminam em `:fx`).
- A chave é opcional: sem ela, ou se o DeepL falhar ou a cota acabar, a descrição aparece
  em inglês (`descricao_idioma: "en"` na resposta) e o servidor pausa as tentativas por 1 hora.

## Frontend

- Tema claro e escuro: segue o tema do sistema na primeira visita e a escolha do
  usuário fica salva no navegador.
- `login.html` tem duas abas (Entrar e Criar conta). Os erros da API (400, 401 e
  409) aparecem como mensagens na própria página.
- Quando há sessão ativa, o botão LOGIN do cabeçalho mostra o nome do usuário e
  aparece o link "sair".
- **Página inicial:** logo abaixo do menu há uma barra de busca centralizada que gruda
  no topo da janela quando o usuário rola a página. Sem busca, a página mostra os jogos
  em destaque; digitando (com pausa de 450 ms, mínimo de 2 letras) ou apertando Enter,
  mostra os resultados. Apagar o texto volta ao destaque.
- **Rolagem infinita:** os cards são montados em páginas de 20, só quando o usuário se
  aproxima do fim da lista (`IntersectionObserver`). Enquanto a página carrega aparecem
  cards "esqueleto"; ao chegar ao fim aparece "Fim da lista." Se uma busca nova começa
  antes da resposta da anterior chegar, a resposta antiga é descartada. Em caso de erro
  (IGDB fora do ar ou sem credenciais) aparece uma mensagem com o botão "Tentar de novo".
- **Cards modulares:** `cards.js` exporta `criarCard(jogo)`, que recebe um jogo no
  formato da API e devolve o `<li>` do card (capa, nota do IGDB, título, ano e gênero).
  Os dados entram como texto, nunca como HTML. O mesmo componente pode ser usado nas
  listas e nas avaliações. Aceita um botão opcional (`criarCard(jogo, { acao })`), usado
  como "Remover" nas listas. O card inteiro é um link para `jogo.html?id=`.
- **Página do jogo (`jogo.html?id=`):** capa, título, lançamento, gêneros, plataformas,
  nota do IGDB, nota média da comunidade e descrição. Logado, o usuário marca em quais
  listas o jogo está (ou cria uma lista nova já com o jogo), dá uma nota de 0 a 10 com
  comentário opcional (o formulário vem preenchido se já avaliou) e pode apagar a própria
  avaliação; o admin pode apagar qualquer uma. As avaliações da comunidade carregam de 10
  em 10. Visitantes veem tudo, com um link "Entrar" que volta para a mesma página
  (`login.html?voltar=...`, aceita só caminhos do próprio site).
- **Minhas listas (`listas.html`):** menu com as listas do usuário e, ao lado, os jogos
  da lista escolhida (20 por vez, "Carregar mais"). Dá para criar, renomear, excluir e
  remover jogos. O link "minhas listas" aparece no menu quando há sessão.
- **Comunidades (`comunidade.html`):** listagem com busca, filtro por gênero e aba "Minhas".
  Usuários logados podem criar grupos (públicos ou particulares), escolher descrição,
  gêneros e jogos do grupo (buscando no IGDB), entrar em grupos públicos, enviar pedidos
  ou usar códigos/links de convite em grupos particulares e publicar mensagens. O dono
  do grupo gerencia pedidos e convites, edita/apaga o grupo e pode expulsar membros apenas
  do grupo que é dono.
- **Sobre (`sobre.html`):** apresenta o propósito do GamerIndex BR, aviso de que não vende
  jogos e resumo das tecnologias e integrações (IGDB, DeepL e PostgreSQL).

## Docker (aplicação + banco)

Para subir o banco e a aplicação juntos em contêineres:

```bash
docker compose up -d --build
```

O `docker-compose.yml` sobe o PostgreSQL (`db`) e o servidor Node (`app` na porta `3000`), montando `./certs` para manter o HTTPS local.

## Testes automatizados

Com o banco no ar (`docker compose up -d db`), execute:

```bash
npm test
```

A suíte em `tests/api.test.js` usa o executor nativo do Node (`node --test`) e valida saúde da API, autenticação (400/401/403/409), listas e comunidades/posts.

## Deploy (Render / Railway)

O servidor detecta automaticamente o ambiente:
- **Local:** com `SSL_KEY` e `SSL_CERT` definidos, sobe em HTTPS.
- **Produção:** sem `SSL_KEY`/`SSL_CERT`, sobe em HTTP na porta `PORT` (o proxy da plataforma fornece o HTTPS).
- **Banco:** aceita `DATABASE_URL` (e `DB_SSL=true` se o provedor exigir SSL).

## Status

- [x] Servidor Express com HTTPS
- [x] Frontend base (tema claro/escuro)
- [x] Banco de dados (PostgreSQL com schema e seed)
- [x] Autenticação (cadastro, login, logout, perfis user/admin)
- [x] Página de login e cadastro
- [x] Integração com IGDB (busca e detalhe de jogos pelo servidor)
- [x] Catálogo na página inicial (destaque, busca fixa, cards modulares e rolagem infinita)
- [x] Página do jogo, avaliações e listas (API + telas)
- [x] Comunidades e posts (API + telas)
- [x] Página Sobre
- [x] Docker (aplicação + banco)
- [x] Testes automatizados
- [x] Preparação para deploy (HTTPS condicional e `DATABASE_URL`)# GamerIndex BR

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
│   ├── index.html          Página inicial (busca fixa + catálogo)
│   ├── login.html          Entrar / Criar conta
│   ├── jogo.html           Página de um jogo (?id=): detalhes, listas e avaliações
│   ├── listas.html         Minhas listas (?id= abre uma lista)
│   ├── comunidade.html     Comunidades (?id= abre um grupo; ?convite= aceita convite)
│   ├── sobre.html          Sobre o projeto
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── script.js       Tema claro/escuro e estado da sessão no cabeçalho
│       ├── auth.js         Formulários de login e cadastro (fetch na API)
│       ├── cards.js        Componente "card de jogo" (reutilizável)
│       ├── catalogo.js     Feed, busca e rolagem infinita da página inicial
│       ├── jogo.js         Lógica da página do jogo
│       ├── listas.js       Lógica da página de listas
│       └── comunidade.js   Lógica de comunidades, convites, membros e posts
├── src/
│   ├── server.js           Sobe o servidor HTTPS
│   ├── app.js              Configura o Express (middlewares e rotas)
│   ├── routes/             auth.js, admin.js, games.js, reviews.js, lists.js, communities.js
│   ├── services/           igdb.js (cliente do IGDB), traducao.js (DeepL e gêneros)
│   ├── middlewares/        auth.js (requireAuth, requireAdmin, optionalAuth), asyncHandler.js, params.js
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

Os usuários comuns de exemplo (`lucas@exemplo.com` e `marina@exemplo.com`) usam a senha
`senha123`. O administrador (`admin@gamerindex.br`) é criado/atualizado ao iniciar o
servidor usando a variável `SENHA_ADMIN` do `.env`.

## Banco de dados

Onze tabelas: `users`, `reviews`, `lists`, `list_items`, `communities`, `community_genres`,
`community_games`, `community_members`, `community_requests`, `community_invites` e `posts`.
O esquema completo está em `src/db/schema.sql`.

O banco guarda só o que é do GamerIndex: usuários, notas, comentários, listas e
comunidades. **Os dados dos jogos (título, capa, descrição etc.) não ficam no banco:**
vêm sempre do IGDB, e o banco referencia cada jogo apenas pelo `igdb_id`.

Decisões de modelagem:

- `users.email` é `UNIQUE`: o erro `23505` do PostgreSQL vira **409** no cadastro.
- `users.role` aceita apenas `user` ou `admin` (`CHECK`).
- `reviews`, `list_items` e `community_games` usam `igdb_id` (`CHECK (igdb_id > 0)`) em vez
  de uma chave para uma tabela de jogos. Médias e contagens de notas por jogo saem direto do banco.
- `reviews` tem `UNIQUE (user_id, igdb_id)`: cada usuário avalia um jogo uma vez.
  A nota é limitada de 0 a 10 por `CHECK`.
- `communities.privada` define se o grupo é público (`false`) ou particular (`true`).
  Grupos particulares controlam a entrada por `community_requests` (pedidos) e
  `community_invites` (códigos/links de convite).
- Consequência: para mostrar o título ou a capa de um jogo de uma lista, avaliação ou
  comunidade, o servidor consulta o IGDB (com cache) a partir do `igdb_id`.
- As chaves estrangeiras usam `ON DELETE CASCADE`: apagar um usuário ou uma comunidade
  remove automaticamente seus vínculos, pedidos, convites e posts.

## Autenticação e perfis de acesso

- **Cadastro** valida os dados, gera o hash da senha com bcrypt e grava o usuário
  sempre com perfil `user`. O perfil nunca vem do corpo da requisição; um `admin`
  só existe se for criado direto no banco.
- **Login** compara a senha com o hash e devolve um JWT (válido por 2 horas) em um
  cookie `HttpOnly`, `Secure` e `SameSite=Lax`. O JavaScript da página não consegue
  ler o token, e ele só trafega por HTTPS.

O cookie é marcado como `Secure`, então o login só funciona em HTTPS (no localhost, com os certificados do mkcert). Para evitar tentativas repetidas de senha, `/api/auth/login` aceita 10 falhas a cada 15 minutos por IP; os acertos não contam.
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
| GET | `/api/games?limit=&offset=` | público | 200 | 400, 502, 503 |
| GET | `/api/games/search?q=&limit=&offset=` | público | 200 | 400, 502, 503 |
| GET | `/api/games/:igdbId` | público | 200 | 400, 404, 502, 503 |
| GET | `/api/games/:igdbId/reviews?limit=&offset=` | público | 200 | 400 |
| GET | `/api/games/:igdbId/reviews/me` | logado | 200 | 401, 404 |
| PUT | `/api/games/:igdbId/reviews/me` | logado | 201 (criou) / 200 (atualizou) | 400, 401, 404, 502, 503 |
| DELETE | `/api/reviews/:id` | autor ou admin | 204 | 401, 403, 404 |
| GET | `/api/lists?igdbId=` | logado | 200 | 400, 401 |
| POST | `/api/lists` | logado | 201 | 400, 401, 409 |
| GET | `/api/lists/:id?limit=&offset=` | dono | 200 | 400, 401, 403, 404 |
| PATCH | `/api/lists/:id` | dono | 200 | 400, 401, 403, 404, 409 |
| DELETE | `/api/lists/:id` | dono | 204 | 401, 403, 404 |
| PUT | `/api/lists/:id/items/:igdbId` | dono | 201 (adicionou) / 200 (já estava) | 400, 401, 403, 404, 502, 503 |
| DELETE | `/api/lists/:id/items/:igdbId` | dono | 204 | 401, 403, 404 |
| GET | `/api/communities/genres` | público | 200 | |
| GET | `/api/communities?q=&genero=&filtro=&limit=&offset=` | público (`filtro=minhas` exige login) | 200 | 400, 401 |
| POST | `/api/communities` | logado | 201 | 400, 401, 404, 409, 502, 503 |
| GET | `/api/communities/:id` | público (detalhes completos só para membros se particular) | 200 | 400, 404 |
| PATCH | `/api/communities/:id` | dono do grupo | 200 | 400, 401, 403, 404, 409, 502, 503 |
| DELETE | `/api/communities/:id` | dono do grupo | 204 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/join` | logado | 201 (entrou) / 202 (pedido) / 200 (já membro) | 400, 401, 403, 404 |
| POST | `/api/communities/invites/:codigo/accept` | logado | 201 (entrou) / 200 (já membro) | 400, 401, 404 |
| DELETE | `/api/communities/:id/members/me` | membro (exceto dono) | 204 | 400, 401, 404 |
| DELETE | `/api/communities/:id/members/:userId` | dono do grupo | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/requests` | dono do grupo | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/requests/:userId/approve` | dono do grupo | 200 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/requests/:userId` | dono ou solicitante | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/invites` | dono do grupo | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/invites` | dono do grupo | 201 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/invites/:inviteId` | dono do grupo | 204 | 400, 401, 403, 404 |
| GET | `/api/communities/:id/posts?limit=&offset=` | público (membro se particular) | 200 | 400, 401, 403, 404 |
| POST | `/api/communities/:id/posts` | membro | 201 | 400, 401, 403, 404 |
| DELETE | `/api/communities/:id/posts/:postId` | autor ou dono do grupo | 204 | 400, 401, 403, 404 |

Notas sobre avaliações, listas e comunidades:

- Cada usuário tem **uma** avaliação por jogo (nota inteira de 0 a 10 e comentário de
  até 2000 caracteres). Enviar de novo atualiza a avaliação.
- A lista pública de avaliações traz o resumo (`total` e `media`) e **não** expõe e-mails.
- Antes de gravar uma avaliação, item de lista ou jogo de comunidade, o servidor confirma no IGDB que o
  jogo existe (404 se não existir). As listas são privadas: outro usuário recebe 403.
- Ao abrir uma lista ou comunidade, os dados dos jogos são buscados no IGDB em lote. Se o IGDB falhar
  para algum jogo, o item vem com `jogo: null` e continua podendo ser removido.
- Limites: 50 listas por usuário; nome de lista único por usuário (409 se repetir); até 10 gêneros, 20 jogos e 10 convites ativos por comunidade.
- **Comunidades:** podem ser públicas (qualquer usuário logado entra na hora) ou particulares (entrada mediante código de convite ou pedido aprovado pelo dono). Apenas o dono do grupo pode editar o grupo, apagá-lo, gerenciar pedidos/convites e expulsar membros daquele grupo (outro usuário recebe 403).

Códigos usados: **200** leitura/ação, **201** criação, **202** pedido pendente, **204** sem conteúdo,
**400** dados inválidos ou JSON malformado, **401** sem autenticação, **403** sem
permissão, **404** rota `/api/...` inexistente ou jogo não encontrado, **409**
conflito (e-mail ou nome de lista já existente), **500** erro interno, **502** falha no IGDB ou na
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
- O termo de busca é limpo (aspas e barras) antes de entrar na consulta, e `limit`
  (1 a 20), `offset` (0 a 1000) e `igdbId` são validados.
- `GET /api/games` devolve os jogos em destaque: com capa e mais de 30 avaliações no
  IGDB, dos mais avaliados para os menos. Tanto ele quanto a busca são paginados com
  `limit` e `offset`, o que sustenta a rolagem infinita. Uma lista com menos itens que
  o `limit` indica o fim.
- Cada jogo volta no formato do GamerIndex: `igdb_id`, `titulo`, `capa_url`,
  `descricao`, `lancamento`, `generos`, `plataformas` e `nota_igdb` (escala de 0 a 10).

## Tradução para português

O IGDB só tem descrições em inglês. O servidor traduz a descrição com a API do DeepL
(`src/services/traducao.js`) quando alguém abre a página de um jogo e guarda o resultado
em cache por 7 dias (500 mil caracteres/mês no plano gratuito). Os gêneros usam um
dicionário fixo.

- Coloque a chave no `.env`: `DEEPL_API_KEY=...` (chaves gratuitas terminam em `:fx`).
- A chave é opcional: sem ela, ou se o DeepL falhar ou a cota acabar, a descrição aparece
  em inglês (`descricao_idioma: "en"` na resposta) e o servidor pausa as tentativas por 1 hora.

## Frontend

- Tema claro e escuro: segue o tema do sistema na primeira visita e a escolha do
  usuário fica salva no navegador.
- `login.html` tem duas abas (Entrar e Criar conta). Os erros da API (400, 401 e
  409) aparecem como mensagens na própria página.
- Quando há sessão ativa, o botão LOGIN do cabeçalho mostra o nome do usuário e
  aparece o link "sair".
- **Página inicial:** logo abaixo do menu há uma barra de busca centralizada que gruda
  no topo da janela quando o usuário rola a página. Sem busca, a página mostra os jogos
  em destaque; digitando (com pausa de 450 ms, mínimo de 2 letras) ou apertando Enter,
  mostra os resultados. Apagar o texto volta ao destaque.
- **Rolagem infinita:** os cards são montados em páginas de 20, só quando o usuário se
  aproxima do fim da lista (`IntersectionObserver`). Enquanto a página carrega aparecem
  cards "esqueleto"; ao chegar ao fim aparece "Fim da lista." Se uma busca nova começa
  antes da resposta da anterior chegar, a resposta antiga é descartada. Em caso de erro
  (IGDB fora do ar ou sem credenciais) aparece uma mensagem com o botão "Tentar de novo".
- **Cards modulares:** `cards.js` exporta `criarCard(jogo)`, que recebe um jogo no
  formato da API e devolve o `<li>` do card (capa, nota do IGDB, título, ano e gênero).
  Os dados entram como texto, nunca como HTML. O mesmo componente pode ser usado nas
  listas e nas avaliações. Aceita um botão opcional (`criarCard(jogo, { acao })`), usado
  como "Remover" nas listas. O card inteiro é um link para `jogo.html?id=`.
- **Página do jogo (`jogo.html?id=`):** capa, título, lançamento, gêneros, plataformas,
  nota do IGDB, nota média da comunidade e descrição. Logado, o usuário marca em quais
  listas o jogo está (ou cria uma lista nova já com o jogo), dá uma nota de 0 a 10 com
  comentário opcional (o formulário vem preenchido se já avaliou) e pode apagar a própria
  avaliação; o admin pode apagar qualquer uma. As avaliações da comunidade carregam de 10
  em 10. Visitantes veem tudo, com um link "Entrar" que volta para a mesma página
  (`login.html?voltar=...`, aceita só caminhos do próprio site).
- **Minhas listas (`listas.html`):** menu com as listas do usuário e, ao lado, os jogos
  da lista escolhida (20 por vez, "Carregar mais"). Dá para criar, renomear, excluir e
  remover jogos. O link "minhas listas" aparece no menu quando há sessão.
- **Comunidades (`comunidade.html`):** listagem com busca, filtro por gênero e aba "Minhas".
  Usuários logados podem criar grupos (públicos ou particulares), escolher descrição,
  gêneros e jogos do grupo (buscando no IGDB), entrar em grupos públicos, enviar pedidos
  ou usar códigos/links de convite em grupos particulares e publicar mensagens. O dono
  do grupo gerencia pedidos e convites, edita/apaga o grupo e pode expulsar membros apenas
  do grupo que é dono.
- **Sobre (`sobre.html`):** apresenta o propósito do GamerIndex BR, aviso de que não vende
  jogos e resumo das tecnologias e integrações (IGDB, DeepL e PostgreSQL).

## Docker (aplicação + banco)

Para subir o banco e a aplicação juntos em contêineres:

```bash
docker compose up -d --build
```

O `docker-compose.yml` sobe o PostgreSQL (`db`) e o servidor Node (`app` na porta `3000`), montando `./certs` para manter o HTTPS local.

## Testes automatizados

Com o banco no ar (`docker compose up -d db`), execute:

```bash
npm test
```

A suíte em `tests/api.test.js` usa o executor nativo do Node (`node --test`) e valida saúde da API, autenticação (400/401/403/409), listas e comunidades/posts.

## Deploy (Render / Railway)

O servidor detecta automaticamente o ambiente:
- **Local:** com `SSL_KEY` e `SSL_CERT` definidos, sobe em HTTPS.
- **Produção:** sem `SSL_KEY`/`SSL_CERT`, sobe em HTTP na porta `PORT` (o proxy da plataforma fornece o HTTPS).
- **Banco:** aceita `DATABASE_URL` (e `DB_SSL=true` se o provedor exigir SSL).
- **IP real:** atrás do proxy da plataforma, defina `TRUST_PROXY=1` para o limite de login contar o IP do cliente (e não o do proxy).

Deploy no Render: [gamerindex-br](https://gamerindex-br.onrender.com/)


## Status

- [x] Servidor Express com HTTPS
- [x] Frontend base (tema claro/escuro)
- [x] Banco de dados (PostgreSQL com schema e seed)
- [x] Autenticação (cadastro, login, logout, perfis user/admin)
- [x] Página de login e cadastro
- [x] Integração com IGDB (busca e detalhe de jogos pelo servidor)
- [x] Catálogo na página inicial (destaque, busca fixa, cards modulares e rolagem infinita)
- [x] Página do jogo, avaliações e listas (API + telas)
- [x] Comunidades e posts (API + telas)
- [x] Página Sobre
- [x] Docker (aplicação + banco)
- [x] Testes automatizados
- [x] Preparação para deploy (HTTPS condicional e `DATABASE_URL`)
- [x] Deploy