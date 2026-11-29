import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { GoogleButton } from './google-button';
import { Icon } from '../ui/icon';
import { Logo } from '../ui/logo';

@Component({
  selector: 'app-login',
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
        <h1 class="display">Que bom te ver de novo</h1>
        <p>Entre para marcar ou acompanhar seus horários.</p>
      </div>

      <div>
        <form (ngSubmit)="submit()" #f="ngForm">
          <label class="field">
            <span>E-mail</span>
            <input name="email" type="email" autocomplete="email" required [(ngModel)]="email" />
          </label>
          <label class="field">
            <span>Senha</span>
            <input name="password" type="password" autocomplete="current-password" required [(ngModel)]="password" />
          </label>
          @if (error()) {
            <div class="error-box" role="alert">{{ error() }}</div>
          }
          <button class="btn block" type="submit" [disabled]="loading() || f.invalid">
            {{ loading() ? 'Entrando…' : 'Entrar' }}
          </button>
        </form>
        <app-google-button (credential)="google($event)" />
      </div>

      <p class="foot">Ainda não tem conta? <a routerLink="/cadastro">Cadastre-se</a></p>
    </div>
  `,
})
export class Login {
  private auth = inject(Auth);
  private router = inject(Router);
  protected email = '';
  protected password = '';
  protected loading = signal(false);
  protected error = signal('');

  protected submit() {
    this.run(() => this.auth.login(this.email, this.password));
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
