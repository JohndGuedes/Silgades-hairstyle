import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';

const COOLDOWN = 60;

/** Confirma o e-mail com o código de 6 números enviado no cadastro. Sem isso, não dá para agendar. */
@Component({
  selector: 'app-confirm-email',
  imports: [FormsModule, Icon],
  template: `
    <div class="page narrow">
      <div class="badge"><app-icon name="mail" /></div>
      <h1>Confirme seu e-mail</h1>
      <p class="lead">
        Enviamos um código de 6 números para <strong>{{ auth.user()?.email }}</strong>.
        Com o e-mail confirmado, você recebe a confirmação e o lembrete dos seus horários.
      </p>

      <form (ngSubmit)="confirm()">
        <label class="field">
          <span>Código</span>
          <input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
            placeholder="000000" [ngModel]="code" (ngModelChange)="setCode($event)" />
        </label>
        @if (error()) {
          <p class="form-error" role="alert">{{ error() }}</p>
        }
        <button class="btn accent block big" type="submit" [disabled]="code.length !== 6 || busy()">
          {{ busy() ? 'Confirmando…' : 'Confirmar e-mail' }}
        </button>
      </form>

      <div class="more">
        <button class="btn ghost block" type="button" [disabled]="wait() > 0 || sending()" (click)="resend()">
          {{ wait() > 0 ? 'Reenviar código em ' + wait() + ' s' : sending() ? 'Enviando…' : 'Reenviar código' }}
        </button>
        <p class="muted small">
          Não chegou? Olhe também no Spam e em Promoções. O código vale por 30 minutos.
        </p>
        <button class="link" type="button" (click)="later()">Agora não</button>
      </div>
    </div>
  `,
  styles: `
    .narrow {
      max-width: 440px;
      margin-inline: auto;
      text-align: center;
    }
    .badge {
      display: grid;
      place-items: center;
      width: 72px;
      height: 72px;
      margin: 1.5rem auto 1rem;
      border-radius: 50%;
      background: var(--ink);
      color: var(--on-ink);
    }
    .badge app-icon {
      width: 30px;
      height: 30px;
    }
    h1 {
      margin: 0 0 0.5rem;
    }
    .lead {
      margin: 0 0 1.5rem;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    form {
      display: grid;
      gap: 0.85rem;
      text-align: left;
    }
    .code {
      font-size: 1.6rem;
      font-weight: 800;
      letter-spacing: 0.5em;
      text-align: center;
    }
    .form-error {
      margin: 0;
      color: var(--danger);
      font-size: 0.9rem;
      font-weight: 600;
    }
    .more {
      display: grid;
      gap: 0.6rem;
      margin-top: 1.25rem;
    }
    .more p {
      margin: 0;
    }
    .link {
      justify-self: center;
      padding: 0.5rem;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: 700;
      text-decoration: underline;
      cursor: pointer;
    }
  `,
})
export class ConfirmEmail {
  protected auth = inject(Auth);
  private api = inject(Api);
  private toast = inject(Toast);
  private router = inject(Router);

  protected code = '';
  protected busy = signal(false);
  protected sending = signal(false);
  protected error = signal('');
  /** Segundos até poder reenviar (o código acabou de ser enviado no cadastro). */
  protected wait = signal(COOLDOWN);

  constructor() {
    if (this.auth.user()?.emailVerified !== false) {
      this.router.navigateByUrl('/inicio', { replaceUrl: true });
    }
    const timer = setInterval(() => this.wait.update((s) => Math.max(0, s - 1)), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected setCode(v: string) {
    this.code = v.replace(/\D/g, '').slice(0, 6);
    this.error.set('');
    if (this.code.length === 6) this.confirm();
  }

  protected async confirm() {
    if (this.code.length !== 6 || this.busy()) return;
    this.busy.set(true);
    try {
      this.auth.setUser(await this.api.verifyEmail(this.code));
      this.toast.ok('E-mail confirmado! Agora é só agendar.');
      this.router.navigateByUrl('/inicio', { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend() {
    this.sending.set(true);
    try {
      await this.api.resendVerification();
      this.toast.ok('Enviamos um novo código');
      this.wait.set(COOLDOWN);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.sending.set(false);
    }
  }

  protected later() {
    this.router.navigateByUrl('/inicio');
  }
}
