import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Catalog } from '../../core/catalog';
import { STATUS_LABEL, cardDate, formatDuration, formatMoney, longDate } from '../../core/format';
import { Appointment } from '../../core/models';
import { Toast } from '../../core/toast';
import { BottomSheet } from '../../ui/bottom-sheet';
import { Icon } from '../../ui/icon';
import { Payment } from '../../ui/payment';
import { Thumb } from '../../ui/thumb';

/** Quanto o card anda para a esquerda quando fica aberto mostrando "Cancelar". */
const ACTION_W = 132;
/** Espaço entre o card e a pílula de cancelar. */
const GAP = 8;
/** Soltar além desta fração da largura do card já pede para cancelar. */
const FULL_SWIPE = 0.55;

import { AddToCalendar } from '../../ui/add-to-calendar';
@Component({
  selector: 'app-my-appointments',
  imports: [AddToCalendar, RouterLink, Icon, Payment, Thumb, BottomSheet],
  template: `
    <div class="page">
      <div class="page-head"><h1>Meus agendamentos</h1></div>

      <div class="segmented" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'active'" [attr.aria-selected]="tab() === 'active'"
          (click)="setTab('active')">Ativos @if (upcoming().length) { ({{ upcoming().length }}) }</button>
        <button type="button" role="tab" [class.on]="tab() === 'past'" [attr.aria-selected]="tab() === 'past'"
          (click)="setTab('past')">Anteriores</button>
      </div>

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        @if (tab() === 'active' && upcoming().length) {
          <p class="hint muted small">
            <app-icon name="chevron-left" /> Arraste um horário para a esquerda para cancelar
          </p>
        }
        <div class="stack list">
          @for (a of shown(); track a.id) {
            <div class="swipe">
              @if (tab() === 'active') {
                <button class="swipe-action" type="button" [disabled]="busy() === a.id"
                  [class.dragging]="dragId() === a.id" [class.armed]="armed(a.id)"
                  [style.width.px]="revealOf(a.id)" [style.opacity]="revealOf(a.id) > 0 ? 1 : 0"
                  [attr.tabindex]="openId() === a.id ? 0 : -1" [attr.aria-hidden]="openId() !== a.id"
                  (click)="cancel(a)">
                  <app-icon name="trash" />
                  <span>{{ busy() === a.id ? '…' : 'Cancelar' }}</span>
                </button>
              }
              <div class="card appt" [class.dragging]="dragId() === a.id"
                [style.transform]="'translateX(' + offsetOf(a.id) + 'px)'"
                (pointerdown)="tab() === 'active' && down($event, a.id)" (pointermove)="move($event)"
                (pointerup)="up(a)" (pointercancel)="up(null)" (click)="tapCard(a.id)">
                <app-thumb [name]="a.service.name" [imageUrl]="a.service.imageUrl" />
                <div class="body">
                  <div class="title-row">
                    <span class="title">{{ a.service.name }}</span>
                    @if (tab() === 'past') {
                      <span class="price">{{ money(a.priceCents) }}</span>
                    }
                  </div>
                  <div class="muted small">com {{ a.professional.name }}</div>
                  <div class="when-row">
                    <span class="when">{{ when(a.date, a.time) }}</span>
                    <span class="chip" [class]="a.status">{{ label[a.status] }}</span>
                  </div>
                </div>
              </div>
            </div>
          } @empty {
            <div class="empty">
              <app-icon class="empty-icon" name="calendar" [stroke]="1.2" />
              @if (tab() === 'active') {
                <p>Você não tem horários marcados.</p>
                <a class="btn accent" routerLink="/servicos">Agendar agora</a>
              } @else {
                <p>Nada por aqui ainda.</p>
              }
            </div>
          }
        </div>
      }
    </div>

    <!-- Detalhes do agendamento (sobe de baixo ao tocar no card) -->
    <app-bottom-sheet [open]="!!selected()" label="Detalhes do agendamento" (closed)="selected.set(null)">
      @if (selected(); as a) {
        <div class="sheet-head">
          <app-thumb [name]="a.service.name" [imageUrl]="a.service.imageUrl" />
          <div class="sheet-title">
            <h2>{{ a.service.name }}</h2>
            <span class="muted">com {{ a.professional.name }}</span>
          </div>
          <span class="chip" [class]="a.status">{{ label[a.status] }}</span>
        </div>

        <div class="details">
          <div class="info-row">
            <span class="info-icon"><app-icon name="calendar" /></span>
            <span><span class="cap">{{ long(a.date) }}</span><br />
              <span class="muted small">{{ a.time }} – {{ a.endTime }}</span></span>
          </div>
          <div class="info-row">
            <span class="info-icon"><app-icon name="clock" /></span>
            <span>Duração<br /><span class="muted small">{{ duration(a.service.durationMin) }}</span></span>
          </div>
          <div class="info-row">
            <span class="info-icon"><app-icon name="heart" /></span>
            <span>{{ money(a.priceCents) }}<br /><span class="muted small">Valor do serviço</span></span>
          </div>
          <div class="info-row">
            <span class="info-icon"><app-icon name="pin" /></span>
            <span>{{ salonName() || 'No salão' }}<br /><span class="muted small">Atendimento presencial</span></span>
          </div>
          @if (a.notes) {
            <div class="info-row">
              <span class="info-icon"><app-icon name="chat" /></span>
              <span>Observações<br /><span class="muted small">{{ a.notes }}</span></span>
            </div>
          }
        </div>

        @if (a.status === 'booked' || a.status === 'completed') {
          <app-payment class="cal" [appt]="a" (changed)="onPayment($event)" />
        }
        @if (isUpcoming(a)) {
          <app-add-to-calendar class="cal" [appt]="a" />
          <p class="muted small rule">
            <app-icon name="info" /> Remarque ou cancele pelo app até {{ cancelHours() }} antes do horário.
          </p>
          <div class="stack sheet-actions">
            <button class="btn accent block big" type="button" (click)="reschedule(a)">
              <app-icon name="calendar" /> Remarcar
            </button>
            <button class="btn block cancel-btn" type="button" [disabled]="busy() === a.id" (click)="cancel(a)">
              {{ busy() === a.id ? 'Cancelando…' : 'Cancelar agendamento' }}
            </button>
          </div>
        } @else {
          <div class="stack sheet-actions">
            <a class="btn accent block big" [routerLink]="['/servico', a.service.id]">Agendar novamente</a>
          </div>
        }
      }
    </app-bottom-sheet>
  `,
  styles: `
    .cal {
      margin: 1rem 0;
    }
    .hint {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.25rem;
      margin: 0.9rem 0 0;
    }
    .hint app-icon {
      width: 14px;
      height: 14px;
    }
    .list {
      margin-top: 0.9rem;
    }

    /* Card arrastável com a ação de cancelar por baixo */
    .swipe {
      position: relative;
    }
    /* Pílula separada do card: nasce com largura 0 e cresce conforme o card é puxado. */
    .swipe-action {
      position: absolute;
      inset: 0 0 0 auto;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 0.25rem;
      overflow: hidden;
      padding: 0;
      border: 0;
      border-radius: var(--radius);
      background: var(--danger);
      color: #fff;
      font: inherit;
      font-size: 0.85rem;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      transition: width 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.15s, background 0.15s;
    }
    .swipe-action.dragging {
      transition: opacity 0.15s, background 0.15s;
    }
    /* Puxou o bastante para cancelar ao soltar. */
    .swipe-action.armed {
      background: color-mix(in srgb, var(--danger) 78%, black);
    }
    .swipe-action app-icon {
      width: 24px;
      height: 24px;
    }
    .appt {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.8rem;
      touch-action: pan-y;
      user-select: none;
      transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
      --thumb: 68px;
    }
    .appt.dragging {
      transition: none;
    }
    .body {
      display: grid;
      flex: 1;
      gap: 0.1rem;
      min-width: 0;
    }
    .title-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .title {
      overflow: hidden;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .title-row .price {
      flex: none;
      font-size: 0.85rem;
    }
    .when-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-top: 0.35rem;
    }
    .when {
      min-width: 0;
      overflow: hidden;
      font-size: 0.82rem;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip {
      flex: none;
    }
    /* Painel de detalhes */
    .sheet-head {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.25rem 0 1rem;
      border-bottom: 1px solid var(--border);
      --thumb: 64px;
    }
    .sheet-title {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .sheet-title h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .sheet-head .chip {
      flex: none;
      align-self: flex-start;
    }
    .details {
      display: grid;
      gap: 0.85rem;
      padding: 1rem 0;
    }
    .info-row {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      font-weight: 600;
      line-height: 1.35;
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
    .cap {
      display: inline-block;
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .rule {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0 0 0.9rem;
    }
    .rule app-icon {
      width: 15px;
      height: 15px;
      flex: none;
    }
    .sheet-actions {
      gap: 0.6rem;
    }
    /* Cancelar: mesmo formato do Remarcar (cantos de 16px), mais baixo e todo cinza. */
    .btn.cancel-btn {
      min-height: 46px;
      border-radius: 16px;
      /* Cinza claro (Ink suavizado clareado). Texto branco em negrito, como nos botões magenta. */
      background: color-mix(in srgb, var(--muted) 70%, white);
      color: #fff;
    }
    .btn.cancel-btn:hover {
      background: var(--muted);
    }
    .btn.cancel-btn:disabled {
      background: var(--sand);
      color: #fff;
      opacity: 1;
    }
    .btn.big {
      min-height: 56px;
      border-radius: 16px;
      font-size: 1.05rem;
    }
    .empty-icon {
      width: 56px;
      height: 56px;
      margin-bottom: 0.5rem;
      color: var(--sand);
    }
    @media (prefers-reduced-motion: reduce) {
      .appt {
        transition: none;
      }
    }
  `,
})
export class MyAppointments {
  private api = inject(Api);
  private toast = inject(Toast);
  private router = inject(Router);
  protected label = STATUS_LABEL;
  protected money = formatMoney;
  protected when = cardDate;
  protected long = longDate;
  protected duration = formatDuration;

