import crypto from 'node:crypto';
import { Router } from 'express';
import pool from '../db/pool.js';
import { asyncHandler } from '../middlewares/asyncHandler.js';
import { requireAuth, optionalAuth } from '../middlewares/auth.js';
import {
  paramId,
  paramUserId,
  paramPostId,
  paramInviteId,
  lerPaginacao,
} from '../middlewares/params.js';
import {
  obterJogos,
  IgdbError,
  IgdbNaoConfiguradoError,
} from '../services/igdb.js';
import { LISTA_GENEROS, GENEROS_SET } from '../services/traducao.js';

// Montado em /api/communities.
// Grupos podem ser públicos (qualquer logado entra) ou particulares (convite ou pedido).
// Apenas o dono do grupo pode editar, apagar o grupo, gerenciar pedidos/convites ou expulsar membros.
const router = Router();

const MAX_GENEROS = 10;
const MAX_JOGOS = 20;
const MAX_CONVITES_ATIVOS = 10;
const CODIGO_CONVITE_RE = /^[A-Za-z0-9_-]{4,32}$/;

router.param('id', paramId);
router.param('userId', paramUserId);
router.param('postId', paramPostId);
router.param('inviteId', paramInviteId);

// --- validação e auxiliares ---------------------------------------------

function validarComunidade(corpo, parcial) {
  const erros = [];
  const dados = {};

  if (!parcial || corpo.nome !== undefined) {
    if (typeof corpo.nome !== 'string' || corpo.nome.trim().length < 2 || corpo.nome.trim().length > 80) {
      erros.push('nome deve ter de 2 a 80 caracteres');
    } else {
      dados.nome = corpo.nome.trim();
    }
  }

  if (corpo.descricao !== undefined) {
    if (corpo.descricao === null) {
      dados.descricao = null;
    } else if (typeof corpo.descricao !== 'string' || corpo.descricao.length > 1000) {
      erros.push('descricao deve ser um texto de até 1000 caracteres');
    } else {
      dados.descricao = corpo.descricao.trim() || null;
    }
  }

  if (!parcial || corpo.privada !== undefined) {
    if (corpo.privada === undefined) {
      dados.privada = false;
    } else if (typeof corpo.privada !== 'boolean') {
      erros.push('privada deve ser verdadeiro ou falso');
    } else {
      dados.privada = corpo.privada;
    }
  }

  if (corpo.generos !== undefined) {
    if (!Array.isArray(corpo.generos) || corpo.generos.length > MAX_GENEROS) {
      erros.push(`generos deve ser uma lista com até ${MAX_GENEROS} itens`);
    } else {
      const invalidos = corpo.generos.filter((g) => typeof g !== 'string' || !GENEROS_SET.has(g));
      if (invalidos.length) {
        erros.push('um ou mais gêneros informados são inválidos');
      } else {
        dados.generos = [...new Set(corpo.generos)];
      }
    }
  } else if (!parcial) {
    dados.generos = [];
  }

  if (corpo.jogos !== undefined) {
    if (!Array.isArray(corpo.jogos) || corpo.jogos.length > MAX_JOGOS) {
      erros.push(`jogos deve ser uma lista com até ${MAX_JOGOS} ids`);
    } else {
      const invalidos = corpo.jogos.filter(
        (id) => !Number.isInteger(id) || id < 1 || id > 999999999
      );
      if (invalidos.length) {
        erros.push('jogos deve conter apenas ids inteiros positivos');
      } else {
        dados.jogos = [...new Set(corpo.jogos)];
      }
    }
  } else if (!parcial) {
    dados.jogos = [];
  }

  if (
    parcial &&
    corpo.nome === undefined &&
    corpo.descricao === undefined &&
    corpo.privada === undefined &&
    corpo.generos === undefined &&
    corpo.jogos === undefined
  ) {
    erros.push('informe ao menos um campo para atualizar');
  }

  return { erros, dados };
}

async function validarJogosIgdb(ids) {
  if (!ids || ids.length === 0) return null;
  const encontrados = await obterJogos(ids);
  const faltando = ids.find((id) => !encontrados.has(id));
  return faltando ?? null;
}

async function exigirComunidade(req, res) {
  const { rows } = await pool.query(
    'SELECT id, nome, descricao, privada, criador_id, criado_em FROM communities WHERE id = $1',
    [req.recursoId]
  );
  if (!rows[0]) {
    res.status(404).json({ erro: 'Comunidade não encontrada' });
    return null;
  }
  return rows[0];
}

