import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import pool from './db/pool.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import gamesRoutes from './routes/games.js';
import reviewsRoutes from './routes/reviews.js';
import listsRoutes from './routes/lists.js';
import communitiesRoutes from './routes/communities.js';
import { IgdbError, IgdbNaoConfiguradoError } from './services/igdb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Middlewares globais
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Rotas de teste
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', app: 'GamerIndex BR' });
});

app.get('/api/health/db', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS usuarios FROM users');
    res.status(200).json({ status: 'ok', ...rows[0] });
  } catch (err) {
    next(err);
  }
});

// Rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/games', gamesRoutes);
app.use('/api/lists', listsRoutes);
app.use('/api/communities', communitiesRoutes);
app.use('/api', reviewsRoutes); // /api/games/:igdbId/reviews e /api/reviews/:id

// 404 para qualquer /api/... que não existe
app.use('/api', (req, res) => {
  res.status(404).json({ erro: 'Rota não encontrada' });
});

// Tratador de erros
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON inválido' });
  }
  // Integração com o IGDB: 503 = não configurada, 502 = o IGDB/Twitch falhou
  if (err instanceof IgdbNaoConfiguradoError) {
    console.error(err.message);
    return res.status(503).json({ erro: 'Integração com o IGDB não configurada' });
  }
  if (err instanceof IgdbError) {
    console.error(err.message);
    return res.status(502).json({ erro: 'Falha ao consultar o IGDB' });
  }
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor' });
});

export default app;