  /** Agendamento aberto no painel de detalhes. */
  protected selected = signal<Appointment | null>(null);
  protected salonName = signal('');
  private cancelLimitMin = signal(120);
  protected cancelHours = computed(() => {
    const min = this.cancelLimitMin();
    return min % 60 === 0 ? `${min / 60}h` : `${min} min`;
  });

  protected tab = signal<'active' | 'past'>('active');
  protected items = signal<Appointment[] | null>(null);
  protected busy = signal<string | null>(null);

  /** Card aberto (mostrando "Cancelar") e estado do arraste em andamento. */
  protected openId = signal<string | null>(null);
  protected dragId = signal<string | null>(null);
  private dragDx = signal(0);
  private startX = 0;
  private startY = 0;
  private axis: 'x' | 'y' | null = null;
  private moved = false;
  private cardWidth = 360;

  protected upcoming = computed(() =>
    (this.items() ?? [])
      .filter((a) => a.status === 'booked' && Date.parse(a.endsAt) > Date.now())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );
  protected past = computed(() => {
    const up = new Set(this.upcoming());
    return (this.items() ?? []).filter((a) => !up.has(a));
  });
  protected shown = computed(() => (this.tab() === 'active' ? this.upcoming() : this.past()));

  constructor() {
    inject(Catalog)
      .settings()
      .then((st) => {
        this.salonName.set(st.salonName);
        this.cancelLimitMin.set(st.cancelLimitMin);
      })
      .catch(() => {});
    this.api.myAppointments().then(
      (list) => this.items.set(list),
      (e) => {
        this.items.set([]);
        this.toast.error(errorMessage(e));
      },
    );
  }

