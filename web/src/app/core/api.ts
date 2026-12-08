import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Appointment,
  AppointmentStatus,
  Professional,
  Service,
  Settings,
  Slot,
  DayLoad,
  DayOccupancy,
  FreeSlot,
  TimeOff,
  User,
  WorkingHour,
  Closure,
  OpeningHours,
  PixCharge,
  AuditEntry,
  LogKind,
  Role,
  SystemStats,
  SystemUser,
  SystemUserDetail,
  SessionInfo,
  SecurityInfo,
  RequestEntry,
  TrafficInfo,
  ServerInfo,
} from './models';

export interface Session {
  token: string;
  user: User;
}

type Params = Record<string, string | number | undefined | null>;

/** Cliente HTTP da API. Todas as chamadas retornam Promise para uso simples com signals. */
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private base = environment.apiUrl.replace(/\/$/, '');

  private params(p: Params = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(p)) if (v) params = params.set(k, String(v));
    return params;
  }
  private get<T>(url: string, p?: Params) {
    return firstValueFrom(this.http.get<T>(this.base + url, { params: this.params(p) }));
  }
  private post<T>(url: string, body: unknown = {}) {
    return firstValueFrom(this.http.post<T>(this.base + url, body));
  }
  private put<T>(url: string, body: unknown) {
    return firstValueFrom(this.http.put<T>(this.base + url, body));
  }
  private patch<T>(url: string, body: unknown) {
    return firstValueFrom(this.http.patch<T>(this.base + url, body));
  }
  private delete(url: string) {
    return firstValueFrom(this.http.delete<void>(this.base + url));
  }

  // Auth
  authConfig = () => this.get<{ googleClientId: string | null; appleClientId: string | null }>('/auth/config');
  login = (email: string, password: string, remember = true) =>
    this.post<Session>('/auth/login', { email, password, remember });
  register = (data: { name: string; email: string; phone?: string; password: string; remember?: boolean }) =>
    this.post<Session>('/auth/register', data);
  refresh = () => this.post<Session>('/auth/refresh');
  logout = () => this.post<void>('/auth/logout');
  verifyEmail = (code: string) => this.post<User>('/auth/verify-email', { code });
  resendVerification = () => this.post<{ ok: true }>('/auth/verify-email/resend');
  salonHours = () => this.get<OpeningHours[]>('/salon/hours');
  closures = () => this.get<Closure[]>('/closures');
  addClosure = (c: Omit<Closure, 'id'>) => this.post<Closure>('/admin/closures', c);
  deleteClosure = (id: string) => this.delete(`/admin/closures/${id}`);
  closureConflicts = (from: string, to: string) => this.get<Appointment[]>('/admin/closures/conflicts', { from, to });
  /** LGPD: tudo o que o salão guarda sobre a pessoa. */
  exportMyData = () => this.get<unknown>('/auth/me/export');
  /** LGPD: exclui a conta e o histórico na hora. */
  deleteMe = (confirm: string, reason?: string) =>
    firstValueFrom(this.http.delete<void>(this.base + '/auth/me', { body: { confirm, reason } }));
  forgotPassword = (email: string) => this.post<{ ok: true }>('/auth/forgot', { email });
  verifyResetCode = (email: string, code: string) => this.post<{ ok: true }>('/auth/verify-code', { email, code });
  resetPassword = (data: { email: string; code: string; password: string; remember: boolean }) =>
    this.post<Session>('/auth/reset', data);
  loginGoogle = (credential: string) => this.post<Session>('/auth/google', { credential });
  checkEmail = (email: string) =>
    this.post<{ exists: boolean; hasPassword: boolean; providers: ('google' | 'apple')[] }>('/auth/check-email', { email });
  loginApple = (idToken: string, name?: string) => this.post<Session>('/auth/apple', { idToken, name });
  me = () => this.get<User>('/auth/me');
  updateMe = (data: { name: string; phone: string | null }) => this.patch<User>('/auth/me', data);

  // Público
  settings = () => this.get<Settings>('/settings');
  services = () => this.get<Service[]>('/services');
  professionals = (serviceId?: string) => this.get<Professional[]>('/professionals', { serviceId });
  /** `exclude`: ao remarcar, o horário atual desse agendamento aparece como livre. */
  availability = (professionalId: string, serviceId: string, from: string, to: string, exclude?: string) =>
    this.get<Slot[]>('/availability', { professionalId, serviceId, from, to, exclude });
  /** Lotação por dia, para o anel do calendário. */
  availabilityDays = (professionalId: string, serviceId: string, from: string, to: string, exclude?: string) =>
    this.get<DayLoad[]>('/availability/days', { professionalId, serviceId, from, to, exclude });

  // Cliente
  book = (data: {
    professionalId: string;
    serviceId: string;
    startsAt: string;
    notes?: string;
  }) =>
    this.post<Appointment>('/appointments', data);
  myAppointments = () => this.get<Appointment[]>('/appointments/mine');
  pixCharge = (id: string) => this.get<PixCharge>(`/appointments/${id}/pix`);
  setPayment = (id: string, method: 'pix' | 'salon') =>
    this.post<Appointment>(`/appointments/${id}/payment`, { method });
  /** Envia o comprovante (imagem ou PDF); volta já com a conferência automática. */
  sendReceipt = (id: string, file: File) =>
    firstValueFrom(
      this.http.post<Appointment>(`${this.base}/appointments/${id}/receipt`, file, {
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      }),
    );
  receiptFile = (id: string) =>
    firstValueFrom(this.http.get(`${this.base}/appointments/${id}/receipt`, { responseType: 'blob' }));
  /** Notificações no celular (só para quem ativa). */
  pushKey = () => this.get<{ publicKey: string }>('/push/key');
  pushStatus = (endpoint: string) => this.post<{ active: boolean }>('/push/status', { endpoint });
  pushOn = (sub: PushSubscriptionJSON) => this.post<void>('/push/subscriptions', { endpoint: sub.endpoint, keys: sub.keys });
  pushOff = (endpoint: string) => this.post<void>('/push/unsubscribe', { endpoint });
  cancel = (id: string) => this.post<Appointment>(`/appointments/${id}/cancel`);
  reschedule = (id: string, startsAt: string) =>
    this.post<Appointment>(`/appointments/${id}/reschedule`, { startsAt });

  // Admin
  adminServices = () => this.get<Service[]>('/admin/services');
  saveService = (s: Partial<Service>) =>
    s.id ? this.put<Service>(`/admin/services/${s.id}`, s) : this.post<Service>('/admin/services', s);
  deleteService = (id: string) => this.delete(`/admin/services/${id}`);

  adminProfessionals = () => this.get<Professional[]>('/admin/professionals');
  adminProfessional = (id: string) => this.get<Professional>(`/admin/professionals/${id}`);
  saveProfessional = (p: Partial<Professional>) =>
    p.id
      ? this.put<Professional>(`/admin/professionals/${p.id}`, p)
      : this.post<Professional>('/admin/professionals', p);
  deleteProfessional = (id: string) => this.delete(`/admin/professionals/${id}`);

  hours = (id: string) => this.get<WorkingHour[]>(`/admin/professionals/${id}/hours`);
  saveHours = (id: string, hours: WorkingHour[]) => this.put<void>(`/admin/professionals/${id}/hours`, hours);
  timeOff = (id: string) => this.get<TimeOff[]>(`/admin/professionals/${id}/time-off`);
  addTimeOff = (id: string, t: Omit<TimeOff, 'id'>) => this.post<TimeOff>(`/admin/professionals/${id}/time-off`, t);
  deleteTimeOff = (id: string) => this.delete(`/admin/time-off/${id}`);

  agenda = (from: string, to?: string, professionalId?: string) =>
    this.get<Appointment[]>('/admin/appointments', { from, to, professionalId });
  setStatus = (id: string, status: AppointmentStatus) =>
    this.patch<Appointment>(`/admin/appointments/${id}`, { status });
  /** Só funciona para agendamentos cancelados. */
  /** Horários para o admin marcar (sem antecedência mínima nem limite de dias). */
  adminAvailability = (professionalId: string, serviceId: string, date: string, ignoreId?: string) =>
    this.get<Slot[]>('/admin/availability', { professionalId, serviceId, date, ignoreId });
  adminBook = (data: { clientId: string; professionalId: string; serviceId: string; startsAt: string; notes?: string }) =>
    this.post<Appointment>('/admin/appointments', data);
  /** Busca na agenda por serviço, cliente, WhatsApp ou valor. */
  searchAgenda = (q: string, limit = 50) => this.get<Appointment[]>('/admin/search', { q, limit });
  freeSlots = (date: string, professionalId?: string) =>
    this.get<FreeSlot[]>('/admin/free', { date, professionalId });
  occupancy = (from: string, to: string, professionalId?: string) =>
    this.get<DayOccupancy[]>('/admin/occupancy', { from, to, professionalId });
  deleteAppointment = (id: string) => this.delete(`/admin/appointments/${id}`);
  /** Marca que a confirmação/lembrete foi enviada pelo WhatsApp. */
  markWhatsapp = (id: string, kind: 'confirm' | 'reminder') =>
    this.post<Appointment>(`/admin/appointments/${id}/whatsapp`, { kind });

  setPaid = (id: string, paid: boolean) => this.post<Appointment>(`/admin/appointments/${id}/paid`, { paid });

  adminSettings = () => this.get<Settings>('/admin/settings');
  saveSettings = (s: Omit<Settings, 'timezone'>) => this.put<Settings>('/admin/settings', s);
  users = (q?: string) => this.get<User[]>('/admin/users', { q });
  createClient = (data: { name: string; phone?: string; email?: string }) => this.post<User>('/admin/clients', data);

  // Sistema (só admin)
  systemUsers = (q?: string, role?: Role) => this.get<SystemUser[]>('/admin/system/users', { q, role });
  systemUser = (id: string) => this.get<SystemUserDetail>(`/admin/system/users/${id}`);
  setRole = (id: string, role: Role) => this.patch<SystemUser>(`/admin/system/users/${id}`, { role });
  mergeUser = (id: string, intoId: string) => this.post<SystemUser>(`/admin/system/users/${id}/merge`, { intoId });
  deleteUser = (id: string) => this.delete(`/admin/system/users/${id}`);
  logs = (p: { userId?: string; kind?: LogKind; before?: number; limit?: number } = {}) =>
    this.get<AuditEntry[]>('/admin/system/logs', p);
  systemStats = () => this.get<SystemStats>('/admin/system/stats');
  sessions = (p: { userId?: string; all?: boolean } = {}) =>
    this.get<SessionInfo[]>('/admin/system/sessions', { userId: p.userId, all: p.all ? '1' : undefined });
  revokeSession = (id: string) => this.delete(`/admin/system/sessions/${id}`);
  logoutEverywhere = (userId: string) =>
    this.post<{ revoked: number }>(`/admin/system/users/${userId}/logout-all`, {});
  security = () => this.get<SecurityInfo>('/admin/system/security');
  requests = (p: { only?: 'errors' | 'server'; q?: string; userId?: string; before?: number; limit?: number } = {}) =>
    this.get<RequestEntry[]>('/admin/system/requests', p);
  traffic = () => this.get<TrafficInfo>('/admin/system/traffic');
  serverInfo = () => this.get<ServerInfo>('/admin/system/server');
}

/** Extrai uma mensagem amigável de um erro HTTP. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Sem conexão com o servidor. Tente novamente.';
    const issue = err.error?.issues?.[0];
    if (issue) return `${err.error.error}: ${issue.path?.join('.') || ''} ${issue.message}`.trim();
    return err.error?.error ?? 'Algo deu errado. Tente novamente.';
  }
  return 'Algo deu errado. Tente novamente.';
}
