import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../db/pool.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { COOKIE_NAME, requireAuth } from '../middlewares/auth.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_TTL_SECONDS = 2 * 60 * 60; // 2 horas

// Hash falso, usado para o login gastar o mesmo tempo quando o e-mail não existe
const DUMMY_HASH = bcrypt.hashSync('senha-que-nao-existe', 10);

// HttpOnly: o JavaScript da página não consegue ler o cookie
// Secure: só trafega por HTTPS
// SameSite=Lax: não é enviado em requisições vindas de outros sites
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };

// POST /api/auth/register  ->  201 | 400 | 409
router.post('/register', asyncHandler(async (req, res) => {
  const { nome, email, senha } = req.body ?? {};

  const erros = [];
  if (typeof nome !== 'string' || nome.trim().length < 2 || nome.trim().length > 80) {
    erros.push('nome deve ter entre 2 e 80 caracteres');
  }
  if (typeof email !== 'string' || email.length > 120 || !EMAIL_RE.test(email.trim())) {
    erros.push('e-mail inválido');
  }
  // bcrypt só considera os primeiros 72 bytes da senha
  if (typeof senha !== 'string' || senha.length < 8 || Buffer.byteLength(senha) > 72) {
    erros.push('senha deve ter no mínimo 8 caracteres (e no máximo 72 bytes)');
  }
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const hash = await bcrypt.hash(senha, 10);

  try {
    // O perfil NÃO vem do corpo da requisição: todo cadastro novo é 'user'
    const { rows } = await pool.query(
      `INSERT INTO users (nome, email, senha_hash)
       VALUES ($1, $2, $3)
       RETURNING id, nome, email, role, criado_em`,
      [nome.trim(), email.trim().toLowerCase(), hash]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') { // violação de UNIQUE (e-mail repetido)
      return res.status(409).json({ erro: 'E-mail já cadastrado' });
    }
    throw err;
  }
}));

// POST /api/auth/login  ->  200 | 400 | 401
router.post('/login', asyncHandler(async (req, res) => {
  const { email, senha } = req.body ?? {};

  if (typeof email !== 'string' || typeof senha !== 'string' || !email || !senha) {
    return res.status(400).json({ erro: 'Informe e-mail e senha' });
  }

  const { rows } = await pool.query(
    'SELECT id, nome, email, role, senha_hash FROM users WHERE email = $1',
    [email.trim().toLowerCase()]
  );
  const user = rows[0];

  const senhaOk = await bcrypt.compare(senha, user ? user.senha_hash : DUMMY_HASH);

  // Mesma resposta para "e-mail não existe" e "senha errada"
  if (!user || !senhaOk) {
    return res.status(401).json({ erro: 'E-mail ou senha inválidos' });
  }

  const token = jwt.sign({ role: user.role }, process.env.JWT_SECRET, {
    subject: String(user.id),
    expiresIn: TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });

  res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: TOKEN_TTL_SECONDS * 1000 });

  const { senha_hash, ...publico } = user;
  res.status(200).json(publico);
}));

// POST /api/auth/logout  ->  204
router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.status(204).end();
});

// GET /api/auth/me  ->  200 | 401
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, nome, email, role, criado_em FROM users WHERE id = $1',
    [req.user.id]
  );
  if (!rows[0]) { // usuário foi apagado depois de gerar o token
    res.clearCookie(COOKIE_NAME, cookieOptions);
    return res.status(401).json({ erro: 'Sessão inválida' });
  }
  res.status(200).json(rows[0]);
}));

export default router;