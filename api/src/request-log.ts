import type { RequestHandler } from 'express';
import { query } from './db.js';

/** Dias que as requisições ficam guardadas. */
const KEEP_DAYS = 30;

/**
 * Grava cada requisição (menos /health e preflight do CORS) quando a resposta termina:
 * rota, status, tempo, usuário, IP e, nos erros 5xx, a mensagem do erro.
 * Sem corpo nem query string (podem ter dados pessoais).
 */
export const requestLog: RequestHandler = (req, res, next) => {
  if (req.method === 'OPTIONS' || req.path === '/health') return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number((process.hrtime.bigint() - start) / 1_000_000n);
    // Ao terminar, o Express já desfez o prefixo do router (baseUrl): reconstrói a partir da URL original.
    const full = req.originalUrl.split('?')[0];
    const route = typeof req.route?.path === 'string' ? withPrefix(full, req.route.path) : null;
    void query(
      `INSERT INTO request_log (method, path, route, status, ms, user_id, ip, user_agent, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        req.method,
        full.slice(0, 300),
        route,
        res.statusCode,
        ms,
        req.user?.id ?? null,
        res.locals.anonymous ? null : (req.ip ?? null),
        res.locals.anonymous ? null : String(req.headers['user-agent'] ?? '').slice(0, 300) || null,
        typeof res.locals.error === 'string' ? res.locals.error.slice(0, 2000) : null,
      ],
    ).catch((err) => console.error('Falha ao gravar requisição:', err.message));
  });
  next();
};

/** Apaga requisições e sessões velhas. Roda ao iniciar e a cada 24 h. */
export function scheduleCleanup() {
  const run = () =>
    Promise.all([
      query(`DELETE FROM request_log WHERE at < now() - make_interval(days => $1)`, [KEEP_DAYS]),
      query(`DELETE FROM sessions WHERE expires_at < now() - interval '30 days'`),
    ]).catch((err) => console.error('Falha na limpeza:', err.message));
  void run();
  setInterval(run, 24 * 3_600_000).unref();
}

/** "/auth/me" + rota "/me" → "/auth/me"; "/admin/x/123" + "/admin/x/:id" → "/admin/x/:id". */
function withPrefix(full: string, routePath: string) {
  const n = routePath.split('/').filter(Boolean).length;
  const parts = full.split('/').filter(Boolean);
  const prefix = parts.slice(0, Math.max(0, parts.length - n)).join('/');
  return (prefix ? `/${prefix}` : '') + (routePath === '/' ? '' : routePath) || '/';
}
