import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { Icon } from './icon';

/** Fração da largura que precisa arrastar para a direita para fechar ao soltar. */
const CLOSE_AT = 0.3;

/**
 * Página que entra da direita para a esquerda, por cima da tela (estilo iOS).
 * - Fecha pela seta de voltar, com Esc ou arrastando para a direita.
 * - Trava a rolagem da página de baixo enquanto está aberta.
 */
@Component({
  selector: 'app-side-sheet',
  imports: [Icon],
  template: `
    @if (visible()) {
      <div class="backdrop" [class.in]="shown()" (click)="close()"></div>
      <section class="panel" role="dialog" aria-modal="true" [attr.aria-label]="title()"
        [class.in]="shown()" [class.dragging]="dragging()"
        [style.transform]="shown() ? 'translateX(' + dragX() + 'px)' : null"
        (transitionend)="onTransitionEnd($event)"
        (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointercancel)="up()">
        <header class="head">
          <button class="icon-btn" type="button" aria-label="Voltar" (click)="close()">
            <app-icon name="chevron-left" />
          </button>
          <h1>{{ title() }}</h1>
          <span class="spacer-btn"></span>
        </header>
        <div class="content"><ng-content /></div>
      </section>
    }
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 70;
      background: rgb(29 28 37 / 30%);
      opacity: 0;
      transition: opacity 0.3s ease;
    }
    .backdrop.in {
      opacity: 1;
    }
    .panel {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 71;
      display: flex;
      flex-direction: column;
      width: min(480px, 100%);
      background: var(--bg);
      box-shadow: -12px 0 40px rgb(29 28 37 / 16%);
      transform: translateX(100%);
      transition: transform 0.36s cubic-bezier(0.2, 0.9, 0.25, 1);
      touch-action: pan-y;
    }
    .panel.dragging {
      transition: none;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex: none;
      padding: calc(env(safe-area-inset-top, 0px) + 0.9rem) 1.1rem 0.75rem;
    }
    .head h1 {
      flex: 1;
      margin: 0;
      text-align: center;
    }
    .spacer-btn {
      width: 42px;
    }
    .content {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 1.1rem calc(env(safe-area-inset-bottom, 0px) + 1.5rem);
    }
    @media (prefers-reduced-motion: reduce) {
      .panel,
      .backdrop {
        transition: none;
      }
    }
  `,
})
export class SideSheet {
  readonly open = input(false);
  readonly title = input('');
  readonly closed = output<void>();

  protected visible = signal(false);
  protected shown = signal(false);
  protected dragX = signal(0);
  protected dragging = signal(false);
  private startX = 0;
  private startY = 0;
  private axis: 'x' | 'y' | null = null;
  private width = 390;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.dragX.set(0);
        this.visible.set(true);
        document.documentElement.style.overflow = 'hidden';
        requestAnimationFrame(() => requestAnimationFrame(() => this.shown.set(true)));
      } else if (this.visible()) {
        this.shown.set(false);
        document.documentElement.style.overflow = '';
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.open()) this.close();
    };
    document.addEventListener('keydown', onKey);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    });
  }

  protected close() {
    this.closed.emit();
  }

  protected onTransitionEnd(e: TransitionEvent) {
    if (e.target === e.currentTarget && !this.shown()) this.visible.set(false);
  }

  // Arrastar para a direita fecha (só quando o gesto é claramente horizontal).
  protected down(e: PointerEvent) {
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.axis = null;
    this.width = (e.currentTarget as HTMLElement).offsetWidth || this.width;
  }

  protected move(e: PointerEvent) {
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    if (!this.axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      this.axis = dx > 0 && Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (this.axis === 'x') {
        this.dragging.set(true);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
    }
    if (this.axis === 'x') this.dragX.set(Math.max(0, dx));
  }

  protected up() {
    if (this.axis === 'x') {
      this.dragging.set(false);
      if (this.dragX() > this.width * CLOSE_AT) this.close();
      else this.dragX.set(0);
    }
    this.axis = null;
  }
}
