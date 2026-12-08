import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { addDays, cardDate, formatDuration, formatMoney, longDate, todayStr } from '../../core/format';
import { Appointment, DayLoad, Professional, Service, Slot } from '../../core/models';
import { Toast } from '../../core/toast';
import { injectBack } from '../../core/back';
import { Calendar } from '../../ui/calendar';
import { Icon } from '../../ui/icon';
import { BottomSheet } from '../../ui/bottom-sheet';
import { Payment } from '../../ui/payment';
import { PushCard } from '../../ui/push-card';
import { Thumb } from '../../ui/thumb';

type Step = 'time' | 'confirm' | 'done';

const PERIODS = [
  { key: 'manha', label: 'Manhã', test: (t: string) => t < '12:00' },
  { key: 'tarde', label: 'Tarde', test: (t: string) => t >= '12:00' && t < '18:00' },
  { key: 'noite', label: 'Noite', test: (t: string) => t >= '18:00' },
];

import { AddToCalendar } from '../../ui/add-to-calendar';
@Component({
  selector: 'app-book',
  imports: [AddToCalendar, FormsModule, RouterLink, Calendar, Icon, BottomSheet, Payment, PushCard, Thumb],
  template: `
    <div class="page">
      @if (step() !== 'done') {
        <div class="page-head">
          <button class="icon-btn" type="button" aria-label="Voltar" (click)="back()">
            <app-icon name="chevron-left" />
          </button>
          <h1 class="centered">{{ step() === 'time' ? (rescheduling() ? 'Remarcar' : 'Agendamento') : (rescheduling() ? 'Novo horário' : 'Resumo do agendamento') }}</h1>
          <span style="width: 42px"></span>
        </div>
        @if (step() === 'confirm') {
          <p class="muted center head-sub">{{ rescheduling() ? 'Confira o novo horário antes de confirmar' : 'Revise os detalhes do seu agendamento' }}</p>
        }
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
            @if (current(); as c) {
              <div class="card current">
                <span class="info-icon"><app-icon name="clock" /></span>
                <span>
                  <span class="muted small">Horário atual</span><br />
                  <strong>{{ when(c.date, c.time) }}</strong>
                </span>
              </div>
            }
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
                <app-calendar [selected]="date()" [available]="availableDays()" [fill]="dayFill()" [min]="today"
                  [max]="maxDate()" [today]="today" [showAvailability]="true" (select)="pickDate($event)" />
                <!-- Legenda das cores do calendário -->
                <ul class="legend" aria-label="Legenda do calendário">
                  <li><span class="sw ring" style="--fill: 0"></span>Livre</li>
                  <li><span class="sw ring" style="--fill: 0.5"></span>Enchendo</li>
                  <li><span class="sw selected"></span>Selecionado</li>
                  <li><span class="sw off">7</span>Sem horários</li>
                </ul>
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
              <button class="btn accent block" type="button" [disabled]="!slot() || sameAsCurrent()" (click)="step.set('confirm')">
                Continuar <app-icon name="arrow-right" />
              </button>
            </div>
          }

          <!-- ───────── Resumo ───────── -->
          @case ('confirm') {
            <div class="card ticket">
              <div class="who">
                <app-thumb [name]="service()!.name" [imageUrl]="service()!.imageUrl" />
                <div>
                  <div class="who-name">{{ service()!.name }}</div>
                  <div class="muted">com {{ professional()!.name }}</div>
                </div>
              </div>
              <div class="info-row">
                <span class="info-icon"><app-icon name="calendar" /></span>
                <span><span class="cap">{{ long(slot()!.date) }}</span><br />{{ slot()!.time }} – {{ endTime() }}</span>
              </div>
              <div class="info-row">
                <span class="info-icon"><app-icon name="pin" /></span>
                <span>{{ salonName() || 'No salão' }}<br /><span class="muted small">Atendimento presencial</span></span>
              </div>
            </div>

            <dl class="totals">
              <div><dt>{{ service()!.name }}</dt><dd>{{ money(service()!.priceCents) }}</dd></div>
              <div><dt>Duração</dt><dd>{{ duration(service()!.durationMin) }}</dd></div>
              <div class="total"><dt>Total</dt><dd>{{ money(service()!.priceCents) }}</dd></div>
            </dl>

            @if (!rescheduling()) {
            <label class="field notes">
              <span>Observações <span class="muted small">(opcional)</span></span>
              <textarea name="notes" maxlength="500" placeholder="Ex.: cabelo comprido, alergia a algum produto…"
                [(ngModel)]="notes"></textarea>
            </label>
            }

            @if (error()) {
              <div class="error-box" role="alert" style="margin-top: 1rem">{{ error() }}</div>
            }
            <div class="sticky-cta">
              <button class="btn accent block big" type="button" [disabled]="saving()" (click)="confirm()">
                {{ saving() ? 'Salvando…' : rescheduling() ? 'Confirmar novo horário' : 'Confirmar agendamento' }}
              </button>
              <p class="muted small center fine">
                <app-icon name="info" /> Cancele pelo app até {{ cancelHours() }} antes do horário
              </p>
            </div>
          }

          <!-- ───────── Sucesso ───────── -->
          @case ('done') {
            <div class="done-hero">
              <div class="burst" aria-hidden="true">
                @for (d of confetti; track $index) {
                  <i [style.transform]="d"></i>
                }
                <span class="check"><app-icon name="check" [stroke]="2.4" /></span>
              </div>
              <h1 class="serif">{{ rescheduling() ? 'Horário remarcado!' : 'Agendamento confirmado!' }}</h1>
              <p>{{ rescheduling() ? 'Seu novo horário foi confirmado.' : 'Seu horário foi reservado com sucesso.' }}</p>
            </div>

            <div class="card ticket overlap">
              <div class="who">
                <app-thumb [name]="booked()!.service.name" [imageUrl]="booked()!.service.imageUrl" />
                <div>
                  <div class="who-name">{{ booked()!.service.name }}</div>
                  <div class="muted">com {{ booked()!.professional.name }}</div>
                </div>
              </div>
              <div class="info-row">
                <span class="info-icon"><app-icon name="calendar" /></span>
                <span><span class="cap">{{ long(booked()!.date) }}</span><br />{{ booked()!.time }} – {{ booked()!.endTime }}</span>
              </div>
              <div class="info-row">
                <span class="info-icon"><app-icon name="pin" /></span>
                <span>{{ salonName() || 'No salão' }}<br /><span class="muted small">Atendimento presencial</span></span>
              </div>
              <div class="info-row">
                <span class="info-icon"><app-icon name="info" /></span>
                <span class="small">Precisa desmarcar? Cancele pelo app até {{ cancelHours() }} antes do horário.</span>
              </div>
            </div>

            @if (canPay()) {
              <div class="card pay">
                <span class="info-icon"><app-icon name="heart" /></span>
                <span class="pay-text">Pagamento<br /><span class="muted small">{{ payText() }}</span></span>
                <button type="button" class="btn small" (click)="paying.set(true)">{{ booked()!.payMethod ? 'Ver' : 'Escolher' }}</button>
              </div>
              <app-bottom-sheet label="Pagamento" [open]="paying()" [blur]="true" (closed)="paying.set(false)">
                <app-payment [appt]="booked()!" (changed)="onPayment($event)" />
              </app-bottom-sheet>
            } @else {
              <app-payment class="cal" [appt]="booked()!" />
            }
            <app-push-card class="cal" [invite]="true" />
            <app-add-to-calendar class="cal" [appt]="booked()!" />

            <div class="stack done-actions">
              <a class="btn accent block big" routerLink="/meus-horarios">Ver meus agendamentos</a>
              <a class="btn ghost block big" routerLink="/inicio">Voltar ao início</a>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .cal {
      margin: 1rem 0;
    }
    /* Legenda do calendário: amostras iguais aos dias. */
    .legend {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.3rem 0.85rem;
      margin: 0.75rem 0 0;
      padding: 0.6rem 0 0;
      border-top: 1px solid var(--border);
      list-style: none;
      color: var(--muted);
      font-size: 0.68rem;
    }
    .legend li {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .sw {
      position: relative;
      width: 11px;
      height: 11px;
      border-radius: 50%;
    }
    /* Mesmo anel dos dias: trilho claro + parte ocupada em magenta. */
    .sw.ring::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: conic-gradient(var(--accent) calc(var(--fill) * 1turn), var(--sand) 0);
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px));
      mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px));
    }
    .sw.selected {
      background: var(--pearl);
      box-shadow: inset 0 0 0 1px var(--sand);
    }
    .sw.off {
      display: inline-grid;
      place-items: center;
      color: rgb(29 28 37 / 25%);
      font-size: 0.6rem;
      font-weight: 500;
    }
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
    .current {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      margin-bottom: 0.75rem;
      padding: 0.75rem;
      background: var(--soft);
      border-color: transparent;
      box-shadow: none;
    }
    .head-sub {
      margin: -0.6rem 0 1.1rem;
    }
    .cap {
      display: inline-block;
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .ticket {
      display: grid;
      gap: 0.85rem;
      text-align: left;
    }
    .who {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      --thumb: 72px;
    }
    .who-name {
      font-size: 1.1rem;
      font-weight: 700;
      line-height: 1.25;
    }
    .info-row {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      font-weight: 600;
      line-height: 1.4;
    }
    .info-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--soft);
      color: var(--ink);
    }
    .info-icon app-icon {
      width: 19px;
      height: 19px;
    }
    .totals {
      display: grid;
      gap: 0.55rem;
      margin: 1.25rem 0 0;
    }
    .totals div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .totals dt {
      color: var(--muted);
    }
    .totals dd {
      margin: 0;
      font-weight: 600;
    }
    .totals .total {
      margin-top: 0.35rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border);
    }
    .totals .total dt,
    .totals .total dd {
      color: var(--text);
      font-size: 1.1rem;
      font-weight: 800;
    }
    .pay {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      margin: 1rem 0;
      padding: 0.7rem;
      font-weight: 600;
    }
    .pay-text {
      flex: 1;
      line-height: 1.35;
    }
    .notes {
      margin-top: 1rem;
    }
    .btn.big {
      min-height: 56px;
      border-radius: 16px;
      font-size: 1.05rem;
    }
    .fine {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      margin: 0.6rem 0 0;
    }
    .fine app-icon {
      width: 15px;
      height: 15px;
    }

    /* Sucesso: topo em Ink com o card sobreposto */
    .done-hero {
      margin: calc(-1rem - env(safe-area-inset-top, 0px)) -1.1rem 0;
      padding: calc(env(safe-area-inset-top, 0px) + 2.25rem) 1.1rem 4.5rem;
      background: var(--ink);
      color: var(--on-ink);
      text-align: center;
    }
    .done-hero h1 {
      margin: 0 0 0.3rem;
      font-size: 2rem;
    }
    .done-hero p {
      margin: 0;
      opacity: 0.75;
    }
    .overlap {
      position: relative;
      margin-top: -3rem;
    }
    .done-actions {
      margin-top: 1.25rem;
    }
    .burst {
      position: relative;
      width: 170px;
      height: 170px;
      margin: 0 auto 0.75rem;
    }
    .burst i {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 6px;
      height: 14px;
      margin: -7px 0 0 -3px;
      border-radius: 3px;
      background: var(--accent);
      opacity: 0;
      animation: pop 0.6s 0.15s ease-out forwards;
    }
    .burst i:nth-child(even) {
      background: var(--pearl);
    }
    .burst i:nth-child(3n) {
      background: var(--sand);
    }
    .check {
      position: absolute;
      inset: 38px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: var(--pearl);
      color: var(--accent);
      animation: grow 0.35s ease-out;
    }
    .check app-icon {
      width: 46px;
      height: 46px;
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
  /** Query param ?remarcar=<id>: troca o horário desse agendamento em vez de criar outro. */
  readonly remarcar = input<string | undefined>(undefined);

  private api = inject(Api);
  private catalog = inject(Catalog);
  private router = inject(Router);
  private toast = inject(Toast);
  protected money = formatMoney;
  protected duration = formatDuration;
  protected long = longDate;
  protected when = cardDate;
  protected today = todayStr();

  /** Confetes: 18 traços em volta do círculo. */
  protected confetti = Array.from({ length: 18 }, (_, i) => {
    const angle = i * 20 + (i % 2) * 9;
    const dist = 64 + (i % 3) * 10;
    return `rotate(${angle}deg) translateY(-${dist}px) rotate(${(i % 4) * 25}deg)`;
  });

  protected step = signal<Step>('time');
  protected service = signal<Service | null>(null);
  protected professional = signal<Professional | null>(null);
  protected loadError = signal('');
  protected slots = signal<Slot[] | null>(null);
  protected maxDate = signal<string | null>(null);
  protected cancelLimitMin = signal(120);
  protected salonName = signal('');
  private pixEnabled = signal(false);
  /** Painel de pagamento, que sobe logo depois de agendar. */
  protected paying = signal(false);
  /** Dá para escolher como pagar: o salão tem chave Pix, o serviço tem preço e ainda não foi pago. */
  protected canPay = computed(() => {
    const a = this.booked();
    return !!a && this.pixEnabled() && a.priceCents > 0 && !a.paidAt;
  });
  protected payText = computed(() => {
    const a = this.booked();
    if (a?.receipt) return a.receipt.verdict === 'alert' ? 'Confira o comprovante enviado' : 'Comprovante enviado';
    if (a?.payMethod === 'pix') return 'Pix: falta enviar o comprovante';
    return a?.payMethod === 'salon' ? 'No salão, no dia do atendimento' : 'Pix agora ou no salão';
  });
  protected date = signal<string | null>(null);
  protected slot = signal<Slot | null>(null);
  protected booked = signal<Appointment | null>(null);
  /** Agendamento sendo remarcado (para mostrar o horário atual). */
  protected current = signal<Appointment | null>(null);
  protected rescheduling = computed(() => !!this.remarcar());
  /** Escolher o mesmo horário de antes não é remarcar. */
  protected sameAsCurrent = computed(() => {
    const c = this.current();
    const s = this.slot();
    return !!c && !!s && Date.parse(c.startsAt) === Date.parse(s.startsAt);
  });
  protected notes = '';
  protected saving = signal(false);
  protected error = signal('');

  protected availableDays = computed(() => new Set((this.slots() ?? []).map((s) => s.date)));
  protected dayLoad = signal<DayLoad[]>([]);
  /** Quanto de cada dia já foi ocupado (0 a 1): vira o anel magenta em volta do dia. */
  protected dayFill = computed(
    () => new Map(this.dayLoad().map((d) => [d.date, d.total ? 1 - d.free / d.total : 0] as const)),
  );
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
      this.salonName.set(settings.salonName);
      this.pixEnabled.set(!!settings.pixEnabled);
      this.maxDate.set(addDays(this.today, Math.min(settings.maxDaysAhead, 62)));
      if (this.remarcar()) {
        const mine = await this.api.myAppointments();
        const c = mine.find((a) => a.id === this.remarcar() && a.status === 'booked');
        if (!c) {
          this.loadError.set('Este agendamento não pode mais ser remarcado.');
          return;
        }
        this.current.set(c);
        this.date.set(c.date);
      }
      await this.loadSlots();
    } catch (e) {
      this.loadError.set(errorMessage(e));
    }
  }

  private async loadSlots() {
    this.slots.set(null);
    this.slot.set(null);
    try {
      const args = [this.professionalId(), this.serviceId(), this.today, this.maxDate()!, this.remarcar()] as const;
      const [slots, load] = await Promise.all([
        this.api.availability(...args),
        // O anel é enfeite: se falhar, o calendário funciona sem ele.
        this.api.availabilityDays(...args).catch(() => []),
      ]);
      this.dayLoad.set(load);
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

  private goBack = injectBack();

  protected back() {
    this.error.set('');
    if (this.step() === 'confirm') this.step.set('time');
    // Volta pelo caminho feito (serviço ou "meus horários"), sem empilhar página nova.
    else this.goBack(this.rescheduling() ? '/meus-horarios' : `/servico/${this.serviceId()}`);
  }

  protected onPayment(a: Appointment) {
    this.booked.set(a);
    if (a.payMethod === 'salon') this.paying.set(false);
  }

  protected async confirm() {
    this.saving.set(true);
    this.error.set('');
    try {
      const appt = this.rescheduling()
        ? await this.api.reschedule(this.remarcar()!, this.slot()!.startsAt)
        : await this.api.book({
            professionalId: this.professionalId(),
            serviceId: this.serviceId(),
            startsAt: this.slot()!.startsAt,
            notes: this.notes.trim() || undefined,
          });
      this.booked.set(appt);
      this.step.set('done');
      window.scrollTo({ top: 0 });
      // Deixa a confirmação aparecer e então abre o pagamento.
      if (this.canPay() && !this.rescheduling()) setTimeout(() => this.paying.set(true), 1200);
    } catch (e: any) {
      this.error.set(errorMessage(e));
      // Horário tomado por outra pessoa: volta para a grade atualizada.
      // E-mail ainda não confirmado: leva para a confirmação.
      if (e?.status === 403 && /e-mail/i.test(this.error())) {
        this.toast.error(this.error());
        this.router.navigateByUrl('/confirmar-email');
        return;
      }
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
