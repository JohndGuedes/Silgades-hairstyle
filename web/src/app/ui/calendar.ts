import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { Icon } from './icon';

interface Cell {
  date: string; // YYYY-MM-DD
  day: number;
  enabled: boolean;
  marked: boolean;
  /** Tem horário livre (só pintado com `showAvailability`). */
  open: boolean;
  /** Quanto do dia já está ocupado (0 a 1); desenha o anel. */
  fill: number;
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
 * - `showAvailability`: pinta os dias de `available` (círculo claro). Sem ele, vale o jeito
 *   antigo (dias livres com pontinho).
 * - `fill`: por dia, quanto já foi ocupado (0 a 1). Vira um anel magenta que vai se fechando
 *   em volta do dia conforme a agenda enche. Com `showAvailability`, só nos dias de `available`;
 *   sem ele (agenda do admin), em todo dia presente no mapa, e o anel completo = dia lotado.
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
          [class.square]="square()"
          [class.selected]="cell.date === selected()"
          [class.today]="cell.date === today()"
          [class.marked]="cell.marked"
          [class.open]="cell.open"
          [style.--fill]="cell.fill"
          [disabled]="!cell.enabled"
          [attr.aria-pressed]="cell.date === selected()"
          [attr.aria-label]="ariaLabel(cell)"
          (click)="pick(cell)">
          @if (square() && cell.open) {
            <!-- Anel retangular: começa no meio do topo e segue no sentido horário. -->
            <svg class="ring" viewBox="0 0 42 42" aria-hidden="true">
              <path class="track" [attr.d]="ringPath" pathLength="100" />
              <path class="bar" [attr.d]="ringPath" pathLength="100" />
            </svg>
          }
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
      transition: background 0.15s, color 0.15s, --fill 0.6s ease-out;
    }
    @media (hover: hover) {
      .day:hover:not(:disabled):not(.selected) {
        background: var(--soft);
      }
    }
    .day:disabled {
      color: rgb(29 28 37 / 25%);
      font-weight: 500;
      cursor: default;
    }
    .day.today:not(.selected):not(.open):not(:disabled) {
      box-shadow: inset 0 0 0 1.5px var(--sand);
    }
    /* Dia com horário livre: só a borda. A parte magenta cresce no sentido horário
       conforme o dia lota; o resto do anel fica no trilho claro. */
    @property --fill {
      syntax: '<number>';
      inherits: true; /* o ::before precisa herdar o valor do dia */
      initial-value: 0;
    }
    .day::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: conic-gradient(var(--accent) calc(var(--fill) * 1turn), var(--sand) 0);
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px));
      mask: radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px));
      opacity: 0;
      transition: opacity 0.2s;
      pointer-events: none;
    }
    .day.open::before {
      opacity: 1;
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
      background: var(--accent);
    }
    /* Selecionado: miolo Pearl preenchido; o anel continua por cima. */
    .day.selected {
      background: var(--pearl);
      color: var(--text);
    }
    /* Formato retangular (agenda da dona): cantos arredondados, anel em SVG
       e selecionado em Ink com número branco. */
    .day.square {
      border-radius: 11px;
    }
    .day.square::before {
      display: none;
    }
    .ring {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      fill: none;
      stroke-width: 1.5;
      pointer-events: none;
    }
    .ring .track {
      stroke: var(--sand);
    }
    .ring .bar {
      stroke: var(--accent);
      stroke-dasharray: calc(var(--fill) * 100) 100;
    }
    .day.square.selected {
      background: var(--ink);
      color: #fff;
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
  readonly showAvailability = input(false);
  readonly fill = input<Map<string, number> | null>(null);
  /** Dias em retângulo de cantos arredondados (em vez de círculo). */
  readonly square = input(false);

  protected ringPath =
    'M21 0.75H31.25A10 10 0 0 1 41.25 10.75V31.25A10 10 0 0 1 31.25 41.25' +
    'H10.75A10 10 0 0 1 0.75 31.25V10.75A10 10 0 0 1 10.75 0.75Z';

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
    const paint = this.showAvailability();
    const fills = this.fill();
    return Array.from({ length: total }, (_, i) => {
      const date = ymd(y, m, i + 1);
      const inRange = (!min || date >= min) && (!max || date <= max);
      const open = paint && inRange && !!avail?.has(date);
      const ringed = open || (!paint && inRange && !!fills?.has(date));
      return {
        date,
        day: i + 1,
        enabled: inRange && (!avail || avail.has(date)),
        marked: !paint && !ringed && (!!marked?.has(date) || (!!avail && avail.has(date) && inRange && !marked)),
        open: ringed,
        fill: ringed ? Math.min(1, Math.max(0, fills?.get(date) ?? 0)) : 0,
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
    if (!cell.enabled) return `${d}, sem horários`;
    if (cell.fill >= 1) return `${d}, lotado`;
    if (cell.fill >= 0.75) return `${d}, poucos horários`;
    return cell.fill > 0 ? `${d}, ${Math.round(cell.fill * 100)}% ocupado` : d;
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
