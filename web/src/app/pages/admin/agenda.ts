import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Calendar } from '../../ui/calendar';
import { Icon, serviceIcon } from '../../ui/icon';
import { SwipeDelete } from '../../ui/swipe-delete';
import { BottomSheet } from '../../ui/bottom-sheet';
import { NewAppointment } from './new-appointment';
import { AppointmentDetails } from './appointment-details';
import { Api, errorMessage } from '../../core/api';
import { STATUS_LABEL, addDays, formatMoney, longDate, todayStr, whatsappLink } from '../../core/format';
import { Appointment, AppointmentStatus, FreeSlot, Professional } from '../../core/models';
import { Toast } from '../../core/toast';

const CAL_OPEN_KEY = 'salao.agenda.calendar';

@Component({
  selector: 'app-agenda',
  imports: [Calendar, Icon, NgTemplateOutlet, SwipeDelete, BottomSheet, NewAppointment, AppointmentDetails],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="spacer">Agenda</h1>
        @if (date() !== today) {
          <button class="btn ghost sm" type="button" (click)="go(today)">Hoje</button>
        }
        <!-- Mostra/esconde os horários vazios na lista (padrão: escondidos). -->
        <button class="icon-btn head-toggle" type="button" [class.on]="showFree()" (click)="toggleFree()"
          [attr.aria-pressed]="showFree()" [attr.aria-label]="showFree() ? 'Esconder horários vazios' : 'Ver horários vazios'">
          <app-icon name="clock" />
        </button>
        <!-- Abre/fecha o calendário; fica aberto enquanto se escolhe dias. -->
        <button class="icon-btn head-toggle" type="button" [class.on]="showCal()" (click)="toggleCal()"
          [attr.aria-pressed]="showCal()" [attr.aria-label]="showCal() ? 'Fechar calendário' : 'Abrir calendário'">
          <app-icon name="calendar" />
        </button>
      </div>

      @if (showCal()) {
        <div class="card calcard">
          <app-calendar [selected]="date()" [today]="today" [fill]="occupancy()"
            (select)="go($event)" (monthChange)="loadMonth($event)" />
          <ul class="legend" aria-label="Legenda do calendário">
            <li><span class="sw" style="--fill: 0"></span>Livre</li>
            <li><span class="sw" style="--fill: 0.5"></span>Enchendo</li>
            <li><span class="sw" style="--fill: 1"></span>Lotado</li>
          </ul>
        </div>
      }

      <div class="card datecard">
        <div class="datebar">
          <button class="icon-btn" type="button" aria-label="Dia anterior" (click)="go(addDays(date(), -1))">
            <app-icon name="chevron-left" />
          </button>
          <span class="date-label cap">{{ long(date()) }}</span>
          <button class="icon-btn" type="button" aria-label="Próximo dia" (click)="go(addDays(date(), 1))">
            <app-icon name="chevron-right" />
          </button>
        </div>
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
          @for (row of rows(); track row.key) {
            @if (row.free; as f) {
              <!-- Horário vazio: mesmo card, sem dados, só com o horário. -->
              <button type="button" class="appt free" (click)="openNew(f)"
                [attr.aria-label]="'Marcar horário das ' + f.time">
                <span class="appt-shape" aria-hidden="true"><i class="top"></i><i class="body"></i><i class="curve"></i></span>
                <span class="appt-tile empty-tile" aria-hidden="true"><app-icon name="plus" /></span>
                <div class="appt-info">
                  <span class="appt-title">Horário livre</span>
                  <span class="ph" style="width: 55%"></span>
                  <span class="ph" style="width: 32%"></span>
                </div>
                <div class="appt-foot">
                  <app-icon name="clock" />
                  <span>{{ f.time }} ~ {{ f.endTime }}</span>
                  @if (professionals().length > 1 && !proId()) {
                    <span class="free-pro">{{ f.professionalName }}</span>
                  }
                </div>
              </button>
            } @else if (row.appt; as a) {
              @if (a.status === 'cancelled') {
                <!-- Cancelado: arrastar para a esquerda remove da agenda. -->
                <app-swipe-delete (removed)="remove(a)">
                  <ng-container *ngTemplateOutlet="card; context: { $implicit: a }" />
                </app-swipe-delete>
              } @else {
                <ng-container *ngTemplateOutlet="card; context: { $implicit: a }" />
              }
            }
          } @empty {
            <p class="card empty">{{ showFree() ? 'Nenhum agendamento nem horário livre neste dia.' : 'Nenhum agendamento neste dia.' }}</p>
          }
        </div>
      }
    </div>

    <!-- Marcar manualmente a partir de um horário vazio. -->
    <app-bottom-sheet [open]="!!draft()" label="Novo agendamento" (closed)="draft.set(null)">
      @if (draft(); as d) {
        <app-new-appointment [date]="date()" [startsAt]="d.startsAt" [professionalId]="d.professionalId"
          (created)="onCreated()" />
      }
    </app-bottom-sheet>

    <!-- Detalhes e ações do agendamento tocado. -->
    <app-bottom-sheet [open]="!!opened()" label="Detalhes do agendamento" (closed)="opened.set(null)">
      @if (opened(); as o) {
        <app-appointment-details [appt]="o" (changed)="onChanged()" />
      }
    </app-bottom-sheet>

    <ng-template #card let-a>
      <div class="appt tappable" [class.dim]="a.status === 'cancelled' || a.status === 'no_show'"
        role="button" tabindex="0" [attr.aria-label]="a.service.name + ' de ' + a.client.name + ', ' + a.time"
        (click)="opened.set(a)" (keydown.enter)="opened.set(a)">
        <span class="appt-shape" aria-hidden="true"><i class="top"></i><i class="body"></i><i class="curve"></i></span>
        <!-- Quadradinho flutuante com a foto do serviço (igual ao destaque do cliente). -->
        <span class="appt-tile" [class.photo]="!!a.service.imageUrl">
          @if (a.service.imageUrl) {
            <img [src]="a.service.imageUrl" alt="" loading="lazy" draggable="false" />
          } @else {
            <app-icon [name]="icon(a.service.name)" [stroke]="1.5" />
          }
        </span>
        <div class="appt-info">
          <span class="appt-title">{{ a.service.name }}</span>
          <div class="appt-row">
            <div class="appt-who">
              <span class="appt-client">{{ a.client.name }}</span>
              <span class="appt-price">
                {{ money(a.priceCents) }}
                @if (professionals().length > 1 && !proId()) {
                  <span class="muted">· {{ a.professional.name }}</span>
                }
              </span>
            </div>
            @if (wa(a.client.phone); as link) {
              <a class="contact" [href]="link" target="_blank" rel="noopener" [attr.aria-label]="'WhatsApp de ' + a.client.name"
                (click)="$event.stopPropagation()">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path class="wa-bubble" d="M3.6 20.4l1.2-4.1a8.6 8.6 0 1 1 3.3 3.1Z" />
                  <path class="wa-phone" d="M9.1 7.6c.2-.3.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .5-.1.7l-.5.6c-.1.1-.1.3 0 .5.6 1.1 1.5 2 2.6 2.6.2.1.4.1.5 0l.6-.6c.2-.2.4-.2.7-.1l1.6.7c.3.1.4.3.4.5v.5c0 .3-.1.5-.4.7-.5.4-1.3.6-2 .4-2.6-.7-4.6-2.7-5.3-5.3-.2-.7 0-1.4.3-1.9Z" />
                </svg>
              </a>
            } @else if (a.client.phone) {
              <a class="contact" [href]="'tel:' + a.client.phone" [attr.aria-label]="'Ligar para ' + a.client.name"
                (click)="$event.stopPropagation()">
                <app-icon name="phone" />
              </a>
            }
          </div>
          @if (a.notes) {
            <div class="notes">“{{ a.notes }}”</div>
          }
        </div>
        <div class="appt-foot">
          <app-icon name="clock" />
          <span>{{ a.time }} ~ {{ a.endTime }}</span>
          @if (a.status !== 'booked') {
            <span class="chip" [class]="a.status">{{ statusLabel(a.status) }}</span>
          }
        </div>
      </div>
    </ng-template>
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
    .date-label {
      flex: 1;
      font-weight: 700;
      text-align: center;
    }
    .head-toggle app-icon {
      width: 20px;
      height: 20px;
    }
    .head-toggle.on {
      border-color: var(--ink);
      background: var(--soft);
    }
    .calcard {
      margin-bottom: 0.75rem;
      padding: 0.75rem 0.75rem 0.6rem;
    }
    /* Legenda: mesmos anéis do calendário, em miniatura. */
    .legend {
      display: flex;
      justify-content: center;
      gap: 0.85rem;
      margin: 0.6rem 0 0;
      padding: 0.55rem 0 0;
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
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: conic-gradient(var(--accent) calc(var(--fill) * 1turn), var(--sand) 0);
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px));
      mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px));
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
    /* O espaço entre itens já vem da lista; o respiro interno do swipe só guarda a sombra. */
    app-swipe-delete {
      margin-bottom: -0.5rem;
    }
    /* Card com recorte no canto: o mesmo desenho do "Serviços em destaque" do cliente. */
    .appt {
      --tile: 56px;
      --gap: 8px;
      --notch: calc(var(--tile) + var(--gap));
      --r: 18px;
      position: relative;
      isolation: isolate;
      display: grid;
      grid-template-columns: var(--notch) minmax(0, 1fr);
      filter: drop-shadow(0 1px 1px rgb(29 28 37 / 6%)) drop-shadow(0 6px 14px rgb(29 28 37 / 8%));
      user-select: none; /* arrastar não seleciona texto */
    }
    .appt.tappable {
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 0.12s;
    }
    .appt.tappable:active {
      transform: scale(0.985);
    }
    .appt.tappable:focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
      border-radius: 18px;
    }
    /* Apagado sem transparência no fundo do card (senão o que está atrás aparece). */
    .appt.dim > :not(.appt-shape) {
      opacity: 0.55;
    }
    .appt-shape {
      position: absolute;
      inset: 0;
      z-index: -1;
    }
    .appt-shape i {
      position: absolute;
      background: var(--surface);
    }
    .appt-shape .top {
      top: 0;
      right: 0;
      left: var(--notch);
      height: calc(var(--notch) + var(--r));
      border-radius: var(--r) var(--r) 0 0;
    }
    .appt-shape .body {
      top: var(--notch);
      right: 0;
      bottom: 0;
      left: 0;
      border-radius: var(--r) 0 var(--r) var(--r);
    }
    .appt-shape .curve {
      top: calc(var(--notch) - var(--r));
      left: calc(var(--notch) - var(--r));
      width: var(--r);
      height: var(--r);
      background: radial-gradient(circle at 0 0, transparent calc(var(--r) - 0.5px), var(--surface) var(--r));
    }
    .appt-tile {
      display: grid;
      place-items: center;
      width: var(--tile);
      height: var(--tile);
      border-radius: 16px;
      background: var(--surface);
      color: var(--ink);
    }
    .appt-tile app-icon {
      width: 26px;
      height: 26px;
    }
    .appt-tile.photo {
      overflow: hidden;
    }
    .appt-tile img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .appt-info {
      display: grid;
      align-content: start;
      gap: 0.2rem;
      min-width: 0;
      padding: 0.75rem 0.85rem 0;
      line-height: 1.3;
    }
    .appt-title {
      overflow: hidden;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .appt-row {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .appt-who {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .appt-client {
      overflow: hidden;
      color: var(--muted);
      font-size: 0.875rem;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .appt-price {
      font-size: 0.875rem;
      font-weight: 700;
    }
    .appt-price .muted {
      font-weight: 400;
    }
    .notes {
      color: var(--muted);
      font-size: 0.8rem;
      font-style: italic;
    }
    /* WhatsApp: só o ícone, num botão redondo pequeno à direita. */
    .contact {
      display: grid;
      flex: none;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--soft);
      color: var(--ink);
    }
    .contact svg,
    .contact app-icon {
      width: 19px;
      height: 19px;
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
    /* Card de horário vazio: mesmo formato, conteúdo "em branco"; tocável. */
    button.appt {
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    button.appt:active .appt-shape i,
    button.appt:active .empty-tile {
      filter: brightness(0.97);
    }
    .appt.free .appt-title {
      color: var(--muted);
      font-weight: 600;
    }
    .empty-tile {
      border: 1.5px dashed var(--sand);
      background: transparent;
      color: var(--sand);
    }
    .empty-tile app-icon {
      width: 22px;
      height: 22px;
    }
    .ph {
      display: block;
      height: 9px;
      margin-top: 0.3rem;
      border-radius: 999px;
      background: var(--soft);
    }
    .free-pro {
      margin-left: auto;
    }
    /* Rodapé do card: horário pequeno. */
    .appt-foot {
      grid-column: 1 / -1;
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.7rem 0.85rem 0;
      padding: 0.55rem 0 0.7rem;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 0.75rem;
      font-weight: 600;
    }
    .appt-foot app-icon {
      width: 14px;
      height: 14px;
    }
    .appt-foot .chip {
      margin-left: auto;
      padding: 0.1rem 0.5rem;
      font-size: 0.68rem;
    }
  `,
})
export class Agenda {
  private api = inject(Api);
  private toast = inject(Toast);
  protected statusLabel = (s: AppointmentStatus) => STATUS_LABEL[s];
  protected money = formatMoney;
  protected long = longDate;
  protected addDays = addDays;
  protected wa = whatsappLink;
  protected icon = serviceIcon;
  protected today = todayStr();

  protected date = signal(this.today);
  protected proId = signal<string | null>(null);
  protected professionals = signal<Professional[]>([]);
  protected items = signal<Appointment[] | null>(null);
  /** Lembra se o calendário ficou aberto da última vez. */
  protected showCal = signal(localStorage.getItem(CAL_OPEN_KEY) === '1');
  /** Horários vazios na lista: desligado por padrão. */
  protected showFree = signal(false);
  protected free = signal<FreeSlot[]>([]);
  /** Agendamentos e (se ligado) horários vazios, em ordem de horário. */
  protected rows = computed(() => {
    const appts = (this.items() ?? []).map((a) => ({ key: a.id, at: a.startsAt, appt: a, free: null }));
    const free = this.showFree()
      ? this.free().map((f) => ({ key: `free-${f.professionalId}-${f.startsAt}`, at: f.startsAt, appt: null, free: f }))
      : [];
    return [...appts, ...free].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  });
  /** Por dia, quanto da jornada já está reservado (0 a 1): o anel do calendário. */
  protected occupancy = signal<Map<string, number>>(new Map());

  protected active = computed(() => (this.items() ?? []).filter((a) => a.status === 'booked' || a.status === 'completed'));
  protected expected = computed(() => this.active().reduce((sum, a) => sum + a.priceCents, 0));

  constructor() {
    this.api.adminProfessionals().then((p) => this.professionals.set(p.filter((x) => x.active)), () => {});
    this.load();

    // Agenda sempre em dia: a cada minuto e ao voltar para o app (agendamentos feitos em outro
    // aparelho, pela cliente ou por outra pessoa da equipe aparecem sem recarregar).
    const refresh = () => {
      if (document.visibilityState === 'visible') this.refresh();
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    });
  }

  /** Atualiza lista, horários vazios e o anel do calendário sem mostrar carregando. */
  private async refresh() {
    const date = this.date();
    this.reloadMonth();
    this.loadFree();
    try {
      const list = await this.api.agenda(date, date, this.proId() ?? undefined);
      if (date === this.date()) this.items.set(list);
    } catch {
      /* tenta de novo no próximo ciclo */
    }
  }

  /** Recarrega o anel do mês exibido (ou do mês do dia aberto, se o calendário ainda não avisou). */
  private reloadMonth() {
    const d = this.date();
    const last = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0).getDate();
    this.loadMonth(this.month ?? { from: `${d.slice(0, 8)}01`, to: `${d.slice(0, 8)}${String(last).padStart(2, '0')}` });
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
  /** Horário vazio tocado: abre o "Novo agendamento" com ele pré-selecionado. */
  protected draft = signal<FreeSlot | null>(null);
  protected openNew(f: FreeSlot) {
    this.draft.set(f);
  }
  protected onCreated() {
    this.draft.set(null);
    this.load();
    this.reloadMonth();
  }

  /** Agendamento tocado: abre o painel de detalhes e ações. */
  protected opened = signal<Appointment | null>(null);
  protected onChanged() {
    this.opened.set(null);
    this.load();
    this.reloadMonth();
  }

  protected toggleFree() {
    this.showFree.update((v) => !v);
    if (this.showFree()) this.loadFree();
  }

  private async loadFree() {
    if (!this.showFree()) return;
    const date = this.date();
    try {
      const list = await this.api.freeSlots(date, this.proId() ?? undefined);
      if (date === this.date()) this.free.set(list);
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected toggleCal() {
    this.showCal.update((v) => !v);
    localStorage.setItem(CAL_OPEN_KEY, this.showCal() ? '1' : '0');
  }

  /** Ocupação dos dias do mês exibido no calendário. */
  protected async loadMonth(range: { from: string; to: string }) {
    this.month = range;
    try {
      const list = await this.api.occupancy(range.from, range.to, this.proId() ?? undefined);
      // Trocou de mês enquanto carregava: ignora a resposta antiga.
      if (this.month !== range) return;
      this.occupancy.set(
        new Map(list.filter((d) => d.capacityMin > 0).map((d) => [d.date, d.bookedMin / d.capacityMin] as const)),
      );
    } catch {
      /* o anel é só um extra */
    }
  }

  private async load() {
    this.items.set(null);
    this.free.set([]);
    this.loadFree();
    try {
      this.items.set(await this.api.agenda(this.date(), this.date(), this.proId() ?? undefined));
    } catch (e) {
      this.items.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  /**
   * Chamado depois da animação do arraste: some da lista na hora, mas só é apagado no
   * servidor quando acaba o tempo do "Desfazer".
   */
  protected remove(a: Appointment) {
    this.items.update((list) => list!.filter((x) => x.id !== a.id));
    this.toast.undo(
      'Agendamento removido',
      () => {
        // Volta para a lista se ainda estiver no mesmo dia (e filtro) em que foi removido.
        if (a.date !== this.date() || (this.proId() && a.professional.id !== this.proId())) return;
        this.items.update((list) =>
          [...(list ?? []), a].sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt)),
        );
      },
      async () => {
        try {
          await this.api.deleteAppointment(a.id);
        } catch (e) {
          this.toast.error(errorMessage(e));
          this.load();
        }
      },
    );
  }
}
