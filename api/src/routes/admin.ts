import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { requireAdmin } from '../auth.js';
import { audit } from '../audit.js';
import { ERASED, eraseUser } from '../erase.js';

/** Só o admin do sistema: usuários, cargos, logs e dados. */
export const adminRouter = Router();

const ROLES = ['admin', 'owner', 'client'] as const;
const ROLE_LABEL: Record<(typeof ROLES)[number], string> = { admin: 'admin', owner: 'dona', client: 'cliente' };

const USER_ROW = `u.id, u.name, u.email, u.phone, u.role, u.created_at AS "createdAt",
  u.last_login_at AS "lastLoginAt",
  u.password_hash IS NOT NULL AS "hasPassword", u.google_id IS NOT NULL AS "hasGoogle", u.apple_id IS NOT NULL AS "hasApple"`;

/** É o admin fixo do .env: o cargo dele não muda pelo app. */
async function isSystemAdmin(id: string) {
  if (!config.systemAdminEmail) return false;
  return !!(await one('SELECT 1 FROM users WHERE id = $1 AND email_key(email::text) = email_key($2)', [
    id,
    config.systemAdminEmail,
  ]));
}

// ---------- Usuários ----------
adminRouter.get('/admin/system/users', requireAdmin, async (req, res) => {
  const q = z
    .object({ q: z.string().trim().max(100).optional().default(''), role: z.enum(ROLES).optional() })
    .parse(req.query);
  const digits = q.q.replace(/\D/g, '');
  res.json(
    await query(
      `SELECT ${USER_ROW},
         (SELECT count(*)::int FROM appointments a WHERE a.client_id = u.id) AS appointments
       FROM users u
       WHERE ($1 = '' OR u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%'
              OR ($2 <> '' AND u.phone LIKE '%' || $2 || '%'))
         AND ($3::text IS NULL OR u.role = $3)
       ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'owner' THEN 1 ELSE 2 END, lower(u.name)
       LIMIT 200`,
      [q.q, digits.length >= 4 ? digits : '', q.role ?? null],
    ),
  );
});

