// Ponto de entrada do servidor.
// Carrega o .env, confere a configuração, cria o admin (se houver SENHA_ADMIN) e sobe o servidor.
import 'dotenv/config';
import fs from 'node:fs';
import https from 'node:https';
import bcrypt from 'bcryptjs';
import app from './app.js';
import pool from './db/pool.js';

const PORT = process.env.PORT || 3000;

// Sem um segredo forte, qualquer um poderia forjar um token. Por isso o servidor não sobe.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('Defina JWT_SECRET no .env (mínimo de 32 caracteres).');
  process.exit(1);
}

// Cria ou atualiza o usuário administrador com a senha de SENHA_ADMIN.
// Se a variável não existir, não faz nada. Roda a cada inicialização, então a senha
// do admin sempre bate com o valor atual de SENHA_ADMIN.
async function garantirAdmin() {
  const senha = process.env.SENHA_ADMIN;
  if (!senha) return;
  const hash = await bcrypt.hash(senha, 10);
  await pool.query(
    `INSERT INTO users (nome, email, senha_hash, role)
     VALUES ('Administrador', 'admin@gamerindex.br', $1, 'admin')
     ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, role = 'admin'`,
    [hash]
  );
}

await garantirAdmin();

// Com SSL_KEY e SSL_CERT definidos, sobe em HTTPS (desenvolvimento local, com mkcert).
const temCertificados = Boolean(process.env.SSL_KEY && process.env.SSL_CERT);

if (temCertificados) {
  const options = {
    key: fs.readFileSync(process.env.SSL_KEY),
    cert: fs.readFileSync(process.env.SSL_CERT),
  };

  https.createServer(options, app).listen(PORT, () => {
    console.log(`GamerIndex BR rodando em https://localhost:${PORT}`);
  });
} else {
  // Em produção (Render, Railway etc.), o HTTPS é terminado pelo proxy da plataforma
  app.listen(PORT, () => {
    console.log(`GamerIndex BR rodando na porta ${PORT} (HTTP)`);
  });
}
