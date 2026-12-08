import { Router, type Request } from 'express';
import bcrypt from 'bcryptjs';
import { createHmac, createPublicKey, randomInt, timingSafeEqual, type webcrypto } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { one, query } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { extendSession, isStaff, openSession, requireAuth, signToken } from '../auth.js';
import { audit } from '../audit.js';
import { ERASED, eraseUser } from '../erase.js';
import { fire, layout } from '../emails.js';
import { sendMail } from '../mailer.js';
import { emailSchema, nameSchema, optionalPhoneSchema, passwordError } from '../validation.js';

export const authRouter = Router();
const google = new OAuth2Client();

const USER_FIELDS = `id, name, email, phone, role, email_verified_at IS NOT NULL AS "emailVerified"`;

/** Mesma pessoa mesmo com o e-mail escrito diferente (no Gmail, pontos e "+algo" não contam). */
const SAME_EMAIL = 'email_key(email::text) = email_key($1)';

function session(user: any, remember: boolean, sid: string) {
  return { token: signToken({ id: user.id, role: user.role, remember, sid }), user };
}

/**
 * Entrada concluída: marca o último acesso, garante o cargo do admin do sistema (SYSTEM_ADMIN_EMAIL),
 * grava no log e devolve a sessão.
 */
async function signedIn(req: Request, user: any, method: string, remember = true) {
  const row = await one(
    `UPDATE users SET last_login_at = now(),
       role = CASE WHEN $2 <> '' AND email_key(email::text) = email_key($2) THEN 'admin' ELSE role END,
       -- Google/Apple já confirmam o e-mail; o código do "esqueci a senha" também prova que a caixa é dela.
       email_verified_at = CASE WHEN $3 THEN COALESCE(email_verified_at, now()) ELSE email_verified_at END
     WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [user.id, config.systemAdminEmail, ['google', 'apple', 'reset'].includes(method)],
  );
  const sid = await openSession(req, row.id, method, remember);
  audit(req, 'login', { userId: row.id, userName: row.name, details: { method } });
  return session(row, remember, sid);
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
    'SELECT password_hash IS NOT NULL AS has_password, google_id IS NOT NULL AS google, apple_id IS NOT NULL AS apple FROM users WHERE ' + SAME_EMAIL,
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
  const exists = await one(`SELECT 1 FROM users WHERE ${SAME_EMAIL}`, [body.email]);
  if (exists) throw new HttpError(409, 'E-mail já cadastrado');
  const hash = await bcrypt.hash(body.password, 10);
  const user = await one(
    `INSERT INTO users (name, email, phone, password_hash) VALUES ($1, $2, $3, $4) RETURNING ${USER_FIELDS}`,
    [body.name, body.email, body.phone, hash],
  );
  audit(req, 'register', { userId: user.id, userName: user.name, details: { method: 'email' } });
  fire(sendVerification(user.id));
  res.status(201).json(await signedIn(req, user, 'email', body.remember));
});

authRouter.post('/login', async (req, res) => {
  const body = z.object({ email: emailSchema, password: z.string().min(1).max(200), remember }).parse(req.body);
  const row = await one(`SELECT ${USER_FIELDS}, password_hash FROM users WHERE ${SAME_EMAIL}`, [body.email]);
  if (!row?.password_hash || !(await bcrypt.compare(body.password, row.password_hash))) {
    if (row) audit(req, 'login_failed', { userId: row.id, userName: row.name, details: { method: 'email' } });
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }
  const { password_hash: _ignored, ...user } = row;
  res.json(await signedIn(req, user, 'email', body.remember));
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

  // Já entrou com esse Google antes (mesmo que o e-mail da conta seja outro): é ela.
  const known = await one(`SELECT ${USER_FIELDS} FROM users WHERE google_id = $1`, [payload.sub]);
  if (known) return void res.json(await signedIn(req, known, 'google'));

  // Senão, vincula à conta com o mesmo e-mail (inclusive escrito diferente no Gmail) ou cria uma nova.
  const user = await one(
    `INSERT INTO users (name, email, google_id) VALUES ($1, $2, $3)
     ON CONFLICT (email_key(email::text)) DO UPDATE SET google_id = COALESCE(users.google_id, EXCLUDED.google_id)
     RETURNING ${USER_FIELDS}, (xmax = 0) AS created`,
    [payload.name || payload.email.split('@')[0], payload.email, payload.sub],
  );
  const { created, ...u } = user;
  if (created) audit(req, 'register', { userId: u.id, userName: u.name, details: { method: 'google' } });
  res.json(await signedIn(req, u, 'google'));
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
  if (known) return void res.json(await signedIn(req, known, 'apple'));

  if (!email || !verified) throw new HttpError(401, 'E-mail da Apple não verificado');
  // A Apple só manda o nome no primeiro login; sem ele, usa o começo do e-mail.
  const user = await one(
    `INSERT INTO users (name, email, apple_id) VALUES ($1, $2, $3)
     ON CONFLICT (email_key(email::text)) DO UPDATE SET apple_id = COALESCE(users.apple_id, EXCLUDED.apple_id)
     RETURNING ${USER_FIELDS}`,
    [body.name || email.split('@')[0], email, payload.sub],
  );
  res.json(await signedIn(req, user, 'apple'));
});

/**
 * Renova a sessão (chamado ao abrir o app). Mantém a escolha de "manter conectado"
 * e relê o papel no banco, então quem virou admin já recebe o token novo.
 */
authRouter.post('/refresh', requireAuth, async (req, res) => {
  const user = await one(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.user!.id]);
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  const remember = req.user!.remember !== false;
  // Token antigo (sem sessão): ganha uma agora, e passa a aparecer em Acessos.
  const sid = req.user!.sid ?? (await openSession(req, user.id, 'refresh', remember));
  if (req.user!.sid) await extendSession(sid, remember);
  res.json(session(user, remember, sid));
});

/** Sair: encerra a sessão deste aparelho no servidor. */
authRouter.post('/logout', requireAuth, async (req, res) => {
  if (req.user!.sid) {
    await query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [req.user!.sid]);
    // Saiu da conta: este aparelho para de receber notificações.
    await query('DELETE FROM push_subscriptions WHERE session_id = $1', [req.user!.sid]);
  }
  audit(req, 'logout');
  res.status(204).end();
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
  audit(req, 'profile_update', { userName: user.name });
  res.json(user);
});

/* ---------- Confirmação de e-mail ---------- */

const VERIFY_MINUTES = 30;

/** Gera e envia o código de confirmação (o anterior deixa de valer). */
async function sendVerification(userId: string) {
  const user = await one('SELECT name, email, email_verified_at FROM users WHERE id = $1', [userId]);
  if (!user?.email || user.email_verified_at) return;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await query('UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
  await query(
    `INSERT INTO email_verifications (user_id, code_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))`,
    [userId, hashCode(code), VERIFY_MINUTES],
  );
  const salon = (await one('SELECT salon_name FROM settings'))?.salon_name ?? 'Sil Guedes';
  const firstName = String(user.name).split(' ')[0];
  await sendMail(
    user.email,
    `Seu código de confirmação: ${code}`,
    `Olá, ${firstName}!

Seu código para confirmar o e-mail é ${code}.
Ele vale por ${VERIFY_MINUTES} minutos.

Se não foi você, ignore este e-mail.`,
    layout({
      salon,
      title: 'Confirme seu e-mail',
      body: `<p>Olá, ${firstName}!</p><p>Use este código no app para confirmar seu e-mail:</p>
        <p style="font-size:32px;font-weight:800;letter-spacing:8px;margin:12px 0">${code}</p>
        <p>Ele vale por ${VERIFY_MINUTES} minutos.</p>`,
      footer: 'Se você não criou uma conta, é só ignorar este e-mail.',
    }),
  );
}

/** Reenviar o código (no máximo 1 por minuto). */
authRouter.post('/verify-email/resend', requireAuth, async (req, res) => {
  const recent = await one(
    `SELECT 1 FROM email_verifications WHERE user_id = $1 AND created_at > now() - interval '60 seconds'`,
    [req.user!.id],
  );
  if (recent) throw new HttpError(429, 'Aguarde um minuto para pedir outro código.');
  await sendVerification(req.user!.id);
  res.json({ ok: true });
});

/** Confere o código e marca o e-mail como confirmado. */
authRouter.post('/verify-email', requireAuth, async (req, res) => {
  const { code } = z.object({ code: codeSchema }).parse(req.body);
  const v = await one(
    `SELECT id, code_hash, attempts FROM email_verifications
      WHERE user_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
    [req.user!.id],
  );
  if (!v) throw new HttpError(400, 'Código expirado. Peça um novo.');
  if (v.attempts >= RESET_MAX_ATTEMPTS) throw new HttpError(400, 'Muitas tentativas. Peça um novo código.');
  if (!timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(v.code_hash))) {
    await query('UPDATE email_verifications SET attempts = attempts + 1 WHERE id = $1', [v.id]);
    throw new HttpError(400, 'Código incorreto.');
  }
  await query('UPDATE email_verifications SET used_at = now() WHERE id = $1', [v.id]);
  const user = await one(
    `UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 RETURNING ${USER_FIELDS}`,
    [req.user!.id],
  );
  audit(req, 'email_verified');
  res.json(user);
});

