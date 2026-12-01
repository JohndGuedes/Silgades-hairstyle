import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';

declare const google: any;

let scriptPromise: Promise<void> | null = null;
export function loadGis(): Promise<void> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Falha ao carregar Google'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** Botão "Entrar com Google" (Google Identity Services). Some se o backend não tiver Client ID. */
@Component({
  selector: 'app-google-button',
  template: `
    @if (enabled()) {
      <div class="divider"><span>ou</span></div>
      <div #host class="gbtn"></div>
    }
  `,
  styles: `
    .divider {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin: 1.25rem 0;
      color: var(--muted);
      font-size: 0.85rem;
    }
    .divider::before,
    .divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--border);
    }
    .gbtn {
      display: flex;
      justify-content: center;
      min-height: 44px;
    }
  `,
})
export class GoogleButton {
  readonly credential = output<string>();
  protected enabled = signal(false);
  private host = viewChild<ElementRef<HTMLElement>>('host');

  constructor() {
    inject(Api)
      .authConfig()
      .then(async ({ googleClientId }) => {
        if (!googleClientId) return;
        await loadGis();
        this.enabled.set(true);
        // Espera o @if renderizar o contêiner.
        requestAnimationFrame(() => {
          const el = this.host()?.nativeElement;
          if (!el) return;
          google.accounts.id.initialize({
            client_id: googleClientId,
            callback: (r: { credential: string }) => this.credential.emit(r.credential),
          });
          google.accounts.id.renderButton(el, {
            theme: 'outline',
            size: 'large',
            shape: 'pill',
            text: 'continue_with',
            locale: 'pt-BR',
            width: Math.min(el.clientWidth || 320, 400),
          });
        });
      })
      .catch(() => {});
  }
}
