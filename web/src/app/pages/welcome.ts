import { Component, DestroyRef, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Api, errorMessage } from '../core/api';
import { Auth, LoginMethod, lastEmail, lastLoginMethod } from '../core/auth';
import { Toast } from '../core/toast';
import { maskPhone, nameError, passwordChecks, passwordError, phoneError } from '../core/validation';
import { Catalog } from '../core/catalog';
import { loadGis } from '../core/google';
import { Icon } from '../ui/icon';
import { WelcomeStep, welcomeStep } from './welcome-steps';

declare const google: any;
declare const AppleID: any;

let appleScript: Promise<void> | null = null;
function loadAppleJs(): Promise<void> {
  appleScript ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/pt_BR/appleid.auth.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      appleScript = null;
      reject(new Error('Falha ao carregar o login da Apple'));
    };
    document.head.appendChild(s);
  });
  return appleScript;
}

/**
 * Abertura, login e cadastro numa tela só, sobre a foto de fundo.
 *
 *   /bem-vindo     → Apple, Google ou e-mail (a última usada ganha o selo "Último login")
 *   /entrar        → campo de e-mail (já vem preenchido com o último usado)
 *   /entrar/senha  → e-mail já tem conta: pede a senha
 *   /cadastro      → e-mail novo: nome, WhatsApp e senha
 *
 * Os passos trocam no lugar, com animação, e o "voltar" do celular volta um passo.
 */
