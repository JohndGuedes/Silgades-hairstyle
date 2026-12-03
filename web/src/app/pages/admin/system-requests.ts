import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { dateTime, deviceText } from '../../core/audit-format';
import { RequestEntry } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';
import { SYSTEM_STYLES } from './system-styles';

const PAGE = 50;
type Only = 'errors' | 'server' | undefined;

/** Log técnico: cada chamada à API, com status, tempo, usuário, IP e o erro (5xx). */
@Component({
  selector: 'app-system-requests',
  imports: [FormsModule, Icon],
  template: `
    <div class="search">
      <app-icon name="search" />
      <input type="search" placeholder="Filtrar por rota ou IP (ex.: /auth, 189.)" autocomplete="off"
        aria-label="Filtrar requisições" [(ngModel)]="q" (ngModelChange)="search()" />
    </div>
    <div class="filters">
      @for (f of filters; track f.label) {
        <button type="button" class="filter" [class.on]="only() === f.only" (click)="setOnly(f.only)">{{ f.label }}</button>
      }
    </div>

    @if (items() === null) {
      <div class="spinner"></div>
    } @else {
      <ul class="list">
        @for (r of items(); track r.id) {
          <li [class.alert]="r.status >= 500" [class.warn]="r.status >= 400 && r.status < 500"
            (click)="toggle(r.id)">
            <div class="row-top">
              <span class="status" [class.s5]="r.status >= 500" [class.s4]="r.status >= 400 && r.status < 500">{{ r.status }}</span>
              <span class="mono strong">{{ r.method }}</span>
              <span class="mono ellipsis path">{{ r.path }}</span>
              <span class="spacer"></span>
              <span class="mono tiny nowrap" [class.slow]="r.ms >= 1000">{{ r.ms }} ms</span>
            </div>
            <div class="muted tiny">
              {{ dateTime(r.at) }} · {{ r.userName || 'sem login' }}{{ r.ip ? ' · ' + r.ip : '' }}
            </div>
            @if (r.error) {
              <div class="error mono">{{ r.error }}</div>
            }
            @if (open() === r.id) {
              <dl class="more-info">
                <div><dt>Rota</dt><dd class="mono">{{ r.route || '(nenhuma: 404)' }}</dd></div>
                <div><dt>Aparelho</dt><dd>{{ deviceText(r.userAgent) }}</dd></div>
                <div><dt>User-Agent</dt><dd class="mono ua">{{ r.userAgent || '-' }}</dd></div>
              </dl>
            }
          </li>
        } @empty {
          <li class="card empty">Nenhuma requisição.</li>
        }
      </ul>
      @if (hasMore()) {
        <button type="button" class="btn ghost block more" [disabled]="loading()" (click)="load(true)">
          {{ loading() ? 'Carregando…' : 'Carregar mais' }}
        </button>
      }
      <p class="muted tiny note">Guardadas por 30 dias. Sem corpo nem parâmetros (podem ter dados pessoais).</p>
    }
  `,
  styles:
    SYSTEM_STYLES +
    `
    .list > li {
      cursor: pointer;
    }
    .path {
      min-width: 0;
    }
    .status {
      flex: none;
      padding: 0.05rem 0.4rem;
      border-radius: 6px;
      background: var(--ok-soft);
      color: var(--ok);
      font-size: 0.75rem;
      font-weight: 800;
    }
    .status.s4 {
      background: var(--warn-soft);
      color: var(--warn);
    }
    .status.s5 {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .slow {
      color: var(--danger);
      font-weight: 800;
    }
    .error {
      margin-top: 0.35rem;
      padding: 0.4rem 0.5rem;
      border-radius: 8px;
      background: var(--danger-soft);
      color: var(--danger);
      overflow-wrap: anywhere;
    }
    .more-info {
      display: grid;
      gap: 0.25rem;
      margin: 0.5rem 0 0;
      font-size: 0.8rem;
    }
    .more-info div {
      display: grid;
      grid-template-columns: 5.5rem 1fr;
      gap: 0.5rem;
    }
    .more-info dt {
      color: var(--muted);
    }
    .more-info dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .ua {
      font-size: 0.7rem;
    }
    .note {
      margin: 0.5rem 0 0;
    }
  `,
})
export class SystemRequests {
  private api = inject(Api);
  private toast = inject(Toast);
  readonly openUser = output<string>();

  protected items = signal<RequestEntry[] | null>(null);
  protected only = signal<Only>(undefined);
  protected hasMore = signal(false);
  protected loading = signal(false);
  protected open = signal<number | null>(null);
  protected q = '';
  private timer?: ReturnType<typeof setTimeout>;
  protected filters: { label: string; only: Only }[] = [
    { label: 'Todas', only: undefined },
    { label: 'Erros (4xx e 5xx)', only: 'errors' },
    { label: 'Falhas do servidor (5xx)', only: 'server' },
  ];

  protected dateTime = dateTime;
  protected deviceText = deviceText;

  constructor() {
    this.load();
  }

  protected toggle(id: number) {
    this.open.update((v) => (v === id ? null : id));
  }

  protected setOnly(only: Only) {
    this.only.set(only);
    this.items.set(null);
    this.load();
  }

  protected search() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(), 300);
  }

  async load(more = false) {
    this.loading.set(true);
    try {
      const current = more ? (this.items() ?? []) : [];
      const page = await this.api.requests({
        only: this.only(),
        q: this.q.trim() || undefined,
        before: more ? current.at(-1)?.id : undefined,
        limit: PAGE,
      });
      this.items.set([...current, ...page]);
      this.hasMore.set(page.length === PAGE);
    } catch (e) {
      this.items.set(this.items() ?? []);
      this.toast.error(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
