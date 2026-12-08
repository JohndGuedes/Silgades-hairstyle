import { createHash } from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { z } from 'zod';
import { one, query, transaction } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { isStaff, requireStaff, requireAuth } from '../auth.js';
import { findDayLoad, findSlots, localDate } from '../availability.js';
import { audit, apptLabel } from '../audit.js';
import { emailClient, emailStaff, fire } from '../emails.js';
import { pushClient, pushStaff } from '../push.js';
import { calendarKey } from '../calendar.js';
import { normalizePixKey, pixCode } from '../pix.js';
import { analyze, findE2e, readReceipt } from '../receipt.js';
import { clientNameSchema, emailSchema, optionalPhoneSchema } from '../validation.js';

export const scheduleRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (AAAA-MM-DD)');
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'Hora inválida (HH:MM)');
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Data/hora inválida');

const APPT_SELECT = `
  SELECT a.id, a.status, a.notes, a.price_cents AS "priceCents",
         a.starts_at AS "startsAt", a.ends_at AS "endsAt",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt", a.rescheduled_at AS "rescheduledAt",
         a.wa_confirm_at AS "waConfirmAt", a.wa_reminder_at AS "waReminderAt",
         a.pay_method AS "payMethod", a.pix_claimed_at AS "pixClaimedAt", a.paid_at AS "paidAt",
         (SELECT json_build_object('verdict', r.verdict, 'checks', r.checks, 'mime', r.mime, 'uploadedAt', r.uploaded_at)
            FROM payment_receipts r WHERE r.appointment_id = a.id) AS receipt,
         to_char(a.starts_at AT TIME ZONE $TZ, 'YYYY-MM-DD') AS date,
         to_char(a.starts_at AT TIME ZONE $TZ, 'HH24:MI') AS time,
         to_char(a.ends_at AT TIME ZONE $TZ, 'HH24:MI') AS "endTime",
         json_build_object('id', s.id, 'name', s.name, 'durationMin', s.duration_min, 'imageUrl', s.image_url) AS service,
         json_build_object('id', p.id, 'name', p.name, 'imageUrl', p.image_url) AS professional,
         json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'phone', u.phone) AS client
  FROM appointments a
  JOIN services s ON s.id = a.service_id
  JOIN professionals p ON p.id = a.professional_id
  JOIN users u ON u.id = a.client_id`;

/** Substitui $TZ pelo próximo parâmetro posicional. */
async function apptQuery(where: string, params: unknown[]) {
  const tzParam = `$${params.length + 1}`;
  const rows = await query(`${APPT_SELECT} ${where}`.replaceAll('$TZ', tzParam), [...params, config.timezone]);
  // Chave do link "Adicionar ao calendário" (.ics), que abre sem login.
  return rows.map((r) => ({ ...r, calendarKey: calendarKey(r.id) }));
}

// ---------- Configurações ----------
const SETTINGS_FIELDS = `salon_name AS "salonName", slot_interval_min AS "slotIntervalMin",
  min_advance_min AS "minAdvanceMin", max_days_ahead AS "maxDaysAhead", cancel_limit_min AS "cancelLimitMin",
  address, whatsapp, instagram, about, notify_staff AS "notifyStaff", email_clients AS "emailClients",
  wa_confirm_template AS "waConfirmTemplate", wa_reminder_template AS "waReminderTemplate",
  pix_key IS NOT NULL AS "pixEnabled"`;
/** Dados do Pix: só a equipe vê em Ajustes (a cliente recebe o código pronto do agendamento dela). */
const PIX_FIELDS = `pix_key AS "pixKey", pix_name AS "pixName", pix_city AS "pixCity"`;

const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => v || null);

scheduleRouter.get('/settings', async (_req, res) => {
  res.json({
    ...(await one(`SELECT ${SETTINGS_FIELDS} FROM settings`)),
    timezone: config.timezone,
    privacy: { controller: config.privacyController || null, email: config.privacyEmail || null },
  });
});

scheduleRouter.get('/admin/settings', requireStaff, async (_req, res) => {
  res.json({ ...(await one(`SELECT ${SETTINGS_FIELDS}, ${PIX_FIELDS} FROM settings`)), timezone: config.timezone });
});

