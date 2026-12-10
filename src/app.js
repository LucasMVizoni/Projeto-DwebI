// Configuração do Express: middlewares, rotas, 404 e tratador de erros.
// Não sobe o servidor (isso é feito em server.js), o que permite testar a app sem porta.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pool from './db/pool.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import gamesRoutes from './routes/games.js';
import reviewsRoutes from './routes/reviews.js';
import listsRoutes from './routes/lists.js';
import communitiesRoutes from './routes/communities.js';
import { IgdbError, IgdbNaoConfiguradoError } from './services/igdb.js';

// Caminho da pasta do projeto, usado para servir a pasta public/
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Middlewares globais
// Atrás de um proxy (Render, Railway), o IP real vem no X-Forwarded-For.
// Só ative com TRUST_PROXY=1, senão o cliente poderia forjar esse cabeçalho.
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use(express.json()); // lê corpos JSON
app.use(cookieParser()); // lê os cookies para req.cookies
app.use(express.static(path.join(__dirname, '..', 'public'))); // entrega o frontend

// Rotas de diagnóstico, usadas pelo Render e para testar a conexão com o banco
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
// Limite contra tentativas de adivinhar senha: conta só as respostas de erro
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000, // janela de 15 minutos
  limit: 10,                 // até 10 falhas por IP na janela
  skipSuccessfulRequests: true, // logins certos não contam
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { erro: 'Muitas tentativas de login. Tente de novo em alguns minutos.' },
});
app.use('/api/auth/login', limiteLogin); // o limite vale só para o login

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

// Tratador de erros. Recebe tudo que foi passado para next(err).
// Este é o único lugar que decide o status de erros inesperados.
app.use((err, req, res, next) => {
  // JSON com sintaxe errada no corpo da requisição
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
  // Qualquer outro erro: registra no console e responde 500 sem detalhes para o cliente
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor' });
});

export default app;
