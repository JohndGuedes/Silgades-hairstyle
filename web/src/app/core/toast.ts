import { Component, Injectable, inject, signal } from '@angular/core';

export interface ToastMsg {
  id: number;
  text: string;
  kind: 'ok' | 'error';
}

@Injectable({ providedIn: 'root' })
export class Toast {
  readonly items = signal<ToastMsg[]>([]);
  private seq = 0;

  ok(text: string) {
    this.push(text, 'ok');
  }
  error(text: string) {
    this.push(text, 'error');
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
        <div class="toast" [class.error]="t.kind === 'error'" role="status">{{ t.text }}</div>
      }
    </div>
  `,
})
export class Toasts {
  protected toast = inject(Toast);
}
