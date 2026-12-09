import 'dotenv/config';
import fs from 'node:fs';
import https from 'node:https';
import bcrypt from 'bcryptjs';
import app from './app.js';
import pool from './db/pool.js';

const PORT = process.env.PORT || 3000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('Defina JWT_SECRET no .env (mínimo de 32 caracteres).');
  process.exit(1);
}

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