scheduleRouter.put('/admin/settings', requireStaff, async (req, res) => {
  const s = z
    .object({
      salonName: z.string().trim().min(1).max(100),
      slotIntervalMin: z.number().int().min(5).max(120),
      minAdvanceMin: z.number().int().min(0).max(60 * 24 * 7),
      maxDaysAhead: z.number().int().min(1).max(365),
      cancelLimitMin: z.number().int().min(0).max(60 * 24 * 7),
      address: optText(200),
      whatsapp: z
        .string()
        .nullish()
        .transform((v) => (v ?? '').replace(/\D/g, '') || null)
        .refine((v) => !v || v.length === 10 || v.length === 11 || v.length === 13, 'WhatsApp inválido (use DDD + número)'),
      instagram: optText(60).transform((v) => (v ? v.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '') : null)),
      about: optText(800),
      notifyStaff: z.boolean().optional().default(true),
      emailClients: z.boolean().optional().default(true),
      waConfirmTemplate: optText(1000),
      waReminderTemplate: optText(1000),
      // Ausente (versão antiga do app aberta) mantém o que está salvo; vazio desliga o Pix.
      pixKey: z
        .string()
        .max(100)
        .nullable()
        .transform((v) => v?.trim() || null)
        .refine((v) => !v || normalizePixKey(v), 'Chave Pix inválida (celular precisa do +55)')
        .transform((v) => (v ? normalizePixKey(v) : null))
        .optional(),
      pixName: optText(25),
      pixCity: optText(15),
    })
    .parse(req.body);
  const row = await one(
    `UPDATE settings SET salon_name = $1, slot_interval_min = $2, min_advance_min = $3,
       max_days_ahead = $4, cancel_limit_min = $5, address = $6, whatsapp = $7, instagram = $8, about = $9,
       notify_staff = $10, email_clients = $11, wa_confirm_template = $12, wa_reminder_template = $13,
       pix_key = CASE WHEN $14 THEN $15 ELSE pix_key END,
       pix_name = CASE WHEN $14 THEN $16 ELSE pix_name END,
       pix_city = CASE WHEN $14 THEN $17 ELSE pix_city END
       RETURNING ${SETTINGS_FIELDS}, ${PIX_FIELDS}`,
    [s.salonName, s.slotIntervalMin, s.minAdvanceMin, s.maxDaysAhead, s.cancelLimitMin, s.address, s.whatsapp,
     s.instagram, s.about, s.notifyStaff, s.emailClients, s.waConfirmTemplate, s.waReminderTemplate,
     s.pixKey !== undefined, s.pixKey ?? null, s.pixName, s.pixCity],
  );
  audit(req, 'settings_update', { details: s });
  res.json({ ...row, timezone: config.timezone });
});

// ---------- Página do salão (pública) ----------
/** Horário de funcionamento por dia da semana (do primeiro início ao último fim da equipe ativa). */
scheduleRouter.get('/salon/hours', async (_req, res) => {
  res.json(
    await query(
      `SELECT w.weekday, to_char(min(w.start_time), 'HH24:MI') AS open, to_char(max(w.end_time), 'HH24:MI') AS close
         FROM working_hours w JOIN professionals p ON p.id = w.professional_id AND p.active
        GROUP BY w.weekday ORDER BY w.weekday`,
    ),
  );
});

// ---------- Salão fechado (feriados, recesso) ----------
const CLOSURE_FIELDS = `id, to_char(date_from, 'YYYY-MM-DD') AS "from", to_char(date_to, 'YYYY-MM-DD') AS "to", reason`;

/** Próximos dias fechados (público: a cliente vê no calendário e na página do salão). */
scheduleRouter.get('/closures', async (_req, res) => {
  res.json(
    await query(`SELECT ${CLOSURE_FIELDS} FROM salon_closures WHERE ends_at > now() ORDER BY date_from LIMIT 50`),
  );
});

/** Quantos agendamentos já existem nesses dias (para avisar antes de fechar). */
scheduleRouter.get('/admin/closures/conflicts', requireStaff, async (req, res) => {
  const q = z.object({ from: dateStr, to: dateStr }).parse(req.query);
  res.json(
    await apptQuery(
      `WHERE a.status = 'booked' AND (a.starts_at AT TIME ZONE $TZ)::date BETWEEN $1::date AND $2::date
       ORDER BY a.starts_at`,
      [q.from, q.to],
    ),
  );
});

scheduleRouter.post('/admin/closures', requireStaff, async (req, res) => {
  const b = z
    .object({ from: dateStr, to: dateStr, reason: z.string().trim().max(100).nullish() })
    .parse(req.body);
  if (b.to < b.from) throw new HttpError(400, 'A data final deve ser igual ou depois da inicial');
  const row = await one(
    `INSERT INTO salon_closures (date_from, date_to, starts_at, ends_at, reason)
     VALUES ($1::date, $2::date, $1::date::timestamp AT TIME ZONE $4, ($2::date + 1)::timestamp AT TIME ZONE $4, $3)
     RETURNING ${CLOSURE_FIELDS}`,
    [b.from, b.to, b.reason || null, config.timezone],
  );
  audit(req, 'closure_create', { target: b.reason || 'Salão fechado', details: { from: b.from, to: b.to } });
  res.status(201).json(row);
});

scheduleRouter.delete('/admin/closures/:id', requireStaff, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const row = await one(`DELETE FROM salon_closures WHERE id = $1 RETURNING ${CLOSURE_FIELDS}`, [id]);
  if (row) audit(req, 'closure_delete', { target: row.reason || 'Salão fechado', details: { from: row.from, to: row.to } });
  res.status(204).end();
});

// ---------- Jornada semanal ----------
scheduleRouter.get('/admin/professionals/:id/hours', requireStaff, async (req, res) => {
  res.json(
    await query(
      `SELECT weekday, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end"
       FROM working_hours WHERE professional_id = $1 ORDER BY weekday, start_time`,
      [req.params.id],
    ),
  );
});

