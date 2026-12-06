import { Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { Icon } from '../../ui/icon';
import { Api, errorMessage } from '../../core/api';
import { STATUS_LABEL, formatMoney, shortDate, weekdayShort } from '../../core/format';
import { Appointment } from '../../core/models';
import { Toast } from '../../core/toast';

/** Quantos aparecem enquanto digita (a lista completa vem ao tocar no ">"). */
const LIVE_LIMIT = 6;
const ANIM_MS = 320;

/**
 * Busca da agenda da dona. Abre a partir do botão da lupa: a tela embaça e a lupa cresce
 * no mesmo lugar até virar a barra de busca. Enquanto digita, já mostra as primeiras opções;
 * o ">" verde (ou Enter) traz todos os resultados.
 * Procura por serviço, nome da cliente, WhatsApp ou valor.
 */
@Component({
  selector: 'app-agenda-search',
  imports: [Icon],
  template: `
    <div class="backdrop" [class.in]="open()" (click)="close()"></div>

    <form class="bar" [class.in]="open()" role="search" [style]="barStyle()" (submit)="$event.preventDefault(); submit()">
      <app-icon name="search" class="lens" />
      <input #field type="search" enterkeyhint="search" autocomplete="off" aria-label="Buscar na agenda"
        placeholder="Serviço, cliente, WhatsApp ou valor"
        [value]="q()" (input)="onInput($any($event.target).value)" (keydown.escape)="close()" />
      <button type="submit" class="go" [disabled]="!q().trim()" aria-label="Buscar">
        <app-icon name="chevron-right" />
      </button>
    </form>

    <section class="results" [class.in]="open() && !!q().trim()" [style.top.px]="final().top + final().height + 10"
      [style.left.px]="final().left" [style.width.px]="final().width" aria-live="polite">
      @if (loading() && !list()) {
        <div class="spinner"></div>
      } @else if (list(); as l) {
        @if (submitted()) {
          <p class="count">{{ l.length === 1 ? '1 resultado' : l.length + ' resultados' }}</p>
        }
        @for (a of l; track a.id) {
          <button type="button" class="row" [class.dim]="a.status === 'cancelled' || a.status === 'no_show'"
            (click)="choose(a)">
            <span class="when">
              <strong>{{ dm(a.date) }}</strong>
              <span>{{ wd(a.date) }} · {{ a.time }}</span>
            </span>
            <span class="what">
              <strong>{{ a.service.name }}</strong>
              <span>{{ a.client.name }}</span>
            </span>
            <span class="price">
              <strong>{{ money(a.priceCents) }}</strong>
              @if (a.status !== 'booked') {
                <span>{{ status(a.status) }}</span>
              }
            </span>
          </button>
        } @empty {
          <p class="none">Nada encontrado para "{{ q().trim() }}".</p>
        }
        @if (!submitted() && l.length === liveLimit) {
          <button type="button" class="more" (click)="submit()">Ver todos os resultados</button>
        }
      }
    </section>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: rgb(235 228 225 / 45%);
      -webkit-backdrop-filter: blur(14px) saturate(140%);
      backdrop-filter: blur(14px) saturate(140%);
      opacity: 0;
      transition: opacity 0.3s ease;
    }
    .backdrop.in {
      opacity: 1;
    }
    .bar {
      position: fixed;
      z-index: 81;
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0;
      padding: 0 5px 0 0;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--surface);
      box-shadow: 0 10px 30px rgb(29 28 37 / 0%);
      transition:
        left ${ANIM_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1),
        top ${ANIM_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1),
        width ${ANIM_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1),
        height ${ANIM_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1),
        border-radius ${ANIM_MS}ms ease,
        box-shadow ${ANIM_MS}ms ease;
    }
    .bar.in {
      box-shadow: 0 10px 30px rgb(29 28 37 / 14%);
    }
    .lens {
      flex: none;
      width: 17px;
      height: 17px;
      margin-left: 10px;
      color: var(--text);
      transition: width ${ANIM_MS}ms ease, height ${ANIM_MS}ms ease, margin ${ANIM_MS}ms ease;
    }
    .bar.in .lens {
      width: 20px;
      height: 20px;
      margin-left: 14px;
    }
    input {
      flex: 1;
      min-width: 0;
      height: 100%;
      padding: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: 1rem;
      opacity: 0;
      transition: opacity 0.2s ease 0.12s;
    }
    input::-webkit-search-cancel-button {
      display: none;
    }
    input::placeholder {
      color: var(--muted);
    }
    .bar.in input {
      opacity: 1;
    }
    .go {
      display: grid;
      place-items: center;
      flex: none;
      width: 38px;
      height: 38px;
      border: 0;
      border-radius: 10px;
      background: var(--ok);
      color: #fff;
      cursor: pointer;
      opacity: 0;
      transform: scale(0.6);
      transition: opacity 0.2s ease 0.12s, transform 0.25s ease 0.12s, filter 0.15s;
    }
    .bar.in .go {
      opacity: 1;
      transform: none;
    }
    .go:disabled {
      filter: grayscale(1) opacity(0.45);
      cursor: default;
    }
    .go app-icon {
      width: 20px;
      height: 20px;
    }
    .results {
      position: fixed;
      z-index: 81;
      max-height: calc(100dvh - 6rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.35rem;
      border: 1px solid var(--border);
      border-radius: 18px;
      background: var(--surface);
      box-shadow: 0 10px 30px rgb(29 28 37 / 12%);
      opacity: 0;
      transform: translateY(-6px);
      pointer-events: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .results.in {
      opacity: 1;
      transform: none;
      pointer-events: auto;
    }
    .row {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 0.75rem;
      width: 100%;
      padding: 0.6rem 0.65rem;
      border: 0;
      border-radius: 12px;
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .row + .row {
      box-shadow: 0 -1px 0 var(--border);
    }
    @media (hover: hover) {
      .row:hover {
        background: var(--soft);
      }
    }
    .row.dim {
      opacity: 0.55;
    }
    .row > span {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .row strong {
      font-size: 0.92rem;
    }
    .row span span {
      color: var(--muted);
      font-size: 0.75rem;
    }
    .what strong,
    .what span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .when {
      min-width: 3.6rem;
    }
    .price {
      align-items: flex-end;
    }
    .count,
    .none {
      margin: 0.4rem 0.65rem;
      color: var(--muted);
      font-size: 0.8rem;
    }
    .more {
      width: 100%;
      margin-top: 0.2rem;
      padding: 0.65rem;
      border: 0;
      border-radius: 12px;
      background: var(--soft);
      color: var(--text);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .spinner {
      margin: 1rem auto;
    }
    @media (prefers-reduced-motion: reduce) {
      .bar,
      .lens,
      .results {
        transition: none;
      }
    }
  `,
})
export class AgendaSearch {
  /** Onde está o botão da lupa: a barra nasce e volta para lá. */
  readonly from = input.required<DOMRect>();
  readonly pick = output<Appointment>();
  readonly closed = output<void>();

  private api = inject(Api);
  private toast = inject(Toast);
  private field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  protected liveLimit = LIVE_LIMIT;
  protected money = formatMoney;
  protected dm = shortDate;
  protected wd = weekdayShort;
  protected status = (s: Appointment['status']) => STATUS_LABEL[s];

  protected open = signal(false);
  protected q = signal('');
  protected loading = signal(false);
  protected list = signal<Appointment[] | null>(null);
  /** Tocou no ">": mostra a lista completa (até digitar de novo). */
  protected submitted = signal(false);
  private seq = 0;
  private timer?: ReturnType<typeof setTimeout>;

  /** Barra aberta: mesma altura do topo da lupa, largura da página. */
  protected final = computed(() => {
    const r = this.from();
    const w = Math.min(window.innerWidth, 560);
    const height = 48;
    return { left: (window.innerWidth - w) / 2 + 16, top: r.top + r.height / 2 - height / 2, width: w - 32, height };
  });

  protected barStyle = computed(() => {
    const r = this.from();
    const f = this.final();
    const b = this.open() ? { ...f, radius: 14 } : { left: r.left, top: r.top, width: r.width, height: r.height, radius: 10 };
    return `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;border-radius:${b.radius}px`;
  });

  constructor() {
    const html = document.documentElement;
    html.style.overflow = 'hidden';
    // Dois quadros: o navegador desenha a barra no lugar da lupa antes de crescer.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        this.open.set(true);
        this.field().nativeElement.focus();
      }),
    );
    inject(DestroyRef).onDestroy(() => {
      html.style.overflow = '';
      clearTimeout(this.timer);
    });
  }

  protected onInput(v: string) {
    this.q.set(v);
    this.submitted.set(false);
    clearTimeout(this.timer);
    if (v.trim().length < 2) {
      this.seq++;
      this.list.set(null);
      this.loading.set(false);
      return;
    }
    this.timer = setTimeout(() => this.run(LIVE_LIMIT), 250);
  }

  protected submit() {
    if (!this.q().trim()) return;
    clearTimeout(this.timer);
    this.submitted.set(true);
    this.field().nativeElement.blur(); // fecha o teclado para ver a lista
    this.run(50);
  }

  private async run(limit: number) {
    const id = ++this.seq;
    this.loading.set(true);
    try {
      const res = await this.api.searchAgenda(this.q().trim(), limit);
      if (id === this.seq) this.list.set(res);
    } catch (e) {
      if (id === this.seq) {
        this.list.set([]);
        this.toast.error(errorMessage(e));
      }
    } finally {
      if (id === this.seq) this.loading.set(false);
    }
  }

  protected choose(a: Appointment) {
    this.pick.emit(a);
    this.close();
  }

  protected close() {
    if (!this.open()) return;
    this.open.set(false);
    this.field().nativeElement.blur();
    setTimeout(() => this.closed.emit(), ANIM_MS);
  }
}
