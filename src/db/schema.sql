-- GamerIndex BR - esquema do banco de dados (PostgreSQL)
-- O banco guarda só o que é do GamerIndex (usuários, notas, comentários, listas,
-- comunidades). Os dados dos jogos (título, capa, descrição...) vêm sempre do IGDB;
-- aqui os jogos são referenciados apenas pelo igdb_id.

DROP TABLE IF EXISTS posts CASCADE;
DROP TABLE IF EXISTS community_invites CASCADE;
DROP TABLE IF EXISTS community_requests CASCADE;
DROP TABLE IF EXISTS community_members CASCADE;
DROP TABLE IF EXISTS community_games CASCADE;
DROP TABLE IF EXISTS community_genres CASCADE;
DROP TABLE IF EXISTS communities CASCADE;
DROP TABLE IF EXISTS list_items CASCADE;
DROP TABLE IF EXISTS lists CASCADE;
DROP TABLE IF EXISTS reviews CASCADE;
DROP TABLE IF EXISTS games CASCADE;   -- tabela de versões anteriores, não existe mais
DROP TABLE IF EXISTS users CASCADE;

CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(80)  NOT NULL,
  email       VARCHAR(120) NOT NULL UNIQUE,
  senha_hash  VARCHAR(100) NOT NULL,
  role        VARCHAR(10)  NOT NULL DEFAULT 'user'
              CHECK (role IN ('user', 'admin')),
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Avaliações: um usuário avalia cada jogo uma vez
CREATE TABLE reviews (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  igdb_id     INTEGER NOT NULL CHECK (igdb_id > 0),
  nota        SMALLINT NOT NULL CHECK (nota BETWEEN 0 AND 10),
  comentario  TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, igdb_id)
);

-- Listas (favoritos, "quero jogar", categorias personalizadas)
CREATE TABLE lists (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nome        VARCHAR(80) NOT NULL,
  descricao   TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, nome)
);

CREATE TABLE list_items (
  list_id       INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  igdb_id       INTEGER NOT NULL CHECK (igdb_id > 0),
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (list_id, igdb_id)
);

-- Comunidades
CREATE TABLE communities (
  id          SERIAL PRIMARY KEY,
  nome        VARCHAR(80) NOT NULL UNIQUE,
  descricao   TEXT,
  privada     BOOLEAN NOT NULL DEFAULT false,
  criador_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE community_genres (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  genero       VARCHAR(60) NOT NULL,
  PRIMARY KEY (community_id, genero)
);

CREATE TABLE community_games (
  community_id  INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  igdb_id       INTEGER NOT NULL CHECK (igdb_id > 0),
  adicionado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, igdb_id)
);

CREATE TABLE community_members (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entrou_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE community_requests (
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE community_invites (
  id           SERIAL PRIMARY KEY,
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  codigo       VARCHAR(32) NOT NULL UNIQUE,
  criado_por   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE posts (
  id           SERIAL PRIMARY KEY,
  community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conteudo     TEXT NOT NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para as consultas mais comuns
CREATE INDEX idx_reviews_igdb ON reviews(igdb_id);
CREATE INDEX idx_posts_community ON posts(community_id, criado_em DESC);
CREATE INDEX idx_community_requests_community ON community_requests(community_id, criado_em);
CREATE INDEX idx_community_games_community ON community_games(community_id);
CREATE INDEX idx_community_members_user ON community_members(user_id);