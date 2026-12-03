import { transaction } from './db.js';

export const ERASED = 'Conta excluída';

/**
 * Exclusão definitiva (LGPD): apaga a conta, os agendamentos, as sessões e os códigos de senha,
 * e tira dos logs o que identifica a pessoa (nome, IP e aparelho). Os logs continuam existindo
 * para a segurança do sistema, mas sem dados pessoais.
 */
export async function eraseUser(id: string) {
  return transaction(async (db) => {
    const user = (await db.query('SELECT name FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!user) return null;
    const counts = (
      await db.query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE status = 'booked' AND starts_at > now())::int AS upcoming
           FROM appointments WHERE client_id = $1`,
        [id],
      )
    ).rows[0];
    await db.query(
      `UPDATE audit_log SET user_name = $2, ip = NULL, user_agent = NULL WHERE user_id = $1`,
      [id, ERASED],
    );
    // Nome dela em ações de outras pessoas (ex.: "Corte · Ana · 05/12 14:00 · Maria").
    await db.query(
      `UPDATE audit_log SET target = replace(target, $1, $2) WHERE target LIKE '%' || $1 || '%'`,
      [user.name, ERASED],
    );
    await db.query('UPDATE request_log SET ip = NULL, user_agent = NULL WHERE user_id = $1', [id]);
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    return { appointments: counts.total as number, upcoming: counts.upcoming as number };
  });
}
