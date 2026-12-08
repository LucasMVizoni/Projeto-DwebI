import 'dotenv/config';
import fs from 'node:fs';
import https from 'node:https';
import app from './app.js';

const PORT = process.env.PORT || 3000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('Defina JWT_SECRET no .env (mínimo de 32 caracteres).');
  process.exit(1);
}

// Servidor HTTPS
const options = {
  key: fs.readFileSync(process.env.SSL_KEY),
  cert: fs.readFileSync(process.env.SSL_CERT),
};

https.createServer(options, app).listen(PORT, () => {
  console.log(`GamerIndex BR rodando em https://localhost:${PORT}`);
});