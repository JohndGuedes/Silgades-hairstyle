import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { formatPhone, initials } from '../../core/format';
import { Toast } from '../../core/toast';
import { maskPhone, nameError, phoneError } from '../../core/validation';
import { Icon, IconName } from '../../ui/icon';

interface MenuItem {
  icon: IconName;
  label: string;
  link: string;
}

@Component({
  selector: 'app-profile',
  imports: [FormsModule, RouterLink, Icon],
  template: `
    <div class="page">
      <div class="page-head"><h1>Perfil</h1></div>

      <div class="head">
        <span class="avatar big">{{ initials(auth.user()?.name ?? '?') }}</span>
        <h2>{{ auth.user()?.name }}</h2>
        <p class="muted">{{ phone$(auth.user()?.phone) || auth.user()?.email }}</p>
      </div>

      <nav class="card menu">
        @for (item of menu(); track item.link) {
          <a [routerLink]="item.link">
            <app-icon [name]="item.icon" />
            <span>{{ item.label }}</span>
            <app-icon class="chev" name="chevron-right" />
          </a>
        }
        <button type="button" (click)="editing.set(!editing())" [attr.aria-expanded]="editing()">
          <app-icon name="edit" />
          <span>Editar meus dados</span>
          <app-icon class="chev" [name]="editing() ? 'x' : 'chevron-right'" />
        </button>
        @if (editing()) {
          <form class="stack edit" (ngSubmit)="save()" #f="ngForm">
            <label class="field">
              <span>Nome</span>
              <input name="name" autocomplete="name" required [(ngModel)]="name" (ngModelChange)="formError.set('')" />
            </label>
            <label class="field">
              <span>WhatsApp</span>
              <input #phoneInput name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999"
                [ngModel]="phone" (ngModelChange)="setPhone($event, phoneInput)" />
            </label>
            @if (formError()) {
              <p class="form-error" role="alert">{{ formError() }}</p>
            }
            <button class="btn" type="submit" [disabled]="saving() || f.invalid">
              {{ saving() ? 'Salvando…' : 'Salvar' }}
            </button>
          </form>
        }
        <button type="button" class="logout" (click)="auth.logout()">
          <app-icon name="logout" />
          <span>Sair</span>
        </button>
      </nav>
    </div>
  `,
  styles: `
    .form-error {
      margin: 0;
      color: var(--danger);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .head {
      margin: 0.5rem 0 1.5rem;
      text-align: center;
    }
    .head h2 {
      margin: 0 0 0.15rem;
    }
    .head p {
      margin: 0;
    }
    .avatar.big {
      width: 92px;
      height: 92px;
      margin: 0 auto 0.85rem;
      font-size: 1.8rem;
      background: linear-gradient(145deg, var(--soft), var(--blush));
    }
    .menu {
      padding: 0.35rem 0;
    }
    .menu a,
    .menu > button {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      width: 100%;
      min-height: 54px;
      padding: 0 1rem;
      border: 0;
      border-bottom: 1px solid var(--border);
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: 600;
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    .menu span {
      flex: 1;
    }
    .menu app-icon {
      width: 20px;
      height: 20px;
      color: var(--brown);
    }
    .menu .chev {
      width: 16px;
      height: 16px;
      color: var(--muted);
    }
    .menu .logout {
      border-bottom: 0;
      color: var(--danger);
    }
    .menu .logout app-icon {
      color: var(--danger);
    }
    .edit {
      padding: 1rem;
      border-bottom: 1px solid var(--border);
      background: var(--bg);
    }
  `,
})
export class Profile {
  protected auth = inject(Auth);
  private api = inject(Api);
  private toast = inject(Toast);
  protected initials = initials;
  protected phone$ = formatPhone;
  protected name = this.auth.user()?.name ?? '';
  protected phone = maskPhone(this.auth.user()?.phone ?? '');
  protected formError = signal('');

  /** Formata o celular enquanto digita: (92) 99975-6394. */
  protected setPhone(v: string, el: HTMLInputElement) {
    this.formError.set('');
    this.phone = maskPhone(v);
    if (el.value !== this.phone) el.value = this.phone;
  }
  protected saving = signal(false);
  protected editing = signal(false);

  protected menu(): MenuItem[] {
    return this.auth.isAdmin()
      ? [
          { icon: 'calendar', label: 'Agenda do salão', link: '/admin/agenda' },
          { icon: 'settings', label: 'Ajustes do salão', link: '/admin/ajustes' },
          { icon: 'sparkle', label: 'Ver app como cliente', link: '/inicio' },
          { icon: 'calendar-check', label: 'Meus agendamentos', link: '/meus-horarios' },
        ]
      : [
          { icon: 'calendar-check', label: 'Meus agendamentos', link: '/meus-horarios' },
          { icon: 'sparkle', label: 'Serviços', link: '/inicio' },
        ];
  }

  protected async save() {
    const msg = nameError(this.name) ?? (this.phone.trim() ? phoneError(this.phone) : null);
    if (msg) {
      this.formError.set(msg);
      return;
    }
    this.saving.set(true);
    try {
      this.auth.setUser(await this.api.updateMe({ name: this.name, phone: this.phone || null }));
      this.toast.ok('Dados atualizados');
      this.editing.set(false);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
