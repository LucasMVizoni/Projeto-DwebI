-- GamerIndex BR - dados de exemplo
-- Os usuários de exemplo abaixo usam a senha: senha123  (hash bcrypt)
-- O administrador (admin@gamerindex.br) é criado/atualizado via SENHA_ADMIN no .env

INSERT INTO users (nome, email, senha_hash, role) VALUES
  ('Lucas',  'lucas@exemplo.com',  '$2b$10$xOv8hwZzeC4A19p3n9mddeelNNZDF5/DK4unFUnsWpzK9owLhLgdm', 'user'),
  ('Marina', 'marina@exemplo.com', '$2b$10$xOv8hwZzeC4A19p3n9mddeelNNZDF5/DK4unFUnsWpzK9owLhLgdm', 'user');

-- Os jogos são identificados pelo id do IGDB:
--   7346 = The Legend of Zelda: Breath of the Wild
--   1942 = The Witcher 3: Wild Hunt
--   119133 = Elden Ring
--   14593 = Hollow Knight
INSERT INTO reviews (user_id, igdb_id, nota, comentario) VALUES
  (1, 7346,   9, 'Mundo aberto incrível, dá vontade de explorar tudo.'),
  (1, 1942,   8, 'Mundo grande e cheio de missões boas.'),
  (2, 7346,   7, 'Bom, mas achei um pouco longo.'),
  (2, 119133, 10, 'Desafiador e muito bonito.');

INSERT INTO lists (user_id, nome, descricao) VALUES
  (1, 'Favoritos',   'Meus jogos preferidos'),
  (1, 'Quero jogar', 'Fila de jogos para o futuro'),
  (2, 'Favoritos',   'Minha seleção');

INSERT INTO list_items (list_id, igdb_id) VALUES
  (1, 7346), (1, 1942),
  (2, 14593),
  (3, 119133);

INSERT INTO communities (nome, descricao, privada, criador_id) VALUES
  ('Fãs de RPG',         'Discussões sobre RPGs de todos os tipos.',                false, 1),
  ('Corrida e Esportes', 'Para quem curte jogos de corrida e esportes.',            false, 2),
  ('Clube Soulslike',    'Grupo fechado para fãs de jogos desafiadores e segredos.', true,  2);

INSERT INTO community_genres (community_id, genero) VALUES
  (1, 'RPG'), (1, 'Aventura'),
  (2, 'Corrida'), (2, 'Esporte'),
  (3, 'RPG'), (3, 'Aventura'), (3, 'Indie');

INSERT INTO community_games (community_id, igdb_id) VALUES
  (1, 1942), (1, 7346),
  (3, 119133), (3, 14593);

INSERT INTO community_members (community_id, user_id) VALUES
  (1, 1), (1, 2),
  (2, 2),
  (3, 2);

INSERT INTO community_invites (community_id, codigo, criado_por) VALUES
  (3, 'SOULSLIKE26', 2);

INSERT INTO posts (community_id, user_id, conteudo) VALUES
  (1, 1, 'Qual RPG vocês recomendam para quem está começando?'),
  (1, 2, 'Começa por um com história mais linear, é mais tranquilo.'),
  (2, 2, 'Alguém jogando online esta semana?'),
  (3, 2, 'Bem-vindos ao Clube Soulslike! Qual chefe deu mais trabalho para vocês?');