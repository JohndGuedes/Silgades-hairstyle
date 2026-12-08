import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Api, errorMessage } from '../core/api';
import { Appointment } from '../core/models';
import { Toast } from '../core/toast';
import { Icon } from './icon';

/** Comprovante do Pix já enviado: resultado da conferência automática e o arquivo. */
@Component({
  selector: 'app-receipt',
  imports: [Icon],
  template: `
    @if (appt().receipt; as r) {
      <ul>
        @for (c of r.checks; track c.key) {
          <li [class]="c.state">
            <app-icon [name]="c.state === 'ok' ? 'check-circle' : c.state === 'fail' ? 'x' : 'info'" />
            <span>{{ c.text }}</span>
          </li>
        }
      </ul>
      <button type="button" class="link" [disabled]="loading()" (click)="view()">
        {{ loading() ? 'Abrindo…' : 'Ver comprovante' }}
      </button>
    }
    <!-- <dialog> fica acima de tudo, mesmo aberto de dentro de um painel. O Esc fecha só ele. -->
    <dialog #modal aria-label="Comprovante" (click)="modal.close()" (close)="zoom.set(false)" (keydown.escape)="$event.stopPropagation()">
      <button type="button" class="close" aria-label="Fechar"><app-icon name="x" /></button>
      @if (url(); as u) {
        @if (pdf(); as doc) {
          @if (canEmbed) {
            <iframe [src]="doc" title="Comprovante em PDF"></iframe>
          }
          <a class="btn" [href]="u" target="_blank" rel="noopener" (click)="$event.stopPropagation()">Abrir o PDF</a>
        } @else {
          <div class="photo" [class.zoom]="zoom()">
            <img [src]="u" alt="Comprovante enviado. Toque para ampliar ou reduzir."
              (click)="$event.stopPropagation(); zoom.set(!zoom())" />
          </div>
        }
      }
    </dialog>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
    }
    ul {
      display: grid;
      gap: 0.4rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.85rem;
    }
    li {
      display: flex;
      gap: 0.5rem;
      line-height: 1.35;
    }
    li app-icon {
      flex: none;
      width: 17px;
      height: 17px;
      color: var(--muted);
    }
    li.ok app-icon {
      color: var(--ok);
    }
    li.fail {
      color: var(--danger);
      font-weight: 600;
    }
    li.fail app-icon {
      color: var(--danger);
    }
    dialog {
      width: 100vw;
      max-width: none;
      height: 100dvh;
      max-height: none;
      padding: calc(env(safe-area-inset-top) + 4rem) 1rem calc(env(safe-area-inset-bottom) + 1.25rem);
      border: 0;
      background: transparent;
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
    }
    dialog::backdrop {
      background: rgb(29 28 37 / 45%);
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
    }
    .close {
      position: absolute;
      top: calc(env(safe-area-inset-top) + 0.75rem);
      right: 1rem;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--surface);
      color: var(--ink);
      cursor: pointer;
    }
    .close app-icon {
      width: 20px;
      height: 20px;
    }
    .photo {
      display: flex;
      max-width: 100%;
      min-height: 0;
      max-height: 100%;
      overflow: auto;
      overscroll-behavior: contain;
      border-radius: 14px;
    }
    .photo img {
      max-width: 100%;
      max-height: calc(100dvh - 5.25rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));
      border-radius: 14px;
      object-fit: contain;
      cursor: zoom-in;
    }
    .photo.zoom {
      display: block;
    }
    .photo.zoom img {
      display: block;
      width: 200%;
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
    iframe {
      flex: 1;
      width: min(720px, 100%);
      border: 0;
      border-radius: 14px;
      background: var(--surface);
    }
    .link {
      justify-self: start;
      padding: 0.4rem 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font: inherit;
      font-size: 0.88rem;
      font-weight: 700;
      cursor: pointer;
    }
  `,
})
export class Receipt {
  private api = inject(Api);
  private toast = inject(Toast);

  readonly appt = input.required<Appointment>();
  protected url = signal('');
  protected loading = signal(false);
  protected zoom = signal(false);
  private modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  private sanitizer = inject(DomSanitizer);
  /** Endereço local (blob) do PDF: o servidor já conferiu que o arquivo é um PDF. */
  protected pdf = computed(() =>
    this.url() && this.appt().receipt?.mime === 'application/pdf' ? this.sanitizer.bypassSecurityTrustResourceUrl(this.url()) : null,
  );
  /** Chrome do Android não mostra PDF dentro da página: lá fica só o botão de abrir. */
  protected canEmbed = navigator.pdfViewerEnabled;

  constructor() {
    // Outro agendamento ou comprovante trocado: esquece o arquivo aberto.
    let key = '';
    effect(() => {
      const a = this.appt();
      const k = `${a.id} ${a.receipt?.uploadedAt}`;
      if (k !== key) untracked(() => this.clear());
      key = k;
    });
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  private clear() {
    if (this.url()) URL.revokeObjectURL(this.url());
    this.url.set('');
  }

  protected async view() {
    if (!this.url()) await this.load();
    if (this.url()) this.modal().nativeElement.showModal();
  }

  private async load() {
    const { id, receipt } = this.appt();
    this.loading.set(true);
    try {
      const blob = await this.api.receiptFile(id);
      const now = this.appt();
      if (now.id === id && now.receipt?.uploadedAt === receipt?.uploadedAt) this.url.set(URL.createObjectURL(blob));
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
