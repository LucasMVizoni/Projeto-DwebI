import { Router } from 'express';
import pool from '../db/pool.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth } from '../middlewares/auth.js';
import { paramIgdbId, paramId, lerPaginacao } from '../middlewares/params.js';
import {
  obterJogo,
  obterJogos,
  IgdbError,
  IgdbNaoConfiguradoError,
} from '../services/igdb.js';

// Montado em /api/lists. Todas as rotas exigem login (401) e só o dono mexe na lista (403).
const router = Router();

const MAX_LISTAS_POR_USUARIO = 50;

router.use(requireAuth);
router.param('id', paramId);
router.param('igdbId', paramIgdbId);

// Valida nome e descrição. "parcial" é para o PATCH, em que os campos são opcionais.
function validarCampos(corpo, parcial) {
  const erros = [];
  const dados = {};

  if (!parcial || corpo.nome !== undefined) {
    if (typeof corpo.nome !== 'string' || corpo.nome.trim().length < 1 || corpo.nome.trim().length > 80) {
      erros.push('nome deve ter de 1 a 80 caracteres');
    } else {
      dados.nome = corpo.nome.trim();
    }
  }

  if (corpo.descricao !== undefined) {
    if (corpo.descricao === null) {
      dados.descricao = null;
    } else if (typeof corpo.descricao !== 'string' || corpo.descricao.length > 500) {
      erros.push('descricao deve ser um texto de até 500 caracteres');
    } else {
      dados.descricao = corpo.descricao.trim() || null;
    }
  }

  if (parcial && corpo.nome === undefined && corpo.descricao === undefined) {
    erros.push('informe nome e/ou descricao');
  }

  return { erros, dados };
}

// Busca a lista e confere o dono. Se algo estiver errado, já responde (404/403) e devolve null.
async function buscarLista(req, res) {
  const { rows } = await pool.query(
    'SELECT id, user_id, nome, descricao, criado_em FROM lists WHERE id = $1',
    [req.recursoId]
  );
  if (!rows[0]) {
    res.status(404).json({ erro: 'Lista não encontrada' });
    return null;
  }
  if (rows[0].user_id !== req.user.id) {
    res.status(403).json({ erro: 'Esta lista pertence a outro usuário' });
    return null;
  }
  return rows[0];
}

function publica(lista) {
  const { user_id, ...resto } = lista;
  return resto;
}

// GET /api/lists[?igdbId=]  ->  200 | 400 | 401
// Minhas listas. Com igdbId, cada lista traz "contem": se aquele jogo já está nela.
router.get('/', asyncHandler(async (req, res) => {
  let igdbId = null;
  if (req.query.igdbId !== undefined) {
    if (typeof req.query.igdbId !== 'string' || !/^\d{1,9}$/.test(req.query.igdbId)) {
      return res.status(400).json({ erro: 'igdbId deve ser um número inteiro positivo' });
    }
    igdbId = Number(req.query.igdbId);
  }

  const { rows } = await pool.query(
    `SELECT l.id, l.nome, l.descricao, l.criado_em,
            COUNT(li.igdb_id)::int AS total,
            COALESCE(BOOL_OR(li.igdb_id = $2::int), false) AS contem
       FROM lists l
       LEFT JOIN list_items li ON li.list_id = l.id
      WHERE l.user_id = $1
      GROUP BY l.id
      ORDER BY l.criado_em, l.id`,
    [req.user.id, igdbId]
  );
  res.status(200).json(rows);
}));

