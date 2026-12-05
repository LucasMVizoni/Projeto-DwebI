-- GamerIndex BR - dados de exemplo
-- Todos os usuários abaixo usam a senha: senha123  (hash bcrypt)

INSERT INTO users (nome, email, senha_hash, role) VALUES
  ('Administrador', 'admin@gamerindex.br', '$2b$10$xOv8hwZzeC4A19p3n9mddeelNNZDF5/DK4unFUnsWpzK9owLhLgdm', 'admin'),
  ('Lucas',         'lucas@exemplo.com',   '$2b$10$xOv8hwZzeC4A19p3n9mddeelNNZDF5/DK4unFUnsWpzK9owLhLgdm', 'user'),
  ('Marina',        'marina@exemplo.com',  '$2b$10$xOv8hwZzeC4A19p3n9mddeelNNZDF5/DK4unFUnsWpzK9owLhLgdm', 'user');

-- Os igdb_id abaixo são placeholders de exemplo; os reais virão da API do IGDB
INSERT INTO games (igdb_id, titulo, capa_url, descricao, lancamento) VALUES
  (1001, 'Jogo de Exemplo: Aventura',  NULL, 'Descrição de exemplo de um jogo de aventura.',  '2020-03-15'),
  (1002, 'Jogo de Exemplo: Corrida',   NULL, 'Descrição de exemplo de um jogo de corrida.',   '2021-07-01'),
  (1003, 'Jogo de Exemplo: RPG',       NULL, 'Descrição de exemplo de um RPG.',               '2022-11-20'),
  (1004, 'Jogo de Exemplo: Puzzle',    NULL, 'Descrição de exemplo de um jogo de puzzle.',    '2019-05-10');

INSERT INTO reviews (user_id, game_id, nota, comentario) VALUES
  (2, 1, 9, 'Muito divertido, ótima história.'),
  (2, 3, 8, 'Mundo grande e cheio de missões.'),
  (3, 1, 7, 'Bom, mas achei um pouco longo.'),
  (3, 2, 10, 'Melhor jogo de corrida que já joguei.');

INSERT INTO lists (user_id, nome, descricao) VALUES
  (2, 'Favoritos',   'Meus jogos preferidos'),
  (2, 'Quero jogar', 'Fila de jogos para o futuro'),
  (3, 'Favoritos',   'Minha seleção');

INSERT INTO list_items (list_id, game_id) VALUES
  (1, 1), (1, 3),
  (2, 4),
  (3, 2);

INSERT INTO communities (nome, descricao, criador_id) VALUES
  ('Fãs de RPG',       'Discussões sobre RPGs de todos os tipos.', 2),
  ('Corrida e Esportes', 'Para quem curte jogos de corrida e esportes.', 3);

INSERT INTO community_members (community_id, user_id) VALUES
  (1, 2), (1, 3),
  (2, 3);

INSERT INTO posts (community_id, user_id, conteudo) VALUES
  (1, 2, 'Qual RPG vocês recomendam para quem está começando?'),
  (1, 3, 'Começa por um com história mais linear, é mais tranquilo.'),
  (2, 3, 'Alguém jogando online esta semana?');