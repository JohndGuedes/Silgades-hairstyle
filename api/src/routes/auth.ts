import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHmac, createPublicKey, randomInt, timingSafeEqual, type webcrypto } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { one } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { requireAuth, signToken } from '../auth.js';
import { sendMail } from '../mailer.js';
import { emailSchema, nameSchema, optionalPhoneSchema, passwordError } from '../validation.js';

export const authRouter = Router();
const google = new OAuth2Client();

const USER_FIELDS = 'id, name, email, phone, role';

function session(user: any, remember = true) {
  return { token: signToken({ id: user.id, role: user.role, remember }), user };
}

/** Campo opcional "manter conectado" (padrão: sim). */
const remember = z.boolean().optional().default(true);

authRouter.get('/config', (_req, res) => {
  res.json({ googleClientId: config.googleClientId || null, appleClientId: config.appleClientId || null });
});

/**
 * Primeiro passo do login por e-mail: diz se já existe conta (pede senha) ou não (abre o cadastro).
 * hasPassword=false: conta criada com Google/Apple, sem senha.
 */
authRouter.post('/check-email', async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  const row = await one(
    'SELECT password_hash IS NOT NULL AS has_password, google_id IS NOT NULL AS google, apple_id IS NOT NULL AS apple FROM users WHERE email = $1',
    [email],
  );
  res.json({
    exists: !!row,
    hasPassword: !!row?.has_password,
    providers: row ? [row.google && 'google', row.apple && 'apple'].filter(Boolean) : [],
  });
});

authRouter.post('/register', async (req, res) => {
  const body = z
    .object({
      name: nameSchema,
      email: emailSchema,
      phone: optionalPhoneSchema,
      password: z.string(),
      remember,
    })
    .superRefine((b, ctx) => {
      const msg = passwordError(b.password, b.email);
      if (msg) ctx.addIssue({ code: 'custom', message: msg, path: ['password'] });
    })
    .parse(req.body);
  const exists = await one('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (exists) throw new HttpError(409, 'E-mail já cadastrado');
  const hash = await bcrypt.hash(body.password, 10);
  const user = await one(
    `INSERT INTO users (name, email, phone, password_hash) VALUES ($1, $2, $3, $4) RETURNING ${USER_FIELDS}`,
    [body.name, body.email, body.phone, hash],
  );
  res.status(201).json(session(user, body.remember));
});

authRouter.post('/login', async (req, res) => {
  const body = z.object({ email: emailSchema, password: z.string().min(1).max(200), remember }).parse(req.body);
  const row = await one(`SELECT ${USER_FIELDS}, password_hash FROM users WHERE email = $1`, [body.email]);
  if (!row?.password_hash || !(await bcrypt.compare(body.password, row.password_hash))) {
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }
  const { password_hash: _ignored, ...user } = row;
  res.json(session(user, body.remember));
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

// Chaves públicas da Apple para validar o id_token (cache de 1h).
let appleKeys: { at: number; keys: (webcrypto.JsonWebKey & { kid: string })[] } | null = null;
async function appleKey(kid: string) {
  if (!appleKeys || Date.now() - appleKeys.at > 3_600_000 || !appleKeys.keys.some((k) => k.kid === kid)) {
    const res = await fetch('https://appleid.apple.com/auth/keys');
    if (!res.ok) throw new Error('Falha ao buscar chaves da Apple');
    appleKeys = { at: Date.now(), keys: (await res.json()).keys };
  }
  const jwk = appleKeys.keys.find((k) => k.kid === kid);
  if (!jwk) throw new Error('Chave da Apple desconhecida');
  return createPublicKey({ key: jwk, format: 'jwk' });
}

authRouter.post('/apple', async (req, res) => {
  if (!config.appleClientId) throw new HttpError(400, 'Login com Apple não configurado');
  const body = z
    .object({ idToken: z.string().min(10), name: z.string().trim().max(100).optional() })
    .parse(req.body);
  let payload: jwt.JwtPayload;
  try {
    const header = jwt.decode(body.idToken, { complete: true })?.header;
    if (!header?.kid) throw new Error('sem kid');
    payload = jwt.verify(body.idToken, await appleKey(header.kid), {
      algorithms: ['RS256'],
      issuer: 'https://appleid.apple.com',
      audience: config.appleClientId,
    }) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, 'Token da Apple inválido');
  }
  const email = typeof payload.email === 'string' ? payload.email : '';
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (!payload.sub) throw new HttpError(401, 'Token da Apple inválido');

  // Já entrou com Apple antes: acha pelo identificador da Apple (o e-mail pode ser o "oculto").
  const known = await one(`SELECT ${USER_FIELDS} FROM users WHERE apple_id = $1`, [payload.sub]);
  if (known) return void res.json(session(known));

  if (!email || !verified) throw new HttpError(401, 'E-mail da Apple não verificado');
  // A Apple só manda o nome no primeiro login; sem ele, usa o começo do e-mail.
  const user = await one(
    `INSERT INTO users (name, email, apple_id) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET apple_id = COALESCE(users.apple_id, EXCLUDED.apple_id)
     RETURNING ${USER_FIELDS}`,
    [body.name || email.split('@')[0], email, payload.sub],
  );
  res.json(session(user));
});

/**
 * Renova a sessão (chamado ao abrir o app). Mantém a escolha de "manter conectado"
 * e relê o papel no banco, então quem virou admin já recebe o token novo.
 */
authRouter.post('/refresh', requireAuth, async (req, res) => {
  const user = await one(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user!.id]);
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  res.json(session(user, req.user!.remember));
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await one(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user!.id]);
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  res.json(user);
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  const body = z.object({ name: nameSchema, phone: optionalPhoneSchema }).parse(req.body);
  const user = await one(`UPDATE users SET name = $2, phone = $3 WHERE id = $1 RETURNING ${USER_FIELDS}`, [
    req.user!.id,
    body.name,
    body.phone,
  ]);
  res.json(user);
});