@Component({
  selector: 'app-welcome',
  imports: [RouterLink, FormsModule, Icon],
  host: {
    '[class.kb]': 'keyboard()',
    '[style.--vv-h.px]': 'viewport()?.height',
    '[style.--vv-top.px]': 'viewport()?.top',
  },
  template: `
    <div class="spacer"></div>

    <h1 class="display name">{{ name() }}</h1>

    <div class="steps">
    @switch (step()) {
    @case ('choose') {
    <div class="actions step" animate.enter="step-in" animate.leave="step-out">
      <!-- Apple só aparece quando o login com Apple está configurado na API (APPLE_CLIENT_ID). -->
      @if (appleClientId()) {
        <div class="entry">
          <button class="btn block sso apple" type="button" [disabled]="busy()" (click)="apple()">
            <svg class="logo" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
            </svg>
            Continuar com Apple
          </button>
          @if (last() === 'apple') { <span class="last">Último login</span> }
        </div>
      }

      <div class="entry">
        <button class="btn ghost block sso" type="button" [disabled]="busy()" (click)="googleFallback()">
          <!-- Cores oficiais do logo do Google (exigidas pela marca, fora da paleta do app). -->
          <svg class="logo" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continuar com Google
        </button>
        <!-- O botão real do Google fica invisível por cima do nosso: é ele que recebe o toque. -->
        <div #gis class="gis" [class.ready]="googleReady() && !busy()"></div>
        @if (last() === 'google') { <span class="last">Último login</span> }
      </div>

      <div class="entry">
        <a class="email" routerLink="/entrar">
          Continuar com e-mail
          @if (last() === 'email') { <span class="last inline">Último login</span> }
        </a>
      </div>

      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }

      <p class="legal">
        <a routerLink="/termos">Termos de uso</a> · <a routerLink="/privacidade">Privacidade</a>
      </p>
    </div>
    }

    @case ('email') {
    <form class="actions step" animate.enter="step-in" animate.leave="step-out" (ngSubmit)="checkEmail()">
      <label class="field">
        <span>E-mail</span>
        <span class="with-go">
          <input #first name="email" type="email" autocomplete="email" inputmode="email" enterkeyhint="go" required
            placeholder="seu@email.com" [(ngModel)]="email" />
          <button class="go" type="submit" aria-label="Continuar" [class.busy]="busy()"
            [disabled]="busy() || !email.trim()">
            <app-icon name="arrow-right" />
          </button>
        </span>
      </label>
      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      <a class="email" routerLink="/bem-vindo">Outras formas de entrar</a>
    </form>
    }

    @case ('password') {
    <form class="actions step" animate.enter="step-in" animate.leave="step-out" (ngSubmit)="login()">
      <div class="who">
        <span class="who-email">{{ email }}</span>
        <a routerLink="/entrar">Trocar</a>
      </div>
      <!-- Para o gerenciador de senhas saber de qual conta é a senha. -->
      <input class="sr-only" name="username" type="email" autocomplete="username" [value]="email" readonly tabindex="-1" />
      <label class="field">
        <span>Senha</span>
        <span class="with-go">
          <span class="pw">
            <input #first name="password" [type]="showPassword() ? 'text' : 'password'" autocomplete="current-password"
              enterkeyhint="go" required [(ngModel)]="password" />
            <button class="eye" type="button" [attr.aria-label]="showPassword() ? 'Ocultar senha' : 'Mostrar senha'"
              [attr.aria-pressed]="showPassword()" (pointerdown)="$event.preventDefault()"
              (click)="showPassword.update((v) => !v)">
              <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" />
            </button>
          </span>
          <button class="go" type="submit" aria-label="Entrar" [class.busy]="busy()" [disabled]="busy() || !password">
            <app-icon name="arrow-right" />
          </button>
        </span>
      </label>
      <label class="remember">
        <input type="checkbox" name="remember" [(ngModel)]="remember" />
        Manter conectado
      </label>
      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      @if (wrongPassword()) {
        <button class="email back" type="button" [disabled]="busy()" (click)="forgot()">Esqueci a senha</button>
      }
    </form>
    }

    @case ('reset') {
    <!-- Esqueci a senha: código do e-mail → senha nova (mesmo campo, o teclado não fecha). -->
    <form class="actions step" animate.enter="step-in" animate.leave="step-out" (ngSubmit)="resetNext()">
      <div class="who">
        <span class="who-email">{{ email }}</span>
        <a routerLink="/entrar">Trocar</a>
      </div>
      <input class="sr-only" name="username" type="email" autocomplete="username" [value]="email" readonly tabindex="-1" />
      <label class="field">
        <span>
          @if (resetStep() === 'code') { Digite o código de 6 números que enviamos para o seu e-mail }
          @else { Crie uma nova senha }
        </span>
        <span class="with-go">
          <span class="pw">
            <input #first [ngModelOptions]="{ standalone: true }" [class.code]="resetStep() === 'code'"
              [type]="resetStep() === 'code' ? 'text' : showPassword() ? 'text' : 'password'"
              [attr.inputmode]="resetStep() === 'code' ? 'numeric' : null"
              [attr.autocomplete]="resetStep() === 'code' ? 'one-time-code' : 'new-password'"
              [attr.maxlength]="resetStep() === 'code' ? 6 : 64"
              [attr.enterkeyhint]="resetStep() === 'code' ? 'next' : 'go'"
              [placeholder]="resetStep() === 'code' ? '000000' : ''"
              [ngModel]="resetStep() === 'code' ? resetCode : newPassword" (ngModelChange)="setResetValue($event)" />
            @if (resetStep() === 'password') {
              <button class="eye" type="button" [attr.aria-label]="showPassword() ? 'Ocultar senha' : 'Mostrar senha'"
                [attr.aria-pressed]="showPassword()" (pointerdown)="$event.preventDefault()"
                (click)="showPassword.update((v) => !v)">
                <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" />
              </button>
            }
          </span>
          <button class="go" type="submit" [class.busy]="busy()" (pointerdown)="$event.preventDefault()"
            [attr.aria-label]="resetStep() === 'code' ? 'Confirmar código' : 'Salvar senha e entrar'"
            [disabled]="!resetReady()">
            <app-icon name="arrow-right" />
          </button>
        </span>
      </label>
      @if (resetStep() === 'password') {
        <div class="rules" aria-live="polite">
          <span [class.ok]="checks(newPassword).length"><app-icon name="check" /> 8 ou mais caracteres</span>
          <span [class.ok]="checks(newPassword).mix"><app-icon name="check" /> letras e números</span>
        </div>
        <label class="remember">
          <input type="checkbox" name="remember" [(ngModel)]="remember" />
          Manter conectado
        </label>
      }
      @if (fieldError()) {
        <p class="field-error" role="alert">{{ fieldError() }}</p>
      }
      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      @if (resetStep() === 'code') {
        <button class="email back" type="button" [disabled]="busy() || resendIn() > 0" (click)="sendCode(true)">
          {{ resendIn() > 0 ? 'Reenviar código em ' + resendIn() + 's' : 'Reenviar código' }}
        </button>
      } @else {
        <button class="email back" type="button" (click)="resetStep.set('code')">Voltar</button>
      }
    </form>
    }

    @case ('register') {
    <!-- Cadastro em passos curtos (um campo por vez): cabe acima do teclado. -->
    <form class="actions step" animate.enter="step-in" animate.leave="step-out" (ngSubmit)="regNext()">
      <div class="who">
        <span class="who-email">{{ email }}</span>
        <a routerLink="/entrar">Trocar</a>
      </div>
      <input class="sr-only" name="username" type="email" autocomplete="username" [value]="email" readonly tabindex="-1" />

      <!--
        Um campo só, que muda de papel (nome → WhatsApp → senha). Como é o MESMO campo,
        o teclado do iPhone continua aberto entre os passos.
      -->
      <label class="field">
        <span>
          @switch (regStep()) {
            @case ('name') { Primeira vez por aqui? Como podemos te chamar? }
            @case ('phone') { WhatsApp <span class="opt">(opcional)</span> }
            @case ('password') { Crie uma senha }
          }
        </span>
        <span class="with-go">
          <span class="pw">
            <input #first [ngModelOptions]="{ standalone: true }"
              [type]="regStep() === 'password' ? (showPassword() ? 'text' : 'password') : regStep() === 'phone' ? 'tel' : 'text'"
              [attr.autocomplete]="regStep() === 'name' ? 'name' : regStep() === 'phone' ? 'tel' : 'new-password'"
              [attr.inputmode]="regStep() === 'phone' ? 'tel' : null"
              [attr.enterkeyhint]="regStep() === 'password' ? 'go' : 'next'"
              [placeholder]="regStep() === 'name' ? 'Seu nome' : regStep() === 'phone' ? '(11) 99999-9999' : ''"
              [ngModel]="regValue()" (ngModelChange)="setRegValue($event)" />
            @if (regStep() === 'password') {
              <button class="eye" type="button" [attr.aria-label]="showPassword() ? 'Ocultar senha' : 'Mostrar senha'"
                [attr.aria-pressed]="showPassword()" (pointerdown)="$event.preventDefault()"
                (click)="showPassword.update((v) => !v)">
                <app-icon [name]="showPassword() ? 'eye-off' : 'eye'" />
              </button>
            }
          </span>
          <!-- pointerdown sem foco: tocar na seta não fecha o teclado. -->
          <button class="go" type="submit" [class.busy]="busy()" (pointerdown)="$event.preventDefault()"
            [attr.aria-label]="regStep() === 'password' ? 'Criar conta' : 'Próximo'" [disabled]="!regReady()">
            <app-icon name="arrow-right" />
          </button>
        </span>
      </label>
      @if (regStep() === 'password') {
        <div class="rules" aria-live="polite">
          <span [class.ok]="checks(form.password).length"><app-icon name="check" /> 8 ou mais caracteres</span>
          <span [class.ok]="checks(form.password).mix"><app-icon name="check" /> letras e números</span>
        </div>
        <label class="remember">
          <input type="checkbox" name="remember" [(ngModel)]="remember" />
          Manter conectado
        </label>
      }

      @if (fieldError()) {
        <p class="field-error" role="alert">{{ fieldError() }}</p>
      }
      @if (error()) {
        <div class="error-box" role="alert">{{ error() }}</div>
      }
      @if (regStep() !== 'name') {
        <button class="email back" type="button" (click)="regBack()">Voltar</button>
      }
    </form>
    }
    }
    </div>
  `,
  styles: `
    /*
     * A tela ocupa só a parte VISÍVEL (acima do teclado): com o teclado aberto,
     * os campos sobem junto em vez de ficarem escondidos atrás dele.
     */
    :host {
      position: fixed;
      top: var(--vv-top, 0px);
      left: 0;
      z-index: 1;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: var(--vv-h, 100dvh);
      overflow-y: auto;
      overscroll-behavior: contain;
      /* Embaixo sobra um respiro (~14% da tela): o bloco fica mais para cima, como na referência. */
      padding: calc(env(safe-area-inset-top, 0px) + 1rem) 1.5rem calc(env(safe-area-inset-bottom, 0px) + 14dvh);
      transition: padding-bottom 0.2s ease;
    }
    /* Teclado aberto: sem o respiro de baixo, o campo fica logo acima do teclado. */
    :host(.kb) {
      padding-bottom: 1rem;
    }
    /* Foto de fundo fixa na tela inteira: não pula nem encolhe quando o teclado abre. */
    :host::before {
      content: '';
      position: fixed;
      top: 0;
      left: 0;
      z-index: -1;
      width: 100%;
      height: 100lvh;
      background: url('/images/bem-vindo.jpg') center top / cover no-repeat, var(--bg);
    }
    /*
     * Degradê Pearl: medido pela parte VISÍVEL da tela (não pela foto). Quando o teclado
     * abre, ele sobe junto com os campos, então o texto nunca fica sobre o cabelo escuro.
     * A camada desce até o fim da tela: atrás do teclado (que no iPhone é translúcido)
     * fica só Pearl, sem a foto aparecendo por baixo.
     */
    :host::after {
      content: '';
      position: fixed;
      top: var(--vv-top, 0px);
      left: 0;
      z-index: -1;
      width: 100%;
      height: calc(100lvh + 200px);
      background: linear-gradient(
        to bottom,
        transparent calc(var(--vv-h, 100dvh) * var(--fade-from)),
        var(--bg) calc(var(--vv-h, 100dvh) * var(--fade-to))
      );
      transition: --fade-from 0.25s ease, --fade-to 0.25s ease;
      pointer-events: none;
    }
    :host {
      --fade-from: 0.55;
      --fade-to: 0.92;
    }
    /* Teclado aberto: o Pearl começa bem mais alto (quase a área visível toda). */
    :host(.kb) {
      --fade-from: 0;
      --fade-to: 0.38;
    }
    /* Campo de e-mail com o botão quadrado de entrar ao lado. */
    .with-go {
      display: flex;
      gap: 0.5rem;
    }
    .with-go input {
      flex: 1;
      min-width: 0;
    }
    .go {
      display: grid;
      place-items: center;
      flex: none;
      width: 48px;
      height: 48px;
      padding: 0;
      border: 0;
      border-radius: 14px;
      background: var(--accent);
      color: #fff;
      cursor: pointer;
      transition: background 0.15s, opacity 0.15s;
    }
    /* Campo de senha com o olhinho na ponta. */
    .pw {
      position: relative;
      display: block;
      flex: 1;
      min-width: 0;
    }
    .pw input {
      padding-right: 3rem;
    }
    .eye {
      position: absolute;
      top: 50%;
      right: 4px;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      transform: translateY(-50%);
      cursor: pointer;
    }
    .eye app-icon {
      width: 19px;
      height: 19px;
    }
    .go:hover {
      background: var(--accent-hover);
    }
    .go:disabled {
      background: var(--sand);
      cursor: default;
    }
    .go.busy {
      opacity: 0.6;
    }
    .go app-icon {
      width: 18px;
      height: 18px;
    }
    .spacer {
      flex: 1;
    }
    .name,
    .steps {
      width: 100%;
      max-width: 320px;
      margin-inline: auto;
    }
    .name {
      margin-top: 0;
      margin-bottom: 1rem;
      font-size: 2rem;
      text-align: center;
      transition: font-size 0.2s ease, margin 0.2s ease;
    }
    /* Teclado aberto: nome menor, para sobrar espaço aos campos. */
    :host(.kb) .name {
      margin-bottom: 0.5rem;
      font-size: 1.5rem;
    }
    .back {
      border: 0;
      background: none;
      font: inherit;
      cursor: pointer;
    }
    /* Os passos ocupam a mesma célula: um sai enquanto o outro entra, sem pulo. */
    .steps {
      display: grid;
      align-items: end;
    }
    .step {
      grid-area: 1 / 1;
    }
    .actions {
      display: grid;
      gap: 0.6rem;
      margin: 0;
    }
    .step-in {
      animation: step-in 0.32s cubic-bezier(0.2, 0.9, 0.25, 1) both;
    }
    .step-out {
      animation: step-out 0.2s ease both;
      pointer-events: none;
    }
    @keyframes step-in {
      from {
        opacity: 0;
        transform: translateY(14px);
      }
    }
    @keyframes step-out {
      to {
        opacity: 0;
        transform: translateY(-10px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .step-in,
      .step-out {
        animation-duration: 0.01s;
      }
    }
    .field {
      margin: 0;
    }
    /* Requisitos da senha: ficam escuros com ✓ quando cumpridos. */
    .rules {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 0.9rem;
      margin-top: -0.15rem;
      color: var(--muted);
      font-size: 0.8rem;
    }
    .rules span {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
    .rules app-icon {
      width: 14px;
      height: 14px;
      opacity: 0.35;
    }
    .rules .ok {
      color: var(--text);
      font-weight: 700;
    }
    .rules .ok app-icon {
      opacity: 1;
    }
    .field-error {
      margin: -0.15rem 0 0;
      color: var(--danger);
      font-size: 0.85rem;
      font-weight: 600;
    }
    /* Código de 6 dígitos: números espaçados. */
    input.code {
      font-weight: 700;
      letter-spacing: 0.45em;
    }
    .back:disabled {
      color: var(--muted);
      cursor: default;
    }
    .remember {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.1rem 0.2rem;
      font-size: 0.9rem;
      cursor: pointer;
    }
    .remember input {
      margin: 0;
    }
    .opt {
      color: var(--muted);
      font-weight: 400;
    }
    .hint {
      margin: 0;
      color: var(--muted);
      font-size: 0.9rem;
      text-align: center;
    }
    /* E-mail escolhido, com atalho para trocar. */
    .who {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.6rem;
      font-size: 0.9rem;
    }
    .who-email {
      min-width: 0;
      overflow: hidden;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .who a {
      flex: none;
      color: var(--accent-text);
      font-weight: 700;
      text-decoration: none;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .entry {
      position: relative;
    }
    .sso {
      position: relative;
      gap: 0.5rem;
      min-height: 44px;
      padding: 0 1rem;
      font-size: 0.92rem;
    }
    .logo {
      width: 17px;
      height: 17px;
      flex: none;
    }
    .legal {
      justify-self: center;
      margin: 0.25rem 0 0;
      color: var(--muted);
      font-size: 0.78rem;
    }
    .legal a {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .apple .logo {
      margin-top: -3px;
    }
    .gis {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      border-radius: 999px;
      opacity: 0.01;
      pointer-events: none;
    }
    .gis.ready {
      pointer-events: auto;
    }
    /* Selo da última forma de entrar, encostado no canto de baixo do botão. */
    .last {
      position: absolute;
      bottom: -0.5rem;
      right: 0.6rem;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.1rem 0.5rem;
      border: 2px solid var(--bg);
      border-radius: 999px;
      background: var(--ink);
      color: var(--on-ink);
      font-size: 0.62rem;
      font-weight: 700;
      pointer-events: none;
    }
    .last::before {
      content: '';
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--accent);
    }
    .error-box {
      margin: 0;
    }
    /* E-mail: só o texto, sem fundo nem borda. */
    .last.inline {
      position: static;
      border: 0;
    }
    .email {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      margin-top: 0.15rem;
      padding: 0.55rem 0;
      font-size: 0.92rem;
      color: var(--text);
      font-weight: 700;
      text-align: center;
      text-decoration: none;
    }
  `,
})
export class Welcome {
  private auth = inject(Auth);
  private router = inject(Router);
  private api = inject(Api);
  private gis = viewChild<ElementRef<HTMLElement>>('gis');
  private first = viewChild<ElementRef<HTMLInputElement>>('first');

