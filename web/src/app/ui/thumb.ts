import { Component, computed, input, signal } from '@angular/core';
import { Icon, serviceIcon } from './icon';

/** Miniatura de serviço: foto se houver, senão um ladrilho com ícone da categoria. */
@Component({
  selector: 'app-thumb',
  imports: [Icon],
  template: `
    @if (imageUrl() && !failed()) {
      <img [src]="imageUrl()" [alt]="name()" loading="lazy" (error)="failed.set(true)" />
    } @else {
      <app-icon [name]="icon()" [stroke]="1.4" />
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      width: var(--thumb, 64px);
      height: var(--thumb, 64px);
      overflow: hidden;
      border-radius: 14px;
      background: linear-gradient(145deg, var(--soft), var(--blush));
      color: var(--brown);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    app-icon {
      width: 46%;
      height: 46%;
    }
  `,
})
export class Thumb {
  readonly name = input.required<string>();
  readonly imageUrl = input<string | null | undefined>(null);
  protected failed = signal(false);
  protected icon = computed(() => serviceIcon(this.name()));
}
