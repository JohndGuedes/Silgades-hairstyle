import { query } from './db.js';
import { emailClient, fire } from './emails.js';
import { pushClient } from './push.js';

/**
 * Lembretes de 24 h: a cada 10 min, pega os horários que começam nas próximas 24 h (e daqui a
 * mais de 2 h), marcados há mais de 1 h, e que ainda não receberam lembrete.
 * Vai por e-mail (se o salão deixou ligado) e no celular (só para quem ativou as notificações).
 */
export function scheduleReminders() {
  const run = async () => {
    const due = await query<{ id: string }>(
      `UPDATE appointments SET reminder_sent_at = now()
        WHERE id IN (
          SELECT a.id FROM appointments a JOIN users u ON u.id = a.client_id
           WHERE a.status = 'booked' AND a.reminder_sent_at IS NULL AND u.email IS NOT NULL
             AND a.starts_at BETWEEN now() + interval '2 hours' AND now() + interval '24 hours'
             AND COALESCE(a.rescheduled_at, a.created_at) < now() - interval '1 hour')
        RETURNING id`,
    );
    for (const r of due) {
      fire(emailClient('reminder', r.id));
      fire(pushClient('reminder', r.id));
    }
    if (due.length) console.log(`Lembretes enviados: ${due.length}`);
  };
  const tick = () => void run().catch((err) => console.error('Falha nos lembretes:', err.message));
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 10 * 60_000).unref();
}