scheduleRouter.put('/admin/professionals/:id/hours', requireStaff, async (req, res) => {
  const hours = z
    .array(z.object({ weekday: z.number().int().min(0).max(6), start: timeStr, end: timeStr }))
    .max(50)
    .parse(req.body);

  for (const h of hours) {
    if (h.end <= h.start) throw new HttpError(400, `Intervalo ${h.start}–${h.end} inválido`);
  }
  for (let wd = 0; wd <= 6; wd++) {
    const day = hours.filter((h) => h.weekday === wd).sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < day.length; i++) {
      if (day[i].start < day[i - 1].end) throw new HttpError(400, 'Há intervalos sobrepostos no mesmo dia');
    }
  }

  await transaction(async (db) => {
    await db.query('DELETE FROM working_hours WHERE professional_id = $1', [req.params.id]);
    for (const h of hours) {
      await db.query(
        'INSERT INTO working_hours (professional_id, weekday, start_time, end_time) VALUES ($1, $2, $3, $4)',
        [req.params.id, h.weekday, h.start, h.end],
      );
    }
  });
  const pro = await one('SELECT name FROM professionals WHERE id = $1', [req.params.id]);
  audit(req, 'hours_update', { target: pro?.name, details: { intervals: hours.length } });
  res.status(204).end();
});

// ---------- Bloqueios (folgas, férias) ----------
scheduleRouter.get('/admin/professionals/:id/time-off', requireStaff, async (req, res) => {
  res.json(
    await query(
      `SELECT id, reason,
         to_char(starts_at AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS start,
         to_char(ends_at AT TIME ZONE $2, 'YYYY-MM-DD"T"HH24:MI') AS "end"
       FROM time_off WHERE professional_id = $1 AND ends_at > now() ORDER BY starts_at`,
      [req.params.id, config.timezone],
    ),
  );
});

scheduleRouter.post('/admin/professionals/:id/time-off', requireStaff, async (req, res) => {
  const b = z
    .object({ start: localDateTime, end: localDateTime, reason: z.string().trim().max(200).nullish() })
    .parse(req.body);
  if (b.end <= b.start) throw new HttpError(400, 'O fim deve ser depois do início');
  const row = await one(
    `INSERT INTO time_off (professional_id, starts_at, ends_at, reason)
     VALUES ($1, $2::timestamp AT TIME ZONE $5, $3::timestamp AT TIME ZONE $5, $4) RETURNING id`,
    [req.params.id, b.start, b.end, b.reason || null, config.timezone],
  );
  const pro = await one('SELECT name FROM professionals WHERE id = $1', [req.params.id]);
  audit(req, 'time_off_create', { target: pro?.name, details: b });
  res.status(201).json({ id: row.id, ...b });
});

scheduleRouter.delete('/admin/time-off/:id', requireStaff, async (req, res) => {
  const off = await one(
    `DELETE FROM time_off t USING professionals p WHERE t.id = $1 AND p.id = t.professional_id
     RETURNING p.name, to_char(t.starts_at AT TIME ZONE $2, 'DD/MM HH24:MI') AS start`,
    [req.params.id, config.timezone],
  );
  if (off) audit(req, 'time_off_delete', { target: off.name, details: { start: off.start } });
  res.status(204).end();
});

// ---------- Disponibilidade (público) ----------
/** Parâmetros comuns de `/availability` e `/availability/days`. */
function availabilityQuery(raw: unknown) {
  const q = z
    .object({
      professionalId: z.uuid(),
      serviceId: z.uuid(),
      from: dateStr,
      to: dateStr.optional(),
      /** Ao remarcar: o horário atual deste agendamento aparece como livre. */
      exclude: z.uuid().optional(),
    })
    .parse(raw);
  const to = q.to ?? q.from;
  if (to < q.from) throw new HttpError(400, 'Intervalo de datas inválido');
  const days = (Date.parse(to) - Date.parse(q.from)) / 86_400_000;
  if (days > 62) throw new HttpError(400, 'Intervalo máximo de 62 dias');
  return { ...q, to, exclude: q.exclude ?? null };
}

scheduleRouter.get('/availability', async (req, res) => {
  const q = availabilityQuery(req.query);
  res.json(await findSlots(q.professionalId, q.serviceId, q.from, q.to, q.exclude));
});

/** Lotação por dia (total de horários x livres), para o anel do calendário. Mesmos parâmetros. */
scheduleRouter.get('/availability/days', async (req, res) => {
  const q = availabilityQuery(req.query);
  res.json(await findDayLoad(q.professionalId, q.serviceId, q.from, q.to, q.exclude));
});

