import { Component, input, output } from '@angular/core';

export type PayMethod = 'pix' | 'salon';

/** Escolha da forma de pagamento: Pix agora ou no salão. */
@Component({
  selector: 'app-pay-choice',
  host: { role: 'group', 'aria-label': 'Forma de pagamento' },
  template: `
    <button type="button" [class.on]="value() === 'pix'" [attr.aria-pressed]="value() === 'pix'" [disabled]="disabled()"
      (click)="pick.emit('pix')">
      <strong>Pix agora</strong><span>QR code ou copia e cola</span>
    </button>
    <button type="button" [class.on]="value() === 'salon'" [attr.aria-pressed]="value() === 'salon'" [disabled]="disabled()"
      (click)="pick.emit('salon')">
      <strong>No salão</strong><span>No dia do atendimento</span>
    </button>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
    }
    button {
      display: grid;
      gap: 0.1rem;
      padding: 0.75rem;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    button.on {
      border-color: var(--ink);
    }
    span {
      color: var(--muted);
      font-size: 0.78rem;
    }
  `,
})
export class PayChoice {
  readonly value = input<PayMethod | null>(null);
  readonly disabled = input(false);
  readonly pick = output<PayMethod>();
}
