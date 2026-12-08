/** admin: tudo (usuários, cargos, logs, dados). owner: a dona (agenda e o salão). client: cliente. */
export type Role = 'admin' | 'owner' | 'client';

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', owner: 'Dona', client: 'Cliente' };

/** Usuário visto pelo admin (Sistema > Usuários). */
export interface SystemUser extends User {
  createdAt: string;
  lastLoginAt: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  hasApple: boolean;
  appointments?: number;
}

export interface AuditEntry {
  id: number;
  at: string;
  userId?: string | null;
  userName?: string | null;
  userRole?: Role | null;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}

export interface SystemUserDetail extends SystemUser {
  systemAdmin: boolean;
  stats: {
    total: number;
    upcoming: number;
    completed: number;
    cancelled: number;
    noShow: number;
    spentCents: number;
    lastVisit: string | null;
  };
  logs: AuditEntry[];
  sessions: SessionInfo[];
}

export interface SystemStats {
  users: {
    total: number;
    clients: number;
    owners: number;
    admins: number;
    new30d: number;
    active7d: number;
    google: number;
    password: number;
    noLogin: number;
  };
  appointments: {
    upcoming: number;
    done30d: number;
    cancelled30d: number;
    noShow30d: number;
    revenue30dCents: number;
    upcomingCents: number;
    created30d: number;
  };
  topServices: { name: string; n: number }[];
  logins7d: { ok: number; failed: number };
}

/** Salão fechado (feriado, recesso), de `from` a `to` (inclusive). */
export interface Closure {
  id: string;
  from: string;
  to: string;
  reason: string | null;
}

export interface OpeningHours {
  weekday: number;
  open: string;
  close: string;
}

export type LogKind = 'login' | 'agenda' | 'salao' | 'usuarios';

/** Um aparelho conectado (cada login abre uma sessão). */
export interface SessionInfo {
  id: string;
  userId?: string;
  userName?: string;
  userRole?: Role;
  method: string | null;
  remember?: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt?: string;
  revokedAt?: string | null;
  ip: string | null;
  userAgent: string | null;
  active?: boolean;
  /** É a sessão deste aparelho. */
  current: boolean;
}

export interface SecurityInfo {
  failedByIp: { ip: string | null; n: number; last: string; users: string[] | null }[];
  statuses24h: { unauthorized: number; forbidden: number; rateLimited: number; serverErrors: number };
  topIps24h: { ip: string | null; n: number; users: number; errors: number; last: string }[];
}

export interface RequestEntry {
  id: number;
  at: string;
  method: string;
  path: string;
  route: string | null;
  status: number;
  ms: number;
  userId: string | null;
  userName: string | null;
  ip: string | null;
  userAgent: string | null;
  error: string | null;
}

export interface TrafficInfo {
  hours: { hour: string; at: string; n: number; errors: number }[];
  totals: { n: number; ips: number; users: number; avgMs: number; p95Ms: number; errors: number; clientErrors: number };
  routes: { method: string; route: string; n: number; avgMs: number; p95Ms: number; errors: number }[];
}

export interface ServerInfo {
  api: {
    startedAt: string;
    uptimeSec: number;
    node: string;
    platform: string;
    pid: number;
    memoryMb: { rss: number; heapUsed: number };
    now: string;
  };
  db: { version: string; sizeBytes: number; pingMs: number; connections: number; timezone: string; now: string };
  tables: { name: string; rows: number; size: number }[];
  migrations: { name: string; appliedAt: string }[];
  config: {
    salonTimezone: string;
    corsOrigins: string[];
    googleLogin: boolean;
    appleLogin: boolean;
    email: boolean;
    systemAdmin: boolean;
  };
}

export interface User {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  /** false: cadastrou com senha e ainda não confirmou o e-mail (não pode agendar). */
  emailVerified?: boolean;
}

export interface Service {
  id: string;
  name: string;
  /** Agrupa na lista e nos filtros (ex.: "Progressivas"). */
  category: string | null;
  /** Texto "Sobre este serviço". */
  description: string | null;
  durationMin: number;
  priceCents: number;
  active: boolean;
  imageUrl?: string | null;
}