// ---------- Agendamentos do cliente ----------
scheduleRouter.post('/appointments', requireAuth, async (req, res) => {
  const b = z
    .object({
      professionalId: z.uuid(),
      serviceId: z.uuid(),
      startsAt: z.iso.datetime({ offset: true }),
      notes: z.string().trim().max(500).nullish(),
    })
    .parse(req.body);

  // E-mail confirmado: assim a confirmação, o lembrete e o "esqueci a senha" chegam.
  const me = await one('SELECT email_verified_at IS NOT NULL AS ok FROM users WHERE id = $1', [req.user!.id]);
  if (!me?.ok && !isStaff(req.user!.role)) {
    throw new HttpError(403, 'Confirme seu e-mail para agendar. Enviamos um código para você.');
  }

  // Revalida no servidor: o horário precisa estar entre os livres agora.
  const date = await localDate(b.startsAt);
  const slots = await findSlots(b.professionalId, b.serviceId, date, date);
  const wanted = Date.parse(b.startsAt);
  if (!slots.some((s) => Date.parse(s.startsAt) === wanted)) {
    throw new HttpError(409, 'Horário indisponível. Escolha outro.');
  }

  // Limite simples contra abuso: no máximo 3 agendamentos futuros por cliente.
  const active = await one(
    `SELECT count(*)::int AS n FROM appointments WHERE client_id = $1 AND status = 'booked' AND starts_at > now()`,
    [req.user!.id],
  );
  if (!isStaff(req.user!.role) && active.n >= 3) {
    throw new HttpError(409, 'Você já tem 3 agendamentos futuros. Cancele um para marcar outro.');
  }

  // A restrição no_overlap do banco garante que não haja reserva dupla em corrida.
  const row = await one(
    `INSERT INTO appointments (client_id, professional_id, service_id, starts_at, ends_at, price_cents, notes)
     SELECT $1, $2, s.id, $4::timestamptz, $4::timestamptz + make_interval(mins => s.duration_min), s.price_cents, $5
     FROM services s WHERE s.id = $3
     RETURNING id`,
    [req.user!.id, b.professionalId, b.serviceId, b.startsAt, b.notes || null],
  );
  audit(req, 'appointment_create', { target: await apptLabel(row.id) });
  fire(emailClient('booked', row.id));
  if (!isStaff(req.user!.role)) {
    fire(emailStaff('booked', row.id));
    fire(pushStaff('booked', row.id));
  }
  const [appt] = await apptQuery('WHERE a.id = $1', [row.id]);
  res.status(201).json(appt);
});

scheduleRouter.get('/appointments/mine', requireAuth, async (req, res) => {
  res.json(
    await apptQuery(
      `WHERE a.client_id = $1
       ORDER BY (a.status = 'booked' AND a.ends_at > now()) DESC,
                CASE WHEN a.status = 'booked' AND a.ends_at > now() THEN a.starts_at END ASC,
                a.starts_at DESC
       LIMIT 100`,
      [req.user!.id],
    ),
  );
});

scheduleRouter.post('/appointments/:id/cancel', requireAuth, async (req, res) => {
  const appt = await one(
    `SELECT a.client_id, a.status, a.starts_at,
       a.starts_at - now() < make_interval(mins => st.cancel_limit_min) AS too_late
     FROM appointments a, settings st WHERE a.id = $1`,
    [req.params.id],
  );
  const isAdmin = isStaff(req.user!.role);
  if (!appt || (!isAdmin && appt.client_id !== req.user!.id)) throw new HttpError(404, 'Agendamento não encontrado');
  if (appt.status !== 'booked') throw new HttpError(409, 'Este agendamento não pode ser cancelado');
  if (!isAdmin && appt.too_late) {
    throw new HttpError(409, 'Prazo para cancelamento online encerrado. Entre em contato com o salão.');
  }
  await query(`UPDATE appointments SET status = 'cancelled' WHERE id = $1`, [req.params.id]);
  const cid = String(req.params.id);
  audit(req, 'appointment_cancel', { target: await apptLabel(cid) });
  if (appt.client_id === req.user!.id) {
    fire(emailClient('cancelled', cid));
    if (!isAdmin) {
      fire(emailStaff('cancelled', cid));
      fire(pushStaff('cancelled', cid));
    }
  } else {
    fire(emailClient('cancelled_by_salon', cid));
    fire(pushClient('cancelled', cid));
  }
  const [updated] = await apptQuery('WHERE a.id = $1', [req.params.id]);
  res.json(updated);
});

// ---------- Pagamento ----------
/** Agendamento da própria cliente que ainda pode ser pago. */
async function payable(id: string, userId: string) {
  const a = await one(
    `SELECT a.status, a.price_cents, a.paid_at, a.pix_claimed_at, a.created_at, st.pix_key, st.pix_name, st.pix_city, st.salon_name
     FROM appointments a, settings st WHERE a.id = $1 AND a.client_id = $2`,
    [id, userId],
  );
  if (!a) throw new HttpError(404, 'Agendamento não encontrado');
  if (a.status !== 'booked' && a.status !== 'completed') throw new HttpError(409, 'Este agendamento foi cancelado');
  if (a.paid_at) throw new HttpError(409, 'Este agendamento já está pago');
  return a;
}

