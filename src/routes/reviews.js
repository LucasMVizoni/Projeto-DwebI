// Rotas de avaliações (notas e comentários). Montadas em /api.
// O jogo é identificado pelo id do IGDB, porque o banco não guarda dados de jogos.
import { Router } from 'express';
import pool from '../db/pool.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth } from '../middlewares/auth.js';
import { paramIgdbId, paramId, lerPaginacao } from '../middlewares/params.js';
import { obterJogo } from '../services/igdb.js';

const router = Router();

// Os validadores de parâmetro leem a URL: :igdbId vira req.igdbId, :id vira req.recursoId
router.param('igdbId', paramIgdbId);
router.param('id', paramId);

// GET /api/games/:igdbId/reviews?limit=20&offset=0  ->  200 | 400
// Público: resumo (média e total) e a lista de avaliações, das mais novas para as mais antigas.
router.get('/games/:igdbId/reviews', asyncHandler(async (req, res) => {
  const pag = lerPaginacao(req.query, { limitePadrao: 20, limiteMax: 50 });
  if (pag.erro) return res.status(400).json({ erro: pag.erro });

  // Resumo: quantas avaliações e a média (uma casa decimal)
  const resumo = await pool.query(
    'SELECT COUNT(*)::int AS total, ROUND(AVG(nota), 1)::float AS media FROM reviews WHERE igdb_id = $1',
    [req.igdbId]
  );
  // Lista paginada com o nome do autor (sem e-mail)
  const lista = await pool.query(
    `SELECT r.id, r.user_id, u.nome AS autor, r.nota, r.comentario, r.criado_em
       FROM reviews r
       JOIN users u ON u.id = r.user_id
      WHERE r.igdb_id = $1
      ORDER BY r.criado_em DESC, r.id DESC
      LIMIT $2 OFFSET $3`,
    [req.igdbId, pag.limite, pag.offset]
  );

  res.status(200).json({ resumo: resumo.rows[0], avaliacoes: lista.rows });
}));

// GET /api/games/:igdbId/reviews/me  ->  200 | 401 | 404
// Devolve a avaliação do usuário logado para este jogo, para preencher o formulário.
router.get('/games/:igdbId/reviews/me', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, user_id, igdb_id, nota, comentario, criado_em
       FROM reviews WHERE user_id = $1 AND igdb_id = $2`,
    [req.user.id, req.igdbId]
  );
  if (!rows[0]) return res.status(404).json({ erro: 'Você ainda não avaliou este jogo' });
  res.status(200).json(rows[0]);
}));

// PUT /api/games/:igdbId/reviews/me  ->  201 (criou) | 200 (atualizou) | 400 | 401 | 404 | 502 | 503
// Cada usuário tem no máximo uma avaliação por jogo: enviar de novo atualiza a existente.
router.put('/games/:igdbId/reviews/me', requireAuth, asyncHandler(async (req, res) => {
  const { nota, comentario } = req.body ?? {};

  // Valida a nota (inteiro de 0 a 10) e o comentário (texto de até 2000 caracteres, opcional)
  const erros = [];
  if (!Number.isInteger(nota) || nota < 0 || nota > 10) {
    erros.push('nota deve ser um inteiro de 0 a 10');
  }
  let texto = null;
  if (comentario !== undefined && comentario !== null) {
    if (typeof comentario !== 'string' || comentario.length > 2000) {
      erros.push('comentario deve ser um texto de até 2000 caracteres');
    } else {
      texto = comentario.trim() || null; // comentário só com espaços vira null
    }
  }
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  // O jogo precisa existir no IGDB (evita avaliações de ids inventados)
  const jogo = await obterJogo(req.igdbId);
  if (!jogo) return res.status(404).json({ erro: 'Jogo não encontrado' });

  // Upsert: insere, ou atualiza se o par (usuário, jogo) já existir.
  // xmax = 0 só é verdade quando a linha acabou de ser inserida; usamos isso para 201 ou 200.
  const { rows } = await pool.query(
    `INSERT INTO reviews (user_id, igdb_id, nota, comentario)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, igdb_id)
     DO UPDATE SET nota = EXCLUDED.nota, comentario = EXCLUDED.comentario
     RETURNING id, user_id, igdb_id, nota, comentario, criado_em, (xmax = 0) AS criada`,
    [req.user.id, req.igdbId, nota, texto]
  );

  // Tira o campo auxiliar 'criada' antes de devolver
  const { criada, ...avaliacao } = rows[0];
  res.status(criada ? 201 : 200).json(avaliacao);
}));

// DELETE /api/reviews/:id  ->  204 | 401 | 403 | 404
// O autor apaga a própria avaliação; o admin pode apagar qualquer uma (moderação).
router.delete('/reviews/:id', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await pool.query('SELECT user_id FROM reviews WHERE id = $1', [req.recursoId]);
  if (!rows[0]) return res.status(404).json({ erro: 'Avaliação não encontrada' });

  if (rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ erro: 'Você só pode apagar as suas próprias avaliações' });
  }

  await pool.query('DELETE FROM reviews WHERE id = $1', [req.recursoId]);
  res.status(204).end();
}));

export default router;
