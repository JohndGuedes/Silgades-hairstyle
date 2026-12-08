import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { formatPhone, shortDate, todayStr } from '../../core/format';
import { Appointment, Closure, Settings } from '../../core/models';
import { Toast } from '../../core/toast';
import { maskPhone } from '../../core/validation';
import { Icon } from '../../ui/icon';
import { WA_DEFAULTS, WA_FIELDS, WaKind, waTemplate } from '../../core/whatsapp';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink, Icon],
  template: `
    <div class="page">
      <div class="page-head"><h1>Ajustes</h1></div>

      @if (s(); as s) {
        <form class="stack" (ngSubmit)="save(s)" #f="ngForm">
          <h2 class="group">Agenda</h2>
          <div class="card stack">
            <label class="field">
              <span>Nome do salão</span>
              <input name="salonName" required [(ngModel)]="s.salonName" />
            </label>

            <label class="field">
              <span>Intervalo entre horários</span>
              <select name="slot" [(ngModel)]="s.slotIntervalMin">
                @for (m of [10, 15, 20, 30, 45, 60]; track m) {
                  <option [ngValue]="m">A cada {{ m }} min</option>
                }
              </select>
              <span class="muted small hint">Ex.: com 30 min os horários aparecem como 09:00, 09:30, 10:00…</span>
            </label>

            <div class="grid-2">
              <label class="field">
                <span>Antecedência mínima (h)</span>
                <input name="adv" type="number" min="0" step="0.5" inputmode="decimal" required
                  [ngModel]="s.minAdvanceMin / 60" (ngModelChange)="s.minAdvanceMin = toMin($event)" />
              </label>
              <label class="field">
                <span>Agenda aberta por (dias)</span>
                <input name="days" type="number" min="1" max="365" inputmode="numeric" required
                  [(ngModel)]="s.maxDaysAhead" />
              </label>
            </div>

            <label class="field">
              <span>Cliente pode cancelar até (h antes)</span>
              <input name="cancel" type="number" min="0" step="0.5" inputmode="decimal" required
                [ngModel]="s.cancelLimitMin / 60" (ngModelChange)="s.cancelLimitMin = toMin($event)" />
            </label>
            <p class="muted small" style="margin: 0">Fuso horário: {{ s.timezone }}</p>
          </div>

          <h2 class="group">Página do salão <a class="see" routerLink="/salao">Ver página</a></h2>
          <div class="card stack">
            <label class="field">
              <span>Endereço</span>
              <input name="address" autocomplete="street-address" placeholder="Rua, número, bairro, cidade"
                [(ngModel)]="s.address" />
              <span class="muted small hint">Aparece com o mapa e o botão "Como chegar".</span>
            </label>
            <div class="grid-2">
              <label class="field">
                <span>WhatsApp do salão</span>
                <input #wa name="whatsapp" type="tel" inputmode="tel" placeholder="(92) 99999-9999"
                  [ngModel]="waPhone" (ngModelChange)="setWa($event, wa, s)" />
              </label>
              <label class="field">
                <span>Instagram</span>
                <input name="instagram" placeholder="@salao" autocapitalize="off" [(ngModel)]="s.instagram" />
              </label>
            </div>
            <label class="field">
              <span>Sobre o salão</span>
              <textarea name="about" rows="3" maxlength="800" placeholder="Uma frase sobre o salão, especialidades…"
                [(ngModel)]="s.about"></textarea>
            </label>
            <p class="muted small" style="margin: 0">
              O horário de funcionamento vem da jornada da equipe (em Equipe).
            </p>
          </div>

          <h2 class="group">Pagamento por Pix</h2>
          <div class="card stack">
            <label class="field">
              <span>Chave Pix</span>
              <input name="pixKey" maxlength="100" autocapitalize="off" autocomplete="off" spellcheck="false"
                placeholder="Aleatória, e-mail, CPF/CNPJ ou +55 celular" [(ngModel)]="s.pixKey" />
              <span class="muted small hint">Vazio: as clientes só veem a opção de pagar no salão.</span>
            </label>
            <div class="grid-2">
              <label class="field">
                <span>Nome de quem recebe</span>
                <input name="pixName" maxlength="25" [(ngModel)]="s.pixName" />
              </label>
              <label class="field">
                <span>Cidade</span>
                <input name="pixCity" maxlength="15" [(ngModel)]="s.pixCity" />
              </label>
            </div>
            <p class="muted small" style="margin: 0">
              Use o nome do titular da conta, como aparece no comprovante: o app compara os dois. A cliente anexa o
              comprovante e o app confere valor, nome e data, mas não é avisado pelo banco. Veja se o dinheiro caiu e
              confirme na ficha do agendamento.
            </p>
          </div>

          <h2 class="group">Avisos por e-mail</h2>
          <div class="card stack">
            <label class="toggle">
              <input type="checkbox" name="emailClients" [(ngModel)]="s.emailClients" />
              <span>
                <strong>E-mails para as clientes</strong>
                <small>Confirmação ao agendar, remarcação, cancelamento e lembrete 24 h antes.</small>
              </span>
            </label>
            <label class="toggle">
              <input type="checkbox" name="notifyStaff" [(ngModel)]="s.notifyStaff" />
              <span>
                <strong>Avisar a dona</strong>
                <small>Um e-mail quando uma cliente agenda, remarca ou cancela pelo app.</small>
              </span>
            </label>
          </div>

          <h2 class="group">Mensagens do WhatsApp</h2>
          <div class="card stack">
            <p class="muted small" style="margin: 0">
              Na ficha de cada agendamento (Agenda), os botões "Enviar" abrem o WhatsApp na conversa da cliente com
              esta mensagem pronta. Nada é enviado sozinho.
            </p>
            @for (k of waKinds; track k.kind) {
              <label class="field">
                <span>{{ k.label }}</span>
                <textarea [name]="'wa-' + k.kind" rows="8" maxlength="1000" [(ngModel)]="waText[k.kind]"></textarea>
              </label>
              <button type="button" class="link-btn" (click)="waText[k.kind] = defaults[k.kind]">Voltar ao texto padrão</button>
            }
            <details class="fields">
              <summary>Campos que se preenchem sozinhos</summary>
              <ul>
                @for (f of waFields; track f.key) {
                  <li><code>{{ f.key }}</code> {{ f.label }}</li>
                }
              </ul>
              <p class="muted small">Use *asteriscos* para negrito no WhatsApp. Linhas com {{ '{' }}endereco{{ '}' }} somem se o endereço estiver vazio.</p>
            </details>
          </div>

          <button class="btn block" type="submit" [disabled]="saving() || f.invalid">
            {{ saving() ? 'Salvando…' : 'Salvar ajustes' }}
          </button>
        </form>

        <h2 class="group">Dias com o salão fechado</h2>
        <div class="card stack">
          <p class="muted small" style="margin: 0">
            Feriado, recesso, reforma: ninguém consegue agendar nesses dias, para toda a equipe.
          </p>
          <div class="grid-2">
            <label class="field">
              <span>De</span>
              <input type="date" name="cfrom" [min]="today" [(ngModel)]="cFrom" (ngModelChange)="onRange()" />
            </label>
            <label class="field">
              <span>Até</span>
              <input type="date" name="cto" [min]="cFrom || today" [(ngModel)]="cTo" (ngModelChange)="onRange()" />
            </label>
          </div>
          <label class="field">
            <span>Motivo (aparece para as clientes)</span>
            <input name="creason" maxlength="100" placeholder="Ex.: Feriado de Natal" [(ngModel)]="cReason" />
          </label>
          @if (conflicts().length) {
            <div class="warn">
              <strong>Atenção: {{ conflicts().length }} {{ conflicts().length === 1 ? 'horário já marcado' : 'horários já marcados' }} nesses dias.</strong>
              Fechar não cancela esses horários. Remarque ou cancele pela Agenda.
              <ul>
                @for (a of conflicts(); track a.id) {
                  <li>{{ short(a.date) }} {{ a.time }} · {{ a.client.name }} · {{ a.service.name }}</li>
                }
              </ul>
            </div>
          }
          <button class="btn block" type="button" [disabled]="!cFrom || adding()" (click)="addClosure()">
            <app-icon name="plus" /> {{ adding() ? 'Fechando…' : 'Fechar o salão nesses dias' }}
          </button>

          @if (closures().length) {
            <ul class="closures">
              @for (c of closures(); track c.id) {
                <li>
                  <div>
                    <strong>{{ range(c) }}</strong>
                    @if (c.reason) { <span class="muted"> · {{ c.reason }}</span> }
                  </div>
                  <button type="button" class="icon-btn" [attr.aria-label]="'Reabrir ' + range(c)" (click)="removeClosure(c)">
                    <app-icon name="trash" />
                  </button>
                </li>
              }
            </ul>
          } @else {
            <p class="muted small" style="margin: 0">Nenhum dia fechado pela frente.</p>
          }
        </div>
      } @else {
        <div class="spinner"></div>
      }
    </div>
  `,
  styles: `
    .hint {
      font-weight: 400;
    }
    .group {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin: 1.25rem 0 0.5rem 0.25rem;
      color: var(--muted);
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    form > .group:first-child {
      margin-top: 0;
    }
    .see {
      color: var(--accent-text);
      font-size: 0.8rem;
      letter-spacing: 0;
      text-transform: none;
    }
    .toggle {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      cursor: pointer;
    }
    .toggle input {
      flex: none;
      width: 22px;
      height: 22px;
      margin: 2px 0 0;
      accent-color: var(--ink);
    }
    .toggle span {
      display: grid;
      gap: 0.15rem;
    }
    .toggle small {
      color: var(--muted);
      font-size: 0.82rem;
      line-height: 1.4;
    }
    .btn app-icon {
      width: 18px;
      height: 18px;
    }
    .link-btn {
      justify-self: start;
      margin-top: -0.4rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 0.8rem;
      text-decoration: underline;
      cursor: pointer;
    }
    textarea {
      font-size: 0.9rem;
      line-height: 1.45;
    }
    .fields summary {
      font-weight: 700;
      cursor: pointer;
    }
    .fields ul {
      margin: 0.5rem 0;
      padding-left: 1.1rem;
      font-size: 0.85rem;
      line-height: 1.6;
    }
    .fields code {
      padding: 0 0.3rem;
      border-radius: 6px;
      background: var(--soft);
      font-weight: 700;
    }
    .warn {
      padding: 0.75rem 0.85rem;
      border-radius: 12px;
      background: var(--warn-soft);
      font-size: 0.88rem;
      line-height: 1.45;
    }
    .warn ul {
      margin: 0.35rem 0 0;
      padding-left: 1.1rem;
    }
    .closures {
      display: grid;
      gap: 0.4rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .closures li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.5rem 0.25rem 0.5rem 0.75rem;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--bg);
    }
  `,
})
export class SettingsPage {
  private api = inject(Api);
  private toast = inject(Toast);
  protected s = signal<Settings | null>(null);
  protected saving = signal(false);
  protected waText: Record<WaKind, string> = { confirm: WA_DEFAULTS.confirm, reminder: WA_DEFAULTS.reminder };
  protected defaults = WA_DEFAULTS;
  protected waFields = WA_FIELDS;
  protected waKinds: { kind: WaKind; label: string }[] = [
    { kind: 'confirm', label: 'Confirmação do agendamento' },
    { kind: 'reminder', label: 'Lembrete do dia' },
  ];
  protected waPhone = '';

