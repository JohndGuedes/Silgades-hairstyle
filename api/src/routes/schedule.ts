import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../http.js';
import { requireAdmin, requireAuth } from '../auth.js';
import { findDayLoad, findSlots, localDate } from '../availability.js';

export const scheduleRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (AAAA-MM-DD)');
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'Hora inválida (HH:MM)');
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Data/hora inválida');

const APPT_SELECT = `
  SELECT a.id, a.status, a.notes, a.price_cents AS "priceCents",
         a.starts_at AS "startsAt", a.ends_at AS "endsAt",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt", a.rescheduled_at AS "rescheduledAt",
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
function apptQuery(where: string, params: unknown[]) {
  const tzParam = `$${params.length + 1}`;
  return query(`${APPT_SELECT} ${where}`.replaceAll('$TZ', tzParam), [...params, config.timezone]);
}

// ---------- Configurações ----------
const SETTINGS_FIELDS = `salon_name AS "salonName", slot_interval_min AS "slotIntervalMin",
  min_advance_min AS "minAdvanceMin", max_days_ahead AS "maxDaysAhead", cancel_limit_min AS "cancelLimitMin"`;

scheduleRouter.get('/settings', async (_req, res) => {
  res.json({ ...(await one(`SELECT ${SETTINGS_FIELDS} FROM settings`)), timezone: config.timezone });
});

scheduleRouter.put('/admin/settings', requireAdmin, async (req, res) => {
  const s = z
    .object({
      salonName: z.string().trim().min(1).max(100),
      slotIntervalMin: z.number().int().min(5).max(120),
      minAdvanceMin: z.number().int().min(0).max(60 * 24 * 7),
      maxDaysAhead: z.number().int().min(1).max(365),
      cancelLimitMin: z.number().int().min(0).max(60 * 24 * 7),
    })
    .parse(req.body);
  const row = await one(
    `UPDATE settings SET salon_name = $1, slot_interval_min = $2, min_advance_min = $3,
       max_days_ahead = $4, cancel_limit_min = $5 RETURNING ${SETTINGS_FIELDS}`,
    [s.salonName, s.slotIntervalMin, s.minAdvanceMin, s.maxDaysAhead, s.cancelLimitMin],
  );
  res.json({ ...row, timezone: config.timezone });
});

// ---------- Jornada semanal ----------
scheduleRouter.get('/admin/professionals/:id/hours', requireAdmin, async (req, res) => {
  res.json(
    await query(
      `SELECT weekday, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end"
       FROM working_hours WHERE professional_id = $1 ORDER BY weekday, start_time`,
      [req.params.id],
    ),
  );
});

scheduleRouter.put('/admin/professionals/:id/hours', requireAdmin, async (req, res) => {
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
  res.status(204).end();
});

// ---------- Bloqueios (folgas, férias) ----------
scheduleRouter.get('/admin/professionals/:id/time-off', requireAdmin, async (req, res) => {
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

scheduleRouter.post('/admin/professionals/:id/time-off', requireAdmin, async (req, res) => {
  const b = z
    .object({ start: localDateTime, end: localDateTime, reason: z.string().trim().max(200).nullish() })
    .parse(req.body);
  if (b.end <= b.start) throw new HttpError(400, 'O fim deve ser depois do início');
  const row = await one(
    `INSERT INTO time_off (professional_id, starts_at, ends_at, reason)
     VALUES ($1, $2::timestamp AT TIME ZONE $5, $3::timestamp AT TIME ZONE $5, $4) RETURNING id`,
    [req.params.id, b.start, b.end, b.reason || null, config.timezone],
  );
  res.status(201).json({ id: row.id, ...b });
});

scheduleRouter.delete('/admin/time-off/:id', requireAdmin, async (req, res) => {
  await query('DELETE FROM time_off WHERE id = $1', [req.params.id]);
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
  if (req.user!.role !== 'admin' && active.n >= 3) {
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
  const isAdmin = req.user!.role === 'admin';
  if (!appt || (!isAdmin && appt.client_id !== req.user!.id)) throw new HttpError(404, 'Agendamento não encontrado');
  if (appt.status !== 'booked') throw new HttpError(409, 'Este agendamento não pode ser cancelado');
  if (!isAdmin && appt.too_late) {
    throw new HttpError(409, 'Prazo para cancelamento online encerrado. Entre em contato com o salão.');
  }
  await query(`UPDATE appointments SET status = 'cancelled' WHERE id = $1`, [req.params.id]);
  const [updated] = await apptQuery('WHERE a.id = $1', [req.params.id]);
  res.json(updated);
});

// Remarcar: troca o horário do MESMO agendamento numa operação só (nunca fica sem horário).
scheduleRouter.post('/appointments/:id/reschedule', requireAuth, async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const b = z.object({ startsAt: z.iso.datetime({ offset: true }) }).parse(req.body);
  const appt = await one(
    `SELECT a.client_id, a.status, a.professional_id, a.service_id,
       a.starts_at - now() < make_interval(mins => st.cancel_limit_min) AS too_late
     FROM appointments a, settings st WHERE a.id = $1`,
    [id],
  );
  const isAdmin = req.user!.role === 'admin';
  if (!appt || (!isAdmin && appt.client_id !== req.user!.id)) throw new HttpError(404, 'Agendamento não encontrado');
  if (appt.status !== 'booked') throw new HttpError(409, 'Este agendamento não pode ser remarcado');
  if (!isAdmin && appt.too_late) {
    throw new HttpError(409, 'Prazo para remarcar online encerrado. Entre em contato com o salão.');
  }

  // Revalida: o novo horário precisa estar livre (ignorando o próprio agendamento).
  const date = await localDate(b.startsAt);
  const slots = await findSlots(appt.professional_id, appt.service_id, date, date, id);
  if (!slots.some((s) => Date.parse(s.startsAt) === Date.parse(b.startsAt))) {
    throw new HttpError(409, 'Horário indisponível. Escolha outro.');
  }

  // A restrição no_overlap do banco continua protegendo contra corrida.
  await query(
    `UPDATE appointments a
     SET starts_at = $2::timestamptz, ends_at = $2::timestamptz + make_interval(mins => s.duration_min),
         rescheduled_at = now()
     FROM services s WHERE s.id = a.service_id AND a.id = $1`,
    [id, b.startsAt],
  );
  const [updated] = await apptQuery('WHERE a.id = $1', [id]);
  res.json(updated);
});

// ---------- Agenda do admin ----------
scheduleRouter.get('/admin/appointments', requireAdmin, async (req, res) => {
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

scheduleRouter.patch('/admin/appointments/:id', requireAdmin, async (req, res) => {
  const b = z.object({ status: z.enum(['booked', 'cancelled', 'completed', 'no_show']) }).parse(req.body);
  const row = await one('UPDATE appointments SET status = $2 WHERE id = $1 RETURNING id', [req.params.id, b.status]);
  if (!row) throw new HttpError(404, 'Agendamento não encontrado');
  const [appt] = await apptQuery('WHERE a.id = $1', [req.params.id]);
  res.json(appt);
});

// ---------- Usuários ----------
scheduleRouter.get('/admin/users', requireAdmin, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  res.json(
    await query(
      `SELECT id, name, email, phone, role, created_at AS "createdAt" FROM users
       WHERE $1 = '' OR name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%'
       ORDER BY role, name LIMIT 100`,
      [q],
    ),
  );
});

scheduleRouter.patch('/admin/users/:id', requireAdmin, async (req, res) => {
  const b = z.object({ role: z.enum(['admin', 'client']) }).parse(req.body);
  if (req.params.id === req.user!.id && b.role !== 'admin') {
    throw new HttpError(400, 'Você não pode remover seu próprio acesso de admin');
  }
  const row = await one('UPDATE users SET role = $2 WHERE id = $1 RETURNING id, name, email, phone, role', [
    req.params.id,
    b.role,
  ]);
  if (!row) throw new HttpError(404, 'Usuário não encontrado');
  res.json(row);
});
