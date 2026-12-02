export type Role = 'admin' | 'client';

export interface User {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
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
}

export interface Settings {
  salonName: string;
  slotIntervalMin: number;
  minAdvanceMin: number;
  maxDaysAhead: number;
  cancelLimitMin: number;
  timezone: string;
}
