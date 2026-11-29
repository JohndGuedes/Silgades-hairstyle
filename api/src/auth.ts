import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { HttpError } from './http.js';
import { one } from './db.js';

export type Role = 'admin' | 'client';
export interface AuthUser {
  id: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign({ role: user.role }, config.jwtSecret, { subject: user.id, expiresIn: '30d' });
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'Não autenticado');
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Sessão expirada');
  }
  req.user = { id: payload.sub!, role: payload.role };
  next();
};

/** Confere o papel no banco: um admin rebaixado perde o acesso na hora, sem esperar o token expirar. */
export const requireAdmin: RequestHandler = async (req, res, next) => {
  requireAuth(req, res, () => {});
  const row = await one<{ role: Role }>('SELECT role FROM users WHERE id = $1', [req.user!.id]);
  if (!row) throw new HttpError(401, 'Usuário não encontrado');
  if (row.role !== 'admin') throw new HttpError(403, 'Acesso restrito');
  req.user!.role = row.role;
  next();
};
