import pg from 'pg';

// Em produção (Render, Railway etc.) costuma vir DATABASE_URL; em dev/Docker usamos DB_*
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

// Um único pool compartilhado por toda a aplicação
const pool = new pg.Pool(config);

export default pool;