async function exigirDono(req, res, acao = 'realizar esta ação') {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return null;
  if (comunidade.criador_id !== req.user.id) {
    res.status(403).json({ erro: `Apenas o dono do grupo pode ${acao}` });
    return null;
  }
  return comunidade;
}

async function ehMembro(communityId, userId) {
  if (!userId) return false;
  const { rows } = await pool.query(
    'SELECT 1 FROM community_members WHERE community_id = $1 AND user_id = $2',
    [communityId, userId]
  );
  return Boolean(rows[0]);
}

async function sincronizarGeneros(client, communityId, generos) {
  await client.query('DELETE FROM community_genres WHERE community_id = $1', [communityId]);
  if (generos.length > 0) {
    await client.query(
      `INSERT INTO community_genres (community_id, genero)
       SELECT $1, UNNEST($2::varchar[])`,
      [communityId, generos]
    );
  }
}

async function sincronizarJogos(client, communityId, jogos) {
  await client.query('DELETE FROM community_games WHERE community_id = $1', [communityId]);
  if (jogos.length > 0) {
    await client.query(
      `INSERT INTO community_games (community_id, igdb_id)
       SELECT $1, UNNEST($2::int[])`,
      [communityId, jogos]
    );
  }
}

function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, '\\$&');
}

// --- rotas estáticas (antes de /:id) ------------------------------------

// GET /api/communities/genres  ->  200
router.get('/genres', (req, res) => {
  res.status(200).json(LISTA_GENEROS);
});

// POST /api/communities/invites/:codigo/accept  ->  200 | 201 | 400 | 401 | 404
router.post('/invites/:codigo/accept', requireAuth, asyncHandler(async (req, res) => {
  const codigo = String(req.params.codigo || '').trim();
  if (!CODIGO_CONVITE_RE.test(codigo)) {
    return res.status(400).json({ erro: 'Código de convite inválido' });
  }

  const { rows } = await pool.query(
    `SELECT ci.community_id, c.nome
       FROM community_invites ci
       JOIN communities c ON c.id = ci.community_id
      WHERE ci.codigo = $1`,
    [codigo]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Convite inválido ou revogado' });
  }

  const { community_id, nome } = rows[0];
  const client = await pool.connect();
  let inserido;
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO community_members (community_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING
       RETURNING user_id`,
      [community_id, req.user.id]
    );
    inserido = Boolean(ins.rows[0]);
    await client.query(
      'DELETE FROM community_requests WHERE community_id = $1 AND user_id = $2',
      [community_id, req.user.id]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(inserido ? 201 : 200).json({ community_id, nome, status: 'membro' });
}));

// --- listagem e criação -------------------------------------------------

// GET /api/communities?q=&genero=&filtro=minhas&limit=20&offset=0  ->  200 | 400 | 401
router.get('/', optionalAuth, asyncHandler(async (req, res) => {
  const pag = lerPaginacao(req.query, { limitePadrao: 20, limiteMax: 50 });
  if (pag.erro) return res.status(400).json({ erro: pag.erro });

  const filtro = typeof req.query.filtro === 'string' ? req.query.filtro.trim() : '';
  if (filtro && filtro !== 'minhas') {
    return res.status(400).json({ erro: 'filtro inválido' });
  }
  if (filtro === 'minhas' && !req.user) {
    return res.status(401).json({ erro: 'Autenticação necessária para ver suas comunidades' });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const genero = typeof req.query.genero === 'string' ? req.query.genero.trim() : '';
  if (genero && !GENEROS_SET.has(genero)) {
    return res.status(400).json({ erro: 'Gênero inválido' });
  }

  const userId = req.user?.id ?? null;
  const condicoes = [];
  const whereParams = [];

  if (q) {
    whereParams.push(`%${escaparLike(q)}%`);
    const p = `$${whereParams.length}`;
    condicoes.push(`(c.nome ILIKE ${p} ESCAPE '\\' OR COALESCE(c.descricao, '') ILIKE ${p} ESCAPE '\\')`);
  }
  if (genero) {
    whereParams.push(genero);
    const p = `$${whereParams.length}`;
    condicoes.push(`EXISTS (SELECT 1 FROM community_genres cg WHERE cg.community_id = c.id AND cg.genero = ${p})`);
  }
  if (filtro === 'minhas') {
    whereParams.push(req.user.id);
    const p = `$${whereParams.length}`;
    condicoes.push(`EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = ${p})`);
  }

  const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';

  const totalRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM communities c ${where}`,
    whereParams
  );

  const listaParams = [...whereParams, userId, pag.limite, pag.offset];
  const userParam = `$${whereParams.length + 1}::int`;
  const limitParam = `$${whereParams.length + 2}`;
  const offsetParam = `$${whereParams.length + 3}`;

  const { rows } = await pool.query(
    `SELECT c.id, c.nome, c.descricao, c.privada, c.criador_id, u.nome AS criador_nome, c.criado_em,
            COALESCE((SELECT ARRAY_AGG(cg.genero ORDER BY cg.genero) FROM community_genres cg WHERE cg.community_id = c.id), '{}') AS generos,
            (SELECT COUNT(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS total_membros,
            (SELECT COUNT(*)::int FROM community_games cga WHERE cga.community_id = c.id) AS total_jogos,
            CASE WHEN ${userParam} IS NOT NULL THEN EXISTS(
              SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = ${userParam}
            ) ELSE false END AS sou_membro,
            CASE WHEN ${userParam} IS NOT NULL THEN (c.criador_id = ${userParam}) ELSE false END AS sou_dono,
            CASE WHEN ${userParam} IS NOT NULL THEN EXISTS(
              SELECT 1 FROM community_requests cr WHERE cr.community_id = c.id AND cr.user_id = ${userParam}
            ) ELSE false END AS pedido_pendente
       FROM communities c
       JOIN users u ON u.id = c.criador_id
       ${where}
      ORDER BY total_membros DESC, c.criado_em DESC, c.id DESC
      LIMIT ${limitParam} OFFSET ${offsetParam}`,
    listaParams
  );

  res.status(200).json({ total: totalRes.rows[0].total, comunidades: rows });
}));

