// Conexão com o PostgreSQL.
// Este arquivo cria um único pool de conexões, compartilhado por todo o servidor.
import pg from 'pg';

// Escolhe a configuração de conexão:
//  - Em produção (Render, Railway etc.), costuma vir DATABASE_URL, com a URL completa.
//  - Em desenvolvimento e no Docker, usamos as variáveis separadas DB_*.
// DB_SSL=true liga o SSL, exigido por alguns provedores. rejectUnauthorized: false
// aceita o certificado do provedor, que não vem de uma autoridade pública.
const config = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    };

// Um único pool compartilhado por toda a aplicação.
// Cada consulta pega uma conexão emprestada e a devolve ao terminar.
const pool = new pg.Pool(config);

export default pool;