/** Código Pix (copia e cola e QR) com o valor do agendamento. */
scheduleRouter.get('/appointments/:id/pix', requireAuth, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const a = await payable(id, req.user!.id);
  if (!a.pix_key || !a.price_cents) throw new HttpError(409, 'Pix indisponível. Pague no salão.');
  const code = pixCode({
    key: a.pix_key,
    name: a.pix_name || a.salon_name,
    city: a.pix_city || '',
    amountCents: a.price_cents,
    txid: id,
  });
  const svg = await QRCode.toString(code, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
  res.json({ code, amountCents: a.price_cents, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
});

/** A cliente escolhe como pagar. Depois de mandar o comprovante, a forma não muda mais por aqui. */
scheduleRouter.post('/appointments/:id/payment', requireAuth, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const b = z.object({ method: z.enum(['pix', 'salon']) }).parse(req.body);
  const a = await payable(id, req.user!.id);
  if (a.pix_claimed_at) throw new HttpError(409, 'Você já enviou o comprovante. Fale com o salão para mudar.');
  if (b.method === 'pix' && (!a.pix_key || !a.price_cents)) throw new HttpError(409, 'Pix indisponível. Pague no salão.');
  await query(`UPDATE appointments SET pay_method = $2 WHERE id = $1 AND paid_at IS NULL AND pix_claimed_at IS NULL`, [id, b.method]);
  const [appt] = await apptQuery('WHERE a.id = $1', [id]);
  res.json(appt);
});

/** Comprovante do Pix (imagem ou PDF no corpo): guarda, lê e confere se faz sentido. Não marca como pago. */
scheduleRouter.post(
  '/appointments/:id/receipt',
  requireAuth,
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 15,
    keyGenerator: (req) => req.user!.id,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Muitos envios. Aguarde um pouco e tente de novo.' },
  }),
  express.raw({ type: ['image/*', 'application/pdf', 'application/octet-stream'], limit: '10mb' }),
  async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const a = await payable(id, req.user!.id);
    if (!a.pix_key || !a.price_cents) throw new HttpError(409, 'Pix indisponível. Pague no salão.');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Envie uma imagem ou um PDF do comprovante.');

    const { file, mime, text } = await readReceipt(req.body);
    const sha256 = createHash('sha256').update(req.body).digest('hex');
    const e2e = findE2e(text);
    const ctx = await one(
      `SELECT EXISTS (SELECT 1 FROM payment_receipts WHERE appointment_id <> $1 AND (sha256 = $2 OR e2e_id = $3)) AS reused,
              to_char($4::timestamptz AT TIME ZONE $5, 'YYYY-MM-DD') AS "bookedOn",
              to_char(now() AT TIME ZONE $5, 'YYYY-MM-DD') AS today`,
      [id, sha256, e2e, a.created_at, config.timezone],
    );
    const { verdict, checks } = analyze(text, {
      amountCents: a.price_cents,
      pixKey: a.pix_key,
      pixName: a.pix_name || a.salon_name,
      txid: id.replace(/-/g, '').slice(0, 25),
      ...ctx,
    });

    await transaction(async (db) => {
      // Pode ter sido pago ou cancelado enquanto o comprovante era lido.
      const up = await db.query(
        `UPDATE appointments SET pay_method = 'pix', pix_claimed_at = now()
         WHERE id = $1 AND paid_at IS NULL AND status IN ('booked', 'completed')`,
        [id],
      );
      if (!up.rowCount) throw new HttpError(409, 'Este agendamento mudou. Abra de novo e confira.');
      await db.query(
        `INSERT INTO payment_receipts (appointment_id, file, mime, sha256, e2e_id, verdict, checks)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (appointment_id) DO UPDATE SET file = $2, mime = $3, sha256 = $4, e2e_id = $5, verdict = $6,
           checks = $7, uploaded_at = now()`,
        [id, file, mime, sha256, e2e, verdict, JSON.stringify(checks)],
      );
    });
    audit(req, 'payment_receipt', { target: await apptLabel(id), details: { verdict } });
    if (!isStaff(req.user!.role)) fire(pushStaff('receipt', id));
    const [appt] = await apptQuery('WHERE a.id = $1', [id]);
    res.json(appt);
  },
);

/** O arquivo do comprovante: só a própria cliente e a equipe. */
scheduleRouter.get('/appointments/:id/receipt', requireAuth, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const r = await one(
    `SELECT r.file, r.mime FROM payment_receipts r JOIN appointments a ON a.id = r.appointment_id
     WHERE a.id = $1 AND (a.client_id = $2 OR $3)`,
    [id, req.user!.id, isStaff(req.user!.role)],
  );
  if (!r) throw new HttpError(404, 'Comprovante não encontrado');
  res.set({ 'Content-Type': r.mime, 'Cache-Control': 'private, no-store' }).send(r.file);
});

/** O salão confirma (ou desfaz) o recebimento. */
scheduleRouter.post('/admin/appointments/:id/paid', requireStaff, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const { paid } = z.object({ paid: z.boolean() }).parse(req.body);
  const row = await one(
    `UPDATE appointments a SET paid_at = CASE WHEN $2 THEN coalesce(a.paid_at, now()) END
       FROM (SELECT id, paid_at FROM appointments WHERE id = $1 FOR UPDATE) old
      WHERE a.id = old.id RETURNING a.client_id, old.paid_at IS NULL AS was_open`,
    [id, paid],
  );
  if (!row) throw new HttpError(404, 'Agendamento não encontrado');
  if (paid && row.was_open && row.client_id !== req.user!.id) fire(pushClient('paid', id));
  audit(req, paid ? 'payment_confirm' : 'payment_undo', { target: await apptLabel(id) });
  const [appt] = await apptQuery('WHERE a.id = $1', [id]);
  res.json(appt);
});