  /** Passo atual, pelo endereço. */
  protected step = toSignal(
    inject(ActivatedRoute).url.pipe(map((segs) => welcomeStep(segs.map((s) => s.path).join('/')))),
    { initialValue: 'choose' as WelcomeStep },
  );
  protected email = lastEmail();
  protected password = '';
  /** Área visível da tela (encolhe quando o teclado abre). */
  protected viewport = signal<{ height: number; top: number } | null>(null);
  protected keyboard = signal(false);
  private toast = inject(Toast);
  /** Erro do campo atual (cadastro / esqueci a senha), mostrado logo abaixo dele. */
  protected fieldError = signal('');
  /** Errou a senha: aparece o "Esqueci a senha". */
  protected wrongPassword = signal(false);
  /** Esqueci a senha: código do e-mail → senha nova. */
  protected resetStep = signal<'code' | 'password'>('code');
  protected resetCode = '';
  protected newPassword = '';
  /** Segundos até poder pedir outro código. */
  protected resendIn = signal(0);
  private resendTimer: ReturnType<typeof setInterval> | undefined;
  protected checks = passwordChecks;
  /** Passo dentro do cadastro (um campo por vez). */
  protected regStep = signal<'name' | 'phone' | 'password'>('name');
  /** Olhinho: mostra a senha digitada. */
  protected showPassword = signal(false);
  /** "Manter conectado" (marcado por padrão). */
  protected remember = true;
  protected form = { name: '', phone: '', password: '' };

