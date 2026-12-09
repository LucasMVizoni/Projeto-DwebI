import 'dotenv/config';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import pool from '../src/db/pool.js';

let server;
let baseUrl;

const sufixo = Date.now();
const emailUser1 = `teste1_${sufixo}@exemplo.com`;
const emailUser2 = `teste2_${sufixo}@exemplo.com`;
const emailAdmin = `admin_${sufixo}@exemplo.com`;
const senhaPadrao = 'senhaforte123';

let cookieUser1 = '';
let cookieUser2 = '';
let cookieAdmin = '';
let idUser2 = null;

async function req(caminho, { metodo = 'GET', corpo, cookie } = {}) {
  const headers = {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(`${baseUrl}${caminho}`, {
    method: metodo,
    headers,
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });

  let dados = null;
  try {
    dados = await res.json();
  } catch {
    // 204 sem corpo
  }
  return { status: res.status, dados, headers: res.headers };
}

function extrairCookie(headers) {
  const bruto = headers.get('set-cookie');
  return bruto ? bruto.split(';')[0] : '';
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [[emailUser1, emailUser2, emailAdmin]]);
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

// Cria um admin próprio para o teste: não depende de SENHA_ADMIN nem do seed.
before(async () => {
  await pool.query(
    `INSERT INTO users (nome, email, senha_hash, role) VALUES ('Admin de teste', $1, $2, 'admin')`,
    [emailAdmin, bcrypt.hashSync(senhaPadrao, 4)]
  );
});

describe('Saúde e rotas inexistentes', () => {
  it('GET /api/health responde 200', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.dados.status, 'ok');
  });

  it('GET /api/health/db responde 200', async () => {
    const r = await req('/api/health/db');
    assert.equal(r.status, 200);
    assert.equal(r.dados.status, 'ok');
  });

  it('GET /api/nao-existe responde 404', async () => {
    const r = await req('/api/nao-existe');
    assert.equal(r.status, 404);
  });
});

