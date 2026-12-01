import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { WEEKDAYS, shortDateTime } from '../../core/format';
import { Service, TimeOff, WorkingHour } from '../../core/models';
import { Toast } from '../../core/toast';
import { injectBack } from '../../core/back';
import { Icon } from '../../ui/icon';

interface Interval {
  start: string;
  end: string;
}

// Exibe a semana começando na segunda.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

@Component({
  selector: 'app-professional-edit',
  imports: [FormsModule, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <button class="icon-btn" type="button" aria-label="Voltar" (click)="goBack('/admin/equipe')"><app-icon name="chevron-left" /></button>
        <h1 class="spacer">{{ isNew ? 'Novo profissional' : name || 'Profissional' }}</h1>
      </div>

      @if (loading()) {
        <div class="spinner"></div>
      } @else {
        <!-- Dados -->
        <form class="card stack" (ngSubmit)="saveInfo()" #f="ngForm">
          <label class="field">
            <span>Nome</span>
            <input name="name" required minlength="2" [(ngModel)]="name" />
          </label>
          <label class="field">
            <span>Descrição <span class="muted small">(aparece para o cliente)</span></span>
            <input name="bio" placeholder="Ex.: Especialista em coloração" [(ngModel)]="bio" />
          </label>
          <label class="field">
            <span>Foto (URL) <span class="muted small">(opcional)</span></span>
            <div class="row">
              <span class="avatar">
                @if (imageUrl) { <img [src]="imageUrl" alt="" /> } @else { <app-icon name="user" /> }
              </span>
              <input name="imageUrl" type="url" inputmode="url" placeholder="https://…" [(ngModel)]="imageUrl" />
            </div>
          </label>
          <div>
            <p class="section-title" style="margin-top: 0">Serviços que realiza</p>
            @for (s of services(); track s.id) {
              <label class="check">
                <input type="checkbox" [checked]="selected().has(s.id)" (change)="toggle(s.id)" />
                {{ s.name }}
                @if (!s.active) { <span class="muted small">(oculto)</span> }
              </label>
            } @empty {
              <p class="muted small">Cadastre serviços primeiro na aba Serviços.</p>
            }
          </div>
          <label class="check">
            <input type="checkbox" name="active" [(ngModel)]="active" />
            Ativo (aceita agendamentos)
          </label>
          <button class="btn" type="submit" [disabled]="saving() || f.invalid">
            {{ isNew ? 'Criar e definir horários' : 'Salvar dados' }}
          </button>
        </form>

        @if (!isNew) {
          <!-- Jornada semanal -->
          <p class="section-title">Horário de trabalho</p>
          <div class="card">
            @for (wd of weekOrder; track wd) {
              <div class="day" [class.off]="!week()[wd].length">
                <div class="row">
                  <label class="check spacer">
                    <input type="checkbox" [checked]="week()[wd].length > 0" (change)="toggleDay(wd)" />
                    <strong>{{ weekdays[wd] }}</strong>
                  </label>
                  @if (!week()[wd].length) {
                    <span class="muted small">Fechado</span>
                  }
                </div>
                @for (iv of week()[wd]; track $index) {
                  <div class="interval">
                    <input type="time" step="900" [(ngModel)]="iv.start" [name]="'s' + wd + $index" aria-label="Início" />
                    <span class="muted">até</span>
                    <input type="time" step="900" [(ngModel)]="iv.end" [name]="'e' + wd + $index" aria-label="Fim" />
                    <button class="icon-btn" type="button" aria-label="Remover intervalo" (click)="removeInterval(wd, $index)">×</button>
                  </div>
                }
                @if (week()[wd].length) {
                  <button class="link small" type="button" (click)="addInterval(wd)">+ intervalo (ex.: após almoço)</button>
                }
              </div>
            }
            <div class="row wrap" style="margin-top: 1rem">
              <button class="btn ghost sm" type="button" (click)="copyMonday()">Copiar segunda para dias úteis</button>
              <span class="spacer"></span>
              <button class="btn" type="button" [disabled]="saving()" (click)="saveHours()">Salvar horários</button>
            </div>
          </div>

          <!-- Folgas e bloqueios -->
          <p class="section-title">Folgas e bloqueios</p>
          <div class="card stack">
            <p class="muted small" style="margin: 0">
              Bloqueie férias, consultas ou qualquer período em que o profissional não atende.
            </p>
            <div class="stack">
              <label class="field">
                <span>Início</span>
                <input type="datetime-local" [(ngModel)]="offStart" name="offStart" />
              </label>
              <label class="field">
                <span>Fim</span>
                <input type="datetime-local" [(ngModel)]="offEnd" name="offEnd" />
              </label>
            </div>
            <label class="field">
              <span>Motivo <span class="muted small">(opcional)</span></span>
              <input [(ngModel)]="offReason" name="offReason" placeholder="Férias, curso…" />
            </label>
            <button class="btn ghost" type="button" [disabled]="!offStart || !offEnd" (click)="addTimeOff()">
              Adicionar bloqueio
            </button>

            @for (t of timeOff(); track t.id) {
              <div class="row off-item">
                <div class="spacer">
                  <strong>{{ fmt(t.start) }} → {{ fmt(t.end) }}</strong>
                  @if (t.reason) {
                    <div class="muted small">{{ t.reason }}</div>
                  }
                </div>
                <button class="icon-btn" type="button" aria-label="Remover bloqueio" (click)="removeTimeOff(t)">×</button>
              </div>
            }
          </div>

          <button class="btn danger block" type="button" style="margin-top: 1.5rem" (click)="remove()">
            Excluir profissional
          </button>
        }
      }
    </div>
  `,
  styles: `
    .day {
      padding: 0.4rem 0 0.6rem;
      border-bottom: 1px solid var(--border);
    }
    .day:last-of-type {
      border-bottom: 0;
    }
    .day.off strong {
      color: var(--muted);
    }
    .interval {
      display: grid;
      grid-template-columns: 1fr auto 1fr 40px;
      align-items: center;
      gap: 0.5rem;
      margin: 0.35rem 0 0 1.8rem;
    }
    .interval input {
      min-height: 40px;
      padding: 0.4rem 0.5rem;
    }
    .link {
      margin: 0.4rem 0 0 1.8rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--primary);
      font: inherit;
      cursor: pointer;
    }
    .off-item {
      padding-top: 0.6rem;
      border-top: 1px solid var(--border);
    }
  `,
})
export class ProfessionalEdit implements OnInit {
  readonly id = input.required<string>();

  private api = inject(Api);
  private router = inject(Router);
  protected goBack = injectBack();
  private toast = inject(Toast);
  protected weekdays = WEEKDAYS;
  protected weekOrder = WEEK_ORDER;
  protected fmt = shortDateTime;

  protected isNew = false;
  protected loading = signal(true);
  protected saving = signal(false);
  protected services = signal<Service[]>([]);
  protected selected = signal(new Set<string>());
  protected name = '';
  protected bio = '';
  protected imageUrl = '';
  protected active = true;
  protected week = signal<Interval[][]>(emptyWeek());
  protected timeOff = signal<TimeOff[]>([]);
  protected offStart = '';
  protected offEnd = '';
  protected offReason = '';

  async ngOnInit() {
    this.isNew = this.id() === 'novo';
    try {
      this.services.set(await this.api.adminServices());
      if (!this.isNew) {
        const [pro, hours, off] = await Promise.all([
          this.api.adminProfessional(this.id()),
          this.api.hours(this.id()),
          this.api.timeOff(this.id()),
        ]);
        this.name = pro.name;
        this.bio = pro.bio ?? '';
        this.imageUrl = pro.imageUrl ?? '';
        this.active = pro.active ?? true;
        this.selected.set(new Set(pro.serviceIds));
        this.week.set(toWeek(hours));
        this.timeOff.set(off);
      }
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(id: string) {
    this.selected.update((set) => {
      const next = new Set(set);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  protected async saveInfo() {
    this.saving.set(true);
    try {
      const saved = await this.api.saveProfessional({
        id: this.isNew ? undefined : this.id(),
        name: this.name,
        bio: this.bio || null,
        imageUrl: this.imageUrl.trim() || null,
        active: this.active,
        serviceIds: [...this.selected()],
      });
      this.toast.ok('Dados salvos');
      if (this.isNew) {
        // Jornada padrão para facilitar: ter–sáb, 09–18.
        await this.api.saveHours(
          saved.id,
          [2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' })),
        );
        this.router.navigate(['/admin/equipe', saved.id], { replaceUrl: true }).then(() => this.ngOnInit());
      }
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  // ----- jornada -----
  protected toggleDay(wd: number) {
    this.week.update((w) => {
      const next = w.map((d) => [...d]);
      next[wd] = next[wd].length ? [] : [{ start: '09:00', end: '18:00' }];
      return next;
    });
  }
  protected addInterval(wd: number) {
    this.week.update((w) => {
      const next = w.map((d) => [...d]);
      const last = next[wd].at(-1);
      next[wd].push({ start: last?.end ?? '13:00', end: '18:00' });
      return next;
    });
  }
  protected removeInterval(wd: number, i: number) {
    this.week.update((w) => {
      const next = w.map((d) => [...d]);
      next[wd].splice(i, 1);
      return next;
    });
  }
  protected copyMonday() {
    this.week.update((w) => w.map((d, wd) => (wd >= 2 && wd <= 5 ? w[1].map((iv) => ({ ...iv })) : d)));
  }

  protected async saveHours() {
    const hours: WorkingHour[] = this.week().flatMap((d, weekday) =>
      d.map((iv) => ({ weekday, start: iv.start, end: iv.end })),
    );
    if (hours.some((h) => !h.start || !h.end || h.end <= h.start)) {
      this.toast.error('Confira os horários: o fim deve ser depois do início.');
      return;
    }
    this.saving.set(true);
    try {
      await this.api.saveHours(this.id(), hours);
      this.toast.ok('Horários salvos');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  // ----- bloqueios -----
  protected async addTimeOff() {
    try {
      const t = await this.api.addTimeOff(this.id(), {
        start: this.offStart.slice(0, 16),
        end: this.offEnd.slice(0, 16),
        reason: this.offReason || null,
      });
      this.timeOff.update((list) => [...list, t].sort((a, b) => a.start.localeCompare(b.start)));
      this.offStart = this.offEnd = this.offReason = '';
      this.toast.ok('Bloqueio adicionado');
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected async removeTimeOff(t: TimeOff) {
    try {
      await this.api.deleteTimeOff(t.id);
      this.timeOff.update((list) => list.filter((x) => x.id !== t.id));
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }

  protected async remove() {
    if (!confirm(`Excluir ${this.name}? Se houver histórico de agendamentos, será apenas desativado.`)) return;
    try {
      await this.api.deleteProfessional(this.id());
      // Excluído: sai pelo caminho de volta (o voltar seguinte não reabre a página apagada).
      this.goBack('/admin/equipe');
    } catch (e) {
      this.toast.error(errorMessage(e));
    }
  }
}

function emptyWeek(): Interval[][] {
  return Array.from({ length: 7 }, () => []);
}

function toWeek(hours: WorkingHour[]): Interval[][] {
  const week = emptyWeek();
  for (const h of hours) week[h.weekday].push({ start: h.start, end: h.end });
  return week;
}
