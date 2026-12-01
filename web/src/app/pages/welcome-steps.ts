import { UrlMatcher } from '@angular/router';

/** Passos da tela de entrada, pelo endereço. */
export const WELCOME_STEPS = {
  'bem-vindo': 'choose',
  entrar: 'email',
  'entrar/senha': 'password',
  'entrar/esqueci': 'reset',
  cadastro: 'register',
} as const;

export type WelcomeStep = (typeof WELCOME_STEPS)[keyof typeof WELCOME_STEPS];

export function welcomeStep(path: string): WelcomeStep {
  return WELCOME_STEPS[path as keyof typeof WELCOME_STEPS] ?? 'choose';
}

/** Casa /bem-vindo, /entrar, /entrar/senha e /cadastro com a mesma rota. */
export const welcomeMatcher: UrlMatcher = (segments) => {
  const path = segments.map((s) => s.path).join('/');
  return path in WELCOME_STEPS ? { consumed: segments } : null;
};
