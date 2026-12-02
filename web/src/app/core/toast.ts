import { Component, Injectable, inject, signal } from '@angular/core';

export interface ToastMsg {
  id: number;
  text: string;
  kind: 'ok' | 'error';
  /** Toast com "Desfazer": quanto tempo fica na tela (ms). */
  undoMs?: number;
}

@Injectable({ providedIn: 'root' })
export class Toast {
  readonly items = signal<ToastMsg[]>([]);
  private seq = 0;
  private undos = new Map<number, { timer: ReturnType<typeof setTimeout>; onUndo: () => void }>();

  ok(text: string) {
    this.push(text, 'ok');
  }
  error(text: string) {
    this.push(text, 'error');
  }

  /**
   * Mostra `text` com o botão "Desfazer" por `ms`. Se ninguém desfizer, chama `onCommit`
   * (é aí que a ação de verdade acontece); se desfizer, chama `onUndo` e nada é feito.
   */
  undo(text: string, onUndo: () => void, onCommit: () => void, ms = 5000) {
    const id = ++this.seq;
    this.items.update((list) => [...list, { id, text, kind: 'ok', undoMs: ms }]);
    const timer = setTimeout(() => {
      this.undos.delete(id);
      this.dismiss(id);
      onCommit();
    }, ms);
    this.undos.set(id, { timer, onUndo });
  }

  /** Clique em "Desfazer". */
  revert(id: number) {
    const u = this.undos.get(id);
    if (!u) return;
    clearTimeout(u.timer);
    this.undos.delete(id);
    this.dismiss(id);
    u.onUndo();
  }

  private dismiss(id: number) {
    this.items.update((list) => list.filter((t) => t.id !== id));
  }

  private push(text: string, kind: ToastMsg['kind']) {
    const id = ++this.seq;
    this.items.update((list) => [...list, { id, text, kind }]);
    setTimeout(() => this.items.update((list) => list.filter((t) => t.id !== id)), 3500);
  }
}

@Component({
  selector: 'app-toasts',
  template: `
    <div class="toasts" aria-live="polite">
      @for (t of toast.items(); track t.id) {
        <div class="toast" [class.error]="t.kind === 'error'" [class.with-undo]="!!t.undoMs" role="status">
          <span class="toast-text">{{ t.text }}</span>
          @if (t.undoMs) {
            <button type="button" class="toast-undo" (click)="toast.revert(t.id)">Desfazer</button>
            <!-- Barrinha que esvazia: o tempo que resta para desfazer. -->
            <span class="toast-timer" [style.animation-duration.ms]="t.undoMs" aria-hidden="true"></span>
          }
        </div>
      }
    </div>
  `,
})
export class Toasts {
  protected toast = inject(Toast);
}
