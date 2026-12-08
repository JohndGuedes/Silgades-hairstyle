// API local para validar antes de publicar (npm run dev): usa o .env.local, porta 3334 e banco salao_teste.
// Cria o banco na primeira vez, aplica as migrações e garante as contas de teste. Não envia e-mails.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import bcrypt from 'bcryptjs';
import pg from 'pg';

// O arquivo vence qualquer variável já definida no terminal (ex.: uma de produção).
const env = { ...process.env, ...parseEnv(readFileSync('.env.local', 'utf8')) };
const url = new URL(env.DATABASE_URL);
const name = url.pathname.slice(1);
if (env.APP_ENV !== 'local' || name !== 'salao_teste') {
  console.error('O .env.local precisa ter APP_ENV=local e o banco salao_teste. Nada foi iniciado.');
  process.exit(1);
}

const server = new URL(url);
server.pathname = '/postgres';
const admin = new pg.Client({ connectionString: server.href });
await admin.connect();
const has = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
if (!has.rowCount) await admin.query('CREATE DATABASE salao_teste');
await admin.end();

const tsx = 'node_modules/tsx/dist/cli.mjs';
for (const f of ['src/migrate.ts', 'src/seed.ts']) {
  const r = spawnSync(process.execPath, [tsx, f], { env, stdio: 'inherit' });
  if (r.status) process.exit(r.status);
}

const db = new pg.Client({ connectionString: url.href });
await db.connect();
if (!(await db.query(`SELECT 1 FROM users WHERE email = 'cliente@example.com'`)).rowCount) {
  await db.query(
    `INSERT INTO users (name, email, password_hash, role, phone) VALUES ('Cliente Teste', 'cliente@example.com', $1, 'client', '92999990000')`,
    [await bcrypt.hash(env.ADMIN_PASSWORD, 10)],
  );
}
await db.query(`UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE email LIKE '%@example.com'`);
await db.end();

spawn(process.execPath, [tsx, 'watch', 'src/server.ts'], { env, stdio: 'inherit' });
