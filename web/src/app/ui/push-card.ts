import { Component, computed, inject, input } from '@angular/core';
import { errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Push, PushNotReady } from '../core/push';
import { Toast } from '../core/toast';
import { Icon } from './icon';

/**
 * Ativar/desativar as notificações deste aparelho.
 * `invite`: convite depois de agendar; some se já está ativo ou se não dá para ativar aqui.
 */
@Component({
  selector: 'app-push-card',
  imports: [Icon],
  template: `
    @if (!hidden()) {
      <div class="card">
        <span class="icon"><app-icon name="bell" /></span>
        <div class="text">
          <strong>{{ invite() ? 'Quer um lembrete no celular?' : 'Notificações neste aparelho' }}</strong>
          <span class="muted small">{{ text() }}</span>
        </div>
        @if (push.state() === 'on') {
          <button type="button" class="btn ghost" [disabled]="push.busy()" (click)="toggle()">Desativar</button>
        } @else if (push.state() === 'off') {
          <button type="button" class="btn" [disabled]="push.busy()" (click)="toggle()">{{ push.busy() ? 'Ativando…' : 'Ativar' }}</button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      padding: 0.8rem;
    }
    .icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--soft);
    }
    .icon app-icon {
      width: 19px;
      height: 19px;
    }
    .text {
      display: grid;
      flex: 1;
      gap: 0.1rem;
      line-height: 1.35;
    }
    .btn {
      flex: none;
      min-height: 42px;
      padding: 0 1rem;
      font-size: 0.9rem;
    }
  `,
})
export class PushCard {
  protected push = inject(Push);
  private auth = inject(Auth);
  private toast = inject(Toast);
  readonly invite = input(false);

  protected hidden = computed(() => this.push.state() === 'loading' || (this.invite() && this.push.state() !== 'off'));
  protected text = computed(() => {
    const what = this.auth.isStaff()
      ? 'agendamentos novos, remarcados e cancelados, e comprovantes enviados'
      : 'lembrete do horário, mudanças feitas pelo salão e pagamento confirmado';
    switch (this.push.state()) {
      case 'on':
        return `Ativadas: ${what}.`;
      case 'blocked':
        return 'Estão bloqueadas. Para receber, libere as notificações deste app nos ajustes do aparelho ou do navegador.';
      case 'install':
        return 'No iPhone, só funcionam com o app instalado: no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Depois abra por lá e ative aqui.';
      case 'unsupported':
        return 'Este navegador não tem notificações.';
      default:
        return this.invite() ? 'Avisamos antes do horário, se o salão mudar algo e quando o pagamento for confirmado.' : `Desativadas. Ative para receber: ${what}.`;
    }
  });

  constructor() {
    this.push.refresh();
  }

  protected async toggle() {
    const on = this.push.state() === 'on';
    try {
      await (on ? this.push.disable() : this.push.enable());
      const now = this.push.state();
      if (now === 'on') this.toast.ok('Notificações ativadas');
      else if (on) this.toast.ok('Notificações desativadas');
      else if (now === 'blocked') this.toast.error('As notificações foram bloqueadas neste aparelho.');
    } catch (e) {
      this.toast.error(e instanceof PushNotReady ? 'O app ainda está se preparando. Tente de novo em instantes.' : errorMessage(e));
    }
  }
}
