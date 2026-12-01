import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { HttpError } from './http.js';
import { one } from './db.js';

export type Role = 'admin' | 'client';
export interface AuthUser {
  id: string;
  role: Role;
  /** "Manter conectado": sessão longa e renovada a cada abertura do app. */
  remember?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Com "manter conectado": 90 dias, renovados a cada abertura. Sem: 12 horas. */
export function signToken(user: AuthUser): string {
  const remember = user.remember !== false;
  return jwt.sign({ role: user.role, rem: remember }, config.jwtSecret, {
    subject: user.id,
    expiresIn: remember ? '90d' : '12h',
  });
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
  // Tokens antigos (sem "rem") eram de 30 dias: contam como "manter conectado".
  req.user = { id: payload.sub!, role: payload.role, remember: payload.rem !== false };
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
