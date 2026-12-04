import { query } from './db.js';
import { config } from './config.js';

export interface Slot {
  date: string; // YYYY-MM-DD (fuso do salão)
  time: string; // HH:MM (fuso do salão)
  startsAt: string; // ISO UTC
}

/** Candidatos: jornada semanal fatiada a cada `slot_interval_min`. Parâmetros $1..$5. */
const CANDIDATES = `WITH s AS (SELECT slot_interval_min, min_advance_min, max_days_ahead FROM settings),
     svc AS (
       SELECT sv.duration_min FROM services sv
       JOIN professional_services ps ON ps.service_id = sv.id AND ps.professional_id = $1
       JOIN professionals p ON p.id = ps.professional_id AND p.active
       WHERE sv.id = $2 AND sv.active
     ),
     days AS (
       SELECT d::date AS d FROM generate_series($3::date, $4::date, interval '1 day') d
     ),
     win AS (
       SELECT days.d,
              (days.d + w.start_time) AT TIME ZONE $5 AS ws,
              (days.d + w.end_time)   AT TIME ZONE $5 AS we
       FROM days
       JOIN working_hours w ON w.professional_id = $1 AND w.weekday = extract(dow FROM days.d)
     ),
     cand AS (
       SELECT win.d, gs AS starts_at, gs + make_interval(mins => svc.duration_min) AS ends_at
       FROM win, svc, s,
            LATERAL generate_series(win.ws, win.we - make_interval(mins => svc.duration_min),
                                    make_interval(mins => s.slot_interval_min)) gs
     )`;

/** Dentro da antecedência mínima e do limite de dias à frente. */
const IN_WINDOW = `c.starts_at >= now() + make_interval(mins => s.min_advance_min)
       AND c.d <= (now() AT TIME ZONE $5)::date + s.max_days_ahead`;

/** Sem agendamento ativo (exceto $6) nem bloqueio sobrepondo. */
const IS_FREE = `NOT EXISTS (
         SELECT 1 FROM appointments a
         WHERE a.professional_id = $1 AND a.status IN ('booked', 'completed')
           AND a.id IS DISTINCT FROM $6::uuid
           AND tstzrange(a.starts_at, a.ends_at) && tstzrange(c.starts_at, c.ends_at))
       AND NOT EXISTS (
         SELECT 1 FROM time_off_all t
         WHERE t.professional_id = $1
           AND tstzrange(t.starts_at, t.ends_at) && tstzrange(c.starts_at, c.ends_at))`;

/**
 * Calcula os horários livres de um profissional para um serviço entre duas datas (inclusive).
 * Tudo é feito no Postgres, no fuso do salão:
 *   jornada semanal → candidatos a cada `slot_interval_min`
 *   − agendamentos ativos (exceto `ignoreAppointmentId`) − bloqueios − antecedência mínima − limite de dias à frente.
 */
export async function findSlots(
  professionalId: string,
  serviceId: string,
  from: string,
  to: string,
  /** Ao remarcar, o próprio agendamento não conta como ocupado. */
  ignoreAppointmentId: string | null = null,
  /** Admin marcando manualmente: ignora antecedência mínima e limite de dias (só não pode no passado). */
  asAdmin = false,
): Promise<Slot[]> {
  return query<Slot>(
    `${CANDIDATES}
     SELECT to_char(c.d, 'YYYY-MM-DD') AS date,
            to_char(c.starts_at AT TIME ZONE $5, 'HH24:MI') AS time,
            to_char(c.starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "startsAt"
     FROM cand c, s
     WHERE ${asAdmin ? 'c.starts_at >= now()' : IN_WINDOW} AND ${IS_FREE}
     ORDER BY c.starts_at`,
    [professionalId, serviceId, from, to, config.timezone, ignoreAppointmentId],
  );
}

export interface DayLoad {
  date: string; // YYYY-MM-DD
  /** Horários que ainda dá para reservar no dia (antecedência e limite já aplicados). */
  total: number;
  /** Desses, quantos estão livres. */
  free: number;
}

/**
 * Lotação por dia: quantos horários ainda reserváveis o dia tem e quantos seguem livres.
 * Usado no calendário do cliente para desenhar o anel de "agenda enchendo".
 */
export async function findDayLoad(
  professionalId: string,
  serviceId: string,
  from: string,
  to: string,
  ignoreAppointmentId: string | null = null,
): Promise<DayLoad[]> {
  return query<DayLoad>(
    `${CANDIDATES}
     SELECT to_char(c.d, 'YYYY-MM-DD') AS date,
            count(*)::int AS total,
            (count(*) FILTER (WHERE ${IS_FREE}))::int AS free
     FROM cand c, s
     WHERE ${IN_WINDOW}
     GROUP BY c.d
     ORDER BY c.d`,
    [professionalId, serviceId, from, to, config.timezone, ignoreAppointmentId],
  );
}

/** Data local (fuso do salão) de um instante. */
export async function localDate(instant: string): Promise<string> {
  const [row] = await query<{ d: string }>(`SELECT to_char(($1::timestamptz AT TIME ZONE $2), 'YYYY-MM-DD') AS d`, [
    instant,
    config.timezone,
  ]);
  return row.d;
}
