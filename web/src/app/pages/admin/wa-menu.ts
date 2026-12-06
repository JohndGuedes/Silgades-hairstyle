import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Api, errorMessage } from '../../core/api';
import { whatsappLink } from '../../core/format';
import { Appointment, Settings } from '../../core/models';
import { Toast } from '../../core/toast';
import { WaKind, waMessage, waSendLink } from '../../core/whatsapp';
import { Icon } from '../../ui/icon';

/** "hoje às 14:05" ou "em 03/12 às 14:05". */
function sentLabel(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `hoje às ${time}`;
  return `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${time}`;
}

/**
 * Menu flutuante do WhatsApp de um agendamento: embaça a tela e abre, junto do ícone tocado,
 * as opções Lembrete, Confirmação e Enviar mensagem. Escolher uma abre o WhatsApp da cliente.
 */
@Component({
  selector: 'app-wa-menu',
  imports: [Icon],
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    <div class="backdrop" [class.in]="shown()" (click)="close()"></div>
    <div class="menu" role="menu" [attr.aria-label]="'WhatsApp de ' + appt().client.name"
      [class.in]="shown()" [class.up]="up()" [style.right.px]="right()"
      [style.top.px]="up() ? null : from().bottom + 10" [style.bottom.px]="up() ? bottom() : null">
      @for (o of options(); track o.kind; let i = $index) {
        <button type="button" class="opt" role="menuitem" [style.--i]="up() ? options().length - 1 - i : i"
          (click)="pick(o.kind)">
          <span class="opt-icon" aria-hidden="true"><app-icon [name]="o.icon" /></span>
          <span class="opt-body">
            <strong>{{ o.label }}</strong>
            @if (o.note) {
              <span>{{ o.note }}</span>
            }
          </span>
        </button>
      }
    </div>
    <!-- O ícone continua nítido por cima do desfoque, no mesmo lugar. -->
    <button type="button" class="anchor" aria-label="Fechar" [style.left.px]="from().left" [style.top.px]="from().top"
      [style.width.px]="from().width" [style.height.px]="from().height" (click)="close()">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path class="wa-bubble" d="M3.6 20.4l1.2-4.1a8.6 8.6 0 1 1 3.3 3.1Z" />
        <path class="wa-phone" d="M9.1 7.6c.2-.3.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .5-.1.7l-.5.6c-.1.1-.1.3 0 .5.6 1.1 1.5 2 2.6 2.6.2.1.4.1.5 0l.6-.6c.2-.2.4-.2.7-.1l1.6.7c.3.1.4.3.4.5v.5c0 .3-.1.5-.4.7-.5.4-1.3.6-2 .4-2.6-.7-4.6-2.7-5.3-5.3-.2-.7 0-1.4.3-1.9Z" />
      </svg>
    </button>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: rgb(29 28 37 / 28%);
      -webkit-backdrop-filter: blur(10px) saturate(120%);
      backdrop-filter: blur(10px) saturate(120%);
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .backdrop.in {
      opacity: 1;
    }
    .anchor {
      position: fixed;
      z-index: 81;
      display: grid;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--ink);
      color: var(--on-ink);
      cursor: pointer;
    }
    .anchor svg {
      width: 15px;
      height: 15px;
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
    .menu {
      position: fixed;
      z-index: 81;
      display: grid;
      gap: 0.5rem;
      justify-items: end;
      pointer-events: none;
    }
    .menu.in {
      pointer-events: auto;
    }
    /* Opções flutuantes: saem do ícone, uma depois da outra. */
    .opt {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 13.5rem;
      padding: 0.6rem 1rem 0.6rem 0.6rem;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--surface);
      box-shadow: 0 10px 30px rgb(29 28 37 / 18%);
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      opacity: 0;
      transform: translateY(-8px) scale(0.92);
      transform-origin: top right;
      transition:
        opacity 0.2s ease calc(var(--i) * 45ms),
        transform 0.3s cubic-bezier(0.2, 0.9, 0.25, 1.15) calc(var(--i) * 45ms);
    }
    .menu.up .opt {
      transform: translateY(8px) scale(0.92);
      transform-origin: bottom right;
    }
    .menu.in .opt {
      opacity: 1;
      transform: none;
    }
    .opt:active {
      background: var(--soft);
    }
    .opt-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--soft);
    }
    .opt-icon app-icon {
      width: 17px;
      height: 17px;
    }
    .opt-body {
      display: grid;
      line-height: 1.25;
    }
    .opt-body span {
      color: var(--muted);
      font-size: 0.75rem;
    }
    @media (prefers-reduced-motion: reduce) {
      .backdrop,
      .opt {
        transition: none;
      }
    }
  `,
})
export class WaMenu implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  readonly appt = input.required<Appointment>();
  /** Onde está o ícone tocado: o menu abre colado nele. */
  readonly from = input.required<DOMRect>();
  readonly closed = output<void>();
  /** Marcou confirmação/lembrete como enviado: devolve o agendamento atualizado. */
  readonly marked = output<Appointment>();

  protected shown = signal(false);
  private settings = signal<Settings | null>(null);

  /** Ícone na metade de baixo da tela: as opções sobem em vez de descer. */
  protected up = computed(() => this.from().top > window.innerHeight / 2);
  protected right = computed(() => Math.max(12, window.innerWidth - this.from().right));
  protected bottom = computed(() => window.innerHeight - this.from().top + 10);

  protected options = computed(() => {
    const a = this.appt();
    const note = (at: string | null | undefined, idle: string) => (at ? `✓ Enviado ${sentLabel(at)}` : idle);
    const list: { kind: WaKind | 'chat'; label: string; icon: 'bell' | 'calendar-check' | 'chat'; note: string }[] = [];
    if (a.status === 'booked') {
      list.push(
        { kind: 'reminder', label: 'Lembrete', icon: 'bell', note: note(a.waReminderAt, 'Lembrete do dia') },
        { kind: 'confirm', label: 'Confirmação', icon: 'calendar-check', note: note(a.waConfirmAt, 'Confirma o horário') },
      );
    }
    list.push({ kind: 'chat', label: 'Enviar mensagem', icon: 'chat', note: 'Conversa em branco' });
    return list;
  });

  constructor() {
    document.documentElement.style.overflow = 'hidden';
    inject(DestroyRef).onDestroy(() => (document.documentElement.style.overflow = ''));
  }

  ngOnInit() {
    // Modelos das mensagens (editados em Ajustes).
    this.api.settings().then((s) => this.settings.set(s), () => {});
    requestAnimationFrame(() => requestAnimationFrame(() => this.shown.set(true)));
  }

  protected pick(kind: WaKind | 'chat') {
    const a = this.appt();
    const link = kind === 'chat' ? whatsappLink(a.client.phone) : waSendLink(a.client.phone, waMessage(kind, a, this.settings()));
    // Abre na hora do toque (senão o navegador bloqueia a janela).
    if (link) window.open(link, '_blank', 'noopener');
    if (kind !== 'chat') {
      this.api.markWhatsapp(a.id, kind).then((u) => this.marked.emit(u), (e) => this.toast.error(errorMessage(e)));
    }
    this.close();
  }

  protected close() {
    this.closed.emit();
  }
}