// Remarcar: troca o horário do MESMO agendamento numa operação só (nunca fica sem horário).
scheduleRouter.post('/appointments/:id/reschedule', requireAuth, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const b = z.object({ startsAt: z.iso.datetime({ offset: true }) }).parse(req.body);
  const appt = await one(
    `SELECT a.client_id, a.status, a.professional_id, a.service_id, a.starts_at,
       a.starts_at - now() < make_interval(mins => st.cancel_limit_min) AS too_late
     FROM appointments a, settings st WHERE a.id = $1`,
    [id],
  );
  const isAdmin = isStaff(req.user!.role);
  if (!appt || (!isAdmin && appt.client_id !== req.user!.id)) throw new HttpError(404, 'Agendamento não encontrado');
  if (appt.status !== 'booked') throw new HttpError(409, 'Este agendamento não pode ser remarcado');
  if (!isAdmin && appt.too_late) {
    throw new HttpError(409, 'Prazo para remarcar online encerrado. Entre em contato com o salão.');
  }

  // Revalida: o novo horário precisa estar livre (ignorando o próprio agendamento).
  const date = await localDate(b.startsAt);
  // Admin remarca sem as regras de antecedência/limite de dias (só não pode no passado).
  const slots = await findSlots(appt.professional_id, appt.service_id, date, date, id, isAdmin);
  if (!slots.some((s) => Date.parse(s.startsAt) === Date.parse(b.startsAt))) {
    throw new HttpError(409, 'Horário indisponível. Escolha outro.');
  }

  // A restrição no_overlap do banco continua protegendo contra corrida.
  await query(
    `UPDATE appointments a
     SET starts_at = $2::timestamptz, ends_at = $2::timestamptz + make_interval(mins => s.duration_min),
         rescheduled_at = now(), reminder_sent_at = NULL, wa_reminder_at = NULL
     FROM services s WHERE s.id = a.service_id AND a.id = $1`,
    [id, b.startsAt],
  );
  audit(req, 'appointment_reschedule', { target: await apptLabel(id) });
  fire(emailClient('rescheduled', id));
  if (appt.client_id === req.user!.id && !isAdmin) {
    fire(emailStaff('rescheduled', id, appt.starts_at));
    fire(pushStaff('rescheduled', id));
  }
  if (appt.client_id !== req.user!.id) fire(pushClient('rescheduled', id));
  const [updated] = await apptQuery('WHERE a.id = $1', [id]);
  res.json(updated);
});

// ---------- Agenda do admin ----------
scheduleRouter.get('/admin/appointments', requireStaff, async (req, res) => {
  const q = z
    .object({ from: dateStr, to: dateStr.optional(), professionalId: z.uuid().optional() })
    .parse(req.query);
  res.json(
    await apptQuery(
      `WHERE (a.starts_at AT TIME ZONE $TZ)::date BETWEEN $1::date AND $2::date
         AND ($3::uuid IS NULL OR a.professional_id = $3)
       ORDER BY a.starts_at`,
      [q.from, q.to ?? q.from, q.professionalId ?? null],
    ),
  );
});

scheduleRouter.patch('/admin/appointments/:id', requireStaff, async (req, res) => {
  const b = z.object({ status: z.enum(['booked', 'cancelled', 'completed', 'no_show']) }).parse(req.body);
  const row = await one('UPDATE appointments SET status = $2 WHERE id = $1 RETURNING client_id', [req.params.id, b.status]);
  if (!row) throw new HttpError(404, 'Agendamento não encontrado');
  audit(req, 'appointment_status', { target: await apptLabel(String(req.params.id)), details: { status: b.status } });
  if (b.status === 'cancelled') {
    fire(emailClient('cancelled_by_salon', String(req.params.id)));
    if (row.client_id !== req.user!.id) fire(pushClient('cancelled', String(req.params.id)));
  }
  const [appt] = await apptQuery('WHERE a.id = $1', [req.params.id]);
  res.json(appt);
});

/**
 * Busca da agenda: por serviço, nome da cliente, WhatsApp ou valor (sem ligar para acentos).
 * Os próximos vêm primeiro (do mais perto ao mais longe); depois os que já passaram, do mais recente.
 */
const FOLD = (sql: string) => `translate(lower(${sql}), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')`;
scheduleRouter.get('/admin/search', requireStaff, async (req, res) => {
  const q = z
    .object({ q: z.string().trim().min(1).max(100), limit: z.coerce.number().int().min(1).max(100).default(50) })
    .parse(req.query);
  const digits = q.q.replace(/\D/g, '');
  // "80", "80,50", "R$ 80" → valor em centavos.
  const money = /^\s*(r\$)?\s*\d{1,6}([.,]\d{1,2})?\s*$/i.test(q.q)
    ? Math.round(Number(q.q.replace(/r\$/i, '').trim().replace(',', '.')) * 100)
    : null;
  res.json(
    await apptQuery(
      `WHERE ${FOLD('s.name')} LIKE '%' || ${FOLD('$1')} || '%'
          OR ${FOLD('u.name')} LIKE '%' || ${FOLD('$1')} || '%'
          OR (length($2) >= 4 AND regexp_replace(coalesce(u.phone, ''), '\\D', '', 'g') LIKE '%' || $2 || '%')
          OR ($3::int IS NOT NULL AND a.price_cents = $3)
       ORDER BY a.starts_at < now(),
                CASE WHEN a.starts_at >= now() THEN a.starts_at END,
                a.starts_at DESC
       LIMIT $4`,
      [q.q, digits, money, q.limit],
    ),
  );
});

/** Horários livres para o admin marcar (sem antecedência mínima nem limite de dias). */
scheduleRouter.get('/admin/availability', requireStaff, async (req, res) => {
  const q = z
    .object({ professionalId: z.uuid(), serviceId: z.uuid(), date: dateStr, ignoreId: z.uuid().optional() })
    .parse(req.query);
  // ignoreId: ao remarcar, o horário do próprio agendamento conta como livre.
  res.json(await findSlots(q.professionalId, q.serviceId, q.date, q.date, q.ignoreId ?? null, true));
});

