import { Component, computed, inject, signal } from '@angular/core';
import { Api, errorMessage } from '../../core/api';
import { dateTime } from '../../core/audit-format';
import { ServerInfo, TrafficInfo } from '../../core/models';
import { Toast } from '../../core/toast';
import { SYSTEM_STYLES } from './system-styles';

/** Aba Servidor: saúde da API e do banco, tráfego das últimas 24 h, tabelas, migrações e configuração. */
@Component({
  selector: 'app-system-server',
  template: `
    @if (server(); as s) {
      <h2 class="section">Status <small>atualizado {{ time(s.api.now) }}</small></h2>
      <div class="grid">
        <div class="stat dark"><b>No ar</b><span>API há {{ uptime(s.api.uptimeSec) }}</span></div>
        <div class="stat" [class.warn]="s.db.pingMs > 200"><b>{{ s.db.pingMs }} ms</b><span>resposta do banco</span></div>
        <div class="stat"><b>{{ s.api.memoryMb.rss }} MB</b><span>memória da API (heap {{ s.api.memoryMb.heapUsed }} MB)</span></div>
        <div class="stat"><b>{{ bytes(s.db.sizeBytes) }}</b><span>tamanho do banco · {{ s.db.connections }} conexões</span></div>
      </div>
      @if (clockSkew(); as skew) {
        <p class="warn-box small">Relógio da API e do banco diferem em {{ skew }} s.</p>
      }
    } @else {
      <div class="spinner"></div>
    }

    @if (traffic(); as t) {
      <h2 class="section">Tráfego <small>últimas 24 h</small></h2>
      <div class="grid three">
        <div class="stat"><b>{{ t.totals.n }}</b><span>requisições</span></div>
        <div class="stat"><b>{{ t.totals.avgMs }} ms</b><span>tempo médio</span></div>
        <div class="stat" [class.warn]="t.totals.p95Ms > 1000"><b>{{ t.totals.p95Ms }} ms</b><span>p95 (95% abaixo)</span></div>
        <div class="stat"><b>{{ t.totals.ips }}</b><span>IPs</span></div>
        <div class="stat"><b>{{ t.totals.users }}</b><span>contas</span></div>
        <div class="stat" [class.warn]="t.totals.errors > 0"><b>{{ t.totals.errors }}</b><span>erros 5xx</span></div>
      </div>

      @if (hours().length) {
        <div class="chart" role="img" [attr.aria-label]="'Requisições por hora, máximo ' + maxHour()">
          @for (h of hours(); track h.key) {
            <div class="col" [title]="h.label + 'h: ' + h.n + ' req.' + (h.errors ? ', ' + h.errors + ' erros' : '')">
              <div class="bar-wrap">
                <i class="bar" [style.height.%]="(h.n / maxHour()) * 100" [class.err]="h.errors > 0"></i>
              </div>
              <span class="lbl">{{ h.showLabel ? h.label : '' }}</span>
            </div>
          }
        </div>
      }

      @if (t.routes.length) {
        <h2 class="section">Rotas mais chamadas</h2>
        <div class="table-card">
          <table>
            <thead><tr><th>Rota</th><th class="num">Req.</th><th class="num">Média</th><th class="num">p95</th><th class="num">Erros</th></tr></thead>
            <tbody>
              @for (r of t.routes; track r.method + r.route) {
                <tr>
                  <td class="mono route"><b>{{ r.method }}</b> {{ r.route }}</td>
                  <td class="num">{{ r.n }}</td>
                  <td class="num">{{ r.avgMs }}</td>
                  <td class="num" [class.danger]="r.p95Ms > 1000">{{ r.p95Ms }}</td>
                  <td class="num" [class.danger]="r.errors > 0">{{ r.errors }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    }

    @if (server(); as s) {
      <h2 class="section">Configuração</h2>
      <div class="table-card">
        <table>
          <tbody>
            <tr><td>Login com Google</td><td class="num"><span class="flag" [class.on]="s.config.googleLogin">{{ s.config.googleLogin ? 'ligado' : 'desligado' }}</span></td></tr>
            <tr><td>Login com Apple</td><td class="num"><span class="flag" [class.on]="s.config.appleLogin">{{ s.config.appleLogin ? 'ligado' : 'desligado' }}</span></td></tr>
            <tr><td>E-mail (SMTP)</td><td class="num"><span class="flag" [class.on]="s.config.email">{{ s.config.email ? 'ligado' : 'desligado (códigos só no terminal)' }}</span></td></tr>
            <tr><td>Admin do sistema</td><td class="num"><span class="flag" [class.on]="s.config.systemAdmin">{{ s.config.systemAdmin ? 'definido' : 'não definido' }}</span></td></tr>
            <tr><td>Fuso do salão</td><td class="num">{{ s.config.salonTimezone }}</td></tr>
            <tr><td>Sites liberados (CORS)</td><td class="num mono small">@for (o of s.config.corsOrigins; track o) { <div>{{ o }}</div> }</td></tr>
          </tbody>
        </table>
      </div>

      <h2 class="section">Versões</h2>
      <div class="table-card">
        <table>
          <tbody>
            <tr><td>Node.js</td><td class="num mono">{{ s.api.node }}</td></tr>
            <tr><td>Sistema</td><td class="num mono">{{ s.api.platform }} · pid {{ s.api.pid }}</td></tr>
            <tr><td>Banco</td><td class="num mono">{{ s.db.version }}</td></tr>
            <tr><td>API iniciada</td><td class="num">{{ dateTime(s.api.startedAt) }}</td></tr>
          </tbody>
        </table>
      </div>

      <h2 class="section">Tabelas <small>{{ s.tables.length }}</small></h2>
      <div class="table-card">
        <table>
          <thead><tr><th>Tabela</th><th class="num">Linhas</th><th class="num">Tamanho</th></tr></thead>
          <tbody>
            @for (t of s.tables; track t.name) {
              <tr><td class="mono">{{ t.name }}</td><td class="num">{{ t.rows }}</td><td class="num">{{ bytes(t.size) }}</td></tr>
            }
          </tbody>
        </table>
      </div>

      <h2 class="section">Migrações <small>{{ s.migrations.length }} aplicadas</small></h2>
      <div class="table-card">
        <table>
          <tbody>
            @for (m of migrationsDesc(); track m.name) {
              <tr><td class="mono">{{ m.name }}</td><td class="num">{{ dateTime(m.appliedAt) }}</td></tr>
            }
          </tbody>
        </table>
      </div>

      <button type="button" class="btn ghost block more" [disabled]="loading()" (click)="reload()">
        {{ loading() ? 'Atualizando…' : 'Atualizar' }}
      </button>
    }
  `,
  styles:
    SYSTEM_STYLES +
    `
    .chart {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      align-items: end;
      gap: 3px;
      height: 120px;
      margin-top: 0.75rem;
      padding: 0.6rem 0.6rem 0.3rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .col {
      display: grid;
      grid-template-rows: 1fr auto;
      height: 100%;
      min-width: 0;
    }
    .bar-wrap {
      display: flex;
      align-items: flex-end;
    }
    .bar {
      display: block;
      width: 100%;
      min-height: 2px;
      border-radius: 3px 3px 0 0;
      background: var(--ink);
    }
    .bar.err {
      background: var(--danger);
    }
    .lbl {
      height: 0.9rem;
      color: var(--muted);
      font-size: 0.6rem;
      text-align: center;
    }
    td.danger {
      color: var(--danger);
      font-weight: 800;
    }
    .route {
      overflow-wrap: anywhere;
    }
    .flag {
      color: var(--muted);
      font-weight: 700;
    }
    .flag.on {
      color: var(--ok);
    }
    .warn-box {
      margin: 0.6rem 0 0;
      padding: 0.6rem 0.75rem;
      border-radius: 12px;
      background: var(--warn-soft);
      color: var(--warn);
    }
  `,
})
export class SystemServer {
  private api = inject(Api);
  private toast = inject(Toast);

