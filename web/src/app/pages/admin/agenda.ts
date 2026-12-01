import { Component, computed, inject, signal } from '@angular/core';
import { Calendar } from '../../ui/calendar';
import { Icon } from '../../ui/icon';
import { Api, errorMessage } from '../../core/api';
import { STATUS_LABEL, addDays, formatMoney, longDate, todayStr, whatsappLink } from '../../core/format';
import { Appointment, AppointmentStatus, Professional } from '../../core/models';
import { Toast } from '../../core/toast';

@Component({
  selector: 'app-agenda',
  imports: [Calendar, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Agenda</h1>
        @if (date() !== today) {
          <button class="btn ghost sm" type="button" (click)="go(today)">Hoje</button>
        }
      </div>

      <div class="card datecard">
        <div class="datebar">
          <button class="icon-btn" type="button" aria-label="Dia anterior" (click)="go(addDays(date(), -1))">
            <app-icon name="chevron-left" />
          </button>
          <button class="date-toggle" type="button" (click)="showCal.set(!showCal())" [attr.aria-expanded]="showCal()">
            <span class="cap">{{ long(date()) }}</span>
            <app-icon name="calendar" />
          </button>
          <button class="icon-btn" type="button" aria-label="Próximo dia" (click)="go(addDays(date(), 1))">
            <app-icon name="chevron-right" />
          </button>
        </div>
        @if (showCal()) {
          <app-calendar style="margin-top: 0.75rem" [selected]="date()" [today]="today" [marked]="busyDays()"
            (select)="go($event); showCal.set(false)" (monthChange)="loadMonth($event)" />
        }
      </div>

      @if (professionals().length > 1) {
        <div class="filters">
          <button type="button" class="pill" [class.on]="!proId()" (click)="setPro(null)">Todos</button>
          @for (p of professionals(); track p.id) {
            <button type="button" class="pill" [class.on]="proId() === p.id" (click)="setPro(p.id)">{{ p.name }}</button>
          }
        </div>
      }

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stats">
          <div><strong>{{ active().length }}</strong><span>agendados</span></div>
          <div><strong>{{ money(expected()) }}</strong><span>previsto</span></div>
        </div>

        <div class="stack">
          @for (a of items(); track a.id) {
            <div class="card appt" [class.dim]="a.status === 'cancelled'">
              <div class="time">
                <strong>{{ a.time }}</strong>
                <span>{{ a.endTime }}</span>
              </div>
              <div class="body">
                <div class="row">
                  <div class="title spacer">{{ a.client.name }}</div>
                  <span class="chip" [class]="a.status">{{ label[a.status] }}</span>
                </div>
                <div class="muted small">{{ a.service.name }} · {{ a.professional.name }} · {{ money(a.priceCents) }}</div>
                @if (a.notes) {
                  <div class="notes small">“{{ a.notes }}”</div>
                }
                <div class="row wrap actions">
                  @if (wa(a.client.phone); as link) {
                    <a class="btn ghost sm" [href]="link" target="_blank" rel="noopener">WhatsApp</a>
                  } @else if (a.client.phone) {
                    <a class="btn ghost sm" [href]="'tel:' + a.client.phone">Ligar</a>
                  }
                  @if (a.status === 'booked') {
                    <button class="btn sm" type="button" [disabled]="busy()" (click)="set(a, 'completed')">Concluir</button>
                    <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="set(a, 'no_show')">Faltou</button>
                    <button class="btn danger sm" type="button" [disabled]="busy()" (click)="set(a, 'cancelled')">Cancelar</button>
                  } @else {
                    <button class="btn ghost sm" type="button" [disabled]="busy()" (click)="set(a, 'booked')">Reabrir</button>
                  }
                </div>
              </div>
            </div>
          } @empty {
            <p class="card empty">Nenhum agendamento neste dia.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .datecard {
      padding: 0.6rem;
    }
    .datebar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .date-toggle {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-height: 42px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .date-toggle:hover {
      background: var(--soft);
    }
    .date-toggle app-icon {
      width: 18px;
      height: 18px;
      color: var(--mocha);
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .filters {
      display: flex;
      gap: 0.4rem;
      margin: 0.75rem -1rem 0;
      padding: 0 1rem;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .pill {
      flex: none;
      padding: 0.4rem 0.9rem;
      border: 1.5px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-size: 0.875rem;
      cursor: pointer;
    }
    .pill.on {
      background: var(--ink);
      border-color: var(--ink);
      color: var(--on-ink);
    }
    .stats {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
      margin: 1rem 0;
    }
    .stats div {
      display: grid;
      padding: 0.75rem 1rem;
      border-radius: var(--radius);
      background: var(--primary-soft);
    }
    .stats strong {
      font-size: 1.25rem;
      color: var(--primary);
    }
    .stats span {
      font-size: 0.8rem;
      color: var(--muted);
    }
    .appt {
      display: flex;
      gap: 0.9rem;
    }
    .appt.dim {
      opacity: 0.6;
    }
    .time {
      display: grid;
      align-content: start;
      min-width: 3.2rem;
      padding-right: 0.9rem;
      border-right: 2px solid var(--primary-soft);
    }
    .time strong {
      font-size: 1.1rem;
      color: var(--primary);
    }
    .time span {
      font-size: 0.8rem;
      color: var(--muted);
    }
    .body {
      flex: 1;
      min-width: 0;
    }
    .title {
      font-weight: 600;
    }
    .notes {
      margin-top: 0.35rem;
      color: var(--muted);
      font-style: italic;
    }
    .actions {
      margin-top: 0.75rem;
    }
  `,
})
export class Agenda {
  private api = inject(Api);
  private toast = inject(Toast);
  protected label = STATUS_LABEL;
  protected money = formatMoney;
  protected long = longDate;
  protected addDays = addDays;
  protected wa = whatsappLink;
  protected today = todayStr();

  protected date = signal(this.today);
  protected proId = signal<string | null>(null);
  protected professionals = signal<Professional[]>([]);
  protected items = signal<Appointment[] | null>(null);
  protected busy = signal(false);
  protected showCal = signal(false);
  protected busyDays = signal<Set<string>>(new Set());

  protected active = computed(() => (this.items() ?? []).filter((a) => a.status === 'booked' || a.status === 'completed'));
  protected expected = computed(() => this.active().reduce((sum, a) => sum + a.priceCents, 0));

  constructor() {
    this.api.adminProfessionals().then((p) => this.professionals.set(p.filter((x) => x.active)), () => {});
    this.load();
  }

  protected go(date: string) {
    this.date.set(date);
    this.load();
  }
  protected setPro(id: string | null) {
    this.proId.set(id);
    this.load();
    if (this.month) this.loadMonth(this.month);
  }

  private month?: { from: string; to: string };
  /** Marca no calendário os dias do mês que têm agendamentos ativos. */
  protected async loadMonth(range: { from: string; to: string }) {
    this.month = range;
    try {
      const list = await this.api.agenda(range.from, range.to, this.proId() ?? undefined);
      this.busyDays.set(new Set(list.filter((a) => a.status === 'booked' || a.status === 'completed').map((a) => a.date)));
    } catch {
      /* marcações são só um extra */
    }
  }

  private async load() {
    this.items.set(null);
    try {
      this.items.set(await this.api.agenda(this.date(), this.date(), this.proId() ?? undefined));
    } catch (e) {
      this.items.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected async set(a: Appointment, status: AppointmentStatus) {
    if (status === 'cancelled' && !confirm(`Cancelar o horário de ${a.client.name} às ${a.time}?`)) return;
    this.busy.set(true);
    try {
      const updated = await this.api.setStatus(a.id, status);
      this.items.update((list) => list!.map((x) => (x.id === a.id ? updated : x)));
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
