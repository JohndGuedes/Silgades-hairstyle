import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { addDays, formatDuration, formatMoney, longDate, todayStr } from '../../core/format';
import { Appointment, Professional, Service, Slot } from '../../core/models';
import { Toast } from '../../core/toast';
import { Calendar } from '../../ui/calendar';
import { Icon } from '../../ui/icon';
import { Thumb } from '../../ui/thumb';

type Step = 'time' | 'confirm' | 'done';

const PERIODS = [
  { key: 'manha', label: 'Manhã', test: (t: string) => t < '12:00' },
  { key: 'tarde', label: 'Tarde', test: (t: string) => t >= '12:00' && t < '18:00' },
  { key: 'noite', label: 'Noite', test: (t: string) => t >= '18:00' },
];

@Component({
  selector: 'app-book',
  imports: [FormsModule, RouterLink, Calendar, Icon, Thumb],
  template: `
    <div class="page">
      @if (step() !== 'done') {
        <div class="page-head">
          <button class="icon-btn" type="button" aria-label="Voltar" (click)="back()">
            <app-icon name="chevron-left" />
          </button>
          <h1 class="centered">{{ step() === 'time' ? 'Agendamento' : 'Confirmar agendamento' }}</h1>
          <span style="width: 42px"></span>
        </div>
      }

      @if (!service() || !professional()) {
        @if (loadError()) {
          <p class="empty">{{ loadError() }}</p>
          <a class="btn block" routerLink="/inicio">Voltar ao início</a>
        } @else {
          <div class="spinner"></div>
        }
      } @else {
        @switch (step()) {
          <!-- ───────── Dia e horário ───────── -->
          @case ('time') {
            <div class="card summary-mini">
              <app-thumb [name]="service()!.name" [imageUrl]="service()!.imageUrl" />
              <div>
                <div class="title">{{ service()!.name }}</div>
                <div class="muted small">
                  <span class="price">{{ money(service()!.priceCents) }}</span> · {{ duration(service()!.durationMin) }}
                </div>
                <div class="muted small">com {{ professional()!.name }}</div>
              </div>
            </div>

            <h2 class="section-title">Dia</h2>
            <div class="card">
              @if (slots() === null) {
                <div class="spinner"></div>
              } @else {
                <app-calendar [selected]="date()" [available]="availableDays()" [min]="today" [max]="maxDate()"
                  [today]="today" (select)="pickDate($event)" />
                @if (!availableDays().size) {
                  <p class="muted small center" style="margin: 0.75rem 0 0">
                    Sem horários livres nos próximos dias com {{ professional()!.name }}.
                  </p>
                }
              }
            </div>

            @if (date()) {
              <h2 class="section-title">
                Horário
                <span class="muted small date-label">{{ long(date()!) }}</span>
              </h2>
              @for (p of periods(); track p.key) {
                <p class="period">{{ p.label }}</p>
                <div class="times">
                  @for (s of p.slots; track s.startsAt) {
                    <button type="button" class="time" [class.selected]="slot()?.startsAt === s.startsAt"
                      [attr.aria-pressed]="slot()?.startsAt === s.startsAt" (click)="slot.set(s)">
                      {{ s.time }}
                    </button>
                  }
                </div>
              }
            }

            <div class="sticky-cta">
              <button class="btn block" type="button" [disabled]="!slot()" (click)="step.set('confirm')">
                Continuar <app-icon name="arrow-right" />
              </button>
            </div>
          }

          <!-- ───────── Confirmação ───────── -->
          @case ('confirm') {
            <div class="card">
              <div class="summary-mini flat">
                <app-thumb [name]="service()!.name" [imageUrl]="service()!.imageUrl" />
                <div>
                  <div class="title">{{ service()!.name }}</div>
                  <div class="muted small">
                    <span class="price">{{ money(service()!.priceCents) }}</span> · {{ duration(service()!.durationMin) }}
                  </div>
                </div>
              </div>
              <ul class="facts">
                <li><app-icon name="calendar" /><span class="cap">{{ long(slot()!.date) }}</span></li>
                <li><app-icon name="clock" />{{ slot()!.time }} – {{ endTime() }}</li>
                <li><app-icon name="user" />{{ professional()!.name }}</li>
              </ul>
            </div>

            <div class="card notice">
              <app-icon name="info" />
              <div>
                <strong>Lembrete</strong>
                <p class="muted small">
                  Você pode cancelar pelo app até {{ cancelHours() }} antes do horário. Depois disso, fale com o salão.
                </p>
              </div>
            </div>

            <label class="field" style="margin-top: 1rem">
              <span>Observações <span class="muted small">(opcional)</span></span>
              <textarea name="notes" maxlength="500" placeholder="Ex.: cabelo comprido, alergia a algum produto…"
                [(ngModel)]="notes"></textarea>
            </label>

            @if (error()) {
              <div class="error-box" role="alert" style="margin-top: 1rem">{{ error() }}</div>
            }
            <div class="sticky-cta">
              <button class="btn block" type="button" [disabled]="saving()" (click)="confirm()">
                {{ saving() ? 'Reservando…' : 'Confirmar' }}
              </button>
            </div>
          }

          <!-- ───────── Sucesso ───────── -->
          @case ('done') {
            <div class="done">
              <div class="burst" aria-hidden="true">
                @for (d of confetti; track $index) {
                  <i [style.transform]="d"></i>
                }
                <span class="check"><app-icon name="check" [stroke]="2.2" /></span>
              </div>
              <h1 class="display">Agendamento confirmado!</h1>
              <p class="muted">Seu horário foi reservado com sucesso.<br />Esperamos por você!</p>

              <div class="card left">
                <div class="summary-mini flat">
                  <app-thumb [name]="booked()!.service.name" [imageUrl]="booked()!.service.imageUrl" />
                  <div>
                    <div class="title">{{ booked()!.service.name }}</div>
                    <div class="muted small">{{ money(booked()!.priceCents) }}</div>
                  </div>
                </div>
                <ul class="facts">
                  <li><app-icon name="calendar" /><span class="cap">{{ long(booked()!.date) }}</span></li>
                  <li><app-icon name="clock" />{{ booked()!.time }}</li>
                  <li><app-icon name="user" />{{ booked()!.professional.name }}</li>
                </ul>
              </div>

              <div class="stack" style="margin-top: 1.25rem">
                <a class="btn block" routerLink="/meus-horarios">Ver meus agendamentos</a>
                <a class="btn ghost block" routerLink="/inicio">Voltar ao início</a>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .summary-mini {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      --thumb: 60px;
    }
    .summary-mini.flat {
      padding-bottom: 0.9rem;
      border-bottom: 1px solid var(--border);
    }
    .summary-mini .title {
      font-weight: 700;
    }
    .date-label {
      font-weight: 500;
      text-transform: none;
    }
    .date-label::first-letter {
      text-transform: uppercase;
    }
    .period {
      margin: 0.9rem 0 0.5rem;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--muted);
    }
    .period:first-of-type {
      margin-top: 0;
    }
    .facts {
      display: grid;
      gap: 0.7rem;
      margin: 0.9rem 0 0;
      padding: 0;
      list-style: none;
    }
    .facts li {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      font-weight: 600;
    }
    .facts app-icon {
      width: 20px;
      height: 20px;
      color: var(--mocha);
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .notice {
      display: flex;
      gap: 0.75rem;
      margin-top: 0.75rem;
      background: var(--soft);
      border-color: transparent;
      box-shadow: none;
    }
    .notice app-icon {
      color: var(--brown);
    }
    .notice p {
      margin: 0.2rem 0 0;
    }
    .done {
      padding-top: 2rem;
      text-align: center;
    }
    .done .left {
      margin-top: 1.5rem;
      text-align: left;
    }
    .burst {
      position: relative;
      width: 150px;
      height: 150px;
      margin: 0 auto 1rem;
    }
    .burst i {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 6px;
      height: 14px;
      margin: -7px 0 0 -3px;
      border-radius: 3px;
      background: var(--mocha);
      opacity: 0;
      animation: pop 0.6s 0.15s ease-out forwards;
    }
    .burst i:nth-child(even) {
      background: var(--blush);
    }
    .burst i:nth-child(3n) {
      background: var(--brown);
    }
    .check {
      position: absolute;
      inset: 30px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: var(--brown);
      color: #fff;
      animation: grow 0.35s ease-out;
    }
    .check app-icon {
      width: 44px;
      height: 44px;
    }
    @keyframes grow {
      from {
        transform: scale(0.4);
        opacity: 0;
      }
    }
    @keyframes pop {
      to {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .check,
      .burst i {
        animation: none;
        opacity: 1;
      }
    }
  `,
})
export class Book implements OnInit {
  readonly serviceId = input.required<string>();
  readonly professionalId = input.required<string>();