/** Admin marca um horário em nome de uma cliente. */
scheduleRouter.post('/admin/appointments', requireStaff, async (req, res) => {
  const b = z
    .object({
      clientId: z.uuid(),
      professionalId: z.uuid(),
      serviceId: z.uuid(),
      startsAt: z.iso.datetime({ offset: true }),
      notes: z.string().trim().max(500).nullish(),
    })
    .parse(req.body);
  const client = await one('SELECT id FROM users WHERE id = $1', [b.clientId]);
  if (!client) throw new HttpError(404, 'Cliente não encontrada');

  const date = await localDate(b.startsAt);
  const slots = await findSlots(b.professionalId, b.serviceId, date, date, null, true);
  const wanted = Date.parse(b.startsAt);
  if (!slots.some((s) => Date.parse(s.startsAt) === wanted)) {
    throw new HttpError(409, 'Horário indisponível. Escolha outro.');
  }

  const row = await one(
    `INSERT INTO appointments (client_id, professional_id, service_id, starts_at, ends_at, price_cents, notes)
     SELECT $1, $2, s.id, $4::timestamptz, $4::timestamptz + make_interval(mins => s.duration_min), s.price_cents, $5
     FROM services s WHERE s.id = $3
     RETURNING id`,
    [b.clientId, b.professionalId, b.serviceId, b.startsAt, b.notes || null],
  );
  audit(req, 'appointment_create', { target: await apptLabel(row.id), details: { byStaff: true } });
  fire(emailClient('booked_by_salon', row.id));
  const [appt] = await apptQuery('WHERE a.id = $1', [row.id]);
  res.status(201).json(appt);
});

/**
 * A dona tocou em "Enviar confirmação/lembrete" (o WhatsApp abre com a mensagem pronta):
 * marca quando foi, para mostrar na ficha e não mandar duas vezes.
 */
scheduleRouter.post('/admin/appointments/:id/whatsapp', requireStaff, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const { kind } = z.object({ kind: z.enum(['confirm', 'reminder']) }).parse(req.body);
  const col = kind === 'confirm' ? 'wa_confirm_at' : 'wa_reminder_at';
  const row = await one(`UPDATE appointments SET ${col} = now() WHERE id = $1 RETURNING id`, [id]);
  if (!row) throw new HttpError(404, 'Agendamento não encontrado');
  audit(req, kind === 'confirm' ? 'whatsapp_confirm' : 'whatsapp_reminder', { target: await apptLabel(id) });
  const [appt] = await apptQuery('WHERE a.id = $1', [id]);
  res.json(appt);
});

/** Apaga da agenda um agendamento cancelado. Os demais status não podem ser apagados. */
scheduleRouter.delete('/admin/appointments/:id', requireStaff, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const label = await apptLabel(id);
  const row = await one(`DELETE FROM appointments WHERE id = $1 AND status = 'cancelled' RETURNING id`, [id]);
  if (row) audit(req, 'appointment_delete', { target: label });
  if (!row) throw new HttpError(404, 'Só dá para remover agendamentos cancelados');
  res.status(204).end();
});

/**
 * Ocupação por dia para o calendário do admin, em minutos: jornada (menos folgas/bloqueios)
 * x tempo indisponível (reservado). Hoje, o tempo que já passou também conta como indisponível,
 * para o anel bater com os "horários vazios" (anel cheio = nada mais para marcar hoje).
 * Não depende de serviço. `professionalId` opcional (senão, a equipe toda).
 */