adminRouter.get('/admin/system/users/:id', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const user = await one(`SELECT ${USER_ROW} FROM users u WHERE u.id = $1`, [id]);
  if (!user) throw new HttpError(404, 'Usuário não encontrado');
  const stats = await one(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE status = 'booked' AND starts_at > now())::int AS upcoming,
       count(*) FILTER (WHERE status = 'completed')::int AS completed,
       count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
       count(*) FILTER (WHERE status = 'no_show')::int AS "noShow",
       COALESCE(sum(price_cents) FILTER (WHERE status = 'completed'), 0)::int AS "spentCents",
       max(starts_at) FILTER (WHERE status IN ('booked', 'completed') AND starts_at <= now()) AS "lastVisit"
     FROM appointments WHERE client_id = $1`,
    [id],
  );
  const logs = await query(
    `SELECT id, at, action, target, details, ip, user_agent AS "userAgent"
       FROM audit_log WHERE user_id = $1 ORDER BY at DESC LIMIT 30`,
    [id],
  );
  const sessions = await query(
    `SELECT id, method, created_at AS "createdAt", last_seen_at AS "lastSeenAt", ip, user_agent AS "userAgent"
       FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
      ORDER BY last_seen_at DESC`,
    [id],
  );
  res.json({
    ...user,
    systemAdmin: await isSystemAdmin(id),
    stats,
    logs,
    sessions: sessions.map((s) => ({ ...s, current: s.id === req.user!.sid })),
  });
});

/** Define o cargo. O admin não muda o próprio cargo, e o admin do .env é fixo. */
adminRouter.patch('/admin/system/users/:id', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const b = z.object({ role: z.enum(ROLES) }).parse(req.body);
  if (id === req.user!.id) throw new HttpError(400, 'Você não pode mudar o seu próprio cargo');
  if (b.role !== 'admin' && (await isSystemAdmin(id))) {
    throw new HttpError(400, 'Este é o admin do sistema (definido no servidor) e não pode perder o cargo');
  }
  const before = await one('SELECT role FROM users WHERE id = $1', [id]);
  if (!before) throw new HttpError(404, 'Usuário não encontrado');
  const row = await one(`UPDATE users u SET role = $2 WHERE id = $1 RETURNING ${USER_ROW}`, [id, b.role]);
  audit(req, 'role_change', {
    target: row.name,
    details: { from: ROLE_LABEL[before.role as keyof typeof ROLE_LABEL], to: ROLE_LABEL[b.role] },
  });
  res.json(row);
});

/**
 * Junta duas contas da mesma pessoa (ex.: cadastrada à mão pelo WhatsApp e depois pelo app):
 * os agendamentos e os vínculos vão para `intoId`, e esta conta é apagada.
 */
adminRouter.post('/admin/system/users/:id/merge', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const { intoId } = z.object({ intoId: z.uuid() }).parse(req.body);
  if (id === intoId) throw new HttpError(400, 'Escolha outra conta');
  if (id === req.user!.id) throw new HttpError(400, 'Mescle a outra conta na sua, e não a sua na outra');
  if (await isSystemAdmin(id)) throw new HttpError(400, 'O admin do sistema não pode ser mesclado em outra conta');

  const merged = await transaction(async (db) => {
    const from = (await db.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];
    const into = (await db.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [intoId])).rows[0];
    if (!from || !into) throw new HttpError(404, 'Usuário não encontrado');
    const moved = await db.query('UPDATE appointments SET client_id = $2 WHERE client_id = $1', [id, intoId]);
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    const rank = (r: string) => ROLES.length - ROLES.indexOf(r as (typeof ROLES)[number]);
    await db.query(
      `UPDATE users SET email = COALESCE(email, $2), phone = COALESCE(phone, $3),
         password_hash = COALESCE(password_hash, $4), google_id = COALESCE(google_id, $5),
         apple_id = COALESCE(apple_id, $6), role = $7
       WHERE id = $1`,
      [
        intoId,
        from.email,
        from.phone,
        from.password_hash,
        from.google_id,
        from.apple_id,
        rank(from.role) > rank(into.role) ? from.role : into.role,
      ],
    );
    return { from, into, appointments: moved.rowCount ?? 0 };
  });
  audit(req, 'user_merge', {
    target: merged.into.name,
    details: { merged: merged.from.name, mergedEmail: merged.from.email, appointments: merged.appointments },
  });
  res.json(await one(`SELECT ${USER_ROW} FROM users u WHERE u.id = $1`, [intoId]));
});

/** Exclui a conta e o histórico (pedido de exclusão pela LGPD). */
adminRouter.delete('/admin/system/users/:id', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  if (id === req.user!.id) throw new HttpError(400, 'Você não pode excluir a sua própria conta por aqui');
  if (await isSystemAdmin(id)) throw new HttpError(400, 'O admin do sistema não pode ser excluído');
  const erased = await eraseUser(id);
  if (!erased) throw new HttpError(404, 'Usuário não encontrado');
  audit(req, 'user_delete', { target: ERASED, details: erased });
  res.status(204).end();
});

// ---------- Logs ----------
adminRouter.get('/admin/system/logs', requireAdmin, async (req, res) => {
  const q = z
    .object({
      userId: z.uuid().optional(),
      /** Grupo de ações: login, agenda, salao, usuarios. */
      kind: z.enum(['login', 'agenda', 'salao', 'usuarios']).optional(),
      /** Paginação: logs com id menor que este. */
      before: z.coerce.number().int().positive().optional(),
      limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    })
    .parse(req.query);
  const prefixes: Record<string, string[]> = {
    login: ['login', 'login_failed', 'register', 'password_reset', 'logout', 'email_verified'],
    agenda: ['appointment_%', 'client_create', 'whatsapp_%', 'payment_%'],
    salao: ['service_%', 'professional_%', 'hours_update', 'time_off_%', 'settings_update', 'closure_%'],
    usuarios: ['role_change', 'user_%', 'profile_update', 'session_%', 'data_export'],
  };
  res.json(
    await query(
      `SELECT l.id, l.at, l.user_id AS "userId", COALESCE(u.name, l.user_name) AS "userName", u.role AS "userRole",
              l.action, l.target, l.details, l.ip, l.user_agent AS "userAgent"
         FROM audit_log l LEFT JOIN users u ON u.id = l.user_id
        WHERE ($1::uuid IS NULL OR l.user_id = $1)
          AND ($2::text[] IS NULL OR l.action LIKE ANY ($2))
          AND ($3::bigint IS NULL OR l.id < $3)
        ORDER BY l.id DESC LIMIT $4`,
      [q.userId ?? null, q.kind ? prefixes[q.kind] : null, q.before ?? null, q.limit],
    ),
  );
});

// ---------- Dados ----------
adminRouter.get('/admin/system/stats', requireAdmin, async (_req, res) => {
  const users = await one(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE role = 'client')::int AS clients,
       count(*) FILTER (WHERE role = 'owner')::int AS owners,
       count(*) FILTER (WHERE role = 'admin')::int AS admins,
       count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS "new30d",
       count(*) FILTER (WHERE last_login_at > now() - interval '7 days')::int AS "active7d",
       count(*) FILTER (WHERE google_id IS NOT NULL)::int AS google,
       count(*) FILTER (WHERE password_hash IS NOT NULL)::int AS password,
       count(*) FILTER (WHERE password_hash IS NULL AND google_id IS NULL AND apple_id IS NULL)::int AS "noLogin"
     FROM users`,
  );
  const appts = await one(
    `SELECT count(*) FILTER (WHERE status = 'booked' AND starts_at > now())::int AS upcoming,
       count(*) FILTER (WHERE starts_at > now() - interval '30 days' AND starts_at <= now()
                          AND status IN ('booked', 'completed'))::int AS "done30d",
       count(*) FILTER (WHERE starts_at > now() - interval '30 days' AND status = 'cancelled')::int AS "cancelled30d",
       count(*) FILTER (WHERE starts_at > now() - interval '30 days' AND status = 'no_show')::int AS "noShow30d",
       COALESCE(sum(price_cents) FILTER (WHERE starts_at > now() - interval '30 days' AND starts_at <= now()
                                           AND status IN ('booked', 'completed')), 0)::int AS "revenue30dCents",
       COALESCE(sum(price_cents) FILTER (WHERE status = 'booked' AND starts_at > now()), 0)::int AS "upcomingCents",
       count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS "created30d"
     FROM appointments`,
  );
  const topServices = await query(
    `SELECT s.name, count(*)::int AS n
       FROM appointments a JOIN services s ON s.id = a.service_id
      WHERE a.starts_at > now() - interval '90 days' AND a.status IN ('booked', 'completed')
      GROUP BY s.name ORDER BY n DESC LIMIT 5`,
  );
  const logins = await one(
    `SELECT count(*) FILTER (WHERE action = 'login')::int AS ok,
            count(*) FILTER (WHERE action = 'login_failed')::int AS failed
       FROM audit_log WHERE at > now() - interval '7 days'`,
  );
  res.json({ users, appointments: appts, topServices, logins7d: logins });
});

