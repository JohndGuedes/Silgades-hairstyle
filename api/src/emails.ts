import { config } from './config.js';
import { one, query } from './db.js';
import { sendMail } from './mailer.js';
import { calendarUrl } from './calendar.js';

/*
 * E-mails do salão: confirmação, remarcação, cancelamento e lembrete para a cliente,
 * e avisos para a dona. Tudo "dispara e esquece": um e-mail que falha nunca derruba a ação.
 */

const PEARL = '#EBE4E1';
const SURFACE = '#F7F3F1';
const INK = '#1D1C25';
const MUTED = '#5E5B66';
const MAGENTA = '#F5138E';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Moldura dos e-mails: logo, título, conteúdo, botão opcional e rodapé. */
export function layout(o: { salon: string; title: string; body: string; button?: { label: string; url: string }; footer?: string }) {
  const btn = o.button
    ? `<p style="margin:24px 0 8px"><a href="${esc(o.button.url)}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:${MAGENTA};color:#fff;font-weight:700;text-decoration:none">${esc(o.button.label)}</a></p>`
    : '';
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:${PEARL};font-family:Segoe UI,Helvetica,Arial,sans-serif;color:${INK}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PEARL};padding:24px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${SURFACE};border-radius:20px;padding:28px">
      <tr><td align="center" style="padding-bottom:8px">
        <img src="${config.appUrl}/icons/icon-128x128.png" width="64" height="64" alt="" style="border-radius:16px;display:block">
        <div style="font-family:Georgia,serif;font-size:22px;margin-top:10px">${esc(o.salon)}</div>
      </td></tr>
      <tr><td style="font-size:16px;line-height:1.55">
        <h1 style="font-size:20px;margin:18px 0 12px">${esc(o.title)}</h1>
        ${o.body}
        ${btn}
      </td></tr>
      <tr><td style="height:24px"></td></tr>
      <tr><td style="padding-top:16px;border-top:1px solid #DDD3CF;color:${MUTED};font-size:12px;line-height:1.5">
        ${o.footer ?? `Você recebeu este e-mail porque tem horários no ${esc(o.salon)}.`}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

interface ApptInfo {
  id: string;
  startsAt: Date;
  priceCents: number;
  status: string;
  notes: string | null;
  service: string;
  durationMin: number;
  professional: string;
  clientName: string;
  clientEmail: string | null;
  clientPhone: string | null;
}

async function apptInfo(id: string) {
  return one<ApptInfo>(
    `SELECT a.id, a.starts_at AS "startsAt", a.price_cents AS "priceCents", a.status, a.notes,
            s.name AS service, s.duration_min AS "durationMin", p.name AS professional,
            u.name AS "clientName", u.email AS "clientEmail", u.phone AS "clientPhone"
       FROM appointments a JOIN services s ON s.id = a.service_id
       JOIN professionals p ON p.id = a.professional_id JOIN users u ON u.id = a.client_id
      WHERE a.id = $1`,
    [id],
  );
}

async function salonSettings() {
  return (await one<{ name: string; address: string | null; whatsapp: string | null; notify: boolean; clients: boolean }>(
    `SELECT salon_name AS name, address, whatsapp, notify_staff AS notify, email_clients AS clients FROM settings`,
  ))!;
}

/** "sexta-feira, 5 de dezembro, às 09:00" no fuso do salão. */
export function whenText(d: Date) {
  const tz = config.timezone;
  const day = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(d);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(d);
  return `${day}, às ${time}`;
}

const money = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const first = (name: string) => name.split(' ')[0];

