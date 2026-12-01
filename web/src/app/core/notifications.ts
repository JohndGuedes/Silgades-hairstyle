import { cardDate } from './format';
import { Appointment } from './models';
import { IconName } from '../ui/icon';

export type NotificationKind = 'booked' | 'rescheduled' | 'reminder' | 'cancelled' | 'completed' | 'no_show';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** Quando aconteceu (ISO). Ordena a lista e decide o que é "não lido". */
  at: string;
  icon: IconName;
  appointmentId: string;
}

const HOUR = 3_600_000;

/**
 * Notificações do cliente, geradas a partir dos agendamentos dele (não há push):
 * confirmado, remarcado, lembrete na véspera, cancelado, concluído e falta.
 */
export function buildNotifications(appointments: Appointment[], now = Date.now()): AppNotification[] {
  const list: AppNotification[] = [];

  for (const a of appointments) {
    const when = cardDate(a.date, a.time);
    const base = { appointmentId: a.id };
    const start = Date.parse(a.startsAt);

    if (a.status === 'booked' || a.status === 'completed' || a.status === 'no_show') {
      list.push({
        ...base,
        id: `${a.id}:booked`,
        kind: 'booked',
        title: 'Agendamento confirmado',
        body: `${a.service.name} com ${a.professional.name}`,
        at: a.createdAt,
        icon: 'calendar-check',
      });
    }

    if (a.rescheduledAt && a.status !== 'cancelled') {
      list.push({
        ...base,
        id: `${a.id}:rescheduled:${a.rescheduledAt}`,
        kind: 'rescheduled',
        title: 'Horário remarcado',
        body: `${a.service.name}: novo horário ${when}`,
        at: a.rescheduledAt,
        icon: 'calendar',
      });
    }

    // Lembrete: aparece 24h antes (ou logo após marcar, se faltava menos que isso) até o horário.
    if (a.status === 'booked' && start > now && start - now <= 24 * HOUR) {
      const remindAt = Math.max(start - 24 * HOUR, Date.parse(a.createdAt));
      const sameDay = new Date(start).toDateString() === new Date(now).toDateString();
      list.push({
        ...base,
        id: `${a.id}:reminder:${a.startsAt}`,
        kind: 'reminder',
        title: sameDay ? 'Seu horário é hoje' : 'Seu horário é amanhã',
        body: `${a.service.name} às ${a.time} com ${a.professional.name}`,
        at: new Date(remindAt).toISOString(),
        icon: 'clock',
      });
    }

    if (a.status === 'cancelled') {
      list.push({
        ...base,
        id: `${a.id}:cancelled`,
        kind: 'cancelled',
        title: 'Agendamento cancelado',
        body: `${a.service.name} de ${when}`,
        at: a.updatedAt,
        icon: 'x',
      });
    }

    if (a.status === 'completed') {
      list.push({
        ...base,
        id: `${a.id}:completed`,
        kind: 'completed',
        title: 'Obrigado pela visita!',
        body: `Gostou do ${a.service.name}? Que tal agendar o próximo?`,
        at: a.updatedAt,
        icon: 'heart',
      });
    }

    if (a.status === 'no_show') {
      list.push({
        ...base,
        id: `${a.id}:no_show`,
        kind: 'no_show',
        title: 'Sentimos sua falta',
        body: `Você não compareceu ao ${a.service.name} de ${when}. Quer remarcar?`,
        at: a.updatedAt,
        icon: 'info',
      });
    }
  }

  // Só o que já aconteceu, do mais recente para o mais antigo.
  return list.filter((n) => Date.parse(n.at) <= now).sort((x, y) => y.at.localeCompare(x.at));
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", "12/11". */
export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ontem';
  if (d < 7) return `há ${d} dias`;
  const dt = new Date(iso);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

const SEEN_KEY = 'salao.notifications.seen';

/** Última vez que o usuário abriu as notificações (por usuário, neste aparelho). */
export function lastSeen(userId: string): number {
  try {
    return Number(localStorage.getItem(`${SEEN_KEY}.${userId}`)) || 0;
  } catch {
    return 0;
  }
}

export function markSeen(userId: string, at = Date.now()) {
  try {
    localStorage.setItem(`${SEEN_KEY}.${userId}`, String(at));
  } catch {
    // sem armazenamento (aba privada): o ponto de "não lido" só volta a aparecer
  }
}

const DISMISSED_KEY = 'salao.notifications.dismissed';

export interface Dismissed {
  /** Notificações apagadas uma a uma (arrastando). */
  ids: string[];
  /** "Limpar tudo": esconde tudo o que aconteceu até este instante. */
  clearedAt: number;
}

function readDismissed(userId: string): Dismissed {
  try {
    const raw = JSON.parse(localStorage.getItem(`${DISMISSED_KEY}.${userId}`) ?? 'null');
    return { ids: Array.isArray(raw?.ids) ? raw.ids : [], clearedAt: Number(raw?.clearedAt) || 0 };
  } catch {
    return { ids: [], clearedAt: 0 };
  }
}

function writeDismissed(userId: string, d: Dismissed) {
  try {
    localStorage.setItem(`${DISMISSED_KEY}.${userId}`, JSON.stringify(d));
  } catch {
    // sem armazenamento: a remoção vale só até recarregar
  }
}

/** Tira da lista as notificações que o usuário apagou (neste aparelho). */
export function withoutDismissed(list: AppNotification[], d: Dismissed): AppNotification[] {
  const ids = new Set(d.ids);
  return list.filter((n) => !ids.has(n.id) && Date.parse(n.at) > d.clearedAt);
}

export function loadDismissed(userId: string): Dismissed {
  return readDismissed(userId);
}

/** Apaga uma notificação. */
export function dismissNotification(userId: string, id: string): Dismissed {
  const d = readDismissed(userId);
  if (!d.ids.includes(id)) d.ids.push(id);
  writeDismissed(userId, d);
  return d;
}

/** Apaga todas as que já aconteceram. As futuras (novo lembrete, remarcação...) voltam a aparecer. */
export function clearNotifications(userId: string, at = Date.now()): Dismissed {
  const d = { ids: [], clearedAt: at };
  writeDismissed(userId, d);
  return d;
}