// ---------- Acessos (sessões) ----------
const SESSION_ROW = `s.id, s.user_id AS "userId", u.name AS "userName", u.role AS "userRole", s.method, s.remember,
  s.created_at AS "createdAt", s.last_seen_at AS "lastSeenAt", s.expires_at AS "expiresAt",
  s.revoked_at AS "revokedAt", s.ip, s.user_agent AS "userAgent",
  (s.revoked_at IS NULL AND s.expires_at > now()) AS active`;

adminRouter.get('/admin/system/sessions', requireAdmin, async (req, res) => {
  const q = z
    .object({ userId: z.uuid().optional(), all: z.enum(['0', '1']).optional() })
    .parse(req.query);
  const rows = await query(
    `SELECT ${SESSION_ROW} FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE ($1::uuid IS NULL OR s.user_id = $1)
        AND ($2 OR (s.revoked_at IS NULL AND s.expires_at > now()))
      ORDER BY s.last_seen_at DESC LIMIT 200`,
    [q.userId ?? null, q.all === '1'],
  );
  res.json(rows.map((r) => ({ ...r, current: r.id === req.user!.sid })));
});

/** Encerra uma sessão: o aparelho é deslogado na próxima chamada à API. */
adminRouter.delete('/admin/system/sessions/:id', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  if (id === req.user!.sid) throw new HttpError(400, 'Esta é a sua sessão atual. Use "Sair" no Perfil.');
  const row = await one(
    `UPDATE sessions s SET revoked_at = now() FROM users u
      WHERE s.id = $1 AND u.id = s.user_id AND s.revoked_at IS NULL
      RETURNING u.name, s.user_agent AS ua`,
    [id],
  );
  if (!row) throw new HttpError(404, 'Sessão não encontrada ou já encerrada');
  audit(req, 'session_revoke', { target: row.name });
  res.status(204).end();
});