  protected name = signal('Sil Guedes');
  protected last = signal<LoginMethod | null>(lastLoginMethod());
  protected busy = signal(false);
  protected error = signal('');
  protected googleReady = signal(false);
  protected appleClientId = signal<string | null>(null);
  private googleClientId: string | null = null;
  /** E-mail já conferido no servidor (senha/cadastro só abrem depois disso). */
  private checked = signal<string | null>(null);
  private gisLoaded = signal(false);

  constructor() {
    // iPhone: o teclado não encolhe a página, só a área visível (visualViewport).
    // Acompanha essa área para a tela caber acima do teclado.
    const vv = window.visualViewport;
    if (vv) {
      const sync = () => {
        this.viewport.set({ height: vv.height, top: vv.offsetTop });
        this.keyboard.set(window.innerHeight - vv.height > 120 || document.documentElement.clientHeight - vv.height > 120);
      };
      sync();
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
      inject(DestroyRef).onDestroy(() => {
        clearInterval(this.resendTimer);
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      });
    }

    // Ao trocar de passo: limpa o erro e põe o foco no primeiro campo.
    // Senha/cadastro sem e-mail conferido (ex.: abriu o link direto) voltam para o e-mail.
    effect(() => {
      const step = this.step();
      this.error.set('');
      if ((step === 'password' || step === 'register' || step === 'reset') && this.checked() === null) {
        this.router.navigateByUrl('/entrar', { replaceUrl: true });
        return;
      }
      const el = this.first()?.nativeElement;
      if (el) setTimeout(() => el.focus(), 60);
    });

    // O botão do Google some junto com o passo "choose": desenha de novo quando ele volta.
    effect(() => {
      const el = this.gis()?.nativeElement;
      if (el && this.gisLoaded()) this.renderGoogle(el);
    });

    inject(Catalog)
      .settings()
      .then((s) => s.salonName && this.name.set(s.salonName))
      .catch(() => {});

    this.api
      .authConfig()
      .then(({ googleClientId, appleClientId }) => {
        this.appleClientId.set(appleClientId);
        this.googleClientId = googleClientId;
        if (googleClientId) this.setupGoogle(googleClientId);
      })
      .catch(() => {});
  }

