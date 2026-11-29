import { Component, input } from '@angular/core';

/** Marca: flor de lótus em traço fino. */
@Component({
  selector: 'app-logo',
  template: `
    <svg viewBox="0 0 64 48" fill="none" stroke="currentColor" [attr.stroke-width]="stroke()"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M32 42c-6-4.6-8.8-10.6-8.8-16.4 0-5.6 3-11.2 8.8-16.1 5.8 4.9 8.8 10.5 8.8 16.1 0 5.8-2.8 11.8-8.8 16.4Z" />
      <path d="M32 42c-4.4-2.8-12.2-6.4-14.6-15.6 4.2-.6 8 .3 10.8 2.3" />
      <path d="M32 42c4.4-2.8 12.2-6.4 14.6-15.6-4.2-.6-8 .3-10.8 2.3" />
      <path d="M32 42c-9 1-18.2-1.4-23.8-9.4 4.6-2 9.2-2.2 12.6-.8" />
      <path d="M32 42c9 1 18.2-1.4 23.8-9.4-4.6-2-9.2-2.2-12.6-.8" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    svg {
      width: 100%;
      height: 100%;
    }
  `,
})
export class Logo {
  readonly stroke = input(1.4);
}