/** Desloga a pessoa de todos os aparelhos (menos o seu atual, se for você). */
adminRouter.post('/admin/system/users/:id/logout-all', requireAdmin, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const rows = await query(
    `UPDATE sessions SET revoked_at = now()
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() AND id IS DISTINCT FROM $2
      RETURNING id`,
    [id, req.user!.sid ?? null],
  );
  const user = await one('SELECT name FROM users WHERE id = $1', [id]);
  audit(req, 'session_revoke_all', { target: user?.name, details: { sessions: rows.length } });
  res.json({ revoked: rows.length });
});

// ---------- Segurança ----------
adminRouter.get('/admin/system/security', requireAdmin, async (_req, res) => {
  const failedByIp = await query(
    `SELECT ip, count(*)::int AS n, max(at) AS last,
            array_agg(DISTINCT user_name) FILTER (WHERE user_name IS NOT NULL) AS users
       FROM audit_log WHERE action = 'login_failed' AND at > now() - interval '7 days'
      GROUP BY ip ORDER BY n DESC LIMIT 20`,
  );
  const statuses = await one(
    `SELECT count(*) FILTER (WHERE status = 401)::int AS "unauthorized",
            count(*) FILTER (WHERE status = 403)::int AS "forbidden",
            count(*) FILTER (WHERE status = 429)::int AS "rateLimited",
            count(*) FILTER (WHERE status >= 500)::int AS "serverErrors"
       FROM request_log WHERE at > now() - interval '24 hours'`,
  );
  const topIps = await query(
    `SELECT ip, count(*)::int AS n, count(DISTINCT user_id)::int AS users,
            count(*) FILTER (WHERE status >= 400)::int AS errors, max(at) AS last
       FROM request_log WHERE at > now() - interval '24 hours'
      GROUP BY ip ORDER BY n DESC LIMIT 10`,
  );
  res.json({ failedByIp, statuses24h: statuses, topIps24h: topIps });
});

// ---------- Requisições ----------
adminRouter.get('/admin/system/requests', requireAdmin, async (req, res) => {
  const q = z
    .object({
      /** errors: só status >= 400; server: só >= 500. */
      only: z.enum(['errors', 'server']).optional(),
      q: z.string().trim().max(100).optional().default(''),
      userId: z.uuid().optional(),
      before: z.coerce.number().int().positive().optional(),
      limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    })
    .parse(req.query);
  const min = q.only === 'server' ? 500 : q.only === 'errors' ? 400 : 0;
  res.json(
    await query(
      `SELECT r.id, r.at, r.method, r.path, r.route, r.status, r.ms, r.user_id AS "userId", u.name AS "userName",
              r.ip, r.user_agent AS "userAgent", r.error
         FROM request_log r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.status >= $1
          AND ($2 = '' OR r.path ILIKE '%' || $2 || '%' OR r.ip = $2)
          AND ($3::uuid IS NULL OR r.user_id = $3)
          AND ($4::bigint IS NULL OR r.id < $4)
        ORDER BY r.id DESC LIMIT $5`,
      [min, q.q, q.userId ?? null, q.before ?? null, q.limit],
    ),
  );
});

