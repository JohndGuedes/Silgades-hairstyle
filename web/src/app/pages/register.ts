import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { GoogleButton } from './google-button';
import { Icon } from '../ui/icon';
import { Logo } from '../ui/logo';

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink, GoogleButton, Icon, Logo],
  styleUrl: './auth-layout.scss',
  template: `
    <div class="top">
      <a class="icon-btn" routerLink="/bem-vindo" aria-label="Voltar"><app-icon name="chevron-left" /></a>
      <app-logo />
      <span style="width: 42px"></span>
    </div>
    <div class="box">
      <div class="hero">
        <h1 class="display">Crie sua conta</h1>
        <p>Leva menos de um minuto.</p>
      </div>

      <div>
        <form (ngSubmit)="submit()" #f="ngForm">
          <label class="field">
            <span>Nome</span>
            <input name="name" autocomplete="name" required minlength="2" [(ngModel)]="form.name" />
          </label>
          <label class="field">
            <span>E-mail</span>
            <input name="email" type="email" autocomplete="email" required [(ngModel)]="form.email" />
          </label>
          <label class="field">
            <span>WhatsApp <span class="muted small">(opcional)</span></span>
            <input name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="(11) 99999-9999"
              [(ngModel)]="form.phone" />
          </label>
          <label class="field">
            <span>Senha</span>
            <input name="password" type="password" autocomplete="new-password" required minlength="6"
              [(ngModel)]="form.password" />
            <span class="muted small" style="font-weight: 400">Mínimo de 6 caracteres</span>
          </label>
          @if (error()) {
            <div class="error-box" role="alert">{{ error() }}</div>
          }
          <button class="btn block" type="submit" [disabled]="loading() || f.invalid">
            {{ loading() ? 'Criando…' : 'Criar conta' }}
          </button>
        </form>
        <app-google-button (credential)="google($event)" />
      </div>

      <p class="foot">Já tem conta? <a routerLink="/entrar">Entrar</a></p>
    </div>
  `,
})
export class Register {
  private auth = inject(Auth);
  private router = inject(Router);
  protected form = { name: '', email: '', phone: '', password: '' };
  protected loading = signal(false);
  protected error = signal('');

  protected submit() {
    this.run(() => this.auth.register({ ...this.form, phone: this.form.phone || undefined }));
  }
  protected google(credential: string) {
    this.run(() => this.auth.loginGoogle(credential));
  }

  private async run(fn: () => Promise<void>) {
    this.loading.set(true);
    this.error.set('');
    try {
      await fn();
      this.router.navigateByUrl(this.auth.homeUrl());
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
