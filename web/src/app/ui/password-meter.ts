import { Component, computed, input } from '@angular/core';
import { passwordChecks, passwordStrength } from '../core/validation';
import { Icon } from './icon';

const LABEL = { fraca: 'Senha fraca', media: 'Senha média', forte: 'Senha forte' } as const;

/**
 * Força da senha (fraca, média, forte) e as regras marcadas conforme a pessoa digita.
 * Usado no cadastro e na troca de senha.
 */
@Component({
  selector: 'app-password-meter',
  imports: [Icon],
  template: `
    @if (strength(); as s) {
      <div class="meter" [class]="s" aria-live="polite">
        <div class="bars" aria-hidden="true"><i></i><i></i><i></i></div>
        <span class="label">{{ label[s] }}</span>
      </div>
    }
    <ul class="rules" aria-label="Regras da senha">
      <li [class.ok]="checks().length"><app-icon name="check" /> 8 ou mais caracteres</li>
      <li [class.ok]="checks().letter"><app-icon name="check" /> uma letra</li>
      <li [class.ok]="checks().number"><app-icon name="check" /> um número</li>
      <li [class.ok]="checks().symbol"><app-icon name="check" /> um símbolo: ! &#64; # $ % & *</li>
    </ul>
    <p class="tip">Para ficar <strong>forte</strong>: use 12 ou mais caracteres, ou misture letras maiúsculas e minúsculas.</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.45rem;
      margin-top: -0.15rem;
    }
    .meter {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .bars {
      display: grid;
      flex: 1;
      grid-template-columns: repeat(3, 1fr);
      gap: 4px;
    }
    .bars i {
      height: 6px;
      border-radius: 999px;
      background: var(--soft);
      transition: background 0.2s ease;
    }
    .fraca .bars i:nth-child(1) {
      background: var(--danger);
    }
    .media .bars i:nth-child(-n + 2) {
      background: var(--warn);
    }
    .forte .bars i {
      background: var(--ok);
    }
    .label {
      min-width: 6.5rem;
      font-size: 0.8rem;
      font-weight: 800;
      text-align: right;
    }
    .fraca .label {
      color: var(--danger);
    }
    .media .label {
      color: var(--warn);
    }
    .forte .label {
      color: var(--ok);
    }
    .rules {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.3rem 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
      color: var(--text);
      font-size: 0.8rem;
      font-weight: 600;
    }
    .rules li {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .rules li:last-child {
      grid-column: 1 / -1;
    }
    .rules app-icon {
      flex: none;
      width: 14px;
      height: 14px;
      opacity: 0.3;
    }
    .rules .ok {
      font-weight: 800;
    }
    .rules .ok app-icon {
      color: var(--ok);
      opacity: 1;
    }
    .tip {
      margin: 0;
      color: var(--text);
      font-size: 0.75rem;
      line-height: 1.4;
    }
  `,
})
export class PasswordMeter {
  readonly password = input('');
  /** Para avisar quando a senha contém o e-mail. */
  readonly email = input('');
  protected label = LABEL;
  protected checks = computed(() => passwordChecks(this.password()));
  protected strength = computed(() => passwordStrength(this.password(), this.email()));
}

/** Todas as regras obrigatórias cumpridas (a seta de continuar só acende assim). */
export function passwordReady(password: string) {
  const c = passwordChecks(password);
  return c.length && c.letter && c.number && c.symbol;
}