/* ---------- Esqueci a senha ---------- */

const RESET_MINUTES = 15;
const RESET_MAX_ATTEMPTS = 5;

/** Código guardado só como HMAC (com o segredo do JWT): o banco nunca tem o código. */
function hashCode(code: string) {
  return createHmac('sha256', config.jwtSecret).update(code).digest('hex');
}

const codeSchema = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    if (!/^\d{6}$/.test(v)) ctx.addIssue({ code: 'custom', message: 'O código tem 6 números.' });
  });

/**
 * Pede o código. Responde igual exista ou não a conta, e no máximo 1 código por minuto por pessoa.
 * Serve também para conta criada com Google/Apple ganhar uma senha.
 */
authRouter.post('/forgot', async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  const user = await one('SELECT id, name, email FROM users WHERE email = $1', [email]);
  if (user) {
    const recent = await one(
      "SELECT 1 FROM password_resets WHERE user_id = $1 AND created_at > now() - interval '60 seconds'",
      [user.id],
    );
    if (!recent) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await one('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
      await one(
        `INSERT INTO password_resets (user_id, code_hash, expires_at)
         VALUES ($1, $2, now() + make_interval(mins => $3))`,
        [user.id, hashCode(code), RESET_MINUTES],
      );
      const first = String(user.name).split(' ')[0];
      await sendMail(
        user.email,
        `Seu código: ${code}`,
        `Olá, ${first}!\n\nSeu código para criar uma nova senha é ${code}.\nEle vale por ${RESET_MINUTES} minutos.\n\nSe não foi você, ignore este e-mail.`,
        `<p>Olá, ${first}!</p><p>Seu código para criar uma nova senha é:</p>
         <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
         <p>Ele vale por ${RESET_MINUTES} minutos.</p><p style="color:#5E5B66">Se não foi você, ignore este e-mail.</p>`,
      );
    }
  }
  res.json({ ok: true });
});

/** Confere o código (conta tentativa). Devolve a linha do pedido e o usuário. */
async function checkCode(email: string, code: string) {
  const reset = await one(
    `SELECT r.id, r.code_hash, r.attempts, u.id AS user_id
       FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE u.email = $1 AND r.used_at IS NULL AND r.expires_at > now()
      ORDER BY r.created_at DESC LIMIT 1`,
    [email],
  );
  if (!reset) throw new HttpError(400, 'Código expirado. Peça um novo.');
  if (reset.attempts >= RESET_MAX_ATTEMPTS) throw new HttpError(400, 'Muitas tentativas. Peça um novo código.');
  const ok = timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(reset.code_hash));
  if (!ok) {
    await one('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [reset.id]);
    throw new HttpError(400, 'Código incorreto.');
  }
  return reset;
}

/** Passo 2: o código está certo? (para só então pedir a senha nova) */
authRouter.post('/verify-code', async (req, res) => {
  const body = z.object({ email: emailSchema, code: codeSchema }).parse(req.body);
  await checkCode(body.email, body.code);
  res.json({ ok: true });
});

/** Passo 3: grava a senha nova e já entra. */
authRouter.post('/reset', async (req, res) => {
  const body = z
    .object({ email: emailSchema, code: codeSchema, password: z.string(), remember })
    .superRefine((b, ctx) => {
      const msg = passwordError(b.password, b.email);
      if (msg) ctx.addIssue({ code: 'custom', message: msg, path: ['password'] });
    })
    .parse(req.body);
  const reset = await checkCode(body.email, body.code);
  const hash = await bcrypt.hash(body.password, 10);
  await one('UPDATE password_resets SET used_at = now() WHERE id = $1', [reset.id]);
  const user = await one(`UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING ${USER_FIELDS}`, [
    reset.user_id,
    hash,
  ]);
  res.json(session(user, body.remember));
});
