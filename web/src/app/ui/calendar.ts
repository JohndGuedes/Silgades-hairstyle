import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { Icon } from './icon';

interface Cell {
  date: string; // YYYY-MM-DD
  day: number;
  enabled: boolean;
  marked: boolean;
}

const WEEK_LABELS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/**
 * Calendário mensal para toque.
 * - `available`: se informado, só esses dias ficam clicáveis (ex.: dias com horário livre).
 * - `marked`: dias com um pontinho (ex.: dias com agendamento, na agenda do admin).
 * - `min`/`max`: limites de navegação e seleção.
 * Arraste para os lados para trocar de mês.
 */
@Component({
  selector: 'app-calendar',
  imports: [Icon],
  template: `
    <div class="head">
      <button type="button" class="nav" [disabled]="!canPrev()" (click)="shift(-1)" aria-label="Mês anterior">
        <app-icon name="chevron-left" />
      </button>
      <div class="title" aria-live="polite">{{ monthLabel() }}</div>
      <button type="button" class="nav" [disabled]="!canNext()" (click)="shift(1)" aria-label="Próximo mês">
        <app-icon name="chevron-right" />
      </button>
    </div>

    <div class="grid labels" aria-hidden="true">
      @for (l of weekLabels; track $index) {
        <span>{{ l }}</span>
      }
    </div>

    <div class="grid days" role="grid" [attr.aria-label]="monthLabel()"
      (touchstart)="touchStart($event)" (touchend)="touchEnd($event)">
      @for (blank of leading(); track $index) {
        <span></span>
      }
      @for (cell of cells(); track cell.date) {
        <button type="button" class="day"
          [class.selected]="cell.date === selected()"
          [class.today]="cell.date === today()"
          [class.marked]="cell.marked"
          [disabled]="!cell.enabled"
          [attr.aria-pressed]="cell.date === selected()"
          [attr.aria-label]="ariaLabel(cell)"
          (click)="pick(cell)">
          {{ cell.day }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      user-select: none;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 0.5rem;
    }
    .title {
      font-weight: 700;
    }
    .nav {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text);
      cursor: pointer;
    }
    @media (hover: hover) {
      .nav:hover:not(:disabled) {
        background: var(--soft);
      }
    }
    .nav:disabled {
      opacity: 0.25;
      cursor: default;
    }
    .nav app-icon {
      width: 18px;
      height: 18px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 2px;
      text-align: center;
    }
    .labels span {
      padding: 0.35rem 0;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--muted);
    }
    .day {
      position: relative;
      justify-self: center;
      width: min(42px, 11vw);
      aspect-ratio: 1;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.15s, color 0.15s;
    }
    @media (hover: hover) {
      .day:hover:not(:disabled):not(.selected) {
        background: var(--soft);
      }
    }
    .day:disabled {
      color: #cfc3bd;
      font-weight: 500;
      cursor: default;
    }
    .day.today:not(.selected) {
      box-shadow: inset 0 0 0 1.5px var(--sand);
    }
    .day.marked::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 5px;
      width: 4px;
      height: 4px;
      margin-left: -2px;
      border-radius: 50%;
      background: var(--mocha);
    }
    .day.selected {
      background: var(--ink);
      color: #fff;
    }
    .day.selected::after {
      background: #fff;
    }
  `,
})
export class Calendar {
  readonly selected = input<string | null>(null);
  readonly available = input<Set<string> | null>(null);
  readonly marked = input<Set<string> | null>(null);
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  readonly today = input<string | null>(null);

  readonly select = output<string>();
  /** Emite o primeiro e o último dia do mês exibido. */
  readonly monthChange = output<{ from: string; to: string }>();

  protected weekLabels = WEEK_LABELS;
  protected view = signal<{ y: number; m: number }>(this.fromDate(new Date().toISOString().slice(0, 10)));
  private touchX = 0;
  private initialized = false;

  constructor() {
    // Abre no mês da data selecionada (ou no mínimo, ou hoje).
    effect(() => {
      const anchor = this.selected() ?? this.min() ?? this.today();
      if (!anchor) return;
      const v = this.fromDate(anchor);
      const cur = untracked(this.view);
      if (!this.initialized || cur.y !== v.y || cur.m !== v.m) {
        this.initialized = true;
        untracked(() => this.setView(v));
      }
    });
  }

  protected monthLabel = computed(() => `${MONTHS[this.view().m]} ${this.view().y}`);

  protected leading = computed(() => {
    const { y, m } = this.view();
    return Array.from({ length: new Date(Date.UTC(y, m, 1)).getUTCDay() });
  });

  protected cells = computed<Cell[]>(() => {
    const { y, m } = this.view();
    const total = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const avail = this.available();
    const marked = this.marked();
    const min = this.min();
    const max = this.max();
    return Array.from({ length: total }, (_, i) => {
      const date = ymd(y, m, i + 1);
      const inRange = (!min || date >= min) && (!max || date <= max);
      return {
        date,
        day: i + 1,
        enabled: inRange && (!avail || avail.has(date)),
        marked: !!marked?.has(date) || (!!avail && avail.has(date) && inRange && !marked),
      };
    });
  });

  protected canPrev = computed(() => {
    const min = this.min();
    if (!min) return true;
    const { y, m } = this.view();
    return ymd(y, m, 1) > min.slice(0, 8) + '01';
  });

  protected canNext = computed(() => {
    const max = this.max();
    if (!max) return true;
    const { y, m } = this.view();
    return ymd(y, m, 1) < max.slice(0, 8) + '01';
  });

  protected shift(delta: number) {
    if ((delta < 0 && !this.canPrev()) || (delta > 0 && !this.canNext())) return;
    const { y, m } = this.view();
    const d = new Date(Date.UTC(y, m + delta, 1));
    this.setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  }

  protected pick(cell: Cell) {
    if (cell.enabled) this.select.emit(cell.date);
  }

  protected touchStart(e: TouchEvent) {
    this.touchX = e.changedTouches[0].clientX;
  }
  protected touchEnd(e: TouchEvent) {
    const dx = e.changedTouches[0].clientX - this.touchX;
    if (Math.abs(dx) > 50) this.shift(dx < 0 ? 1 : -1);
  }

  protected ariaLabel(cell: Cell) {
    const d = new Date(`${cell.date}T12:00:00Z`).toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    return cell.enabled ? d : `${d}, indisponível`;
  }

  private setView(v: { y: number; m: number }) {
    this.view.set(v);
    const last = new Date(Date.UTC(v.y, v.m + 1, 0)).getUTCDate();
    this.monthChange.emit({ from: ymd(v.y, v.m, 1), to: ymd(v.y, v.m, last) });
  }

  private fromDate(date: string) {
    return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) - 1 };
  }
}
