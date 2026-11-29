import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { STATUS_LABEL, formatMoney, longDate } from '../../core/format';
import { Appointment } from '../../core/models';
import { Toast } from '../../core/toast';
import { Icon } from '../../ui/icon';
import { Thumb } from '../../ui/thumb';

@Component({
  selector: 'app-my-appointments',
  imports: [RouterLink, Icon, Thumb],
  template: `
    <div class="page">
      <div class="page-head"><h1>Meus agendamentos</h1></div>

      <div class="segmented" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'active'" [attr.aria-selected]="tab() === 'active'"
          (click)="tab.set('active')">Ativos @if (upcoming().length) { ({{ upcoming().length }}) }</button>
        <button type="button" role="tab" [class.on]="tab() === 'past'" [attr.aria-selected]="tab() === 'past'"
          (click)="tab.set('past')">Anteriores</button>
      </div>

      @if (items() === null) {
        <div class="spinner"></div>
      } @else {
        <div class="stack list">
          @for (a of shown(); track a.id) {
            <div class="card appt">
              <app-thumb [name]="a.service.name" [imageUrl]="a.service.imageUrl" />
              <div class="body">
                <div class="title">{{ a.service.name }}</div>
                <div class="muted small">{{ a.professional.name }}</div>
                <div class="when small"><span class="cap">{{ long(a.date) }}</span>, {{ a.time }}</div>
                <div class="row foot">
                  <span class="chip" [class]="a.status">{{ label[a.status] }}</span>
                  <span class="spacer"></span>
                  @if (tab() === 'active') {
                    <button class="btn danger sm" type="button" [disabled]="busy() === a.id" (click)="cancel(a)">
                      Cancelar
                    </button>
                  } @else {
                    <span class="muted small">{{ money(a.priceCents) }}</span>
                  }
                </div>
              </div>
            </div>
          } @empty {
            <div class="empty">
              <app-icon class="empty-icon" name="calendar" [stroke]="1.2" />
              @if (tab() === 'active') {
                <p>Você não tem horários marcados.</p>
                <a class="btn" routerLink="/inicio">Agendar agora</a>
              } @else {
                <p>Nada por aqui ainda.</p>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .list {
      margin-top: 1rem;
    }
    .appt {
      display: flex;
      gap: 0.9rem;
      padding: 0.85rem;
      --thumb: 72px;
    }
    .body {
      flex: 1;
      min-width: 0;
    }
    .title {
      font-weight: 700;
    }
    .when {
      margin-top: 0.15rem;
      font-weight: 600;
    }
    .cap {
      display: inline-block;
    }
    .cap::first-letter {
      text-transform: uppercase;
    }
    .foot {
      margin-top: 0.6rem;
    }
    .empty-icon {
      width: 56px;
      height: 56px;
      margin-bottom: 0.5rem;
      color: var(--sand);
    }
  `,
})
export class MyAppointments {
  private api = inject(Api);
  private toast = inject(Toast);
  protected label = STATUS_LABEL;
  protected money = formatMoney;
  protected long = longDate;

  protected tab = signal<'active' | 'past'>('active');
  protected items = signal<Appointment[] | null>(null);
  protected busy = signal<string | null>(null);

  protected upcoming = computed(() =>
    (this.items() ?? [])
      .filter((a) => a.status === 'booked' && Date.parse(a.endsAt) > Date.now())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );
  protected past = computed(() => {
    const up = new Set(this.upcoming());
    return (this.items() ?? []).filter((a) => !up.has(a));
  });
  protected shown = computed(() => (this.tab() === 'active' ? this.upcoming() : this.past()));

  constructor() {
    this.api.myAppointments().then(
      (list) => this.items.set(list),
      (e) => {
        this.items.set([]);
        this.toast.error(errorMessage(e));
      },
    );
  }

  protected async cancel(a: Appointment) {
    if (!confirm(`Cancelar ${a.service.name} às ${a.time}?`)) return;
    this.busy.set(a.id);
    try {
      const updated = await this.api.cancel(a.id);
      this.items.update((list) => list!.map((x) => (x.id === a.id ? updated : x)));
      this.toast.ok('Agendamento cancelado');
    } catch (e) {
      this.toast.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
}
