import { Router } from 'express';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import {
  buscarJogos,
  obterJogo,
  IgdbError,
  IgdbNaoConfiguradoError,
} from '../services/igdb.js';

const router = Router();

// GET /api/games/search?q=zelda&limit=12  ->  200 | 400 | 502 | 503
router.get('/search', asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.replace(/\s+/g, ' ').trim() : '';
  if (q.length < 2 || q.length > 100) {
    return res.status(400).json({ erro: 'Informe q com 2 a 100 caracteres' });
  }

  let limite = 12;
  if (req.query.limit !== undefined) {
    limite = Number(req.query.limit);
    if (!Number.isInteger(limite) || limite < 1 || limite > 20) {
      return res.status(400).json({ erro: 'limit deve ser um inteiro de 1 a 20' });
    }
  }

  res.status(200).json(await buscarJogos(q, limite));
}));

// GET /api/games/:igdbId  ->  200 | 400 | 404 | 502 | 503
router.get('/:igdbId', asyncHandler(async (req, res) => {
  const { igdbId } = req.params;
  if (!/^\d{1,9}$/.test(igdbId)) {
    return res.status(400).json({ erro: 'igdbId deve ser um número inteiro' });
  }

  const jogo = await obterJogo(igdbId);
  if (!jogo) {
    return res.status(404).json({ erro: 'Jogo não encontrado' });
  }
  res.status(200).json(jogo);
}));

// Erros da integração: 503 = não configurada, 502 = o IGDB/Twitch falhou
router.use((err, req, res, next) => {
  if (err instanceof IgdbNaoConfiguradoError) {
    console.error(err.message);
    return res.status(503).json({ erro: 'Integração com o IGDB não configurada' });
  }
  if (err instanceof IgdbError) {
    console.error(err.message);
    return res.status(502).json({ erro: 'Falha ao consultar o IGDB' });
  }
  next(err);
});

export default router;