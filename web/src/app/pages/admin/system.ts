import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { actionText, ago, dateTime, deviceText, isAlert } from '../../core/audit-format';
import { formatMoney, initials } from '../../core/format';
import { AuditEntry, LogKind, ROLE_LABEL, Role, SystemStats, SystemUser } from '../../core/models';
import { Toast } from '../../core/toast';
import { BottomSheet } from '../../ui/bottom-sheet';
import { Icon } from '../../ui/icon';
import { SystemUserSheet } from './system-user';
import { SystemAccess } from './system-access';
import { SystemRequests } from './system-requests';
import { SystemServer } from './system-server';

type Tab = 'dados' | 'usuarios' | 'acessos' | 'logs' | 'servidor';
const TABS: { id: Tab; label: string }[] = [
  { id: 'dados', label: 'Dados' },
  { id: 'usuarios', label: 'Usuários' },
  { id: 'acessos', label: 'Acessos' },
  { id: 'logs', label: 'Logs' },
  { id: 'servidor', label: 'Servidor' },
];
const PAGE = 50;

/** Painel do admin do sistema: dados gerais, usuários e cargos, e o log de acessos e ações. */
@Component({
  selector: 'app-system',
  imports: [FormsModule, Icon, BottomSheet, SystemUserSheet, SystemAccess, SystemRequests, SystemServer],
  template: `
    <div class="page">
      <div class="page-head"><h1>Sistema</h1></div>

      <div class="segmented tabs" role="tablist" aria-label="Seções">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [class.on]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">{{ t.label }}</button>
        }
      </div>

      @switch (tab()) {
        @case ('dados') {
          @if (stats(); as s) {
            <h2 class="section">Pessoas</h2>
            <div class="grid">
              <div class="stat"><b>{{ s.users.clients }}</b><span>clientes</span></div>
              <div class="stat"><b>{{ s.users.new30d }}</b><span>novas em 30 dias</span></div>
              <div class="stat"><b>{{ s.users.active7d }}</b><span>entraram em 7 dias</span></div>
              <div class="stat"><b>{{ s.users.owners + s.users.admins }}</b><span>equipe ({{ s.users.owners }} dona{{ s.users.owners === 1 ? '' : 's' }}, {{ s.users.admins }} admin)</span></div>
            </div>

            <h2 class="section">Agenda</h2>
            <div class="grid">
              <div class="stat dark"><b>{{ money(s.appointments.revenue30dCents) }}</b><span>atendido em 30 dias</span></div>
              <div class="stat"><b>{{ money(s.appointments.upcomingCents) }}</b><span>marcado à frente</span></div>
              <div class="stat"><b>{{ s.appointments.done30d }}</b><span>atendimentos em 30 dias</span></div>
              <div class="stat"><b>{{ s.appointments.upcoming }}</b><span>próximos horários</span></div>
              <div class="stat"><b>{{ s.appointments.cancelled30d }}</b><span>cancelados em 30 dias</span></div>
              <div class="stat"><b>{{ s.appointments.noShow30d }}</b><span>faltas em 30 dias</span></div>
            </div>
            <p class="muted small note">Valores pelo preço de cada agendamento (o pagamento é no salão).</p>

            @if (s.topServices.length) {
              <h2 class="section">Mais pedidos (90 dias)</h2>
              <div class="bars">
                @for (t of s.topServices; track t.name) {
                  <div class="bar-row">
                    <span class="ellipsis">{{ t.name }}</span>
                    <span class="bar"><i [style.width.%]="(t.n / s.topServices[0].n) * 100"></i></span>
                    <b>{{ t.n }}</b>
                  </div>
                }
              </div>
            }

            <h2 class="section">Acessos</h2>
            <div class="grid">
              <div class="stat"><b>{{ s.logins7d.ok }}</b><span>entradas em 7 dias</span></div>
              <div class="stat" [class.warn]="s.logins7d.failed > 0"><b>{{ s.logins7d.failed }}</b><span>senhas erradas em 7 dias</span></div>
              <div class="stat"><b>{{ s.users.google }}</b><span>usam Google</span></div>
              <div class="stat"><b>{{ s.users.noLogin }}</b><span>cadastradas pelo salão</span></div>
            </div>
          } @else {
            <div class="spinner"></div>
          }
        }

        @case ('usuarios') {
          <div class="search">
            <app-icon name="search" />
            <input type="search" placeholder="Buscar por nome, e-mail ou WhatsApp" autocomplete="off"
              aria-label="Buscar usuário" [(ngModel)]="q" (ngModelChange)="searchUsers()" />
          </div>
          <div class="filters" role="group" aria-label="Filtrar por cargo">
            @for (f of roleFilters; track f.label) {
              <button type="button" class="filter" [class.on]="roleFilter() === f.role" (click)="setRoleFilter(f.role)">
                {{ f.label }}
              </button>
            }
          </div>

          @if (users() === null) {
            <div class="spinner"></div>
          } @else {
            <div class="stack list">
              @for (u of users(); track u.id) {
                <button type="button" class="option" (click)="openUser.set(u.id)">
                  <span class="avatar">{{ initials(u.name) }}</span>
                  <div class="grow">
                    <div class="title">
                      {{ u.name }}
                      @if (u.role !== 'client') { <span class="chip staff">{{ roleLabel[u.role] }}</span> }
                    </div>
                    <div class="muted small ellipsis">{{ u.email || 'sem e-mail' }}</div>
                    <div class="muted tiny">
                      {{ u.appointments ?? 0 }} agend. · {{ u.lastLoginAt ? 'entrou ' + ago(u.lastLoginAt) : 'nunca entrou' }}
                    </div>
                  </div>
                  <app-icon name="chevron-right" class="go" />
                </button>
              } @empty {
                <p class="card empty">Nenhum usuário encontrado.</p>
              }
            </div>
          }
        }

        @case ('acessos') {
          <app-system-access (openUser)="openUser.set($event)" />
        }

        @case ('servidor') {
          <app-system-server />
        }

        @case ('logs') {
          <div class="segmented sub" role="tablist" aria-label="Tipo de log">
            <button type="button" role="tab" [class.on]="logView() === 'acoes'" (click)="setLogView('acoes')">Ações</button>
            <button type="button" role="tab" [class.on]="logView() === 'requisicoes'" (click)="setLogView('requisicoes')">Requisições da API</button>
          </div>
          @if (logView() === 'requisicoes') {
            <app-system-requests />
          } @else {
          <div class="filters" role="group" aria-label="Filtrar logs">
            @for (f of logFilters; track f.label) {
              <button type="button" class="filter" [class.on]="logKind() === f.kind" (click)="setLogKind(f.kind)">
                {{ f.label }}
              </button>
            }
          </div>

          @if (logs() === null) {
            <div class="spinner"></div>
          } @else {
            <ul class="logs">
              @for (l of logs(); track l.id) {
                <li [class.alert]="isAlert(l)">
                  <div class="row-top">
                    <button type="button" class="who" [disabled]="!l.userId" (click)="l.userId && openUser.set(l.userId)">
                      {{ l.userName || 'Alguém' }}
                    </button>
                    @if (l.userRole && l.userRole !== 'client') { <span class="chip staff">{{ roleLabel[l.userRole] }}</span> }
                    <span class="spacer"></span>
                    <span class="muted small nowrap">{{ dateTime(l.at) }}</span>
                  </div>
                  <div class="what">{{ actionText(l) }}</div>
                  @if (l.target) { <div class="small ellipsis">{{ l.target }}</div> }
                  <div class="muted tiny">{{ deviceText(l.userAgent) }}{{ l.ip ? ' · ' + l.ip : '' }}</div>
                </li>
              } @empty {
                <li class="card empty">Nada registrado ainda.</li>
              }
            </ul>
            @if (moreLogs()) {
              <button type="button" class="btn ghost block more" [disabled]="loadingLogs()" (click)="loadLogs(true)">
                {{ loadingLogs() ? 'Carregando…' : 'Carregar mais' }}
              </button>
            }
          }
          }
        }
      }
    </div>

    <app-bottom-sheet [open]="!!openUser()" label="Usuário" (closed)="openUser.set(null)">
      @if (openUser(); as id) {
        <app-system-user [userId]="id" (changed)="onUserChanged($event)" />
      }
    </app-bottom-sheet>
  `,
  styles: `
    .tabs {
      margin-bottom: 1rem;
    }
    .tabs button {
      min-width: 0;
      padding: 0 0.2rem;
      font-size: 0.82rem;
    }
    .sub {
      margin-bottom: 0.25rem;
    }
    .sub button {
      min-height: 34px;
      font-size: 0.85rem;
    }
    .section {
      margin: 1.25rem 0 0.6rem;
      font-size: 1rem;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.6rem;
    }
    .stat {
      display: grid;
      gap: 0.15rem;
      padding: 0.85rem 0.9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .stat b {
      font-size: 1.35rem;
      line-height: 1.15;
    }
    .stat span {
      color: var(--muted);
      font-size: 0.8rem;
      line-height: 1.3;
    }
    .stat.dark {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .stat.dark span {
      color: rgb(235 228 225 / 75%);
    }
    .stat.warn b {
      color: var(--danger);
    }
    .note {
      margin: 0.5rem 0 0;
    }
    .bars {
      display: grid;
      gap: 0.5rem;
    }
    .bar-row {
      display: grid;
      grid-template-columns: minmax(0, 9rem) 1fr 2rem;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.9rem;
    }
    .bar-row b {
      text-align: right;
    }
    .bar {
      height: 10px;
      border-radius: 999px;
      background: var(--soft);
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--ink);
    }
    .filters {
      display: flex;
      gap: 0.4rem;
      margin: 0.75rem 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .filter {
      flex: none;
      padding: 0.4rem 0.85rem;
      border: 1px solid var(--sand);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
    }
    .filter.on {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .chip.staff {
      margin-left: 0.3rem;
      padding: 0.1rem 0.55rem;
      background: var(--ink);
      color: var(--on-ink);
      vertical-align: 1px;
    }
    .go {
      flex: none;
      width: 18px;
      height: 18px;
      color: var(--muted);
    }
    .tiny {
      font-size: 0.72rem;
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .nowrap {
      white-space: nowrap;
    }
    .logs {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .logs > li:not(.empty) {
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--border);
      border-left: 3px solid var(--sand);
      border-radius: 6px var(--radius) var(--radius) 6px;
      background: var(--surface);
    }
    .logs > li.alert {
      border-left-color: var(--danger);
    }
    .row-top {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
    }
    .row-top .chip {
      margin: 0;
    }
    .spacer {
      flex: 1;
    }
    .who {
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: 800;
      text-align: left;
      cursor: pointer;
    }
    .who:disabled {
      cursor: default;
    }
    .what {
      font-weight: 600;
    }
    .more {
      margin-top: 0.75rem;
    }
    .list {
      margin-top: 0.25rem;
    }
  `,
})
export class SystemPage {
  private api = inject(Api);
  private toast = inject(Toast);

