import { Component, DestroyRef, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Icon } from './icon';

const MIN = 60_000;
/** Fora do app por mais que isso: ao voltar, é como abrir de novo. */
const LONG_AWAY = 30 * MIN;
const RELOAD_KEY = 'salao.updatedAt';

/**
 * Mantém o app instalado em dia. Procura versão nova ao abrir, ao voltar para o app e a cada 30 min.
 * - Acabou de abrir e ainda não tocou em nada: atualiza sozinho.
 * - Já está usando (agendando, voltando do banco depois do Pix…): só avisa, para não perder o que estava fazendo.
 */
@Component({
  selector: 'app-update',
  imports: [Icon],
  template: `
    @if (ready()) {
      <div class="bar" role="status">
        <span>Tem uma versão nova do app</span>
        <button type="button" class="go" (click)="reload()">Atualizar</button>
        <button type="button" class="x" aria-label="Agora não" (click)="ready.set(false)"><app-icon name="x" /></button>
      </div>
    }
  `,
  styles: `
    .bar {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 0.6rem);
      left: 50%;
      z-index: 90;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: min(26rem, calc(100% - 1.5rem));
      padding: 0.5rem 0.5rem 0.5rem 1rem;
      border-radius: 16px;
      background: var(--ink);
      box-shadow: 0 10px 30px rgb(29 28 37 / 25%);
      color: var(--on-ink);
      font-size: 0.9rem;
      font-weight: 600;
      transform: translateX(-50%);
    }
    span {
      flex: 1;
    }
    button {
      min-height: 40px;
      border: 0;
      font: inherit;
      cursor: pointer;
    }
    .go {
      padding: 0 1rem;
      border-radius: 11px;
      background: var(--pearl);
      color: var(--ink);
      font-weight: 700;
    }
    .x {
      display: grid;
      place-items: center;
      width: 36px;
      padding: 0;
      background: none;
      color: inherit;
    }
    .x app-icon {
      width: 18px;
      height: 18px;
    }
  `,
})
export class AppUpdate {
  private sw = inject(SwUpdate);
  protected ready = signal(false);
  /** Já mexeu no app desde que abriu (ou voltou depois de muito tempo). */
  private touched = false;
  private hiddenAt = 0;
  private checkedAt = 0;

  constructor() {
    if (!this.sw.isEnabled) return;
    const abort = new AbortController();
    const opts = { signal: abort.signal, capture: true, passive: true };
    for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => (this.touched = true), opts);
    document.addEventListener('visibilitychange', () => this.onVisibility(), opts);
    // iPhone: o app pode voltar congelado, sem recarregar a página.
    window.addEventListener('pageshow', (e) => e.persisted && this.check(), opts);

    const found = this.sw.versionUpdates.subscribe((e) => e.type === 'VERSION_READY' && this.offer());
    // Arquivos da versão antiga sumiram do aparelho: só recarregando volta a funcionar.
    const broken = this.sw.unrecoverable.subscribe(() => this.offer());
    const timer = setInterval(() => document.visibilityState === 'visible' && this.check(), 30 * MIN);
    this.check();

    inject(DestroyRef).onDestroy(() => {
      abort.abort();
      clearInterval(timer);
      found.unsubscribe();
      broken.unsubscribe();
    });
  }

  private onVisibility() {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = Date.now();
      return;
    }
    if (this.hiddenAt && Date.now() - this.hiddenAt > LONG_AWAY && !this.busy()) this.touched = false;
    this.check();
  }

  /** Painel aberto ou texto digitado: recarregar perderia o que a pessoa estava fazendo. */
  private busy() {
    return (
      !!document.querySelector('[role=dialog], dialog[open]') ||
      [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some((el) => el.value !== el.defaultValue)
    );
  }

  private check() {
    // Trocar de app várias vezes seguidas não precisa procurar toda hora.
    if (Date.now() - this.checkedAt < MIN) return;
    this.checkedAt = Date.now();
    // Sem internet: tenta de novo na próxima vez que o app for aberto.
    this.sw.checkForUpdate().catch(() => (this.checkedAt = 0));
  }

  private offer() {
    // Nunca recarrega sozinho duas vezes seguidas (evita ficar em círculo se algo der errado).
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (!this.touched && Date.now() - last > 5 * MIN) this.reload();
    else this.ready.set(true);
  }

  protected reload() {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    // A página nova já abre na versão nova.
    location.reload();
  }
}
