import { Component, inject, output, signal } from '@angular/core';
import { Api, errorMessage } from '../../core/api';
import { ago, dateTime, deviceText } from '../../core/audit-format';
import { ROLE_LABEL, SecurityInfo, SessionInfo } from '../../core/models';
import { Toast } from '../../core/toast';
import { SYSTEM_STYLES } from './system-styles';

const METHOD: Record<string, string> = {
  email: 'senha',
  google: 'Google',
  apple: 'Apple',
  reset: 'troca de senha',
  refresh: 'sessão antiga',
};

/** Aba Acessos: quem está conectado (e onde), encerrar sessões e sinais de ataque. */
@Component({
  selector: 'app-system-access',
  template: `
    <h2 class="section">
      Sessões {{ showAll() ? '(últimas 200)' : 'ativas' }}
      <small>{{ sessions()?.length ?? '' }}</small>
    </h2>
    <div class="filters">
      <button type="button" class="filter" [class.on]="!showAll()" (click)="setAll(false)">Ativas</button>
      <button type="button" class="filter" [class.on]="showAll()" (click)="setAll(true)">Todas</button>
    </div>

    @if (sessions() === null) {
      <div class="spinner"></div>
    } @else {
      <ul class="list">
        @for (s of sessions(); track s.id) {
          <li [class.ok]="s.active && fresh(s.lastSeenAt)" [class.warn]="!s.active">
            <div class="row-top">
              <button type="button" class="who" (click)="s.userId && openUser.emit(s.userId)">{{ s.userName }}</button>
              @if (s.userRole && s.userRole !== 'client') { <span class="chip staff">{{ roleLabel[s.userRole] }}</span> }
              @if (s.current) { <span class="chip">este aparelho</span> }
              <span class="spacer"></span>
              @if (s.active && !s.current) {
                <button type="button" class="end-btn" [disabled]="busy() === s.id" (click)="revoke(s)">Encerrar</button>
              }
            </div>
            <div class="small">
              {{ deviceText(s.userAgent) }} · entrou com {{ method(s.method) }}{{ s.remember === false ? ' (sem manter conectado)' : '' }}
            </div>
            <div class="muted tiny">
              @if (s.active) {
                visto {{ ago(s.lastSeenAt) }} · desde {{ dateTime(s.createdAt) }}
              } @else if (s.revokedAt) {
                encerrada em {{ dateTime(s.revokedAt) }}
              } @else {
                expirada
              }
              {{ s.ip ? ' · ' + s.ip : '' }}
            </div>
          </li>
        } @empty {
          <li class="card empty">Ninguém conectado.</li>
        }
      </ul>
      <p class="muted tiny note">
        Verde: usado nos últimos 15 min. Quem entrou antes desta versão aparece aqui ao abrir o app de novo.
      </p>
    }

    @if (security(); as sec) {
      <h2 class="section">Últimas 24 h</h2>
      <div class="grid">
        <div class="stat" [class.warn]="sec.statuses24h.unauthorized > 20">
          <b>{{ sec.statuses24h.unauthorized }}</b><span>sem login / sessão caiu (401)</span>
        </div>
        <div class="stat" [class.warn]="sec.statuses24h.forbidden > 0">
          <b>{{ sec.statuses24h.forbidden }}</b><span>acesso negado (403)</span>
        </div>
        <div class="stat" [class.warn]="sec.statuses24h.rateLimited > 0">
          <b>{{ sec.statuses24h.rateLimited }}</b><span>bloqueados por excesso (429)</span>
        </div>
        <div class="stat" [class.warn]="sec.statuses24h.serverErrors > 0">
          <b>{{ sec.statuses24h.serverErrors }}</b><span>erros do servidor (5xx)</span>
        </div>
      </div>

      <h2 class="section">Senhas erradas por IP <small>7 dias</small></h2>
      @if (sec.failedByIp.length) {
        <div class="table-card">
          <table>
            <thead><tr><th>IP</th><th>Contas</th><th class="num">Vezes</th><th class="num">Última</th></tr></thead>
            <tbody>
              @for (f of sec.failedByIp; track f.ip) {
                <tr>
                  <td class="mono">{{ f.ip || '?' }}</td>
                  <td>{{ (f.users ?? []).join(', ') }}</td>
                  <td class="num" [class.danger]="f.n >= 5">{{ f.n }}</td>
                  <td class="num">{{ ago(f.last) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="muted small">Nenhuma senha errada.</p>
      }

      <h2 class="section">IPs que mais acessam <small>24 h</small></h2>
      @if (sec.topIps24h.length) {
        <div class="table-card">
          <table>
            <thead><tr><th>IP</th><th class="num">Req.</th><th class="num">Contas</th><th class="num">Erros</th></tr></thead>
            <tbody>
              @for (t of sec.topIps24h; track t.ip) {
                <tr>
                  <td class="mono">{{ t.ip || '?' }}</td>
                  <td class="num">{{ t.n }}</td>
                  <td class="num">{{ t.users }}</td>
                  <td class="num" [class.danger]="t.errors > 20">{{ t.errors }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="muted small">Sem acessos registrados.</p>
      }
      <p class="muted tiny note">Pela internet, o IP é o real do aparelho (vem pelo túnel da Cloudflare). ::1 é o próprio servidor.</p>
    }
  `,
  styles:
    SYSTEM_STYLES +
    `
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
    .note {
      margin: 0.5rem 0 0;
    }
    td.mono {
      max-width: 9rem;
      overflow-wrap: anywhere;
      word-break: break-all;
    }
    td.danger {
      color: var(--danger);
      font-weight: 800;
    }
  `,
})
export class SystemAccess {
  private api = inject(Api);
  private toast = inject(Toast);
  readonly openUser = output<string>();

  protected sessions = signal<SessionInfo[] | null>(null);
  protected security = signal<SecurityInfo | null>(null);
  protected showAll = signal(false);
  protected busy = signal<string | null>(null);

  protected roleLabel = ROLE_LABEL;
  protected ago = ago;
  protected dateTime = dateTime;
  protected deviceText = deviceText;

  constructor() {
    this.reload();
  }

  reload() {
    this.loadSessions();
    this.api
      .security()
      .then((s) => this.security.set(s))
      .catch((e) => this.toast.error(errorMessage(e)));
  }

  protected method = (m: string | null) => (m ? (METHOD[m] ?? m) : '?');
  protected fresh = (iso: string) => Date.now() - Date.parse(iso) < 15 * 60_000;

  protected setAll(all: boolean) {
    this.showAll.set(all);
    this.sessions.set(null);
    this.loadSessions();
  }

  private async loadSessions() {
    try {
      this.sessions.set(await this.api.sessions({ all: this.showAll() }));
    } catch (e) {
      this.sessions.set([]);
      this.toast.error(errorMessage(e));
    }
  }

  protected async revoke(s: SessionInfo) {
    if (!confirm(`Encerrar a sessão de ${s.userName} (${deviceText(s.userAgent)})? O aparelho vai pedir login de novo.`)) {
      return;
    }
    this.busy.set(s.id);
    try {
      await this.api.revokeSession(s.id);
      this.toast.ok('Sessão encerrada');
      await this.loadSessions();
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
}