  private api = inject(Api);
  private catalog = inject(Catalog);
  private router = inject(Router);
  private toast = inject(Toast);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected long = longDate;
  protected today = todayStr();

  /** Confetes: 12 traços em volta do círculo. */
  protected confetti = Array.from({ length: 12 }, (_, i) => {
    const angle = i * 30 + (i % 2) * 12;
    const dist = 62 + (i % 3) * 8;
    return `rotate(${angle}deg) translateY(-${dist}px) rotate(${(i % 4) * 25}deg)`;
  });

  protected step = signal<Step>('time');
  protected service = signal<Service | null>(null);
  protected professional = signal<Professional | null>(null);
  protected loadError = signal('');
  protected slots = signal<Slot[] | null>(null);
  protected maxDate = signal<string | null>(null);
  protected cancelLimitMin = signal(120);
  protected date = signal<string | null>(null);
  protected slot = signal<Slot | null>(null);
  protected booked = signal<Appointment | null>(null);
  protected notes = '';
  protected saving = signal(false);
  protected error = signal('');

  protected availableDays = computed(() => new Set((this.slots() ?? []).map((s) => s.date)));
  protected periods = computed(() => {
    const day = (this.slots() ?? []).filter((s) => s.date === this.date());
    return PERIODS.map((p) => ({ ...p, slots: day.filter((s) => p.test(s.time)) })).filter((p) => p.slots.length);
  });
  protected endTime = computed(() => {
    const s = this.slot();
    if (!s) return '';
    const [h, m] = s.time.split(':').map(Number);
    const total = h * 60 + m + this.service()!.durationMin;
    return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  });
  protected cancelHours = computed(() => {
    const min = this.cancelLimitMin();
    return min % 60 === 0 ? `${min / 60}h` : `${min} min`;
  });