/** Tráfego das últimas 24 h: por hora e por rota, com tempos de resposta. */
adminRouter.get('/admin/system/traffic', requireAdmin, async (_req, res) => {
  const hours = await query(
    `SELECT to_char(date_trunc('hour', at AT TIME ZONE $1), 'HH24') AS hour,
            date_trunc('hour', at) AS at, count(*)::int AS n,
            count(*) FILTER (WHERE status >= 500)::int AS errors
       FROM request_log WHERE at > now() - interval '24 hours'
      GROUP BY 1, 2 ORDER BY 2`,
    [config.timezone],
  );
  const totals = await one(
    `SELECT count(*)::int AS n, count(DISTINCT ip)::int AS ips, count(DISTINCT user_id)::int AS users,
            COALESCE(round(avg(ms)), 0)::int AS "avgMs",
            COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms), 0)::int AS "p95Ms",
            count(*) FILTER (WHERE status >= 500)::int AS errors,
            count(*) FILTER (WHERE status BETWEEN 400 AND 499)::int AS "clientErrors"
       FROM request_log WHERE at > now() - interval '24 hours'`,
  );
  const routes = await query(
    `SELECT method, COALESCE(route, path) AS route, count(*)::int AS n,
            round(avg(ms))::int AS "avgMs",
            percentile_cont(0.95) WITHIN GROUP (ORDER BY ms)::int AS "p95Ms",
            count(*) FILTER (WHERE status >= 400)::int AS errors
       FROM request_log WHERE at > now() - interval '24 hours'
      GROUP BY 1, 2 ORDER BY n DESC LIMIT 15`,
  );
  res.json({ hours, totals, routes });
});

// ---------- Servidor ----------
const startedAt = new Date();

adminRouter.get('/admin/system/server', requireAdmin, async (_req, res) => {
  const t0 = performance.now();
  const db = await one(
    `SELECT version() AS version, pg_database_size(current_database())::bigint AS size,
            now() AS now, current_setting('TimeZone') AS timezone,
            (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections`,
  );
  const dbMs = Math.round((performance.now() - t0) * 10) / 10;
  const tables = await query(
    `SELECT relname AS name,
            (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I', relname), false, true, '')))[1]::text::int AS rows,
            pg_total_relation_size(relid)::bigint AS size
       FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC`,
  );
  const migrations = await query(`SELECT name, applied_at AS "appliedAt" FROM schema_migrations ORDER BY name`);
  const mem = process.memoryUsage();
  res.json({
    api: {
      startedAt,
      uptimeSec: Math.round(process.uptime()),
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      pid: process.pid,
      memoryMb: { rss: Math.round(mem.rss / 1048576), heapUsed: Math.round(mem.heapUsed / 1048576) },
      now: new Date(),
    },
    db: {
      version: String(db.version).split(' on ')[0],
      sizeBytes: Number(db.size),
      pingMs: dbMs,
      connections: db.connections,
      timezone: db.timezone,
      now: db.now,
    },
    tables: tables.map((t) => ({ ...t, size: Number(t.size) })),
    migrations,
    config: {
      salonTimezone: config.timezone,
      corsOrigins: config.corsOrigins,
      googleLogin: !!config.googleClientId,
      appleLogin: !!config.appleClientId,
      email: !!config.smtpUrl,
      systemAdmin: !!config.systemAdminEmail,
    },
  });
});
