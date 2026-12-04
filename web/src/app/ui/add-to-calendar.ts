import { Component, computed, inject, input, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { Catalog } from '../core/catalog';
import { Appointment } from '../core/models';
import { Icon } from './icon';

/** Formato de data do Google Agenda: 20261205T120000Z. */
const gcal = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * "Adicionar ao calendário": arquivo .ics (abre o calendário do iPhone/Android com "Adicionar evento")
 * e atalho para o Google Agenda.
 */
@Component({
  selector: 'app-add-to-calendar',
  imports: [Icon],
  template: `
    <p class="title"><app-icon name="calendar-check" /> Adicionar ao calendário</p>
    <div class="row">
      @if (icsUrl(); as url) {
        <a class="btn ghost" [href]="url">Calendário do celular</a>
      }
      <a class="btn ghost" [href]="googleUrl()" target="_blank" rel="noopener">Google Agenda</a>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .title {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0 0 0.5rem;
      font-size: 0.9rem;
      font-weight: 700;
    }
    .title app-icon {
      width: 18px;
      height: 18px;
    }
    .row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
      gap: 0.5rem;
    }
    .row .btn {
      min-height: 46px;
      padding-inline: 0.5rem;
      font-size: 0.9rem;
    }
  `,
})
export class AddToCalendar {
  readonly appt = input.required<Appointment>();
  private salon = signal<{ name: string; address: string | null }>({ name: 'Sil Guedes', address: null });

  constructor() {
    inject(Catalog)
      .settings()
      .then((s) => this.salon.set({ name: s.salonName, address: s.address }))
      .catch(() => {});
  }

  protected icsUrl = computed(() => {
    const a = this.appt();
    return a.calendarKey ? `${environment.apiUrl}/calendar/${a.id}.ics?k=${a.calendarKey}` : null;
  });

  protected googleUrl = computed(() => {
    const a = this.appt();
    const s = this.salon();
    const p = new URLSearchParams({
      action: 'TEMPLATE',
      text: `${a.service.name} · ${s.name}`,
      dates: `${gcal(a.startsAt)}/${gcal(a.endsAt)}`,
      details: `Com ${a.professional.name}. Remarcar ou cancelar: ${location.origin}/meus-horarios`,
      ...(s.address && { location: s.address }),
    });
    return `https://calendar.google.com/calendar/render?${p}`;
  });
}
