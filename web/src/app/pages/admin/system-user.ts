import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { Auth } from '../../core/auth';
import { actionText, ago, dateTime, deviceText, isAlert } from '../../core/audit-format';
import { formatMoney, formatPhone, initials, whatsappLink } from '../../core/format';
import { ROLE_LABEL, Role, SystemUser, SystemUserDetail } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';

/** Ficha de um usuário para o admin: dados, cargo, juntar contas, excluir e atividade. */
@Component({
  selector: 'app-system-user',
  imports: [FormsModule, Icon],
  template: `
    @if (detail(); as u) {
      <div class="head">
        <span class="avatar big">{{ initials(u.name) }}</span>
        <div class="grow">
          <h2>{{ u.name }}</h2>
          <div class="muted small ellipsis">{{ u.email || 'sem e-mail' }}</div>
          @if (u.phone) {
            @if (wa(u.phone); as link) {
              <a class="small strong" [href]="link" target="_blank" rel="noopener">{{ fmtPhone(u.phone) }}</a>
            } @else {
              <span class="small">{{ fmtPhone(u.phone) }}</span>
            }
          }
        </div>
        <span class="chip role" [class.staff]="u.role !== 'client'">{{ roleLabel[u.role] }}</span>
      </div>

      @switch (mode()) {
        @case ('view') {
          <h3>Cargo</h3>
          <div class="segmented" role="radiogroup" aria-label="Cargo">
            @for (r of roles; track r) {
              <button type="button" role="radio" [attr.aria-checked]="u.role === r" [class.on]="u.role === r"
                [disabled]="lockedRole() || saving()" (click)="setRole(r)">{{ roleLabel[r] }}</button>
            }
          </div>
          <p class="muted small hint">
            @if (u.id === me()) {
              Esta é a sua conta: o seu cargo não muda por aqui.
            } @else if (u.systemAdmin) {
              Admin do sistema (definido no servidor): o cargo é fixo.
            } @else {
              <strong>Dona</strong>: agenda, serviços, equipe, clientes e ajustes.
              <strong>Admin</strong>: tudo isso e mais usuários, cargos, logs e dados.
            }
          </p>

          <h3>Conta</h3>
          <dl class="facts">
            <div><dt>Entra com</dt><dd>{{ logins(u) }}</dd></div>
            <div><dt>Criada em</dt><dd>{{ dateTime(u.createdAt) }}</dd></div>
            <div><dt>Último acesso</dt><dd>{{ u.lastLoginAt ? dateTime(u.lastLoginAt) + ' (' + ago(u.lastLoginAt) + ')' : 'nunca entrou' }}</dd></div>
          </dl>

          <h3>Aparelhos conectados ({{ u.sessions.length }})</h3>
          <ul class="logs">
            @for (s of u.sessions; track s.id) {
              <li>
                <div class="row-top">
                  <span class="strong">{{ deviceText(s.userAgent) }}</span>
                  @if (s.current) { <span class="muted small">este aparelho</span> }
                  <span class="muted small nowrap">visto {{ ago(s.lastSeenAt) }}</span>
                </div>
                <div class="muted tiny">desde {{ dateTime(s.createdAt) }}{{ s.ip ? ' · ' + s.ip : '' }}</div>
              </li>
            } @empty {
              <li class="muted small">Nenhum aparelho conectado.</li>
            }
          </ul>
          @if (otherSessions() > 0) {
            <button type="button" class="btn ghost block sm-top" [disabled]="saving()" (click)="logoutAll()">
              <app-icon name="logout" /> Desconectar de {{ u.id === me() ? 'outros aparelhos' : 'todos os aparelhos' }}
            </button>
          }

          <h3>Agendamentos</h3>
          <div class="nums">
            <div><b>{{ u.stats.total }}</b><span>no total</span></div>
            <div><b>{{ u.stats.upcoming }}</b><span>próximos</span></div>
            <div><b>{{ u.stats.completed }}</b><span>concluídos</span></div>
            <div><b>{{ u.stats.cancelled }}</b><span>cancelados</span></div>
            <div><b>{{ u.stats.noShow }}</b><span>faltas</span></div>
            <div><b>{{ money(u.stats.spentCents) }}</b><span>gasto</span></div>
          </div>
          @if (u.stats.lastVisit) {
            <p class="muted small">Última visita: {{ dateTime(u.stats.lastVisit) }}</p>
          }

          <h3>Atividade recente</h3>
          <ul class="logs">
            @for (l of u.logs; track l.id) {
              <li [class.alert]="isAlert(l)">
                <div class="row-top">
                  <span class="strong">{{ actionText(l) }}</span>
                  <span class="muted small nowrap">{{ dateTime(l.at) }}</span>
                </div>
                @if (l.target) { <div class="small ellipsis">{{ l.target }}</div> }
                <div class="muted tiny">{{ deviceText(l.userAgent) }}{{ l.ip ? ' · ' + l.ip : '' }}</div>
              </li>
            } @empty {
              <li class="muted small">Nenhuma atividade registrada ainda.</li>
            }
          </ul>

          @if (u.id !== me() && !u.systemAdmin) {
            <div class="actions">
              <button type="button" class="btn ghost block" (click)="mode.set('merge')">
                <app-icon name="users" /> Juntar com outra conta
              </button>
              <button type="button" class="btn ghost block danger-text" (click)="mode.set('delete')">
                <app-icon name="trash" /> Excluir conta
              </button>
            </div>
          }
        }

        @case ('merge') {
          <h3>Juntar contas</h3>
          <p class="small">
            Escolha a <strong>outra conta</strong> desta mesma pessoa. Os agendamentos, o telefone e as formas de
            entrar dela vêm para <strong>{{ u.name }}</strong>, e a outra conta é apagada.
          </p>
          <div class="search">
            <app-icon name="search" />
            <input type="search" placeholder="Buscar nome, e-mail ou WhatsApp" autocomplete="off"
              [(ngModel)]="mergeQ" (ngModelChange)="searchMerge()" aria-label="Buscar conta" />
          </div>
          <div class="stack picks">
            @for (c of mergeResults(); track c.id) {
              <button type="button" class="option" [class.selected]="mergePick()?.id === c.id" (click)="mergePick.set(c)">
                <span class="avatar">{{ initials(c.name) }}</span>
                <div class="grow">
                  <div class="title">{{ c.name }}</div>
                  <div class="muted small ellipsis">{{ c.email || fmtPhone(c.phone) || 'sem contato' }} · {{ c.appointments ?? 0 }} agend.</div>
                </div>
              </button>
            }
          </div>
          @if (mergePick(); as p) {
            <p class="confirm">Juntar <strong>{{ p.name }}</strong> em <strong>{{ u.name }}</strong>? Não dá para desfazer.</p>
          }
          <div class="actions">
            <button type="button" class="btn block" [disabled]="!mergePick() || saving()" (click)="merge()">
              {{ saving() ? 'Juntando…' : 'Juntar contas' }}
            </button>
            <button type="button" class="btn ghost block" (click)="back()">Voltar</button>
          </div>
        }

        @case ('delete') {
          <h3>Excluir conta</h3>
          <p class="confirm">
            Excluir <strong>{{ u.name }}</strong> e todo o histórico ({{ u.stats.total }} agendamentos)?
            Use isto para pedidos de exclusão de dados. Não dá para desfazer.
          </p>
          <div class="actions">
            <button type="button" class="btn danger block" [disabled]="saving()" (click)="remove()">
              {{ saving() ? 'Excluindo…' : 'Sim, excluir' }}
            </button>
            <button type="button" class="btn ghost block" (click)="back()">Voltar</button>
          </div>
        }
      }
    } @else {
      <div class="spinner"></div>
    }
  `,
  styles: `
    :host {
      display: block;
      padding-bottom: 0.75rem;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.25rem 0 1rem;
      border-bottom: 1px solid var(--border);
    }
    .head .grow {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .head h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    .avatar.big {
      width: 3.5rem;
      height: 3.5rem;
      font-size: 1.05rem;
    }
    .chip.role {
      align-self: flex-start;
      background: var(--soft);
      color: var(--muted);
    }
    .chip.role.staff {
      background: var(--ink);
      color: var(--on-ink);
    }
    h3 {
      margin: 1.25rem 0 0.5rem;
      font-size: 0.95rem;
    }
    .hint {
      margin: 0.5rem 0 0;
      line-height: 1.45;
    }
    .facts {
      display: grid;
      gap: 0.4rem;
      margin: 0;
    }
    .facts div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .facts dt {
      color: var(--muted);
    }
    .facts dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .nums {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.5rem;
    }
    .nums div {
      display: grid;
      padding: 0.6rem 0.7rem;
      border-radius: 14px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .nums b {
      font-size: 1.05rem;
    }
    .nums span {
      color: var(--muted);
      font-size: 0.75rem;
    }
    .logs {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .logs li {
      padding: 0.55rem 0.7rem;
      border-left: 3px solid var(--sand);
      border-radius: 4px 12px 12px 4px;
      background: var(--surface);
    }
    .logs li.alert {
      border-left-color: var(--danger);
    }
    .row-top {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .strong {
      font-weight: 700;
    }
    .tiny {
      font-size: 0.72rem;
    }
    .nowrap {
      white-space: nowrap;
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions {
      display: grid;
      gap: 0.5rem;
      margin-top: 1.25rem;
    }
    .actions app-icon {
      width: 18px;
      height: 18px;
    }
    .sm-top {
      margin-top: 0.5rem;
    }
    .sm-top app-icon {
      width: 18px;
      height: 18px;
    }
    .danger-text {
      color: var(--danger);
    }
    .picks {
      margin-top: 0.75rem;
      max-height: 40dvh;
      overflow: auto;
    }
    .confirm {
      margin: 1rem 0 0;
      padding: 0.75rem 0.85rem;
      border-radius: 14px;
      background: var(--danger-soft);
      line-height: 1.45;
    }
    .spinner {
      margin: 2rem auto;
    }
  `,
})
export class SystemUserSheet {
  private api = inject(Api);
  private auth = inject(Auth);
  private toast = inject(Toast);
  readonly userId = input.required<string>();
  /** Algo mudou (cargo, junção, exclusão): a lista recarrega. `deleted` fecha a ficha. */
  readonly changed = output<{ deleted?: boolean }>();