  async ngOnInit() {
    try {
      const [service, pros, settings] = await Promise.all([
        this.catalog.service(this.serviceId()),
        this.catalog.professionals(this.serviceId()),
        this.catalog.settings(),
      ]);
      const pro = pros.find((p) => p.id === this.professionalId());
      if (!service || !pro) {
        this.loadError.set('Serviço ou profissional indisponível.');
        return;
      }
      this.service.set(service);
      this.professional.set(pro);
      this.cancelLimitMin.set(settings.cancelLimitMin);
      this.maxDate.set(addDays(this.today, Math.min(settings.maxDaysAhead, 62)));
      await this.loadSlots();
    } catch (e) {
      this.loadError.set(errorMessage(e));
    }
  }

  private async loadSlots() {
    this.slots.set(null);
    this.slot.set(null);
    try {
      const slots = await this.api.availability(this.professionalId(), this.serviceId(), this.today, this.maxDate()!);
      this.slots.set(slots);
      const keep = this.date() && slots.some((s) => s.date === this.date());
      if (!keep) this.date.set(slots[0]?.date ?? null);
    } catch (e) {
      this.slots.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected pickDate(date: string) {
    this.date.set(date);
    this.slot.set(null);
  }

  protected back() {
    this.error.set('');
    if (this.step() === 'confirm') this.step.set('time');
    else this.router.navigate(['/servico', this.serviceId()]);
  }

  protected async confirm() {
    this.saving.set(true);
    this.error.set('');
    try {
      const appt = await this.api.book({
        professionalId: this.professionalId(),
        serviceId: this.serviceId(),
        startsAt: this.slot()!.startsAt,
        notes: this.notes.trim() || undefined,
      });
      this.booked.set(appt);
      this.step.set('done');
      window.scrollTo({ top: 0 });
    } catch (e: any) {
      this.error.set(errorMessage(e));
      // Horário tomado por outra pessoa: volta para a grade atualizada.
      if (e?.status === 409 && /hor[aá]rio/i.test(this.error())) {
        this.toast.error(this.error());
        this.step.set('time');
        await this.loadSlots();
      }
    } finally {
      this.saving.set(false);
    }
  }
}
