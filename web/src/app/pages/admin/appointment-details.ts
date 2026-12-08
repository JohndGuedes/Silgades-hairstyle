import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api, errorMessage } from '../../core/api';
import {
  STATUS_LABEL,
  addDays,
  cardDate,
  formatDuration,
  formatMoney,
  formatPhone,
  longDate,
  todayStr,
  whatsappLink,
} from '../../core/format';
import { Appointment, Slot } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';
import { Receipt } from '../../ui/receipt';
import { Thumb } from '../../ui/thumb';

type Mode = 'view' | 'reschedule' | 'cancel';

/**
 * Painel do agendamento na agenda do admin (sobe de baixo ao tocar no card):
 * detalhes em cima, ações embaixo (WhatsApp, remarcar, cancelar).
 * As mensagens prontas (lembrete, confirmação) ficam no ícone do WhatsApp do card da agenda.
 */
@Component({
  selector: 'app-appointment-details',
  imports: [Icon, Receipt, Thumb],
  template: `
    @let a = appt();
    <div class="sheet-head">
      <app-thumb [name]="a.service.name" [imageUrl]="a.service.imageUrl" />
      <div class="sheet-title">
        <h2>{{ a.service.name }}</h2>
        <span class="muted">com {{ a.professional.name }}</span>
      </div>
      <span class="chip" [class]="a.status">{{ label[a.status] }}</span>
    </div>

    @switch (mode()) {
      @case ('reschedule') {
        <!-- Remarcar: escolhe outro dia/horário para o mesmo serviço e profissional. -->
        <p class="label">Remarcar para</p>
        <div class="daynav">
          <button type="button" class="icon-btn" aria-label="Dia anterior" [disabled]="day() <= today"
            (click)="setDay(addDays(day(), -1))">
            <app-icon name="chevron-left" />
          </button>
          <span class="cap">{{ long(day()) }}</span>
          <button type="button" class="icon-btn" aria-label="Próximo dia" (click)="setDay(addDays(day(), 1))">
            <app-icon name="chevron-right" />
          </button>
        </div>
        @if (slots() === null) {
          <div class="spinner"></div>
        } @else if (!slots()!.length) {
          <p class="muted small empty">Sem horário livre para esse serviço neste dia.</p>
        } @else {
          <div class="times">
            @for (s of slots(); track s.startsAt) {
              <button type="button" class="time" [class.selected]="slot()?.startsAt === s.startsAt"
                [class.current]="isCurrent(s)" [attr.aria-pressed]="slot()?.startsAt === s.startsAt"
                (click)="slot.set(s)">
                {{ s.time }}
              </button>
            }
          </div>
        }
        <div class="stack sheet-actions">
          <button type="button" class="btn accent block big" [disabled]="!canConfirm() || busy()" (click)="reschedule()">
            {{ busy() ? 'Remarcando…' : 'Confirmar remarcação' }}
          </button>
          <button type="button" class="btn ghost block" [disabled]="busy()" (click)="mode.set('view')">Voltar</button>
        </div>
      }

      @case ('cancel') {
        <div class="confirm">
          <p>
            Cancelar o horário de <strong>{{ a.client.name }}</strong>,
            <span class="nowrap">{{ when(a) }}</span>?
          </p>
          @if (a.paidAt || a.pixClaimedAt) {
            <p class="small"><strong>Atenção:</strong> {{ payText(a) }}. Combine a devolução com a cliente.</p>
          }
          @if (wa(a.client.phone)) {
            <p class="muted small">Dica: avise a cliente pelo WhatsApp.</p>
          }
        </div>
        <div class="stack sheet-actions">
          <button type="button" class="btn block cancel-btn" [disabled]="busy()" (click)="cancel()">
            {{ busy() ? 'Cancelando…' : 'Sim, cancelar' }}
          </button>
          <button type="button" class="btn ghost block" [disabled]="busy()" (click)="mode.set('view')">Manter agendamento</button>
        </div>
      }

      @default {
        <div class="details">
          <div class="info-row">
            <span class="info-icon"><app-icon name="calendar" /></span>
            <span><span class="cap">{{ long(a.date) }}</span><br />
              <span class="muted small">{{ a.time }} ~ {{ a.endTime }} · {{ duration(a.service.durationMin) }}</span></span>
          </div>
          <div class="info-row">
            <span class="info-icon"><app-icon name="user" /></span>
            <span>{{ a.client.name }}<br />
              <span class="muted small">{{ phone(a.client.phone) || a.client.email || 'Sem contato' }}</span></span>
          </div>
          <div class="info-row">
            <span class="info-icon"><app-icon name="heart" /></span>
            <span>{{ money(a.priceCents) }}<br /><span class="muted small">{{ payText(a) }}</span></span>
          </div>
          @if (a.receipt; as r) {
            <div class="receipt" [class.bad]="r.verdict === 'alert' && !a.paidAt">
              <strong>{{ verdictText[r.verdict] }}</strong>
              <app-receipt [appt]="a" />
              @if (!a.paidAt) {
                <p class="muted small">A conferência só lê o que está escrito. Veja no banco se o dinheiro caiu antes de confirmar.</p>
              }
            </div>
          }
          @if (a.notes) {
            <div class="info-row">
              <span class="info-icon"><app-icon name="chat" /></span>
              <span>Observação<br /><span class="muted small">{{ a.notes }}</span></span>
            </div>
          }
          <p class="muted small meta">
            Marcado em {{ stamp(a.createdAt) }}
            @if (a.rescheduledAt) {
              · remarcado em {{ stamp(a.rescheduledAt) }}
            }
          </p>
        </div>

        <div class="stack sheet-actions">
          @if (wa(a.client.phone); as link) {
            <a class="btn ghost block wa" [href]="link" target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path class="wa-bubble" d="M3.6 20.4l1.2-4.1a8.6 8.6 0 1 1 3.3 3.1Z" />
                <path class="wa-phone" d="M9.1 7.6c.2-.3.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .5-.1.7l-.5.6c-.1.1-.1.3 0 .5.6 1.1 1.5 2 2.6 2.6.2.1.4.1.5 0l.6-.6c.2-.2.4-.2.7-.1l1.6.7c.3.1.4.3.4.5v.5c0 .3-.1.5-.4.7-.5.4-1.3.6-2 .4-2.6-.7-4.6-2.7-5.3-5.3-.2-.7 0-1.4.3-1.9Z" />
              </svg>
              WhatsApp
            </a>
          } @else if (a.client.phone) {
            <a class="btn ghost block" [href]="'tel:' + a.client.phone"><app-icon name="phone" /> Ligar</a>
          }
          @if (a.paidAt) {
            <button type="button" class="btn ghost block" [disabled]="busy()" (click)="setPaid(false)">Desfazer pagamento</button>
          } @else if (a.status !== 'cancelled' || a.pixClaimedAt) {
            <button type="button" class="btn ghost block" [disabled]="busy()" (click)="setPaid(true)">
              <app-icon name="check" /> Confirmar pagamento recebido
            </button>
          }
          @if (a.status === 'booked') {
            <button type="button" class="btn block big" (click)="startReschedule()">
              <app-icon name="calendar" /> Remarcar
            </button>
            <button type="button" class="btn block cancel-btn" (click)="mode.set('cancel')">Cancelar agendamento</button>
          } @else if (a.status === 'cancelled') {
            <p class="muted small hint">Para tirar da agenda, arraste o card para a esquerda.</p>
          }
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      padding-bottom: 0.5rem;
    }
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
      min-width: 0;
    }
    .info-row > span:last-child {
      min-width: 0;
      overflow-wrap: anywhere;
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
    .meta {
      margin: 0;
    }
    .receipt {
      display: grid;
      gap: 0.6rem;
      padding: 0.8rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
    }
    .receipt.bad {
      border-color: var(--danger);
    }
    .receipt p {
      margin: 0;
    }
    .sheet-actions {
      gap: 0.6rem;
      padding-top: 0.25rem;
    }
    .btn.big {
      min-height: 54px;
      border-radius: 16px;
      font-size: 1.02rem;
    }
    .btn.ghost.block {
      border-radius: 16px;
    }
    .wa svg {
      width: 20px;
      height: 20px;
    }
    .wa-bubble {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.7;
      stroke-linejoin: round;
    }
    .wa-phone {
      fill: currentColor;
    }
    /* Cancelar: cinza, igual ao painel da cliente. */
    .btn.cancel-btn {
      min-height: 46px;
      border-radius: 16px;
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
    .hint {
      margin: 0.25rem 0 0;
      text-align: center;
    }
    .label {
      margin: 1rem 0 0.5rem;
      font-size: 0.8rem;
      font-weight: 700;
    }
    .daynav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.8rem;
      font-weight: 700;
    }
    .daynav .icon-btn:disabled {
      opacity: 0.3;
      cursor: default;
    }
    .daynav app-icon {
      width: 18px;
      height: 18px;
    }
    /* Horário atual do agendamento: marcado com borda tracejada. */
    .time.current:not(.selected) {
      border-style: dashed;
      border-color: var(--sand);
    }
    .empty {
      margin: 0.5rem 0 0;
    }
    .times {
      margin-bottom: 1rem;
    }
    .confirm {
      padding: 1.1rem 0 1rem;
    }
    .confirm p {
      margin: 0 0 0.4rem;
      line-height: 1.45;
    }
    .nowrap {
      white-space: nowrap;
    }
  `,
})
export class AppointmentDetails {
  private api = inject(Api);
  private toast = inject(Toast);

