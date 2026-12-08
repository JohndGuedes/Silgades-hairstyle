import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { formatPhone, initials } from '../../core/format';
import { Toast } from '../../core/toast';
import { maskPhone, nameError, phoneError } from '../../core/validation';
import { Icon, IconName } from '../../ui/icon';
import { BottomSheet } from '../../ui/bottom-sheet';
import { PushCard } from '../../ui/push-card';
import { cardDate } from '../../core/format';
import { Appointment, Role } from '../../core/models';

interface MenuItem {
  icon: IconName;
  label: string;
  link: string;
}

@Component({
  selector: 'app-profile',
  imports: [FormsModule, RouterLink, Icon, BottomSheet, PushCard],
  template: `
    <div class="page">
      <div class="page-head"><h1>Perfil</h1></div>

      <div class="head">
        <span class="avatar big">{{ initials(auth.user()?.name ?? '?') }}</span>
        <h2>{{ auth.user()?.name }}</h2>
        <p class="muted">{{ phone$(auth.user()?.phone) || auth.user()?.email }}</p>
      </div>

      @if (auth.canViewAs()) {
        <!-- Só no ambiente local: confere as telas de cada cargo sem trocar de conta. -->
        <div class="view-as">
          <p class="muted small">Ver o app como (só no local)</p>
          <div class="segmented" role="group" aria-label="Ver o app como">
            @for (v of views; track v.role) {
              <button type="button" [class.on]="auth.role() === v.role" [attr.aria-pressed]="auth.role() === v.role"
                (click)="auth.setViewAs(v.role)">{{ v.label }}</button>
            }
          </div>
        </div>
      }

      <app-push-card class="push" />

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

      <h2 class="group-title">Privacidade e dados</h2>
      <nav class="card menu">
        <button type="button" (click)="download()" [disabled]="downloading()">
          <app-icon name="list" />
          <span>{{ downloading() ? 'Preparando…' : 'Baixar meus dados' }}</span>
          <app-icon class="chev" name="chevron-right" />
        </button>
        <a routerLink="/salao">
          <app-icon name="pin" />
          <span>Endereço, horários e contato do salão</span>
          <app-icon class="chev" name="chevron-right" />
        </a>
        <a routerLink="/privacidade">
          <app-icon name="info" />
          <span>Política de privacidade</span>
          <app-icon class="chev" name="chevron-right" />
        </a>
        @if (auth.isStaff()) {
          <p class="staff-note muted small">
            Contas da equipe do salão não são excluídas por aqui. Para isso, fale com o admin.
          </p>
        } @else {
          <button type="button" class="logout" (click)="openDelete()">
            <app-icon name="trash" />
            <span>Excluir minha conta</span>
          </button>
        }
      </nav>
    </div>

    <app-bottom-sheet [open]="deleting()" label="Excluir minha conta" (closed)="deleting.set(false)">
      <div class="del">
        <h2>Excluir minha conta</h2>
        <p>Pela Lei Geral de Proteção de Dados (LGPD), você pode pedir a exclusão dos seus dados a qualquer momento. Ao confirmar, apagamos <strong>na hora</strong>:</p>
        <ul>
          <li>seu cadastro (nome, e-mail e WhatsApp) e a forma de entrar (senha ou Google);</li>
          <li>todo o seu histórico de agendamentos;</li>
          <li>seu nome, IP e aparelho dos registros do sistema.</li>
        </ul>
        @if (upcoming(); as list) {
          @if (list.length) {
            <div class="warn-box">
              <strong>{{ list.length === 1 ? 'Você tem 1 horário marcado' : 'Você tem ' + list.length + ' horários marcados' }}</strong>
              que {{ list.length === 1 ? 'será cancelado' : 'serão cancelados' }}:
              <ul>
                @for (a of list; track a.id) {
                  <li>{{ a.service.name }}, {{ cardDate(a.date, a.time) }}</li>
                }
              </ul>
            </div>
          }
        }
        <p class="muted small">
          Não dá para desfazer. Se quiser voltar depois, é só criar uma conta nova.
          Quer guardar uma cópia? <button type="button" class="link" (click)="download()">Baixe seus dados antes.</button>
        </p>

        <label class="field">
          <span>Quer contar o motivo? (opcional)</span>
          <textarea name="reason" rows="2" maxlength="500" [(ngModel)]="reason"></textarea>
        </label>
        <label class="field">
          <span>Para confirmar, digite <strong>EXCLUIR</strong></span>
          <input name="confirm" autocomplete="off" autocapitalize="characters" [(ngModel)]="confirmText" />
        </label>
        @if (deleteError()) {
          <p class="form-error" role="alert">{{ deleteError() }}</p>
        }
        <div class="del-actions">
          <button type="button" class="btn danger-solid block" [disabled]="!confirmOk() || removing()" (click)="deleteAccount()">
            {{ removing() ? 'Excluindo…' : 'Excluir minha conta' }}
          </button>
          <button type="button" class="btn ghost block" (click)="deleting.set(false)">Cancelar</button>
        </div>
      </div>
    </app-bottom-sheet>
  `,
  styles: `
    .push {
      margin-bottom: 1rem;
    }
    .view-as {
      margin-bottom: 1rem;
    }
    .view-as p {
      margin: 0 0 0.4rem;
      text-align: center;
    }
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
    .group-title {
      margin: 1.5rem 0 0.5rem 0.25rem;
      color: var(--muted);
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .menu > button:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .staff-note {
      margin: 0;
      padding: 0.85rem 1rem;
    }
    .del {
      padding-bottom: 0.75rem;
    }
    .del h2 {
      margin: 0.25rem 0 0.5rem;
      font-size: 1.2rem;
    }
    .del p,
    .del ul {
      line-height: 1.5;
    }
    .del ul {
      margin: 0 0 0.75rem;
      padding-left: 1.2rem;
    }
    .warn-box {
      margin: 0 0 0.75rem;
      padding: 0.75rem 0.85rem;
      border-radius: 14px;
      background: var(--danger-soft);
      line-height: 1.45;
    }
    .warn-box ul {
      margin: 0.35rem 0 0;
    }
    .link {
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font: inherit;
      font-weight: 700;
      text-decoration: underline;
      cursor: pointer;
    }
    .del .field {
      margin-top: 0.75rem;
    }
    .del-actions {
      display: grid;
      gap: 0.5rem;
      margin-top: 1rem;
    }
    .danger-solid {
      background: var(--danger);
      color: #fff;
    }
    .danger-solid:disabled {
      opacity: 0.45;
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
  protected views: { role: Role; label: string }[] = [
    { role: 'admin', label: 'Admin' },
    { role: 'owner', label: 'Dona' },
    { role: 'client', label: 'Cliente' },
  ];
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
    return this.auth.isStaff()
      ? [
          { icon: 'calendar', label: 'Agenda do salão', link: '/admin/agenda' },
          ...(this.auth.isAdmin()
            ? [
                { icon: 'sliders', label: 'Sistema: usuários, cargos e logs', link: '/admin/sistema' } as MenuItem,
                { icon: 'list', label: 'Clientes', link: '/admin/clientes' } as MenuItem,
              ]
            : []),
          { icon: 'settings', label: 'Ajustes do salão', link: '/admin/ajustes' },
          { icon: 'sparkle', label: 'Ver app como cliente', link: '/inicio' },
          { icon: 'calendar-check', label: 'Meus agendamentos', link: '/meus-horarios' },
        ]
      : [
          { icon: 'calendar-check', label: 'Meus agendamentos', link: '/meus-horarios' },
          { icon: 'sparkle', label: 'Serviços', link: '/inicio' },
        ];
  }

  // ---------- LGPD ----------
  protected cardDate = cardDate;
  protected deleting = signal(false);
  protected removing = signal(false);
  protected downloading = signal(false);
  protected deleteError = signal('');
  protected upcoming = signal<Appointment[] | null>(null);
  protected reason = '';
  protected confirmText = '';
  protected confirmOk = () => this.confirmText.trim().toUpperCase() === 'EXCLUIR';

  protected openDelete() {
    this.confirmText = '';
    this.reason = '';
    this.deleteError.set('');
    this.deleting.set(true);
    this.api
      .myAppointments()
      .then((list) => this.upcoming.set(list.filter((a) => a.status === 'booked' && Date.parse(a.startsAt) > Date.now())))
      .catch(() => this.upcoming.set([]));
  }

  /** Baixa um arquivo .json com tudo o que o salão guarda sobre a pessoa. */
  protected async download() {
    this.downloading.set(true);
    try {
      const data = await this.api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast.ok('Arquivo com seus dados baixado');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.downloading.set(false);
    }
  }

  protected async deleteAccount() {
    if (!this.confirmOk()) return;
    this.removing.set(true);
    this.deleteError.set('');
    try {
      await this.api.deleteMe(this.confirmText.trim(), this.reason.trim() || undefined);
      this.deleting.set(false);
      this.toast.ok('Sua conta e seus dados foram excluídos.');
      this.auth.logout(false);
    } catch (e) {
      this.deleteError.set(errorMessage(e));
    } finally {
      this.removing.set(false);
    }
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
