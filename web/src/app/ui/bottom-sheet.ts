import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';

/** Quanto arrastar para baixo (px) para fechar ao soltar. */
const CLOSE_AT = 110;

/**
 * Painel que sobe de baixo para cima, no estilo do iOS.
 * - Fecha tocando no fundo, com Esc ou arrastando a alça (ou o topo do painel) para baixo.
 * - Trava a rolagem da página enquanto está aberto.
 * - Fica acima do menu inferior.
 */
@Component({
  selector: 'app-bottom-sheet',
  template: `
    @if (visible()) {
      <div class="backdrop" [class.in]="shown()" [class.blur]="blur()" (click)="close()"></div>
      <section class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="label()"
        [class.in]="shown()" [class.dragging]="dragging()" [class.tall]="tall()"
        [style.transform]="shown() ? 'translateY(' + dragY() + 'px)' : null"
        (transitionend)="onTransitionEnd()">
        <div class="grab" (pointerdown)="down($event)" (pointermove)="move($event)"
          (pointerup)="up()" (pointercancel)="up()">
          <span class="handle"></span>
        </div>
        <div class="content"><ng-content /></div>
      </section>
    }
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgb(29 28 37 / 40%);
      opacity: 0;
      transition: opacity 0.3s ease;
    }
    .backdrop.in {
      opacity: 1;
    }
    /* Fundo embaçado (a agenda fica desfocada atrás do painel). */
    .backdrop.blur {
      background: rgb(29 28 37 / 28%);
      -webkit-backdrop-filter: blur(10px) saturate(120%);
      backdrop-filter: blur(10px) saturate(120%);
    }
    .sheet {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 61;
      width: min(560px, 100%);
      max-height: 88dvh;
      display: flex;
      flex-direction: column;
      margin: 0 auto;
      border-radius: 28px 28px 0 0;
      background: var(--bg);
      box-shadow: 0 -10px 40px rgb(29 28 37 / 18%);
      transform: translateY(100%);
      transition: transform 0.38s cubic-bezier(0.2, 0.9, 0.25, 1);
    }
    /* Altura fixa: o conteúdo cuida da própria rolagem e do rodapé (ex.: etapas). */
    .sheet.tall {
      height: 88dvh;
    }
    .sheet.tall .content {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      padding-bottom: 0;
    }
    .sheet.dragging {
      transition: none;
    }
    .grab {
      display: grid;
      place-items: center;
      flex: none;
      height: 30px;
      touch-action: none;
      cursor: grab;
    }
    .handle {
      width: 40px;
      height: 5px;
      border-radius: 999px;
      background: var(--sand);
    }
    .content {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 1.1rem calc(var(--safe-bottom) + 1.25rem);
    }
    @media (prefers-reduced-motion: reduce) {
      .sheet,
      .backdrop {
        transition: none;
      }
    }
  `,
})
export class BottomSheet {
  readonly open = input(false);
  readonly label = input('');
  /** Desfoca o que está atrás do painel. */
  readonly blur = input(false);
  /** Altura fixa (88% da tela) e sem folga embaixo: o conteúdo traz o próprio rodapé. */
  readonly tall = input(false);
  readonly closed = output<void>();

  /** No DOM (inclui a animação de saída) e já na posição final. */
  protected visible = signal(false);
  protected shown = signal(false);
  protected dragY = signal(0);
  protected dragging = signal(false);
  private startY = 0;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.dragY.set(0);
        this.visible.set(true);
        document.documentElement.style.overflow = 'hidden';
        // Dois quadros: primeiro entra no DOM fora da tela, depois anima para cima.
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

  protected onTransitionEnd() {
    if (!this.shown()) this.visible.set(false);
  }

  protected down(e: PointerEvent) {
    this.dragging.set(true);
    this.startY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  protected move(e: PointerEvent) {
    if (!this.dragging()) return;
    const dy = e.clientY - this.startY;
    // Para baixo acompanha o dedo; para cima só um pouco, com resistência.
    this.dragY.set(dy > 0 ? dy : dy / 6);
  }

  protected up() {
    if (!this.dragging()) return;
    this.dragging.set(false);
    if (this.dragY() > CLOSE_AT) this.close();
    else this.dragY.set(0);
  }
}