  protected today = todayStr();
  protected closures = signal<Closure[]>([]);
  protected conflicts = signal<Appointment[]>([]);
  protected adding = signal(false);
  protected cFrom = '';
  protected cTo = '';
  protected cReason = '';
  protected short = shortDate;

  constructor() {
    this.api.adminSettings().then(
      (s) => {
        this.waPhone = formatPhone(s.whatsapp);
        this.waText = { confirm: waTemplate('confirm', s), reminder: waTemplate('reminder', s) };
        this.s.set(s);
      },
      (e) => this.toast.error(errorMessage(e)),
    );
    this.loadClosures();
  }

  protected toMin(hours: number | string) {
    return Math.max(0, Math.round(Number(hours) * 60) || 0);
  }

  protected setWa(v: string, el: HTMLInputElement, s: Settings) {
    this.waPhone = maskPhone(v);
    if (el.value !== this.waPhone) el.value = this.waPhone;
    s.whatsapp = this.waPhone.replace(/\D/g, '') || null;
  }

  protected async save(s: Settings) {
    this.saving.set(true);
    try {
      const { timezone: _tz, privacy: _p, ...data } = s;
      // Texto igual ao padrão é guardado como "padrão" (assim melhorias futuras do texto chegam sozinhas).
      const custom = (k: WaKind) => (this.waText[k].trim() === WA_DEFAULTS[k] ? null : this.waText[k].trim() || null);
      const saved = await this.api.saveSettings({
        ...data,
        maxDaysAhead: Number(data.maxDaysAhead),
        waConfirmTemplate: custom('confirm'),
        waReminderTemplate: custom('reminder'),
      });
      this.waPhone = formatPhone(saved.whatsapp);
      this.s.set(saved);
      this.toast.ok('Ajustes salvos');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  // ---------- Dias fechados ----------
  private async loadClosures() {
    try {
      this.closures.set(await this.api.closures());
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected async onRange() {
    if (this.cTo && this.cFrom && this.cTo < this.cFrom) this.cTo = this.cFrom;
    if (!this.cFrom) return this.conflicts.set([]);
    try {
      this.conflicts.set(await this.api.closureConflicts(this.cFrom, this.cTo || this.cFrom));
    } catch {
      this.conflicts.set([]);
    }
  }

  protected range(c: Closure) {
    return c.from === c.to ? this.short(c.from) : `${this.short(c.from)} a ${this.short(c.to)}`;
  }

  protected async addClosure() {
    this.adding.set(true);
    try {
      await this.api.addClosure({ from: this.cFrom, to: this.cTo || this.cFrom, reason: this.cReason.trim() || null });
      this.toast.ok('Salão fechado nesses dias');
      this.cFrom = this.cTo = this.cReason = '';
      this.conflicts.set([]);
      await this.loadClosures();
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.adding.set(false);
    }
  }

  protected async removeClosure(c: Closure) {
    if (!confirm(`Reabrir o salão em ${this.range(c)}?`)) return;
    try {
      await this.api.deleteClosure(c.id);
      this.toast.ok('Dias reabertos');
      await this.loadClosures();
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }
}