  protected tab = signal<Tab>(
    TABS.some((t) => t.id === sessionStorage.getItem('system-tab')) ? (sessionStorage.getItem('system-tab') as Tab) : 'dados',
  );
  protected stats = signal<SystemStats | null>(null);

  protected users = signal<SystemUser[] | null>(null);
  protected q = '';
  protected roleFilter = signal<Role | undefined>(undefined);
  protected roleFilters: { label: string; role?: Role }[] = [
    { label: 'Todos' },
    { label: 'Admin', role: 'admin' },
    { label: 'Dona', role: 'owner' },
    { label: 'Clientes', role: 'client' },
  ];
  private timer?: ReturnType<typeof setTimeout>;

  protected logs = signal<AuditEntry[] | null>(null);
  protected logKind = signal<LogKind | undefined>(undefined);
  protected moreLogs = signal(false);
  protected loadingLogs = signal(false);
  protected logFilters: { label: string; kind?: LogKind }[] = [
    { label: 'Tudo' },
    { label: 'Acessos', kind: 'login' },
    { label: 'Agenda', kind: 'agenda' },
    { label: 'Salão', kind: 'salao' },
    { label: 'Usuários', kind: 'usuarios' },
  ];

  protected openUser = signal<string | null>(null);
  protected tabs = TABS;
  protected logView = signal<'acoes' | 'requisicoes'>('acoes');

