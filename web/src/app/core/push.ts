import { Injectable, inject, isDevMode, signal } from '@angular/core';
import { Api } from './api';

/**
 * off/on: dá para ativar / ativo neste aparelho. blocked: a pessoa bloqueou no aparelho.
 * install: iPhone fora do app instalado. unsupported: navegador sem notificações.
 */
export type PushState = 'loading' | 'off' | 'on' | 'blocked' | 'install' | 'unsupported';

/** O service worker ainda não ficou pronto (primeira abertura do app). */
export class PushNotReady extends Error {}

/** Notificações deste aparelho. Nada é pedido nem enviado sem a pessoa tocar em ativar. */
@Injectable({ providedIn: 'root' })
export class Push {
  private api = inject(Api);
  readonly state = signal<PushState>('loading');
  readonly busy = signal(false);

  /** Confere a situação (ao abrir a tela): a resposta que vale é a do servidor. */
  async refresh() {
    if (this.busy()) return;
    const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!can) {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      this.state.set(ios && !matchMedia('(display-mode: standalone)').matches ? 'install' : 'unsupported');
      return;
    }
    if (Notification.permission === 'denied') return this.state.set('blocked');
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = Notification.permission === 'granted' ? await reg?.pushManager.getSubscription() : null;
      const on = !!sub && (await this.api.pushStatus(sub.endpoint)).active;
      if (!this.busy()) this.state.set(on ? 'on' : 'off');
    } catch {
      if (!this.busy()) this.state.set('off');
    }
  }

  /** Chamar direto do toque: o iPhone só mostra o pedido de permissão assim. */
  async enable() {
    this.busy.set(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        this.state.set(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const [reg, { publicKey }] = await Promise.all([this.worker(), this.api.pushKey()]);
      // Inscrição antiga (de outra conta ou de outra chave) não serve.
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      try {
        await this.api.pushOn(sub.toJSON());
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
      this.state.set('on');
    } finally {
      this.busy.set(false);
    }
  }

  async disable() {
    this.busy.set(true);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        // O servidor primeiro: é ele que garante que nada mais é enviado.
        await this.api.pushOff(sub.endpoint);
        await sub.unsubscribe();
      }
      this.state.set('off');
    } finally {
      this.busy.set(false);
    }
  }

  private async worker(): Promise<ServiceWorkerRegistration> {
    if (isDevMode()) await navigator.serviceWorker.register('/dev-push-sw.js');
    // No app publicado, o service worker entra até 30 s depois da primeira abertura.
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => no(new PushNotReady()), 35_000);
    });
    return Promise.race([navigator.serviceWorker.ready, late]).finally(() => clearTimeout(timer));
  }
}
