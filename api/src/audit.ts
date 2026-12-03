import type { Request } from 'express';
import { config } from './config.js';
import { one, query } from './db.js';

/**
 * Registra uma ação no log (quem, o quê, quando, de onde). Nunca derruba a requisição:
 * se o log falhar, só avisa no terminal.
 */
export function audit(
  req: Request,
  action: string,
  opts: {
    target?: string | null;
    details?: Record<string, unknown>;
    userId?: string | null;
    userName?: string;
    /** Não grava IP nem aparelho (ex.: exclusão de conta). */
    anonymous?: boolean;
  } = {},
) {
  // userId: null = de propósito sem usuário (ex.: a conta acabou de ser excluída).
  const userId = opts.userId !== undefined ? opts.userId : (req.user?.id ?? null);
  const ua = opts.anonymous ? null : String(req.headers['user-agent'] ?? '').slice(0, 300) || null;
  void query(
    `INSERT INTO audit_log (user_id, user_name, action, target, details, ip, user_agent)
     VALUES ($1, COALESCE($2, (SELECT name FROM users WHERE id = $1)), $3, $4, $5, $6, $7)`,
    [
      userId,
      opts.userName ?? req.user?.name ?? null,
      action,
      opts.target ?? null,
      opts.details ? JSON.stringify(opts.details) : null,
      opts.anonymous ? null : (req.ip ?? null),
      ua,
    ],
  ).catch((err) => console.error('Falha ao gravar log:', err.message));
}

/** Resumo de um agendamento para o log ("Corte · Ana · 05/12 14:00 · Maria"). */
export async function apptLabel(id: string) {
  const row = await one<{ label: string }>(
    `SELECT concat_ws(' · ', s.name, p.name,
              to_char(a.starts_at AT TIME ZONE $2, 'DD/MM HH24:MI'), u.name) AS label
       FROM appointments a
       JOIN services s ON s.id = a.service_id
       JOIN professionals p ON p.id = a.professional_id
       JOIN users u ON u.id = a.client_id
      WHERE a.id = $1`,
    [id, config.timezone],
  );
  return row?.label ?? id;
}