  protected me = computed(() => this.auth.user()?.id);
  protected detail = signal<SystemUserDetail | null>(null);
  protected mode = signal<'view' | 'merge' | 'delete'>('view');
  protected saving = signal(false);
  protected roles: Role[] = ['client', 'owner', 'admin'];
  protected roleLabel = ROLE_LABEL;
  protected lockedRole = computed(() => {
    const u = this.detail();
    return !u || u.id === this.me() || u.systemAdmin;
  });

  protected otherSessions = computed(() => this.detail()?.sessions.filter((s) => !s.current).length ?? 0);

  protected mergeQ = '';
  protected mergeResults = signal<SystemUser[]>([]);
  protected mergePick = signal<SystemUser | null>(null);
  private timer?: ReturnType<typeof setTimeout>;

  protected initials = initials;
  protected wa = whatsappLink;
  protected fmtPhone = formatPhone;
  protected money = formatMoney;
  protected dateTime = dateTime;
  protected ago = ago;
  protected actionText = actionText;
  protected deviceText = deviceText;
  protected isAlert = isAlert;

  constructor() {
    effect(() => {
      const id = this.userId();
      this.detail.set(null);
      this.mode.set('view');
      this.load(id);
    });
  }

  private async load(id: string) {
    try {
      this.detail.set(await this.api.systemUser(id));
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected logins(u: SystemUserDetail) {
    const list = [u.hasPassword && 'e-mail e senha', u.hasGoogle && 'Google', u.hasApple && 'Apple'].filter(Boolean);
    return list.length ? list.join(', ') : 'não entra no app (cadastrada pelo salão)';
  }

  protected back() {
    this.mode.set('view');
    this.mergePick.set(null);
    this.mergeQ = '';
    this.mergeResults.set([]);
  }

  protected async setRole(role: Role) {
    const u = this.detail();
    if (!u || u.role === role || this.lockedRole()) return;
    if (role === 'admin' && !confirm(`Dar acesso total de admin para ${u.name}? Ela poderá ver logs e mudar cargos.`)) {
      return;
    }
    this.saving.set(true);
    try {
      const updated = await this.api.setRole(u.id, role);
      this.detail.set({ ...u, role: updated.role });
      this.toast.ok(`${u.name} agora é ${ROLE_LABEL[role].toLowerCase()}`);
      this.changed.emit({});
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async logoutAll() {
    const u = this.detail();
    if (!u) return;
    const who = u.id === this.me() ? 'dos seus outros aparelhos' : `de ${u.name} em todos os aparelhos`;
    if (!confirm(`Desconectar ${who}? Vai precisar entrar de novo.`)) return;
    this.saving.set(true);
    try {
      const r = await this.api.logoutEverywhere(u.id);
      this.toast.ok(`${r.revoked} ${r.revoked === 1 ? 'sessão encerrada' : 'sessões encerradas'}`);
      await this.load(u.id);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected searchMerge() {
    clearTimeout(this.timer);
    this.mergePick.set(null);
    this.timer = setTimeout(async () => {
      const q = this.mergeQ.trim();
      if (q.length < 2) return this.mergeResults.set([]);
      try {
        const list = await this.api.systemUsers(q);
        this.mergeResults.set(list.filter((x) => x.id !== this.userId()).slice(0, 8));
      } catch (e) {
        this.toast.error(errorMessage(e));
      }
    }, 250);
  }

  protected async merge() {
    const pick = this.mergePick();
    const u = this.detail();
    if (!pick || !u) return;
    this.saving.set(true);
    try {
      await this.api.mergeUser(pick.id, u.id);
      this.toast.ok(`Contas juntadas em ${u.name}`);
      this.back();
      await this.load(u.id);
      this.changed.emit({});
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove() {
    const u = this.detail();
    if (!u) return;
    this.saving.set(true);
    try {
      await this.api.deleteUser(u.id);
      this.toast.ok(`Conta de ${u.name} excluída`);
      this.changed.emit({ deleted: true });
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
