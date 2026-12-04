import { Component, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { formatPhone, whatsappLink } from '../core/format';
import { Closure, OpeningHours, Settings } from '../core/models';
import { Icon } from '../ui/icon';

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Página pública do salão: sobre, agendar, WhatsApp, Instagram, endereço com mapa e horários. */
@Component({
  selector: 'app-salon',
  imports: [Icon, RouterLink],
  template: `
    <main class="page">
      <button type="button" class="back" (click)="back()">
        <app-icon name="chevron-left" /> Voltar
      </button>

      <header class="hero">
        <img src="logo/logo.webp" alt="" width="84" height="84" />
        <h1 class="serif">{{ s()?.salonName || 'Sil Guedes' }}</h1>
        @if (s()?.about; as about) {
          <p class="about">{{ about }}</p>
        }
      </header>

      <div class="actions">
        <a class="btn accent block big" [routerLink]="auth.isLoggedIn() ? '/inicio' : '/bem-vindo'">
          <app-icon name="calendar" /> Agendar horário
        </a>
        @if (wa(); as link) {
          <a class="btn block" [href]="link" target="_blank" rel="noopener">
            <svg class="wa" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.05-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.57-.48-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.6 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.9 0-3.18-1.24-6.17-3.48-8.41"/></svg>
            WhatsApp {{ phone() }}
          </a>
        }
        @if (s()?.instagram; as ig) {
          <a class="btn ghost block" [href]="'https://instagram.com/' + ig" target="_blank" rel="noopener">
            Instagram &#64;{{ ig }}
          </a>
        }
      </div>

      @if (closures().length) {
        <section class="notice">
          <strong>Dias com o salão fechado</strong>
          <ul>
            @for (c of closures(); track c.id) {
              <li>{{ range(c) }}{{ c.reason ? ' · ' + c.reason : '' }}</li>
            }
          </ul>
        </section>
      }

      @if (s()?.address; as address) {
        <section>
          <h2>Onde estamos</h2>
          <p class="address"><app-icon name="pin" /> {{ address }}</p>
          @if (mapUrl(); as url) {
            <iframe class="map" [src]="url" title="Mapa do salão" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
          }
          <a class="btn ghost block" [href]="directions()" target="_blank" rel="noopener">
            <app-icon name="arrow-right" /> Como chegar
          </a>
        </section>
      }

      @if (week().length) {
        <section>
          <h2>Horário de funcionamento</h2>
          <dl class="hours">
            @for (d of week(); track d.day) {
              <div [class.today]="d.today">
                <dt>{{ d.label }}</dt>
                <dd>{{ d.hours }}</dd>
              </div>
            }
          </dl>
        </section>
      }

      <p class="legal muted small">
        <a routerLink="/termos">Termos de uso</a> · <a routerLink="/privacidade">Privacidade</a>
      </p>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--bg);
    }
    .page {
      width: min(560px, 100%);
      margin: 0 auto;
      padding: calc(env(safe-area-inset-top) + 1rem) 1.25rem calc(env(safe-area-inset-bottom) + 3rem);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      margin: 0 0 0.5rem -0.4rem;
      padding: 0.4rem;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .back app-icon {
      width: 18px;
      height: 18px;
    }
    .hero {
      text-align: center;
    }
    .hero img {
      display: block;
      margin: 0 auto 0.25rem;
    }
    .hero h1 {
      margin: 0;
      font-size: 2.2rem;
    }
    .about {
      margin: 0.5rem 0 0;
      line-height: 1.55;
      white-space: pre-line;
    }
    .actions {
      display: grid;
      gap: 0.6rem;
      margin: 1.5rem 0;
    }
    .actions app-icon,
    section .btn app-icon {
      width: 20px;
      height: 20px;
    }
    .wa {
      width: 20px;
      height: 20px;
    }
    section {
      margin-top: 1.75rem;
    }
    h2 {
      margin: 0 0 0.6rem;
      font-size: 1.05rem;
    }
    .address {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      margin: 0 0 0.75rem;
      font-weight: 600;
      line-height: 1.45;
    }
    .address app-icon {
      flex: none;
      width: 20px;
      height: 20px;
      margin-top: 1px;
    }
    .map {
      display: block;
      width: 100%;
      height: 240px;
      margin-bottom: 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--soft);
    }
    .hours {
      margin: 0;
      padding: 0.25rem 0.9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .hours div {
      display: flex;
      justify-content: space-between;
      padding: 0.55rem 0;
      border-bottom: 1px solid var(--border);
    }
    .hours div:last-child {
      border-bottom: 0;
    }
    .hours dd {
      margin: 0;
      font-weight: 600;
    }
    .hours .today {
      font-weight: 800;
    }
    .hours .today dd {
      font-weight: 800;
    }
    .notice {
      margin-top: 0;
      padding: 0.85rem 1rem;
      border-radius: var(--radius);
      background: var(--ink);
      color: var(--on-ink);
    }
    .notice ul {
      margin: 0.35rem 0 0;
      padding-left: 1.1rem;
    }
    .legal {
      margin-top: 2rem;
      text-align: center;
    }
    .legal a {
      color: inherit;
    }
  `,
})
export class Salon {
  protected auth = inject(Auth);
  private api = inject(Api);
  private sanitizer = inject(DomSanitizer);
  private location = inject(Location);
  private router = inject(Router);

  protected s = signal<Settings | null>(null);
  protected hours = signal<OpeningHours[]>([]);
  protected closures = signal<Closure[]>([]);

  protected wa = computed(() => whatsappLink(this.s()?.whatsapp ?? null));
  protected phone = computed(() => formatPhone(this.s()?.whatsapp));
  protected mapUrl = computed(() => {
    const a = this.s()?.address;
    return a
      ? this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.google.com/maps?q=${encodeURIComponent(a)}&output=embed`)
      : null;
  });
  protected directions = computed(
    () => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(this.s()?.address ?? '')}`,
  );
  /** Segunda a domingo, com "Fechado" nos dias sem expediente. */
  protected week = computed(() => {
    const list = this.hours();
    if (!list.length) return [];
    const today = new Date().getDay();
    return [1, 2, 3, 4, 5, 6, 0].map((day) => {
      const h = list.find((x) => x.weekday === day);
      return { day, label: DAYS[day], hours: h ? `${h.open} às ${h.close}` : 'Fechado', today: day === today };
    });
  });

  constructor() {
    this.api.settings().then((s) => this.s.set(s)).catch(() => {});
    this.api.salonHours().then((h) => this.hours.set(h)).catch(() => {});
    this.api.closures().then((c) => this.closures.set(c)).catch(() => {});
  }

  protected range(c: Closure) {
    const f = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
    return c.from === c.to ? f(c.from) : `${f(c.from)} a ${f(c.to)}`;
  }

  protected back() {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) this.location.back();
    else this.router.navigateByUrl('/');
  }
}