describe('Autenticação e perfis (400, 401, 403, 409)', () => {
  it('cadastra dois usuários (201) e recusa e-mail repetido (409)', async () => {
    const r1 = await req('/api/auth/register', {
      metodo: 'POST',
      corpo: { nome: 'Teste Um', email: emailUser1, senha: senhaPadrao },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.dados.role, 'user');

    const r2 = await req('/api/auth/register', {
      metodo: 'POST',
      corpo: { nome: 'Teste Dois', email: emailUser2, senha: senhaPadrao },
    });
    assert.equal(r2.status, 201);
    idUser2 = r2.dados.id;

    const dup = await req('/api/auth/register', {
      metodo: 'POST',
      corpo: { nome: 'Outro', email: emailUser1, senha: senhaPadrao },
    });
    assert.equal(dup.status, 409);
  });

  it('recusa cadastro inválido (400) e login errado (401)', async () => {
    const bad = await req('/api/auth/register', {
      metodo: 'POST',
      corpo: { nome: 'A', email: 'invalido', senha: '123' },
    });
    assert.equal(bad.status, 400);

    const wrong = await req('/api/auth/login', {
      metodo: 'POST',
      corpo: { email: emailUser1, senha: 'errada' },
    });
    assert.equal(wrong.status, 401);
  });

  it('faz login e valida /api/auth/me e /api/admin/users', async () => {
    const l1 = await req('/api/auth/login', {
      metodo: 'POST',
      corpo: { email: emailUser1, senha: senhaPadrao },
    });
    assert.equal(l1.status, 200);
    cookieUser1 = extrairCookie(l1.headers);

    const l2 = await req('/api/auth/login', {
      metodo: 'POST',
      corpo: { email: emailUser2, senha: senhaPadrao },
    });
    assert.equal(l2.status, 200);
    cookieUser2 = extrairCookie(l2.headers);

    const meAnon = await req('/api/auth/me');
    assert.equal(meAnon.status, 401);

    const me = await req('/api/auth/me', { cookie: cookieUser1 });
    assert.equal(me.status, 200);
    assert.equal(me.dados.email, emailUser1);

    const adminAnon = await req('/api/admin/users');
    assert.equal(adminAnon.status, 401);

    const adminUser = await req('/api/admin/users', { cookie: cookieUser1 });
    assert.equal(adminUser.status, 403);

    const lAdmin = await req('/api/auth/login', {
      metodo: 'POST',
      corpo: { email: emailAdmin, senha: senhaPadrao },
    });
    assert.equal(lAdmin.status, 200);
    cookieAdmin = extrairCookie(lAdmin.headers);

    const adminOk = await req('/api/admin/users', { cookie: cookieAdmin });
    assert.equal(adminOk.status, 200);
    assert.ok(Array.isArray(adminOk.dados));
  });
});

describe('Listas', () => {
  let listaId;

  it('cria, renomeia, protege contra outro usuário (403) e exclui', async () => {
    const criar = await req('/api/lists', {
      metodo: 'POST',
      cookie: cookieUser1,
      corpo: { nome: `Lista ${sufixo}` },
    });
    assert.equal(criar.status, 201);
    listaId = criar.dados.id;

    const dup = await req('/api/lists', {
      metodo: 'POST',
      cookie: cookieUser1,
      corpo: { nome: `Lista ${sufixo}` },
    });
    assert.equal(dup.status, 409);

    const outro = await req(`/api/lists/${listaId}`, { cookie: cookieUser2 });
    assert.equal(outro.status, 403);

    const renomear = await req(`/api/lists/${listaId}`, {
      metodo: 'PATCH',
      cookie: cookieUser1,
      corpo: { nome: `Lista Renomeada ${sufixo}` },
    });
    assert.equal(renomear.status, 200);

    const apagar = await req(`/api/lists/${listaId}`, {
      metodo: 'DELETE',
      cookie: cookieUser1,
    });
    assert.equal(apagar.status, 204);
  });
});

describe('Comunidades e posts', () => {
  let comId;

  it('lista gêneros e comunidades públicas', async () => {
    const g = await req('/api/communities/genres');
    assert.equal(g.status, 200);
    assert.ok(g.dados.includes('RPG'));

    const list = await req('/api/communities');
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.dados.comunidades));
  });

  it('cria grupo particular, gerencia pedido, post, expulsão e exclusão apenas pelo dono', async () => {
    const criar = await req('/api/communities', {
      metodo: 'POST',
      cookie: cookieUser1,
      corpo: {
        nome: `Grupo Teste ${sufixo}`,
        descricao: 'Descrição de teste',
        privada: true,
        generos: ['RPG', 'Aventura'],
      },
    });
    assert.equal(criar.status, 201);
    comId = criar.dados.id;

    // Outro usuário não pode apagar o grupo nem ver posts antes de entrar
    const apagarOutro = await req(`/api/communities/${comId}`, {
      metodo: 'DELETE',
      cookie: cookieUser2,
    });
    assert.equal(apagarOutro.status, 403);

    const postsRestrito = await req(`/api/communities/${comId}/posts`, {
      cookie: cookieUser2,
    });
    assert.equal(postsRestrito.status, 403);

    // Usuário 2 pede para entrar (202)
    const pedir = await req(`/api/communities/${comId}/join`, {
      metodo: 'POST',
      cookie: cookieUser2,
    });
    assert.equal(pedir.status, 202);

    // Dono aprova
    const aprovar = await req(`/api/communities/${comId}/requests/${idUser2}/approve`, {
      metodo: 'POST',
      cookie: cookieUser1,
    });
    assert.equal(aprovar.status, 200);

    // Usuário 2 publica no grupo
    const post = await req(`/api/communities/${comId}/posts`, {
      metodo: 'POST',
      cookie: cookieUser2,
      corpo: { conteudo: 'Olá grupo!' },
    });
    assert.equal(post.status, 201);

    // Dono expulsa usuário 2
    const expulsar = await req(`/api/communities/${comId}/members/${idUser2}`, {
      metodo: 'DELETE',
      cookie: cookieUser1,
    });
    assert.equal(expulsar.status, 204);

    // Dono apaga o grupo
    const apagar = await req(`/api/communities/${comId}`, {
      metodo: 'DELETE',
      cookie: cookieUser1,
    });
    assert.equal(apagar.status, 204);
  });
});
