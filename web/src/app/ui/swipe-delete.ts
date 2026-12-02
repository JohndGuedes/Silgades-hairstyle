import { Component, ElementRef, inject, output, signal } from '@angular/core';
import { Icon } from './icon';

/** Fração da largura que precisa arrastar para a esquerda para apagar ao soltar. */
const DELETE_AT = 0.4;
/** Ou um "peteleco" rápido para a esquerda (px/ms). */
const FLICK_SPEED = 0.6;

/**
 * Item de lista que apaga ao ser arrastado para a esquerda (estilo iOS).
 * Só a esquerda: arrastar para a direita fica livre para fechar o painel lateral.
 * Com o item focado, Delete/Backspace também apaga.
 */
@Component({
  selector: 'app-swipe-delete',
  imports: [Icon],
  host: {
    '[class.gone]': 'gone()',
    '(keydown.delete)': 'remove()',
    '(keydown.backspace)': 'remove()',
  },
  template: `
    <div class="collapse" (transitionend)="onCollapsed($event)">
      <div class="clip">
        <div class="behind" [style.opacity]="revealed()" [style.width]="out() ? null : behindWidth()" aria-hidden="true">
          <app-icon name="trash" />
        </div>
        <div class="front" [class.dragging]="dragging()" [class.out]="out()"
          [style.transform]="out() ? null : 'translateX(' + dx() + 'px)'"
          (transitionend)="onSlidOut($event)"
          (pointerdown)="down($event)" (pointermove)="move($event)"
          (pointerup)="up($event)" (pointercancel)="cancel()">
          <ng-content />
        </div>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .collapse {
      display: grid;
      grid-template-rows: 1fr;
      transition: grid-template-rows 0.25s ease;
    }
    :host(.gone) .collapse {
      grid-template-rows: 0fr;
    }
    .clip {
      position: relative;
      min-height: 0;
      overflow: hidden;
      /* O espaço entre itens fica aqui dentro para também encolher ao apagar. */
      padding-bottom: 0.5rem;
    }
    .behind {
      position: absolute;
      /* Faixa presa à direita que cresce com o arraste: só aparece no espaço que o item libera
         (funciona também com itens de formato recortado). */
      top: 0;
      right: 0;
      bottom: 0.5rem;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding-right: 1.4rem;
      border-radius: var(--radius);
      background: var(--ink);
      color: var(--on-ink);
    }
    .behind app-icon {
      width: 20px;
      height: 20px;
    }
    .front {
      position: relative;
      touch-action: pan-y;
      transition: transform 0.28s cubic-bezier(0.2, 0.9, 0.25, 1);
    }
    .front.dragging {
      transition: none;
    }
    .front.out {
      transform: translateX(-110%);
      transition-duration: 0.2s;
    }
    @media (prefers-reduced-motion: reduce) {
      .collapse,
      .front {
        transition: none;
      }
    }
  `,
})
export class SwipeDelete {
  readonly removed = output<void>();

  protected dx = signal(0);
  protected dragging = signal(false);
  protected out = signal(false);
  protected gone = signal(false);
  /** Largura da faixa da lixeira: o espaço liberado + um pouco por baixo do canto arredondado. */
  protected behindWidth = () => `${Math.max(0, -this.dx()) + 28}px`;
  /** Opacidade do fundo com a lixeira (aparece conforme arrasta). */
  protected revealed = signal(0);

  private startX = 0;
  private startY = 0;
  private startT = 0;
  private axis: 'x' | 'y' | null = null;
  private width = 360;
  private moved = false;

  constructor() {
    // Em captura, para barrar o clique antes de chegar ao botão dentro do item.
    inject(ElementRef<HTMLElement>).nativeElement.addEventListener('click', (e: MouseEvent) => this.swallowClick(e), true);
  }

  protected down(e: PointerEvent) {
    if (this.out()) return;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.startT = e.timeStamp;
    this.axis = null;
    this.moved = false;
    this.width = (e.currentTarget as HTMLElement).offsetWidth || this.width;
  }

  protected move(e: PointerEvent) {
    if (this.out() || (e.buttons === 0 && e.pointerType === 'mouse')) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    if (!this.axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      this.axis = dx < 0 && Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (this.axis === 'x') {
        this.moved = true;
        this.dragging.set(true);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
    }
    if (this.axis === 'x') {
      const x = Math.min(0, dx);
      this.dx.set(x);
      this.revealed.set(Math.min(1, -x / (this.width * DELETE_AT)));
    }
  }

  protected up(e: PointerEvent) {
    if (this.axis === 'x') {
      this.dragging.set(false);
      const speed = -this.dx() / Math.max(1, e.timeStamp - this.startT);
      if (-this.dx() > this.width * DELETE_AT || (speed > FLICK_SPEED && this.dx() < -40)) this.remove();
      else this.reset();
    }
    this.axis = null;
  }

  protected cancel() {
    this.dragging.set(false);
    this.axis = null;
    if (!this.out()) this.reset();
  }

  /** Depois de arrastar, o "click" que o navegador dispara ao soltar não deve abrir o item. */
  private swallowClick(e: MouseEvent) {
    if (this.moved) {
      e.stopPropagation();
      e.preventDefault();
      this.moved = false;
    }
  }

  protected remove() {
    if (this.out()) return;
    this.revealed.set(1);
    this.out.set(true);
    // Sem animação não há transitionend: apaga na hora.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.gone.set(true);
      this.removed.emit();
    }
  }

  protected onSlidOut(e: TransitionEvent) {
    if (e.target === e.currentTarget && this.out()) this.gone.set(true);
  }

  protected onCollapsed(e: TransitionEvent) {
    if (e.target === e.currentTarget && this.gone()) this.removed.emit();
  }

  private reset() {
    this.dx.set(0);
    this.revealed.set(0);
  }
}
