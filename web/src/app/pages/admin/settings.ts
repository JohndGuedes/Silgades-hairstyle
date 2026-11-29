import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { Settings } from '../../core/models';
import { Toast } from '../../core/toast';

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="page-head"><h1>Ajustes</h1></div>

      @if (s(); as s) {
        <form class="card stack" (ngSubmit)="save(s)" #f="ngForm">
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

          <button class="btn" type="submit" [disabled]="saving() || f.invalid">
            {{ saving() ? 'Salvando…' : 'Salvar' }}
          </button>
        </form>
      } @else {
        <div class="spinner"></div>
      }
    </div>
  `,
  styles: `
    .hint {
      font-weight: 400;
    }
  `,
})
export class SettingsPage {
  private api = inject(Api);
  private toast = inject(Toast);
  protected s = signal<Settings | null>(null);
  protected saving = signal(false);

  constructor() {
    this.api.settings().then(
      (s) => this.s.set(s),
      (e) => this.toast.error(errorMessage(e)),
    );
  }

  protected toMin(hours: number | string) {
    return Math.max(0, Math.round(Number(hours) * 60) || 0);
  }

  protected async save(s: Settings) {
    this.saving.set(true);
    try {
      const { timezone: _tz, ...data } = s;
      this.s.set(await this.api.saveSettings({ ...data, maxDaysAhead: Number(data.maxDaysAhead) }));
      this.toast.ok('Ajustes salvos');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