export interface Professional {
  id: string;
  name: string;
  bio: string | null;
  imageUrl?: string | null;
  active?: boolean;
  serviceIds?: string[];
}

export interface WorkingHour {
  weekday: number; // 0 = domingo
  start: string; // HH:MM
  end: string;
}

export interface TimeOff {
  id: string;
  start: string; // YYYY-MM-DDTHH:MM (fuso do salão)
  end: string;
  reason: string | null;
}

export interface Slot {
  date: string;
  time: string;
  startsAt: string;
}

/** Lotação de um dia: horários ainda reserváveis (`total`) e quantos seguem livres. */
/** Intervalo livre na agenda do admin. */
export interface FreeSlot {
  professionalId: string;
  professionalName: string;
  startsAt: string;
  endsAt: string;
  time: string;
  endTime: string;
}

/** Ocupação de um dia na agenda do admin (minutos de jornada x reservados). */
export interface DayOccupancy {
  date: string;
  capacityMin: number;
  bookedMin: number;
}

export interface DayLoad {
  date: string;
  total: number;
  free: number;
}

export type AppointmentStatus = 'booked' | 'cancelled' | 'completed' | 'no_show';

export interface Appointment {
  id: string;
  status: AppointmentStatus;
  notes: string | null;
  priceCents: number;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  /** Última alteração (status, horário...). */
  updatedAt: string;
  /** Quando foi remarcado pela última vez (null = nunca). */
  rescheduledAt: string | null;
  date: string;
  time: string;
  endTime: string;
  service: { id: string; name: string; durationMin: number; imageUrl: string | null };
  professional: { id: string; name: string; imageUrl: string | null };
  client: { id: string; name: string; email: string | null; phone: string | null };
  /** Chave do link .ics ("Adicionar ao calendário"). */
  calendarKey?: string;
  /** Quando a dona enviou a confirmação / o lembrete pelo WhatsApp. */
  waConfirmAt?: string | null;
  waReminderAt?: string | null;
  /** Forma escolhida pela cliente (null = não escolheu). */
  payMethod?: 'pix' | 'salon' | null;
  /** Quando a cliente enviou o comprovante do Pix (falta o salão conferir). */
  pixClaimedAt?: string | null;
  /** O salão confirmou o recebimento. */
  paidAt?: string | null;
  receipt?: PaymentReceipt | null;
}

/** Comprovante do Pix e a conferência automática (não prova que o dinheiro caiu). */
export interface PaymentReceipt {
  /** ok = tudo confere; alert = algo não bate; review = não deu para ler tudo. */
  verdict: 'ok' | 'alert' | 'review';
  checks: { key: string; state: 'ok' | 'fail' | 'unknown'; text: string }[];
  mime: string;
  uploadedAt: string;
}

/** Cobrança Pix de um agendamento: copia e cola e a imagem do QR code. */
export interface PixCharge {
  code: string;
  qr: string;
  amountCents: number;
}

export interface Settings {
  salonName: string;
  slotIntervalMin: number;
  minAdvanceMin: number;
  maxDaysAhead: number;
  cancelLimitMin: number;
  /** Página do salão. */
  address: string | null;
  whatsapp: string | null;
  instagram: string | null;
  about: string | null;
  /** Avisos por e-mail. */
  notifyStaff: boolean;
  emailClients: boolean;
  /** Modelos das mensagens de WhatsApp (null = padrão do app). */
  waConfirmTemplate: string | null;
  waReminderTemplate: string | null;
  /** O salão recebe por Pix no app. */
  pixEnabled?: boolean;
  /** Dados do Pix: só vêm para a equipe (Ajustes). */
  pixKey?: string | null;
  pixName?: string | null;
  pixCity?: string | null;
  timezone: string;
  /** Responsável pelos dados (LGPD), vindo do servidor. */
  privacy?: { controller: string | null; email: string | null };
}
