import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { HttpError } from './http.js';
import { one, query } from './db.js';

/** admin: tudo (usuários, cargos, logs, dados). owner: a dona (agenda e o salão). client: cliente. */
export type Role = 'admin' | 'owner' | 'client';

/** Equipe do salão: dona e admin. */
export const isStaff = (role: Role | undefined) => role === 'admin' || role === 'owner';
export interface AuthUser {
  id: string;
  role: Role;
  name?: string;
  /** "Manter conectado": sessão longa e renovada a cada abertura do app. */
  remember?: boolean;
  /** Sessão (linha em `sessions`). Tokens antigos não têm. */
  sid?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const LONG_DAYS = 90;
const SHORT_HOURS = 12;

/** Com "manter conectado": 90 dias, renovados a cada abertura. Sem: 12 horas. */
export function signToken(user: AuthUser): string {
  const remember = user.remember !== false;
  return jwt.sign({ role: user.role, rem: remember, ...(user.sid && { sid: user.sid }) }, config.jwtSecret, {
    subject: user.id,
    expiresIn: remember ? `${LONG_DAYS}d` : `${SHORT_HOURS}h`,
  });
}

const expiry = (remember: boolean) =>
  remember ? `now() + interval '${LONG_DAYS} days'` : `now() + interval '${SHORT_HOURS} hours'`;

/** Abre uma sessão nova (login) e devolve o id. */
export async function openSession(req: Request, userId: string, method: string, remember: boolean) {
  const row = await one<{ id: string }>(
    `INSERT INTO sessions (user_id, method, remember, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, ${expiry(remember)}, $4, $5) RETURNING id`,
    [userId, method, remember, req.ip ?? null, String(req.headers['user-agent'] ?? '').slice(0, 300) || null],
  );
  return row!.id;
}

/** Renovação: a sessão continua a mesma, com validade nova. */
export async function extendSession(sid: string, remember: boolean) {
  await query(`UPDATE sessions SET expires_at = ${expiry(remember)}, last_seen_at = now() WHERE id = $1`, [sid]);
}

/** Lê e valida o token; se tiver sessão, confere se ela não foi encerrada. */
async function authenticate(req: Request) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'Não autenticado');
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Sessão expirada');
  }
  const sid = typeof payload.sid === 'string' ? payload.sid : undefined;
  if (sid) {
    // Marca "visto por último" no máximo 1x por minuto, na mesma consulta.
    const s = await one<{ ok: boolean }>(
      `WITH s AS (SELECT id, revoked_at IS NULL AND expires_at > now() AS ok FROM sessions WHERE id = $1),
            touch AS (UPDATE sessions SET last_seen_at = now(), ip = $2
                       WHERE id = $1 AND revoked_at IS NULL AND last_seen_at < now() - interval '1 minute')
       SELECT ok FROM s`,
      [sid, req.ip ?? null],
    );
    if (!s?.ok) throw new HttpError(401, 'Sessão encerrada. Entre de novo.');
  }
  // Tokens antigos (sem "rem") eram de 30 dias: contam como "manter conectado".
  req.user = { id: payload.sub!, role: payload.role, remember: payload.rem !== false, sid };
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  await authenticate(req);
  next();
};

/**
 * Confere o papel no banco (não no token): quem perde o cargo perde o acesso na hora,
 * sem esperar o token expirar.
 */
function requireRole(...roles: Role[]): RequestHandler {
  return async (req, _res, next) => {
    await authenticate(req);
    const row = await one<{ role: Role; name: string }>('SELECT role, name FROM users WHERE id = $1', [req.user!.id]);
    if (!row) throw new HttpError(401, 'Usuário não encontrado');
    if (!roles.includes(row.role)) throw new HttpError(403, 'Acesso restrito');
    req.user!.role = row.role;
    req.user!.name = row.name;
    next();
  };
}

/** Dona ou admin: agenda, serviços, equipe, clientes e ajustes do salão. */
export const requireStaff = requireRole('owner', 'admin');
/** Só o admin do sistema: usuários, cargos, logs e dados. */
export const requireAdmin = requireRole('admin');
