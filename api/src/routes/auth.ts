import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { one } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { requireAuth, signToken } from '../auth.js';

export const authRouter = Router();
const google = new OAuth2Client();

const USER_FIELDS = 'id, name, email, phone, role';

function session(user: any) {
  return { token: signToken({ id: user.id, role: user.role }), user };
}

authRouter.get('/config', (_req, res) => {
  res.json({ googleClientId: config.googleClientId || null });
});

authRouter.post('/register', async (req, res) => {
  const body = z
    .object({
      name: z.string().trim().min(2).max(100),
      email: z.email().max(200),
      phone: z.string().trim().max(30).optional(),
      password: z.string().min(6).max(200),
    })
    .parse(req.body);
  const exists = await one('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (exists) throw new HttpError(409, 'E-mail já cadastrado');
  const hash = await bcrypt.hash(body.password, 10);
  const user = await one(
    `INSERT INTO users (name, email, phone, password_hash) VALUES ($1, $2, $3, $4) RETURNING ${USER_FIELDS}`,
    [body.name, body.email, body.phone || null, hash],
  );
  res.status(201).json(session(user));
});

authRouter.post('/login', async (req, res) => {
  const body = z.object({ email: z.email(), password: z.string().min(1) }).parse(req.body);
  const row = await one(`SELECT ${USER_FIELDS}, password_hash FROM users WHERE email = $1`, [body.email]);
  if (!row?.password_hash || !(await bcrypt.compare(body.password, row.password_hash))) {
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }
  const { password_hash: _ignored, ...user } = row;
  res.json(session(user));
});

authRouter.post('/google', async (req, res) => {
  if (!config.googleClientId) throw new HttpError(400, 'Login com Google não configurado');
  const { credential } = z.object({ credential: z.string().min(10) }).parse(req.body);
  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'Token do Google inválido');
  }
  if (!payload?.email || !payload.email_verified) throw new HttpError(401, 'E-mail do Google não verificado');

  // Vincula a conta existente pelo e-mail ou cria uma nova.
  const user = await one(
    `INSERT INTO users (name, email, google_id) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET google_id = COALESCE(users.google_id, EXCLUDED.google_id)
     RETURNING ${USER_FIELDS}`,
    [payload.name || payload.email.split('@')[0], payload.email, payload.sub],
  );
  res.json(session(user));
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await one(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user!.id]);
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  res.json(user);
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  const body = z
    .object({ name: z.string().trim().min(2).max(100), phone: z.string().trim().max(30).nullish() })
    .parse(req.body);
  const user = await one(`UPDATE users SET name = $2, phone = $3 WHERE id = $1 RETURNING ${USER_FIELDS}`, [
    req.user!.id,
    body.name,
    body.phone || null,
  ]);
  res.json(user);
});