function detailsTable(a: ApptInfo, address: string | null) {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:${MUTED};width:110px;vertical-align:top">${k}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:8px 0;font-size:15px">
    ${row('Quando', esc(whenText(a.startsAt)))}
    ${row('Serviço', `${esc(a.service)} (${a.durationMin} min)`)}
    ${row('Com', esc(a.professional))}
    ${a.priceCents ? row('Valor', `${money(a.priceCents)} <span style="color:${MUTED};font-weight:400">(pago no salão)</span>`) : ''}
    ${address ? row('Onde', esc(address)) : ''}
  </table>`;
}

export type ClientEmail = 'booked' | 'booked_by_salon' | 'rescheduled' | 'cancelled' | 'cancelled_by_salon' | 'reminder';

/** E-mail para a cliente sobre um agendamento (se ela tem e-mail e o salão deixou ligado). */
export async function emailClient(kind: ClientEmail, appointmentId: string) {
  const [a, st] = await Promise.all([apptInfo(appointmentId), salonSettings()]);
  if (!a?.clientEmail || !st.clients) return;
  const hi = `<p>Olá, ${esc(first(a.clientName))}!</p>`;
  const myUrl = `${config.appUrl}/meus-horarios`;
  const t: Record<ClientEmail, { subject: string; title: string; intro: string; button?: boolean }> = {
    booked: { subject: `Horário confirmado: ${whenText(a.startsAt)}`, title: 'Seu horário está confirmado ✔', intro: 'Seu agendamento foi feito. Te esperamos!', button: true },
    booked_by_salon: { subject: `Horário marcado: ${whenText(a.startsAt)}`, title: 'O salão marcou um horário para você', intro: 'Marcamos este horário para você:', button: true },
    rescheduled: { subject: `Horário remarcado: ${whenText(a.startsAt)}`, title: 'Seu horário foi remarcado', intro: 'O novo horário é:', button: true },
    cancelled: { subject: 'Agendamento cancelado', title: 'Seu agendamento foi cancelado', intro: 'Confirmamos o cancelamento deste horário:' },
    cancelled_by_salon: { subject: 'O salão cancelou seu horário', title: 'Seu horário foi cancelado pelo salão', intro: 'Precisamos cancelar este horário. Desculpe o transtorno! Escolha outro quando quiser:', button: true },
    reminder: { subject: `Lembrete: amanhã às ${whenText(a.startsAt).split('às ')[1]}`, title: 'Seu horário é amanhã', intro: 'Passando para lembrar do seu horário:', button: true },
  };
  const m = t[kind];
  const active = kind === 'reminder' || kind === 'booked' || kind === 'booked_by_salon' || kind === 'rescheduled';
  const cal = active
    ? `<p style="margin:4px 0 12px"><a href="${calendarUrl(a.id)}" style="color:${INK};font-weight:700">&#128197; Adicionar ao calendário do celular</a></p>`
    : '';
  const after = active
      ? `${cal}<p style="color:${MUTED};font-size:14px">Não vai conseguir ir? Remarque ou cancele pelo app${st.whatsapp ? ' ou fale com a gente no WhatsApp' : ''}, assim o horário fica livre para outra cliente.</p>`
      : '';
  const html = layout({
    salon: st.name,
    title: m.title,
    body: `${hi}<p>${m.intro}</p>${detailsTable(a, st.address)}${after}`,
    button: m.button ? { label: kind === 'cancelled_by_salon' ? 'Agendar outro horário' : 'Ver meus horários', url: kind === 'cancelled_by_salon' ? config.appUrl : myUrl } : undefined,
  });
  const text = `Olá, ${first(a.clientName)}!\n\n${m.title}\n${whenText(a.startsAt)}\n${a.service} com ${a.professional}${st.address ? `\n${st.address}` : ''}\n\nSeus horários: ${myUrl}`;
  await sendMail(a.clientEmail, m.subject, text, html);
}

export type StaffEmail = 'booked' | 'rescheduled' | 'cancelled';

/** Aviso para a dona (ou o admin, se ainda não há dona) quando uma cliente mexe na agenda pelo app. */
export async function emailStaff(kind: StaffEmail, appointmentId: string, before?: Date) {
  const [a, st] = await Promise.all([apptInfo(appointmentId), salonSettings()]);
  if (!a || !st.notify) return;
  let to = await query<{ email: string }>(`SELECT email FROM users WHERE role = 'owner' AND email IS NOT NULL`);
  if (!to.length) to = await query<{ email: string }>(`SELECT email FROM users WHERE role = 'admin' AND email IS NOT NULL`);
  if (!to.length) return;
  const verb = { booked: 'agendou', rescheduled: 'remarcou', cancelled: 'cancelou' }[kind];
  const subject = `${first(a.clientName)} ${verb}: ${a.service}, ${whenText(a.startsAt)}`;
  const contact = [a.clientPhone && `WhatsApp: ${a.clientPhone.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')}`, a.clientEmail]
    .filter(Boolean)
    .join(' · ');
  const html = layout({
    salon: st.name,
    title: `${a.clientName} ${verb} um horário`,
    body: `${kind === 'rescheduled' && before ? `<p>Antes: <s>${esc(whenText(before))}</s></p>` : ''}
      ${detailsTable(a, null)}
      ${contact ? `<p style="color:${MUTED};font-size:14px">${esc(contact)}</p>` : ''}
      ${a.notes ? `<p style="color:${MUTED};font-size:14px">Observação: ${esc(a.notes)}</p>` : ''}`,
    button: { label: 'Abrir a agenda', url: `${config.appUrl}/admin/agenda` },
    footer: 'Aviso automático para a equipe do salão. Dá para desligar em Ajustes › Avisos.',
  });
  const text = `${a.clientName} ${verb} um horário\n${whenText(a.startsAt)}\n${a.service} com ${a.professional}\n${contact}`;
  await Promise.all(to.map((u) => sendMail(u.email, subject, text, html)));
}

/** Roda em segundo plano: erros só vão para o terminal. */
export function fire(p: Promise<unknown>) {
  p.catch((err) => console.error('Falha ao enviar e-mail:', err?.message ?? err));
}

/**
 * Lembretes de 24 h: a cada 10 min, pega os horários que começam nas próximas 24 h (e daqui a
 * mais de 2 h), marcados há mais de 1 h, e que ainda não receberam lembrete.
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
    for (const r of due) fire(emailClient('reminder', r.id));
    if (due.length) console.log(`Lembretes enviados: ${due.length}`);
  };
  const tick = () => void run().catch((err) => console.error('Falha nos lembretes:', err.message));
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 10 * 60_000).unref();
}
