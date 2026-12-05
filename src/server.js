import 'dotenv/config';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pool from './db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares globais
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Rotas de teste
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', app: 'GamerIndex BR' });
});

app.get('/api/health/db', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS usuarios FROM users');
    res.status(200).json({ status: 'ok', ...rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ erro: 'Falha ao conectar no banco' });
  }
});

// Servidor HTTPS
const options = {
  key: fs.readFileSync(process.env.SSL_KEY),
  cert: fs.readFileSync(process.env.SSL_CERT),
};

https.createServer(options, app).listen(PORT, () => {
  console.log(`GamerIndex BR rodando em https://localhost:${PORT}`);
});