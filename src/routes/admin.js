// Rotas exclusivas do administrador. Montadas em /api/admin.
import { Router } from 'express';
import pool from '../db/pool.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth, requireAdmin } from '../middlewares/auth.js';

const router = Router();

// Tudo abaixo exige login (401) e perfil admin (403)
router.use(requireAuth, requireAdmin);

// GET /api/admin/users  ->  200 | 401 | 403
// Lista todos os usuários. Não inclui o hash da senha.
router.get('/users', asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, nome, email, role, criado_em FROM users ORDER BY id'
  );
  res.status(200).json(rows);
}));

export default router;