// POST /api/communities  ->  201 | 400 | 401 | 404 | 409 | 502 | 503
router.post('/', requireAuth, asyncHandler(async (req, res) => {
  const { erros, dados } = validarComunidade(req.body ?? {}, false);
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const faltando = await validarJogosIgdb(dados.jogos);
  if (faltando) {
    return res.status(404).json({ erro: `Jogo #${faltando} não encontrado no IGDB` });
  }

  const client = await pool.connect();
  let criada;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO communities (nome, descricao, privada, criador_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nome, descricao, privada, criador_id, criado_em`,
      [dados.nome, dados.descricao ?? null, dados.privada, req.user.id]
    );
    criada = rows[0];

    await client.query(
      'INSERT INTO community_members (community_id, user_id) VALUES ($1, $2)',
      [criada.id, req.user.id]
    );
    await sincronizarGeneros(client, criada.id, dados.generos);
    await sincronizarJogos(client, criada.id, dados.jogos);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe uma comunidade com esse nome' });
    }
    throw err;
  } finally {
    client.release();
  }

  res.status(201).json({
    ...criada,
    generos: dados.generos,
    total_membros: 1,
    total_jogos: dados.jogos.length,
    sou_membro: true,
    sou_dono: true,
    pedido_pendente: false,
  });
}));

// --- detalhe, edição e exclusão -----------------------------------------

// GET /api/communities/:id  ->  200 | 400 | 404
router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const userId = req.user?.id ?? null;
  const { rows } = await pool.query(
    `SELECT c.id, c.nome, c.descricao, c.privada, c.criador_id, u.nome AS criador_nome, c.criado_em,
            COALESCE((SELECT ARRAY_AGG(cg.genero ORDER BY cg.genero) FROM community_genres cg WHERE cg.community_id = c.id), '{}') AS generos,
            (SELECT COUNT(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS total_membros,
            (SELECT COUNT(*)::int FROM community_games cga WHERE cga.community_id = c.id) AS total_jogos,
            CASE WHEN $2::int IS NOT NULL THEN EXISTS(
              SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = $2::int
            ) ELSE false END AS sou_membro,
            CASE WHEN $2::int IS NOT NULL THEN (c.criador_id = $2::int) ELSE false END AS sou_dono,
            CASE WHEN $2::int IS NOT NULL THEN EXISTS(
              SELECT 1 FROM community_requests cr WHERE cr.community_id = c.id AND cr.user_id = $2::int
            ) ELSE false END AS pedido_pendente
       FROM communities c
       JOIN users u ON u.id = c.criador_id
      WHERE c.id = $1`,
    [req.recursoId, userId]
  );

  const comunidade = rows[0];
  if (!comunidade) {
    return res.status(404).json({ erro: 'Comunidade não encontrada' });
  }

  const temAcesso = !comunidade.privada || comunidade.sou_membro;
  if (!temAcesso) {
    return res.status(200).json({
      ...comunidade,
      acesso_restrito: true,
      jogos: [],
      membros: [],
    });
  }

  const gameRows = await pool.query(
    `SELECT igdb_id, adicionado_em
       FROM community_games
      WHERE community_id = $1
      ORDER BY adicionado_em DESC, igdb_id DESC`,
    [comunidade.id]
  );

  let jogosMap = new Map();
  if (gameRows.rows.length > 0) {
    try {
      jogosMap = await obterJogos(gameRows.rows.map((g) => g.igdb_id));
    } catch (err) {
      if (!(err instanceof IgdbError || err instanceof IgdbNaoConfiguradoError)) throw err;
      console.error(err.message);
    }
  }

  const membrosRes = await pool.query(
    `SELECT u.id, u.nome, cm.entrou_em
       FROM community_members cm
       JOIN users u ON u.id = cm.user_id
      WHERE cm.community_id = $1
      ORDER BY (u.id = $2) DESC, cm.entrou_em ASC`,
    [comunidade.id, comunidade.criador_id]
  );

  res.status(200).json({
    ...comunidade,
    acesso_restrito: false,
    jogos: gameRows.rows.map((g) => ({
      igdb_id: g.igdb_id,
      jogo: jogosMap.get(g.igdb_id) ?? null,
    })),
    membros: membrosRes.rows.map((m) => ({
      ...m,
      dono: m.id === comunidade.criador_id,
    })),
  });
}));

// PATCH /api/communities/:id  ->  200 | 400 | 401 | 403 | 404 | 409 | 502 | 503
router.patch('/:id', requireAuth, asyncHandler(async (req, res) => {
  const corpo = req.body ?? {};
  const { erros, dados } = validarComunidade(corpo, true);
  if (erros.length) {
    return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
  }

  const atual = await exigirDono(req, res, 'editar o grupo');
  if (!atual) return;

  if (dados.jogos !== undefined) {
    const faltando = await validarJogosIgdb(dados.jogos);
    if (faltando) {
      return res.status(404).json({ erro: `Jogo #${faltando} não encontrado no IGDB` });
    }
  }

  const nome = dados.nome ?? atual.nome;
  const descricao = corpo.descricao !== undefined ? dados.descricao : atual.descricao;
  const privada = dados.privada ?? atual.privada;

  const client = await pool.connect();
  let atualizada;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE communities SET nome = $2, descricao = $3, privada = $4
        WHERE id = $1
       RETURNING id, nome, descricao, privada, criador_id, criado_em`,
      [atual.id, nome, descricao, privada]
    );
    atualizada = rows[0];

    if (dados.generos !== undefined) {
      await sincronizarGeneros(client, atual.id, dados.generos);
    }
    if (dados.jogos !== undefined) {
      await sincronizarJogos(client, atual.id, dados.jogos);
    }
    if (atual.privada && !privada) {
      await client.query('DELETE FROM community_requests WHERE community_id = $1', [atual.id]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe uma comunidade com esse nome' });
    }
    throw err;
  } finally {
    client.release();
  }

  res.status(200).json(atualizada);
}));

// DELETE /api/communities/:id  ->  204 | 400 | 401 | 403 | 404
router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'apagar o grupo');
  if (!comunidade) return;

  await pool.query('DELETE FROM communities WHERE id = $1', [comunidade.id]);
  res.status(204).end();
}));

// --- entrada, saída e expulsão ------------------------------------------

// POST /api/communities/:id/join  ->  200 | 201 | 202 | 400 | 401 | 403 | 404
// Público: entra direto (201). Particular: entra com { codigo } (201) ou cria pedido (202).
router.post('/:id/join', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  if (await ehMembro(comunidade.id, req.user.id)) {
    return res.status(200).json({ status: 'membro' });
  }

  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';

  if (comunidade.privada && !codigo) {
    await pool.query(
      `INSERT INTO community_requests (community_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [comunidade.id, req.user.id]
    );
    return res.status(202).json({ status: 'pendente' });
  }

  if (comunidade.privada && codigo) {
    if (!CODIGO_CONVITE_RE.test(codigo)) {
      return res.status(403).json({ erro: 'Código de convite inválido' });
    }
    const convite = await pool.query(
      'SELECT id FROM community_invites WHERE community_id = $1 AND codigo = $2',
      [comunidade.id, codigo]
    );
    if (!convite.rows[0]) {
      return res.status(403).json({ erro: 'Código de convite inválido para este grupo' });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO community_members (community_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [comunidade.id, req.user.id]
    );
    await client.query(
      'DELETE FROM community_requests WHERE community_id = $1 AND user_id = $2',
      [comunidade.id, req.user.id]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(201).json({ status: 'membro' });
}));

// DELETE /api/communities/:id/members/me  ->  204 | 400 | 401 | 404
router.delete('/:id/members/me', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  if (comunidade.criador_id === req.user.id) {
    return res.status(400).json({ erro: 'O dono não pode sair do próprio grupo; apague-o se desejar' });
  }

  const { rows } = await pool.query(
    'DELETE FROM community_members WHERE community_id = $1 AND user_id = $2 RETURNING user_id',
    [comunidade.id, req.user.id]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Você não participa desta comunidade' });
  }
  res.status(204).end();
}));

// DELETE /api/communities/:id/members/:userId  ->  204 | 400 | 401 | 403 | 404
// Expulsar alguém: apenas o dono do grupo pode expulsar, e só do grupo que é dono.
router.delete('/:id/members/:userId', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'expulsar membros');
  if (!comunidade) return;

  if (req.targetUserId === req.user.id) {
    return res.status(400).json({ erro: 'Você não pode se expulsar do próprio grupo' });
  }

  const { rows } = await pool.query(
    'DELETE FROM community_members WHERE community_id = $1 AND user_id = $2 RETURNING user_id',
    [comunidade.id, req.targetUserId]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Usuário não é membro desta comunidade' });
  }
  res.status(204).end();
}));