  readonly appt = input.required<Appointment>();
  /** O agendamento mudou (remarcado ou cancelado): a agenda recarrega e fecha o painel. */
  readonly changed = output<Appointment>();

  protected label = STATUS_LABEL;
  protected verdictText = {
    ok: 'Comprovante: os dados conferem',
    review: 'Comprovante: confira você mesma',
    alert: 'Comprovante: algo não bate',
  };
  protected long = longDate;
  protected money = formatMoney;
  protected duration = formatDuration;
  protected phone = formatPhone;
  protected wa = whatsappLink;
  protected addDays = addDays;
  protected today = todayStr();

  protected mode = signal<Mode>('view');
  protected busy = signal(false);
  protected day = signal(this.today);
  protected slots = signal<Slot[] | null>(null);
  protected slot = signal<Slot | null>(null);

  /** Escolher o mesmo horário de antes não é remarcar. */
  protected canConfirm = computed(() => {
    const s = this.slot();
    return !!s && Date.parse(s.startsAt) !== Date.parse(this.appt().startsAt);
  });

  constructor() {
    // Trocou de agendamento com o painel aberto: volta para os detalhes.
    effect(() => {
      this.appt();
      untracked(() => this.mode.set('view'));
    });
  }

  protected when(a: Appointment) {
    return cardDate(a.date, a.time).toLowerCase();
  }