  protected setTab(t: 'active' | 'past') {
    this.openId.set(null);
    this.tab.set(t);
  }

  protected offsetOf(id: string): number {
    const base = this.openId() === id ? -ACTION_W : 0;
    if (this.dragId() !== id) return base;
    const raw = Math.min(0, base + this.dragDx());
    if (raw >= -ACTION_W) return raw;
    // Além do tamanho aberto continua andando, com um pouco de resistência.
    const extra = (raw + ACTION_W) * 0.75;
    return Math.max(-this.cardWidth * 0.85, -ACTION_W + extra);
  }

  /** Largura da pílula vermelha: o espaço que o card deixou, menos o respiro. */
  protected revealOf(id: string): number {
    return Math.max(0, -this.offsetOf(id) - GAP);
  }

  /** Puxou além do limite: soltar agora pede para cancelar. */
  protected armed(id: string): boolean {
    return this.dragId() === id && -this.offsetOf(id) > this.cardWidth * FULL_SWIPE;
  }

  protected down(e: PointerEvent, id: string) {
    if (this.openId() && this.openId() !== id) this.openId.set(null);
    this.dragId.set(id);
    this.dragDx.set(0);
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.axis = null;
    this.moved = false;
    this.cardWidth = (e.currentTarget as HTMLElement).offsetWidth || this.cardWidth;
  }

  protected move(e: PointerEvent) {
    if (!this.dragId()) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    if (!this.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      this.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (this.axis === 'x') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (this.axis !== 'x') return;
    this.moved = true;
    this.dragDx.set(dx);
  }

  protected up(a: Appointment | null) {
    const id = this.dragId();
    if (!id) return;
    const fullSwipe = this.axis === 'x' && a?.id === id && this.armed(id);
    if (this.axis === 'x') {
      const final = this.offsetOf(id);
      this.openId.set(final < -ACTION_W / 2 ? id : null);
    }
    this.dragId.set(null);
    this.dragDx.set(0);
    if (fullSwipe) this.cancel(a!);
  }

  /** Toque abre os detalhes; com o card aberto (mostrando "Cancelar"), o toque só fecha. */
  protected tapCard(id: string) {
    if (this.moved) {
      this.moved = false;
      return;
    }
    if (this.openId() === id) {
      this.openId.set(null);
      return;
    }
    this.openId.set(null);
    this.selected.set(this.shown().find((a) => a.id === id) ?? null);
  }

  protected isUpcoming(a: Appointment) {
    return a.status === 'booked' && Date.parse(a.endsAt) > Date.now();
  }

  protected onPayment(u: Appointment) {
    this.items.update((list) => list!.map((x) => (x.id === u.id ? u : x)));
    this.selected.set(u);
  }

  protected reschedule(a: Appointment) {
    this.selected.set(null);
    this.router.navigate(['/agendar', a.service.id, a.professional.id], { queryParams: { remarcar: a.id } });
  }

  protected async cancel(a: Appointment) {
    const refund = a.paidAt || a.pixClaimedAt ? '\n\nVocê já pagou por este horário: fale com o salão para combinar a devolução.' : '';
    if (!confirm(`Cancelar ${a.service.name} — ${cardDate(a.date, a.time)}?${refund}`)) return;
    this.busy.set(a.id);
    try {
      const updated = await this.api.cancel(a.id);
      this.items.update((list) => list!.map((x) => (x.id === a.id ? updated : x)));
      this.openId.set(null);
      this.selected.set(null);
      this.toast.ok('Agendamento cancelado');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
}
