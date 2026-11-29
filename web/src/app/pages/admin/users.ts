import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { formatPhone, initials, whatsappLink } from '../../core/format';
import { User } from '../../core/models';
import { Toast } from '../../core/toast';

@Component({
  selector: 'app-users',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="page-head"><h1>Clientes</h1></div>
      <input type="search" placeholder="Buscar por nome ou e-mail" aria-label="Buscar" [(ngModel)]="q"
        (ngModelChange)="search()" />

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stack" style="margin-top: 1rem">
          @for (u of items(); track u.id) {
            <div class="option">
              <span class="avatar">{{ initials(u.name) }}</span>
              <div class="grow">
                <div class="title">
                  {{ u.name }}
                  @if (u.role === 'admin') { <span class="chip">admin</span> }
                </div>
                <div class="muted small ellipsis">{{ u.email }}</div>
                @if (u.phone) {
                  <div class="small">
                    @if (wa(u.phone); as link) {
                      <a [href]="link" target="_blank" rel="noopener">{{ fmtPhone(u.phone) }}</a>
                    } @else {
                      {{ u.phone }}
                    }
                  </div>
                }
              </div>
              @if (u.id !== me()) {
                <button class="btn ghost sm" type="button" (click)="toggleRole(u)">
                  {{ u.role === 'admin' ? 'Remover admin' : 'Tornar admin' }}
                </button>
              }
            </div>
          } @empty {
            <p class="card empty">Nenhum usuário encontrado.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .option {
      cursor: default;
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip {
      margin-left: 0.3rem;
      vertical-align: 1px;
    }
  `,
})
export class Users {
  private api = inject(Api);
  private toast = inject(Toast);
  protected initials = initials;
  protected wa = whatsappLink;
  protected fmtPhone = formatPhone;
  private auth = inject(Auth);
  protected me = computed(() => this.auth.user()?.id);
  protected items = signal<User[] | null>(null);
  protected q = '';
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.load();
  }

  protected search() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(), 300);
  }

  private async load() {
    try {
      this.items.set(await this.api.users(this.q));
    } catch (e) {
      this.items.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected async toggleRole(u: User) {
    const role = u.role === 'admin' ? 'client' : 'admin';
    const msg = role === 'admin' ? `Dar acesso de administrador para ${u.name}?` : `Remover acesso de admin de ${u.name}?`;
    if (!confirm(msg)) return;
    try {
      const updated = await this.api.setRole(u.id, role);
      this.items.update((list) => list!.map((x) => (x.id === u.id ? updated : x)));
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }
}