/* ---------- LGPD: meus dados ---------- */

/** Baixar meus dados: tudo o que o salão guarda sobre a pessoa, em JSON. */
authRouter.get('/me/export', requireAuth, async (req, res) => {
  const user = await one(
    `SELECT id, name, email, phone, created_at AS "createdAt", last_login_at AS "lastLoginAt",
            password_hash IS NOT NULL AS "hasPassword", google_id IS NOT NULL AS "googleLinked",
            apple_id IS NOT NULL AS "appleLinked"
       FROM users WHERE id = $1`,
    [req.user!.id],
  );
  if (!user) throw new HttpError(401, 'Usuário não encontrado');
  const appointments = await query(
    `SELECT to_char(a.starts_at AT TIME ZONE $2, 'YYYY-MM-DD HH24:MI') AS "dateTime", a.status,
            s.name AS service, p.name AS professional, a.price_cents / 100.0 AS price, a.notes,
            a.created_at AS "createdAt", a.pay_method AS "payMethod", a.pix_claimed_at AS "pixClaimedAt", a.paid_at AS "paidAt",
            (SELECT json_build_object('uploadedAt', r.uploaded_at, 'transactionId', r.e2e_id, 'verdict', r.verdict, 'checks', r.checks,
                                      'mime', r.mime, 'fileBase64', translate(encode(r.file, 'base64'), E'\n', ''))
               FROM payment_receipts r WHERE r.appointment_id = a.id) AS "receipt"
       FROM appointments a JOIN services s ON s.id = a.service_id JOIN professionals p ON p.id = a.professional_id
      WHERE a.client_id = $1 ORDER BY a.starts_at DESC`,
    [req.user!.id, config.timezone],
  );
  const sessions = await query(
    `SELECT created_at AS "createdAt", last_seen_at AS "lastSeenAt", method, ip, user_agent AS "device"
       FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [req.user!.id],
  );
  const activity = await query(
    `SELECT at, action, target, ip FROM audit_log WHERE user_id = $1 ORDER BY at DESC LIMIT 500`,
    [req.user!.id],
  );
  const notifications = await query(
    `SELECT endpoint AS "deviceAddress", created_at AS "activatedAt" FROM push_subscriptions WHERE user_id = $1`,
    [req.user!.id],
  );
  audit(req, 'data_export');
  res.setHeader('Content-Disposition', 'attachment; filename="meus-dados.json"');
  res.json({ exportedAt: new Date(), account: user, appointments, activeSessions: sessions, notifications, activity });
});

/**
 * Excluir minha conta (LGPD): apaga na hora a conta e o histórico. Os próximos horários
 * são liberados. Equipe do salão (dona/admin) não se exclui por aqui.
 */
authRouter.delete('/me', requireAuth, async (req, res) => {
  const body = z
    .object({
      confirm: z.string().trim().toUpperCase().refine((v) => v === 'EXCLUIR', 'Digite EXCLUIR para confirmar'),
      reason: z.string().trim().max(500).optional(),
    })
    .parse(req.body);
  const me = await one('SELECT role FROM users WHERE id = $1', [req.user!.id]);
  if (!me) throw new HttpError(401, 'Usuário não encontrado');
  if (isStaff(me.role)) {
    throw new HttpError(400, 'Contas da equipe do salão não podem ser excluídas por aqui. Fale com o admin.');
  }
  const erased = await eraseUser(req.user!.id);
  // Esta requisição também não guarda quem foi (nem IP/aparelho) no log técnico.
  res.locals.anonymous = true;
  req.user = undefined;
  audit(req, 'user_self_delete', {
    anonymous: true,
    userId: null,
    userName: ERASED,
    details: { ...erased, ...(body.reason && { reason: body.reason }) },
  });
  res.status(204).end();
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
  const user = await one(`SELECT id, name, email FROM users WHERE ${SAME_EMAIL}`, [email]);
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
      WHERE email_key(u.email::text) = email_key($1) AND r.used_at IS NULL AND r.expires_at > now()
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
  audit(req, 'password_reset', { userId: user.id, userName: user.name });
  res.json(await signedIn(req, user, 'reset', body.remember));
});
