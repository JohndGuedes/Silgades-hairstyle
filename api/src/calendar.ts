import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { config } from './config.js';
import { one } from './db.js';
import { HttpError } from './http.js';

/*
 * "Adicionar ao calendário": arquivo .ics de um agendamento, aberto por link (sem login).
 * O link leva uma chave assinada com o segredo do servidor; sem ela, ninguém lê o evento.
 */

export function calendarKey(appointmentId: string) {
  return createHmac('sha256', config.jwtSecret).update(`ics:${appointmentId}`).digest('hex').slice(0, 24);
}

export const calendarUrl = (id: string) => `${config.apiUrl}/calendar/${id}.ics?k=${calendarKey(id)}`;

/** Texto seguro dentro do .ics (barra, vírgula, ponto e vírgula e quebras de linha escapados). */
function icsText(s: string) {
  return s
    .split('\\').join('\\\\')
    .split(';').join('\\;')
    .split(',').join('\\,')
    .replace(/\r?\n/g, '\\n');
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Linhas de no máximo 75 caracteres (regra do formato). */
const fold = (line: string) => line.match(/.{1,73}/g)!.join('\r\n ');

export const calendarRouter = Router();

calendarRouter.get('/calendar/:file', async (req, res) => {
  const id = String(req.params.file).replace(/\.ics$/, '');
  const key = String(req.query.k ?? '');
  const expected = calendarKey(id);
  if (key.length !== expected.length || !timingSafeEqual(Buffer.from(key), Buffer.from(expected))) {
    throw new HttpError(404, 'Evento não encontrado');
  }
  const a = await one(
    `SELECT a.id, a.status, a.starts_at, a.ends_at, a.updated_at, s.name AS service, p.name AS professional,
            st.salon_name, st.address
       FROM appointments a JOIN services s ON s.id = a.service_id JOIN professionals p ON p.id = a.professional_id,
            settings st
      WHERE a.id = $1`,
    [id],
  );
  if (!a) throw new HttpError(404, 'Evento não encontrado');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sil Guedes//Agenda//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${a.id}@silguedes.com.br`,
    `DTSTAMP:${stamp(new Date(a.updated_at ?? Date.now()))}`,
    `DTSTART:${stamp(new Date(a.starts_at))}`,
    `DTEND:${stamp(new Date(a.ends_at))}`,
    `SUMMARY:${icsText(`${a.service} · ${a.salon_name}`)}`,
    `DESCRIPTION:${icsText(`Com ${a.professional}.\nRemarcar ou cancelar: ${config.appUrl}/meus-horarios`)}`,
    ...(a.address ? [`LOCATION:${icsText(a.address)}`] : []),
    `URL:${config.appUrl}/meus-horarios`,
    `STATUS:${a.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(`${a.service} no ${a.salon_name}`)}`,
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const slug = String(a.salon_name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="horario-${slug}.ics"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(lines.map(fold).join('\r\n') + '\r\n');
});
