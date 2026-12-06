import pg from 'pg';
import { config } from './config.js';

// Retorna DATE como string 'YYYY-MM-DD' em vez de Date (evita deslocamento de fuso).
pg.types.setTypeParser(1082, (v) => v);

// JIT desligado: as consultas de horários usam generate_series, o Postgres superestima as linhas e
// gastava ~650 ms compilando JIT numa consulta que roda em poucos milissegundos.
export const pool = new pg.Pool({ connectionString: config.databaseUrl, options: '-c jit=off' });

export async function query<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  const result = await pool.query<T>(text, params);
  return result.rows;
}

export async function one<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  const rows = await query<T>(text, params);
  return rows[0] as T | undefined;
}

export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