// --- pedidos de entrada (grupos particulares) ---------------------------

// GET /api/communities/:id/requests  ->  200 | 400 | 401 | 403 | 404
router.get('/:id/requests', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'ver os pedidos de entrada');
  if (!comunidade) return;

  const { rows } = await pool.query(
    `SELECT cr.user_id, u.nome, cr.criado_em
       FROM community_requests cr
       JOIN users u ON u.id = cr.user_id
      WHERE cr.community_id = $1
      ORDER BY cr.criado_em ASC`,
    [comunidade.id]
  );
  res.status(200).json(rows);
}));

// POST /api/communities/:id/requests/:userId/approve  ->  200 | 400 | 401 | 403 | 404
router.post('/:id/requests/:userId/approve', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'aprovar pedidos');
  if (!comunidade) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const del = await client.query(
      'DELETE FROM community_requests WHERE community_id = $1 AND user_id = $2 RETURNING user_id',
      [comunidade.id, req.targetUserId]
    );
    if (!del.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erro: 'Pedido não encontrado' });
    }
    await client.query(
      `INSERT INTO community_members (community_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [comunidade.id, req.targetUserId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(200).json({ status: 'aprovado' });
}));

// DELETE /api/communities/:id/requests/:userId  ->  204 | 400 | 401 | 403 | 404
// O dono recusa qualquer pedido; o próprio usuário pode cancelar seu pedido.
router.delete('/:id/requests/:userId', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  const ehDono = comunidade.criador_id === req.user.id;
  const ehProprio = req.targetUserId === req.user.id;
  if (!ehDono && !ehProprio) {
    return res.status(403).json({ erro: 'Apenas o dono do grupo ou o solicitante pode remover o pedido' });
  }

  const { rows } = await pool.query(
    'DELETE FROM community_requests WHERE community_id = $1 AND user_id = $2 RETURNING user_id',
    [comunidade.id, req.targetUserId]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Pedido não encontrado' });
  }
  res.status(204).end();
}));

// --- convites (grupos particulares) -------------------------------------

// GET /api/communities/:id/invites  ->  200 | 400 | 401 | 403 | 404
router.get('/:id/invites', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'gerenciar convites');
  if (!comunidade) return;

  const { rows } = await pool.query(
    `SELECT id, codigo, criado_em
       FROM community_invites
      WHERE community_id = $1
      ORDER BY criado_em DESC`,
    [comunidade.id]
  );
  res.status(200).json(rows);
}));

// POST /api/communities/:id/invites  ->  201 | 400 | 401 | 403 | 404
router.post('/:id/invites', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'gerar convites');
  if (!comunidade) return;

  const total = await pool.query(
    'SELECT COUNT(*)::int AS total FROM community_invites WHERE community_id = $1',
    [comunidade.id]
  );
  if (total.rows[0].total >= MAX_CONVITES_ATIVOS) {
    return res.status(400).json({ erro: `Limite de ${MAX_CONVITES_ATIVOS} convites ativos por comunidade` });
  }

  const codigo = crypto.randomBytes(6).toString('base64url');
  const { rows } = await pool.query(
    `INSERT INTO community_invites (community_id, codigo, criado_por)
     VALUES ($1, $2, $3)
     RETURNING id, codigo, criado_em`,
    [comunidade.id, codigo, req.user.id]
  );
  res.status(201).json(rows[0]);
}));

// DELETE /api/communities/:id/invites/:inviteId  ->  204 | 400 | 401 | 403 | 404
router.delete('/:id/invites/:inviteId', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirDono(req, res, 'revogar convites');
  if (!comunidade) return;

  const { rows } = await pool.query(
    'DELETE FROM community_invites WHERE id = $1 AND community_id = $2 RETURNING id',
    [req.inviteId, comunidade.id]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Convite não encontrado' });
  }
  res.status(204).end();
}));

// --- publicações (posts) ------------------------------------------------

// GET /api/communities/:id/posts?limit=20&offset=0  ->  200 | 400 | 401 | 403 | 404
router.get('/:id/posts', optionalAuth, asyncHandler(async (req, res) => {
  const pag = lerPaginacao(req.query, { limitePadrao: 20, limiteMax: 50 });
  if (pag.erro) return res.status(400).json({ erro: pag.erro });

  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  if (comunidade.privada) {
    if (!req.user) {
      return res.status(401).json({ erro: 'Entre para acessar esta comunidade particular' });
    }
    if (!(await ehMembro(comunidade.id, req.user.id))) {
      return res.status(403).json({ erro: 'Apenas membros podem ver as publicações deste grupo particular' });
    }
  }

  const totalRes = await pool.query(
    'SELECT COUNT(*)::int AS total FROM posts WHERE community_id = $1',
    [comunidade.id]
  );
  const { rows } = await pool.query(
    `SELECT p.id, p.community_id, p.user_id, u.nome AS autor, p.conteudo, p.criado_em
       FROM posts p
       JOIN users u ON u.id = p.user_id
      WHERE p.community_id = $1
      ORDER BY p.criado_em DESC, p.id DESC
      LIMIT $2 OFFSET $3`,
    [comunidade.id, pag.limite, pag.offset]
  );

  res.status(200).json({ total: totalRes.rows[0].total, posts: rows });
}));

// POST /api/communities/:id/posts  ->  201 | 400 | 401 | 403 | 404
router.post('/:id/posts', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  if (!(await ehMembro(comunidade.id, req.user.id))) {
    return res.status(403).json({ erro: 'Entre na comunidade para publicar' });
  }

  const conteudo = typeof req.body?.conteudo === 'string' ? req.body.conteudo.trim() : '';
  if (conteudo.length < 1 || conteudo.length > 2000) {
    return res.status(400).json({ erro: 'conteudo deve ter de 1 a 2000 caracteres' });
  }

  const { rows } = await pool.query(
    `INSERT INTO posts (community_id, user_id, conteudo)
     VALUES ($1, $2, $3)
     RETURNING id, community_id, user_id, conteudo, criado_em`,
    [comunidade.id, req.user.id, conteudo]
  );

  const autorRes = await pool.query('SELECT nome FROM users WHERE id = $1', [req.user.id]);
  res.status(201).json({ ...rows[0], autor: autorRes.rows[0]?.nome ?? 'Usuário' });
}));

// DELETE /api/communities/:id/posts/:postId  ->  204 | 400 | 401 | 403 | 404
// Autor do post ou dono da comunidade pode apagar o post.
router.delete('/:id/posts/:postId', requireAuth, asyncHandler(async (req, res) => {
  const comunidade = await exigirComunidade(req, res);
  if (!comunidade) return;

  const { rows } = await pool.query(
    'SELECT user_id FROM posts WHERE id = $1 AND community_id = $2',
    [req.postId, comunidade.id]
  );
  if (!rows[0]) {
    return res.status(404).json({ erro: 'Publicação não encontrada' });
  }

  if (rows[0].user_id !== req.user.id && comunidade.criador_id !== req.user.id) {
    return res.status(403).json({ erro: 'Você só pode apagar suas publicações ou publicações do seu grupo' });
  }

  await pool.query('DELETE FROM posts WHERE id = $1', [req.postId]);
  res.status(204).end();
}));

export default router;
