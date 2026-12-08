import { Component, ElementRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Catalog } from '../core/catalog';
import { formatMoney } from '../core/format';
import { Appointment, PixCharge } from '../core/models';
import { Toast } from '../core/toast';
import { Icon } from './icon';
import { PayChoice, PayMethod } from './pay-choice';
import { Receipt } from './receipt';

/**
 * Pagamento de um agendamento, para a cliente: Pix agora (QR code e copia e cola) ou no salão.
 * O Pix cai direto na conta do salão. A cliente anexa o comprovante, o servidor confere o que está
 * escrito nele, e a dona confirma o recebimento.
 */
@Component({
  selector: 'app-payment',
  imports: [Icon, PayChoice, Receipt],
  template: `
    @let a = appt();
    <h2>Pagamento</h2>
    @if (a.paidAt) {
      <div class="state ok"><app-icon name="check-circle" /> <span>Pagamento confirmado pelo salão</span></div>
    } @else if (!pix()) {
      <div class="state"><app-icon name="pin" /> <span>No salão, no dia do atendimento</span></div>
    } @else if (a.receipt; as r) {
      <div class="state" [class.bad]="r.verdict === 'alert'">
        <app-icon [name]="r.verdict === 'alert' ? 'info' : 'clock'" />
        <span>{{ resultText[r.verdict] }}</span>
      </div>
      <app-receipt [appt]="a" />
      <button type="button" class="btn block" [class.ghost]="r.verdict !== 'alert'" [disabled]="busy()" (click)="file.click()">
        {{ sending() ? 'Analisando o comprovante…' : 'Enviar outro comprovante' }}
      </button>
    } @else {
      <app-pay-choice [value]="view()" [disabled]="busy()" (pick)="choose($event)" />

      @if (view() === 'pix') {
        @if (charge(); as c) {
          <div class="pix">
            <p class="step"><strong>1. Faça o Pix</strong></p>
            <img [src]="c.qr" alt="QR code do Pix" width="180" height="180" />
            <strong class="amount">{{ money(c.amountCents) }}</strong>
            <p class="muted small">Copie o código e cole no app do seu banco, em <strong>Pix copia e cola</strong>, ou leia o QR code.</p>
            <button type="button" class="btn ghost block" (click)="copy(c.code)">
              {{ copied() ? 'Código copiado!' : 'Copiar código Pix' }}
            </button>
            <p class="step"><strong>2. Envie o comprovante</strong></p>
            <button type="button" class="btn block" [disabled]="busy()" (click)="file.click()">
              {{ sending() ? 'Analisando o comprovante…' : 'Anexar comprovante' }}
            </button>
            <p class="muted small">Print ou PDF do seu banco, até 10 MB.</p>
          </div>
        } @else if (error()) {
          <p class="muted small">{{ error() }}</p>
        } @else {
          <div class="spinner"></div>
        }
      }
    }
    <!-- Só JPG/PNG: assim o iPhone converte as fotos dele sozinho. -->
    <input #file type="file" hidden accept="image/jpeg,image/png,application/pdf" (change)="send(file)" />
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      margin: 0 0 0.5rem;
      font-size: 1rem;
    }
    .state {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.75rem;
      border-radius: 14px;
      background: var(--soft);
      font-size: 0.9rem;
      font-weight: 600;
    }
    .state + app-receipt {
      margin: 0.75rem 0;
    }
    .state.bad {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .step {
      justify-self: start;
    }
    .step:not(:first-child) {
      margin-top: 0.5rem;
    }
    .state.ok {
      background: var(--ok-soft);
      color: var(--ok);
    }
    .state app-icon {
      flex: none;
      width: 19px;
      height: 19px;
    }
    .pix {
      display: grid;
      justify-items: center;
      gap: 0.6rem;
      margin-top: 0.6rem;
      padding: 1rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      text-align: center;
    }
    .pix img {
      border-radius: 10px;
    }
    .pix p {
      margin: 0;
    }
    .amount {
      font-size: 1.3rem;
    }
  `,
})
export class Payment {
  private api = inject(Api);
  private toast = inject(Toast);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** A cliente acabou de tocar em "Pix agora": leva a tela até o QR code. */
  private reveal = false;

  readonly appt = input.required<Appointment>();
  readonly changed = output<Appointment>();

  protected money = formatMoney;
  private enabled = signal(false);
  protected view = signal<PayMethod | null>(null);
  protected charge = signal<PixCharge | null>(null);
  protected error = signal('');
  protected busy = signal(false);
  protected sending = signal(false);
  protected copied = signal(false);
  protected resultText = {
    ok: 'Comprovante enviado, e os dados conferem. Falta só o salão confirmar o recebimento.',
    review: 'Comprovante enviado. Não deu para ler tudo, então o salão vai conferir.',
    alert: 'Tem algo que não bate neste comprovante. Confira abaixo e, se precisar, envie outro.',
  };

  protected pix = () => this.enabled() && this.appt().priceCents > 0;

  constructor() {
    inject(Catalog).settings().then((s) => this.enabled.set(!!s.pixEnabled), () => {});
    // Abre na forma já escolhida; trocando de agendamento, recomeça.
    let id = '';
    effect(() => {
      const a = this.appt();
      const ready = this.pix();
      untracked(() => {
        if (a.id !== id) {
          id = a.id;
          this.charge.set(null);
          this.copied.set(false);
        }
        this.view.set(a.payMethod ?? null);
        if (ready && a.payMethod === 'pix' && !a.paidAt && !a.receipt) this.loadCharge();
      });
    });
  }

  protected async choose(method: PayMethod) {
    if (this.appt().payMethod === method && method === 'pix') return;
    this.reveal = method === 'pix';
    this.busy.set(true);
    try {
      this.changed.emit(await this.api.setPayment(this.appt().id, method));
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async send(el: HTMLInputElement) {
    const file = el.files?.[0];
    el.value = ''; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return this.toast.error('Arquivo grande demais (máximo 10 MB).');
    this.busy.set(true);
    this.sending.set(true);
    try {
      this.changed.emit(await this.api.sendReceipt(this.appt().id, file));
      setTimeout(() => this.host.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(false);
      this.sending.set(false);
    }
  }

  private async loadCharge() {
    if (this.charge()) return;
    const id = this.appt().id;
    this.error.set('');
    try {
      const c = await this.api.pixCharge(id);
      if (this.appt().id !== id) return;
      this.charge.set(c);
      if (this.reveal) setTimeout(() => this.host.querySelector('.pix')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      this.reveal = false;
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  protected async copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Sem HTTPS (teste pela rede local) ou sem permissão: jeito antigo.
      const t = document.createElement('textarea');
      t.value = code;
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      if (!ok) return this.toast.error('Não deu para copiar. Use o QR code.');
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 3000);
  }
}