scheduleRouter.get('/admin/occupancy', requireStaff, async (req, res) => {
  const q = z
    .object({ from: dateStr, to: dateStr, professionalId: z.uuid().optional() })
    .parse(req.query);
  if (q.to < q.from) throw new HttpError(400, 'Intervalo de datas inválido');
  if ((Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 > 62) throw new HttpError(400, 'Intervalo máximo de 62 dias');
  res.json(
    await query(
      `WITH s AS (SELECT slot_interval_min AS step FROM settings),
       days AS (
         SELECT d::date AS d FROM generate_series($1::date, $2::date, interval '1 day') d
       ),
       win AS (
         SELECT days.d, w.professional_id AS pid,
                tstzrange((days.d + w.start_time) AT TIME ZONE $4, (days.d + w.end_time) AT TIME ZONE $4) AS r
         FROM days
         JOIN working_hours w ON w.weekday = extract(dow FROM days.d)
         JOIN professionals p ON p.id = w.professional_id AND p.active
         WHERE $3::uuid IS NULL OR p.id = $3
       ),
       parts AS (
         SELECT win.d, win.r,
                coalesce((SELECT range_agg(tstzrange(t.starts_at, t.ends_at)) FROM time_off_all t
                          WHERE t.professional_id = win.pid AND tstzrange(t.starts_at, t.ends_at) && win.r), '{}') AS off,
                coalesce((SELECT range_agg(tstzrange(a.starts_at, a.ends_at)) FROM appointments a
                          WHERE a.professional_id = win.pid AND a.status IN ('booked', 'completed')
                            AND tstzrange(a.starts_at, a.ends_at) && win.r), '{}') AS busy,
                -- só hoje: o que já passou (arredondado ao passo da agenda, igual a /admin/free)
                CASE WHEN win.d = (now() AT TIME ZONE $4)::date
                     THEN tstzmultirange(tstzrange(NULL, to_timestamp(ceil(extract(epoch FROM now()) / (s.step * 60)) * s.step * 60)))
                     ELSE '{}' END AS past
         FROM win, s
       ),
       mins AS (
         SELECT d,
                (SELECT coalesce(sum(extract(epoch FROM upper(x) - lower(x)) / 60), 0)
                   FROM unnest(tstzmultirange(r) - off) x) AS cap,
                (SELECT coalesce(sum(extract(epoch FROM upper(x) - lower(x)) / 60), 0)
                   FROM unnest(tstzmultirange(r) - off - busy - past) x) AS free
         FROM parts
       )
       SELECT to_char(d, 'YYYY-MM-DD') AS date,
              sum(cap)::int AS "capacityMin",
              sum(cap - free)::int AS "bookedMin"
       FROM mins GROUP BY d ORDER BY d`,
      [q.from, q.to, q.professionalId ?? null, config.timezone],
    ),
  );
});

/**
 * Horários livres de um dia na agenda do admin: jornada − agendamentos − folgas − o que já passou,
 * fatiado no passo da agenda (um item por horário, ex.: 13:00, 13:15...). `professionalId` opcional.
 */
scheduleRouter.get('/admin/free', requireStaff, async (req, res) => {
  const q = z.object({ date: dateStr, professionalId: z.uuid().optional() }).parse(req.query);
  res.json(
    await query(
      `WITH s AS (SELECT slot_interval_min AS step FROM settings),
       win AS (
         SELECT p.id AS pid, p.name,
                tstzrange(($1::date + w.start_time) AT TIME ZONE $3, ($1::date + w.end_time) AT TIME ZONE $3) AS r
         FROM working_hours w
         JOIN professionals p ON p.id = w.professional_id AND p.active
         WHERE w.weekday = extract(dow FROM $1::date) AND ($2::uuid IS NULL OR p.id = $2)
       ),
       free AS (
         SELECT win.pid, win.name,
                tstzmultirange(win.r)
                - coalesce((SELECT range_agg(tstzrange(a.starts_at, a.ends_at)) FROM appointments a
                            WHERE a.professional_id = win.pid AND a.status IN ('booked', 'completed')
                              AND tstzrange(a.starts_at, a.ends_at) && win.r), '{}')
                - coalesce((SELECT range_agg(tstzrange(t.starts_at, t.ends_at)) FROM time_off_all t
                            WHERE t.professional_id = win.pid
                              AND tstzrange(t.starts_at, t.ends_at) && win.r), '{}')
                -- o que já passou, arredondado para o próximo passo da agenda
                - tstzmultirange(tstzrange(NULL, to_timestamp(ceil(extract(epoch FROM now()) / (s.step * 60)) * s.step * 60)))
                AS m
         FROM win, s
       )
       SELECT free.pid AS "professionalId", free.name AS "professionalName",
              to_char(t AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "startsAt",
              to_char((t + make_interval(mins => s.step)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "endsAt",
              to_char(t AT TIME ZONE $3, 'HH24:MI') AS time,
              to_char((t + make_interval(mins => s.step)) AT TIME ZONE $3, 'HH24:MI') AS "endTime"
       FROM free, s, unnest(free.m) g,
            LATERAL generate_series(lower(g), upper(g) - make_interval(mins => s.step), make_interval(mins => s.step)) t
       ORDER BY t, free.name`,
      [q.date, q.professionalId ?? null, config.timezone],
    ),
  );
});

// ---------- Usuários ----------
scheduleRouter.get('/admin/users', requireStaff, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  res.json(
    await query(
      `SELECT id, name, email, phone, role, created_at AS "createdAt" FROM users
       WHERE $1 = '' OR name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%'
          OR ($2 <> '' AND phone LIKE '%' || $2 || '%')
       ORDER BY role, name LIMIT 100`,
      [q, q.replace(/\D/g, '').length >= 4 ? q.replace(/\D/g, '') : ''],
    ),
  );
});

/** Admin cadastra uma cliente na hora (ex.: marcou pelo WhatsApp e não tem conta no app). */
scheduleRouter.post('/admin/clients', requireStaff, async (req, res) => {
  const b = z
    .object({
      name: clientNameSchema,
      phone: optionalPhoneSchema,
      email: z.union([z.literal(''), emailSchema]).nullish().transform((v) => v || null),
    })
    .parse(req.body);
  if (!b.phone && !b.email) throw new HttpError(400, 'Informe o WhatsApp ou o e-mail da cliente');
  if (b.email && (await one('SELECT 1 FROM users WHERE email_key(email::text) = email_key($1)', [b.email]))) {
    throw new HttpError(409, 'Já existe uma cliente com esse e-mail');
  }
  const row = await one(
    `INSERT INTO users (name, email, phone) VALUES ($1, $2, $3) RETURNING id, name, email, phone, role`,
    [b.name, b.email, b.phone],
  );
  audit(req, 'client_create', { target: row.name });
  res.status(201).json(row);
});