  protected roleLabel = ROLE_LABEL;
  protected initials = initials;
  protected money = formatMoney;
  protected dateTime = dateTime;
  protected ago = ago;
  protected actionText = actionText;
  protected deviceText = deviceText;
  protected isAlert = isAlert;

  constructor() {
    this.go(this.tab());
  }

  protected go(tab: Tab) {
    this.tab.set(tab);
    sessionStorage.setItem('system-tab', tab);
    if (tab === 'dados') this.loadStats();
    if (tab === 'usuarios') this.loadUsers();
    if (tab === 'logs') this.loadLogs();
  }

  private async loadStats() {
    try {
      this.stats.set(await this.api.systemStats());
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected searchUsers() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.loadUsers(), 300);
  }

  protected setRoleFilter(role?: Role) {
    this.roleFilter.set(role);
    this.loadUsers();
  }

  private async loadUsers() {
    try {
      this.users.set(await this.api.systemUsers(this.q, this.roleFilter()));
    } catch (e) {
      this.users.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected setLogView(v: 'acoes' | 'requisicoes') {
    this.logView.set(v);
    if (v === 'acoes') this.setLogKind(this.logKind());
  }

  protected setLogKind(kind?: LogKind) {
    this.logKind.set(kind);
    this.logs.set(null);
    this.loadLogs();
  }

  /** `more`: continua a partir do último log da lista. */
  protected async loadLogs(more = false) {
    this.loadingLogs.set(true);
    try {
      const current = more ? (this.logs() ?? []) : [];
      const page = await this.api.logs({
        kind: this.logKind(),
        before: more ? current.at(-1)?.id : undefined,
        limit: PAGE,
      });
      this.logs.set([...current, ...page]);
      this.moreLogs.set(page.length === PAGE);
    } catch (e) {
      this.logs.set(this.logs() ?? []);
      this.toast.error(errorMessage(e));
    } finally {
      this.loadingLogs.set(false);
    }
  }

  protected onUserChanged(e: { deleted?: boolean }) {
    if (e.deleted) this.openUser.set(null);
    if (this.tab() === 'usuarios') this.loadUsers();
    if (this.tab() === 'logs') this.setLogKind(this.logKind());
  }
}