// POST /api/lists  ->  201 | 400 | 401 | 409
router.post('/', asyncHandler(async (req, res) => {
  const { erros, dados } = validarCampos(req.body ?? {}, false);
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const contagem = await pool.query('SELECT COUNT(*)::int AS total FROM lists WHERE user_id = $1', [req.user.id]);
  if (contagem.rows[0].total >= MAX_LISTAS_POR_USUARIO) {
    return res.status(400).json({ erro: `Limite de ${MAX_LISTAS_POR_USUARIO} listas por usuário` });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO lists (user_id, nome, descricao) VALUES ($1, $2, $3)
       RETURNING id, nome, descricao, criado_em`,
      [req.user.id, dados.nome, dados.descricao ?? null]
    );
    res.status(201).json({ ...rows[0], total: 0 });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Você já tem uma lista com esse nome' });
    }
    throw err;
  }
}));

// GET /api/lists/:id?limit=20&offset=0  ->  200 | 400 | 401 | 403 | 404
// A lista e seus jogos, mais recentes primeiro. Os dados de cada jogo vêm do IGDB
// (uma consulta em lote). Se o IGDB falhar, a lista ainda abre, com "jogo": null.
router.get('/:id', asyncHandler(async (req, res) => {
  const pag = lerPaginacao(req.query, { limitePadrao: 20, limiteMax: 50 });
  if (pag.erro) return res.status(400).json({ erro: pag.erro });

  const lista = await buscarLista(req, res);
  if (!lista) return;

  const total = await pool.query('SELECT COUNT(*)::int AS total FROM list_items WHERE list_id = $1', [lista.id]);
  const itens = await pool.query(
    `SELECT igdb_id, adicionado_em FROM list_items
      WHERE list_id = $1
      ORDER BY adicionado_em DESC, igdb_id DESC
      LIMIT $2 OFFSET $3`,
    [lista.id, pag.limite, pag.offset]
  );

  let jogos = new Map();
  try {
    jogos = await obterJogos(itens.rows.map((item) => item.igdb_id));
  } catch (err) {
    if (!(err instanceof IgdbError || err instanceof IgdbNaoConfiguradoError)) throw err;
    console.error(err.message);
  }

  res.status(200).json({
    ...publica(lista),
    total: total.rows[0].total,
    itens: itens.rows.map((item) => ({
      igdb_id: item.igdb_id,
      adicionado_em: item.adicionado_em,
      jogo: jogos.get(item.igdb_id) ?? null,
    })),
  });
}));

// PATCH /api/lists/:id  ->  200 | 400 | 401 | 403 | 404 | 409
router.patch('/:id', asyncHandler(async (req, res) => {
  const corpo = req.body ?? {};
  const { erros, dados } = validarCampos(corpo, true);
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const lista = await buscarLista(req, res);
  if (!lista) return;

  const nome = dados.nome ?? lista.nome;
  const descricao = corpo.descricao !== undefined ? dados.descricao : lista.descricao;

  try {
    const { rows } = await pool.query(
      `UPDATE lists SET nome = $2, descricao = $3 WHERE id = $1
       RETURNING id, nome, descricao, criado_em`,
      [lista.id, nome, descricao]
    );
    res.status(200).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Você já tem uma lista com esse nome' });
    }
    throw err;
  }
}));

// DELETE /api/lists/:id  ->  204 | 401 | 403 | 404
router.delete('/:id', asyncHandler(async (req, res) => {
  const lista = await buscarLista(req, res);
  if (!lista) return;

  await pool.query('DELETE FROM lists WHERE id = $1', [lista.id]); // os itens saem junto (CASCADE)
  res.status(204).end();
}));

// PUT /api/lists/:id/items/:igdbId  ->  201 (adicionou) | 200 (já estava) | 400 | 401 | 403 | 404 | 502 | 503
router.put('/:id/items/:igdbId', asyncHandler(async (req, res) => {
  const lista = await buscarLista(req, res);
  if (!lista) return;

  const jogo = await obterJogo(req.igdbId);
  if (!jogo) return res.status(404).json({ erro: 'Jogo não encontrado' });

  const { rows } = await pool.query(
    `INSERT INTO list_items (list_id, igdb_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING
     RETURNING igdb_id, adicionado_em`,
    [lista.id, req.igdbId]
  );

  if (rows[0]) return res.status(201).json(rows[0]);
  res.status(200).json({ igdb_id: req.igdbId });
}));

// DELETE /api/lists/:id/items/:igdbId  ->  204 | 401 | 403 | 404
router.delete('/:id/items/:igdbId', asyncHandler(async (req, res) => {
  const lista = await buscarLista(req, res);
  if (!lista) return;

  const { rows } = await pool.query(
    'DELETE FROM list_items WHERE list_id = $1 AND igdb_id = $2 RETURNING igdb_id',
    [lista.id, req.igdbId]
  );
  if (!rows[0]) return res.status(404).json({ erro: 'O jogo não está nesta lista' });
  res.status(204).end();
}));

export default router;