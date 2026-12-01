import { environment } from '../../environments/environment';
import { AppointmentStatus } from './models';

const TZ = environment.timezone;

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatMoney = (cents: number) => money.format(cents / 100);

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/** Data de hoje (YYYY-MM-DD) no fuso do salão. */
export function todayStr(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

/** Soma dias a uma data YYYY-MM-DD sem depender do fuso do aparelho. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function asUtcNoon(date: string) {
  return new Date(`${date}T12:00:00Z`);
}

export const weekdayShort = (date: string) =>
  asUtcNoon(date).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');

export const dayNumber = (date: string) => date.slice(8, 10);

export const monthShort = (date: string) =>
  asUtcNoon(date).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');

/** "sábado, 12 de dezembro" */
export const longDate = (date: string) =>
  asUtcNoon(date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "Terça-feira, 02/jun, 09:15" */
export function cardDate(date: string, time: string): string {
  const weekday = asUtcNoon(date).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'UTC' });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${dayNumber(date)}/${monthShort(date)}, ${time}`;
}

/** "12/12" */
export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Converte "YYYY-MM-DDTHH:MM" em texto curto: "12/12 14:00". */
export const shortDateTime = (local: string) => `${shortDate(local.slice(0, 10))} ${local.slice(11, 16)}`;

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: 'Agendado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Faltou',
};

/** Link de WhatsApp a partir de um telefone brasileiro. */
export function whatsappLink(phone: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 ? `https://wa.me/${digits}` : null;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** "11987654321" → "(11) 98765-4321" */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const d = phone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone;
}