  private async setupGoogle(clientId: string) {
    try {
      await loadGis();
    } catch {
      return;
    }
    google.accounts.id.initialize({
      client_id: clientId,
      callback: (r: { credential: string }) => this.run(() => this.auth.loginGoogle(r.credential)),
    });
    this.gisLoaded.set(true);
  }

  private renderGoogle(el: HTMLElement) {
    el.replaceChildren();
    google.accounts.id.renderButton(el, {
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      locale: 'pt-BR',
      width: Math.min(el.clientWidth || 320, 400),
    });
    this.googleReady.set(true);
  }

  /** Passo 1 do e-mail: já tem conta? Vai para a senha; senão, para o cadastro. */
  protected async checkEmail() {
    const email = this.email.trim().toLowerCase();
    if (!email) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await this.api.checkEmail(email);
      this.email = email;
      if (r.exists && !r.hasPassword) {
        const via = r.providers.includes('apple') ? 'Apple' : 'Google';
        this.error.set(`Essa conta entra com ${via}. Volte e toque em "Continuar com ${via}".`);
        return;
      }
      this.checked.set(email);
      this.password = '';
      this.wrongPassword.set(false);
      this.fieldError.set('');
      this.regStep.set('name');
      this.router.navigateByUrl(r.exists ? '/entrar/senha' : '/cadastro');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async login() {
    await this.run(() => this.auth.login(this.email, this.password, this.remember));
    // Continua na tela = não entrou (senha errada): oferece o "Esqueci a senha".
    if (this.error()) this.wrongPassword.set(true);
  }

  /** "Esqueci a senha": manda o código e abre o passo do código. */
  protected async forgot() {
    this.resetStep.set('code');
    this.resetCode = '';
    this.newPassword = '';
    this.fieldError.set('');
    if (await this.sendCode()) this.router.navigateByUrl('/entrar/esqueci');
  }

  protected async sendCode(resend = false): Promise<boolean> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.forgotPassword(this.email);
      if (resend) this.toast.ok('Enviamos um novo código');
      this.startResendTimer();
      return true;
    } catch (err) {
      this.error.set(errorMessage(err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private startResendTimer() {
    clearInterval(this.resendTimer);
    this.resendIn.set(60);
    this.resendTimer = setInterval(() => {
      this.resendIn.update((s) => Math.max(0, s - 1));
      if (this.resendIn() === 0) clearInterval(this.resendTimer);
    }, 1000);
  }

  protected setResetValue(v: string) {
    this.fieldError.set('');
    if (this.resetStep() === 'code') {
      this.resetCode = v.replace(/\D/g, '').slice(0, 6);
      const el = this.first()?.nativeElement;
      if (el && el.value !== this.resetCode) el.value = this.resetCode;
    } else {
      this.newPassword = v;
    }
  }

  protected resetReady() {
    if (this.busy()) return false;
    if (this.resetStep() === 'code') return this.resetCode.length === 6;
    const c = passwordChecks(this.newPassword);
    return c.length && c.mix;
  }

  protected async resetNext() {
    if (!this.resetReady()) return;
    if (this.resetStep() === 'code') {
      this.busy.set(true);
      try {
        await this.api.verifyResetCode(this.email, this.resetCode);
        this.resetStep.set('password');
      } catch (err) {
        this.fieldError.set(errorMessage(err));
      } finally {
        this.busy.set(false);
      }
      return;
    }
    const msg = passwordError(this.newPassword, this.email);
    if (msg) {
      this.fieldError.set(msg);
      return;
    }
    this.run(() => this.auth.resetPassword(this.email, this.resetCode, this.newPassword, this.remember));
  }

  /** Cadastro: nome → WhatsApp → senha (cria a conta no último). */
  protected regNext() {
    const step = this.regStep();
    const msg =
      step === 'name'
        ? nameError(this.form.name)
        : step === 'phone'
          ? this.form.phone.trim() && phoneError(this.form.phone)
          : passwordError(this.form.password, this.email);
    if (msg) {
      this.fieldError.set(msg);
      return;
    }
    this.fieldError.set('');
    if (step === 'name') this.regStep.set('phone');
    else if (step === 'phone') this.regStep.set('password');
    else this.register();
  }

  protected regValue() {
    const step = this.regStep();
    return step === 'name' ? this.form.name : step === 'phone' ? this.form.phone : this.form.password;
  }

  protected setRegValue(v: string) {
    const step = this.regStep();
    this.fieldError.set('');
    if (step === 'name') this.form.name = v;
    else if (step === 'phone') {
      // Formata enquanto digita: (92) 99975-6394
      this.form.phone = maskPhone(v);
      const el = this.first()?.nativeElement;
      if (el && el.value !== this.form.phone) el.value = this.form.phone;
    } else this.form.password = v;
  }

  /** A seta só acende quando o passo atual está preenchido. */
  protected regReady() {
    const step = this.regStep();
    if (this.busy()) return false;
    if (step === 'name') return this.form.name.trim().length >= 3;
    if (step === 'password') {
      const c = passwordChecks(this.form.password);
      return c.length && c.mix;
    }
    return true;
  }

  protected regBack() {
    this.fieldError.set('');
    this.regStep.update((s) => (s === 'password' ? 'phone' : 'name'));
  }

  protected register() {
    this.run(() =>
      this.auth.register({
        name: this.form.name.trim(),
        email: this.email,
        phone: this.form.phone.trim() || undefined,
        password: this.form.password,
      }, this.remember),
    );
  }

  /** Toque fora da área do botão invisível do Google (ou Google não configurado). */
  protected googleFallback() {
    if (this.googleReady()) {
      google.accounts.id.prompt();
      return;
    }
    this.error.set(
      this.googleClientId === null ? 'O login com Google ainda não está disponível.' : 'Carregando o Google…',
    );
  }

  protected async apple() {
    const appleClientId = this.appleClientId();
    if (!appleClientId) {
      this.error.set('O login com Apple ainda não está disponível.');
      return;
    }
    this.error.set('');
    let res: any;
    try {
      await loadAppleJs();
      AppleID.auth.init({
        clientId: appleClientId,
        scope: 'name email',
        redirectURI: location.origin,
        usePopup: true,
      });
      res = await AppleID.auth.signIn();
    } catch (e: any) {
      // Fechar o pop-up não é erro.
      if (e?.error !== 'popup_closed_by_user' && e?.error !== 'user_cancelled_authorize') {
        this.error.set(e?.message || 'Não foi possível entrar com a Apple.');
      }
      return;
    }
    // A Apple só envia o nome no primeiro login.
    const n = res?.user?.name;
    const fullName = [n?.firstName, n?.lastName].filter(Boolean).join(' ') || undefined;
    await this.run(() => this.auth.loginApple(res.authorization.id_token, fullName));
  }

  private async run(fn: () => Promise<void>) {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
      this.router.navigateByUrl(this.auth.homeUrl());
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