  protected stamp(iso: string) {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  protected payText(a: Appointment) {
    if (a.paidAt) return `Pago (confirmado em ${this.stamp(a.paidAt)})`;
    if (a.pixClaimedAt) return `Enviou o comprovante do Pix em ${this.stamp(a.pixClaimedAt)}`;
    return a.payMethod === 'pix' ? 'Escolheu Pix, ainda não enviou o comprovante' : 'Pagamento no salão';
  }

  protected async setPaid(paid: boolean) {
    this.busy.set(true);
    try {
      const updated = await this.api.setPaid(this.appt().id, paid);
      this.toast.ok(paid ? 'Pagamento confirmado' : 'Pagamento desfeito');
      this.changed.emit(updated);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected isCurrent(s: Slot) {
    return Date.parse(s.startsAt) === Date.parse(this.appt().startsAt);
  }

  protected startReschedule() {
    const a = this.appt();
    this.mode.set('reschedule');
    this.setDay(a.date < this.today ? this.today : a.date);
  }

  protected async setDay(date: string) {
    if (date < this.today) return;
    const a = this.appt();
    this.day.set(date);
    this.slot.set(null);
    this.slots.set(null);
    try {
      const list = await this.api.adminAvailability(a.professional.id, a.service.id, date, a.id);
      if (this.day() !== date) return;
      this.slots.set(list);
    } catch (e) {
      this.slots.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected async reschedule() {
    const s = this.slot();
    if (!s || !this.canConfirm()) return;
    this.busy.set(true);
    try {
      const updated = await this.api.reschedule(this.appt().id, s.startsAt);
      this.toast.ok(`Remarcado: ${cardDate(updated.date, updated.time)}`);
      this.changed.emit(updated);
    } catch (e) {
      this.toast.error(errorMessage(e));
      this.setDay(this.day());
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancel() {
    this.busy.set(true);
    try {
      const updated = await this.api.cancel(this.appt().id);
      this.toast.ok(`Agendamento de ${updated.client.name} cancelado`);
      this.changed.emit(updated);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
