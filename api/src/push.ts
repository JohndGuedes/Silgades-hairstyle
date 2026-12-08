import { Router } from 'express';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { z } from 'zod';
import { audit } from './audit.js';
import { requireAuth } from './auth.js';
import { config } from './config.js';
import { one, query } from './db.js';
import { whenText } from './emails.js';
import { HttpError } from './http.js';

/*
 * Notificações no celular (Web Push). Só recebe quem ativou no Perfil, e só no aparelho em que ativou:
 * sem linha em push_subscriptions, com a sessão encerrada ou depois de sair da conta, nada é enviado.
 */

async function vapid() {
  const find = () => one<{ publicKey: string; privateKey: string }>('SELECT public_key AS "publicKey", private_key AS "privateKey" FROM push_keys');
  const saved = await find();
  if (saved) return saved;
  const k = generateVAPIDKeys();
  await query('INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [k.publicKey, k.privateKey]);
  return (await find())!;
}

/** Quem envia, para os serviços de notificação. Precisa ser https (no local o app é http). */
const SUBJECT = config.appUrl.startsWith('https:') ? config.appUrl : 'https://silguedes.com.br';

/** Só os serviços de notificação dos navegadores: o servidor não chama endereços quaisquer. */
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const endpointSchema = z
  .url()
  .max(2000)
  .refine((u) => {
    const { protocol, hostname, port } = new URL(u);
    return protocol === 'https:' && !port && HOSTS.test(hostname);
  }, 'Este navegador não é compatível com as notificações.');

interface Message {
  title: string;
  body: string;
  /** Tela que abre ao tocar. */
  url: string;
  /** Mensagem com a mesma etiqueta substitui a anterior. */
  tag: string;
}

/** Envia para os aparelhos em que essas pessoas ativaram. Quem não ativou não recebe nada. */
async function send(userIds: string[], m: Message) {
  if (!userIds.length) return;
  const subs = await query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
    `SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id
      WHERE p.user_id = ANY($1) AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [userIds],
  );
  if (!subs.length) return;
  const keys = await vapid();
  // Formato que o service worker do Angular mostra sozinho.
  const payload = JSON.stringify({
    notification: {
      title: m.title,
      body: m.body,
      icon: '/icons/icon-192x192.png',
      tag: m.tag,
      data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url: m.url } } },
    },
  });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          vapidDetails: { subject: SUBJECT, ...keys },
          TTL: 12 * 3600,
          urgency: 'high',
          timeout: 10_000,
        });
      } catch (err: any) {
        // Desativou pelo aparelho ou desinstalou o app: esquece este aparelho.
        if (err.statusCode === 404 || err.statusCode === 410) await query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
        else console.error('Falha na notificação:', err.statusCode ?? err.message);
      }
    }),
  );
}

async function apptInfo(id: string) {
  return one<{ clientId: string; client: string; service: string; startsAt: Date; date: string; isToday: boolean; verdict: string | null }>(
    `SELECT a.client_id AS "clientId", u.name AS client, s.name AS service, a.starts_at AS "startsAt",
            to_char(a.starts_at AT TIME ZONE $2, 'YYYY-MM-DD') AS date,
            (a.starts_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date AS "isToday",
            (SELECT verdict FROM payment_receipts r WHERE r.appointment_id = a.id) AS verdict
       FROM appointments a JOIN services s ON s.id = a.service_id JOIN users u ON u.id = a.client_id WHERE a.id = $1`,
    [id, config.timezone],
  );
}

/** Aviso para a dona e o admin que ativaram. */
export async function pushStaff(kind: 'booked' | 'rescheduled' | 'cancelled' | 'receipt', appointmentId: string) {
  const a = await apptInfo(appointmentId);
  if (!a) return;
  const staff = await query<{ id: string }>(`SELECT id FROM users WHERE role IN ('owner', 'admin')`);
  const title = {
    booked: 'Novo agendamento',
    rescheduled: 'Horário remarcado',
    cancelled: 'Agendamento cancelado',
    receipt: a.verdict === 'alert' ? 'Comprovante com alerta' : 'Comprovante enviado',
  }[kind];
  await send(staff.map((u) => u.id), {
    title,
    body: `${a.client}: ${a.service}, ${whenText(a.startsAt)}`,
    url: `/admin/agenda?dia=${a.date}&id=${appointmentId}`,
    tag: `${kind}-${appointmentId}`,
  });
}

/** Aviso para a cliente, se ela ativou. */
export async function pushClient(kind: 'reminder' | 'paid' | 'rescheduled' | 'cancelled', appointmentId: string) {
  const a = await apptInfo(appointmentId);
  // Cancelar um horário que já passou é só arrumação da agenda.
  if (!a || (kind === 'cancelled' && a.startsAt.getTime() < Date.now())) return;
  const when = whenText(a.startsAt);
  const { title, body } = {
    reminder: { title: `Seu horário é ${a.isToday ? 'hoje' : 'amanhã'}, às ${when.split('às ')[1]}`, body: `${a.service}. Te esperamos!` },
    paid: { title: 'Pagamento confirmado', body: `O salão confirmou o pagamento: ${a.service}, ${when}` },
    rescheduled: { title: 'O salão remarcou seu horário', body: `Novo horário: ${when} (${a.service})` },
    cancelled: { title: 'O salão cancelou seu horário', body: `${a.service}, ${when}. Toque para ver e marcar outro.` },
  }[kind];
  await send([a.clientId], {
    title,
    body,
    url: '/meus-horarios',
    tag: `${kind}-${appointmentId}`,
  });
}

// ---------- Ativar e desativar ----------
export const pushRouter = Router();

pushRouter.get('/push/key', requireAuth, async (_req, res) => {
  res.json({ publicKey: (await vapid()).publicKey });
});

/** Este aparelho está ativo para esta conta? */
pushRouter.post('/push/status', requireAuth, async (req, res) => {
  const { endpoint } = z.object({ endpoint: z.string().max(2000) }).parse(req.body);
  const row = await one('SELECT 1 FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2 AND session_id = $3', [
    endpoint,
    req.user!.id,
    req.user!.sid ?? null,
  ]);
  res.json({ active: !!row });
});

pushRouter.post('/push/subscriptions', requireAuth, async (req, res) => {
  const b = z
    .object({
      endpoint: endpointSchema,
      keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{16,40}=*$/) }),
    })
    .parse(req.body);
  if (!req.user!.sid) throw new HttpError(409, 'Feche e abra o app, e tente de novo.');
  // O mesmo aparelho pode ter trocado de conta: passa a valer só para a atual.
  await query(
    `INSERT INTO push_subscriptions (user_id, session_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, session_id = $2, p256dh = $4, auth = $5, created_at = now()`,
    [req.user!.id, req.user!.sid, b.endpoint, b.keys.p256dh, b.keys.auth],
  );
  // No máximo 10 aparelhos por pessoa: os mais antigos saem.
  await query(
    `DELETE FROM push_subscriptions WHERE id IN
       (SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC OFFSET 10)`,
    [req.user!.id],
  );
  audit(req, 'push_on');
  res.status(204).end();
});

pushRouter.post('/push/unsubscribe', requireAuth, async (req, res) => {
  const { endpoint } = z.object({ endpoint: z.string().max(2000) }).parse(req.body);
  const gone = await query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2 RETURNING id', [endpoint, req.user!.id]);
  if (gone.length) audit(req, 'push_off');
  res.status(204).end();
});
