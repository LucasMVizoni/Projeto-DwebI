-- GamerIndex BR - esquema do banco de dados (PostgreSQL)
-- Executado automaticamente na primeira vez que o container sobe.

DROP TABLE IF EXISTS posts CASCADE;
DROP TABLE IF EXISTS community_members CASCADE;
DROP TABLE IF EXISTS communities CASCADE;
DROP TABLE IF EXISTS list_items CASCADE;
DROP TABLE IF EXISTS lists CASCADE;
DROP TABLE IF EXISTS reviews CASCADE;
DROP TABLE IF EXISTS games CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Usuários -------------------------------------------------------------
CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(80)  NOT NULL,
  email       VARCHAR(120) NOT NULL UNIQUE,   -- UNIQUE => base do erro 409
  senha_hash  VARCHAR(100) NOT NULL,          -- nunca guardar a senha pura
  role        VARCHAR(10)  NOT NULL DEFAULT 'user'
              CHECK (role IN ('user', 'admin')),
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Jogos (cache dos dados vindos do IGDB) -------------------------------
CREATE TABLE games (
  id          SERIAL PRIMARY KEY,
  igdb_id     INTEGER      NOT NULL UNIQUE,
  titulo      VARCHAR(200) NOT NULL,
  capa_url    TEXT,
  descricao   TEXT,
  lancamento  DATE,
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Avaliações (um usuário avalia cada jogo uma vez) ---------------------
CREATE TABLE reviews (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  nota        SMALLINT NOT NULL CHECK (nota BETWEEN 0 AND 10),
  comentario  TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, game_id)
);

-- Listas (favoritos, "quero jogar", categorias personalizadas) ---------
CREATE TABLE lists (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nome        VARCHAR(80) NOT NULL,
  descricao   TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, nome)
);

CREATE TABLE list_items (
  list_id     INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (list_id, game_id)
);

-- Comunidades ----------------------------------------------------------
CREATE TABLE communities (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(80) NOT NULL UNIQUE,
  descricao   TEXT,
  criador_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE community_members (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entrou_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE posts (
  id           SERIAL PRIMARY KEY,
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conteudo     TEXT NOT NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para as consultas mais comuns --------------------------------
CREATE INDEX idx_reviews_game ON reviews(game_id);
CREATE INDEX idx_posts_community ON posts(community_id, criado_em DESC);