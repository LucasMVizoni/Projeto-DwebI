// Rotas de listas pessoais ("quero jogar", "favoritos" etc.). Montadas em /api/lists.
// O banco guarda só o nome da lista e os igdb_id dos jogos; os dados dos jogos vêm do IGDB.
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

// Limite de listas por usuário, para evitar abuso
const MAX_LISTAS_POR_USUARIO = 50;

router.use(requireAuth); // todas as rotas abaixo exigem login
router.param('id', paramId);
router.param('igdbId', paramIgdbId);

// Valida nome e descrição. "parcial" é para o PATCH, em que os campos são opcionais.
// Devolve { erros, dados }: erros é a lista de problemas; dados são os valores já limpos.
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

// Busca a lista pelo id em req.recursoId e confere se ela é do usuário logado.
// Se não existir (404) ou for de outro usuário (403), responde aqui e devolve null.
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

// Remove user_id da lista antes de devolvê-la ao cliente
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

  // Conta os itens de cada lista e, se igdbId foi enviado, marca se o jogo está nela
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
// Cria uma lista vazia. Nome repetido para o mesmo usuário dá 409.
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
    if (err.code === '23505') { // violação de UNIQUE (user_id, nome)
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

  // Total de itens (para a paginação) e a página de itens (só os igdb_id)
  const total = await pool.query('SELECT COUNT(*)::int AS total FROM list_items WHERE list_id = $1', [lista.id]);
  const itens = await pool.query(
    `SELECT igdb_id, adicionado_em FROM list_items
      WHERE list_id = $1
      ORDER BY adicionado_em DESC, igdb_id DESC
      LIMIT $2 OFFSET $3`,
    [lista.id, pag.limite, pag.offset]
  );

  // Busca os dados dos jogos no IGDB de uma vez. Se falhar, segue sem eles.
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
      jogo: jogos.get(item.igdb_id) ?? null, // null quando o IGDB não respondeu para este jogo
    })),
  });
}));

// PATCH /api/lists/:id  ->  200 | 400 | 401 | 403 | 404 | 409
// Altera nome e/ou descrição. Campos que não vierem continuam como estavam.
router.patch('/:id', asyncHandler(async (req, res) => {
  const corpo = req.body ?? {};
  const { erros, dados } = validarCampos(corpo, true);
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const lista = await buscarLista(req, res);
  if (!lista) return;

  // Usa o valor novo quando ele veio, senão mantém o atual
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
// Apaga a lista. Os itens são apagados junto, pelo ON DELETE CASCADE do banco.
router.delete('/:id', asyncHandler(async (req, res) => {
  const lista = await buscarLista(req, res);
  if (!lista) return;

  await pool.query('DELETE FROM lists WHERE id = $1', [lista.id]); // os itens saem junto (CASCADE)
  res.status(204).end();
}));

// PUT /api/lists/:id/items/:igdbId  ->  201 (adicionou) | 200 (já estava) | 400 | 401 | 403 | 404 | 502 | 503
// Adiciona um jogo à lista. Antes confere no IGDB que o jogo existe.
router.put('/:id/items/:igdbId', asyncHandler(async (req, res) => {
  const lista = await buscarLista(req, res);
  if (!lista) return;

  const jogo = await obterJogo(req.igdbId);
  if (!jogo) return res.status(404).json({ erro: 'Jogo não encontrado' });

  // ON CONFLICT DO NOTHING: se o jogo já estava na lista, RETURNING volta vazio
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
// Remove um jogo da lista. Se o jogo não estava lá, responde 404.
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