  protected server = signal<ServerInfo | null>(null);
  protected traffic = signal<TrafficInfo | null>(null);
  protected loading = signal(false);
  protected dateTime = dateTime;

  /** 24 colunas (uma por hora), preenchendo as horas sem requisições com zero. */
  protected hours = computed(() => {
    const t = this.traffic();
    if (!t) return [];
    const byHour = new Map(t.hours.map((h) => [new Date(h.at).getTime(), h]));
    const now = new Date();
    now.setMinutes(0, 0, 0);
    return Array.from({ length: 24 }, (_, i) => {
      const at = new Date(now.getTime() - (23 - i) * 3_600_000);
      const h = byHour.get(at.getTime());
      const label = String(at.getHours()).padStart(2, '0');
      return { key: at.getTime(), label, n: h?.n ?? 0, errors: h?.errors ?? 0, showLabel: i % 4 === 3 };
    });
  });
  protected maxHour = computed(() => Math.max(1, ...this.hours().map((h) => h.n)));
  protected migrationsDesc = computed(() => [...(this.server()?.migrations ?? [])].reverse());
  protected clockSkew = computed(() => {
    const s = this.server();
    if (!s) return 0;
    const diff = Math.round(Math.abs(Date.parse(s.api.now) - Date.parse(s.db.now)) / 1000);
    return diff >= 5 ? diff : 0;
  });

  constructor() {
    this.reload();
  }

  async reload() {
    this.loading.set(true);
    try {
      const [server, traffic] = await Promise.all([this.api.serverInfo(), this.api.traffic()]);
      this.server.set(server);
      this.traffic.set(traffic);
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  protected uptime(sec: number) {
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d) return `${d} d ${h} h`;
    if (h) return `${h} h ${m} min`;
    return `${m} min`;
  }

  protected bytes(n: number) {
    if (n < 1024) return `${n} B`;
    if (n < 1048576) return `${Math.round(n / 1024)} KB`;
    return `${(n / 1048576).toFixed(1)} MB`;
  }
}
